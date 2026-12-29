/* PlayFlex: single-page app on Firebase Auth + Cloud Firestore (Spark plan). */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect,
  getRedirectResult, signOut, deleteUser, reauthenticateWithPopup
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, getDocFromServer, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, orderBy, limit, startAfter, onSnapshot, runTransaction, writeBatch, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { initSteel, openSteelMenu, joinRoom as joinSteelRoom, steelBusy, close as closeSteel } from './steel.js';
import { initIron, openIronMenu, joinIronRoom, ironBusy, close as closeIron } from './iron.js';

/* ============ 1. Config and state ============ */
const firebaseConfig = {
  apiKey: "AIzaSyBXtMDSA7sFlEabBg8R6e-TGnbVAv2JniI",
  authDomain: "playflex-a1413.firebaseapp.com",
  databaseURL: "https://playflex-a1413-default-rtdb.firebaseio.com", // unused: PlayFlex stores data in Firestore
  projectId: "playflex-a1413",
  storageBucket: "playflex-a1413.firebasestorage.app",
  messagingSenderId: "1099290262332",
  appId: "1:1099290262332:web:673c5ca9038e886e17bc39",
  measurementId: "G-G3PL53EL9Y" // kept for reference; Analytics is deliberately not initialised
};
const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);

const MIN_AGE = 13;               // keep in step with oldEnough() in firestore.rules
const PAGE_SIZE = 30;
const CATEGORIES = ['Arcade', 'Racing', 'Puzzle', 'Strategy', 'Multiplayer', 'Casual', 'Adventure', 'Party Games'];

/* Built-in artwork, used when the game pictures are not beside index.html. */
const GAME_ART = {
  steel_dominion: "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 640 360%22 preserveAspectRatio=%22xMidYMid slice%22%3E%3Cdefs%3E%3ClinearGradient id=%22s%22 x1=%220%22 y1=%220%22 x2=%220%22 y2=%221%22%3E%3Cstop offset=%220%22 stop-color=%22%23232a63%22/%3E%3Cstop offset=%22.55%22 stop-color=%22%23b4567a%22/%3E%3Cstop offset=%22.82%22 stop-color=%22%23ffb15c%22/%3E%3C/linearGradient%3E%3CradialGradient id=%22g%22%3E%3Cstop offset=%220%22 stop-color=%22%23fff3c4%22/%3E%3Cstop offset=%22.35%22 stop-color=%22%23ffc35a%22 stop-opacity=%22.75%22/%3E%3Cstop offset=%221%22 stop-color=%22%23ffc35a%22 stop-opacity=%220%22/%3E%3C/radialGradient%3E%3ClinearGradient id=%22h%22 x1=%220%22 y1=%220%22 x2=%220%22 y2=%221%22%3E%3Cstop offset=%220%22 stop-color=%22%23b7c47c%22/%3E%3Cstop offset=%221%22 stop-color=%22%235d6e43%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22640%22 height=%22360%22 fill=%22url(%23s)%22/%3E%3Ccircle cx=%22452%22 cy=%22150%22 r=%22140%22 fill=%22url(%23g)%22/%3E%3Ccircle cx=%22452%22 cy=%22150%22 r=%2246%22 fill=%22%23ffe3a1%22/%3E%3Cpath d=%22M0 236 96 162l74 48 92-70 102 82 78-46 92 58 106-66v192H0Z%22 fill=%22%234a3b6b%22 opacity=%22.8%22/%3E%3Cpath d=%22M0 268 122 214l96 34 120-42 134 50 168-50v154H0Z%22 fill=%22%232c2f4f%22/%3E%3Cpath d=%22M0 306q170-38 330-12t310-10v76H0Z%22 fill=%22%23191c30%22/%3E%3Cellipse cx=%22290%22 cy=%22318%22 rx=%22214%22 ry=%2214%22 fill=%22%23000%22 opacity=%22.45%22/%3E%3Cg transform=%22translate(92 182)%22%3E%3Crect x=%226%22 y=%2288%22 width=%22376%22 height=%2254%22 rx=%2227%22 fill=%22%23171a14%22/%3E%3Cg fill=%22%23545f48%22 stroke=%22%230e100c%22 stroke-width=%225%22%3E%3Ccircle cx=%2238%22 cy=%22115%22 r=%2219%22/%3E%3Ccircle cx=%2292%22 cy=%22117%22 r=%2221%22/%3E%3Ccircle cx=%22148%22 cy=%22117%22 r=%2221%22/%3E%3Ccircle cx=%22204%22 cy=%22117%22 r=%2221%22/%3E%3Ccircle cx=%22260%22 cy=%22117%22 r=%2221%22/%3E%3Ccircle cx=%22348%22 cy=%22112%22 r=%2219%22/%3E%3C/g%3E%3Cpath d=%22M8 90 44 58h280l66 32Z%22 fill=%22url(%23h)%22/%3E%3Cpath d=%22M106 60 130 16h124l46 44Z%22 fill=%22url(%23h)%22/%3E%3Cpath d=%22M258 26h188v17H278Z%22 fill=%22%238f9d5e%22/%3E%3Crect x=%22436%22 y=%2221%22 width=%2228%22 height=%2227%22 rx=%225%22 fill=%22%2368774a%22/%3E%3Crect x=%22158%22 y=%222%22 width=%2250%22 height=%2217%22 rx=%227%22 fill=%22%237c8a54%22/%3E%3Cpath d=%22M130 18h124%22 stroke=%22%23e8f0b8%22 stroke-width=%223%22 opacity=%22.7%22/%3E%3C/g%3E%3Cg transform=%22translate(567 216)%22%3E%3Ccircle r=%2254%22 fill=%22url(%23g)%22/%3E%3Cpath d=%22m0-24 7 16 22-6-14 15 16 11-20 1-2 20-10-17-16 11 7-19-19-6 20-6Z%22 fill=%22%23fff6d2%22/%3E%3C/g%3E%3Cg fill=%22%23ffd9a0%22 opacity=%22.5%22%3E%3Ccircle cx=%2280%22 cy=%22318%22 r=%224%22/%3E%3Ccircle cx=%22118%22 cy=%22334%22 r=%222.5%22/%3E%3Ccircle cx=%22520%22 cy=%22322%22 r=%223%22/%3E%3Ccircle cx=%22566%22 cy=%22338%22 r=%222%22/%3E%3C/g%3E%3C/svg%3E",
  iron_clash: "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 640 360%22 preserveAspectRatio=%22xMidYMid slice%22%3E%3Cdefs%3E%3ClinearGradient id=%22s%22 x1=%220%22 y1=%220%22 x2=%220%22 y2=%221%22%3E%3Cstop offset=%220%22 stop-color=%22%230a0d2a%22/%3E%3Cstop offset=%22.7%22 stop-color=%22%232a2475%22/%3E%3Cstop offset=%221%22 stop-color=%22%23126b8e%22/%3E%3C/linearGradient%3E%3ClinearGradient id=%22c%22 x1=%220%22 y1=%220%22 x2=%220%22 y2=%221%22%3E%3Cstop offset=%220%22 stop-color=%22%23ffbe4d%22/%3E%3Cstop offset=%22.55%22 stop-color=%22%23ff7417%22/%3E%3Cstop offset=%221%22 stop-color=%22%23a92f0b%22/%3E%3C/linearGradient%3E%3CradialGradient id=%22l%22%3E%3Cstop offset=%220%22 stop-color=%22%23fff%22/%3E%3Cstop offset=%22.25%22 stop-color=%22%238ff0ff%22 stop-opacity=%22.7%22/%3E%3Cstop offset=%221%22 stop-color=%22%238ff0ff%22 stop-opacity=%220%22/%3E%3C/radialGradient%3E%3ClinearGradient id=%22t%22 x1=%221%22 x2=%220%22%3E%3Cstop offset=%220%22 stop-color=%22%2346e0ff%22 stop-opacity=%22.9%22/%3E%3Cstop offset=%221%22 stop-color=%22%2346e0ff%22 stop-opacity=%220%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%22640%22 height=%22360%22 fill=%22url(%23s)%22/%3E%3Cg opacity=%22.8%22%3E%3Ccircle cx=%2292%22 cy=%2262%22 r=%2270%22 fill=%22url(%23l)%22/%3E%3Ccircle cx=%22548%22 cy=%2262%22 r=%2270%22 fill=%22url(%23l)%22/%3E%3C/g%3E%3Cpath d=%22M92 62 20 270h190ZM548 62 430 270h190Z%22 fill=%22%237fe9ff%22 opacity=%22.07%22/%3E%3Cpath d=%22M92 62v180M548 62v180%22 stroke=%22%233a3f7d%22 stroke-width=%227%22/%3E%3Cpath d=%22M0 226h640v36H0Z%22 fill=%22%231b1d4d%22/%3E%3Cg fill=%22%23e85bd6%22%3E%3Cpath d=%22M20 236h54v8H20zM180 236h54v8h-54zM340 236h54v8h-54zM500 236h54v8h-54z%22/%3E%3C/g%3E%3Cpath d=%22M0 262h640v98H0Z%22 fill=%22%2310122c%22/%3E%3Cpath d=%22M320 262 30 360M320 262l290 98M320 262v98M0 300h640%22 stroke=%22%234fd8f5%22 stroke-width=%222%22 opacity=%22.28%22/%3E%3Cg stroke=%22url(%23t)%22 stroke-linecap=%22round%22%3E%3Cpath d=%22M8 232h150%22 stroke-width=%226%22/%3E%3Cpath d=%22M30 268h104%22 stroke-width=%224%22/%3E%3Cpath d=%22M52 202h90%22 stroke-width=%223%22/%3E%3C/g%3E%3Cellipse cx=%22354%22 cy=%22312%22 rx=%22206%22 ry=%2213%22 fill=%22%23000%22 opacity=%22.5%22/%3E%3Cg transform=%22translate(146 148)%22%3E%3Cpath d=%22M6 106 40 74l74-8 52-46h112l68 48 62 14 14 54-20 18H24L4 134Z%22 fill=%22url(%23c)%22/%3E%3Cpath d=%22m176 32-36 34h72V32Zm50 0v34h100l-48-34Z%22 fill=%22%23131a3c%22/%3E%3Cpath d=%22M180 36h28%22 stroke=%22%23bfeeff%22 stroke-width=%224%22/%3E%3Cpath d=%22M196 20V2h62v18h116v15H258l-6-15Z%22 fill=%22%239aa6c4%22/%3E%3Cpath d=%22M44 80h72l50-52%22 fill=%22none%22 stroke=%22%23ffe0a6%22 stroke-width=%224%22 opacity=%22.8%22/%3E%3Crect x=%22392%22 y=%22100%22 width=%2230%22 height=%2214%22 rx=%226%22 fill=%22%23fff6cf%22/%3E%3Cg fill=%22%23080a18%22 stroke=%22%232c3158%22 stroke-width=%227%22%3E%3Ccircle cx=%2290%22 cy=%22138%22 r=%2240%22/%3E%3Ccircle cx=%22340%22 cy=%22138%22 r=%2240%22/%3E%3C/g%3E%3Cg fill=%22%23c6d0ee%22%3E%3Ccircle cx=%2290%22 cy=%22138%22 r=%2216%22/%3E%3Ccircle cx=%22340%22 cy=%22138%22 r=%2216%22/%3E%3C/g%3E%3Cg fill=%22%23ff7417%22%3E%3Ccircle cx=%2290%22 cy=%22138%22 r=%226%22/%3E%3Ccircle cx=%22340%22 cy=%22138%22 r=%226%22/%3E%3C/g%3E%3C/g%3E%3Ccircle cx=%22570%22 cy=%22254%22 r=%2244%22 fill=%22url(%23l)%22 opacity=%22.8%22/%3E%3Cg stroke=%22%23ffd36b%22 stroke-width=%223%22 stroke-linecap=%22round%22%3E%3Cpath d=%22m150 296-22 12M172 308l-12 16M140 280l-26-2%22/%3E%3C/g%3E%3C/svg%3E"
};
const PICTURE_MIRROR = 'https://arshyann.github.io/Playflex/';   // the pictures already live on GitHub Pages
const gameArt = (file, label, id) => `<img src="./${file}" alt="${label}" loading="lazy" decoding="async" data-art="${id}" data-file="${file}">`;
/* Image errors don't bubble, so listen in the capture phase. */
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!img.dataset?.art) return;
  const step = Number(img.dataset.step || 0);
  img.dataset.step = step + 1;
  if (step === 0) img.src = PICTURE_MIRROR + img.dataset.file;
  else if (step === 1) { img.style.objectFit = 'cover'; img.src = GAME_ART[img.dataset.art]; }
}, true);

/* Add real games here. Shape:
   { id, name, description, genre, art: '<img ...>' | '<svg>…</svg>', releaseDate: 'YYYY-MM-DD',
     status: 'available' | 'coming_soon', available: true|false, playCount (only real data),
     supportedModes: { practice, solo, joinRoom, createRoom },
     launch: async (mode, {container}) => {}, joinRoom: async (code) => {}, createRoom: async () => code } */
const GAME_CATALOG = [{
  id: 'steel_dominion', name: 'Steel Dominion', genre: 'Multiplayer',
  description: '3D tank battles for 2 to 4 players, plus practice.',
  releaseDate: '2026-12-28', status: 'available', available: true,
  supportedModes: { practice: true, solo: false, joinRoom: true, createRoom: true },
  art: gameArt('steel-dominion.png', 'Steel Dominion', 'steel_dominion'),
  pitch: 'Tank battles. Practise, host friends or find a random match.',
  open: () => openSteelMenu()
}, {
  id: 'iron_clash', name: 'Iron Clash', genre: 'Multiplayer',
  description: '3D car combat: one life, 2 to 4 players, plus practice.',
  releaseDate: '2026-12-28', status: 'available', available: true,
  supportedModes: { practice: true, solo: false, joinRoom: true, createRoom: true },
  art: gameArt('iron-clash.png', 'Iron Clash', 'iron_clash'),
  pitch: 'Car combat. One life, last driver standing.',
  open: () => openIronMenu()
}];

// both games use 6-digit room codes; Iron Clash codes start with 0, Steel Dominion codes never do
const isIron = (code) => String(code).startsWith('0');
const roomGame = (code) => (isIron(code) ? 'Iron Clash' : 'Steel Dominion');
function joinRoom(code) {
  if (isIron(code)) { closeSteel(); return joinIronRoom(code); }
  closeIron();
  return joinSteelRoom(code);
}

const state = {
  user: null,          // Firebase Auth user
  profile: null,       // users/{uid}, cached
  pub: null,           // publicProfiles/{uid}, cached
  people: new Map(),   // uid -> public profile cache
  notes: [],
  appSubs: [],         // listeners that live while signed in
  pageSubs: [],        // listeners that live while a page is open
  renderId: 0,
  step: 1,
  draft: {},
  friendsTab: 'friends',
  filter: 'All',
  search: ''
};

/* ============ 2. Utilities ============ */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pairId = (a, b) => [a, b].sort().join('_');
const otherOf = (pair) => pair.split('_').find((u) => u !== state.user.uid);
const millis = (t) => (t?.toMillis ? t.toMillis() : 0);
const fmtDate = (t) => (millis(t) ? new Date(millis(t)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (t) => (millis(t) ? new Date(millis(t)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');
const data = (snap) => snap.data({ serverTimestamps: 'estimate' });

function ageFrom(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const now = new Date();
  return now.getUTCFullYear() - y - ((now.getUTCMonth() + 1) * 100 + now.getUTCDate() < m * 100 + d ? 1 : 0);
}
function requireOnline() {
  if (!navigator.onLine) throw Object.assign(new Error('offline'), { code: 'unavailable' });
}
function friendlyError(err) {
  const map = {
    'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
    'auth/popup-closed-by-user': 'Sign-in was cancelled.',
    'auth/cancelled-popup-request': 'Sign-in was cancelled.',
    'auth/network-request-failed': 'Network problem. Check your connection and try again.',
    'auth/unauthorized-domain': 'This web address is not authorised for sign-in. Add it in Firebase → Authentication → Settings → Authorized domains.',
    'auth/operation-not-allowed': 'Google sign-in is not enabled in the Firebase project.',
    'auth/configuration-not-found': 'Firebase Authentication is not set up for this project yet.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The Firebase API key is not valid. Compare it with the key in your Firebase project settings.',
    'auth/invalid-api-key': 'The Firebase API key is not valid. Compare it with the key in your Firebase project settings.',
    'auth/requires-recent-login': 'Please sign out, sign in again, then retry.',
    'permission-denied': 'That action was not allowed.',
    'unavailable': 'You appear to be offline, or the server is unreachable. Try again shortly.',
    'failed-precondition': 'The database needs an index or setup step. Check the browser console.',
    'resource-exhausted': 'PlayFlex has hit today’s free usage limit. Please try again later.'
  };
  return map[err?.code] || 'Something went wrong. Please try again.';
}
function fail(err, message) {
  console.error('[PlayFlex]', err);
  toast(message || friendlyError(err), 'error');
}
async function busy(button, task) {
  if (button?.disabled) return;
  if (button) { button.disabled = true; button.classList.add('loading'); }
  try { return await task(); }
  catch (err) { fail(err); }
  finally { if (button) { button.disabled = false; button.classList.remove('loading'); } }
}

/* ============ 3. Preferences (local, non-sensitive) ============ */
const prefs = { sfx: true, music: false, volume: 0.35, reducedMotion: false, theme: 'light', collapsed: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('pf-prefs') || '{}')); } catch { /* storage unavailable */ }
function savePrefs() {
  try { localStorage.setItem('pf-prefs', JSON.stringify(prefs)); } catch { /* storage unavailable */ }
  applyPrefs();
}
function applyPrefs() {
  const root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.classList.toggle('reduce-motion', prefs.reducedMotion);
  document.body.classList.toggle('collapsed', prefs.collapsed);
  $('meta[name="theme-color"]')?.setAttribute('content', prefs.theme === 'light' ? '#ECEEFD' : '#0A0D22');
}
const calm = () => prefs.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
// weaker phones get solid glass instead of live blur
const LITE = (navigator.deviceMemory || 8) <= 3 || (navigator.hardwareConcurrency || 8) <= 4;

/* ============ 4. Icons, logo, avatars (inline SVG) ============ */
const ICONS = {
  home: 'M3 11 12 3l9 8M5 10v10h5v-6h4v6h5V10',
  discover: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm4 5-2.5 5.5L8 16l2.500-5.500Z',
  games: 'M7 8h10a5 5 0 0 1 4.900 6l-.5 2.500a2.500 2.500 0 0 1-4.300 1.200L15 15.500H9l-2.100 2.200a2.500 2.500 0 0 1-4.300-1.200L2.100 14A5 5 0 0 1 7 8Zm1 2.500v4m-2-2h4M15.500 11.500h.01M18 13.500h.01',
  friends: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.500a4 4 0 0 1 0 7.500M18 14.500a6 6 0 0 1 4 5.500v1',
  chats: 'M4 4h16v12H9l-5 4Zm4 5h8m-8 3h5',
  profile: 'M12 12a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9Zm-8 9a8 8 0 0 1 16 0',
  notifications: 'M6 17V10a6 6 0 0 1 12 0v7l2 2H4Zm4 4h4',
  settings: 'M4 7h9m4 0h3M4 17h3m4 0h9M15 4.500v5M9 14.500v5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  send: 'M3 4l18 8-18 8 3-8Zm3 8h9',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  sound: 'M4 9v6h4l5 4V5L8 9Zm13 0a4 4 0 0 1 0 6m2.500-9a8 8 0 0 1 0 12',
  mute: 'M4 9v6h4l5 4V5L8 9Zm13 1 5 5m0-5-5 5',
  check: 'M4 12.500 9.500 18 20 6.500',
  alert: 'M12 3 22 20H2Zm0 6v5m0 3h.01',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4.500 4.500',
  arcade: 'M12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 6v6M5 15h14l1 5H4Z',
  racing: 'M5 21V4m0 1c5-3 8 3 14 0v9c-6 3-9-3-14 0',
  puzzle: 'M9 4a2 2 0 0 1 4 0v2h5v5h-2a2 2 0 0 0 0 4h2v5h-5v-2a2 2 0 0 0-4 0v2H4v-5h2a2 2 0 0 0 0-4H4V6h5Z',
  strategy: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 4h.01',
  multiplayer: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.500a4 4 0 0 1 0 7.500M18 14.500a6 6 0 0 1 4 5.500v1',
  casual: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8 14q4 4 8 0M9 9h.01M15 9h.01',
  adventure: 'M3 20 10 6l4 8 2-3 5 9Z',
  party: 'M4 20 9 8l7 7ZM14 4v3m4 3h3m-4-3 3-3'
};
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
// same mark as index.html, so the loading screen never changes picture half way
const MARK = '<span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 5.500c0-1.200 1.300-1.900 2.300-1.300l10 6.500c.9.600.9 2 0 2.600l-10 6.500c-1 .7-2.300 0-2.300-1.200Z" fill="#fff"/></svg></span>';
const logo = (compact) => `<span class="logo">${MARK}${compact ? '<span class="sr">PlayFlex</span>' : '<b>Play<i>Flex</i></b>'}</span>`;
const SPLASH_LOGO = logo();

const eyes = (y, dx = 11, fill = '#101626', r = 4) => `<circle cx="${50 - dx}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${50 + dx}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${51.5 - dx}" cy="${y - 1.5}" r="1.3" fill="#fff"/><circle cx="${51.5 + dx}" cy="${y - 1.5}" r="1.3" fill="#fff"/>`;
const smile = (y, c = '#101626') => `<path d="M42 ${y}q8 7 16 0" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
// [id, label, background, artwork]
const AVATARS = [
  ['neon_astronaut_01', 'Neon Astronaut', '#2a1b5c', `<path d="M22 100q2-26 28-26t28 26Z" fill="#e2e8f0"/><circle cx="50" cy="45" r="32" fill="#e2e8f0"/><rect x="27" y="29" width="46" height="31" rx="15" fill="#101626" stroke="#22D3EE" stroke-width="3"/>${eyes(45, 9, '#22D3EE')}<path d="M50 13V5" stroke="#e2e8f0" stroke-width="3"/><circle cx="50" cy="5" r="4" fill="#B6F36A"/>`],
  ['cyber_panda_02', 'Cyber Panda', '#0f3d47', `<circle cx="24" cy="27" r="14" fill="#111827"/><circle cx="76" cy="27" r="14" fill="#111827"/><ellipse cx="50" cy="56" rx="34" ry="32" fill="#f8fafc"/><ellipse cx="36" cy="51" rx="10" ry="12" fill="#111827" transform="rotate(30 36 51)"/><ellipse cx="64" cy="51" rx="10" ry="12" fill="#111827" transform="rotate(-30 64 51)"/>${eyes(51, 13, '#22D3EE', 4)}<path d="M45 65h10l-5 6Z" fill="#111827"/>${smile(74)}`],
  ['pixel_fox_03', 'Pixel Fox', '#3b1d5e', `<path d="M16 12h12v12h12v12h20V24h12V12h12v48H72v12H60v12H40V72H28V60H16Z" fill="#fb923c"/><path d="M28 60h12v12h20V60h12v12H60v12H40V72H28Z" fill="#fff7ed"/><path d="M30 46h10v10H30Zm30 0h10v10H60ZM45 68h10v8H45Z" fill="#101626"/>`],
  ['future_robot_04', 'Futuristic Robot', '#123056', `<path d="M50 24V10" stroke="#94a3b8" stroke-width="4"/><circle cx="50" cy="9" r="5" fill="#f87171"/><rect x="12" y="45" width="10" height="24" rx="4" fill="#64748b"/><rect x="78" y="45" width="10" height="24" rx="4" fill="#64748b"/><rect x="20" y="24" width="60" height="60" rx="12" fill="#cbd5e1"/><rect x="28" y="38" width="44" height="18" rx="9" fill="#101626"/><path d="M36 47h8m12 0h8" stroke="#B6F36A" stroke-width="6" stroke-linecap="round"/><path d="M35 70h30M42 65v10m8-10v10m8-10v10" stroke="#475569" stroke-width="3"/>`],
  ['cosmic_cat_05', 'Cosmic Cat', '#171447', `<path d="M18 50 20 12l22 18h16l22-18 2 38q6 38-32 38T18 50Z" fill="#8B5CF6"/><path d="M24 22l1 16 10-8Zm52 0-1 16-10-8Z" fill="#f0abfc"/>${eyes(54, 14, '#B6F36A', 7)}<path d="M46 66h8l-4 4ZM12 62l20 4m-20 8 20-2m56-10-20 4m20 8-20-2" stroke="#fff" stroke-width="2" fill="#fff"/><path d="m50 34 2 5 5 1-5 2-2 5-2-5-5-2 5-1Z" fill="#FBBF24"/>`],
  ['electric_tiger_06', 'Electric Tiger', '#10233f', `<circle cx="23" cy="27" r="12" fill="#fbbf24"/><circle cx="77" cy="27" r="12" fill="#fbbf24"/><circle cx="50" cy="55" r="34" fill="#fbbf24"/><path d="m50 21-8 14h8l-4 11 12-16h-8l5-9ZM17 50l15 5-16 4m67-9-15 5 16 4" fill="#101626"/>${eyes(52, 13)}<ellipse cx="50" cy="72" rx="17" ry="12" fill="#fff7ed"/><path d="M45 66h10l-5 5Z" fill="#101626"/>${smile(74)}`],
  ['space_explorer_07', 'Space Explorer', '#0b2f3a', `<path d="M20 100q4-24 30-24t30 24Z" fill="#8B5CF6"/><circle cx="50" cy="52" r="25" fill="#c68863"/><path d="M25 44q2-30 25-30t25 30q-25-12-50 0Z" fill="#f97316"/><rect x="28" y="38" width="44" height="7" rx="3" fill="#101626"/><circle cx="39" cy="35" r="8" fill="#67e8f9" stroke="#101626" stroke-width="3"/><circle cx="61" cy="35" r="8" fill="#67e8f9" stroke="#101626" stroke-width="3"/>${eyes(55, 9, '#101626', 3)}${smile(63)}`],
  ['neon_owl_08', 'Neon Owl', '#2d1240', `<path d="M20 14 38 27h24l18-13v48q0 30-30 30T20 62Z" fill="#06b6d4"/><path d="M32 66q18 34 36 0-18-10-36 0Z" fill="#a5f3fc"/><circle cx="36" cy="46" r="15" fill="#fff"/><circle cx="64" cy="46" r="15" fill="#fff"/>${eyes(46, 14, '#101626', 7)}<path d="m43 57 7 12 7-12Z" fill="#FBBF24"/>`],
  ['dragon_mascot_09', 'Dragon Mascot', '#3a1030', `<path d="M25 36 10 8l28 18Zm50 0L90 8 62 26Z" fill="#FBBF24"/><path d="M20 48q0-30 30-30t30 30q10 40-30 42Q10 88 20 48Z" fill="#22c55e"/><path d="m42 20 8-14 8 14Z" fill="#15803d"/><ellipse cx="50" cy="70" rx="22" ry="15" fill="#86efac"/><circle cx="43" cy="66" r="3" fill="#14532d"/><circle cx="57" cy="66" r="3" fill="#14532d"/>${eyes(45, 14, '#101626', 6)}<path d="m38 76 4 7 4-6m8 0 4 6 4-7" fill="#fff"/>`],
  ['crystal_hero_10', 'Crystal Character', '#111d4a', `<path d="M50 4 80 34 68 88H32L20 34Z" fill="#67e8f9"/><path d="M50 4 32 36l18 52 18-52Z" fill="#a5f3fc"/><path d="M20 34h60M32 36 20 34m48 2 12-2" stroke="#0891b2" stroke-width="2" fill="none"/>${eyes(48, 9)}${smile(59)}<path d="M8 70l10-14 6 22Zm84 0L82 56l-6 22Z" fill="#c4b5fd"/>`],
  ['pixel_warrior_11', 'Pixel Warrior', '#3f1d1d', `<path d="M44 4h12v16H44Z" fill="#ef4444"/><path d="M26 20h48v12h8v48H66v12H34V80H18V32h8Z" fill="#94a3b8"/><path d="M28 42h44v14H56v28H44V56H28Z" fill="#101626"/><path d="M33 45h9v8h-9Zm25 0h9v8h-9Z" fill="#FBBF24"/><path d="M26 20h48v8H26Z" fill="#cbd5e1"/>`],
  ['alien_friend_12', 'Alien', '#0d3320', `<path d="M30 24 18 8m52 16L82 8" stroke="#a3e635" stroke-width="4"/><circle cx="18" cy="8" r="6" fill="#f0abfc"/><circle cx="82" cy="8" r="6" fill="#f0abfc"/><path d="M12 44c0-34 76-34 76 0 0 24-24 48-38 48S12 68 12 44Z" fill="#a3e635"/><ellipse cx="33" cy="50" rx="13" ry="9" fill="#101626" transform="rotate(30 33 50)"/><ellipse cx="67" cy="50" rx="13" ry="9" fill="#101626" transform="rotate(-30 67 50)"/><circle cx="37" cy="47" r="3" fill="#fff"/><circle cx="63" cy="47" r="3" fill="#fff"/>${smile(72)}`],
  ['retro_arcade_13', 'Arcade Cabinet', '#312e81', `<path d="M22 8h56l-4 26 6 16-6 8v36H26V58l-6-8 6-16Z" fill="#f43f5e"/><rect x="30" y="11" width="40" height="9" rx="2" fill="#FBBF24"/><rect x="29" y="24" width="42" height="28" rx="4" fill="#101626"/>${eyes(35, 9, '#22D3EE')}${smile(42, '#22D3EE')}<path d="M36 68v-8" stroke="#fff" stroke-width="4"/><circle cx="36" cy="59" r="5" fill="#B6F36A"/><circle cx="56" cy="65" r="4" fill="#22D3EE"/><circle cx="66" cy="65" r="4" fill="#FBBF24"/><path d="M42 78h16v10H42Z" fill="#101626"/>`],
  ['lightning_bolt_14', 'Lightning Mascot', '#1e1b4b', `<path d="M58 3 16 56h24L30 97l54-58H58L76 3Z" fill="#FBBF24" stroke="#fef08a" stroke-width="3" stroke-linejoin="round"/>${eyes(43, 8)}${smile(50)}`],
  ['frost_creature_15', 'Frost Creature', '#0c4a6e', `<path d="m50 4 9 20 19-12-2 24 20 4-16 14 14 18-22 2 2 20-24-11-24 11 2-20-22-2 14-18L4 40l20-4-2-24 19 12Z" fill="#e0f2fe"/><circle cx="50" cy="52" r="24" fill="#7dd3fc"/>${eyes(48, 10)}<path d="M40 61h20l-3 8-4-6-3 5-3-5-4 6Z" fill="#fff"/>`],
  ['fire_creature_16', 'Fire Creature', '#2b0b16', `<path d="M52 3q4 20 20 30 4-8 2-14 20 22 14 46-7 30-38 30T12 64q-2-24 18-40-2 12 6 18Q34 20 52 3Z" fill="#f97316"/><path d="M50 36q26 24 18 42-6 14-18 14t-18-14q-6-18 18-42Z" fill="#fde047"/>${eyes(64, 9)}${smile(73)}`],
  ['jelly_cube_17', 'Jelly Cube', '#4a044e', `<path d="M16 30 34 14h48v54L66 86H16Z" fill="#f0abfc" opacity=".55"/><rect x="14" y="30" width="54" height="58" rx="14" fill="#e879f9"/><path d="M22 44q0-8 10-8" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="31" cy="57" r="5" fill="#101626"/><circle cx="51" cy="57" r="5" fill="#101626"/><path d="M33 70q8 8 16 0" stroke="#101626" stroke-width="3" fill="none"/>`],
  ['cosmic_monkey_18', 'Cosmic Monkey', '#1f2a44', `<circle cx="17" cy="51" r="15" fill="#92400e"/><circle cx="83" cy="51" r="15" fill="#92400e"/><circle cx="17" cy="51" r="7" fill="#fcd9b6"/><circle cx="83" cy="51" r="7" fill="#fcd9b6"/><circle cx="50" cy="50" r="33" fill="#92400e"/><path d="M50 36c14-14 32 6 20 22 14 34-54 34-40 0-12-16 6-36 20-22Z" fill="#fcd9b6"/>${eyes(49, 10)}${smile(68)}<ellipse cx="50" cy="20" rx="40" ry="8" fill="none" stroke="#22D3EE" stroke-width="3" transform="rotate(-10 50 20)"/>`],
  ['star_creature_19', 'Star Creature', '#1e3a5f', `<path d="m50 4 13 29 33 4-25 22 7 33-28-17-28 17 7-33L4 37l33-4Z" fill="#B6F36A" stroke="#B6F36A" stroke-width="6" stroke-linejoin="round"/>${eyes(47, 9)}${smile(56)}<circle cx="33" cy="56" r="4" fill="#fb7185"/><circle cx="67" cy="56" r="4" fill="#fb7185"/>`],
  ['shadow_hero_20', 'Shadow', '#4c1d95', `<path d="M50 6c28 4 36 34 32 56l10 34-20-10-10 12-12-12-12 12-10-12-20 10 10-34C14 40 22 10 50 6Z" fill="#0b1020"/><path d="M28 46q10-6 18 4-10 8-18-4Zm44 0q-10-6-18 4 10 8 18-4Z" fill="#22D3EE"/>`]
];
const AVATAR_MAP = new Map(AVATARS.map((a) => [a[0], a]));
function avatar(id, cls = '') {
  const a = AVATAR_MAP.get(id);
  if (!a) return `<span class="avatar ${cls}" role="img" aria-label="No avatar">${icon('profile')}</span>`;
  return `<span class="avatar ${cls}" role="img" aria-label="${a[1]}"><svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${a[2]}"/>${a[3]}</svg></span>`;
}

/* ============ 5. Audio (original, procedural) ============ */
const audio = { paused: false, ctx: null, musicGain: null, timer: null, beat: 0, next: 0 };
function audioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audio.ctx) {
    audio.ctx = new Ctx();
    audio.musicGain = audio.ctx.createGain();
    audio.musicGain.connect(audio.ctx.destination);
  }
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  return audio.ctx;
}
function tone(freq, start, length, type, level, out) {
  const ctx = audio.ctx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(level, start + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(out || ctx.destination);
  osc.start(start); osc.stop(start + length + 0.05);
}
const SFX = { click: [520], modal: [330, 495], sent: [523, 784], notify: [880, 660, 990], done: [523, 659, 784, 1047] };
function sfx(name) {
  if (!prefs.sfx || !audio.ctx) return;
  SFX[name].forEach((f, i) => tone(f, audio.ctx.currentTime + i * 0.07, 0.12, 'triangle', 0.05));
}
function scheduleMusic() {
  const chords = [[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 64, 71], [55, 59, 62, 69]];
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  while (audio.next < audio.ctx.currentTime + 0.4) {
    const chord = chords[Math.floor(audio.beat / 16) % chords.length];
    if (audio.beat % 16 === 0) chord.forEach((n) => tone(hz(n), audio.next, 4.6, 'sine', 0.05, audio.musicGain));
    if (audio.beat % 8 === 0) tone(hz(chord[0] - 24), audio.next, 1.4, 'triangle', 0.12, audio.musicGain);
    if (audio.beat % 2 === 0) tone(hz(chord[[0, 2, 1, 3, 2, 3, 1, 2][(audio.beat / 2) % 8]] + 12), audio.next, 0.35, 'triangle', 0.035, audio.musicGain);
    audio.beat += 1;
    audio.next += 0.28;
  }
}
function syncMusic() {
  clearInterval(audio.timer); audio.timer = null;
  if (!audio.ctx) return;
  const on = prefs.music && !document.hidden && !audio.paused;
  audio.musicGain.gain.value = on ? prefs.volume : 0;
  if (!on) return;
  audio.next = audio.ctx.currentTime + 0.05;
  audio.timer = setInterval(scheduleMusic, 120);
}

/* ============ 6. UI helpers: toasts, modals, empty states ============ */
function toast(message, kind = 'success') {
  const box = $('#toasts');
  const host = $('dialog[open]') || document.body;   // dialogs sit above the page, so toasts follow them
  if (box.parentElement !== host) host.append(box);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${icon(kind === 'error' ? 'alert' : 'check')}<span>${esc(message)}</span>`;
  box.append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 4200);
}
function modal(html) {
  closeModal(true);
  const d = document.createElement('dialog');
  d.className = 'modal';
  d.innerHTML = `<button class="icon-btn close" data-action="close-modal" aria-label="Close">${icon('close')}</button>${html}`;
  d.addEventListener('cancel', () => { document.body.append($('#toasts')); ghostDialog(d); });   // Esc / Android back
  d.addEventListener('close', () => { document.body.append($('#toasts')); d.remove(); });
  document.body.append(d);
  d.showModal();
  sfx('modal');
  return d;
}
/* The real dialog closes at once; an inert copy plays the exit so no logic has to wait for it. */
function ghostDialog(d) {
  if (calm() || !d.open) return;
  const box = d.getBoundingClientRect();
  const g = document.createElement('div');
  g.className = 'modal-ghost';
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  g.innerHTML = d.innerHTML;
  g.querySelectorAll('[id], [data-action]').forEach((n) => { n.removeAttribute('id'); n.removeAttribute('data-action'); });
  Object.assign(g.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  document.body.append(g);
  setTimeout(() => g.remove(), 240);
}
function closeModal(quiet) {
  const d = $('dialog.modal');
  if (!d) return;
  document.body.append($('#toasts'));
  if (quiet !== true) ghostDialog(d);
  d.close(); d.remove();
}
function confirmBox(title, body, label, onYes) {
  const d = modal(`<h2>${esc(title)}</h2><p class="muted">${esc(body)}</p><div class="row end"><button class="btn ghost" data-action="close-modal">Keep as is</button><button class="btn danger" id="yes">${esc(label)}</button></div>`);
  $('#yes', d).onclick = (e) => busy(e.currentTarget, async () => { await onYes(); closeModal(); });
}
const ART = '<svg class="empty-art" viewBox="0 0 160 90" aria-hidden="true"><ellipse cx="80" cy="78" rx="62" ry="7" fill="currentColor" opacity=".12"/><path d="M45 28h70a22 22 0 0 1 21 27l-2 9c-2 11-14 13-21 6l-9-10H56l-9 10c-7 7-19 5-21-6l-2-9a22 22 0 0 1 21-27Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M52 38v16m-8-8h16" stroke="#2BC7E8" stroke-width="4" stroke-linecap="round"/><circle cx="103" cy="42" r="4" fill="#E58BF0"/><circle cx="113" cy="52" r="4" fill="#A78BFA"/><path d="m80 4 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#A78BFA"/></svg>';
const empty = (title, text = '', action = '') => `<div class="empty">${ART}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
const skeleton = (n = 3) => `<div class="stack" aria-busy="true" aria-label="Loading">${'<div class="skeleton"><i></i><span></span></div>'.repeat(n)}</div>`;
const errorState = (err) => empty('We couldn’t load this', friendlyError(err), '<button class="btn" data-action="reload">Try again</button>');

/* ============ 7. Database operations ============ */
const ref = (...p) => doc(db, ...p);

async function person(uid) {
  if (!state.people.has(uid)) {
    const snap = await getDoc(ref('publicProfiles', uid));
    state.people.set(uid, snap.exists() ? data(snap) : { gamertag: 'Deleted player', avatarId: '', bio: '', deleted: true });
  }
  return state.people.get(uid);
}
async function loadAccount() {
  const [priv, pub] = await Promise.all([
    getDocFromServer(ref('users', state.user.uid)),
    getDocFromServer(ref('publicProfiles', state.user.uid))
  ]);
  state.profile = priv.exists() ? data(priv) : null;
  state.pub = pub.exists() ? data(pub) : null;
}

const BAD = /(fuck|shit|bitch|cunt|nigg|faggot|rape|nazi|hitler|porn)/;
const RESERVED = ['admin', 'administrator', 'moderator', 'mod', 'support', 'playflex', 'system', 'official', 'staff', 'root', 'null', 'undefined', 'deleted'];
function gamertagProblem(name) {
  if (name.length < 3 || name.length > 16) return 'Use 3 to 16 characters.';
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return 'Only letters, numbers, underscores and hyphens.';
  if (BAD.test(name.toLowerCase()) || RESERVED.includes(name.toLowerCase())) return 'That name isn’t allowed. Try another.';
  return '';
}
async function reserveGamertag(gamertag) {
  requireOnline();
  const uid = state.user.uid;
  const normalizedGamertag = gamertag.toLowerCase();
  await runTransaction(db, async (tx) => {
    const nameRef = ref('usernames', normalizedGamertag);
    const [name, mine] = [await tx.get(nameRef), await tx.get(ref('users', uid))];
    if (mine.exists()) return;                        // already reserved (e.g. another tab)
    if (name.exists()) throw Object.assign(new Error('taken'), { code: 'taken' });
    tx.set(nameRef, { uid, createdAt: serverTimestamp() });
    tx.set(ref('users', uid), {
      gamertag, normalizedGamertag, onboardingComplete: false, onboardingStep: 2,
      createdAt: serverTimestamp(), gamesPlayed: 0, wins: 0, losses: 0
    });
  });
  await loadAccount();
}
async function saveDraft(fields) {
  requireOnline();
  await updateDoc(ref('users', state.user.uid), fields);
  Object.assign(state.profile, fields);
}
async function completeAccount() {
  requireOnline();
  const uid = state.user.uid;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref('users', uid));
    const u = snap.data();
    if (u.onboardingComplete) return;
    tx.update(ref('users', uid), { onboardingComplete: true, updatedAt: serverTimestamp(), bio: '', prefs: { friendRequests: true, friendAccepts: true, messages: true } });
    tx.set(ref('publicProfiles', uid), {
      gamertag: u.gamertag, normalizedGamertag: u.normalizedGamertag, avatarId: u.avatarId,
      bio: '', createdAt: u.createdAt, acceptingRequests: true
    });
  });
  await loadAccount();
}

function note(to, type, title, prefix, extra = {}) {
  return [ref('notifications', `${prefix}_${state.user.uid}_${to}`), {
    recipientUid: to, type, title, relatedUid: state.user.uid,
    relatedRequestId: pairId(state.user.uid, to), createdAt: serverTimestamp(), read: false, ...extra
  }];
}
async function sendRequest(to) {
  requireOnline();
  const uid = state.user.uid;
  if (to === uid) return toast('That’s you!', 'error');
  const id = pairId(uid, to);
  const outcome = await runTransaction(db, async (tx) => {
    const existing = await tx.get(ref('friendRequests', id));
    if (existing.exists()) {
      const r = existing.data();
      if (r.status === 'accepted') return 'You’re already friends.';
      return r.fromUid === uid ? 'You already sent this player a request.' : 'This player already sent you a request. Check Friend Requests.';
    }
    tx.set(ref('friendRequests', id), { fromUid: uid, toUid: to, status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    tx.set(...note(to, 'friend_request', 'New friend request', 'req'));
    return '';
  }).catch((err) => {
    if (err.code === 'permission-denied') return 'This player isn’t accepting a request from you.';
    throw err;
  });
  if (outcome) toast(outcome, 'error'); else { toast('Friend request sent.'); sfx('sent'); }
}
async function acceptRequest(from) {
  requireOnline();
  const uid = state.user.uid;
  const id = pairId(uid, from);
  await runTransaction(db, async (tx) => {
    const req = await tx.get(ref('friendRequests', id));
    if (!req.exists() || req.data().status !== 'pending') throw new Error('Request no longer available');
    tx.update(ref('friendRequests', id), { status: 'accepted', updatedAt: serverTimestamp() });
    tx.set(ref('friendships', id), { memberUids: id.split('_'), createdAt: serverTimestamp() });
    tx.set(...note(from, 'friend_accept', 'Friend request accepted', 'acc'));
    tx.delete(ref('notifications', `req_${from}_${uid}`));
  });
  toast('You’re now friends.'); sfx('done');
}
/* Ends a pending request or friendship, optionally blocking. Used for cancel, decline, remove and block. */
async function severTie(them, block = false) {
  requireOnline();
  const uid = state.user.uid;
  const id = pairId(uid, them);
  const batch = writeBatch(db);
  batch.delete(ref('friendRequests', id));
  batch.delete(ref('friendships', id));
  for (const n of [`req_${them}_${uid}`, `req_${uid}_${them}`, `acc_${them}_${uid}`, `acc_${uid}_${them}`, `inv_${them}_${uid}`, `inv_${uid}_${them}`]) batch.delete(ref('notifications', n));
  if (block) batch.set(ref('users', uid, 'blocked', them), { createdAt: serverTimestamp() });
  await batch.commit();
}
async function report(type, reportedUid, details, messagePath = '') {
  requireOnline();
  await addDoc(collection(db, 'reports'), { reporterUid: state.user.uid, reportedUid, type, messagePath, details: details.slice(0, 1500), createdAt: serverTimestamp() });
}
function reportDialog(type, uid, messagePath = '', quoted = '') {
  const d = modal(`<h2>${type === 'problem' ? 'Report a problem' : type === 'message' ? 'Report message' : 'Report player'}</h2>
    <form class="stack"><label for="why">What happened?</label><textarea id="why" rows="4" maxlength="400" required></textarea>
    <p class="muted small">Reports go to the PlayFlex team. The other player isn’t told.</p><button class="btn primary">Send report</button></form>`);
  $('form', d).onsubmit = (e) => {
    e.preventDefault();
    const why = $('#why', d).value.trim();
    if (!why) return;
    busy($('button.primary', d), async () => {
      await report(type, uid, quoted ? `${why}\n\nReported message: ${quoted}` : why, messagePath);
      closeModal(); toast('Report sent. Thank you.');
    });
  };
}

/* ============ 8. Account deletion ============ */
async function deleteAll(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}
async function deleteAccount() {
  requireOnline();
  await reauthenticateWithPopup(auth, new GoogleAuthProvider());   // must be first: needs the click
  const uid = state.user.uid;
  stopListeners();
  const find = (col, field, op = '==') => getDocs(query(collection(db, col), where(field, op, uid))).then((s) => s.docs);
  const convos = await find('conversations', 'memberUids', 'array-contains');
  for (const c of convos) {
    const mine = await getDocs(query(collection(db, 'conversations', c.id, 'messages'), where('senderUid', '==', uid)));
    await deleteAll(mine.docs.map((m) => m.ref));
    if (c.data().lastSenderUid === uid && c.data().lastMessage) await updateDoc(c.ref, { lastMessage: '' });
  }
  const lists = await Promise.all([
    find('friendRequests', 'fromUid'), find('friendRequests', 'toUid'), find('friendships', 'memberUids', 'array-contains'),
    find('notifications', 'recipientUid'), find('notifications', 'relatedUid'),
    getDocs(collection(db, 'users', uid, 'blocked')).then((s) => s.docs)
  ]);
  const unique = new Map(lists.flat().map((d) => [d.ref.path, d.ref]));
  await deleteAll([...unique.values()]);
  const batch = writeBatch(db);
  batch.delete(ref('publicProfiles', uid));
  batch.delete(ref('usernames', state.profile.normalizedGamertag));
  batch.delete(ref('users', uid));
  await batch.commit();
  await deleteUser(state.user);
}

/* ============ 9. Authentication ============ */
async function login(button) {
  const err = $('#login-error');
  if (err) err.textContent = '';
  button.disabled = true; button.classList.add('loading');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    console.error('[PlayFlex]', e);
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) {
      try { await signInWithRedirect(auth, provider); return; }
      catch (e2) { if (err) err.textContent = friendlyError(e2); }
    } else if (err) err.textContent = friendlyError(e);
  }
  button.disabled = false; button.classList.remove('loading');
}
function stopListeners() {
  [...state.appSubs, ...state.pageSubs].forEach((off) => off());
  state.appSubs = []; state.pageSubs = [];
}
function resetState() {
  closeSteel(); closeIron(); stopListeners(); closeModal(); seenInvites.clear();
  Object.assign(state, { profile: null, pub: null, notes: [], shown: '', navAt: null, step: 1, draft: {}, friendsTab: 'friends', filter: 'All', search: '' });
  state.people.clear();
  $('#app').innerHTML = '';
}
function listenNotifications() {
  let first = true;
  const off = onSnapshot(query(collection(db, 'notifications'), where('recipientUid', '==', state.user.uid), limit(100)), (snap) => {
    state.notes = snap.docs.map((d) => ({ id: d.id, ...data(d) })).sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
    if (!first && snap.docChanges().some((c) => c.type !== 'removed' && !c.doc.data().read && wants(c.doc.data().type))) sfx('notify');
    first = false;
    state.notes.forEach(showInvite);
    updateBadges();
    if (route() === 'notifications') renderNotificationList();
  }, (e) => fail(e, 'Notifications are unavailable right now.'));
  state.appSubs.push(off);
}
const seenInvites = new Set();
function showInvite(n) {
  const key = `${n.id}_${millis(n.createdAt)}`;
  if (n.type !== 'game_invite' || n.read || seenInvites.has(key) || Date.now() - millis(n.createdAt) > 5 * 60000 || steelBusy() || ironBusy()) return;
  seenInvites.add(key);
  person(n.relatedUid).then((p) => {
    const d = modal(`<h2>Game invite</h2><p>${esc(p.gamertag)} invited you to ${roomGame(n.room) === 'Iron Clash' ? 'an' : 'a'} ${roomGame(n.room)} room.</p><button class="btn primary" id="accept-invite">Join room</button>`);
    $('#accept-invite', d).onclick = () => { updateDoc(ref('notifications', n.id), { read: true }).catch(console.error); closeModal(); joinRoom(n.room); };
  }).catch(console.error);
}
const PREF_FOR = { friend_request: 'friendRequests', friend_accept: 'friendAccepts', message: 'messages' };
const wants = (type) => state.profile?.prefs?.[PREF_FOR[type]] !== false;
const visibleNotes = () => state.notes.filter((n) => wants(n.type));
function updateBadges() {
  const count = visibleNotes().filter((n) => !n.read).length;
  document.querySelectorAll('[data-badge]').forEach((b) => { b.textContent = count > 99 ? '99+' : count; b.hidden = !count; });
}

async function onUser(user) {
  resetState();
  state.user = user;
  if (!user) return router();
  $('#app').innerHTML = `<div class="splash">${SPLASH_LOGO}<div class="spinner"></div></div>`;
  try {
    await loadAccount();
    if (auth.currentUser?.uid !== user.uid) return;
    if (state.profile?.onboardingComplete) listenNotifications();
    else state.step = state.profile?.onboardingStep || 1;
    router();
  } catch (e) {
    console.error('[PlayFlex]', e);
    $('#app').innerHTML = `<div class="splash">${empty('We couldn’t open your account', friendlyError(e), '<div class="row"><button class="btn primary" data-action="reload">Try again</button><button class="btn ghost" data-action="sign-out">Sign out</button></div>')}</div>`;
  }
}

/* ============ 10. Router ============ */
const PAGES = ['home', 'discover', 'games', 'friends', 'chats', 'profile', 'notifications', 'settings'];
const route = () => location.hash.replace(/^#\//, '').split('/')[0];
const param = () => location.hash.split('/')[2] || '';
function go(hash) { if (location.hash === hash) router(); else location.hash = hash; }

function captureInvite() {
  const code = location.hash.match(/^#\/join\/(\d{6})$/)?.[1];
  if (!code) return;
  try { sessionStorage.setItem('pf-join', code); } catch { state.invite = code; }
  history.replaceState(null, '', '#/games');
}
function takeInvite() {
  let code = state.invite;
  try { code = sessionStorage.getItem('pf-join') || code; sessionStorage.removeItem('pf-join'); } catch { /* storage unavailable */ }
  state.invite = null;
  if (code) joinRoom(code);
}
function router() {
  captureInvite();
  state.pageSubs.forEach((off) => off());
  state.pageSubs = [];
  state.renderId += 1;
  closeModal();
  const page = route();
  if (page === 'terms' || page === 'privacy') return renderLegal(page);
  if (!state.user) { if (page) history.replaceState(null, '', '#/'); return renderLogin(); }
  if (!state.profile?.onboardingComplete) { history.replaceState(null, '', '#/onboarding'); return renderOnboarding(); }
  if (!PAGES.includes(page)) { history.replaceState(null, '', '#/home'); return router(); }
  renderShell(page);
  const view = $('#view');
  const id = state.renderId;
  const stale = () => id !== state.renderId;
  ({ home: renderHome, discover: renderDiscover, games: renderGames, friends: renderFriends, chats: renderChats,
     profile: renderProfile, notifications: renderNotifications, settings: renderSettings })[page](view, stale);
  window.scrollTo(0, 0);
  const on = $('.filters .on');   // keep the chosen category visible in the mobile rail
  if (on) on.parentElement.scrollLeft += on.getBoundingClientRect().left - on.parentElement.getBoundingClientRect().left - 12;
  takeInvite();
}

/* ============ 11. Signed-out and onboarding views ============ */
const GOOGLE = '<svg class="ic" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36a12 12 0 1 1 0-24c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 1 0 24 44c11 0 20-9 20-20 0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8A12 12 0 0 1 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 0 0 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 12.7 28l-6.5 5A20 20 0 0 0 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

function renderLogin() {
  $('#app').innerHTML = `<main class="auth page">
    <div class="floaters" aria-hidden="true">${[0, 4, 7, 13].map((i) => avatar(AVATARS[i][0])).join('')}${GAME_CATALOG.map((g, i) => `<div class="tile t${i + 1}">${g.art}</div>`).join('')}</div>
    <section class="panel auth-card">${logo()}
      <h1>Your Games. Your People. <em>Your Universe.</em></h1>
      <p class="muted">Discover games, connect with friends, and make every match count.</p>
      <button class="btn google" data-action="login">${GOOGLE} Continue with Google</button>
      <p id="login-error" class="field-error" role="alert"></p>
      <p class="muted small">By continuing you agree to the <a href="#/terms">Terms</a> and <a href="#/privacy">Privacy Policy</a>. You must be at least ${MIN_AGE}.</p>
    </section></main>`;
}

const STEPS = ['Gamertag', 'Birthday', 'Gender', 'Avatar', 'Review'];
const GENDERS = [['male', 'Male'], ['female', 'Female'], ['nonbinary', 'Non-binary'], ['self', 'Prefer to self-describe'], ['undisclosed', 'Prefer not to say']];
const genderLabel = (p) => (p.gender === 'self' ? p.genderText || 'Self-described' : GENDERS.find((g) => g[0] === p.gender)?.[1] || 'Skipped');

function renderOnboarding() {
  const p = state.profile || {};
  const step = p.normalizedGamertag ? Math.max(state.step, 1) : 1;
  const back = step > 1 ? '<button type="button" class="btn ghost" data-action="ob-back">Back</button>' : '';
  const nav = (label, extra = '') => `<div class="row between">${back || '<span></span>'}<span class="row">${extra}<button class="btn primary">${label}</button></span></div>`;
  const chosen = state.draft.avatarId || p.avatarId || '';
  const body = {
    1: `<h1>What should players call you?</h1><p class="muted">This is your unique PlayFlex identity. It can’t be changed later.</p>
        <label for="tag">Enter your gamertag</label>
        <input id="tag" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ShadowNova" value="${esc(p.gamertag)}" ${p.gamertag ? 'readonly' : ''}>
        <p id="tag-status" class="status" role="status">${p.gamertag ? 'Reserved for you.' : ''}</p>${nav('Continue')}`,
    2: `<h1>When’s your birthday?</h1><p class="muted">Used only to check you’re at least ${MIN_AGE}. It stays private and is never shown to other players.</p>
        <label for="dob">Date of birth</label><input type="date" id="dob" required min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" value="${esc(p.birthDate)}">
        <p id="dob-error" class="field-error" role="alert"></p>${nav('Continue')}`,
    3: `<h1>How do you identify?</h1><p class="muted">Optional and private. It never affects games, matching or features.</p>
        <fieldset class="choices"><legend class="sr">Gender</legend>${GENDERS.map(([v, l]) => `<label class="choice"><input type="radio" name="gender" value="${v}" ${p.gender === v ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>
        <input id="gtext" maxlength="40" placeholder="Describe in your own words" aria-label="Self-description" value="${esc(p.genderText)}">
        ${nav('Continue', '<button type="button" class="btn ghost" data-action="ob-skip">Skip</button>')}`,
    4: `<h1>Choose your PlayFlex avatar</h1><div class="preview">${avatar(chosen, 'xl pop')}<b>${esc(AVATAR_MAP.get(chosen)?.[1] || 'Pick one below')}</b></div>
        ${avatarGrid(chosen)}${nav('Continue')}`,
    5: `<h1>Ready, player?</h1><div class="preview">${avatar(p.avatarId, 'xl')}<b class="big">${esc(p.gamertag)}</b></div>
        <dl class="facts"><dt>Birthday</dt><dd>${p.birthDate ? 'Added, kept private' : 'Missing'}</dd><dt>Gender</dt><dd>${esc(genderLabel(p))} (private)</dd></dl>
        ${nav('Create My PlayFlex Account')}`
  }[step];
  $('#app').innerHTML = `<main class="auth page"><section class="panel onboard">
    <header class="row between">${logo(true)}<button class="link" data-action="sign-out">Sign out</button></header>
    <ol class="progress" aria-label="Step ${step} of 5">${STEPS.map((s, i) => `<li class="${i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''}"><span>${s}</span></li>`).join('')}</ol>
    <form id="ob" class="stack" novalidate>${body}</form></section></main>`;
  state.step = step;
  $('#ob').onsubmit = (e) => { e.preventDefault(); busy($('#ob .primary'), () => submitStep(step)); };
  if (step === 1 && !p.gamertag) bindGamertagCheck();
  $('#tag, #dob')?.focus();
}
const avatarGrid = (chosen) => `<div class="avatar-grid" role="group" aria-label="Avatars">${AVATARS.map((a) => `<button type="button" class="avatar-pick${a[0] === chosen ? ' selected' : ''}" data-action="pick-avatar" data-id="${a[0]}" aria-pressed="${a[0] === chosen}" title="${a[1]}">${avatar(a[0])}</button>`).join('')}</div>`;

function bindGamertagCheck() {
  let timer; let seq = 0;
  const input = $('#tag'); const status = $('#tag-status');
  const show = (text, cls = '') => { status.className = `status ${cls}`; status.innerHTML = text ? `${cls ? icon(cls === 'ok' ? 'check' : 'alert') : ''}<span>${esc(text)}</span>` : ''; };
  input.oninput = () => {
    clearTimeout(timer);
    const mine = ++seq; const name = input.value.trim(); const problem = name ? gamertagProblem(name) : '';
    if (!name || problem) return show(problem, problem ? 'bad' : '');
    show('Checking availability...');
    timer = setTimeout(async () => {
      try {
        const snap = await getDocFromServer(ref('usernames', name.toLowerCase()));
        if (mine !== seq) return;
        if (snap.exists() && snap.data().uid !== state.user.uid) show('That gamertag is already taken.', 'bad');
        else show('Gamertag available!', 'ok');
      } catch (e) { console.error(e); if (mine === seq) show(friendlyError(e), 'bad'); }
    }, 450);
  };
}
async function submitStep(step) {
  const p = state.profile;
  if (step === 1 && !p?.gamertag) {
    const name = $('#tag').value.trim();
    const problem = gamertagProblem(name);
    const status = $('#tag-status');
    const say = (t) => { status.className = 'status bad'; status.textContent = t; };
    if (problem) return say(problem);
    try { await reserveGamertag(name); }
    catch (e) { if (e.code === 'taken' || e.code === 'permission-denied') return say('That gamertag is already taken.'); throw e; }
    toast('Gamertag reserved.');
  } else if (step === 2) {
    const value = $('#dob').value;
    const err = $('#dob-error');
    if (!value || value < '1900-01-01' || value > new Date().toISOString().slice(0, 10)) { err.textContent = 'Enter a valid date of birth.'; return; }
    if (ageFrom(value) < MIN_AGE) return rejectUnderage();
    if (p.birthDate !== value) await saveDraft({ birthDate: value, onboardingStep: 3 });
  } else if (step === 3) {
    const gender = $('#ob input[name=gender]:checked')?.value || '';
    await saveDraft({ gender, genderText: gender === 'self' ? $('#gtext').value.trim() : '', onboardingStep: 4 });
  } else if (step === 4) {
    const avatarId = state.draft.avatarId || p.avatarId;
    if (!avatarId) return toast('Pick an avatar first.', 'error');
    await saveDraft({ avatarId, onboardingStep: 5 });
  } else if (step === 5) {
    if (!p.birthDate || !p.avatarId) { state.step = p.birthDate ? 4 : 2; return renderOnboarding(); }
    await completeAccount();
    sfx('done');
    $('#app').innerHTML = `<div class="splash welcome">${avatar(state.profile.avatarId, 'xl pop')}<h1>Welcome to PlayFlex!</h1></div>`;
    await new Promise((r) => setTimeout(r, 1600));
    listenNotifications();
    return go('#/home');
  }
  state.step = step + 1;
  renderOnboarding();
}
/* Under the minimum age: remove the reserved name and draft, then the sign-in record. */
async function rejectUnderage() {
  const uid = state.user.uid;
  const batch = writeBatch(db);
  batch.delete(ref('usernames', state.profile.normalizedGamertag));
  batch.delete(ref('users', uid));
  await batch.commit();
  try { await deleteUser(state.user); } catch { await signOut(auth); }
  modal(`<h2>Sorry, not just yet</h2><p>You need to be at least ${MIN_AGE} to use PlayFlex. We’ve removed the gamertag reservation and setup details.</p>`);
}

/* ============ 12. App shell ============ */
const LABELS = { home: 'Home', discover: 'Discover', games: 'Games', friends: 'Friends', chats: 'Chats', profile: 'Profile', notifications: 'Notifications', settings: 'Settings' };
function navLink(p, page) {
  return `<a href="#/${p}" class="nav-link${p === page ? ' active' : ''}" ${p === page ? 'aria-current="page"' : ''} title="${LABELS[p]}">${icon(p)}<span>${LABELS[p]}</span>${p === 'notifications' ? '<em class="badge" data-badge hidden></em>' : ''}</a>`;
}
function renderShell(page) {
  const pub = state.pub;
  if (!$('.shell')) {
    $('#app').innerHTML = `<div class="shell"><aside class="sidebar"></aside>
      <div class="main"><header class="topbar"></header><main id="view" tabindex="-1"></main></div>
      <nav class="bottom-nav" aria-label="Main"></nav></div>`;
  }
  const sideAt = PAGES.indexOf(page);
  const barAt = ['home', 'games', 'friends', 'chats'].includes(page) ? ['home', 'games', 'friends', 'chats'].indexOf(page) : page === 'notifications' ? -1 : 4;
  const from = state.navAt || { side: sideAt, bar: barAt };
  const pill = (i) => (i < 0 ? '' : `<i class="pill" style="--i:${i}" aria-hidden="true"></i>`);
  $('.sidebar').innerHTML = `<div class="row between brand">${logo()}<button class="icon-btn" data-action="collapse" aria-label="Collapse sidebar">${icon('menu')}</button></div>
    <nav aria-label="Main">${pill(from.side)}${PAGES.map((p) => navLink(p, page)).join('')}</nav>
    <a class="me" href="#/profile">${avatar(pub.avatarId, 'sm')}<span>${esc(pub.gamertag)}</span></a>`;
  $('.topbar').innerHTML = `<span class="mobile-only">${logo(true)}</span><h2>${LABELS[page]}</h2><span class="row">
    <button class="icon-btn" data-action="toggle-music" aria-pressed="${prefs.music}" aria-label="Background music">${icon(prefs.music ? 'sound' : 'mute')}</button>
    <a class="icon-btn mobile-only" href="#/notifications" aria-label="Notifications">${icon('notifications')}<em class="badge" data-badge hidden></em></a></span>`;
  $('.bottom-nav').innerHTML = pill(barAt < 0 ? -1 : Math.max(from.bar, 0)) + ['home', 'games', 'friends', 'chats'].map((p) => navLink(p, page)).join('')
    + `<button class="nav-link${['discover', 'profile', 'settings'].includes(page) ? ' active' : ''}" data-action="more">${icon('more')}<span>More</span></button>`;
  const view = $('#view');
  const fresh = state.shown !== page;
  view.className = ''; void view.offsetWidth; view.className = fresh ? 'page' : 'soft';   // restart page transition
  state.shown = page;
  state.navAt = { side: sideAt, bar: barAt };
  // entrances play once; later live updates to the same screen stay still
  const shownAt = state.renderId;
  setTimeout(() => { if (shownAt === state.renderId) view.className = ''; }, 1500);
  // the pills were drawn where they used to be; now let them travel
  document.querySelectorAll('.pill').forEach((el) => el.style.setProperty('--i', el.closest('.sidebar') ? sideAt : barAt));
  updateBadges();
}

/* ============ 13. Games: catalogue, cards and launch integration ============ */
const MODES = [
  ['practice', 'Practice Mode', 'Explore the game and practise at your own pace.'],
  ['solo', 'Solo Mode', 'Enjoy the game on your own.'],
  ['joinRoom', 'Join Room', 'Enter a friend’s room using a room code.'],
  ['createRoom', 'Create Room', 'Create your own room and invite friends.']
];
const findGame = (id) => GAME_CATALOG.find((g) => g.id === id);
function renderGameCard(g) {
  return `<article class="card game">
    <div class="art">${g.art || ART}</div><h3>${esc(g.name)}</h3><p class="muted small">${esc(g.description)}</p>
    <p class="row wrap small"><span class="chip">${esc(g.genre)}</span><span class="chip">${g.available ? 'Available' : 'Coming soon'}</span>
    ${g.playCount ? `<span class="chip">${g.playCount} plays</span>` : ''}${g.releaseDate ? `<span class="chip">${esc(g.releaseDate)}</span>` : ''}</p>
    <button class="btn primary" data-action="open-game" data-id="${esc(g.id)}">${g.available ? 'Play' : 'View'}</button></article>`;
}
function openGameDetails(id) {
  const g = findGame(id);
  if (!g?.available) return modal('<h2>This game isn’t available yet.</h2><p class="muted">We’re preparing something fun. Check back soon!</p>');
  if (g.open) return g.open();   // a game with its own pre-game menu
  openGameModeSelector(g);
}
function openGameModeSelector(g) {
  const supported = (m) => Boolean(g.supportedModes?.[m] && (m === 'joinRoom' ? g.joinRoom : m === 'createRoom' ? g.createRoom : g.launch));
  const d = modal(`<h2>${esc(g.name)}</h2><div class="modes">${MODES.map(([m, label, text]) => `<button class="card mode" data-mode="${m}" ${supported(m) ? '' : 'disabled'}><b>${label}</b><span class="muted small">${text}</span>${supported(m) ? '' : '<span class="chip">Not supported by this game</span>'}</button>`).join('')}</div>
    <form id="join" class="row" hidden><input id="code" aria-label="Room code" placeholder="Room code" maxlength="8" autocomplete="off"><button class="btn primary">Join</button></form>`);
  d.onclick = (e) => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode;
    if (!mode) return;
    if (mode === 'joinRoom') { $('#join', d).hidden = false; $('#code', d).focus(); }
    else if (mode === 'createRoom') createGameRoom(g);
    else launchGame(g, mode);
  };
  $('#join', d).onsubmit = (e) => { e.preventDefault(); joinGameRoom(g, $('#code', d).value); };
}
async function launchGame(g, mode, options = {}) {
  try {
    closeModal();
    $('#view').innerHTML = '<div id="game-root"></div>';
    await g.launch(mode, { ...options, container: $('#game-root') });
    const recentGames = [g.id, ...(state.profile.recentGames || []).filter((x) => x !== g.id)].slice(0, 10);
    await saveDraft({ recentGames });
  } catch (e) { fail(e, 'The game couldn’t start.'); }
}
async function joinGameRoom(g, raw) {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(code)) return toast('Room codes are 4 to 8 letters or numbers.', 'error');
  try { await g.joinRoom(code); closeModal(); } catch (e) { fail(e, 'Couldn’t join that room.'); }
}
async function createGameRoom(g) {
  try {
    const code = await g.createRoom();     // the game must create a real room and return its code
    modal(`<h2>Room created</h2><p>Share this code with friends:</p><p class="big">${esc(code)}</p>`);
  } catch (e) { fail(e, 'Couldn’t create a room.'); }
}
/* Call once from a game when a match genuinely finishes (casual, unverified stats). */
async function recordMatchResult(gameId, outcome) {
  if (!findGame(gameId) || !['win', 'loss', 'draw'].includes(outcome)) return;
  requireOnline();
  const me = ref('users', state.user.uid);
  const fields = await runTransaction(db, async (tx) => {
    const u = (await tx.get(me)).data();
    const next = {
      gamesPlayed: u.gamesPlayed + 1, wins: u.wins + (outcome === 'win' ? 1 : 0), losses: u.losses + (outcome === 'loss' ? 1 : 0),
      recentGames: [gameId, ...(u.recentGames || []).filter((x) => x !== gameId)].slice(0, 10)
    };
    tx.update(me, next);
    return next;
  });
  Object.assign(state.profile, fields);
}
window.PlayFlex = Object.freeze({ recordMatchResult });

const grid = (games, title, text = '') => (games.length ? `<div class="grid">${games.map(renderGameCard).join('')}</div>` : empty(title, text));
const section = (title, body) => `<section class="section"><h2>${title}</h2>${body}</section>`;
const recentGames = () => (state.profile.recentGames || []).map(findGame).filter(Boolean);
const newGames = () => GAME_CATALOG.filter((g) => g.available && g.releaseDate && Date.now() - Date.parse(g.releaseDate) < 30 * 864e5);
const popular = () => GAME_CATALOG.filter((g) => g.playCount > 0).sort((a, b) => b.playCount - a.playCount);
const chips = () => `<div class="chips filters" role="group" aria-label="Categories">${['All', ...CATEGORIES].map((c) => `<button class="chip-btn${state.filter === c ? ' on' : ''}" aria-pressed="${state.filter === c}" data-action="filter" data-value="${c}">${c}</button>`).join('')}</div>`;
const matching = () => GAME_CATALOG.filter((g) => (state.filter === 'All' || g.genre === state.filter) && g.name.toLowerCase().includes(state.search.toLowerCase()));
const noGames = () => (GAME_CATALOG.length ? empty('No games match that.', 'Try another name or category.') : empty('No games are available right now.', 'PlayFlex is getting ready for its first games. Check back soon!'));
const results = () => { const list = matching(); return list.length ? `<div class="grid">${list.map(renderGameCard).join('')}</div>` : noGames(); };

const feature = (g) => `<article class="feature">
  <div class="art" data-action="open-game" data-id="${g.id}">${g.art}</div>
  <div class="plate"><div><h3>${esc(g.name)}</h3><p>${esc(g.pitch || g.description)}</p></div><button class="btn" data-action="open-game" data-id="${g.id}">Play</button></div>
</article>`;
const category = (c, i) => {
  const count = GAME_CATALOG.filter((g) => g.genre === c).length;
  return `<button class="card cat c${i % 4}" data-action="category" data-value="${c}"><span class="orb">${icon(c === 'Party Games' ? 'party' : c.toLowerCase())}</span><span><b>${c}</b><small>${count ? `${count} game${count > 1 ? 's' : ''}` : 'Coming soon'}</small></span></button>`;
};
function renderHome(view) {
  const p = state.profile;
  view.innerHTML = `<section class="hello panel"><span class="halo">${avatar(state.pub.avatarId, 'lg')}</span><div class="hello-main"><h1>Welcome back, ${esc(state.pub.gamertag)}</h1><p class="muted">Ready for your next adventure?</p></div>
      <div class="quick"><a href="#/profile"><b>${p.gamesPlayed || 0}</b><span>Games played</span></a><a href="#/profile"><b>${p.wins || 0}</b><span>Wins</span></a><a href="#/friends"><b>${icon('friends')}</b><span>Friends</span></a></div></section>
    <div class="stage">${GAME_CATALOG.filter((g) => g.available).map(feature).join('')}</div>
    ${section('Explore categories', `<div class="cats">${CATEGORIES.map(category).join('')}</div>`)}
    ${section('Continue playing', grid(recentGames(), 'Your gaming history starts here.'))}
    ${section('Newly launched', grid(newGames(), 'Nothing new has launched yet. Stay tuned.'))}
    ${section('Most played', grid(popular(), 'The community’s favourites will appear here.'))}
    ${section('Games', GAME_CATALOG.length ? results() : noGames())}`;
}
function searchBox() { return `<label class="search">${icon('search')}<input type="search" id="game-search" placeholder="Search games" aria-label="Search games" value="${esc(state.search)}"></label>`; }
function bindSearch() { $('#game-search').oninput = (e) => { $('#view').className = ''; state.search = e.target.value; $('#results').innerHTML = results(); }; }
function renderDiscover(view) {
  view.innerHTML = `${searchBox()}${chips()}<div id="results">${results()}</div>
    ${section('Recently launched', grid(newGames(), 'Nothing new has launched yet. Stay tuned.'))}
    ${section('Most played', grid(popular(), 'The community’s favourites will appear here.'))}
    ${section('Recently played', grid(recentGames(), 'Your gaming history starts here.'))}
    ${section('Coming soon', grid(GAME_CATALOG.filter((g) => g.status === 'coming_soon'), 'Nothing announced yet.', 'Announcements will show up here.'))}`;
  bindSearch();
}
function renderGames(view) {
  view.innerHTML = `${searchBox()}${chips()}<div id="results">${results()}</div>`;
  bindSearch();
}

/* ============ 14. Friends ============ */
const TABS = [['friends', 'My Friends'], ['incoming', 'Friend Requests'], ['sent', 'Sent Requests'], ['find', 'Find Players'], ['blocked', 'Blocked Users']];
const btn = (action, id, label, cls = 'ghost') => `<button class="btn ${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
function personCard(uid, p, sub, actions) {
  return `<article class="card person">${avatar(p.avatarId)}<div class="grow"><b>${esc(p.gamertag)}</b><span class="muted small">${esc(sub)}</span></div><div class="row wrap">${actions}</div></article>`;
}
async function renderFriends(view, stale) {
  if (param() === 'blocked') state.friendsTab = 'blocked';
  const tab = state.friendsTab;
  view.innerHTML = `<div class="tabs" role="tablist">${TABS.map(([id, label]) => `<button role="tab" aria-selected="${tab === id}" data-action="tab" data-value="${id}">${label}</button>`).join('')}</div><div id="list">${skeleton()}</div>`;
  const list = $('#list');
  const uid = state.user.uid;
  if (tab === 'find') {
    list.innerHTML = `<form id="find" class="row"><input id="who" class="grow" placeholder="Exact gamertag" aria-label="Gamertag" maxlength="16" autocomplete="off" autocapitalize="off"><button class="btn primary">Search</button></form>
      <div id="found">${empty('Search by gamertag to find your next gaming companion.')}</div>`;
    $('#find').onsubmit = (e) => { e.preventDefault(); busy($('#find .primary'), findPlayer); };
    return;
  }
  try {
    const col = (name) => collection(db, name);
    let cards = []; let none;
    if (tab === 'friends') {
      none = empty('You haven’t added any friends yet.', '', '<button class="btn primary" data-action="tab" data-value="find">Add friends</button>');
      const snap = await getDocs(query(col('friendships'), where('memberUids', 'array-contains', uid), limit(100)));
      cards = await Promise.all(snap.docs.map(async (d) => { const f = otherOf(d.id); return personCard(f, await person(f), `Friends since ${fmtDate(data(d).createdAt)}`,
        btn('message', f, 'Message', 'primary') + btn('view', f, 'View profile') + btn('remove-friend', f, 'Remove') + btn('options', f, `${icon('more')}<span class="sr">More options</span>`)); }));
    } else if (tab === 'blocked') {
      none = empty('You haven’t blocked anyone.');
      const snap = await getDocs(query(col('users/' + uid + '/blocked'), limit(100)));
      cards = await Promise.all(snap.docs.map(async (d) => personCard(d.id, await person(d.id), 'Blocked', btn('unblock', d.id, 'Unblock'))));
    } else {
      const incoming = tab === 'incoming';
      none = empty(incoming ? 'No incoming requests.' : 'You haven’t sent any requests.');
      const snap = await getDocs(query(col('friendRequests'), where(incoming ? 'toUid' : 'fromUid', '==', uid), where('status', '==', 'pending'), limit(100)));
      cards = await Promise.all(snap.docs.map(async (d) => { const f = otherOf(d.id); return personCard(f, await person(f), fmtDate(data(d).createdAt),
        incoming ? btn('accept', f, 'Accept', 'primary') + btn('decline', f, 'Decline') + btn('view', f, 'View') : btn('cancel', f, 'Cancel request')); }));
    }
    if (!stale()) list.innerHTML = cards.length ? `<div class="stack">${cards.join('')}</div>` : none;
  } catch (e) { console.error(e); if (!stale()) list.innerHTML = errorState(e); }
}
async function findPlayer() {
  const name = $('#who').value.trim().toLowerCase();
  const out = $('#found');
  if (!name) return;
  if (gamertagProblem(name)) { out.innerHTML = empty('No player found.', 'Check the spelling of the gamertag.'); return; }
  out.innerHTML = skeleton(1);
  try {
    const hit = await getDoc(ref('usernames', name));
    const uid = hit.exists() ? hit.data().uid : null;
    if (uid) state.people.delete(uid);
    const p = uid && (await person(uid));
    if (!p || p.deleted) { out.innerHTML = empty('No player found.', 'Check the spelling of the gamertag.'); return; }
    out.innerHTML = personCard(uid, p, p.bio || 'PlayFlex player', uid === state.user.uid ? '<span class="chip">That’s you</span>'
      : btn('add', uid, 'Add Friend', 'primary') + btn('view', uid, 'View profile'));
  } catch (e) { console.error(e); out.innerHTML = errorState(e); }
}
async function profileDialog(uid) {
  const p = await person(uid);
  modal(`<div class="preview">${avatar(p.avatarId, 'xl')}<h2>${esc(p.gamertag)}</h2><p>${esc(p.bio || 'No bio yet.')}</p><p class="muted small">Joined ${fmtDate(p.createdAt)}</p></div>
    <div class="row wrap center">${btn('report-user', uid, 'Report')}${btn('block', uid, 'Block', 'danger')}</div>`);
}

/* ============ 15. Chat ============ */
async function openConversation(friend) {
  requireOnline();
  const id = pairId(state.user.uid, friend);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref('conversations', id));
    if (!snap.exists()) tx.set(ref('conversations', id), {
      memberUids: id.split('_'), createdAt: serverTimestamp(), lastMessage: '', lastMessageAt: serverTimestamp(),
      lastSenderUid: '', lastMessageId: '', readAt: { [state.user.uid]: serverTimestamp() }
    });
  });
  go(`#/chats/${id}`);
}
const isUnread = (c) => c.lastSenderUid && c.lastSenderUid !== state.user.uid && millis(c.lastMessageAt) > millis(c.readAt?.[state.user.uid]);

function renderChats(view, stale) {
  const open = param();
  if (open && !open.split('_').includes(state.user.uid)) return go('#/chats');
  view.innerHTML = `<div class="chat${open ? ' open' : ''}"><aside id="convos" class="panel">${skeleton()}</aside><section id="thread" class="panel">${open ? skeleton(4) : empty('Your conversations', 'Pick a chat. Conversations appear after you connect with friends.', '<a class="btn primary" href="#/friends">Go to Friends</a>')}</section></div>`;
  let convos = new Map();
  const hooks = {};
  const listOff = onSnapshot(query(collection(db, 'conversations'), where('memberUids', 'array-contains', state.user.uid), limit(50)), async (snap) => {
    const rows = snap.docs.map((d) => ({ id: d.id, ...data(d) })).sort((a, b) => millis(b.lastMessageAt) - millis(a.lastMessageAt));
    convos = new Map(rows.map((c) => [c.id, c]));
    hooks.markRead?.();
    try {
      const html = await Promise.all(rows.map(async (c) => {
        const p = await person(otherOf(c.id));
        return `<a href="#/chats/${c.id}" class="convo${c.id === open ? ' active' : ''}">${avatar(p.avatarId, 'sm')}<span class="grow"><b>${esc(p.gamertag)}</b><span class="muted small">${esc(c.lastMessage || 'No messages yet')}</span></span>${isUnread(c) && c.id !== open ? '<em class="dot" aria-label="Unread"></em>' : ''}</a>`;
      }));
      if (!stale()) $('#convos').innerHTML = html.join('') || empty('No conversations yet.', 'They appear after you connect with friends.');
    } catch (e) { console.error(e); if (!stale()) $('#convos').innerHTML = errorState(e); }
  }, (e) => { console.error(e); $('#convos').innerHTML = errorState(e); });
  state.pageSubs.push(listOff);
  if (open) openThread(open, stale, () => convos.get(open), hooks).catch((e) => { console.error(e); if (!stale()) $('#thread').innerHTML = errorState(e); });
}

async function openThread(cid, stale, convo, hooks) {
  const me = state.user.uid;
  const friend = otherOf(cid);
  const [p, tie, conv] = await Promise.all([person(friend), getDoc(ref('friendships', cid)), getDoc(ref('conversations', cid))]);
  if (stale()) return;
  if (!conv.exists()) { $('#thread').innerHTML = empty('Conversation not found.', 'Open it from your friends list.'); return; }
  const canSend = tie.exists();
  $('#thread').innerHTML = `<header class="row"><a class="icon-btn mobile-only" href="#/chats" aria-label="Back to conversations">${icon('back')}</a>${avatar(p.avatarId, 'sm')}<b class="grow">${esc(p.gamertag)}</b>${p.deleted ? '' : btn('options', friend, `${icon('more')}<span class="sr">Options</span>`)}</header>
    <div id="scroll"><button id="older" class="btn ghost" hidden>Load older messages</button><div id="messages">${skeleton(4)}</div></div>
    <button id="jump" class="btn primary" hidden>New messages ↓</button>
    ${canSend ? `<form id="composer" class="row"><textarea id="text" rows="1" maxlength="1000" placeholder="Message" aria-label="Message"></textarea><span id="count" class="muted small"></span><button class="btn primary" aria-label="Send">${icon('send')}</button></form>` : '<p class="notice">You can only message accepted friends.</p>'}`;

  const col = collection(db, 'conversations', cid, 'messages');
  const all = new Map();
  const seen = new Map();   // message id -> when it first appeared
  let cursor = null; let started = false;
  const scroller = $('#scroll');
  const atBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  const toBottom = () => { scroller.scrollTop = scroller.scrollHeight; $('#jump').hidden = true; };

  function draw() {
    const items = [...all.values()].sort((a, b) => millis(a.createdAt) - millis(b.createdAt));
    let prev = null; let day = '';
    $('#messages').innerHTML = items.map((m) => {
      const d = fmtDate(m.createdAt);
      const head = d !== day ? `<p class="day">${d}</p>` : '';
      const grouped = !head && prev?.senderUid === m.senderUid && millis(m.createdAt) - millis(prev.createdAt) < 300000;
      day = d; prev = m;
      const mine = m.senderUid === me;
      if (!seen.has(m.id)) seen.set(m.id, started && seen.size ? Date.now() : 0);
      const isNew = Date.now() - seen.get(m.id) < 500;
      return `${head}<div class="msg ${mine ? 'mine' : 'theirs'}${grouped ? ' grouped' : ''}${isNew ? ' new' : ''}"><p>${esc(m.text)}</p><span class="meta">${m.pending ? 'Sending…' : fmtTime(m.createdAt)}${mine ? '' : ` <button class="link" data-report="${m.id}">Report</button>`}</span></div>`;
    }).join('') || empty('Say hello 👋', 'This is the start of your conversation.');
  }
  async function markRead() {
    const c = convo();
    if (document.hidden || !c || !isUnread(c)) return;
    try { await updateDoc(ref('conversations', cid), { [`readAt.${me}`]: serverTimestamp() }); }
    catch (e) { console.error(e); }
    const n = state.notes.find((x) => x.id === `msg_${friend}_${me}` && !x.read);
    if (n) updateDoc(ref('notifications', n.id), { read: true }).catch(console.error);
  }

  hooks.markRead = markRead;
  const off = onSnapshot(query(col, orderBy('createdAt', 'desc'), limit(PAGE_SIZE)), { includeMetadataChanges: true }, (snap) => {
    const stick = !started || atBottom();
    let incoming = false;
    snap.docChanges().forEach((c) => { if (started && c.type === 'added' && c.doc.data().senderUid !== me) incoming = true; });
    snap.docs.forEach((d) => all.set(d.id, { id: d.id, ...data(d), pending: d.metadata.hasPendingWrites }));
    if (!started) { cursor = snap.docs.at(-1) || null; $('#older').hidden = snap.size < PAGE_SIZE; started = true; }
    draw();
    if (stick) toBottom(); else if (incoming) $('#jump').hidden = false;
    setTimeout(markRead, 300);
  }, (e) => { console.error(e); $('#messages').innerHTML = errorState(e); });
  state.pageSubs.push(off);

  $('#jump').onclick = toBottom;
  $('#older').onclick = (e) => busy(e.currentTarget, async () => {
    const snap = await getDocs(query(col, orderBy('createdAt', 'desc'), startAfter(cursor), limit(PAGE_SIZE)));
    const height = scroller.scrollHeight;
    snap.docs.forEach((d) => all.set(d.id, { id: d.id, ...data(d) }));
    cursor = snap.docs.at(-1) || cursor;
    $('#older').hidden = snap.size < PAGE_SIZE;
    draw();
    scroller.scrollTop += scroller.scrollHeight - height;
  });
  $('#messages').onclick = (e) => {
    const id = e.target.closest('[data-report]')?.dataset.report;
    if (id) reportDialog('message', friend, `conversations/${cid}/messages/${id}`, all.get(id).text);
  };
  if (!canSend) return;
  const input = $('#text');
  input.oninput = () => { $('#count').textContent = input.value.length > 800 ? `${input.value.length}/1000` : ''; };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#composer').requestSubmit(); } };
  $('#composer').onsubmit = async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const before = convo();
    const caughtUp = !before?.lastSenderUid || before.lastSenderUid === friend || millis(before.readAt?.[friend]) >= millis(before.lastMessageAt);
    input.value = ''; $('#count').textContent = '';
    try {
      requireOnline();
      const msg = doc(col);
      const batch = writeBatch(db);
      batch.set(msg, { senderUid: me, text, createdAt: serverTimestamp() });
      batch.update(ref('conversations', cid), { lastMessage: text.slice(0, 120), lastMessageAt: serverTimestamp(), lastSenderUid: me, lastMessageId: msg.id, [`readAt.${me}`]: serverTimestamp() });
      const sending = batch.commit();
      toBottom();
      await sending;
      // one notification per unread burst, not per message
      if (caughtUp) setDoc(...note(friend, 'message', 'New message', 'msg')).catch(console.error);
    } catch (err) {
      all.forEach((m, k) => { if (m.pending && m.text === text) all.delete(k); });
      draw();
      input.value = input.value || text;
      fail(err, 'Message not sent. ' + friendlyError(err));
    }
  };
}

/* ============ 16. Profile and notifications ============ */
function renderProfile(view) {
  const p = state.profile; const pub = state.pub;
  const stat = (label, value) => `<div class="card stat"><b>${value}</b><span>${label}</span></div>`;
  view.innerHTML = `<section class="panel hello profile-hero"><div class="cover" aria-hidden="true"></div><span class="halo">${avatar(pub.avatarId, 'xl')}</span><div class="grow"><h1>${esc(pub.gamertag)}</h1><p>${esc(pub.bio || 'No bio yet.')}</p><p class="muted small">Joined ${fmtDate(pub.createdAt)}</p></div><button class="btn primary" data-action="edit-profile">Edit profile</button></section>
    <div class="stats">${stat('Games played', p.gamesPlayed)}${stat('Wins', p.wins)}${stat('Losses', p.losses)}</div>
    <p class="muted small">Stats are casual and unverified.</p>
    ${section('Recently played', grid(recentGames(), 'Your gaming history starts here.'))}`;
}
function editProfile() {
  let chosen = state.pub.avatarId;
  const d = modal(`<h2>Edit profile</h2><form class="stack"><label for="bio">Bio (public)</label><textarea id="bio" rows="3" maxlength="160">${esc(state.pub.bio)}</textarea><p class="label">Avatar</p>${avatarGrid(chosen)}<button class="btn primary">Save changes</button></form>`);
  d.querySelectorAll('.avatar-pick').forEach((b) => b.addEventListener('click', () => { chosen = b.dataset.id; }));
  $('form', d).onsubmit = (e) => {
    e.preventDefault();
    busy($('form .primary', d), async () => {
      await savePublic({ bio: $('#bio', d).value.trim(), avatarId: chosen });
      closeModal(); toast('Profile updated.'); router();
    });
  };
}
async function savePublic(fields) {
  requireOnline();
  const uid = state.user.uid;
  const batch = writeBatch(db);
  const shared = Object.fromEntries(Object.entries(fields).filter(([k]) => k === 'bio' || k === 'avatarId'));
  if (Object.keys(shared).length) batch.update(ref('users', uid), { ...shared, updatedAt: serverTimestamp() });
  batch.update(ref('publicProfiles', uid), fields);
  await batch.commit();
  Object.assign(state.pub, fields); Object.assign(state.profile, shared);
  state.people.delete(uid);
}

function renderNotifications(view) {
  view.innerHTML = `<div class="row end"><button class="btn ghost" data-action="read-all">Mark all as read</button><button class="btn ghost" data-action="clear-notes">Clear all</button></div><div id="notes">${skeleton()}</div>`;
  renderNotificationList();
}
async function renderNotificationList() {
  const id = state.renderId;
  const rows = await Promise.all(visibleNotes().map(async (n) => {
    const p = await person(n.relatedUid).catch(() => ({ gamertag: 'A player' }));
    const text = { friend_request: 'wants to be your friend.', friend_accept: 'accepted your friend request.', message: 'sent you a message.', game_invite: `invited you to play ${roomGame(n.room)}.` }[n.type];
    return `<article class="card person${n.read ? '' : ' unread'}">${avatar(p.avatarId, 'sm')}<div class="grow"><b>${esc(n.title)}</b><span class="small">${esc(p.gamertag)} ${text}</span><span class="muted small">${fmtDate(n.createdAt)} ${fmtTime(n.createdAt)}</span></div>
      <div class="row wrap">${btn('open-note', n.id, 'Open', 'primary')}${n.read ? '' : btn('read', n.id, 'Mark read')}${btn('remove-note', n.id, 'Remove')}</div></article>`;
  }));
  const box = $('#notes');
  if (box && id === state.renderId) box.innerHTML = rows.length ? `<div class="stack">${rows.join('')}</div>` : empty('All quiet.', 'Friend requests and messages will show up here.');
}

/* ============ 17. Settings and legal ============ */
function renderSettings(view) {
  const p = state.profile; const pub = state.pub;
  const sw = (attr, key, label, on) => `<label class="switch"><span>${label}</span><input type="checkbox" role="switch" ${attr}="${key}" ${on ? 'checked' : ''}></label>`;
  const box = (title, body) => `<section class="panel stack"><h2>${title}</h2>${body}</section>`;
  view.innerHTML = `<div class="settings">
    ${box('Account', `<dl class="facts"><dt>Google account</dt><dd>${esc(state.user.email)} <span class="muted small">(only you see this)</span></dd><dt>Gamertag</dt><dd>${esc(pub.gamertag)}</dd><dt>Created</dt><dd>${fmtDate(p.createdAt)}</dd></dl><button class="btn ghost" data-action="sign-out">Sign out</button>`)}
    ${box('Profile', `<button class="btn ghost" data-action="edit-profile">Change avatar or bio</button>${sw('data-public', 'acceptingRequests', 'Accept new friend requests', pub.acceptingRequests)}`)}
    ${box('In-app notifications', `${sw('data-note', 'friendRequests', 'Friend requests', p.prefs?.friendRequests !== false)}${sw('data-note', 'friendAccepts', 'Accepted requests', p.prefs?.friendAccepts !== false)}${sw('data-note', 'messages', 'New messages', p.prefs?.messages !== false)}<p class="muted small">PlayFlex doesn’t send background push notifications.</p>`)}
    ${box('Appearance and sound', `${sw('data-pref', 'light', 'Light theme', prefs.theme === 'light')}${sw('data-pref', 'reducedMotion', 'Reduce motion', prefs.reducedMotion)}${sw('data-pref', 'sfx', 'Sound effects', prefs.sfx)}${sw('data-pref', 'music', 'Background music', prefs.music)}<label class="switch"><span>Music volume</span><input type="range" min="0" max="1" step="0.05" data-pref="volume" value="${prefs.volume}"></label>`)}
    ${box('Privacy and safety', `<a href="#/friends/blocked">Blocked users</a><a href="#/privacy">Privacy Policy</a><a href="#/terms">Terms and Conditions</a><button class="btn ghost" data-action="problem">Report a problem</button><button class="btn danger" data-action="delete-account">Delete my account</button>`)}
  </div>`;
  view.onchange = (e) => changeSetting(e.target).catch((err) => { fail(err); if (route() === 'settings') router(); });
  state.pageSubs.push(() => { view.onchange = null; });
}
async function changeSetting(el) {
  const { pref, note: key, public: pubKey } = el.dataset;
  if (pref) {
    if (pref === 'light') prefs.theme = el.checked ? 'light' : 'dark';
    else prefs[pref] = el.type === 'range' ? Number(el.value) : el.checked;
    savePrefs(); audioContext(); syncMusic();
  } else if (key) {
    const next = { friendRequests: true, friendAccepts: true, messages: true, ...state.profile.prefs, [key]: el.checked };
    await saveDraft({ prefs: next }); updateBadges(); toast('Settings saved.');
  } else if (pubKey) { await savePublic({ [pubKey]: el.checked }); toast('Settings saved.'); }
}

/* DRAFT legal text: have it reviewed before public launch. */
const LEGAL = {
  terms: ['Terms and Conditions', [
    ['Accounts', `You sign in with Google and must be at least ${MIN_AGE}, or older if your country requires it. Where the law requires a parent or guardian’s consent, do not use PlayFlex without it.`],
    ['Usernames and profiles', 'Gamertags are unique and cannot currently be changed. Your gamertag, avatar, bio and join date are visible to signed-in players. Offensive or impersonating names may be removed.'],
    ['Friends and chat', 'Direct messages are only possible between accepted friends. You can remove or block anyone.'],
    ['Your content', 'You are responsible for what you write. You allow PlayFlex to store and show it so the service can work.'],
    ['Acceptable behaviour', 'No harassment, hate, threats, sexual content involving minors, scams, spam, cheating or attempts to break or misuse the service.'],
    ['Reporting and blocking', 'Use Report or Block in a player’s options. We may review reports and remove content or accounts.'],
    ['Account deletion', 'You can delete your account in Settings.'],
    ['Limitations', 'PlayFlex is an early service provided as is. Statistics are unverified, and the service may change or be unavailable.']
  ]],
  privacy: ['Privacy Policy', [
    ['What we collect', 'From Google sign-in, Firebase Authentication holds your account identifier, email, name and profile photo link. PlayFlex’s database does not copy the email or photo. You give us a gamertag, date of birth, optional gender, avatar and bio. We store your friendships, requests, blocks, messages, notifications, statistics and reports.'],
    ['Why', 'To run your account and social features, to check the minimum age (date of birth only), and to handle safety reports. Gender is optional and not used for features. Analytics is not enabled.'],
    ['Who can see it', 'Signed-in players can see your public profile. Only you can read your date of birth and gender through the app. Messages are visible to the two participants. The operators of PlayFlex can access stored data, including messages and reports. Messages are not end-to-end encrypted.'],
    ['Multiplayer games', 'Battles connect players’ devices directly (peer to peer) using the PeerJS service to set up the connection. Other players in your battle, including random ones, may be able to see your IP address. Your gamertag and room messages are sent to them. Room messages are not saved by PlayFlex.'],
    ['Where it is stored', 'On Google Firebase (Authentication and Cloud Firestore). Your browser stores display and sound preferences and Firebase’s sign-in session.'],
    ['Account deletion', 'Deleting your account removes your profile, gamertag, friendships, requests, notifications, block list, the messages you sent and your sign-in record.'],
    ['What remains', 'Messages other people sent, an empty conversation record containing both account identifiers and timestamps, your identifier on other players’ block lists, and safety reports (including any quoted message). To ask for these to be removed, or if deletion fails, contact the operator: [ADD CONTACT EMAIL].'],
    ['Your choices', 'You can edit your public profile, stop new friend requests, block players and delete your account.']
  ]]
};
function renderLegal(page) {
  const [title, parts] = LEGAL[page];
  $('#app').innerHTML = `<main class="legal page panel">${logo()}<a class="btn ghost" href="${state.user ? '#/settings' : '#/'}">Back</a><h1>${title}</h1>
    <p class="notice">Draft for review. This text has not been legally approved.</p>${parts.map(([h, t]) => `<h2>${h}</h2><p>${esc(t)}</p>`).join('')}</main>`;
  window.scrollTo(0, 0);
}

/* ============ 18. Actions (one delegated listener) ============ */
const reload = () => router();
const after = (msg) => { toast(msg); reload(); };
const ACTIONS = {
  login: (_, el) => login(el),
  'sign-out': async () => { await signOut(auth); toast('Signed out.'); },
  reload: () => location.reload(),
  'close-modal': closeModal,
  collapse: () => { prefs.collapsed = !prefs.collapsed; savePrefs(); },
  more: () => modal(`<h2>More</h2><nav class="more-nav">${['discover', 'profile', 'notifications', 'settings'].map((p) => navLink(p, route())).join('')}</nav>`) && updateBadges(),
  'toggle-music': (_, el) => { prefs.music = !prefs.music; savePrefs(); syncMusic(); el.innerHTML = icon(prefs.music ? 'sound' : 'mute'); el.setAttribute('aria-pressed', prefs.music); },
  'ob-back': () => { state.step -= 1; renderOnboarding(); },
  'ob-skip': (_, el) => busy(el, async () => { await saveDraft({ gender: '', genderText: '', onboardingStep: 4 }); state.step = 4; renderOnboarding(); }),
  'pick-avatar': (id, el) => {
    el.parentElement.querySelectorAll('.avatar-pick').forEach((b) => { b.classList.toggle('selected', b === el); b.setAttribute('aria-pressed', b === el); });
    const preview = $('#ob .preview');
    if (preview && !el.closest('dialog')) { state.draft.avatarId = id; preview.innerHTML = `${avatar(id, 'xl pop')}<b>${AVATAR_MAP.get(id)[1]}</b>`; }
  },
  category: (_, el) => { state.filter = el.dataset.value; go('#/games'); },
  filter: (_, el) => { state.filter = el.dataset.value; reload(); },
  'open-game': (id) => openGameDetails(id),
  tab: (_, el) => { state.friendsTab = el.dataset.value; if (param()) history.replaceState(null, '', '#/friends'); reload(); },
  add: (id, el) => busy(el, () => sendRequest(id)),
  accept: (id, el) => busy(el, async () => { await acceptRequest(id); reload(); }),
  decline: (id, el) => busy(el, async () => { await severTie(id); after('Request declined.'); }),
  cancel: (id, el) => busy(el, async () => { await severTie(id); after('Request cancelled.'); }),
  'remove-friend': (id) => confirmBox('Remove this friend?', 'You won’t be able to message each other until you’re friends again.', 'Remove friend', async () => { await severTie(id); after('Friend removed.'); }),
  block: (id) => confirmBox('Block this player?', 'This ends any friendship and stops requests and messages between you.', 'Block player', async () => { await severTie(id, true); after('Player blocked.'); }),
  unblock: (id, el) => busy(el, async () => { requireOnline(); await deleteDoc(ref('users', state.user.uid, 'blocked', id)); after('Player unblocked.'); }),
  view: (id, el) => busy(el, () => profileDialog(id)),
  options: (id) => modal(`<h2>Player options</h2><div class="stack">${btn('view', id, 'View profile')}${btn('remove-friend', id, 'Remove friend')}${btn('report-user', id, 'Report player')}${btn('block', id, 'Block player', 'danger')}</div>`),
  'report-user': (id) => reportDialog('user', id),
  problem: () => reportDialog('problem', ''),
  message: (id, el) => busy(el, () => openConversation(id)),
  'edit-profile': editProfile,
  read: (id, el) => busy(el, () => updateDoc(ref('notifications', id), { read: true })),
  'remove-note': (id, el) => busy(el, () => deleteDoc(ref('notifications', id))),
  'open-note': async (id, el) => busy(el, async () => {
    const n = state.notes.find((x) => x.id === id);
    if (!n.read) await updateDoc(ref('notifications', id), { read: true });
    if (n.type === 'game_invite') return joinRoom(n.room);
    if (n.type === 'message') return go(`#/chats/${n.relatedRequestId}`);
    state.friendsTab = n.type === 'friend_request' ? 'incoming' : 'friends';
    go('#/friends');
  }),
  'read-all': (_, el) => busy(el, async () => {
    const batch = writeBatch(db);
    state.notes.filter((n) => !n.read).forEach((n) => batch.update(ref('notifications', n.id), { read: true }));
    await batch.commit(); toast('All marked as read.');
  }),
  'clear-notes': () => confirmBox('Clear notifications?', 'This removes them permanently. Friend requests themselves stay.', 'Clear all', () => deleteAll(state.notes.map((n) => ref('notifications', n.id)))),
  'delete-account': () => {
    const d = modal(`<h2>Delete your account</h2><p>This permanently removes your profile, gamertag, friendships, notifications and the messages you sent. Messages others sent, safety reports and an empty conversation record remain (see the Privacy Policy).</p>
      <p class="muted small">You’ll confirm with Google. Type DELETE to continue.</p><input id="confirm" aria-label="Type DELETE" autocomplete="off"><button class="btn danger" id="really" disabled>Delete permanently</button>`);
    $('#confirm', d).oninput = (e) => { $('#really', d).disabled = e.target.value !== 'DELETE'; };
    $('#really', d).onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true; b.classList.add('loading');
      try { await deleteAccount(); closeModal(); toast('Your account was deleted.'); }
      catch (err) {
        fail(err, 'Deletion did not finish, so some data may remain. ' + friendlyError(err));
        b.disabled = false; b.classList.remove('loading');
        if (!state.appSubs.length && state.profile) listenNotifications();
      }
    };
  }
};

/* ============ 19. Boot ============ */
/* Glass reflection follows the mouse (not used on touch screens). */
function followPointer() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let queued = false;
  addEventListener('pointermove', (e) => {
    if (queued || calm()) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const el = e.target.closest?.('.card, .feature, .hello');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  }, { passive: true });
}
function boot() {
  applyPrefs();
  document.documentElement.classList.toggle('lite', LITE);
  followPointer();
  const gameContext = {
    modal, closeModal, toast, esc,
    gamertag: () => state.pub.gamertag,
    friends: async () => {
      const snap = await getDocs(query(collection(db, 'friendships'), where('memberUids', 'array-contains', state.user.uid), limit(100)));
      return Promise.all(snap.docs.map(async (d) => { const uid = otherOf(d.id); const p = await person(uid); return { uid, name: p.gamertag, avatar: avatar(p.avatarId, 'sm') }; }));
    },
    invite: (to, room) => setDoc(...note(to, 'game_invite', 'Game invite', 'inv', { room })),
    setMusic: (on) => { audio.paused = !on; syncMusic(); },
    refresh: () => { if (state.user && ['home', 'profile', 'discover'].includes(route())) router(); }
  };
  initSteel({ ...gameContext, recordResult: (outcome) => recordMatchResult('steel_dominion', outcome) });
  initIron({ ...gameContext, recordResult: (outcome) => recordMatchResult('iron_clash', outcome) });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    if (el.closest('dialog') && el.matches('a')) closeModal();
    sfx('click');
    Promise.resolve(ACTIONS[el.dataset.action]?.(el.dataset.id, el)).catch(fail);
  });
  document.addEventListener('click', (e) => { if (e.target.closest('dialog a.nav-link')) closeModal(); });
  // browsers only allow audio after a user gesture
  addEventListener('pointerdown', () => { audioContext(); syncMusic(); }, { once: true });
  addEventListener('keydown', () => { audioContext(); if (!audio.timer) syncMusic(); }, { once: true });
  document.addEventListener('visibilitychange', syncMusic);
  addEventListener('hashchange', () => { if (auth.currentUser === state.user) router(); });
  addEventListener('offline', () => { $('#offline').hidden = false; });
  addEventListener('online', () => { $('#offline').hidden = true; });
  $('#offline').hidden = navigator.onLine;
  getRedirectResult(auth).then((r) => { if (r) toast('Signed in.'); }).catch((e) => fail(e));
  onAuthStateChanged(auth, (user) => { window.__pfReady = true; onUser(user); });
}
boot();
