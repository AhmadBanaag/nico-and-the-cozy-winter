import { audioManager } from '../../core/AudioManager.js';

/**
 * Physical Interaction & Player Gear Audio (Phase 3).
 *
 * Implements:
 *  - 4-Stage Material-Specific Snow Item Pickups:
 *      1. Snow Contact (hand touching snow surface)
 *      2. Snow Displacement (brushing/pushing granular snow aside)
 *      3. Material Contact (fabric / wood / wood_metal / paper)
 *      4. Item Retrieval (lifting free from snow + restrained distant memory resonance)
 *  - Mechanical Flashlight Switch Click (plastic snap + internal spring)
 *  - Dual-Formant Cold Player Breathing (inhale + frosty exhale)
 *  - Textured Wool-Mitten Hand Rubbing (Hold [H])
 */

export class InteractionAudio {
  constructor() {
    this._lastPickupTime = 0;
  }

  /**
   * Plays a realistic 4-stage snow pickup sequence tailored to the item's physical material.
   * @param {'fabric'|'wood'|'wood_metal'|'paper'} materialType
   */
  playSnowPickup(materialType = 'fabric') {
    const ctx = audioManager.getContext();
    const outBus = audioManager.getBus('player');
    if (!ctx || !outBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    // Prevent duplicate triggers
    if (now - this._lastPickupTime < 0.45) return;
    this._lastPickupTime = now;

    const isHeavy = materialType === 'wood_metal';

    // Stage 1 (0.00s): Soft snow contact (hand/mitten touching snow surface)
    this._playSnowBrushLayer(ctx, outBus, now, 0.11, 1650, 0.18, 0.7);

    // Stage 2 (0.08s): Snow displacement (brushing & scooping granular snow away)
    this._playSnowBrushLayer(
      ctx,
      outBus,
      now + 0.08,
      isHeavy ? 0.30 : 0.22,
      isHeavy ? 1150 : 2100,
      isHeavy ? 0.34 : 0.25,
      1.2,
    );

    // Stage 3 (0.24s): Material-specific object contact
    const tContact = now + (isHeavy ? 0.29 : 0.23);
    if (materialType === 'fabric') {
      // Red Mitten: muffled wool cloth clutch + soft snow shake-off
      this._playFabricGrab(ctx, outBus, tContact);
    } else if (materialType === 'wood') {
      // Wooden Bowl: dry hollow wooden knock + snow scrape
      this._playWoodContact(ctx, outBus, tContact);
    } else if (materialType === 'wood_metal') {
      // Toy Sled: heavier snow pull + wooden deck knock + subtle cold iron runner scrape
      this._playWoodContact(ctx, outBus, tContact);
      this._playMetalRunnerScrape(ctx, outBus, tContact + 0.04);
    } else if (materialType === 'paper') {
      // Child's Drawing: crisp cold paper crinkle & fold rustle
      this._playPaperRustle(ctx, outBus, tContact);
    }

    // Stage 4 (0.42s): Subtle retrieval lift (coat sleeve brush + loose snow falling off)
    this._playSnowBrushLayer(ctx, outBus, now + (isHeavy ? 0.46 : 0.39), 0.14, 2900, 0.13, 0.9);
  }

  _playSnowBrushLayer(ctx, outBus, startTime, duration, centerFreq, peakGain, grainDensity) {
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    let lp = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI) ** 1.25;
      const r = Math.random() * 2 - 1;
      const grit = Math.abs(r) > 0.65 ? r * 1.6 * grainDensity : r * 0.55;
      lp += 0.22 * (grit - lp);
      data[i] = Math.tanh((grit * 0.65 + lp * 0.55) * env);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centerFreq * 0.85, startTime);
    bp.frequency.linearRampToValueAtTime(centerFreq * 1.18, startTime + duration);
    bp.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(outBus);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  _playFabricGrab(ctx, outBus, t0) {
    const dur = 0.20;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI) ** 1.4;
      lp += 0.14 * ((Math.random() * 2 - 1) - lp);
      data[i] = lp * env * 2.2;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 460;
    bp.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(outBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  _playWoodContact(ctx, outBus, t0) {
    // Two resonant dry wooden cavity modes (hollow wooden bowl / sled deck)
    [295, 640].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * (0.97 + Math.random() * 0.06), t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t0 + 0.065);

      gain.gain.setValueAtTime(idx === 0 ? 0.26 : 0.12, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.085);

      osc.connect(gain);
      gain.connect(outBus);
      osc.start(t0);
      osc.stop(t0 + 0.095);
    });
  }

  _playMetalRunnerScrape(ctx, outBus, t0) {
    // Restrained cold iron runner contact/scrape (never loud or cartoonish)
    const dur = 0.18;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI);
      const ring = Math.sin(2 * Math.PI * 2480 * (i / ctx.sampleRate)) * 0.35 +
                   Math.sin(2 * Math.PI * 3710 * (i / ctx.sampleRate)) * 0.22;
      data[i] = (ring + (Math.random() * 2 - 1) * 0.35) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2650;
    hp.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(outBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  _playPaperRustle(ctx, outBus, t0) {
    // Crisp, dry, high-frequency crinkle bursts (frozen paper drawing)
    [0, 0.07, 0.15].forEach((offset, b) => {
      const dur = 0.085;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const u = i / len;
        const crinkle = Math.abs(Math.random() * 2 - 1) > 0.62 ? (Math.random() * 2 - 1) : 0;
        data[i] = crinkle * Math.sin(u * Math.PI);
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 3400 + b * 450;
      hp.Q.value = 1.4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.24 - b * 0.04, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + offset + dur);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(outBus);
      src.start(t0 + offset);
      src.stop(t0 + offset + dur + 0.01);
    });
  }

  /**
   * Realistic mechanical flashlight button click (housing transient + spring detent).
   */
  playFlashlightClick(turningOn = true) {
    const ctx = audioManager.getContext();
    const outBus = audioManager.getBus('player');
    if (!ctx || !outBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Short crisp plastic/metal transient click
    const len = Math.floor(ctx.sampleRate * 0.032);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const imp1 = Math.exp(-t * 280);
      const imp2 = t > 0.011 ? Math.exp(-(t - 0.011) * 320) * 0.7 : 0;
      data[i] = (Math.random() * 2 - 1) * (imp1 + imp2);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = turningOn ? 2350 : 1750;
    bp.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(outBus);
    src.start(now);

    // 2. Subtle hollow flashlight body thud
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(turningOn ? 320 : 250, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(110, now + 0.028);
    bodyGain.gain.setValueAtTime(0.14, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(outBus);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.035);
  }

  /**
   * Dual-formant cold human breathing (subtle vocal-tract air exhale in freezing air).
   */
  playColdBreath(intensity = 0.5) {
    const ctx = audioManager.getContext();
    const outBus = audioManager.getBus('player');
    if (!ctx || !outBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const dur = 0.62 + intensity * 0.28;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const u = i / len;
      // Natural breath contour: gentle rise, sustained shiver exhale, soft tail
      const env = Math.pow(Math.sin(u * Math.PI), 1.35) * (0.85 + 0.15 * Math.sin(u * 26 * intensity));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Two parallel vocal-tract formants (chest air ~520Hz + mouth whisper ~1350Hz)
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(480 + intensity * 140, now);
    f1.frequency.linearRampToValueAtTime(340, now + dur);
    f1.Q.value = 3.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1250 + intensity * 320, now);
    f2.frequency.linearRampToValueAtTime(920, now + dur);
    f2.Q.value = 2.6;

    const g1 = ctx.createGain();
    g1.gain.value = 0.08 + intensity * 0.14;
    const g2 = ctx.createGain();
    g2.gain.value = 0.04 + intensity * 0.08;

    src.connect(f1);
    src.connect(f2);
    f1.connect(g1);
    f2.connect(g2);
    g1.connect(outBus);
    g2.connect(outBus);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  /**
   * Textured wool-mitten rubbing Foley while warming hands (Hold [H]).
   */
  playHandRub() {
    const ctx = audioManager.getContext();
    const outBus = audioManager.getBus('player');
    if (!ctx || !outBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const dur = 0.17;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    let lp = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI) ** 1.2;
      const r = Math.random() * 2 - 1;
      lp += 0.18 * (r - lp);
      data[i] = (lp * 1.4 + r * 0.25) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(560 + Math.random() * 140, now);
    bp.frequency.linearRampToValueAtTime(420 + Math.random() * 110, now + dur);
    bp.Q.value = 1.3;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(outBus);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  /**
   * Mechanical dynamo flashlight hand-crank Foley (Hold [R]):
   * Tactile ratchet clicks + rising internal gear whir scaled by charge level (0..1).
   */
  playDynamoCrank(chargeRatio = 0.5) {
    const ctx = audioManager.getContext();
    const outBus = audioManager.getBus('player');
    if (!ctx || !outBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const dur = 0.19;

    // 1. Internal dynamo gear whir (pitch rises subtly as battery nears full)
    const whirOsc = ctx.createOscillator();
    const whirFilter = ctx.createBiquadFilter();
    const whirGain = ctx.createGain();
    const baseFreq = 195 + chargeRatio * 135;
    whirOsc.type = 'sawtooth';
    whirOsc.frequency.setValueAtTime(baseFreq * 0.92, now);
    whirOsc.frequency.linearRampToValueAtTime(baseFreq * 1.12, now + dur);

    whirFilter.type = 'bandpass';
    whirFilter.frequency.value = 680 + chargeRatio * 340;
    whirFilter.Q.value = 2.8;

    whirGain.gain.setValueAtTime(0.001, now);
    whirGain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    whirGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    whirOsc.connect(whirFilter);
    whirFilter.connect(whirGain);
    whirGain.connect(outBus);
    whirOsc.start(now);
    whirOsc.stop(now + dur + 0.01);

    // 2. Crisp plastic/metal ratchet ticks (3 rapid clicks per crank turn)
    [0.01, 0.075, 0.14].forEach((offset) => {
      const t0 = now + offset;
      const len = Math.floor(ctx.sampleRate * 0.016);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-(i / ctx.sampleRate) * 340);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2150 + Math.random() * 350;
      bp.Q.value = 2.2;

      const g = ctx.createGain();
      g.gain.value = 0.24;

      src.connect(bp);
      bp.connect(g);
      g.connect(outBus);
      src.start(t0);
    });
  }
}
