// Iron Clash rooms over PeerJS / WebRTC data channels. Owned by the PlayFlex page (lobby,
// matchmaking, room chat); the game frame binds to the same session once a match starts.
// Star topology: everyone connects to the host. The host owns seats, the vehicle pick timer and
// (inside the game) damage and the result. Not cheat-proof: a modified client or host can lie.
const PREFIX = 'playflex-ic-v1-';
export const MAX_PLAYERS = 4;
export const PICK_MS = 15000;
const REJOIN_WINDOW = 20000, LOAD_LIMIT = 90000, PICK_GRACE = 400, CARS = 5;
// team battles: seats 0-1 are team A, seats 2-3 are team B
export const teamOf = slot => Math.floor(slot / 2);

const num = (v, lim = 1e4) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const carId = v => (Number.isInteger(v) && v >= 0 && v < CARS ? v : 0);
const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Player';
const cleanText = s => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
const cleanRoster = list => list.filter(p => p && num(p.slot, 3) && typeof p.id === 'string').slice(0, MAX_PLAYERS)
  .map(p => ({ id: p.id, slot: p.slot, name: cleanName(p.name), ready: !!p.ready, connected: p.connected !== false, done: !!p.done }));

function peerOptions() {
  // ?peer=host:port points at your own PeerServer; otherwise the public PeerJS cloud is used.
  const custom = new URLSearchParams(location.search).get('peer');
  const config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...(window.STEEL_ICE_SERVERS || [])] };
  if (!custom) return { config };
  const [host, port] = custom.split(':');
  return { host, port: Number(port) || 9000, path: '/', secure: location.protocol === 'https:', config };
}

// One instance per room. ui and game are two sets of handlers for the same events.
export function createRoomNet(ui = {}) {
  let game = {};
  let peer = null, isHost = false, room = '', me = '', hostConn = null, name = '';
  let teams = false, random = false, size = MAX_PLAYERS, map = 'foundry';
  let players = [], closed = false, started = false, over = false, timer = null, joinTimer = null;
  let loadTimer = null, pickTimer = null, retries = 0, retryPending = false;
  // phase: lobby -> loading -> pick -> go
  let phase = 'lobby', pickEnds = 0, cars = null, result = null, startData = null;
  const conns = new Map();
  const token = crypto.randomUUID?.() || String(Math.random()).slice(2);

  const emit = (event, ...args) => { ui[event]?.(...args); game[event]?.(...args); };
  const now = () => performance.now();
  const timeout = () => (started && phase !== 'go' ? 45000 : 10000); // loading the arena can stall a phone
  const send = (c, m) => { if (c?.open) try { c.send(m); } catch { /* channel closing */ } };
  const broadcast = (m, except) => conns.forEach((c, id) => { if (id !== except) send(c, m); });
  const roster = () => players.map(p => ({ id: p.id, slot: p.slot, name: p.name, ready: p.ready, connected: p.connected, done: p.done }));
  const lobbyState = () => ({ room, players: roster(), me, isHost, started, teams, random, size, map });
  const lobbyMsg = () => ({ t: 'lobby', players: roster(), teams, random, size, map });
  const publishLobby = () => { broadcast(lobbyMsg()); emit('lobby', lobbyState()); };

  function shutdown(reason) {
    if (closed) return; closed = true;
    clearInterval(timer); clearTimeout(joinTimer); clearTimeout(loadTimer); clearTimeout(pickTimer);
    peer?.destroy(); peer = null; conns.clear();
    if (reason) emit('closed', reason);
  }
  function open(id) {
    return new Promise((resolve, reject) => {
      if (!window.Peer) return reject(new Error('PeerJS failed to load.'));
      const p = id ? new window.Peer(id, peerOptions()) : new window.Peer(peerOptions());
      const t = setTimeout(() => { p.destroy(); reject(new Error('Connection to the matchmaking server timed out.')); }, 12000);
      p.once('open', () => { clearTimeout(t); resolve(p); });
      p.once('error', e => { clearTimeout(t); p.destroy(); reject(e); });
    });
  }
  // signalling socket drops do not kill existing data channels; re-register so others can still join
  const keepSignalling = p => p.on('disconnected', () => { if (!closed && !p.destroyed) setTimeout(() => { if (!closed && !p.destroyed) p.reconnect(); }, 1500); });

  // ---------------- host ----------------
  // Rejects with type 'unavailable-id' if the room code is taken.
  async function host(code, playerName, options = {}) {
    isHost = true; room = code; name = cleanName(playerName); me = 'p0';
    random = !!options.random; teams = !!options.teams; size = options.size || MAX_PLAYERS; map = options.map || map;
    const p = await open(PREFIX + room);
    if (closed) { p.destroy(); return; }
    peer = p; keepSignalling(peer);
    players = [{ id: 'p0', slot: 0, name, ready: true, connected: true, token }];
    peer.on('connection', accept);
    peer.on('error', e => emit('status', 'Network error: ' + e.type));
    timer = setInterval(() => {
      for (const p of [...players]) {
        if (p.id === me) continue;
        if (p.connected && now() - p.lastSeen > timeout()) lost(p);
        else if (!p.connected && now() - p.lostAt > REJOIN_WINDOW) remove(p);
      }
    }, 1000);
    publishLobby();
  }
  function accept(conn) {
    let player = null;
    const helloTimer = setTimeout(() => { if (!player) conn.close(); }, 6000);
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (!player) {
        if (m.t !== 'hello' || typeof m.token !== 'string') return;
        clearTimeout(helloTimer);
        const reject = reason => { send(conn, { t: 'reject', reason }); setTimeout(() => conn.close(), 500); };
        const known = players.find(p => p.token === m.token.slice(0, 64));
        if (known) { // same session again: reconnect
          if (known.id === me || (known.connected && known.conn?.open && now() - known.lastSeen < 2500)) return reject('This player is already in the room.');
          known.conn?.close(); player = known;
        } else {
          if (started) return reject('That battle has already started.');
          if (players.length >= size) return reject('Room is full.');
          // random teams: fill A, B, A, B
          const order = random && teams ? [0, 2, 1, 3] : [0, 1, 2, 3];
          const slot = order.find(s => !players.some(p => p.slot === s));
          let id; do id = 'p' + Math.floor(Math.random() * 1e6); while (players.some(p => p.id === id));
          player = { id, slot, name: cleanName(m.name), ready: random, token: m.token.slice(0, 64) };
          players.push(player);
        }
        Object.assign(player, { conn, connected: true, lastSeen: now() });
        conns.set(player.id, conn);
        send(conn, { t: 'welcome', id: player.id });
        publishLobby();
        if (started) resume(conn, player);
        else if (random && players.length === size) start();
        return;
      }
      if (player.conn !== conn) return;
      player.lastSeen = now();
      switch (m.t) {
        case 'ping': send(conn, { t: 'pong', c: m.c }); break;
        case 'ready': if (!started) { player.ready = !!m.v; publishLobby(); } break;
        case 'chat': if (!random && !started) say(player, m.text); break;
        case 'loaded': onLoaded(player, m.car); break;
        case 'car': onCar(player, m.car, m.done); break;
        case 's': if (phase === 'go') { broadcast({ ...m, id: player.id }, player.id); game.state?.(player.id, m); } break;
        case 'g': if (phase === 'go' && !over && m.d && typeof m.d === 'object') game.fromPlayer?.(player.id, m.d); break;
        case 'bye': remove(player); break;
      }
    });
    conn.on('close', () => { clearTimeout(helloTimer); if (player?.conn === conn && !closed) lost(player); });
  }
  // bring a reconnected (or very slow) player up to date
  function resume(conn, p) {
    send(conn, startData);
    if (phase === 'pick') send(conn, { t: 'pick', ms: Math.max(0, pickEnds - now()) });
    if (phase === 'go') { send(conn, { t: 'go', cars, players: roster() }); if (result) send(conn, result); else game.rejoined?.(p.id); }
  }
  function lost(p) {
    if (!p.connected) return;
    p.connected = false; p.lostAt = now();
    p.conn?.close(); conns.delete(p.id);
    if (!started) return remove(p);
    publishLobby(); checkLoaded(); checkPicks();
  }
  function remove(p) {
    if (!players.includes(p)) return;
    p.conn?.close(); conns.delete(p.id);
    players = players.filter(q => q !== p);
    broadcast({ t: 'left', id: p.id }); emit('left', p.id); publishLobby();
    // nobody left to fight before the match even began: call it off instead of awarding a win
    if (started && phase !== 'go' && (players.length < 2 || (teams && new Set(players.map(q => teamOf(q.slot))).size < 2))) {
      broadcast({ t: 'closing', reason: 'Not enough players left to start the match.' });
      setTimeout(() => shutdown('Not enough players left to start the match.'), 200);
      phase = 'cancelled'; clearTimeout(pickTimer); clearTimeout(loadTimer);
      return;
    }
    checkLoaded(); checkPicks();
  }
  function say(player, raw) {
    const text = cleanText(raw);
    if (!text || now() - (player.lastChat || 0) < 500) return;
    player.lastChat = now();
    const msg = { t: 'chat', id: player.id, name: player.name, text };
    broadcast(msg); emit('chat', msg);
  }
  function canStart() {
    if (players.length < 2 || !players.every(p => p.ready && p.connected)) return false;
    return !teams || new Set(players.map(p => teamOf(p.slot))).size === 2;
  }
  function start() {
    if (!isHost || started || !canStart()) return;
    started = true; phase = 'loading';
    players.forEach(p => { p.loaded = false; p.done = false; p.car = 0; });
    startData = { t: 'start', map, teams, players: roster() };
    broadcast(startData);
    loadTimer = setTimeout(beginPick, LOAD_LIMIT);
    emit('start', { map, teams });
  }
  function onLoaded(p, car) {
    if (!started) return;
    const first = !p.loaded; p.loaded = true;
    if (first && phase !== 'go') p.car = carId(car);
    if (phase === 'loading') checkLoaded();
    else if (phase === 'pick' && p.id !== me) send(p.conn, { t: 'pick', ms: Math.max(0, pickEnds - now()) });
  }
  function checkLoaded() { if (isHost && phase === 'loading' && players.every(p => p.loaded || !p.connected)) beginPick(); }
  function beginPick() {
    if (closed || phase !== 'loading') return;
    phase = 'pick'; clearTimeout(loadTimer);
    pickEnds = now() + PICK_MS;
    players.forEach(p => { p.lastSeen = now(); });
    broadcast({ t: 'pick', ms: PICK_MS }); emit('pick', PICK_MS);
    pickTimer = setTimeout(go, PICK_MS + PICK_GRACE);
    checkPicks();
  }
  // every highlight change is sent, so on time-out the host already has each player's current car
  function onCar(p, car, done) {
    if (!started || phase === 'go' || p.done) return;
    p.car = carId(car);
    if (done && phase === 'pick') { p.done = true; publishPicks(); checkPicks(); }
  }
  function publishPicks() { const done = players.filter(p => p.done).map(p => p.id); broadcast({ t: 'picks', done }); emit('picks', done); }
  function checkPicks() { if (isHost && phase === 'pick' && players.every(p => p.done || !p.connected)) go(); }
  function go() {
    if (closed || phase !== 'pick') return;
    phase = 'go'; clearTimeout(pickTimer);
    players.forEach(p => { p.lastSeen = now(); });
    cars = Object.fromEntries(players.map(p => [p.id, p.car]));
    const list = roster();
    broadcast({ t: 'go', cars, players: list }); emit('go', { cars, players: list });
  }
  function finish(winners) {
    if (!isHost || phase !== 'go' || over) return;
    over = true;
    result = { t: 'over', winners };
    broadcast(result); emit('over', { winners, me });
  }

  // ---------------- guest ----------------
  // Resolves once the host has accepted us; rejects with type 'peer-unavailable' or 'refused'.
  function join(code, playerName) {
    isHost = false; room = code; name = cleanName(playerName); retries = 0;
    return new Promise(async (resolve, reject) => {
      let settled = false;
      const done = err => { if (settled) return; settled = true; if (err) { shutdown(); reject(err); } else resolve(); };
      const fail = (type, message) => Object.assign(new Error(message), { type });
      try { peer = await open(); } catch (e) { return done(e); }
      if (closed) return done(fail('cancelled', 'Cancelled'));
      keepSignalling(peer);
      peer.on('error', e => {
        if (e.type === 'peer-unavailable') { if (started) return retry(); done(fail(e.type, 'Room not found.')); }
        else emit('status', 'Network error: ' + e.type);
      });
      let lastPing = 0;
      timer = setInterval(() => {
        if (!hostConn) return;
        if (now() - lastPing > 1000) { lastPing = now(); send(hostConn, { t: 'ping', c: now() }); }
        if (hostConn.lastSeen && now() - hostConn.lastSeen > (started && phase !== 'go' ? 45000 : 10000)) { hostConn.lastSeen = 0; hostConn.close(); retry(); }
      }, 500);
      connect();

      function connect() {
        clearTimeout(joinTimer);
        // PeerJS cannot open a connection while its signalling socket is down
        const conn = peer.disconnected ? null : peer.connect(PREFIX + room, { reliable: true, serialization: 'json' });
        if (!conn) {
          try { peer.reconnect(); } catch { /* socket still closing */ }
          joinTimer = setTimeout(retry, 2500);
          return;
        }
        hostConn = conn;
        joinTimer = setTimeout(() => {
          if (conn.welcomed || closed) return;
          if (started) return retry();
          done(fail('timeout', 'Connection timed out. A firewall or mobile network may be blocking peer-to-peer traffic.'));
        }, 10000);
        conn.on('open', () => { conn.lastSeen = now(); send(conn, { t: 'hello', name, token }); });
        conn.on('data', m => {
          if (conn !== hostConn || !m || typeof m !== 'object') return;
          conn.lastSeen = now();
          switch (m.t) {
            case 'welcome': conn.welcomed = true; retries = 0; me = String(m.id); clearTimeout(joinTimer); done(); break;
            case 'reject': { const r = String(m.reason).slice(0, 80); if (!settled) done(fail('refused', r)); else shutdown(r); break; }
            case 'lobby':
              if (Array.isArray(m.players)) {
                players = cleanRoster(m.players);
                teams = !!m.teams; random = !!m.random; size = num(m.size, 4) ? m.size : 4; map = String(m.map);
                emit('lobby', lobbyState());
              }
              break;
            case 'chat': emit('chat', { id: String(m.id), name: cleanName(m.name), text: cleanText(m.text) }); break;
            case 'pong': if (num(m.c, 1e13)) emit('ping', Math.round(now() - m.c)); break;
            case 'start':
              if (Array.isArray(m.players) && !started) {
                started = true; phase = 'loading'; teams = !!m.teams; map = String(m.map); players = cleanRoster(m.players);
                emit('start', { map, teams });
              }
              break;
            case 'pick': if (phase !== 'go') { phase = 'pick'; pickEnds = now() + (num(m.ms, PICK_MS) ? m.ms : PICK_MS); emit('pick', pickEnds - now()); } break;
            case 'picks': if (Array.isArray(m.done)) emit('picks', m.done); break;
            case 'go':
              if (phase !== 'go' && Array.isArray(m.players) && m.cars && typeof m.cars === 'object') {
                phase = 'go'; players = cleanRoster(m.players);
                cars = Object.fromEntries(players.map(p => [p.id, carId(m.cars[p.id])]));
                emit('go', { cars, players: roster() });
              }
              break;
            case 'over': if (!over && Array.isArray(m.winners)) { over = true; result = m; emit('over', { winners: m.winners, me }); } break;
            case 's': if (phase === 'go' && typeof m.id === 'string') game.state?.(m.id, m); break;
            case 'g': if (m.d && typeof m.d === 'object') game.fromHost?.(m.d); break;
            case 'left': players = players.filter(p => p.id !== m.id); emit('left', String(m.id)); break;
            case 'closing': shutdown(m.reason ? String(m.reason).slice(0, 80) : 'The host closed the room.'); break;
          }
        });
        conn.on('close', () => { if (conn === hostConn && !closed && (conn.welcomed || started)) retry(); });
      }
      function retry() {
        if (closed || retryPending) return;
        if (++retries > 3) return shutdown('Lost connection to the host. The room has closed.');
        emit('status', `Connection lost. Reconnecting (${retries}/3)…`);
        retryPending = true;
        setTimeout(() => { retryPending = false; if (!closed) { hostConn?.close(); connect(); } }, 1500);
      }
    });
  }

  return {
    host, join, canStart, start, finish,
    bind(handlers) { game = handlers; },
    get isHost() { return isHost; }, get me() { return me; }, get players() { return players; }, get teams() { return teams; },
    get started() { return started; }, get over() { return over; }, get map() { return map; }, get room() { return room; },
    get state() { return lobbyState(); }, get phase() { return phase; },
    get pickLeft() { return Math.max(0, pickEnds - now()); }, get goData() { return cars && { cars, players: roster() }; },
    get linked() { return isHost || !!hostConn?.open; },
    ready() { const p = players.find(p => p.id === me); if (p && !isHost) send(hostConn, { t: 'ready', v: !p.ready }); },
    setTeams(v) { if (isHost && !started && !random) { teams = !!v; publishLobby(); } },
    setMap(v) { if (isHost && !started) { map = v; publishLobby(); } },
    // host only: move a player to a seat, swapping if it is taken
    move(id, seat) {
      const p = players.find(p => p.id === id);
      if (!isHost || started || !p || ![0, 1, 2, 3].includes(seat)) return;
      const other = players.find(q => q.slot === seat);
      if (other) other.slot = p.slot;
      p.slot = seat; publishLobby();
    },
    chat(text) { if (isHost) say(players[0], text); else send(hostConn, { t: 'chat', text: cleanText(text) }); },
    loaded(car) {
      if (!isHost) return send(hostConn, { t: 'loaded', car });
      const p = players.find(p => p.id === me); if (p) onLoaded(p, car);
    },
    pickCar(car, done) {
      if (!isHost) return send(hostConn, { t: 'car', car, done });
      const p = players.find(p => p.id === me); if (p) onCar(p, car, done);
    },
    sendState(m) { if (isHost) broadcast({ t: 's', id: me, ...m }); else send(hostConn, { t: 's', ...m }); },
    toHost(d) { if (!isHost) send(hostConn, { t: 'g', d }); },
    toAll(d) { if (isHost) broadcast({ t: 'g', d }); },
    toPlayer(id, d) { if (isHost) send(conns.get(id), { t: 'g', d }); },
    leave() {
      if (closed) return;
      if (isHost) broadcast({ t: 'closing' }); else send(hostConn, { t: 'bye' });
      const p = peer; peer = null; closed = true; clearInterval(timer); clearTimeout(joinTimer); clearTimeout(loadTimer); clearTimeout(pickTimer);
      setTimeout(() => p?.destroy(), 200);
      conns.clear();
    },
  };
}
