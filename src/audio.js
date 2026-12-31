/**
 * Procedural Web Audio & Haptics Engine (zero external audio files needed).
 * Synthesizes:
 *   - Dry baked-wafer stress creaks as you pull/bend the cookie
 *   - Layered crisp biscuit fracture snap + cascading micro-crumb crackles
 *   - Delicate handmade rice-paper unfold flutter
 *   - Warm distant New Year bronze temple bell harmonic (Joya no Kane)
 */

export class TeaHouseAudio {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.hapticsEnabled = true;
    this.bellVolume = 0.34;
    this.lastCreakTime = 0;
  }

  configure({ soundEnabled, hapticsEnabled, bellVolume }) {
    if (typeof soundEnabled === 'boolean') this.enabled = soundEnabled;
    if (typeof hapticsEnabled === 'boolean') this.hapticsEnabled = hapticsEnabled;
    if (typeof bellVolume === 'number') this.bellVolume = bellVolume;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  createNoiseBuffer(ctx, durationSec) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    return buf;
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

  /** Dry tactile wafer creak tick during pull tension or initial taps */
  playCreak(intensity = 0.5) {
    this.vibrate(Math.round(8 + intensity * 14));
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    if (now - this.lastCreakTime < 0.055) return;
    this.lastCreakTime = now;

    // 2–3 tiny dry stress-fracture clicks
    const clicks = 1 + (intensity > 0.55 ? 2 : 1);
    for (let i = 0; i < clicks; i++) {
      const t0 = now + i * (0.012 + Math.random() * 0.015);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900 + Math.random() * 2300 + intensity * 900, t0);
      filter.Q.setValueAtTime(4.2, t0);

      const gain = this.ctx.createGain();
      const peak = (0.09 + intensity * 0.16) * (1 - i * 0.22);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.028 + Math.random() * 0.018);

      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start(t0, Math.random() * 0.6, 0.06);
    }
  }

  /** Crisp hollow golden wafer snap + cascading crumb crackle */
  playCrackSnap() {
    // Rich tactile burst pattern for mobile vibration motors
    this.vibrate([26, 22, 42, 18, 12]);
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1) Sharp dry snap transient (high-mid crunchy burst)
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = this.noiseBuffer;

    const snapHP = ctx.createBiquadFilter();
    snapHP.type = 'highpass';
    snapHP.frequency.setValueAtTime(1150, now);

    const snapPeak = ctx.createBiquadFilter();
    snapPeak.type = 'peaking';
    snapPeak.frequency.setValueAtTime(3400, now);
    snapPeak.Q.setValueAtTime(1.4, now);
    snapPeak.gain.setValueAtTime(9, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.001, now);
    snapGain.gain.exponentialRampToValueAtTime(0.68, now + 0.0025);
    snapGain.gain.exponentialRampToValueAtTime(0.11, now + 0.024);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    snapSrc.connect(snapHP).connect(snapPeak).connect(snapGain).connect(ctx.destination);
    snapSrc.start(now, 0.05, 0.16);

    // 2) Hollow baked shell resonant "pop" body
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(520, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(145, now + 0.048);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.28, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);

    bodyOsc.connect(bodyGain).connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.065);

    // 3) Secondary fracture crackle & falling biscuit crumbs on lacquer table
    for (let i = 0; i < 11; i++) {
      const delay = 0.015 + Math.pow(i / 11, 1.55) * 0.34 + Math.random() * 0.02;
      const t0 = now + delay;
      const crumb = ctx.createBufferSource();
      crumb.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + Math.random() * 3800, t0);
      bp.Q.setValueAtTime(3.2 + Math.random() * 3.5, t0);

      const g = ctx.createGain();
      const amp = (0.22 * (1 - i / 13) + 0.04) * (0.65 + Math.random() * 0.45);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(amp, t0 + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.016 + Math.random() * 0.018);

      crumb.connect(bp).connect(g).connect(ctx.destination);
      crumb.start(t0, Math.random() * 0.9, 0.045);
    }
  }

  /** Soft handmade washi rice-paper rustle + subtle distant temple bell chime */
  playPaperReveal() {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1) Airy paper unfold swoosh
    const paperSrc = ctx.createBufferSource();
    paperSrc.buffer = this.noiseBuffer;

    const paperBP = ctx.createBiquadFilter();
    paperBP.type = 'bandpass';
    paperBP.frequency.setValueAtTime(1200, now);
    paperBP.frequency.exponentialRampToValueAtTime(2600, now + 0.28);
    paperBP.Q.setValueAtTime(1.1, now);

    const paperGain = ctx.createGain();
    paperGain.gain.setValueAtTime(0.0001, now);
    paperGain.gain.linearRampToValueAtTime(0.085, now + 0.14);
    paperGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);

    paperSrc.connect(paperBP).connect(paperGain).connect(ctx.destination);
    paperSrc.start(now, 0.2, 0.62);

    // 2) Subtle distant New Year temple bronze bell (inharmonic warm partials)
    if (this.bellVolume > 0.01) {
      const baseFreq = 261.63; // Warm resonant C4 temple chime
      const partials = [
        { mult: 1.0, gain: 0.42, decay: 3.4 },
        { mult: 2.008, gain: 0.24, decay: 2.4 },
        { mult: 2.756, gain: 0.11, decay: 1.55 },
        { mult: 3.98, gain: 0.05, decay: 0.95 },
      ];

      const masterBell = ctx.createGain();
      masterBell.gain.setValueAtTime(this.bellVolume * 0.22, now + 0.08);
      masterBell.connect(ctx.destination);

      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * p.mult, now + 0.08);

        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.0001, now + 0.08);
        pg.gain.linearRampToValueAtTime(p.gain, now + 0.11);
        pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.11 + p.decay);

        osc.connect(pg).connect(masterBell);
        osc.start(now + 0.08);
        osc.stop(now + 0.15 + p.decay);
      }
    }
  }

  /** Soft gentle ceramic clink when placing a fresh cookie on the saucer */
  playFreshCookie() {
    this.vibrate(10);
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }
}
