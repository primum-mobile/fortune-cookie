import fortunesData from '../data/fortunes.json';
import { TeaHouseAudio } from './audio.js';
import { FortuneScene } from './scene.js';
import { DEFAULT_SETTINGS, SettingsStore, TUNER_SCHEMA } from './settingsStore.js';

const CATEGORIES = ['All', ...new Set(fortunesData.map((f) => f.category))];

function generateLuckyNumbers() {
  const nums = new Set();
  while (nums.size < 6) {
    nums.add(1 + Math.floor(Math.random() * 49));
  }
  return [...nums].sort((a, b) => a - b);
}

class App {
  constructor() {
    this.store = new SettingsStore();
    this.audio = new TeaHouseAudio();
    this.recentIds = [];
    this.currentFortune = null;
    this.currentNumbers = [];

    this.els = {
      canvas: document.getElementById('view'),
      btnArchive: document.getElementById('btn-archive'),
      btnTuner: document.getElementById('btn-tuner'),
      hint: document.getElementById('hint'),
      slipActions: document.getElementById('slip-actions'),
      btnFlip: document.getElementById('btn-flip'),
      btnCopy: document.getElementById('btn-copy'),
      btnAnother: document.getElementById('btn-another'),
      archive: document.getElementById('archive'),
      categoryTabs: document.getElementById('category-tabs'),
      archiveList: document.getElementById('archive-list'),
      btnArchiveClose: document.getElementById('btn-archive-close'),
      panel: document.getElementById('panel'),
      panelBody: document.getElementById('panel-body'),
      panelStatus: document.getElementById('panel-status'),
      btnTunerReset: document.getElementById('btn-tuner-reset'),
      btnTunerClose: document.getElementById('btn-tuner-close'),
    };

    this.scene = new FortuneScene(this.els.canvas, {
      audio: this.audio,
      onTensionChange: (t, cracked) => this.onTension(t, cracked),
      onCracked: () => this.onCracked(),
      onFlipChanged: (flipped) => {
        this.els.btnFlip.textContent = flipped ? 'Front' : 'Flip';
      },
      onReady: () => {
        this.prepareFortune();
      },
    });

    this.buildPanel();
    this.bindEvents();

    this.store.onChange((snap) => {
      this.scene.applySettings(snap);
      this.syncPanel(snap);
    });
    this.store.onStatus((status) => {
      this.els.panelStatus.textContent = status;
    });

    this.store.init().then(() => {
      this.renderArchive();
      this.prepareFortune();
    });
  }

  getFilteredFortunes() {
    const cat = this.store.get('categoryFilter') || 'All';
    if (cat === 'All') return fortunesData;
    const out = fortunesData.filter((f) => f.category === cat);
    return out.length ? out : fortunesData;
  }

  pickRandomFortune() {
    const pool = this.getFilteredFortunes();
    let choices = pool.filter((f) => !this.recentIds.includes(f.id));
    if (!choices.length) {
      this.recentIds = [];
      choices = pool;
    }
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    this.recentIds.push(chosen.id);
    if (this.recentIds.length > Math.min(24, pool.length - 1)) this.recentIds.shift();
    return chosen;
  }

  prepareFortune(forced = null) {
    this.currentFortune = forced || this.pickRandomFortune();
    this.currentNumbers = generateLuckyNumbers();
    this.scene.loadFortune(this.currentFortune, this.currentNumbers);
  }

  resetForNext(forced = null) {
    this.els.slipActions.hidden = true;
    this.els.btnFlip.textContent = 'Flip';
    this.els.hint.classList.remove('gone');
    this.els.hint.textContent = 'Pull apart or tap to crack';
    this.currentFortune = forced || this.pickRandomFortune();
    this.currentNumbers = generateLuckyNumbers();
    this.scene.resetCookie(this.currentFortune, this.currentNumbers);
  }

  onTension(t, cracked) {
    if (cracked || t > 0.08) {
      this.els.hint.classList.add('gone');
    }
  }

  onCracked() {
    this.els.hint.classList.add('gone');
    setTimeout(() => {
      if (this.scene.state === 'open') {
        this.els.slipActions.hidden = false;
      }
    }, 620);
  }

  buildPanel() {
    const body = this.els.panelBody;
    body.innerHTML = '';
    this.controls = new Map();

    for (const item of TUNER_SCHEMA) {
      if (item.group) {
        const g = document.createElement('div');
        g.className = 'group';
        g.textContent = item.group;
        body.appendChild(g);
        continue;
      }

      const line = document.createElement('label');
      line.className = 'line';

      const name = document.createElement('span');
      name.textContent = item.label;

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'reset';
      resetBtn.textContent = '↺';
      resetBtn.title = 'Back to default';
      resetBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.store.resetKey(item.key);
      });

      line.addEventListener('dblclick', (e) => {
        e.preventDefault();
        this.store.resetKey(item.key);
      });

      if (item.type === 'checkbox') {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(DEFAULT_SETTINGS[item.key]);
        input.addEventListener('change', () => {
          this.store.set(item.key, input.checked, { immediate: true });
        });
        line.append(name, input, resetBtn);
        this.controls.set(item.key, { type: 'checkbox', input, resetBtn });
      } else {
        const out = document.createElement('output');
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(item.min);
        input.max = String(item.max);
        input.step = String(item.step);
        input.value = String(DEFAULT_SETTINGS[item.key]);

        const decimals = (String(item.step).split('.')[1] || '').length;
        input.addEventListener('input', () => {
          const v = parseFloat(input.value);
          out.textContent = v.toFixed(decimals);
          this.store.set(item.key, v, { immediate: false });
        });

        line.append(name, out, input, resetBtn);
        this.controls.set(item.key, { type: 'range', input, out, resetBtn, decimals });
      }

      body.appendChild(line);
    }
  }

  syncPanel(snap) {
    for (const [key, c] of this.controls.entries()) {
      const val = snap[key];
      const mod = this.store.isModified(key);
      c.resetBtn.hidden = !mod;
      if (c.type === 'checkbox') {
        c.input.checked = Boolean(val);
      } else {
        c.input.value = String(val);
        c.out.textContent = Number(val).toFixed(c.decimals);
      }
    }
    this.renderArchive();
  }

  renderArchive() {
    const active = this.store.get('categoryFilter') || 'All';
    this.els.categoryTabs.innerHTML = '';
    for (const cat of CATEGORIES) {
      const count = cat === 'All' ? fortunesData.length : fortunesData.filter((f) => f.category === cat).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cat-tab${cat === active ? ' active' : ''}`;
      btn.textContent = `${cat} (${count})`;
      btn.addEventListener('click', () => {
        this.store.set('categoryFilter', cat, { immediate: true });
        if (this.scene.state === 'whole') this.prepareFortune();
      });
      this.els.categoryTabs.appendChild(btn);
    }

    const list = this.getFilteredFortunes();
    this.els.archiveList.innerHTML = '';
    for (const f of list) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'archive-row';
      const en = document.createElement('div');
      en.className = 'archive-row-en';
      en.textContent = f.english;
      const meta = document.createElement('div');
      meta.className = 'archive-row-meta';
      meta.textContent = `${f.original}  ·  ${f.category} · ${f.ref}`;
      row.append(en, meta);
      row.addEventListener('click', () => {
        this.els.archive.hidden = true;
        this.resetForNext(f);
      });
      this.els.archiveList.appendChild(row);
    }
  }

  bindEvents() {
    const togglePanel = () => {
      const next = !this.els.panel.hidden;
      this.els.panel.hidden = next;
      this.els.btnTuner.classList.toggle('active', !next);
    };

    this.els.btnTuner.addEventListener('click', togglePanel);
    this.els.btnTunerClose.addEventListener('click', () => {
      this.els.panel.hidden = true;
      this.els.btnTuner.classList.remove('active');
    });
    this.els.btnTunerReset.addEventListener('click', () => this.store.resetAll());

    this.els.btnArchive.addEventListener('click', () => {
      this.els.archive.hidden = false;
    });
    this.els.btnArchiveClose.addEventListener('click', () => {
      this.els.archive.hidden = true;
    });

    this.els.btnFlip.addEventListener('click', () => this.scene.toggleFlipPaper());
    this.els.btnAnother.addEventListener('click', () => this.resetForNext());

    this.els.btnCopy.addEventListener('click', async () => {
      if (!this.currentFortune) return;
      const f = this.currentFortune;
      const text = `"${f.english}"\n${f.original} (${f.reading})\n— ${f.category}, ${f.ref}\nLucky Numbers: ${this.currentNumbers.join(' ')}`;
      try {
        await navigator.clipboard.writeText(text);
        this.els.btnCopy.textContent = 'Copied';
        setTimeout(() => {
          this.els.btnCopy.textContent = 'Copy';
        }, 1200);
      } catch {
        // ignore
      }
    });

    // Keyboard shortcuts matching A-Wagen (T toggles Settings, Esc closes overlays, Space cracks/next)
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 't' || e.key === 'T') {
        togglePanel();
      } else if (e.key === 'Escape') {
        this.els.archive.hidden = true;
        this.els.panel.hidden = true;
        this.els.btnTuner.classList.remove('active');
      } else if (e.key === ' ' && this.els.archive.hidden) {
        e.preventDefault();
        if (this.scene.state === 'whole') this.scene.triggerCrack();
        else this.resetForNext();
      } else if ((e.key === 'f' || e.key === 'F') && this.scene.state === 'open') {
        this.scene.toggleFlipPaper();
      }
    });
  }
}

window.__luckyCookieApp = new App();
