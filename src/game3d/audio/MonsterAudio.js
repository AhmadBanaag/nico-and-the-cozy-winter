import { audioManager } from '../../core/AudioManager.js';

/**
 * Organic Monster Presence, Chase & 5-Beat Physical Grab Audio (Phases 5 & 6).
 *
 * Replaces raw synthetic sawtooth screeches with physically believable,
 * animation-synced 3D spatial creature audio:
 *  - Distance-attenuated + air-absorption low-pass filtered HRTF positioning
 *  - Heavy, uneven snow footsteps synchronized with Stalker movement/stride
 *  - Antler-against-bark dry wood scrape when peeking behind pine trunks
 *  - Proximity-scaled raspy organic breathing + tattered coat rustle
 *  - 5-Beat Physical Jumpscare Audio synced directly to JumpscareSequence.js:
 *      1. Lunge: heavy rushing air + snow burst
 *      2. Grab: physical body impact + rough coat/fabric clutch
 *      3. Restraint: strained cloth + close-mic ragged monster breathing
 *      4. Close-Up: wet jaw-creak + guttural breathy vocal rasp (NO generic screech)
 *      5. Final Attack: blunt impact cut dead into 3 resonant wooden door knocks
 */

export class MonsterAudio {
  constructor() {
    this._paused = false;
    this._jumpscareBuffer = null;
    this._jumpscareOnsetSec = 0;
    this._jumpscareRawBytes = null;
    this._loadingJumpscare = false;
    this._activeJumpscareSrc = null;

    // Fetch raw MP3 bytes immediately so decode happens instantaneously on first AudioContext unlock
    this.preloadJumpscare();
  }

  preloadJumpscare() {
    if (this._jumpscareRawBytes || this._loadingJumpscare) return;
    this._loadingJumpscare = true;
    fetch('/assets/audio/jumpscare.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return;
        this._jumpscareRawBytes = buf;
        this._decodeJumpscareIfReady();
      })
      .catch((err) => {
        console.warn('[MonsterAudio] Could not preload /assets/audio/jumpscare.mp3:', err);
      })
      .finally(() => {
        this._loadingJumpscare = false;
      });
  }

  _decodeJumpscareIfReady() {
    if (this._jumpscareBuffer || !this._jumpscareRawBytes) return;
    const ctx = audioManager.getContext();
    if (!ctx) return;

    // Slice a copy since decodeAudioData detaches the ArrayBuffer
    const copy = this._jumpscareRawBytes.slice(0);
    ctx.decodeAudioData(
      copy,
      (decoded) => {
        this._jumpscareBuffer = decoded;
        // Auto-detect exact loud onset so any leading silence is trimmed for ZERO delay!
        const ch = decoded.getChannelData(0);
        const sr = decoded.sampleRate;
        let onsetSample = 0;
        for (let i = 0; i < ch.length; i++) {
          if (Math.abs(ch[i]) > 0.08) {
            // Step back 12ms before peak threshold so the very start of the transient is preserved
            onsetSample = Math.max(0, i - Math.floor(sr * 0.012));
            break;
          }
        }
        this._jumpscareOnsetSec = onsetSample / sr;
      },
      (err) => {
        console.warn('[MonsterAudio] Failed to decode jumpscare.mp3:', err);
      },
    );
  }

  /**
   * Plays the user-provided jumpscare audio INSTANTLY at its exact loud onset (0ms delay),
   * cleanly ducking ambience and fading out smoothly at the blackout cut.
   */
  playJumpscareAudio(durationSec = 1.25) {
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;

    this._decodeJumpscareIfReady();
    audioManager.setAmbientMix(0.0, 0.03);

    if (this._activeJumpscareSrc) {
      try {
        this._activeJumpscareSrc.stop();
      } catch {
        // Already stopped
      }
      this._activeJumpscareSrc = null;
    }

    const now = ctx.currentTime;

    if (this._jumpscareBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this._jumpscareBuffer;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1.15, now);
      // Clean tight cut right as blackout hits
      gain.gain.setValueAtTime(1.15, now + Math.max(0.1, durationSec - 0.06));
      gain.gain.linearRampToValueAtTime(0.001, now + durationSec);

      src.connect(gain);
      gain.connect(monBus);
      const maxPlay = Math.max(0.1, this._jumpscareBuffer.duration - this._jumpscareOnsetSec);
      src.start(now, this._jumpscareOnsetSec, Math.min(durationSec + 0.02, maxPlay));
      this._activeJumpscareSrc = src;
    } else {
      // Fallback if triggered before decode finished
      this.playJumpscareGrab();
      this.playJumpscareCloseup();
    }
  }

  setPaused(paused) {
    this._paused = paused;
  }

  /**
   * Creates an HRTF 3D spatial panner with physically realistic distance air absorption.
   */
  _createSpatialOut(ctx, worldPos, playerPos) {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.6;
    panner.maxDistance = 36.0;
    panner.rolloffFactor = 1.35;

    if (panner.positionX) {
      panner.positionX.value = worldPos.x;
      panner.positionY.value = worldPos.y ?? 1.6;
      panner.positionZ.value = worldPos.z;
    } else if (panner.setPosition) {
      panner.setPosition(worldPos.x, worldPos.y ?? 1.6, worldPos.z);
    }

    // Distance-based air absorption: far sounds lose sharp highs naturally
    const dist = playerPos
      ? Math.hypot(worldPos.x - playerPos.x, worldPos.z - playerPos.z)
      : 12;
    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = Math.max(480, 4800 - dist * 165);

    const monBus = audioManager.getBus('monster');
    airLp.connect(panner);
    if (monBus) panner.connect(monBus);
    return { input: airLp, dist };
  }

  /**
   * Heavy, slightly dragging monster snow footstep synced to StalkerAI stride.
   */
  playMonsterFootstep(worldPos, playerPos, isChasing = false) {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    if (!ctx || ctx.state !== 'running') return;

    const { input, dist } = this._createSpatialOut(ctx, { x: worldPos.x, y: 0.2, z: worldPos.z }, playerPos);
    if (dist > 30) return;

    const now = ctx.currentTime;
    const dur = isChasing ? 0.24 : 0.30;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const u = i / len;
      // Deeper, heavier boot/hoof-like thump + coarse snow crush
      const thump = Math.sin(2 * Math.PI * (44 + 22 * Math.exp(-t * 32)) * t) * Math.exp(-t * 20) * 0.65;
      const r = Math.random() * 2 - 1;
      lp += 0.14 * (r - lp);
      const crunchEnv = Math.sin(u * Math.PI) ** 1.2;
      const crunch = (lp * 1.4 + (Math.abs(r) > 0.7 ? r * 1.2 : r * 0.35)) * crunchEnv * 0.55;
      data[i] = Math.tanh(thump + crunch);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (isChasing ? 1.05 : 0.88) + (Math.random() - 0.5) * 0.14;

    const gain = ctx.createGain();
    gain.gain.value = isChasing ? 0.82 : 0.48;

    src.connect(gain);
    gain.connect(input);
    src.start(now);
  }

  /**
   * Subtle dry antler-against-pine-bark scrape when the Stalker tucks behind a tree to peek.
   */
  playBarkScrape(worldPos, playerPos) {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    if (!ctx || ctx.state !== 'running') return;

    const { input, dist } = this._createSpatialOut(ctx, { x: worldPos.x, y: 2.0, z: worldPos.z }, playerPos);
    if (dist > 24) return;

    const now = ctx.currentTime;
    const dur = 0.36;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI) * (0.6 + 0.4 * Math.sin(u * 42));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(720, now);
    bp.frequency.linearRampToValueAtTime(1180, now + dur);
    bp.Q.value = 4.2;

    const gain = ctx.createGain();
    gain.gain.value = 0.28;

    src.connect(bp);
    bp.connect(gain);
    gain.connect(input);
    src.start(now);
  }

  /**
   * Organic, raspy throat breathing scaled by proximity (replaces flat noise/oscillators).
   */
  playProximityBreath(worldPos, playerPos, intensity = 0.5) {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    if (!ctx || ctx.state !== 'running') return;

    const { input, dist } = this._createSpatialOut(ctx, { x: worldPos.x, y: 2.1, z: worldPos.z }, playerPos);
    if (dist > 22) return;

    const now = ctx.currentTime;
    const dur = 1.05 - intensity * 0.25;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.pow(Math.sin(u * Math.PI), 1.35);
      // Organic raspy pharyngeal flutter (~28 Hz)
      const rasp = 0.58 + 0.42 * Math.sin(u * Math.PI * 30);
      data[i] = (Math.random() * 2 - 1) * env * rasp;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(340 + intensity * 120, now);
    f1.frequency.linearRampToValueAtTime(220, now + dur);
    f1.Q.value = 3.8;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(920 + intensity * 240, now);
    f2.frequency.linearRampToValueAtTime(640, now + dur);
    f2.Q.value = 3.0;

    const gain = ctx.createGain();
    gain.gain.value = 0.28 + intensity * 0.36;

    src.connect(f1);
    src.connect(f2);
    f1.connect(gain);
    f2.connect(gain);
    gain.connect(input);
    src.start(now);
  }

  /**
   * First-sighting dread cue: brief eerie tension riser followed by a deep
   * chest-rattling sub-bass drop when the player's light catches the Stalker.
   */
  playSightingSubDrop() {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // 1. Brief eerie tension riser swell (0.00..0.38s)
    const riserDur = 0.42;
    const riserLen = Math.floor(ctx.sampleRate * riserDur);
    const riserBuf = ctx.createBuffer(1, riserLen, ctx.sampleRate);
    const rData = riserBuf.getChannelData(0);
    for (let i = 0; i < riserLen; i++) {
      const u = i / riserLen;
      const env = Math.pow(u, 1.8) * (1 - Math.max(0, (u - 0.82) / 0.18));
      rData[i] = (Math.random() * 2 - 1) * env;
    }
    const riserSrc = ctx.createBufferSource();
    riserSrc.buffer = riserBuf;

    const riserBp = ctx.createBiquadFilter();
    riserBp.type = 'bandpass';
    riserBp.frequency.setValueAtTime(220, now);
    riserBp.frequency.exponentialRampToValueAtTime(1150, now + riserDur);
    riserBp.Q.value = 5.5;

    const riserGain = ctx.createGain();
    riserGain.gain.value = 0.34;

    riserSrc.connect(riserBp);
    riserBp.connect(riserGain);
    riserGain.connect(monBus);
    riserSrc.start(now);

    // 2. Deep chest-rattling sub-drop (0.14..2.05s)
    const tDrop = now + 0.14;
    const subOsc = ctx.createOscillator();
    const subHarm = ctx.createOscillator();
    const subLp = ctx.createBiquadFilter();
    const subGain = ctx.createGain();

    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, tDrop);
    subOsc.frequency.exponentialRampToValueAtTime(31, tDrop + 1.85);

    subHarm.type = 'triangle';
    subHarm.frequency.setValueAtTime(138, tDrop);
    subHarm.frequency.exponentialRampToValueAtTime(46.5, tDrop + 1.65);

    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(180, tDrop);
    subLp.frequency.exponentialRampToValueAtTime(68, tDrop + 1.85);

    subGain.gain.setValueAtTime(0.001, tDrop);
    subGain.gain.linearRampToValueAtTime(0.82, tDrop + 0.055);
    subGain.gain.exponentialRampToValueAtTime(0.001, tDrop + 1.92);

    subOsc.connect(subLp);
    subHarm.connect(subLp);
    subLp.connect(subGain);
    subGain.connect(monBus);

    subOsc.start(tDrop);
    subHarm.start(tDrop);
    subOsc.stop(tDrop + 1.98);
    subHarm.stop(tDrop + 1.98);
  }

  /**
   * Organic close-proximity heartbeat (warm muffled lub-dub inside the chest).
   * @param {number} intensity01 - 0 (distant/subtle) to 1 (frantic/very close)
   */
  playHeartbeat(intensity01 = 0.5) {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;

    const clamped = Math.max(0.05, Math.min(1.0, intensity01));
    const now = ctx.currentTime;
    const secondDelay = 0.20 - clamped * 0.05; // Tighter lub-dub gap when heart races

    // Two-beat lub-dub: S1 (deeper) + S2 (slightly tighter)
    [
      { offset: 0.0, fStart: 60, fEnd: 33, vol: 0.62 },
      { offset: secondDelay, fStart: 70, fEnd: 40, vol: 0.44 },
    ].forEach(({ offset, fStart, fEnd, vol }) => {
      const t0 = now + offset;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + 0.13);

      lp.type = 'lowpass';
      lp.frequency.value = 115 + clamped * 45;

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(vol * (0.25 + clamped * 0.75), t0 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.17);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(monBus);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    });
  }

  // =========================================================================
  // PHASE 6 — 5-BEAT PHYSICAL GRAB & JUMPSCARE AUDIO
  // Synchronized directly with JumpscareSequence.js (NO generic synth screech!)
  // =========================================================================

  /** Beat 1 (0.00s): Lunge — sudden rushing air + heavy snow burst impact */
  playJumpscareLunge() {
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;

    // Duck forest ambience immediately so the physical attack dominates the mix
    audioManager.setAmbientMix(0.18, 0.08);
    const now = ctx.currentTime;

    // Rushing whoosh + snow-kick burst
    const dur = 0.34;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(u * Math.PI), 0.9);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.22);
    bp.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.65, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(monBus);
    src.start(now);
  }

  /** Beat 2 & 3 (0.28s–0.65s): Physical Grab & Restraint — body thud + coat fabric clutch + close breathing */
  playJumpscareGrab() {
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Heavy physical body/shoulder impact thud (42–95 Hz)
    const impactOsc = ctx.createOscillator();
    const impactGain = ctx.createGain();
    impactOsc.type = 'sine';
    impactOsc.frequency.setValueAtTime(98, now);
    impactOsc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    impactGain.gain.setValueAtTime(0.85, now);
    impactGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    impactOsc.connect(impactGain);
    impactGain.connect(monBus);
    impactOsc.start(now);
    impactOsc.stop(now + 0.28);

    // 2. Rough fabric/coat grab + strained clothing rustle (0.02..0.48s)
    const dur = 0.46;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI) * (0.7 + 0.3 * Math.sin(u * 28));
      const r = Math.random() * 2 - 1;
      lp += 0.20 * (r - lp);
      data[i] = Math.tanh((lp * 1.7 + r * 0.45) * env);
    }
    const clothSrc = ctx.createBufferSource();
    clothSrc.buffer = buf;

    const clothBp = ctx.createBiquadFilter();
    clothBp.type = 'bandpass';
    clothBp.frequency.setValueAtTime(680, now);
    clothBp.frequency.linearRampToValueAtTime(420, now + dur);
    clothBp.Q.value = 1.1;

    const clothGain = ctx.createGain();
    clothGain.gain.value = 0.62;

    clothSrc.connect(clothBp);
    clothBp.connect(clothGain);
    clothGain.connect(monBus);
    clothSrc.start(now + 0.02);
  }

  /** Beat 4 (0.94s): Close-Up — wet jaw-hinge creak + disturbing guttural breathy rasp */
  playJumpscareCloseup() {
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Subtle wet jaw-bone creak as the mouth hinges open
    const creakOsc = ctx.createOscillator();
    const creakFilter = ctx.createBiquadFilter();
    const creakGain = ctx.createGain();
    creakOsc.type = 'sawtooth';
    creakOsc.frequency.setValueAtTime(64, now);
    creakOsc.frequency.linearRampToValueAtTime(92, now + 0.24);
    creakFilter.type = 'bandpass';
    creakFilter.frequency.value = 420;
    creakFilter.Q.value = 6.0;
    creakGain.gain.setValueAtTime(0.001, now);
    creakGain.gain.linearRampToValueAtTime(0.28, now + 0.06);
    creakGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    creakOsc.connect(creakFilter);
    creakFilter.connect(creakGain);
    creakGain.connect(monBus);
    creakOsc.start(now);
    creakOsc.stop(now + 0.30);

    // 2. Organic guttural breathy vocal rasp (dual-formant modulated throat air + sub-growl)
    const dur = 0.64;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const u = i / len;
      const env = Math.min(1, u * 7.5) * Math.exp(-u * 1.45);
      // Irregular vocal cord glottal pulse + harsh exhalation
      const glottal = Math.sin(2 * Math.PI * (78 - u * 22) * t) * 0.45 +
                      Math.sin(2 * Math.PI * (148 - u * 35) * t) * 0.25;
      const breath = (Math.random() * 2 - 1) * (0.65 + 0.35 * Math.sin(t * 95));
      data[i] = Math.tanh((glottal * 0.7 + breath * 0.95) * env * 1.35);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(520, now);
    f1.frequency.exponentialRampToValueAtTime(260, now + dur);
    f1.Q.value = 2.4;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1480, now);
    f2.frequency.exponentialRampToValueAtTime(860, now + dur);
    f2.Q.value = 2.8;

    const g1 = ctx.createGain();
    g1.gain.value = 0.68;
    const g2 = ctx.createGain();
    g2.gain.value = 0.42;

    src.connect(f1);
    src.connect(f2);
    f1.connect(g1);
    f2.connect(g2);
    g1.connect(monBus);
    g2.connect(monBus);
    src.start(now + 0.04);
  }

  /** Beat 5 (1.44s): Final Impact — heavy blunt snap cutting cleanly to silence */
  playJumpscareFinalImpact() {
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.20);
    subGain.gain.setValueAtTime(0.92, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    sub.connect(subGain);
    subGain.connect(monBus);
    sub.start(now);
    sub.stop(now + 0.24);
  }

  /**
   * Realistic hollow wooden door knocks in the dark (Bad Ending blackout):
   * Layered knuckle transient + resonant pine door-panel body thud.
   * Slow, deliberate 0.78s spacing matching the blackout text cadence.
   */
  playUnansweredDoorKnocks() {
    const ctx = audioManager.getContext();
    const monBus = audioManager.getBus('monster');
    if (!ctx || !monBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    [0.0, 0.78, 1.56].forEach((offset, idx) => {
      const t0 = now + offset;
      const strength = 1.0 - idx * 0.08;

      // 1. Hollow wooden panel resonance (two modes: 132 Hz + 285 Hz)
      [132, 285].forEach((freq, m) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * (0.98 + Math.random() * 0.04), t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.62, t0 + 0.10);
        g.gain.setValueAtTime((m === 0 ? 0.56 : 0.24) * strength, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
        osc.connect(g);
        g.connect(monBus);
        osc.start(t0);
        osc.stop(t0 + 0.15);
      });

      // 2. Dry knuckle-on-wood transient slap
      const len = Math.floor(ctx.sampleRate * 0.025);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-(i / ctx.sampleRate) * 210);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 920;
      bp.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.value = 0.45 * strength;
      src.connect(bp);
      bp.connect(g);
      g.connect(monBus);
      src.start(t0);
    });
  }
}
