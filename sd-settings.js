// Persistent settings and graphics presets.
const KEY = 'steel-dominion-settings-v1';

export const PRESETS = {
  low:    { textureSize: 256,  shadows: 0,    aa: 'none', ao: false, reflections: false, bloom: false, resolution: 0.75, viewDistance: 350, particles: 0.4, post: false },
  medium: { textureSize: 512,  shadows: 1024, aa: 'smaa', ao: false, reflections: true,  bloom: true,  resolution: 1.0,  viewDistance: 500, particles: 0.7, post: true },
  high:   { textureSize: 512,  shadows: 2048, aa: 'smaa', ao: true,  reflections: true,  bloom: true,  resolution: 1.0,  viewDistance: 650, particles: 1.0, post: true },
  ultra:  { textureSize: 1024, shadows: 4096, aa: 'msaa', ao: true,  reflections: true,  bloom: true,  resolution: 1.5,  viewDistance: 800, particles: 1.4, post: true },
};

const touch = matchMedia('(pointer: coarse)').matches;
const defaults = {
  preset: touch ? 'low' : 'high', ...PRESETS[touch ? 'low' : 'high'], fpsLimit: 0, showFps: false,
  mouseSens: 1, cameraSens: 1, aimSens: 1, camDistance: 13, camHeight: 3.2, camShake: 1, invertY: false, swapSticks: false, autoReload: true,
  lighting: 'afternoon',
  master: 0.8, engine: 0.7, weapons: 0.9, environment: 0.6, ui: 0.6,
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const out = { ...defaults };
    for (const k in defaults) if (typeof saved[k] === typeof defaults[k]) out[k] = saved[k];
    return out;
  } catch { return { ...defaults }; }
}

export const settings = load();
export const isTouch = touch;
const listeners = new Set();
export const onSettings = fn => listeners.add(fn);

export function setSetting(key, value) {
  settings[key] = value;
  if (key === 'preset' && PRESETS[value]) Object.assign(settings, PRESETS[value]);
  else if (key in PRESETS.low) settings.preset = 'custom';
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage blocked: keep in memory */ }
  listeners.forEach(fn => fn(key, value));
}

// Shown both here in-game and in the PlayFlex menu.
export const GRAPHICS_OPTIONS = [
    ['preset', 'Quality preset', ['low', 'medium', 'high', 'ultra', 'custom']], ['lighting', 'Lighting (practice / host)', ['afternoon', 'overcast']],
    ['textureSize', 'Texture quality (reload)', [256, 512, 1024]], ['shadows', 'Shadow quality', [0, 1024, 2048, 4096]], ['aa', 'Anti-aliasing', ['none', 'smaa', 'msaa']],
    ['ao', 'Ambient occlusion', 'bool'], ['reflections', 'Sky reflections', 'bool'], ['bloom', 'Bloom', 'bool'], ['post', 'Post-processing', 'bool'],
    ['resolution', 'Render resolution', [0.5, 2, 0.05]], ['viewDistance', 'View distance (m)', [250, 900, 50]], ['particles', 'Particle quality', [0.2, 1.5, 0.1]],
    ['fpsLimit', 'FPS limit', [0, 30, 60, 120]], ['showFps', 'Show FPS', 'bool'],
];
