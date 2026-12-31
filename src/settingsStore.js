/**
 * File-persisted Settings Store (modeled on A-Wagen's store.js):
 *   - Reads `/api/dev-panel-settings` (`dev-panel-settings.json` in repo) on startup.
 *   - An older file never overwrites newer settings (timestamp check).
 *   - Saves ONLY values that differ from DEFAULT_SETTINGS so new defaults always take effect.
 *   - Automated tests / webdriver browsers NEVER write to the repo settings file.
 */

export const DEFAULT_SETTINGS = {
  // Camera & Optical Lens (Macro DOF + Halation + AgX)
  exposure: 1.32,
  warmth: 0.58,
  colourDepth: 1.14,
  aperture: 1.05, // Macro bokeh strength
  maxBlurPx: 11.0,
  autoFocus: true,
  focusDist: 21.8,
  halation: 0.28,
  filmGrain: 0.022,
  taaEnabled: true,

  // Lighting & Baked Cycles GI
  keyLight: 1.0,
  rimLight: 1.0,
  bakedGI: 0.85,
  bakedAO: 0.92,

  // Wafer & Surface Material
  bumpDepth: 0.88,
  waferRoughness: 0.95,
  waferSSS: 0.34,
  tableGloss: 0.82,

  // Interaction, Haptics & Sound
  crackTension: 1.0,
  crumbCount: 52,
  hapticsEnabled: true,
  soundEnabled: true,
  bellVolume: 0.22,
  categoryFilter: 'All',
};

export const TUNER_SCHEMA = [
  { group: 'Camera & Optical Blur' },
  { key: 'exposure', label: 'Exposure', type: 'range', min: 0.5, max: 2.2, step: 0.02 },
  { key: 'warmth', label: 'Warm light', type: 'range', min: 0.0, max: 1.2, step: 0.02 },
  { key: 'colourDepth', label: 'Colour depth', type: 'range', min: 0.7, max: 1.5, step: 0.02 },
  { key: 'aperture', label: 'Lens blur (DOF)', type: 'range', min: 0.0, max: 2.2, step: 0.05 },
  { key: 'maxBlurPx', label: 'Bokeh radius', type: 'range', min: 0.0, max: 28.0, step: 0.5 },
  { key: 'autoFocus', label: 'Auto rack-focus', type: 'checkbox' },
  { key: 'focusDist', label: 'Manual focus', type: 'range', min: 9.0, max: 36.0, step: 0.2 },
  { key: 'halation', label: 'Film halation', type: 'range', min: 0.0, max: 0.9, step: 0.02 },
  { key: 'filmGrain', label: 'Film grain', type: 'range', min: 0.0, max: 0.07, step: 0.002 },
  { key: 'taaEnabled', label: 'Steady TAA', type: 'checkbox' },

  { group: 'Cycles Light & Wafer' },
  { key: 'keyLight', label: 'Table lamp', type: 'range', min: 0.2, max: 2.2, step: 0.05 },
  { key: 'rimLight', label: 'Rim lantern', type: 'range', min: 0.0, max: 2.5, step: 0.05 },
  { key: 'bakedGI', label: 'Cycles GI bounce', type: 'range', min: 0.0, max: 1.6, step: 0.05 },
  { key: 'bakedAO', label: 'Cycles cavity AO', type: 'range', min: 0.0, max: 1.4, step: 0.05 },
  { key: 'bumpDepth', label: 'Wafer micro-grain', type: 'range', min: 0.1, max: 2.2, step: 0.05 },
  { key: 'waferRoughness', label: 'Wafer matte', type: 'range', min: 0.55, max: 1.35, step: 0.02 },
  { key: 'waferSSS', label: 'Edge translucency', type: 'range', min: 0.0, max: 1.2, step: 0.02 },
  { key: 'tableGloss', label: 'Table sheen', type: 'range', min: 0.1, max: 1.3, step: 0.05 },

  { group: 'Touch & Sound' },
  { key: 'crackTension', label: 'Crack resistance', type: 'range', min: 0.55, max: 1.6, step: 0.05 },
  { key: 'crumbCount', label: 'Crumbs', type: 'range', min: 12, max: 96, step: 2 },
  { key: 'bellVolume', label: 'Temple bell', type: 'range', min: 0.0, max: 0.7, step: 0.02 },
  { key: 'hapticsEnabled', label: 'Haptics', type: 'checkbox' },
  { key: 'soundEnabled', label: 'Sound', type: 'checkbox' },
];

const LOCAL_KEY = 'lucky_cookie_settings_v2';
const API_ENDPOINT = '/api/dev-panel-settings';
const IS_LOCAL_DEV =
  typeof location !== 'undefined' && ['127.0.0.1', 'localhost'].includes(location.hostname);
// Only write repo settings file on localhost and never from automated headless browsers
const CAN_WRITE_FILE =
  IS_LOCAL_DEV &&
  typeof navigator !== 'undefined' &&
  !navigator.webdriver &&
  !/HeadlessChrome/i.test(navigator.userAgent || '');

function differs(key, value) {
  const def = DEFAULT_SETTINGS[key];
  if (typeof def === 'number' && typeof value === 'number') {
    return Math.abs(def - value) > 1e-5;
  }
  return def !== value;
}

function readLocal() {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return { updatedAt: 0, values: {} };
    const p = JSON.parse(raw);
    return {
      updatedAt: typeof p?.updatedAt === 'number' ? p.updatedAt : 0,
      values: p?.values && typeof p.values === 'object' ? p.values : {},
    };
  } catch {
    return { updatedAt: 0, values: {} };
  }
}

function writeLocal(payload) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export class SettingsStore {
  constructor() {
    this.changedValues = {};
    this.updatedAt = 0;
    this.listeners = new Set();
    this.statusListeners = new Set();
    this.saveTimer = null;
    this.status = 'Defaults';
  }

  getAll() {
    return { ...DEFAULT_SETTINGS, ...this.changedValues };
  }

  get(key) {
    return Object.prototype.hasOwnProperty.call(this.changedValues, key)
      ? this.changedValues[key]
      : DEFAULT_SETTINGS[key];
  }

  isModified(key) {
    return Object.prototype.hasOwnProperty.call(this.changedValues, key);
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onStatus(fn) {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  setStatus(text) {
    this.status = text;
    this.statusListeners.forEach((fn) => fn(text));
  }

  emit(key = null) {
    const snap = this.getAll();
    this.listeners.forEach((fn) => fn(snap, key));
  }

  async init() {
    const local = readLocal();
    let file = { updatedAt: 0, values: {} };
    let reachable = false;

    if (IS_LOCAL_DEV) {
      try {
        const r = await fetch(API_ENDPOINT, { cache: 'no-store' });
        if (r.ok) {
          const j = await r.json();
          reachable = true;
          file = {
            updatedAt: typeof j?.updatedAt === 'number' ? j.updatedAt : 0,
            values: j?.values && typeof j.values === 'object' ? j.values : {},
          };
        }
      } catch {
        reachable = false;
      }
    }

    let winner = file;
    let pushLocal = false;
    if (local.updatedAt > file.updatedAt) {
      winner = local;
      pushLocal = reachable && CAN_WRITE_FILE;
    }

    const cleaned = {};
    for (const [k, v] of Object.entries(winner.values || {})) {
      if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k) && differs(k, v)) {
        cleaned[k] = v;
      }
    }

    this.changedValues = cleaned;
    this.updatedAt = winner.updatedAt || 0;
    if (this.updatedAt > 0) writeLocal({ updatedAt: this.updatedAt, values: this.changedValues });

    const n = Object.keys(this.changedValues).length;
    this.setStatus(
      n ? (IS_LOCAL_DEV ? `${n} saved in dev-panel-settings.json` : `${n} saved locally`) : 'Defaults'
    );
    this.emit(null);

    if (pushLocal) await this.flush();
  }

  set(key, value, { immediate = false } = {}) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) return;
    if (differs(key, value)) {
      this.changedValues[key] = value;
    } else {
      delete this.changedValues[key];
    }
    this.updatedAt = Date.now();
    writeLocal({ updatedAt: this.updatedAt, values: this.changedValues });
    this.emit(key);
    this.scheduleWrite(immediate);
  }

  resetKey(key) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) return;
    delete this.changedValues[key];
    this.updatedAt = Date.now();
    writeLocal({ updatedAt: this.updatedAt, values: this.changedValues });
    this.emit(key);
    this.scheduleWrite(true);
  }

  resetAll() {
    this.changedValues = {};
    this.updatedAt = Date.now();
    writeLocal({ updatedAt: this.updatedAt, values: this.changedValues });
    this.emit(null);
    this.scheduleWrite(true);
  }

  scheduleWrite(immediate) {
    if (!CAN_WRITE_FILE) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.setStatus('Saving…');
    if (immediate) {
      this.flush();
    } else {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null;
        this.flush();
      }, 160);
    }
  }

  async flush() {
    if (!CAN_WRITE_FILE) return;
    const payload = { updatedAt: this.updatedAt, values: { ...this.changedValues } };
    try {
      const res = await fetch(API_ENDPOINT, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status === 'ignored-older' && json.data) {
        this.changedValues = { ...(json.data.values || {}) };
        this.updatedAt = json.data.updatedAt || this.updatedAt;
        writeLocal({ updatedAt: this.updatedAt, values: this.changedValues });
        this.emit(null);
        this.setStatus('Loaded newer file');
        return;
      }
      const n = Object.keys(this.changedValues).length;
      this.setStatus(n ? `Saved ${n} → dev-panel-settings.json` : 'Defaults → dev-panel-settings.json');
    } catch {
      this.setStatus('Saved locally');
    }
  }
}
