import type { RiffPattern } from './types';

/**
 * Generates realistic guitar-pickup signals (plucked harmonic bursts with palm-muted
 * decay + natural rest intervals + configurable 60Hz single-coil hum & broadband hiss)
 * so the Silencer's Threshold, Release, and Reduction knobs can be auditioned immediately
 * without requiring an external physical guitar interface.
 */
export class GuitarRiffSimulator {
  private ctx: AudioContext;
  private outputNode: GainNode;
  private noiseGainNode: GainNode;
  private humOsc60: OscillatorNode | null = null;
  private humOsc120: OscillatorNode | null = null;
  private hissNode: AudioBufferSourceNode | null = null;

  private isRunning = false;
  private pattern: RiffPattern = 'djent-chug';
  private noiseFloorDb = -52;
  private schedulerId: number | null = null;
  private stepIndex = 0;
  private nextNoteTime = 0;

  // Musical guitar phrase patterns (MIDI-like Hz + duration + palm-mute damping)
  private readonly patterns: Record<
    Exclude<RiffPattern, 'idle-hum'>,
    Array<{ freqs: number[]; dur: number; gap: number; damp: number }>
  > = {
    'djent-chug': [
      { freqs: [82.41, 123.47], dur: 0.14, gap: 0.09, damp: 14 }, // E2 power chord staccato
      { freqs: [82.41, 123.47], dur: 0.14, gap: 0.28, damp: 15 },
      { freqs: [98.0, 146.83], dur: 0.16, gap: 0.12, damp: 12 }, // G2 chug
      { freqs: [82.41, 123.47], dur: 0.13, gap: 0.55, damp: 16 }, // Long rest so gate clamps!
      { freqs: [87.31, 130.81], dur: 0.22, gap: 0.12, damp: 9 },
      { freqs: [82.41, 123.47], dur: 0.14, gap: 0.85, damp: 15 }, // Extended silence gap
    ],
    'blues-lick': [
      { freqs: [110.0], dur: 0.38, gap: 0.08, damp: 4.2 }, // A2
      { freqs: [130.81], dur: 0.32, gap: 0.08, damp: 4.5 }, // C3
      { freqs: [146.83], dur: 0.45, gap: 0.12, damp: 3.8 }, // D3
      { freqs: [164.81], dur: 0.85, gap: 0.75, damp: 2.2 }, // E3 sustained vibrato-like decay into silence
      { freqs: [146.83], dur: 0.30, gap: 0.06, damp: 4.5 },
      { freqs: [110.0], dur: 0.90, gap: 0.95, damp: 2.0 },
    ],
    'sustained-chord': [
      { freqs: [110.0, 164.81, 220.0, 277.18], dur: 2.2, gap: 1.25, damp: 1.45 }, // A major chord ring-out
      { freqs: [98.0, 146.83, 196.0, 246.94], dur: 2.0, gap: 1.25, damp: 1.55 }, // G major chord ring-out
    ],
  };

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.outputNode = ctx.createGain();
    this.outputNode.gain.value = 0.85;

    this.noiseGainNode = ctx.createGain();
    this.noiseGainNode.gain.value = this.dbToGain(this.noiseFloorDb);
    this.noiseGainNode.connect(this.outputNode);
  }

  public getOutputNode(): AudioNode {
    return this.outputNode;
  }

  public setPattern(pattern: RiffPattern): void {
    this.pattern = pattern;
    this.stepIndex = 0;
  }

  public setNoiseFloorDb(db: number): void {
    this.noiseFloorDb = db;
    this.noiseGainNode.gain.setTargetAtTime(
      this.dbToGain(db),
      this.ctx.currentTime,
      0.02
    );
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;

    // 60Hz + 120Hz single-coil pickup electromagnetic hum
    this.humOsc60 = this.ctx.createOscillator();
    this.humOsc60.type = 'sine';
    this.humOsc60.frequency.value = 60;
    const hum60Gain = this.ctx.createGain();
    hum60Gain.gain.value = 0.52;
    this.humOsc60.connect(hum60Gain);
    hum60Gain.connect(this.noiseGainNode);
    this.humOsc60.start();

    this.humOsc120 = this.ctx.createOscillator();
    this.humOsc120.type = 'triangle';
    this.humOsc120.frequency.value = 120;
    const hum120Gain = this.ctx.createGain();
    hum120Gain.gain.value = 0.24;
    this.humOsc120.connect(hum120Gain);
    hum120Gain.connect(this.noiseGainNode);
    this.humOsc120.start();

    // Broadband pickup/cable thermal hiss loop
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }
    this.hissNode = this.ctx.createBufferSource();
    this.hissNode.buffer = noiseBuffer;
    this.hissNode.loop = true;
    this.hissNode.connect(this.noiseGainNode);
    this.hissNode.start();

    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.schedulerId = window.setInterval(() => this.scheduleNotes(), 40);
  }

  public stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;

    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }

    try {
      this.humOsc60?.stop();
      this.humOsc120?.stop();
      this.hissNode?.stop();
    } catch {
      // ignore if already stopped
    }
    this.humOsc60?.disconnect();
    this.humOsc120?.disconnect();
    this.hissNode?.disconnect();
    this.humOsc60 = null;
    this.humOsc120 = null;
    this.hissNode = null;
  }

  public triggerManualPluck(): void {
    if (!this.isRunning) return;
    const now = this.ctx.currentTime;
    this.triggerGuitarNote([110, 164.81, 220], now, 1.4, 2.1);
  }

  private scheduleNotes(): void {
    if (!this.isRunning || this.pattern === 'idle-hum') return;

    const seq = this.patterns[this.pattern];
    const lookahead = 0.14;

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      const step = seq[this.stepIndex % seq.length];
      this.triggerGuitarNote(step.freqs, this.nextNoteTime, step.dur, step.damp);
      this.nextNoteTime += step.dur + step.gap;
      this.stepIndex = (this.stepIndex + 1) % seq.length;
    }
  }

  private triggerGuitarNote(
    freqs: number[],
    startTime: number,
    duration: number,
    dampRate: number
  ): void {
    const noteBus = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, startTime);
    filter.frequency.exponentialRampToValueAtTime(680, startTime + Math.max(0.08, duration));
    filter.Q.value = 1.6;

    const peakAmp = 0.42 / Math.sqrt(freqs.length);
    noteBus.gain.setValueAtTime(0.0001, startTime);
    noteBus.gain.linearRampToValueAtTime(peakAmp, startTime + 0.004);
    noteBus.gain.setTargetAtTime(0.0001, startTime + 0.01, 1 / dampRate);

    filter.connect(noteBus);
    noteBus.connect(this.outputNode);

    const oscs: OscillatorNode[] = [];
    for (const freq of freqs) {
      // Fundamental + rich magnetic pickup harmonic content
      const oscMain = this.ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscMain.frequency.setValueAtTime(freq, startTime);

      const oscSub = this.ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.setValueAtTime(freq * 1.002, startTime); // subtle string chorus

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.65;

      oscMain.connect(filter);
      oscSub.connect(subGain);
      subGain.connect(filter);

      oscMain.start(startTime);
      oscSub.start(startTime);
      const stopAt = startTime + duration + 0.35;
      oscMain.stop(stopAt);
      oscSub.stop(stopAt);
      oscs.push(oscMain, oscSub);
    }

    // Subtle pick-attack transient burst
    const transientLen = Math.floor(this.ctx.sampleRate * 0.012);
    const tBuf = this.ctx.createBuffer(1, transientLen, this.ctx.sampleRate);
    const tData = tBuf.getChannelData(0);
    for (let i = 0; i < transientLen; i++) {
      tData[i] = (Math.random() * 2 - 1) * (1 - i / transientLen) * 0.45;
    }
    const tSrc = this.ctx.createBufferSource();
    tSrc.buffer = tBuf;
    tSrc.connect(filter);
    tSrc.start(startTime);
  }

  private dbToGain(db: number): number {
    return Math.pow(10, db / 20);
  }
}
