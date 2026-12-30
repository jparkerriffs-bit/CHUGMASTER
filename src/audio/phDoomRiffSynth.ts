import type { PhDoomKeyQuality, PhDoomKeyRoot, PhDoomScaleMode } from './types';

interface RiffStep {
  /** Semitone offset relative to root MIDI note */
  semi: number;
  /** Duration in 16th-note steps */
  steps: number;
  /** Note sustain ratio (0..1) */
  sustain: number;
  /** Pick velocity accent */
  accent: number;
}

const KEY_ROOT_MIDI: Record<PhDoomKeyRoot, number> = {
  C: 48, // C3
  D: 50, // D3
  E: 52, // E3
  F: 53, // F3
  G: 55, // G3
  A: 45, // A2
  B: 47, // B2
};

// Expressive lead phrases in semitones relative to root (designed for crisp monophonic YIN tracking)
const MAJOR_RIFF: ReadonlyArray<RiffStep> = [
  { semi: 0, steps: 4, sustain: 0.9, accent: 1.0 },
  { semi: 4, steps: 2, sustain: 0.85, accent: 0.9 },
  { semi: 7, steps: 2, sustain: 0.85, accent: 0.94 },
  { semi: 9, steps: 4, sustain: 0.92, accent: 1.0 },
  { semi: 11, steps: 2, sustain: 0.86, accent: 0.92 },
  { semi: 12, steps: 4, sustain: 0.94, accent: 1.0 },
  { semi: 9, steps: 2, sustain: 0.88, accent: 0.9 },
  { semi: 7, steps: 2, sustain: 0.88, accent: 0.9 },
  { semi: 5, steps: 4, sustain: 0.92, accent: 0.95 },
  { semi: 4, steps: 2, sustain: 0.86, accent: 0.88 },
  { semi: 2, steps: 2, sustain: 0.86, accent: 0.88 },
  { semi: 0, steps: 4, sustain: 0.94, accent: 0.98 },
];

const NATURAL_MINOR_RIFF: ReadonlyArray<RiffStep> = [
  { semi: 0, steps: 4, sustain: 0.9, accent: 1.0 },
  { semi: 3, steps: 2, sustain: 0.85, accent: 0.9 },
  { semi: 5, steps: 2, sustain: 0.85, accent: 0.92 },
  { semi: 7, steps: 4, sustain: 0.92, accent: 1.0 },
  { semi: 8, steps: 2, sustain: 0.85, accent: 0.9 },
  { semi: 7, steps: 2, sustain: 0.85, accent: 0.88 },
  { semi: 10, steps: 4, sustain: 0.92, accent: 0.96 },
  { semi: 7, steps: 2, sustain: 0.88, accent: 0.9 },
  { semi: 5, steps: 2, sustain: 0.88, accent: 0.9 },
  { semi: 3, steps: 4, sustain: 0.92, accent: 0.95 },
  { semi: 2, steps: 2, sustain: 0.86, accent: 0.88 },
  { semi: 0, steps: 2, sustain: 0.9, accent: 0.96 },
];

const HARMONIC_MINOR_RIFF: ReadonlyArray<RiffStep> = [
  { semi: 0, steps: 4, sustain: 0.92, accent: 1.0 },
  { semi: 3, steps: 2, sustain: 0.86, accent: 0.9 },
  { semi: 7, steps: 4, sustain: 0.94, accent: 1.0 },
  { semi: 8, steps: 2, sustain: 0.88, accent: 0.92 },
  { semi: 7, steps: 4, sustain: 0.94, accent: 0.98 },
  { semi: 11, steps: 4, sustain: 0.94, accent: 1.0 },
  { semi: 12, steps: 4, sustain: 0.94, accent: 1.0 },
  { semi: 8, steps: 2, sustain: 0.86, accent: 0.9 },
  { semi: 7, steps: 2, sustain: 0.88, accent: 0.95 },
  { semi: 5, steps: 2, sustain: 0.86, accent: 0.88 },
  { semi: 3, steps: 2, sustain: 0.88, accent: 0.9 },
  { semi: 2, steps: 2, sustain: 0.88, accent: 0.9 },
  { semi: 7, steps: 4, sustain: 0.94, accent: 1.0 },
  { semi: 0, steps: 4, sustain: 0.95, accent: 1.0 },
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Clean monophonic electric-guitar test riff synthesizer supporting all 7 root keys (C..B)
 * in Major, Natural Minor, and Harmonic Minor, triggered by Ph. DooM's right MODE footswitch.
 */
export class PhDoomTestRiffSynth {
  private ctx: AudioContext;
  private outputNode: GainNode;
  private pickupBodyFilter: BiquadFilterNode;
  private noiseBuffer: AudioBuffer;
  private keyRoot: PhDoomKeyRoot = 'D';
  private keyQuality: PhDoomKeyQuality = 'minor';
  private scaleMode: PhDoomScaleMode = 'harmonic';
  private running = false;
  private stepIdx = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private activeNodes: Array<{ stop: (t?: number) => void; disconnect: () => void }> = [];

  constructor(ctx: AudioContext) {
    this.ctx = ctx;

    this.pickupBodyFilter = ctx.createBiquadFilter();
    this.pickupBodyFilter.type = 'lowpass';
    this.pickupBodyFilter.frequency.value = 3400;
    this.pickupBodyFilter.Q.value = 1.1;

    this.outputNode = ctx.createGain();
    this.outputNode.gain.value = 0.56;

    this.pickupBodyFilter.connect(this.outputNode);

    // Pre-generate short crisp pick-attack transient burst
    const pickLen = Math.max(1, Math.floor(ctx.sampleRate * 0.014));
    this.noiseBuffer = ctx.createBuffer(1, pickLen, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < pickLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / pickLen) * 5.2);
    }
  }

  public getOutputNode(): AudioNode {
    return this.outputNode;
  }

  public setScaleMode(mode: PhDoomScaleMode): void {
    if (this.scaleMode !== mode) {
      this.scaleMode = mode;
      this.stepIdx = 0;
    }
  }

  public setKey(root: PhDoomKeyRoot, quality: PhDoomKeyQuality, mode: PhDoomScaleMode): void {
    if (this.keyRoot !== root || this.keyQuality !== quality || this.scaleMode !== mode) {
      this.keyRoot = root;
      this.keyQuality = quality;
      this.scaleMode = mode;
      this.stepIdx = 0;
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.stepIdx = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.03;

    const schedule = () => {
      if (!this.running) return;
      const lookahead = 0.16;
      const stepSec = 0.165; // ~91 BPM gothic doom tempo (clear, articulate YIN note tracking)

      while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
        const seq =
          this.keyQuality === 'major'
            ? MAJOR_RIFF
            : this.scaleMode === 'harmonic'
              ? HARMONIC_MINOR_RIFF
              : NATURAL_MINOR_RIFF;
        const step = seq[this.stepIdx % seq.length];
        const rootMidi = KEY_ROOT_MIDI[this.keyRoot] ?? 50;
        const durSec = step.steps * stepSec;
        this.triggerGuitarNote(
          this.nextNoteTime,
          midiToHz(rootMidi + step.semi),
          durSec * step.sustain,
          step.accent
        );
        this.nextNoteTime += durSec;
        this.stepIdx = (this.stepIdx + 1) % seq.length;
      }
    };

    schedule();
    this.timerId = window.setInterval(schedule, 45);
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    const now = this.ctx.currentTime;
    for (const node of this.activeNodes) {
      try {
        node.stop(now);
        node.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
  }

  private triggerGuitarNote(startTime: number, freqHz: number, durSec: number, accent: number): void {
    const ctx = this.ctx;

    // Clean bridge-humbucker string model: strong fundamental (for rock-solid YIN tracking) + rich 2nd/3rd harmonics
    const oscFund = ctx.createOscillator();
    oscFund.type = 'triangle';
    oscFund.frequency.setValueAtTime(freqHz, startTime);

    const oscBody = ctx.createOscillator();
    oscBody.type = 'sawtooth';
    oscBody.frequency.setValueAtTime(freqHz, startTime);

    const fundGain = ctx.createGain();
    fundGain.gain.value = 0.72;

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.32;

    // Dynamic string brightness pluck envelope (bright pick attack decaying to warm sustain)
    const pluckLpf = ctx.createBiquadFilter();
    pluckLpf.type = 'lowpass';
    pluckLpf.Q.value = 1.4;
    pluckLpf.frequency.setValueAtTime(Math.min(5200, freqHz * 14), startTime);
    pluckLpf.frequency.exponentialRampToValueAtTime(
      Math.max(750, freqHz * 3.8),
      startTime + Math.min(0.24, durSec * 0.65)
    );

    const ampEnv = ctx.createGain();
    const peak = 0.78 * accent;
    const endTime = startTime + durSec;
    ampEnv.gain.setValueAtTime(0.0001, startTime);
    ampEnv.gain.linearRampToValueAtTime(peak, startTime + 0.006);
    ampEnv.gain.exponentialRampToValueAtTime(peak * 0.56, startTime + Math.min(0.14, durSec * 0.45));
    ampEnv.gain.setValueAtTime(peak * 0.52, Math.max(startTime + 0.02, endTime - 0.03));
    ampEnv.gain.exponentialRampToValueAtTime(0.0001, endTime + 0.02);

    // Subtle plectrum pick transient
    const pickSrc = ctx.createBufferSource();
    pickSrc.buffer = this.noiseBuffer;
    const pickBpf = ctx.createBiquadFilter();
    pickBpf.type = 'bandpass';
    pickBpf.frequency.value = 2600;
    pickBpf.Q.value = 1.4;
    const pickGain = ctx.createGain();
    pickGain.gain.value = 0.24 * accent;

    oscFund.connect(fundGain);
    oscBody.connect(bodyGain);
    fundGain.connect(pluckLpf);
    bodyGain.connect(pluckLpf);
    pluckLpf.connect(ampEnv);
    ampEnv.connect(this.pickupBodyFilter);

    pickSrc.connect(pickBpf);
    pickBpf.connect(pickGain);
    pickGain.connect(this.pickupBodyFilter);

    oscFund.start(startTime);
    oscBody.start(startTime);
    pickSrc.start(startTime);

    const stopAt = endTime + 0.035;
    oscFund.stop(stopAt);
    oscBody.stop(stopAt);
    pickSrc.stop(startTime + 0.02);

    this.activeNodes.push(oscFund, oscBody, pickSrc);
    oscFund.onended = () => {
      this.activeNodes = this.activeNodes.filter(
        (n) => n !== oscFund && n !== oscBody && n !== pickSrc
      );
      try {
        ampEnv.disconnect();
        pickGain.disconnect();
      } catch {
        // ignore
      }
    };
  }
}
