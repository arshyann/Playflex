// Peer-to-peer rooms over PeerJS / WebRTC data channels. Owned by the PlayFlex page (lobby,
// matchmaking, room chat); the game frame binds to the same session when a battle starts.
// Star topology: guests connect to the host, who owns membership, seats, health, hits and the
// result. This is not a cheat-proof server: a modified client or host can lie.
const PREFIX = 'playflex-sd-v1-';
const MAX_PLAYERS = 4, REJOIN_WINDOW = 20000, LOAD_LIMIT = 90000;
// team battles: seats 0-1 are team A, seats 2-3 are team B
export const teamOf = slot => Math.floor(slot / 2);
const TEAM_SPAWN = [0, 3, 2, 1]; // teammates start on the same side of the map

const num = (v, lim = 1e4) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const vec = (a, n, lim) => Array.isArray(a) && a.length === n && a.every(v => num(v, lim));
const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Player';
const cleanText = s => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
const validState = m => num(m.seq, 1e9) && num(m.ts, 1e13) && vec(m.p, 3, 300) && vec(m.q, 4, 1.01) && num(m.ty, 7) && num(m.ge, 1) && vec(m.tr, 2, 60) && num(m.sp, 60);
const validFire = m => num(m.sid, 1e9) && vec(m.o, 3, 320) && vec(m.d, 3, 1.01) && num(m.vt, 1e13);

function peerOptions() {
  // ?peer=host:port points at your own PeerServer; otherwise the public PeerJS cloud is used.
  const custom = new URLSearchParams(location.search).get('peer');
  const config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...(window.STEEL_ICE_SERVERS || [])] };
  if (!custom) return { config };
  const [host, port] = custom.split(':');
  return { host, port: Number(port) || 9000, path: '/', secure: location.protocol === 'https:', config };
}

// One instance per room. ui and game are two sets of handlers for the same events.
export function createNet(ui = {}) {
  let game = {};
  let peer = null, isHost = false, room = '', me = '', hostConn = null, lighting = 'afternoon';
  let started = false, going = false, over = false, teams = false, random = false, size = MAX_PLAYERS;
  let players = [], conns = new Map(), timer = null, loadTimer = null, closed = false, offset = 0, rtt = 0, bestRtt = Infinity, retries = 0, name = '', joinTimer = null, retryPending = false;
  let startData = null, result = null;
  const token = crypto.randomUUID?.() || String(Math.random()).slice(2);

  const emit = (event, ...args) => { ui[event]?.(...args); game[event]?.(...args); };
  const now = () => performance.now();
  const hostNow = () => now() + offset;
  const timeout = () => (started && !going ? 45000 : 8000); // loading the battlefield can stall a phone
  const send = (c, m) => { if (c?.open) try { c.send(m); } catch { /* channel closing */ } };
  const broadcast = (m, except) => conns.forEach((c, id) => { if (id !== except) send(c, m); });
  const roster = () => players.map(({ token, lastSeen, lostAt, conn, ...p }) => p);
  const lobbyState = () => ({ room, players: roster(), me, isHost, started, teams, random, size });
  const publishLobby = () => { broadcast({ t: 'lobby', players: roster(), teams, random, size }); emit('lobby', lobbyState()); };

  function shutdown(reason) {
    if (closed) return; closed = true;
    clearInterval(timer); clearTimeout(joinTimer); clearTimeout(loadTimer);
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
    isHost = true; room = code; name = cleanName(playerName); me = 'p0'; offset = 0;
    random = !!options.random; teams = !!options.teams; size = options.size || MAX_PLAYERS;
    const p = await open(PREFIX + room);
    if (closed) { p.destroy(); return; }
    peer = p; keepSignalling(peer);
    players = [{ id: 'p0', slot: 0, name, ready: true, connected: true, hp: 1000, kills: 0, token }];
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
        player = players.find(p => p.token === m.token.slice(0, 64));
        if (player) { // same session again: reconnect
          if (player.id === me || (player.connected && player.conn?.open && now() - player.lastSeen < 2500)) { player = null; return reject('This player is already in the room.'); }
          player.conn?.close();
        } else {
          if (started) return reject('That battle has already started.');
          if (players.length >= size) return reject('Room is full.');
          // random teams: fill A, B, A, B
          const order = random && teams ? [0, 2, 1, 3] : [0, 1, 2, 3];
          const slot = order.find(s => !players.some(p => p.slot === s));
          let id; do id = 'p' + Math.floor(Math.random() * 1e6); while (players.some(p => p.id === id));
          player = { id, slot, name: cleanName(m.name), ready: random, hp: 1000, kills: 0, token: m.token.slice(0, 64) };
          players.push(player);
        }
        Object.assign(player, { conn, connected: true, lastSeen: now() });
        conns.set(player.id, conn);
        send(conn, { t: 'welcome', id: player.id });
        publishLobby();
        if (started) { send(conn, startData); if (going) send(conn, { t: 'go' }); if (result) send(conn, result); game.joined?.(player); }
        else if (random && players.length === size) start(lighting);
        return;
      }
      if (player.conn !== conn) return;
      player.lastSeen = now();
      switch (m.t) {
        case 'ping': if (num(m.c, 1e13)) send(conn, { t: 'pong', c: m.c, h: now() }); break;
        case 'ready': if (!started) { player.ready = !!m.v; publishLobby(); } break;
        case 'chat': if (!random && !started) say(player, m.text); break;
        case 'loaded': player.loaded = true; checkGo(); break;
        case 's': if (started && validState(m)) { broadcast({ ...m, id: player.id }, player.id); game.state?.(player.id, m); } break;
        case 'fire': if (going && !over && validFire(m)) game.fire?.(player.id, m); break;
        case 'bye': remove(player); break;
      }
    });
    conn.on('close', () => { clearTimeout(helloTimer); if (player?.conn === conn && !closed) lost(player); });
  }
  function lost(p) {
    if (!p.connected) return;
    p.connected = false; p.lostAt = now(); p.ready = false;
    p.conn?.close(); conns.delete(p.id);
    if (!started) return remove(p);
    publishLobby();
  }
  function remove(p) {
    p.conn?.close(); conns.delete(p.id);
    players = players.filter(q => q !== p);
    broadcast({ t: 'left', id: p.id }); emit('left', p.id); publishLobby();
    checkGo(); checkOver();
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
  function start(light) {
    if (!isHost || started || !canStart()) return;
    started = true; lighting = light;
    players.forEach(p => { p.hp = 1000; p.kills = 0; p.loaded = false; p.spawn = teams ? TEAM_SPAWN[p.slot] : p.slot; });
    startData = { t: 'start', lighting, teams, players: roster() };
    broadcast(startData);
    loadTimer = setTimeout(go, LOAD_LIMIT);
    emit('start', { lighting, teams, players: roster(), me });
  }
  function checkGo() { if (isHost && started && !going && players.every(p => p.loaded || !p.connected)) go(); }
  function go() {
    if (going || closed) return;
    going = true; clearTimeout(loadTimer);
    players.forEach(p => { p.lastSeen = now(); });
    broadcast({ t: 'go' }); emit('go');
    checkOver();
  }
  // Elimination: the battle ends when only one player, or one team, still has a tank.
  function checkOver() {
    if (!isHost || !going || over) return;
    const side = p => (teams ? teamOf(p.slot) : p.id);
    const alive = new Set(players.filter(p => p.hp > 0).map(side));
    if (alive.size > 1) return;
    over = true;
    const [winner] = alive;
    result = { t: 'over', winners: players.filter(p => side(p) === winner).map(p => p.id) };
    broadcast(result); emit('over', { winners: result.winners, me });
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
        if (hostConn.lastSeen && now() - hostConn.lastSeen > timeout()) { hostConn.lastSeen = 0; hostConn.close(); retry(); }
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
              if (Array.isArray(m.players) && m.players.length <= MAX_PLAYERS) {
                players = m.players.filter(p => p && num(p.slot, 3)).map(p => ({ ...p, name: cleanName(p.name) }));
                teams = !!m.teams; random = !!m.random; size = num(m.size, 4) ? m.size : 4;
                emit('lobby', lobbyState());
              }
              break;
            case 'chat': emit('chat', { id: String(m.id), name: cleanName(m.name), text: cleanText(m.text) }); break;
            case 'pong': if (num(m.c, 1e13) && num(m.h, 1e13)) { rtt = now() - m.c; if (rtt < bestRtt * 1.3) { bestRtt = Math.min(bestRtt, rtt); offset = m.h + rtt / 2 - now(); } } break;
            case 'start':
              if (Array.isArray(m.players)) {
                const rejoin = started; started = true; teams = !!m.teams; players = m.players; startData = m;
                emit('start', { lighting: m.lighting, teams, players: roster(), me, rejoin });
              }
              break;
            case 'go': if (!going) { going = true; emit('go'); } break;
            case 'over': if (!over && Array.isArray(m.winners)) { over = true; result = m; emit('over', { winners: m.winners, me }); } break;
            case 's': if (validState(m) && typeof m.id === 'string') game.state?.(m.id, m); break;
            case 'fire': if (validFire(m) && typeof m.id === 'string') game.fire?.(m.id, m); break;
            case 'hit': game.event?.(m); break;
            case 'left': emit('left', String(m.id)); break;
            case 'closing': shutdown('The host closed the room.'); break;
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
    host, join,
    bind(handlers) { game = handlers; },
    get isHost() { return isHost; }, get me() { return me; }, get players() { return players; }, get teams() { return teams; },
    get started() { return started; }, get going() { return going; }, get over() { return over; },
    get startData() { return startData && { ...startData, players: started ? roster() : [], me }; },
    get rtt() { return rtt; }, get room() { return room; }, get state() { return lobbyState(); },
    hostNow, broadcast, checkOver, canStart, start,
    ready() {
      const p = players.find(p => p.id === me); if (!p) return;
      if (!isHost) send(hostConn, { t: 'ready', v: !p.ready });
    },
    setTeams(v) { if (isHost && !started && !random) { teams = !!v; publishLobby(); } },
    // host only: move a player to a seat, swapping if it is taken
    move(id, seat) {
      const p = players.find(p => p.id === id);
      if (!isHost || started || !p || ![0, 1, 2, 3].includes(seat)) return;
      const other = players.find(q => q.slot === seat);
      if (other) other.slot = p.slot;
      p.slot = seat; publishLobby();
    },
    chat(text) { if (isHost) say(players[0], text); else send(hostConn, { t: 'chat', text: cleanText(text) }); },
    loaded() {
      if (!isHost) return send(hostConn, { t: 'loaded' });
      const p = players.find(p => p.id === me); if (p) p.loaded = true;
      checkGo();
    },
    sendState(m) { if (isHost) broadcast({ t: 's', id: me, ...m }); else send(hostConn, { t: 's', ...m }); },
    sendFire(m, from = me) { if (isHost) broadcast({ t: 'fire', ...m, id: from }, from); else send(hostConn, { t: 'fire', ...m }); },
    leave() {
      if (closed) return;
      if (isHost) broadcast({ t: 'closing' }); else send(hostConn, { t: 'bye' });
      const p = peer; peer = null; closed = true; clearInterval(timer); clearTimeout(joinTimer); clearTimeout(loadTimer);
      setTimeout(() => p?.destroy(), 200);
      conns.clear();
    },
  };
}
