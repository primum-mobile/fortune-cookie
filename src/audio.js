/**
 * Authentic Sampled Foley Audio & Haptics Engine.
 * Pre-fetches real studio biscuit/wafer fracture snaps, dry stress micro-cracks,
 * thin paper slip unfolds, and crisp paper flip flicks (12 clips, ~85 KB total),
 * decoded into Web Audio API AudioBuffers for zero-latency mobile playback,
 * layered with subtle natural pitch variation and optional distant temple bell harmonic.
 */

const SAMPLE_MANIFEST = {
  cracks: ['crack_1.mp3', 'crack_2.mp3', 'crack_3.mp3', 'crack_4.mp3', 'crack_5.mp3'],
  creaks: ['creak_1.mp3', 'creak_2.mp3', 'creak_3.mp3'],
  unfolds: ['paper_unfold_1.mp3', 'paper_unfold_2.mp3'],
  flips: ['paper_flip_1.mp3', 'paper_flip_2.mp3'],
};

export class TeaHouseAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.hapticsEnabled = true;
    this.bellVolume = 0.22;
    this.lastCreakTime = 0;
    this.lastPicked = new Map();

    // Raw ArrayBuffers fetched eagerly on boot (so decoding after first user gesture is instant)
    this.rawFiles = new Map();
    this.decodedNames = new Set();
    this.buffers = { cracks: [], creaks: [], unfolds: [], flips: [] };
    this.decodingStarted = false;

    this.prefetchRawSamples();
  }

  configure({ soundEnabled, hapticsEnabled, bellVolume }) {
    if (typeof soundEnabled === 'boolean') this.enabled = soundEnabled;
    if (typeof hapticsEnabled === 'boolean') this.hapticsEnabled = hapticsEnabled;
    if (typeof bellVolume === 'number') this.bellVolume = bellVolume;
  }

  prefetchRawSamples() {
    const base = `${import.meta.env.BASE_URL || './'}assets/audio/`;
    const allNames = Object.values(SAMPLE_MANIFEST).flat();
    for (const name of allNames) {
      fetch(`${base}${name}`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => {
          if (!ab) return;
          this.rawFiles.set(name, ab);
          if (this.ctx) {
            this.decodeSingle(name, ab);
          }
        })
        .catch(() => {});
    }
  }

  async decodeSingle(name, arrayBuf) {
    if (!this.ctx || this.decodedNames.has(name)) return;
    this.decodedNames.add(name);
    try {
      // Slice copy because decodeAudioData detaches the ArrayBuffer
      const audioBuf = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      for (const [group, list] of Object.entries(SAMPLE_MANIFEST)) {
        if (list.includes(name)) {
          this.buffers[group].push(audioBuf);
          break;
        }
      }
    } catch {
      // Ignore decode failure on restricted codecs
    }
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.decodingStarted) {
      this.decodingStarted = true;
      for (const [name, ab] of this.rawFiles.entries()) {
        this.decodeSingle(name, ab);
      }
    }
  }

  vibrate(pattern) {
    if (!this.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  pickBuffer(group) {
    const arr = this.buffers[group];
    if (!arr || !arr.length) return null;
    if (arr.length === 1) return arr[0];
    const prev = this.lastPicked.get(group);
    let idx = Math.floor(Math.random() * arr.length);
    if (idx === prev) idx = (idx + 1) % arr.length;
    this.lastPicked.set(group, idx);
    return arr[idx];
  }

  playBuffer(buf, { gain = 1.0, rate = 1.0, delay = 0, lowpass = 0 } = {}) {
    if (!this.ctx || !buf) return false;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(rate, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, now);

    if (lowpass > 0) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(lowpass, now);
      src.connect(lp).connect(g).connect(this.ctx.destination);
    } else {
      src.connect(g).connect(this.ctx.destination);
    }

    src.start(now);
    return true;
  }

  /** Dry tactile wafer stress micro-crack during pull tension or taps */
  playCreak(intensity = 0.5) {
    this.vibrate(Math.round(8 + intensity * 14));
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (now - this.lastCreakTime < 0.065) return;
    this.lastCreakTime = now;

    const buf = this.pickBuffer('creaks');
    if (buf) {
      const rate = 0.94 + Math.random() * 0.14 + intensity * 0.08;
      this.playBuffer(buf, { gain: 0.34 + intensity * 0.42, rate });
    }
  }

  /** Crisp real fortune-cookie snap + secondary flaky crumbs settling on the ceramic dish */
  playCrackSnap() {
    this.vibrate([24, 18, 38, 14, 10]);
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const mainBuf = this.pickBuffer('cracks');
    if (mainBuf) {
      // Main crispy dry wafer snap with slight natural pitch variation
      const rate = 0.95 + Math.random() * 0.11;
      this.playBuffer(mainBuf, { gain: 0.96, rate });

      // Subtle delayed tiny crumb micro-crackles as shards hit the stoneware dish
      const crumbA = this.pickBuffer('creaks');
      if (crumbA) {
        this.playBuffer(crumbA, { gain: 0.24, rate: 1.08 + Math.random() * 0.18, delay: 0.11 });
      }
      const crumbB = this.pickBuffer('creaks');
      if (crumbB) {
        this.playBuffer(crumbB, { gain: 0.15, rate: 1.18 + Math.random() * 0.22, delay: 0.22 });
      }
    }
  }

  /** Crisp real thin paper slip unfold rustle + optional gentle distant New Year bronze bell */
  playPaperReveal() {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const unfoldBuf = this.pickBuffer('unfolds');
    if (unfoldBuf) {
      this.playBuffer(unfoldBuf, { gain: 0.58, rate: 0.96 + Math.random() * 0.08 });
    }

    // Optional understated distant bronze temple bell harmonic (tunable in Settings)
    if (this.bellVolume > 0.01) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const baseFreq = 261.63;
      const partials = [
        { mult: 1.0, gain: 0.38, decay: 3.2 },
        { mult: 2.008, gain: 0.20, decay: 2.1 },
        { mult: 2.756, gain: 0.09, decay: 1.4 },
      ];
      const masterBell = ctx.createGain();
      masterBell.gain.setValueAtTime(this.bellVolume * 0.16, now + 0.09);
      masterBell.connect(ctx.destination);

      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * p.mult, now + 0.09);

        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.0001, now + 0.09);
        pg.gain.linearRampToValueAtTime(p.gain, now + 0.13);
        pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.13 + p.decay);

        osc.connect(pg).connect(masterBell);
        osc.start(now + 0.09);
        osc.stop(now + 0.16 + p.decay);
      }
    }
  }

  /** Dedicated real crisp small-paper flip flick when turning the slip to read front/back */
  playPaperFlip() {
    this.vibrate(8);
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const flipBuf = this.pickBuffer('flips') || this.pickBuffer('unfolds');
    if (flipBuf) {
      this.playBuffer(flipBuf, { gain: 0.56, rate: 0.96 + Math.random() * 0.1 });
    }
  }

  /** Soft gentle tactile settle when a fresh cookie is placed onto the stoneware dish */
  playFreshCookie() {
    this.vibrate(9);
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const creakBuf = this.pickBuffer('creaks');
    if (creakBuf) {
      // Softened low-passed wafer settle touch on ceramic
      this.playBuffer(creakBuf, { gain: 0.22, rate: 0.78, lowpass: 1400 });
    }
  }
}
