import { audioManager } from '../core/AudioManager.js';

/**
 * Shared Profile 1 (1990s Mechanical PC / CRT) Sound Effects for
 * DayCutsceneOverlay and EndingOverlay.
 *
 * Includes:
 *  - CRT Power-On relay click + warm degauss hum
 *  - Tactile 1990s mechanical keystroke clacks (with pitch variation & deeper backspace)
 *  - VHS tape glitch tracking tear
 *  - Classic CRT Power-Off descending cathode-ray zip + tube thump + static snap
 *  - Cleanly managed escalating CRT/VHS static hum bed
 */
class TerminalAudio {
  constructor() {
    this._staticSrc = null;
    this._humOsc = null;
    this._staticGain = null;
    this._lastKeyMs = 0;
  }

  _getOut() {
    try {
      const ctx = audioManager.getContext();
      if (!ctx || ctx.state !== 'running') return null;
      return { ctx, out: audioManager.getBus('ui') || ctx.destination };
    } catch {
      return null;
    }
  }

  /** CRT monitor power-on relay click + warm 60Hz/120Hz degauss buzz */
  playPowerOn() {
    const a = this._getOut();
    if (!a) return;
    const { ctx, out } = a;
    const now = ctx.currentTime;

    // 1. Mechanical power switch clack (14ms)
    const len = Math.floor(ctx.sampleRate * 0.016);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t / 0.0028) * 0.75 + Math.sin(Math.PI * 2 * 340 * t) * Math.exp(-t / 0.005) * 0.45;
    }
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = buf;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.45;
    nSrc.connect(nGain);
    nGain.connect(out);
    nSrc.start(now);

    // 2. Brief warm degauss hum (220ms)
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(60, now);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(lp);
    lp.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /** Profile 1: Tactile 1990s mechanical keyboard clack (switch snap + housing thock) */
  playKey(isBackspace = false) {
    const nowMs = performance.now();
    if (nowMs - this._lastKeyMs < 26) return;
    this._lastKeyMs = nowMs;

    const a = this._getOut();
    if (!a) return;
    const { ctx, out } = a;
    const now = ctx.currentTime;
    const pitch = isBackspace ? 0.78 + Math.random() * 0.08 : 0.92 + Math.random() * 0.16;

    const len = Math.floor(ctx.sampleRate * 0.028);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const click = (Math.random() * 2 - 1) * Math.exp(-t / 0.0022) * 0.88;
      const thock =
        Math.sin(Math.PI * 2 * 380 * pitch * t) * Math.exp(-t / 0.0065) * 0.65 +
        Math.sin(Math.PI * 2 * 1650 * pitch * t) * Math.exp(-t / 0.0025) * 0.42;
      const raw = click + thock;
      prev = prev + 0.72 * (raw - prev);
      d[i] = prev;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = isBackspace ? 0.36 : 0.30;
    src.connect(g);
    g.connect(out);
    src.start(now);
  }

  /** Gritty VHS tape tracking tear & static crackle */
  playGlitchTear() {
    const a = this._getOut();
    if (!a) return;
    const { ctx, out } = a;
    const now = ctx.currentTime;

    const dur = 0.18;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const env = Math.min(1, t / 0.006) * Math.exp(-t / (dur * 0.55));
      const burst = Math.floor(i / 180) % 3 !== 0 ? 1.0 : 0.25;
      const buzz = Math.sin(Math.PI * 2 * 115 * t) * 0.35;
      const noise = (Math.random() * 2 - 1) * (Math.random() < 0.25 ? 1.0 : 0.45);
      d[i] = (noise * burst + buzz) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.42;
    src.connect(g);
    g.connect(out);
    src.start(now);
  }

  /** Unmistakable CRT TV / Terminal Power-Off Shutoff (descending cathode zip + tube thump + static snap) */
  playPowerOff() {
    const a = this._getOut();
    if (!a) return;
    const { ctx, out } = a;
    const now = ctx.currentTime;

    const dur = 0.26;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      // Rapid descending cathode-ray shutoff zip (2400Hz -> 90Hz)
      const f = 90 + 2300 * Math.exp(-t / 0.038);
      ph += (Math.PI * 2 * f) / ctx.sampleRate;
      const zip = Math.sin(ph) * Math.exp(-t / 0.055) * 0.48;
      // Deep tube capacitor thump
      const thump = Math.sin(Math.PI * 2 * (140 * Math.exp(-t / 0.03) + 38) * t) * Math.exp(-t / 0.05) * 0.68;
      // Crisp static discharge snap
      const snap = (Math.random() * 2 - 1) * Math.exp(-t / 0.009) * 0.48;
      d[i] = zip + thump + snap;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.58;
    src.connect(g);
    g.connect(out);
    src.start(now);
  }

  /** Subtle 60Hz CRT transformer hum + escalating VHS tape hiss bed */
  startStaticBed(vhsLevel = 0.25) {
    this.stopStaticBed();
    const a = this._getOut();
    if (!a) return;
    const { ctx, out } = a;
    const now = ctx.currentTime;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      prev = prev + 0.36 * (Math.random() * 2 - 1 - prev);
      d[i] = prev * 0.6;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850 + vhsLevel * 850;
    bp.Q.value = 0.8;

    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 60;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.22;

    const gain = ctx.createGain();
    const target = 0.04 + vhsLevel * 0.14;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(target, now + 0.22);

    src.connect(bp);
    bp.connect(gain);
    hum.connect(humGain);
    humGain.connect(gain);
    gain.connect(out);

    src.start(now);
    hum.start(now);

    this._staticSrc = src;
    this._humOsc = hum;
    this._staticGain = gain;
  }

  stopStaticBed() {
    for (const node of [this._staticSrc, this._humOsc]) {
      if (node) {
        try {
          node.stop();
          node.disconnect();
        } catch {}
      }
    }
    if (this._staticGain) {
      try {
        this._staticGain.disconnect();
      } catch {}
    }
    this._staticSrc = null;
    this._humOsc = null;
    this._staticGain = null;
  }
}

export const terminalAudio = new TerminalAudio();
