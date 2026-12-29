/* Iron Clash inside PlayFlex: pre-game menu, settings, rooms, matchmaking and results.
   The game itself (3D engine, maps, cars) is loaded only when a match or practice starts.
   Room codes start with 0 so invites can be told apart from Steel Dominion's. */
const DIR = './';
const MODES = { solo: { size: 2, teams: false, label: 'Solo · 1 vs 1' }, duo: { size: 4, teams: true, label: 'Duo · 2 vs 2' } };
const SKIN = ['Orange', 'Blue', 'Green', 'Purple'];
// ids match ic-maps.js; Sky Park has no weapons, so it is practice only
const MAPS = [['foundry', 'Industrial Zone'], ['desert', 'Dust Canyon'], ['city', 'Downtown Night'], ['frost', 'Frostbite Base']];
const PRACTICE_MAPS = [...MAPS, ['parkour', 'Sky Park (parkour)']];
const KEY = 'ironclash';   // the game's own settings storage
const DEFAULTS = { gfx: 'auto', controls: 'classic', sfx: 80, music: 30, aim: 100, steer: 100, camDist: 100, respawn: 15, shake: true, fps: false };
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

let api = null;       // provided by app.js
let net = null;       // current peer-to-peer session
let rooms = null;     // multiplayer.js module
let screen = null;    // lobby / searching overlay
let frame = null;     // game overlay
let probeTimer = null;
let recorded = false;
let busy = false;

export function initIron(context) {
  api = context;
  addEventListener('pagehide', () => net?.leave());
}
export const ironBusy = () => Boolean(net || frame);

const esc = (s) => api.esc(s);
const option = (id, title, text) => `<button class="card mode" data-sd="${id}"><b>${title}</b><span class="muted small">${text}</span></button>`;
function choose(title, options, handlers) {
  const d = api.modal(`<h2>${title}</h2><div class="modes">${options.map((o) => option(...o)).join('')}</div>`);
  d.onclick = (e) => { const id = e.target.closest('[data-sd]')?.dataset.sd; if (id) handlers[id](); };
}

/* ---------- menus ---------- */
export function openIronMenu() {
  choose('Iron Clash', [
    ['practice', 'Practice Mode', 'Pick a vehicle and shoot targets.'],
    ['multi', 'Multiplayer', 'One life each, 2 to 4 players.'],
    ['settings', 'Game Settings', 'Graphics, controls and sound.']
  ], { practice: practiceMenu, multi: multiplayerMenu, settings: settingsMenu });
}
function practiceMenu() {
  choose('Practice map', PRACTICE_MAPS.map(([id, name]) => [id, name, id === 'parkour' ? 'Drive, jump and collect stars.' : 'Drive and shoot targets.']),
    Object.fromEntries(PRACTICE_MAPS.map(([id]) => [id, () => { fullscreen(); api.closeModal(); if (canPlay()) launch('practice', id); }])));
}
function multiplayerMenu() {
  choose('Multiplayer', [
    ['create', 'Create Room', 'Host a private match and invite friends.'],
    ['join', 'Join Room', 'Enter a friend’s 6-digit code.'],
    ['random', 'Random Match', 'Get paired with players searching now.']
  ], {
    create: () => { api.closeModal(); createRoom(); },
    join: joinDialog,
    random: () => choose('Random Match', [['solo', MODES.solo.label, 'You against one random player.'], ['duo', MODES.duo.label, 'You and a random teammate against another pair.']],
      { solo: () => { fullscreen(); api.closeModal(); search('solo'); }, duo: () => { fullscreen(); api.closeModal(); search('duo'); } })
  });
}
function joinDialog() {
  const d = api.modal(`<h2>Join Room</h2><form class="stack"><label for="ic-code">6-digit room code</label><input id="ic-code" inputmode="numeric" maxlength="6" autocomplete="off"><button class="btn primary">Join</button></form>`);
  d.querySelector('form').onsubmit = (e) => { e.preventDefault(); joinIronRoom(d.querySelector('#ic-code').value.trim()); };
}
function settingsMenu() {
  const v = { ...DEFAULTS, ...read() };
  const select = (key, label, options) => `<label class="switch"><span>${label}</span><select data-g="${key}">${options.map(([o, t]) => `<option value="${o}" ${String(o) === String(v[key]) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const range = (key, label, min, max) => `<label class="switch"><span>${label}</span><input type="range" data-g="${key}" min="${min}" max="${max}" value="${Number(v[key])}"></label>`;
  const check = (key, label) => `<label class="switch"><span>${label}</span><input type="checkbox" role="switch" data-g="${key}" ${v[key] ? 'checked' : ''}></label>`;
  const d = api.modal(`<h2>Game Settings</h2><p class="muted small">Saved on this device. Use Low or Medium on an older phone.</p><div class="stack">
    ${select('gfx', 'Graphics quality', [['auto', 'Auto (recommended)'], [0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']])}
    ${select('controls', 'Touch controls', [['classic', 'Original buttons'], ['joystick', 'Joystick mode']])}
    ${range('sfx', 'Sound effects', 0, 100)}${range('music', 'Music', 0, 100)}${range('aim', 'Aim / camera sensitivity', 30, 250)}
    ${range('steer', 'Joystick sensitivity', 50, 200)}${range('camDist', 'Camera distance', 70, 160)}
    ${select('respawn', 'Power-up respawn (when you host)', [[8, '8 s'], [15, '15 s'], [30, '30 s']])}
    ${check('shake', 'Camera shake')}${check('fps', 'Show FPS')}</div><button class="btn primary" id="ic-done">Done</button>`);
  d.querySelector('#ic-done').onclick = openIronMenu;
  d.onchange = (e) => {
    const key = e.target.dataset.g;
    if (!key) return;
    const value = e.target.type === 'checkbox' ? e.target.checked : typeof DEFAULTS[key] === 'number' ? Number(e.target.value) : e.target.value;
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [key]: value })); } catch { api.toast('This browser is blocking saved settings.', 'error'); }
  };
}

/* ---------- loading the networking on demand ---------- */
function script(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => { s.remove(); reject(new Error('Could not load ' + src)); };
    document.head.append(s);
  });
}
async function loadRooms() {
  if (!window.Peer) await script(DIR + 'sd-peerjs.min.js');
  rooms ||= await import(DIR + 'ic-room.js');
}
function session() {
  let self = null;
  const mine = (fn) => (...args) => { if (net === self) fn(...args); };
  self = rooms.createRoomNet({
    status: mine((text) => api.toast(text, 'error')),
    lobby: mine(() => { if (!frame) drawLobby(); }),
    chat: mine(addChat),
    start: mine(({ map }) => launch('multi', map)),
    over: mine(finish),
    closed: mine((reason) => {
      if (self.over) return;
      const retry = !self.started && self.state.random && self.state.size;
      const mode = self.state.teams ? 'duo' : 'solo';
      close();
      if (retry) return search(mode);
      api.toast(reason, 'error');
    })
  });
  return self;
}
const random = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const roomCode = () => '0' + String(random(100000)).padStart(5, '0');
const randomMap = () => MAPS[random(MAPS.length)][0];
const canPlay = () => {
  if (frame || busy) return false;
  if (net) { close(); }
  if (!navigator.onLine) { api.toast('You appear to be offline.', 'error'); return false; }
  return true;
};

/* ---------- private rooms ---------- */
async function createRoom() {
  if (!canPlay()) return;
  busy = true;
  showScreen('<h2>Creating room…</h2><div class="spinner"></div>');
  try {
    await loadRooms();
    for (let attempt = 0; ; attempt++) {
      net = session();
      try { await net.host(roomCode(), api.gamertag(), { map: MAPS[0][0] }); break; }
      catch (e) { if (e.type !== 'unavailable-id' || attempt > 3) throw e; }
      if (!screen) return;
    }
    drawLobby();
  } catch (e) { console.error(e); close(); api.toast('Couldn’t create a room. ' + (e.message || ''), 'error'); }
  finally { busy = false; }
}
export async function joinIronRoom(code) {
  if (!/^\d{6}$/.test(code)) return api.toast('Room codes are 6 digits.', 'error');
  if (!canPlay()) return;
  busy = true;
  api.closeModal();
  showScreen('<h2>Joining room…</h2><div class="spinner"></div>');
  try {
    await loadRooms();
    net = session();
    await net.join(code, api.gamertag());
    drawLobby();
  } catch (e) { console.error(e); close(); api.toast(e.message || 'Couldn’t join that room.', 'error'); }
  finally { busy = false; }
}

/* ---------- random matchmaking (PeerJS only) ----------
   Public rooms have fixed IDs. Join the first open one; if none exists, host it and wait. */
async function search(mode) {
  if (!canPlay()) return;
  const { size, teams, label } = MODES[mode];
  showScreen(`<h2>${label}</h2><div class="spinner"></div><p id="sd-count" role="status">Looking for players…</p><button class="btn ghost" data-sd="cancel">Cancel</button>`, 'search');
  const own = screen;
  try {
    await loadRooms();
    let retried = false;
    for (let i = 0; i < 20 && screen === own; i++) {
      const id = `mm-${mode}-${i}`;
      net = session();
      try { await net.join(id, api.gamertag()); if (screen === own) drawLobby(); return; }
      catch (e) {
        if (screen !== own) return;
        if (e.type === 'refused' || e.type === 'timeout') continue;
        if (e.type !== 'peer-unavailable') throw e;
      }
      net = session();
      try { await net.host(id, api.gamertag(), { random: true, size, teams, map: randomMap() }); if (screen === own) { drawLobby(); watchLowerRooms(mode, i); } return; }
      catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (!retried) { retried = true; i -= 1; }
      }
    }
    if (screen === own) { close(); api.toast('All match queues are busy. Try again shortly.', 'error'); }
  } catch (e) { console.error(e); if (screen === own) { close(); api.toast('Matchmaking failed. ' + (e.message || ''), 'error'); } }
}
/* Two players must not wait in different rooms: a lone host keeps checking the earlier ones. */
function watchLowerRooms(mode, index) {
  if (!index) return;
  const host = net;
  probeTimer = setTimeout(async () => {
    for (let j = 0; j < index; j++) {
      if (net !== host || host.started || host.players.length > 1) break;
      const probe = session();
      try {
        await probe.join(`mm-${mode}-${j}`, api.gamertag());
        if (net !== host || host.players.length > 1 || host.started) { probe.leave(); break; }
        host.leave(); net = probe; drawLobby(); return;
      } catch { probe.leave(); }
    }
    if (net === host && !host.started) watchLowerRooms(mode, index);
  }, 12000);
}

/* ---------- lobby ---------- */
function showScreen(html, kind = 'plain') {
  if (!screen) {
    screen = document.createElement('div');
    screen.className = 'sd-screen';
    document.body.append(screen);
    screen.addEventListener('click', onScreenClick);
    screen.addEventListener('change', (e) => { if (e.target.dataset.move) net?.move(e.target.dataset.move, Number(e.target.value)); });
  }
  screen.dataset.kind = kind;
  screen.innerHTML = `<div class="panel stack sd-panel">${html}</div>`;
}
function drawLobby() {
  if (!net || !screen) return;
  const s = net.state;
  if (s.random) {
    const count = screen.querySelector('#sd-count');
    if (count) count.textContent = `${s.players.length} of ${s.size} players found…`;
    return;
  }
  if (screen.dataset.kind !== 'lobby') {
    showScreen(`<div class="row between"><h2>Room</h2><button class="btn ghost" data-sd="cancel">Leave</button></div>
      <div class="preview"><span class="muted small">Room code</span><b class="sd-code">${esc(s.room)}</b>
        <div class="row wrap center"><button class="btn ghost" data-sd="copy">Copy invite link</button><button class="btn ghost" data-sd="invite">Invite a friend</button></div></div>
      <div id="ic-map" class="row wrap center"></div><div id="sd-teams" class="row wrap center"></div><div id="sd-seats"></div><p id="sd-hint" class="muted small" role="status"></p>
      <div id="sd-action" class="stack"></div>
      <div id="sd-chat" class="sd-chat" aria-live="polite"></div>
      <form id="sd-say" class="row"><input class="grow" maxlength="200" placeholder="Message the room" aria-label="Room message"><button class="btn primary">Send</button></form>`, 'lobby');
    screen.querySelector('#sd-say').onsubmit = (e) => {
      e.preventDefault();
      const input = e.target.querySelector('input');
      if (input.value.trim()) net?.chat(input.value);
      input.value = '';
    };
  }
  const me = s.players.find((p) => p.id === s.me);
  const seat = (i) => {
    const p = s.players.find((x) => x.slot === i);
    if (!p) return `<div class="sd-seat empty">Seat ${i + 1} · open</div>`;
    const move = s.isHost && s.teams ? `<select data-move="${p.id}" aria-label="Move ${esc(p.name)}">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${n === i ? 'selected' : ''}>Team ${n < 2 ? 'A' : 'B'} · seat ${n + 1}</option>`).join('')}</select>` : '';
    return `<div class="sd-seat"><span class="grow"><b>${esc(p.name)}</b>${p.id === s.me ? ' (you)' : ''}<span class="muted small">${SKIN[i]} · ${p.id === 'p0' ? 'Host' : p.ready ? 'Ready' : 'Not ready'}</span></span>${move}</div>`;
  };
  screen.querySelector('#sd-seats').innerHTML = s.teams
    ? `<div class="sd-sides"><div><h3>Team A</h3>${seat(0)}${seat(1)}</div><div><h3>Team B</h3>${seat(2)}${seat(3)}</div></div>`
    : [0, 1, 2, 3].map(seat).join('');
  const mapName = MAPS.find(([id]) => id === s.map)?.[1] || MAPS[0][1];
  screen.querySelector('#ic-map').innerHTML = s.isHost
    ? MAPS.map(([id, name]) => `<button class="chip-btn${id === s.map ? ' on' : ''}" data-sd="map" data-map="${id}">${name}</button>`).join('')
    : `<span class="chip">Map: ${mapName}</span>`;
  screen.querySelector('#sd-teams').innerHTML = s.isHost
    ? `<button class="chip-btn${s.teams ? '' : ' on'}" data-sd="ffa">Every car for itself</button><button class="chip-btn${s.teams ? ' on' : ''}" data-sd="teams">Teams (2 vs 2)</button>`
    : `<span class="chip">${s.teams ? 'Teams (2 vs 2)' : 'Every car for itself'}</span>`;
  screen.querySelector('#sd-action').innerHTML = s.isHost
    ? `<button class="btn primary" data-sd="start" ${net.canStart() ? '' : 'disabled'}>Start match</button>`
    : `<button class="btn primary" data-sd="ready">${me?.ready ? 'Not ready' : 'Ready'}</button>`;
  screen.querySelector('#sd-hint').textContent = !s.isHost ? 'Waiting for the host to start.'
    : s.players.length < 2 ? 'You need at least 2 players.'
      : net.canStart() ? 'Everyone is ready.' : s.teams && !(s.players.some((p) => p.slot < 2) && s.players.some((p) => p.slot > 1)) ? 'Put at least one player on each team.' : 'Waiting for everyone to be ready.';
}
function addChat(m) {
  const log = screen?.querySelector('#sd-chat');
  if (!log) return;
  const line = document.createElement('p');
  const who = document.createElement('b');
  who.textContent = m.name + ': ';
  line.append(who, document.createTextNode(m.text));
  log.append(line);
  while (log.children.length > 50) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}
function onScreenClick(e) {
  const id = e.target.closest('[data-sd]')?.dataset.sd;
  if (!id) return;
  if (id === 'cancel') return close();
  if (!net) return;
  if (id === 'ready') { fullscreen(); net.ready(); }
  if (id === 'start') { fullscreen(); net.start(); }
  if (id === 'map') net.setMap(e.target.closest('[data-map]').dataset.map);
  if (id === 'ffa') net.setTeams(false);
  if (id === 'teams') net.setTeams(true);
  if (id === 'copy') {
    const link = `${location.origin}${location.pathname}#/join/${net.room}`;
    navigator.clipboard?.writeText(link).then(() => api.toast('Invite link copied.'), () => api.modal(`<h2>Invite link</h2><p>${esc(link)}</p>`));
  }
  if (id === 'invite') inviteDialog();
}
async function inviteDialog() {
  const d = api.modal('<h2>Invite a friend</h2><div id="sd-friends" class="stack">Loading…</div>');
  const code = net.room;
  try {
    const friends = await api.friends();
    const box = d.querySelector('#sd-friends');
    box.innerHTML = friends.length ? friends.map((f) => `<div class="row">${f.avatar}<b class="grow">${esc(f.name)}</b><button class="btn ghost" data-friend="${f.uid}">Invite</button></div>`).join('') : '<p class="muted">Add friends first, or share the invite link.</p>';
    box.onclick = async (e) => {
      const b = e.target.closest('[data-friend]');
      if (!b) return;
      b.disabled = true;
      try { await api.invite(b.dataset.friend, code); b.textContent = 'Invited'; }
      catch (err) { console.error(err); b.disabled = false; api.toast('Invite not sent.', 'error'); }
    };
  } catch (err) { console.error(err); d.querySelector('#sd-friends').textContent = 'Couldn’t load your friends.'; }
}

/* ---------- the game frame ---------- */
function fullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch(() => {});
}
const landscape = () => screenOrientation()?.lock?.('landscape').catch(() => {});
const screenOrientation = () => window.screen.orientation;

function launch(mode, map) {
  if (frame) return;
  clearTimeout(probeTimer);
  api.closeModal();
  screen?.remove(); screen = null;
  recorded = false;
  frame = document.createElement('div');
  frame.className = 'sd-game';
  frame.innerHTML = `<iframe title="Iron Clash" src="${DIR}ic-game.html" allow="fullscreen; autoplay"></iframe>
    <button class="btn sd-exit">✕ Cancel</button>
    <div class="sd-rotate"><b>Turn your phone sideways</b><button class="btn primary" data-a="rotate">Go full screen</button><button class="btn ghost" data-a="skip">Play like this</button></div>`;
  window.IronLaunch = {
    mode, map, net: mode === 'multi' ? net : null, name: api.gamertag(), exit: leave,
    fullscreen: () => { fullscreen(); setTimeout(landscape, 300); },
    ready: () => { frame?.querySelector('.sd-exit').remove(); frame?.querySelector('iframe').focus(); }
  };
  frame.querySelector('.sd-exit').onclick = leave;
  frame.querySelector('.sd-rotate').onclick = (e) => {
    const action = e.target.dataset.a;
    if (action === 'rotate') { fullscreen(); setTimeout(landscape, 300); }
    if (action === 'skip') e.currentTarget.remove();
  };
  document.body.append(frame);
  api.setMusic(false);
  setTimeout(landscape, 400);
}
async function record(outcome) {
  if (recorded) return true;
  recorded = true;
  try { await api.recordResult(outcome); return true; }
  catch (err) { console.error(err); api.toast('This result couldn’t be saved.', 'error'); return false; }
}
async function finish({ winners, me }) {
  if (!winners.length) return;   // nobody survived: a draw is not recorded
  await record(winners.includes(me) ? 'win' : 'loss');
}
function leave() {
  if (!(net?.started && !net.over)) return close();
  const d = api.modal(`<h2>Leave the match?</h2><p class="muted">It counts as a loss.${net.isHost ? ' You are the host, so the match also ends for everyone else.' : ''}</p><div class="row end"><button class="btn ghost" data-a="stay">Stay</button><button class="btn danger" data-a="go">Leave</button></div>`);
  d.onclick = (e) => {
    if (e.target.dataset.a === 'stay') api.closeModal();
    if (e.target.dataset.a === 'go') { api.closeModal(); record('loss'); close(); }
  };
}
export function close() {
  clearTimeout(probeTimer);
  const had = Boolean(frame);
  net?.leave(); net = null;
  screen?.remove(); screen = null;
  frame?.remove(); frame = null;
  window.IronLaunch = null;
  if (had) {
    screenOrientation()?.unlock?.();
    api.setMusic(true);
    api.refresh();
  }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
