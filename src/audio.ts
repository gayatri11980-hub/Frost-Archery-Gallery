import { Howl, Howler } from 'howler';
import { BowCarvingId } from './types';

type SfxKey =
  | 'draw'
  | 'release'
  | 'hitWood'
  | 'hitBullseye'
  | 'hitCrystal'
  | 'hitGolden'
  | 'miss'
  | 'combo'
  | 'roundStart'
  | 'roundEnd'
  | 'uiClick';

const SFX_PATHS: Record<SfxKey, string> = {
  draw: 'assets/audio/sfx_draw.wav',
  release: 'assets/audio/sfx_release.wav',
  hitWood: 'assets/audio/sfx_hit_wood.wav',
  hitBullseye: 'assets/audio/sfx_hit_bullseye.wav',
  hitCrystal: 'assets/audio/sfx_hit_crystal.wav',
  hitGolden: 'assets/audio/sfx_hit_golden.wav',
  miss: 'assets/audio/sfx_miss.wav',
  combo: 'assets/audio/sfx_combo.wav',
  roundStart: 'assets/audio/sfx_round_start.wav',
  roundEnd: 'assets/audio/sfx_round_end.wav',
  uiClick: 'assets/audio/sfx_ui_click.wav',
};

export class WinterAudio {
  private bgm: Howl | null = null;
  private sfx: Partial<Record<SfxKey, Howl>> = {};
  private initialized = false;
  private unlocked = false;
  private userMuted = false;
  private systemAudioEnabled = true;
  private systemPaused = false;
  private adPlaying = false;
  private bgmPausedByGate = false;
  private lastDrawAt = 0;
  private lastCheerAt = 0;

  private get muted(): boolean {
    return this.isEffectivelyMuted();
  }

  // Shared Web Audio bus for procedural holiday sleigh bells, bow creak/twang, icy chimes & cheering
  private synthBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Crisp 3D open snowy mountain valley acoustic reverb (ConvolverNode + stereo multi-tap valley echo)
  private reverbInput: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private echoDelayL: DelayNode | null = null;
  private echoDelayR: DelayNode | null = null;
  private echoFeedbackL: GainNode | null = null;
  private echoFeedbackR: GainNode | null = null;
  private decodedSfxBuffers: Partial<Record<SfxKey, AudioBuffer>> = {};
  private decodingStarted = false;

  // Procedural dynamic 3D positional howling wind loop (runs continuously during active gameplay)
  private windNode: AudioBufferSourceNode | null = null;
  private windLowFilter: BiquadFilterNode | null = null;
  private windBodyFilter: BiquadFilterNode | null = null;
  private windHowlFilter: BiquadFilterNode | null = null;
  private windOverHowlFilter: BiquadFilterNode | null = null;
  private windLowGain: GainNode | null = null;
  private windBodyGain: GainNode | null = null;
  private windHowlGain: GainNode | null = null;
  private windOverHowlGain: GainNode | null = null;
  private windMasterGain: GainNode | null = null;
  private windBasePanner: PannerNode | null = null;
  private windHowlPanner: PannerNode | null = null;
  private windClock = 0;
  private windAudioLevel = 0;
  private windPanX = 0;

  // Ambient 3D positional cracking & creaking ice sheet scheduler
  private iceCrackTimer = 4.5;
  private iceCrackCount = 0;

  // Dynamic aerodynamic arrow crosswind whistling loop (active while fast arrows cut through crosswinds)
  private whistleNoiseNode: AudioBufferSourceNode | null = null;
  private whistleNoiseFilter: BiquadFilterNode | null = null;
  private whistleNoiseGain: GainNode | null = null;
  private whistleOscA: OscillatorNode | null = null;
  private whistleOscB: OscillatorNode | null = null;
  private whistleLfo: OscillatorNode | null = null;
  private whistleLfoGain: GainNode | null = null;
  private whistleToneFilter: BiquadFilterNode | null = null;
  private whistleToneGain: GainNode | null = null;
  private whistlePanner: PannerNode | null = null;
  private whistleMasterGain: GainNode | null = null;
  private arrowWhistleLevel = 0;

  private ensureInit(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.bgm = new Howl({
      src: ['assets/audio/winter_bgm.mp3'],
      loop: true,
      volume: 0.30,
      preload: true,
    });

    for (const [key, src] of Object.entries(SFX_PATHS) as [SfxKey, string][]) {
      this.sfx[key] = new Howl({
        src: [src],
        preload: true,
        volume: 0.65,
      });
    }
  }

  private create3DPanner(ctx: AudioContext, x: number, y: number, z: number, refDist = 6, maxDist = 75): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDist;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = 1.05;
    this.setPannerPosition(panner, x, y, z, ctx.currentTime);
    return panner;
  }

  private setPannerPosition(panner: PannerNode, x: number, y: number, z: number, time: number): void {
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(x, time, 0.12);
      panner.positionY.setTargetAtTime(y, time, 0.12);
      panner.positionZ.setTargetAtTime(z, time, 0.12);
    } else {
      panner.setPosition(x, y, z);
    }
  }

  public updateListener(
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number
  ): void {
    const ctx = Howler.ctx;
    if (!ctx || !this.unlocked) return;
    const listener = ctx.listener;
    const t = ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(posX, t, 0.05);
      listener.positionY.setTargetAtTime(posY, t, 0.05);
      listener.positionZ.setTargetAtTime(posZ, t, 0.05);
      listener.forwardX.setTargetAtTime(fwdX, t, 0.05);
      listener.forwardY.setTargetAtTime(fwdY, t, 0.05);
      listener.forwardZ.setTargetAtTime(fwdZ, t, 0.05);
      listener.upX.setTargetAtTime(0, t, 0.05);
      listener.upY.setTargetAtTime(1, t, 0.05);
      listener.upZ.setTargetAtTime(0, t, 0.05);
    } else if (listener.setPosition && listener.setOrientation) {
      listener.setPosition(posX, posY, posZ);
      listener.setOrientation(fwdX, fwdY, fwdZ, 0, 1, 0);
    }
  }

  public isReverbActive(): boolean {
    return this.reverbConvolver !== null && this.reverbInput !== null;
  }

  private buildMountainValleyIR(ctx: AudioContext): AudioBuffer {
    // 2.05s stereo procedural impulse response sculpted for a crisp open snowy alpine valley:
    // - 20ms pre-delay preserves dry transient punch on bow release and arrow impacts
    // - Distinct stereo early reflections from flanking pine ridges & cliff walls
    // - Bright, airy exponential valley tail with subtle distant ridge slapback
    const duration = 2.05;
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * duration);
    const ir = ctx.createBuffer(2, length, sr);
    const left = ir.getChannelData(0);
    const right = ir.getChannelData(1);

    const preDelay = Math.floor(sr * 0.020);
    // Stereo early reflections (time in sec, L amp, R amp)
    const earlyTaps: [number, number, number][] = [
      [0.036, 0.44, 0.24],
      [0.058, 0.22, 0.42],
      [0.094, 0.36, 0.18],
      [0.132, 0.16, 0.34],
      [0.188, 0.28, 0.22],
      [0.255, 0.18, 0.26],
      [0.345, 0.21, 0.15], // Distant alpine ridge bounce
      [0.430, 0.12, 0.18],
    ];

    for (const [sec, ampL, ampR] of earlyTaps) {
      const centerIdx = Math.floor(sec * sr);
      // Slight 6ms diffused snow/pine reflection cluster around each tap
      const spread = Math.floor(sr * 0.006);
      for (let k = -spread; k <= spread; k++) {
        const idx = centerIdx + k;
        if (idx >= preDelay && idx < length) {
          const env = Math.exp(-Math.abs(k) / (spread * 0.42));
          left[idx] += (Math.random() * 2 - 1) * ampL * env * 0.48;
          right[idx] += (Math.random() * 2 - 1) * ampR * env * 0.48;
        }
      }
    }

    // Smooth airy late-valley tail with progressive cold-air damping
    let lpL = 0;
    let lpR = 0;
    for (let i = preDelay; i < length; i++) {
      const t = (i - preDelay) / (length - preDelay);
      const decay = Math.pow(1 - t, 2.35) * Math.exp(-t * 2.4);
      const attack = Math.min(1, (i - preDelay) / (sr * 0.045));
      // Progressive gentle high-frequency air absorption as sound travels across the valley
      const smooth = 0.24 + t * 0.56;
      const nL = Math.random() * 2 - 1;
      const nR = Math.random() * 2 - 1;
      lpL = lpL * smooth + nL * (1 - smooth);
      lpR = lpR * smooth + nR * (1 - smooth);
      left[i] += lpL * decay * attack * 0.34;
      right[i] += lpR * decay * attack * 0.34;
    }

    return ir;
  }

  private ensureValleyReverb(ctx: AudioContext, bus: GainNode): void {
    if (this.reverbInput && this.reverbConvolver && this.reverbInput.context === ctx) return;

    const input = ctx.createGain();
    input.gain.value = 1.0;

    // Keep low-end rumble out of the valley tail so impacts stay ultra-crisp
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 210;

    const convolver = ctx.createConvolver();
    convolver.normalize = true;
    convolver.buffer = this.buildMountainValleyIR(ctx);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6400;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.52;

    input.connect(hp);
    hp.connect(convolver);
    convolver.connect(lp);
    lp.connect(wetGain);
    wetGain.connect(bus);

    // Subtle stereo multi-tap mountain ridge slapback echo (L: 195ms, R: 275ms)
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'bandpass';
    echoFilter.frequency.value = 1350;
    echoFilter.Q.value = 0.75;

    const delayL = ctx.createDelay(0.6);
    delayL.delayTime.value = 0.195;
    const delayR = ctx.createDelay(0.6);
    delayR.delayTime.value = 0.275;

    const fbL = ctx.createGain();
    fbL.gain.value = 0.18;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.16;

    const panL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const panR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panL) panL.pan.value = -0.58;
    if (panR) panR.pan.value = 0.58;

    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.22;

    hp.connect(echoFilter);
    echoFilter.connect(delayL);
    echoFilter.connect(delayR);
    delayL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);

    if (panL && panR) {
      delayL.connect(panL);
      panL.connect(echoOut);
      delayR.connect(panR);
      panR.connect(echoOut);
    } else {
      delayL.connect(echoOut);
      delayR.connect(echoOut);
    }
    echoOut.connect(bus);

    this.reverbInput = input;
    this.reverbConvolver = convolver;
    this.reverbWetGain = wetGain;
    this.echoDelayL = delayL;
    this.echoDelayR = delayR;
    this.echoFeedbackL = fbL;
    this.echoFeedbackR = fbR;
  }

  private preloadSpatialSfxBuffers(ctx: AudioContext): void {
    if (this.decodingStarted) return;
    this.decodingStarted = true;
    const keys: SfxKey[] = ['release', 'hitWood', 'hitBullseye', 'hitCrystal', 'hitGolden'];
    for (const key of keys) {
      const path = SFX_PATHS[key];
      fetch(path)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
        .then((buf) => {
          if (buf) {
            this.decodedSfxBuffers[key] = buf;
          }
        })
        .catch(() => {
          // Graceful fallback to Howler playback if decode fails
        });
    }
  }

  /**
   * Plays a pre-recorded WAV SFX through a 3D spatial PannerNode with crisp dry signal
   * plus a calibrated wet send into the alpine valley ConvolverNode reverb.
   * Falls back seamlessly to Howler if the Web Audio buffer is still decoding.
   */
  private playSpatialReverbSfx(
    key: SfxKey,
    volume: number,
    rate: number,
    worldPos?: { x: number; y: number; z: number },
    reverbSend = 0.42
  ): void {
    if (this.muted || !this.unlocked) return;
    const synth = this.getSynthContext();
    const buf = this.decodedSfxBuffers[key];
    if (!synth || !buf || !this.reverbInput) {
      this.playSfx(key, volume, rate);
      return;
    }

    const { ctx, bus } = synth;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, rate));

    const dryGain = ctx.createGain();
    dryGain.gain.value = volume * 0.92;

    const wetSend = ctx.createGain();
    // Farther targets in the snowy valley naturally carry slightly more acoustic tail
    const dist = worldPos ? Math.hypot(worldPos.x, worldPos.y - 1.7, worldPos.z) : 4;
    const distWetBoost = Math.min(1.55, 0.85 + dist / 36);
    wetSend.gain.value = volume * reverbSend * distWetBoost;

    if (worldPos) {
      const panner = this.create3DPanner(ctx, worldPos.x, worldPos.y, worldPos.z, 9, 95);
      src.connect(panner);
      panner.connect(dryGain);
      panner.connect(wetSend);
    } else {
      src.connect(dryGain);
      src.connect(wetSend);
    }

    dryGain.connect(bus);
    wetSend.connect(this.reverbInput);
    src.start(ctx.currentTime);
  }

  private sendNodeToValleyReverb(ctx: AudioContext, node: AudioNode, sendAmount: number): void {
    if (!this.reverbInput || sendAmount <= 0.001) return;
    const send = ctx.createGain();
    send.gain.value = sendAmount;
    node.connect(send);
    send.connect(this.reverbInput);
  }

  private getSynthContext(): { ctx: AudioContext; bus: GainNode } | null {
    if (this.muted || !this.unlocked) return null;
    this.ensureInit();
    const ctx = Howler.ctx;
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!this.synthBus || this.synthBus.context !== ctx) {
      this.synthBus = ctx.createGain();
      this.synthBus.gain.value = this.muted ? 0 : 0.85;
      this.synthBus.connect(ctx.destination);
    }
    this.ensureValleyReverb(ctx, this.synthBus);
    this.preloadSpatialSfxBuffers(ctx);
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      // Seamless 3.2s pink-tinted noise buffer for smooth, natural howling wind & winter bursts
      const length = Math.floor(ctx.sampleRate * 3.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.42) * 0.82));
      }
      // Crossfade loop boundary to avoid any click
      const fadeSamples = Math.min(1024, Math.floor(length * 0.05));
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        data[length - fadeSamples + i] = data[length - fadeSamples + i] * (1 - t) + data[i] * t;
      }
      this.noiseBuffer = buffer;
    }
    return { ctx, bus: this.synthBus };
  }

  private ensureWindLoop(ctx: AudioContext, bus: GainNode): void {
    if (this.windNode && this.windMasterGain && this.windMasterGain.context === ctx) return;
    if (!this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    // 1. Deep rushing alpine air body (lowpass)
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 210;
    lowFilter.Q.value = 1.4;

    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.52;

    // 2. Sweeping mid-band wind rush (bandpass)
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.value = 340;
    bodyFilter.Q.value = 3.0;

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.65;

    // 3. Primary resonant pitch-sweeping wind howl (high-Q bandpass)
    const howlFilter = ctx.createBiquadFilter();
    howlFilter.type = 'bandpass';
    howlFilter.frequency.value = 780;
    howlFilter.Q.value = 9.5;

    const howlGain = ctx.createGain();
    howlGain.gain.value = 0.22;

    // 4. High eerie blizzard whistle overtone (intensifies in high wind & Night Blizzard)
    const overHowlFilter = ctx.createBiquadFilter();
    overHowlFilter.type = 'bandpass';
    overHowlFilter.frequency.value = 1280;
    overHowlFilter.Q.value = 12.0;

    const overHowlGain = ctx.createGain();
    overHowlGain.gain.value = 0.01;

    // 3D Spatial PannerNodes: low/body rushing wind + orbiting eerie howl
    const basePanner = this.create3DPanner(ctx, 0, 2.2, -5.0, 5, 45);
    const howlPanner = this.create3DPanner(ctx, 4.0, 3.0, -4.0, 4.5, 45);

    const master = ctx.createGain();
    master.gain.value = 0.0001;

    src.connect(lowFilter);
    lowFilter.connect(lowGain);
    lowGain.connect(basePanner);

    src.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(basePanner);

    src.connect(howlFilter);
    howlFilter.connect(howlGain);
    howlGain.connect(howlPanner);

    src.connect(overHowlFilter);
    overHowlFilter.connect(overHowlGain);
    overHowlGain.connect(howlPanner);

    basePanner.connect(master);
    howlPanner.connect(master);
    master.connect(bus);
    src.start();

    this.windNode = src;
    this.windLowFilter = lowFilter;
    this.windBodyFilter = bodyFilter;
    this.windHowlFilter = howlFilter;
    this.windOverHowlFilter = overHowlFilter;
    this.windLowGain = lowGain;
    this.windBodyGain = bodyGain;
    this.windHowlGain = howlGain;
    this.windOverHowlGain = overHowlGain;
    this.windBasePanner = basePanner;
    this.windHowlPanner = howlPanner;
    this.windMasterGain = master;
  }

  private ensureArrowWhistleLoop(ctx: AudioContext, bus: GainNode): void {
    if (this.whistleNoiseNode && this.whistleMasterGain && this.whistleMasterGain.context === ctx) return;
    if (!this.noiseBuffer) return;

    // Layer 1: High-Q aerodynamic air-shear whoosh from pink noise
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1450;
    noiseFilter.Q.value = 5.5;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.55;

    // Layer 2: Crisp fletching whistle harmonics with subtle spin flutter LFO
    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 1420;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 2130;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 18;

    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 32;
    lfo.connect(lfoGain);
    lfoGain.connect(oscA.frequency);
    lfoGain.connect(oscB.frequency);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'bandpass';
    toneFilter.frequency.value = 1600;
    toneFilter.Q.value = 4.2;

    const toneGain = ctx.createGain();
    toneGain.gain.value = 0.14;

    const panner = this.create3DPanner(ctx, 0, 1.7, -8, 6, 70);
    const master = ctx.createGain();
    master.gain.value = 0.0001;

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(panner);

    oscA.connect(toneFilter);
    oscB.connect(toneFilter);
    toneFilter.connect(toneGain);
    toneGain.connect(panner);

    panner.connect(master);
    master.connect(bus);

    noiseSrc.start();
    oscA.start();
    oscB.start();
    lfo.start();

    this.whistleNoiseNode = noiseSrc;
    this.whistleNoiseFilter = noiseFilter;
    this.whistleNoiseGain = noiseGain;
    this.whistleOscA = oscA;
    this.whistleOscB = oscB;
    this.whistleLfo = lfo;
    this.whistleLfoGain = lfoGain;
    this.whistleToneFilter = toneFilter;
    this.whistleToneGain = toneGain;
    this.whistlePanner = panner;
    this.whistleMasterGain = master;
  }

  public getArrowWhistleLevel(): number {
    return Math.round(this.arrowWhistleLevel * 1000) / 1000;
  }

  public stopArrowWhistle(): void {
    this.arrowWhistleLevel = 0;
    if (this.whistleMasterGain && Howler.ctx) {
      this.whistleMasterGain.gain.setTargetAtTime(0.0001, Howler.ctx.currentTime, 0.05);
    }
  }

  public updateArrowWhistle(
    active: boolean,
    arrowSpeed: number,
    crosswindX: number,
    pos: { x: number; y: number; z: number } | null,
    isPiercing = false,
    timeFrozen = false
  ): void {
    if (!active || !pos || this.muted) {
      this.stopArrowWhistle();
      return;
    }

    // Fast-moving arrow cutting through crosswind: quiet/silent in calm air, crisp in strong gales/blizzards
    const speedNorm = Math.max(0, Math.min(1, (arrowSpeed - 24) / 76));
    const windAbs = Math.abs(crosswindX);
    const crosswindNorm = Math.max(0, Math.min(1, (windAbs - 0.9) / 5.2));
    const pierceBoost = isPiercing ? 1.24 : 1.0;

    // Gentle distance falloff so the whistle sweeps away naturally
    const dist = Math.hypot(pos.x, pos.y - 1.7, pos.z);
    const distAtten = Math.max(0.22, 1.0 - dist / 62);

    const rawLevel = speedNorm * Math.pow(crosswindNorm, 0.85) * pierceBoost * distAtten;
    const freezeDamp = timeFrozen ? 0.55 : 1.0;
    const level = Math.max(0, Math.min(1, rawLevel * freezeDamp));
    this.arrowWhistleLevel = level;

    if (!this.unlocked) return;
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    this.ensureArrowWhistleLoop(ctx, bus);
    if (
      !this.whistleMasterGain ||
      !this.whistleNoiseFilter ||
      !this.whistleNoiseGain ||
      !this.whistleOscA ||
      !this.whistleOscB ||
      !this.whistleLfo ||
      !this.whistleLfoGain ||
      !this.whistleToneFilter ||
      !this.whistleToneGain ||
      !this.whistlePanner
    ) {
      return;
    }

    const t = ctx.currentTime;
    const pitchScale = timeFrozen ? 0.72 : 1.0;
    const doppler = Math.max(0.76, 1.0 - dist * 0.0042);

    // Update 3D spatial position to track the flying arrow
    this.setPannerPosition(this.whistlePanner, pos.x, pos.y, pos.z, t);

    // Modulate whistle cutoff, Q, and harmonic pitch by arrow speed & crosswind intensity
    const baseFreq = (1080 + speedNorm * 780 + crosswindNorm * 620 + (isPiercing ? 320 : 0)) * doppler * pitchScale;
    const noiseCutoff = (920 + speedNorm * 1150 + crosswindNorm * 950) * doppler * pitchScale;
    const noiseQ = 3.8 + crosswindNorm * 6.8 + speedNorm * 1.8;

    this.whistleNoiseFilter.frequency.setTargetAtTime(noiseCutoff, t, 0.035);
    this.whistleNoiseFilter.Q.setTargetAtTime(noiseQ, t, 0.05);
    this.whistleNoiseGain.gain.setTargetAtTime(0.45 + crosswindNorm * 0.45, t, 0.04);

    this.whistleOscA.frequency.setTargetAtTime(baseFreq, t, 0.035);
    this.whistleOscB.frequency.setTargetAtTime(baseFreq * 1.498, t, 0.035);
    this.whistleLfo.frequency.setTargetAtTime((14 + speedNorm * 16 + crosswindNorm * 10) * pitchScale, t, 0.05);
    this.whistleLfoGain.gain.setTargetAtTime(16 + crosswindNorm * 42, t, 0.05);

    this.whistleToneFilter.frequency.setTargetAtTime(baseFreq * 1.15, t, 0.04);
    this.whistleToneGain.gain.setTargetAtTime(0.06 + crosswindNorm * 0.14, t, 0.04);

    const targetGain = level > 0.015 ? Math.min(0.28, level * 0.26) : 0.0001;
    this.whistleMasterGain.gain.setTargetAtTime(targetGain, t, targetGain > 0.001 ? 0.028 : 0.065);
  }

  public getWindAudioLevel(): number {
    return Math.round(this.windAudioLevel * 1000) / 1000;
  }

  public getWindPanX(): number {
    return Math.round(this.windPanX * 100) / 100;
  }

  public getIceCrackCount(): number {
    return this.iceCrackCount;
  }

  public stopWind(): void {
    this.windAudioLevel = 0;
    if (this.windMasterGain && Howler.ctx) {
      this.windMasterGain.gain.setTargetAtTime(0.0001, Howler.ctx.currentTime, 0.14);
    }
    this.stopArrowWhistle();
  }

  public updateDynamicWind(
    dt: number,
    active: boolean,
    windStrength: number,
    gustDelta = 0,
    blizzardIntensity: number | boolean = 0,
    timeFrozen = false,
    nightBlizzard = false
  ): void {
    this.windClock += dt;
    if (!active || this.muted) {
      this.stopWind();
      return;
    }

    const windAbs = Math.abs(windStrength);
    const normWind = Math.min(1, windAbs / 6.5);
    const gustSurge = Math.min(1, Math.abs(gustDelta) / 2.2);
    const blizzardBoost =
      typeof blizzardIntensity === 'boolean'
        ? blizzardIntensity
          ? 1.0
          : 0.0
        : Math.max(0, Math.min(1, blizzardIntensity));

    // Layered organic gust envelopes with subtle pitch-sweeping swells
    const swellA = Math.sin(this.windClock * (0.48 + normWind * 0.25 + blizzardBoost * 0.22)) * 0.5 + 0.5;
    const swellB = Math.sin(this.windClock * (1.13 + normWind * 0.45 + blizzardBoost * 0.35) + 1.3) * 0.5 + 0.5;
    const swellC = Math.sin(this.windClock * 0.29 + 2.6) * 0.5 + 0.5;
    const gustEnv = 0.36 + 0.46 * (swellA * 0.6 + swellB * 0.4) + gustSurge * 0.32;

    const freezeDamp = timeFrozen ? 0.44 : 1.0;
    const baseLevel = 0.026 + normWind * 0.115 + blizzardBoost * 0.075 + gustSurge * 0.036;
    const targetGain = Math.min(0.32, baseLevel * gustEnv * freezeDamp);
    this.windAudioLevel = Math.min(1, targetGain / 0.26);

    // 3D positional wind coordinates: shifts upwind/downwind & orbits around the archer during blizzards
    const windSign = windStrength >= 0 ? 1 : -1;
    const orbitSpeed = 0.38 + normWind * 0.45 + blizzardBoost * 0.55;
    const baseX = -windSign * (2.6 + normWind * 4.2) + Math.sin(this.windClock * 0.62) * (1.8 + blizzardBoost * 2.5);
    const baseZ = -4.8 + Math.cos(this.windClock * 0.41) * (2.2 + blizzardBoost * 2.4);
    const howlAngle = this.windClock * orbitSpeed * windSign;
    const howlRadius = 4.2 + blizzardBoost * 3.8;
    const howlX = Math.cos(howlAngle) * howlRadius;
    const howlZ = -2.2 + Math.sin(howlAngle) * howlRadius;
    const howlY = 2.4 + Math.sin(this.windClock * 0.9) * 1.4;
    this.windPanX = Math.max(-1, Math.min(1, (baseX * 0.6 + howlX * 0.4) / 7.5));

    // Ambient 3D positional cracking & creaking ice sheets across the snowy valley
    this.iceCrackTimer -= dt * (timeFrozen ? 0.4 : 1.0);
    if (this.iceCrackTimer <= 0) {
      const intensity = Math.min(1, 0.28 + blizzardBoost * 0.52 + (nightBlizzard ? 0.28 : 0) + normWind * 0.22);
      this.playPositionalIceCrack(intensity, nightBlizzard);
      const minInterval = nightBlizzard ? 2.0 : blizzardBoost > 0.5 ? 3.0 : 6.2;
      const maxInterval = nightBlizzard ? 4.2 : blizzardBoost > 0.5 ? 5.8 : 11.5;
      this.iceCrackTimer = minInterval + Math.random() * (maxInterval - minInterval);
    }

    if (!this.unlocked) return;
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    this.ensureWindLoop(ctx, bus);
    if (
      !this.windMasterGain ||
      !this.windLowFilter ||
      !this.windBodyFilter ||
      !this.windHowlFilter ||
      !this.windOverHowlFilter ||
      !this.windLowGain ||
      !this.windBodyGain ||
      !this.windHowlGain ||
      !this.windOverHowlGain ||
      !this.windBasePanner ||
      !this.windHowlPanner
    ) {
      return;
    }

    const t = ctx.currentTime;
    const pitchDamp = timeFrozen ? 0.74 : 1.0;

    // Update 3D spatial panner positions around the archer
    this.setPannerPosition(this.windBasePanner, baseX, 1.9, baseZ, t);
    this.setPannerPosition(this.windHowlPanner, howlX, howlY, howlZ, t);

    const lowFreq = (155 + normWind * 195 + blizzardBoost * 75 + swellA * 90 + gustSurge * 65) * pitchDamp;
    const bodyFreq = (220 + normWind * 290 + blizzardBoost * 110 + swellA * 145 + gustSurge * 110) * pitchDamp;
    const howlFreq = (540 + normWind * 520 + blizzardBoost * 240 + swellB * 340 + gustSurge * 180) * pitchDamp;
    const overHowlFreq = (960 + normWind * 560 + blizzardBoost * 260 + swellC * 320) * pitchDamp;

    // Resonance sharpens during high winds & blizzard gusts for unmistakable eerie howling
    const howlQ = 7.2 + normWind * 4.2 + blizzardBoost * 2.8 + gustSurge * 1.8;
    const howlLevel =
      (0.10 + normWind * 0.28 + blizzardBoost * 0.18 + gustSurge * 0.14) * Math.pow(swellB, 1.25);
    const overHowlLevel =
      Math.max(0, normWind + blizzardBoost * 0.55 - 0.30) * 0.22 * Math.pow(swellC, 1.6);

    this.windMasterGain.gain.setTargetAtTime(targetGain, t, 0.14);
    this.windLowFilter.frequency.setTargetAtTime(lowFreq, t, 0.16);
    this.windBodyFilter.frequency.setTargetAtTime(bodyFreq, t, 0.15);
    this.windHowlFilter.frequency.setTargetAtTime(howlFreq, t, 0.13);
    this.windHowlFilter.Q.setTargetAtTime(howlQ, t, 0.20);
    this.windHowlGain.gain.setTargetAtTime(howlLevel, t, 0.14);
    this.windOverHowlFilter.frequency.setTargetAtTime(overHowlFreq, t, 0.18);
    this.windOverHowlGain.gain.setTargetAtTime(overHowlLevel, t, 0.16);
  }

  public playPositionalIceCrack(intensity = 0.6, nightBlizzard = false): void {
    this.iceCrackCount++;
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Place the cracking ice sheet at a random 3D location across the snowy alpine valley
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = side * (6 + Math.random() * 22);
    const y = 0.2 + Math.random() * 2.5;
    const z = -(9 + Math.random() * 34);
    const panner = this.create3DPanner(ctx, x, y, z, 8, 80);
    panner.connect(bus);

    const vol = Math.min(0.32, (0.09 + intensity * 0.14) * (nightBlizzard ? 1.2 : 1.0));

    // 1. Sharp propagating ice fracture snaps (2-4 micro-cracks racing across the glacier sheet)
    const crackSteps = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < crackSteps; i++) {
      const start = t + i * (0.032 + Math.random() * 0.055);
      const snap = ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1900 + Math.random() * 1700, start);
      hp.frequency.exponentialRampToValueAtTime(380 + Math.random() * 220, start + 0.075);
      hp.Q.value = 3.2;

      const sGain = ctx.createGain();
      const peak = vol * (i === 0 ? 1.0 : 0.65 - i * 0.12);
      sGain.gain.setValueAtTime(0.0001, start);
      sGain.gain.linearRampToValueAtTime(Math.max(0.015, peak), start + 0.004);
      sGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);

      snap.connect(hp);
      hp.connect(sGain);
      sGain.connect(panner);
      snap.start(start);
      snap.stop(start + 0.1);
    }

    // 2. Deep resonant glacial sheet groan / creak (prominent in heavy blizzards & Night Blizzard)
    if (intensity >= 0.45 || nightBlizzard) {
      const groan = ctx.createOscillator();
      const groanFilter = ctx.createBiquadFilter();
      const groanGain = ctx.createGain();
      groan.type = 'sawtooth';
      const f0 = 130 + Math.random() * 75;
      groan.frequency.setValueAtTime(f0, t + 0.02);
      groan.frequency.exponentialRampToValueAtTime(f0 * 0.48, t + 0.58);

      groanFilter.type = 'bandpass';
      groanFilter.frequency.setValueAtTime(360 + intensity * 260, t + 0.02);
      groanFilter.frequency.exponentialRampToValueAtTime(125, t + 0.62);
      groanFilter.Q.value = 5.5;

      groanGain.gain.setValueAtTime(0.0001, t + 0.02);
      groanGain.gain.linearRampToValueAtTime(vol * 0.72, t + 0.08);
      groanGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);

      groan.connect(groanFilter);
      groanFilter.connect(groanGain);
      groanGain.connect(panner);
      groan.start(t + 0.02);
      groan.stop(t + 0.72);
    }
  }

  public isEffectivelyMuted(): boolean {
    return this.userMuted || !this.systemAudioEnabled || this.systemPaused || this.adPlaying;
  }

  public isMuted(): boolean {
    return this.isEffectivelyMuted();
  }

  public isUserMuted(): boolean {
    return this.userMuted;
  }

  private syncEffectiveMute(): void {
    const effectiveMute = this.isEffectivelyMuted();
    Howler.mute(effectiveMute);
    if (this.synthBus) {
      this.synthBus.gain.value = effectiveMute ? 0 : 0.85;
    }

    if (effectiveMute) {
      this.stopWind();
      if (this.bgm && this.bgm.playing()) {
        try {
          this.bgm.pause();
          this.bgmPausedByGate = true;
        } catch {
          // Ignore pause errors
        }
      }
      if ((this.systemPaused || this.adPlaying || !this.systemAudioEnabled) && Howler.ctx && Howler.ctx.state === 'running') {
        Howler.ctx.suspend().catch(() => {});
      }
      return;
    }

    if (this.unlocked) {
      if (Howler.ctx && Howler.ctx.state === 'suspended') {
        Howler.ctx.resume().catch(() => {});
      }
      if (this.bgm && (this.bgmPausedByGate || !this.bgm.playing())) {
        try {
          this.bgm.play();
          this.bgmPausedByGate = false;
        } catch {
          // Autoplay policy will allow on next gesture
        }
      }
    }
  }

  public setSystemAudioEnabled(enabled: boolean): void {
    this.systemAudioEnabled = Boolean(enabled);
    this.syncEffectiveMute();
  }

  public setSystemPaused(paused: boolean): void {
    this.systemPaused = Boolean(paused);
    this.syncEffectiveMute();
  }

  public setAdPlaying(playing: boolean): void {
    this.adPlaying = Boolean(playing);
    this.syncEffectiveMute();
  }

  public unlockAndStartBgm(): void {
    this.ensureInit();
    this.unlocked = true;
    const effectiveMute = this.isEffectivelyMuted();
    Howler.mute(effectiveMute);
    if (this.synthBus) {
      this.synthBus.gain.value = effectiveMute ? 0 : 0.85;
    }
    if (effectiveMute) {
      this.bgmPausedByGate = true;
      return;
    }
    if (Howler.ctx && Howler.ctx.state === 'suspended') {
      Howler.ctx.resume().catch(() => {});
    }
    if (this.bgm && !this.bgm.playing()) {
      try {
        this.bgm.play();
        this.bgmPausedByGate = false;
      } catch {
        // Autoplay policy will allow on next gesture
      }
    }
  }

  public toggleMute(): boolean {
    this.userMuted = !this.userMuted;
    this.syncEffectiveMute();
    if (!this.isEffectivelyMuted()) {
      this.unlockAndStartBgm();
      this.playUiClick();
    }
    return this.isEffectivelyMuted();
  }

  public playDraw(): void {
    const now = performance.now();
    if (now - this.lastDrawAt < 220) return;
    this.lastDrawAt = now;
    const rate = 1.04 + Math.random() * 0.08;
    this.playSfx('draw', 0.36, rate);
    this.synthBowCreak();
  }

  public playFullDrawLock(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Crisp icy-glint tension lock harmonic
    const freqs = [1567.98, 2349.32];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.025);
      gain.gain.setValueAtTime(0.0001, t + i * 0.025);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.055 : 0.035, t + i * 0.025 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.025 + 0.16);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t + i * 0.025);
      osc.stop(t + i * 0.025 + 0.18);
    });
  }

  public playRelease(
    charge: number,
    arrowType: 'standard' | 'explosive' | 'piercing' | 'fire' | 'lightning' = 'standard',
    worldPos?: { x: number; y: number; z: number }
  ): void {
    const rate = 0.96 + charge * 0.24 + (Math.random() - 0.5) * 0.04;
    const releasePos = worldPos ?? { x: 0.18, y: 1.62, z: -0.45 };
    this.playSpatialReverbSfx('release', 0.52 + charge * 0.24, rate, releasePos, 0.34);
    this.synthBowTwang(charge);
    if (arrowType === 'piercing') {
      this.synthPiercingLaunch(charge);
    } else if (arrowType === 'explosive') {
      this.synthExplosiveLaunch(charge);
    } else if (arrowType === 'fire') {
      this.synthFireLaunch(charge);
    } else if (arrowType === 'lightning') {
      this.synthLightningLaunch(charge);
    }
    if (charge >= 0.92) {
      this.synthSleighBellFlick(0.06, 0.03);
    }
  }

  public playFrostRuneBurst(worldPos: { x: number; y: number; z: number }, splashCount: number): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const panner = this.create3DPanner(ctx, worldPos.x, worldPos.y, worldPos.z, 9, 95);
    panner.connect(bus);
    this.sendNodeToValleyReverb(ctx, panner, 0.58);

    // 1. Resonant arcane frost-pulse shockwave thump
    const pulse = ctx.createOscillator();
    const pGain = ctx.createGain();
    pulse.type = 'sine';
    pulse.frequency.setValueAtTime(190, t);
    pulse.frequency.exponentialRampToValueAtTime(48, t + 0.32);
    pGain.gain.setValueAtTime(0.0001, t);
    pGain.gain.linearRampToValueAtTime(0.24, t + 0.01);
    pGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    pulse.connect(pGain);
    pGain.connect(panner);
    pulse.start(t);
    pulse.stop(t + 0.40);

    // 2. Crisp crystalline frost-nova air-burst sweep
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, t);
    bp.frequency.exponentialRampToValueAtTime(640, t + 0.36);
    bp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, t);
    nGain.gain.linearRampToValueAtTime(0.20, t + 0.012);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.40);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(panner);
    noise.start(t);
    noise.stop(t + 0.42);

    // 3. Ethereal cascading icy-rune harmonic bell arpeggio
    const runeNotes = [1174.66, 1567.98, 2093.0, 2637.0, 3135.96, 4186.0];
    runeNotes.forEach((freq, i) => {
      const start = t + i * 0.026;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, start + 0.34);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.088 - i * 0.007, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(g);
      g.connect(panner);
      osc.start(start);
      osc.stop(start + 0.45);
    });

    if (splashCount >= 1) {
      this.synthSleighBellJingle(0.14, Math.min(4, 2 + splashCount));
    }
    if (splashCount >= 2) {
      this.playCelebration('grand');
    }
  }

  public playFrostExplosion(hitCount: number, worldPos?: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const outNode: AudioNode = worldPos
      ? this.create3DPanner(ctx, worldPos.x, worldPos.y, worldPos.z, 10, 95)
      : bus;
    if (worldPos) {
      outNode.connect(bus);
      this.sendNodeToValleyReverb(ctx, outNode, 0.52);
    }

    // 1. Deep punchy sub-bass glacial boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.36);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.28, t + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    sub.connect(subGain);
    subGain.connect(outNode);
    sub.start(t);
    sub.stop(t + 0.45);

    // 2. Crisp frost shockwave noise burst (sweeping bandpass -> high shimmer)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(340, t + 0.38);
    bp.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, t);
    nGain.gain.linearRampToValueAtTime(0.22, t + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(outNode);
    noise.start(t);
    noise.stop(t + 0.46);

    // 3. Sparkling crystalline shatter cascade
    const shards = [1567.98, 2093.0, 2637.0, 3135.96, 3951.07];
    shards.forEach((freq, i) => {
      const start = t + 0.018 + i * 0.022;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * (0.97 + Math.random() * 0.06), start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, start + 0.22);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(outNode);
      osc.start(start);
      osc.stop(start + 0.3);
    });

    if (hitCount >= 2) {
      this.playCelebration('grand');
    }
  }

  public playPiercingHit(pierceIndex: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const mult = Math.pow(2, Math.min(pierceIndex, 6) * 2 / 12);

    // Razor-sharp crystalline slice harmonic
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480 * mult, t);
    osc.frequency.exponentialRampToValueAtTime(2489 * mult, t + 0.11);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.095, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    osc.connect(gain);
    gain.connect(bus);
    this.sendNodeToValleyReverb(ctx, gain, 0.36);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  public playPowerupEarned(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const notes = [880, 1174.66, 1760];
    notes.forEach((freq, i) => {
      const start = t + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.065, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  private synthPiercingLaunch(charge: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1120 + charge * 420, t);
    osc.frequency.exponentialRampToValueAtTime(3200, t + 0.13);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain);
    gain.connect(bus);
    this.sendNodeToValleyReverb(ctx, gain, 0.32);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  private synthExplosiveLaunch(charge: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260 + charge * 90, t);
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.14);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
    osc.connect(gain);
    gain.connect(bus);
    this.sendNodeToValleyReverb(ctx, gain, 0.30);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  private synthFireLaunch(charge: number): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Warm blazing whoosh + ember crackle
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520 + charge * 320, t);
    bp.frequency.exponentialRampToValueAtTime(1650, t + 0.18);
    bp.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    noise.connect(bp);
    bp.connect(gain);
    gain.connect(bus);
    this.sendNodeToValleyReverb(ctx, gain, 0.28);
    noise.start(t);
    noise.stop(t + 0.26);
  }

  private synthLightningLaunch(charge: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Electric arc zip harmonic
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920 + charge * 460, t);
    osc.frequency.exponentialRampToValueAtTime(2800, t + 0.06);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.16);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 520;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    osc.connect(hp);
    hp.connect(gain);
    gain.connect(bus);
    this.sendNodeToValleyReverb(ctx, gain, 0.34);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playFireImpact(meltedShield: boolean, worldPos?: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const outNode: AudioNode = worldPos
      ? this.create3DPanner(ctx, worldPos.x, worldPos.y, worldPos.z, 9, 90)
      : bus;
    if (worldPos) {
      outNode.connect(bus);
      this.sendNodeToValleyReverb(ctx, outNode, 0.42);
    }

    // 1. Warm fiery ignition thump
    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(meltedShield ? 210 : 170, t);
    thump.frequency.exponentialRampToValueAtTime(52, t + 0.22);
    tGain.gain.setValueAtTime(0.0001, t);
    tGain.gain.linearRampToValueAtTime(meltedShield ? 0.24 : 0.16, t + 0.01);
    tGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    thump.connect(tGain);
    tGain.connect(outNode);
    thump.start(t);
    thump.stop(t + 0.28);

    // 2. Sizzling steam & crackling flame burst (dramatic when melting an ice shield!)
    const sizzle = ctx.createBufferSource();
    sizzle.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(meltedShield ? 3800 : 2400, t);
    hp.frequency.exponentialRampToValueAtTime(meltedShield ? 1200 : 880, t + (meltedShield ? 0.48 : 0.30));
    hp.Q.value = meltedShield ? 0.9 : 1.5;
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.0001, t);
    sGain.gain.linearRampToValueAtTime(meltedShield ? 0.26 : 0.16, t + 0.014);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + (meltedShield ? 0.50 : 0.32));
    sizzle.connect(hp);
    hp.connect(sGain);
    sGain.connect(outNode);
    sizzle.start(t);
    sizzle.stop(t + 0.52);

    if (meltedShield) {
      // Crisp triumphant melt chime
      const notes = [587.33, 880.0, 1174.66];
      notes.forEach((freq, i) => {
        const start = t + 0.03 + i * 0.04;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.075, start + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
        osc.connect(g);
        g.connect(outNode);
        osc.start(start);
        osc.stop(start + 0.28);
      });
    }
  }

  public playLightningChain(chainCount: number, worldPos?: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const outNode: AudioNode = worldPos
      ? this.create3DPanner(ctx, worldPos.x, worldPos.y, worldPos.z, 10, 95)
      : bus;
    if (worldPos) {
      outNode.connect(bus);
      this.sendNodeToValleyReverb(ctx, outNode, 0.54);
    }

    // 1. Thunderous low-mid crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, t);
    bp.frequency.exponentialRampToValueAtTime(260, t + 0.32);
    bp.Q.value = 0.85;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.0001, t);
    cGain.gain.linearRampToValueAtTime(0.26, t + 0.006);
    cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    crack.connect(bp);
    bp.connect(cGain);
    cGain.connect(outNode);
    crack.start(t);
    crack.stop(t + 0.38);

    // 2. Rapid cascading electric arc zaps for each chained target
    const bolts = Math.max(1, Math.min(4, chainCount));
    for (let i = 0; i < bolts; i++) {
      const start = t + i * 0.048;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const baseF = 1180 + i * 320;
      osc.frequency.setValueAtTime(baseF * 1.45, start);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.42, start + 0.11);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = baseF * 1.1;
      hp.Q.value = 2.6;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.12, start + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      osc.connect(hp);
      hp.connect(g);
      g.connect(outNode);
      osc.start(start);
      osc.stop(start + 0.15);
    }

    if (chainCount >= 2) {
      this.playCelebration('grand');
    }
  }

  public playShieldCrack(worldPos?: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const outNode: AudioNode = worldPos
      ? this.create3DPanner(ctx, worldPos.x, worldPos.y, worldPos.z, 9, 90)
      : bus;
    if (worldPos) {
      outNode.connect(bus);
      this.sendNodeToValleyReverb(ctx, outNode, 0.36);
    }
    const freqs = [1760, 2349.32, 1318.5];
    freqs.forEach((f, i) => {
      const start = t + i * 0.018;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, start + 0.12);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.09, start + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(g);
      g.connect(outNode);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  public playHit(
    kind: 'wood' | 'bullseye' | 'crystal' | 'golden' | 'rareGoldenFrost' | 'crystalMultiplier' | 'splitter' | 'timefreeze',
    multiplier: number,
    worldPos?: { x: number; y: number; z: number }
  ): void {
    const jitter = 1 + (Math.random() - 0.5) * 0.06;
    if (kind === 'rareGoldenFrost') {
      this.playSpatialReverbSfx('hitGolden', 0.92, 1.08, worldPos, 0.50);
      this.synthRareGoldenFrostChime(multiplier);
      this.synthSleighBellJingle(0.20, 5);
      this.playCelebration('grand', true);
    } else if (kind === 'crystalMultiplier') {
      this.playSpatialReverbSfx('hitCrystal', 0.88, 1.12, worldPos, 0.48);
      this.synthCrystalMultiplierChime(multiplier);
      this.synthSleighBellJingle(0.15, 4);
      this.playCelebration('charming');
    } else if (kind === 'golden') {
      this.playSpatialReverbSfx('hitGolden', 0.85, 1.0, worldPos, 0.48);
      this.synthIcyChime('golden', multiplier);
      this.synthSleighBellJingle(0.16, 4);
      this.playCelebration('grand');
    } else if (kind === 'timefreeze') {
      this.playSpatialReverbSfx('hitCrystal', 0.80, 0.84, worldPos, 0.52);
      this.synthTimeFreezeChime();
      this.synthSleighBellFlick(0.12, 0.06);
      this.playCelebration('charming');
    } else if (kind === 'splitter') {
      this.playSpatialReverbSfx('hitCrystal', 0.76, 1.18 * jitter, worldPos, 0.44);
      this.synthSplitterChime(multiplier);
      this.synthSleighBellFlick(0.10, 0.03);
    } else if (kind === 'crystal') {
      this.playSpatialReverbSfx('hitCrystal', 0.72, jitter, worldPos, 0.46);
      this.synthIcyChime('crystal', multiplier);
      this.synthSleighBellFlick(0.11, 0.04);
      this.playCelebration('charming');
    } else if (kind === 'bullseye') {
      this.playSpatialReverbSfx('hitBullseye', 0.78, jitter, worldPos, 0.44);
      this.synthIcyChime('bullseye', multiplier);
      this.synthSleighBellFlick(0.10, 0.05);
      if (multiplier >= 2) {
        this.playCelebration('charming');
      }
    } else {
      this.playSpatialReverbSfx('hitWood', 0.68, jitter, worldPos, 0.38);
      this.synthIcyChime('wood', multiplier);
      if (multiplier >= 4) {
        this.playCelebration('charming');
      }
    }

    if (multiplier >= 2) {
      const semitones = [0, 0, 2, 4, 7, 9, 12, 14, 16];
      const idx = Math.min(multiplier, semitones.length - 1);
      const rate = Math.pow(2, semitones[idx] / 12);
      setTimeout(() => {
        this.playSfx('combo', 0.50, rate);
      }, kind === 'golden' || kind === 'rareGoldenFrost' ? 110 : 65);
    }
  }

  public playBonusWaveStart(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    // Festive alpine frost-bell fanfare announcing a Bonus Frost Wave
    const notes = [659.25, 880.0, 1174.66, 1567.98, 2093.0];
    notes.forEach((freq, i) => {
      const start = t + i * 0.068;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      overtone.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      overtone.frequency.setValueAtTime(freq * 2.0, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(i === notes.length - 1 ? 0.12 : 0.085, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (i === notes.length - 1 ? 0.52 : 0.28));
      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(bus);
      osc.start(start);
      overtone.start(start);
      osc.stop(start + 0.56);
      overtone.stop(start + 0.56);
    });
    this.synthSleighBellJingle(0.14, 4);
  }

  private synthRareGoldenFrostChime(multiplier: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const pitchBoost = Math.pow(2, Math.min(multiplier - 1, 6) / 24);
    const notes = [1046.5, 1318.5, 1567.98, 2093.0, 2637.0, 3135.96];
    notes.forEach((freq, i) => {
      const start = t + i * 0.042;
      const osc = ctx.createOscillator();
      const sparkle = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      sparkle.type = 'triangle';
      osc.frequency.setValueAtTime(freq * pitchBoost, start);
      sparkle.frequency.setValueAtTime(freq * 2.0 * pitchBoost, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.10 - i * 0.008, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.44);
      osc.connect(gain);
      sparkle.connect(gain);
      gain.connect(bus);
      osc.start(start);
      sparkle.start(start);
      osc.stop(start + 0.48);
      sparkle.stop(start + 0.48);
    });
  }

  private synthCrystalMultiplierChime(multiplier: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const pitchBoost = Math.pow(2, Math.min(multiplier - 1, 6) / 24);
    // Shimmering prismatic chord sweep (D5 - F#5 - A5 - C#6 - E6 - A6)
    const notes = [587.33, 739.99, 880.0, 1108.73, 1318.51, 1760.0];
    notes.forEach((freq, i) => {
      const start = t + i * 0.036;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * pitchBoost, start);
      osc.frequency.exponentialRampToValueAtTime(freq * pitchBoost * 1.04, start + 0.32);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.095, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.40);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.44);
    });
  }

  public playLevelClearCelebration(): void {
    this.synthSleighBellJingle(0.18, 5);
    this.playCelebration('grand', true);
  }

  public playMiss(): void {
    this.playSfx('miss', 0.42, 0.94 + Math.random() * 0.1);
  }

  public playRoundStart(): void {
    this.playSfx('roundStart', 0.65, 1.0);
    this.synthSleighBellJingle(0.11, 3);
  }

  public playRoundEnd(): void {
    this.playSfx('roundEnd', 0.68, 1.0);
  }

  public playUiClick(): void {
    this.playSfx('uiClick', 0.50, 1.0);
  }

  // --- Bow Workshop Customisation & Crystal Reward Audio Cues ---

  public playEquipCarving(id: BowCarvingId): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Crisp wood-carving / resonant timber tap tailored to wood density
    const woodCfg = {
      classic_pine: { fStart: 270, fEnd: 158, q: 5.5, noiseFreq: 1450, chimes: [523.25, 659.25] },
      carved_birchwood: { fStart: 325, fEnd: 196, q: 6.0, noiseFreq: 1780, chimes: [659.25, 987.77, 1318.5] },
      burnished_walnut: { fStart: 190, fEnd: 102, q: 7.8, noiseFreq: 1080, chimes: [587.33, 880.0, 1174.66] },
      frost_inlaid_cedar: { fStart: 240, fEnd: 132, q: 7.4, noiseFreq: 1620, chimes: [783.99, 1174.66, 1567.98, 2093.0] },
      nordic_oak: { fStart: 205, fEnd: 112, q: 7.2, noiseFreq: 1120, chimes: [880.0, 1318.5, 1760.0] },
      frost_birch: { fStart: 350, fEnd: 210, q: 6.2, noiseFreq: 1950, chimes: [1046.5, 1567.98, 2093.0] },
      obsidian_cedar: { fStart: 170, fEnd: 88, q: 8.5, noiseFreq: 940, chimes: [659.25, 987.77, 1479.98, 1975.53] },
    }[id];

    // 1. Two-tap resonant carved timber knock
    for (let tap = 0; tap < 2; tap++) {
      const start = t + tap * 0.068;
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'triangle';
      const pitchMult = tap === 0 ? 1.0 : 1.18;
      body.frequency.setValueAtTime(woodCfg.fStart * pitchMult, start);
      body.frequency.exponentialRampToValueAtTime(woodCfg.fEnd * pitchMult, start + 0.085);

      bodyGain.gain.setValueAtTime(0.0001, start);
      bodyGain.gain.linearRampToValueAtTime(tap === 0 ? 0.16 : 0.12, start + 0.006);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);

      body.connect(bodyGain);
      bodyGain.connect(bus);
      body.start(start);
      body.stop(start + 0.14);

      if (this.noiseBuffer) {
        const chisel = ctx.createBufferSource();
        chisel.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(woodCfg.noiseFreq * pitchMult, start);
        bp.Q.value = woodCfg.q;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, start);
        nGain.gain.linearRampToValueAtTime(0.11, start + 0.004);
        nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);
        chisel.connect(bp);
        bp.connect(nGain);
        nGain.connect(bus);
        chisel.start(start);
        chisel.stop(start + 0.06);
      }
    }

    // 2. Material-matched artisan chime flourish
    woodCfg.chimes.forEach((freq, i) => {
      const start = t + 0.10 + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = id === 'obsidian_cedar' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(id === 'classic_pine' ? 0.055 : 0.068, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.30);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  }

  public playEquipString(id: 'hemp_twine' | 'ice_blue' | 'aurora_emerald' | 'golden_starlight'): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    if (id === 'hemp_twine') {
      // Authentic warm waxed-hemp bowstring pluck
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(164.81, t + 0.04);
      osc.frequency.exponentialRampToValueAtTime(155.56, t + 0.30);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc.stop(t + 0.35);

      const overtone = ctx.createOscillator();
      const oGain = ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(329.63, t);
      oGain.gain.setValueAtTime(0.0001, t);
      oGain.gain.linearRampToValueAtTime(0.05, t + 0.008);
      oGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      overtone.connect(oGain);
      oGain.connect(bus);
      overtone.start(t);
      overtone.stop(t + 0.25);
      return;
    }

    // Glowing frost/aurora/starlight crystalline harp & bowstring harmonics
    const notesMap: Record<'ice_blue' | 'aurora_emerald' | 'golden_starlight', number[]> = {
      ice_blue: [587.33, 880.0, 1174.66, 1760.0],
      aurora_emerald: [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98],
      golden_starlight: [659.25, 987.77, 1318.5, 1975.53, 2637.0],
    };
    const notes = notesMap[id];
    const spacing = id === 'aurora_emerald' ? 0.036 : 0.044;

    // Subtle taut bowstring pluck fundamental underneath
    const pluck = ctx.createOscillator();
    const pGain = ctx.createGain();
    pluck.type = 'triangle';
    pluck.frequency.setValueAtTime(id === 'golden_starlight' ? 329.63 : 261.63, t);
    pluck.frequency.exponentialRampToValueAtTime(id === 'golden_starlight' ? 246.94 : 196.0, t + 0.16);
    pGain.gain.setValueAtTime(0.0001, t);
    pGain.gain.linearRampToValueAtTime(0.10, t + 0.005);
    pGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    pluck.connect(pGain);
    pGain.connect(bus);
    pluck.start(t);
    pluck.stop(t + 0.25);

    notes.forEach((freq, i) => {
      const start = t + i * spacing;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      if (id === 'aurora_emerald') {
        osc.frequency.exponentialRampToValueAtTime(freq * 1.006, start + 0.38);
      }
      const peak = 0.072 * (1 - i * 0.06);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(Math.max(0.028, peak), start + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  }

  public playEquipTrail(id: 'standard_frost' | 'peppermint_swirl' | 'golden_sparkle' | 'aurora_ribbon'): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // 1. Frost-whoosh air ribbon sweep
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const f0 = id === 'aurora_ribbon' ? 680 : id === 'golden_sparkle' ? 1150 : 920;
      const f1 = id === 'aurora_ribbon' ? 2800 : id === 'golden_sparkle' ? 4200 : 3200;
      bp.frequency.setValueAtTime(f0, t);
      bp.frequency.exponentialRampToValueAtTime(f1, t + 0.22);
      bp.Q.value = id === 'aurora_ribbon' ? 3.2 : 1.8;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(0.11, t + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(bus);
      noise.start(t);
      noise.stop(t + 0.28);
    }

    // 2. Festive sleigh-bell / sparkle signature per trail
    if (id === 'standard_frost') {
      this.synthSleighBellFlick(0.09, 0.04);
      const ping = ctx.createOscillator();
      const pGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1567.98, t + 0.05);
      pGain.gain.setValueAtTime(0.0001, t + 0.05);
      pGain.gain.linearRampToValueAtTime(0.06, t + 0.06);
      pGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      ping.connect(pGain);
      pGain.connect(bus);
      ping.start(t + 0.05);
      ping.stop(t + 0.30);
    } else if (id === 'peppermint_swirl') {
      this.synthSleighBellJingle(0.14, 3);
      [1046.5, 1567.98].forEach((freq, i) => {
        const start = t + 0.04 + i * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.065, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(start);
        osc.stop(start + 0.26);
      });
    } else if (id === 'golden_sparkle') {
      this.synthSleighBellFlick(0.12, 0.03);
      this.synthSleighBellFlick(0.10, 0.13);
      [1318.5, 1567.98, 2093.0, 2637.0, 3135.96].forEach((freq, i) => {
        const start = t + 0.03 + i * 0.035;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.058, start + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(start);
        osc.stop(start + 0.29);
      });
    } else {
      // aurora_ribbon: prismatic emerald-violet harmonic shimmer + delicate bell flick
      this.synthSleighBellFlick(0.09, 0.08);
      [783.99, 1174.66, 1567.98, 2349.32].forEach((freq, i) => {
        const start = t + 0.03 + i * 0.042;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.02, start + 0.34);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.062, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(start);
        osc.stop(start + 0.41);
      });
    }
  }

  public playCrystalReward(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    this.synthSleighBellJingle(0.14, 3);
    const notes = [880.0, 1174.66, 1318.5, 1760.0, 2349.32];
    notes.forEach((freq, i) => {
      const start = t + i * 0.052;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  // --- Procedural Holiday & Archery Web Audio Synths ---

  private synthBowCreak(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Warm handcrafted wooden limb creak
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.18);
    osc.frequency.exponentialRampToValueAtTime(285, t + 0.34);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.linearRampToValueAtTime(680, t + 0.32);
    filter.Q.value = 4.5;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.06);
    gain.gain.linearRampToValueAtTime(0.04, t + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  private synthBowTwang(charge: number): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // 1. Punchy bowstring plucked twang
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 118 + charge * 62;
    osc.frequency.setValueAtTime(baseFreq * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, t + 0.045);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, t + 0.24);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.14 + charge * 0.10, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    osc.connect(gain);
    gain.connect(bus);
    this.sendNodeToValleyReverb(ctx, gain, 0.34);
    osc.start(t);
    osc.stop(t + 0.28);

    // 2. Crisp arrow air-zip whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1700 + charge * 900, t);
    hp.frequency.exponentialRampToValueAtTime(3800, t + 0.11);
    hp.Q.value = 1.6;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, t);
    nGain.gain.linearRampToValueAtTime(0.07 + charge * 0.07, t + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(bus);
    this.sendNodeToValleyReverb(ctx, nGain, 0.28);
    noise.start(t);
    noise.stop(t + 0.15);
  }

  private synthSleighBellFlick(volume: number, delay = 0): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime + delay;

    // Bright metallic sleigh-bell inharmonic partial cluster
    const partials = [2793, 3322, 4186, 4978, 5920];
    partials.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * (0.98 + Math.random() * 0.04), t);
      const amp = volume * (0.35 / (1 + i * 0.35));
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08 + i * 0.018);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  private synthSleighBellJingle(volume: number, shakes: number): void {
    for (let i = 0; i < shakes; i++) {
      this.synthSleighBellFlick(volume * (1 - i * 0.12), i * 0.075);
    }
  }

  private synthIcyChime(kind: 'wood' | 'bullseye' | 'crystal' | 'golden', multiplier: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    const pitchBoost = Math.pow(2, Math.min(multiplier - 1, 6) / 12);
    const notes =
      kind === 'golden'
        ? [1046.5, 1318.5, 1567.98, 2093.0, 2637.0]
        : kind === 'crystal'
        ? [1318.5, 1760.0, 2349.3]
        : kind === 'bullseye'
        ? [1046.5, 1567.98, 2093.0]
        : [1174.66];

    notes.forEach((baseFreq, i) => {
      const start = t + i * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * (kind === 'golden' ? 1 : Math.min(1.35, pitchBoost)), start);

      const peak = kind === 'wood' ? 0.04 : kind === 'golden' ? 0.09 : 0.075;
      const decay = kind === 'golden' ? 0.42 : 0.26;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);

      osc.connect(gain);
      gain.connect(bus);
      this.sendNodeToValleyReverb(ctx, gain, kind === 'wood' ? 0.30 : 0.44);
      osc.start(start);
      osc.stop(start + decay + 0.02);
    });
  }

  private playCelebration(intensity: 'charming' | 'grand', force = false): void {
    const now = performance.now();
    if (!force && intensity === 'charming' && now - this.lastCheerAt < 950) return;
    if (!force && intensity === 'grand' && now - this.lastCheerAt < 400) return;
    this.lastCheerAt = now;

    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime + 0.05;

    // 1. Cozy festive applause (staggered soft bandpass-filtered claps)
    const clapCount = intensity === 'grand' ? 20 : 12;
    const clapSpan = intensity === 'grand' ? 0.95 : 0.58;
    for (let i = 0; i < clapCount; i++) {
      const offset = (i / clapCount) * clapSpan + Math.random() * 0.06;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1050 + Math.random() * 1150;
      bp.Q.value = 2.0 + Math.random() * 1.4;

      const cGain = ctx.createGain();
      const envFade = 1 - (i / clapCount) * 0.55;
      const amp = (intensity === 'grand' ? 0.068 : 0.048) * envFade;
      cGain.gain.setValueAtTime(0.0001, t + offset);
      cGain.gain.linearRampToValueAtTime(amp, t + offset + 0.006);
      cGain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.052);

      src.connect(bp);
      bp.connect(cGain);
      cGain.connect(bus);
      src.start(t + offset);
      src.stop(t + offset + 0.065);
    }

    // 2. Charming storybook crowd "Hooray / Woo!" formant vocal swells
    const voices =
      intensity === 'grand'
        ? [
            { f0: 349.23, f1: 440.0, formant: 820, delay: 0.04 },
            { f0: 440.0, f1: 523.25, formant: 1120, delay: 0.09 },
            { f0: 523.25, f1: 659.25, formant: 1420, delay: 0.14 },
          ]
        : [
            { f0: 392.0, f1: 493.88, formant: 940, delay: 0.04 },
            { f0: 493.88, f1: 587.33, formant: 1280, delay: 0.10 },
          ];

    for (const v of voices) {
      const start = t + v.delay;
      const dur = intensity === 'grand' ? 0.58 : 0.42;
      const osc = ctx.createOscillator();
      const formant = ctx.createBiquadFilter();
      const vGain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(v.f0, start);
      osc.frequency.exponentialRampToValueAtTime(v.f1, start + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(v.f1 * 0.96, start + dur);

      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(v.formant * 0.85, start);
      formant.frequency.linearRampToValueAtTime(v.formant * 1.15, start + dur * 0.5);
      formant.Q.value = 3.8;

      const peak = intensity === 'grand' ? 0.052 : 0.038;
      vGain.gain.setValueAtTime(0.0001, start);
      vGain.gain.linearRampToValueAtTime(peak, start + dur * 0.28);
      vGain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(formant);
      formant.connect(vGain);
      vGain.connect(bus);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    }

    // 3. Celebratory holiday chime fanfare flourish on grand cheers
    if (intensity === 'grand') {
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      fanfare.forEach((freq, i) => {
        const start = t + 0.06 + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.072, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(start);
        osc.stop(start + 0.48);
      });
    }
  }

  private synthTimeFreezeChime(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Ethereal descending-to-ascending crystalline freeze chime
    const chimeNotes = [1760.0, 1318.5, 1046.5, 1567.98, 2093.0, 2637.0];
    chimeNotes.forEach((freq, i) => {
      const start = t + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.992, start + 0.55);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);

      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.62);
    });

    // Deep glacial slow-down resonance sweep
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(220, t);
    sub.frequency.exponentialRampToValueAtTime(72, t + 0.55);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.11, t + 0.04);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    sub.connect(subGain);
    subGain.connect(bus);
    sub.start(t);
    sub.stop(t + 0.65);
  }

  private synthSplitterChime(multiplier: number): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const pitchBoost = Math.min(1.35, Math.pow(2, Math.min(multiplier - 1, 6) / 12));

    // Crisp twin-prism split harmonic pop (two diverging pitches)
    const pairs = [
      { f0: 987.77 * pitchBoost, f1: 1479.98 * pitchBoost, delay: 0 },
      { f0: 1318.5 * pitchBoost, f1: 1975.53 * pitchBoost, delay: 0.05 },
    ];
    for (const p of pairs) {
      const start = t + p.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(p.f0, start);
      osc.frequency.exponentialRampToValueAtTime(p.f1, start + 0.14);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + 0.26);
    }
  }

  private playSfx(key: SfxKey, volume: number, rate: number): void {
    if (this.muted || !this.unlocked) return;
    this.ensureInit();
    const sound = this.sfx[key];
    if (!sound) return;
    try {
      const id = sound.play();
      sound.volume(volume, id);
      sound.rate(rate, id);
    } catch {
      // Safe guard
    }
  }

  // --- 3D Positional Frost Golem Boss & Snowball SFX ---

  public playGolemRoar(pos: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const panner = this.create3DPanner(ctx, pos.x, pos.y, pos.z, 10, 90);
    panner.connect(bus);

    // Deep resonant glacial rumble
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.65);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(260, t);
    filt.frequency.exponentialRampToValueAtTime(110, t + 0.65);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(panner);
    osc.start(t);
    osc.stop(t + 0.75);

    // Crystalline frost breath hiss
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(720, t);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.55);
    bp.Q.value = 2.6;
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.0001, t);
    hGain.gain.linearRampToValueAtTime(0.14, t + 0.08);
    hGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.60);
    hiss.connect(bp);
    bp.connect(hGain);
    hGain.connect(panner);
    hiss.start(t);
    hiss.stop(t + 0.65);
  }

  public playSnowballThrow(pos: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const panner = this.create3DPanner(ctx, pos.x, pos.y, pos.z, 8, 85);
    panner.connect(bus);

    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, t);
    bp.frequency.exponentialRampToValueAtTime(1450, t + 0.14);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.34);
    bp.Q.value = 1.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    whoosh.connect(bp);
    bp.connect(gain);
    gain.connect(panner);
    whoosh.start(t);
    whoosh.stop(t + 0.38);
  }

  public playSnowballIntercept(pos: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const panner = this.create3DPanner(ctx, pos.x, pos.y, pos.z, 6, 70);
    panner.connect(bus);

    // Crisp icy shatter pop + rewarding bright chime
    const burst = ctx.createBufferSource();
    burst.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1600, t);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.0001, t);
    bGain.gain.linearRampToValueAtTime(0.20, t + 0.006);
    bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    burst.connect(hp);
    hp.connect(bGain);
    bGain.connect(panner);
    burst.start(t);
    burst.stop(t + 0.20);

    [1174.66, 1760.0].forEach((freq, i) => {
      const start = t + i * 0.03;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.09, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(g);
      g.connect(panner);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  public playSnowballHitPlayer(): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Heavy muffled snow splat thud right at the archer
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(128, t);
    thud.frequency.exponentialRampToValueAtTime(36, t + 0.26);
    tGain.gain.setValueAtTime(0.0001, t);
    tGain.gain.linearRampToValueAtTime(0.28, t + 0.01);
    tGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
    thud.connect(tGain);
    tGain.connect(bus);
    thud.start(t);
    thud.stop(t + 0.32);

    const splat = ctx.createBufferSource();
    splat.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(280, t + 0.28);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.0001, t);
    sGain.gain.linearRampToValueAtTime(0.22, t + 0.012);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    splat.connect(lp);
    lp.connect(sGain);
    sGain.connect(bus);
    splat.start(t);
    splat.stop(t + 0.35);
  }

  public playGolemHit(isWeakPoint: boolean, pos: { x: number; y: number; z: number }): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;
    const panner = this.create3DPanner(ctx, pos.x, pos.y, pos.z, 10, 90);
    panner.connect(bus);

    if (isWeakPoint) {
      this.playSfx('hitCrystal', 0.85, 1.08);
      [1318.5, 1975.53, 2637.0].forEach((freq, i) => {
        const start = t + i * 0.025;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.11, start + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
        osc.connect(g);
        g.connect(panner);
        osc.start(start);
        osc.stop(start + 0.30);
      });
    } else {
      this.playSfx('hitWood', 0.72, 0.76);
      const impact = ctx.createOscillator();
      const g = ctx.createGain();
      impact.type = 'triangle';
      impact.frequency.setValueAtTime(160, t);
      impact.frequency.exponentialRampToValueAtTime(64, t + 0.16);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      impact.connect(g);
      g.connect(panner);
      impact.start(t);
      impact.stop(t + 0.20);
    }
  }

  public playGolemDefeat(pos: { x: number; y: number; z: number }): void {
    this.playFrostExplosion(3);
    this.playPositionalIceCrack(1.0, true);
    this.playGolemRoar(pos);
    this.playLevelClearCelebration();
  }

  public playEquipGlove(): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Soft tactile leather/fleece rustle + crystalline clasp click
    const rustle = ctx.createBufferSource();
    rustle.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, t);
    bp.frequency.exponentialRampToValueAtTime(1650, t + 0.09);
    bp.Q.value = 2.4;
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.0001, t);
    rGain.gain.linearRampToValueAtTime(0.11, t + 0.015);
    rGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    rustle.connect(bp);
    bp.connect(rGain);
    rGain.connect(bus);
    rustle.start(t);
    rustle.stop(t + 0.13);

    const clasp = ctx.createOscillator();
    const cGain = ctx.createGain();
    clasp.type = 'triangle';
    clasp.frequency.setValueAtTime(1244.5, t + 0.04);
    clasp.frequency.exponentialRampToValueAtTime(1864.7, t + 0.11);
    cGain.gain.setValueAtTime(0.0001, t + 0.04);
    cGain.gain.linearRampToValueAtTime(0.075, t + 0.048);
    cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    clasp.connect(cGain);
    cGain.connect(bus);
    clasp.start(t + 0.04);
    clasp.stop(t + 0.2);
  }

  public playSkinUnlock(): void {
    const synth = this.getSynthContext();
    if (!synth) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Celebratory sparkling alpine arpeggio chime for unlocking a glove or wooden bow skin
    const notes = [783.99, 987.77, 1174.66, 1567.98, 1975.53];
    notes.forEach((freq, i) => {
      const start = t + i * 0.065;
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      harm.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      harm.frequency.setValueAtTime(freq * 2.0, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(i === notes.length - 1 ? 0.12 : 0.085, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (i === notes.length - 1 ? 0.65 : 0.36));
      osc.connect(gain);
      harm.connect(gain);
      gain.connect(bus);
      osc.start(start);
      harm.start(start);
      osc.stop(start + 0.7);
      harm.stop(start + 0.7);
    });
  }

  public playPlatformCreak(xPos: number): void {
    const synth = this.getSynthContext();
    if (!synth || !this.noiseBuffer) return;
    const { ctx, bus } = synth;
    const t = ctx.currentTime;

    // Subtle glacial ice-slab slide & creak cue beneath the archer's boots
    const panner = this.create3DPanner(ctx, xPos, 0.25, -0.35, 3, 25);
    panner.connect(bus);

    const slide = ctx.createBufferSource();
    slide.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, t);
    bp.frequency.exponentialRampToValueAtTime(680, t + 0.26);
    bp.Q.value = 6.5;

    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.0001, t);
    sGain.gain.linearRampToValueAtTime(0.048, t + 0.04);
    sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    slide.connect(bp);
    bp.connect(sGain);
    sGain.connect(panner);
    slide.start(t);
    slide.stop(t + 0.3);
  }

  public destroy(): void {
    try {
      this.windNode?.stop();
    } catch {
      // Ignore if already stopped
    }
    try {
      this.whistleNoiseNode?.stop();
      this.whistleOscA?.stop();
      this.whistleOscB?.stop();
      this.whistleLfo?.stop();
    } catch {
      // Ignore if already stopped
    }
    this.whistleNoiseNode?.disconnect();
    this.whistleOscA?.disconnect();
    this.whistleOscB?.disconnect();
    this.whistleLfo?.disconnect();
    this.whistlePanner?.disconnect();
    this.whistleMasterGain?.disconnect();
    this.whistleNoiseNode = null;
    this.whistleNoiseFilter = null;
    this.whistleNoiseGain = null;
    this.whistleOscA = null;
    this.whistleOscB = null;
    this.whistleLfo = null;
    this.whistleLfoGain = null;
    this.whistleToneFilter = null;
    this.whistleToneGain = null;
    this.whistlePanner = null;
    this.whistleMasterGain = null;
    this.arrowWhistleLevel = 0;

    this.windNode?.disconnect();
    this.windBasePanner?.disconnect();
    this.windHowlPanner?.disconnect();
    this.windNode = null;
    this.windLowFilter = null;
    this.windBodyFilter = null;
    this.windHowlFilter = null;
    this.windOverHowlFilter = null;
    this.windLowGain = null;
    this.windBodyGain = null;
    this.windHowlGain = null;
    this.windOverHowlGain = null;
    this.windBasePanner = null;
    this.windHowlPanner = null;
    this.windMasterGain = null;
    this.windAudioLevel = 0;

    this.bgm?.stop();
    this.bgm?.unload();
    this.bgm = null;
    for (const s of Object.values(this.sfx)) {
      s?.unload();
    }
    this.sfx = {};
    this.reverbInput?.disconnect();
    this.reverbConvolver?.disconnect();
    this.reverbWetGain?.disconnect();
    this.echoDelayL?.disconnect();
    this.echoDelayR?.disconnect();
    this.echoFeedbackL?.disconnect();
    this.echoFeedbackR?.disconnect();
    this.reverbInput = null;
    this.reverbConvolver = null;
    this.reverbWetGain = null;
    this.echoDelayL = null;
    this.echoDelayR = null;
    this.echoFeedbackL = null;
    this.echoFeedbackR = null;
    this.decodedSfxBuffers = {};
    this.decodingStarted = false;

    if (this.synthBus) {
      this.synthBus.disconnect();
      this.synthBus = null;
    }
  }
}
