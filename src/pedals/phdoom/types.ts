import { asBoolean, clampNumber, isRecord } from '../shared/pedalContract';

export type PhDoomKeyRoot = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type PhDoomKeyQuality = 'major' | 'minor';
export type PhDoomScaleMode = 'natural' | 'harmonic';
export type PhDoomVoicing = '+3rd' | '-6th';

export interface PhDoomParams {
  /** Left footswitch (BYPASS): true = bypassed (Red LED off), false = active (Red LED on) */
  bypassed: boolean;
  /** Blue knob (MIX): dry/harmony wet blend (0..1) */
  mix: number;
  /** Yellow knob (TONE): harmony low-pass filter cutoff in Hz (1200..8500) */
  toneHz: number;
  /** Green knob (GLIDE): pitch-shift interval portamento speed (0 = fast snap, 1 = smooth glide) */
  glide: number;
  /** Key root scale selector (C, D, E, F, G, A, B) */
  keyRoot: PhDoomKeyRoot;
  /** Black toggle (MAJ / MIN): Major vs Minor scale quality */
  keyQuality: PhDoomKeyQuality;
  /** Left toggle (NAT / HARM): Natural Minor vs Harmonic Minor */
  scaleMode: PhDoomScaleMode;
  /** Right toggle (+3RD / -6TH): diatonic 3rd above vs diatonic 6th below */
  voicing: PhDoomVoicing;
  /** Right footswitch (MODE): true = built-in test riff synth active (Blue LED on) */
  testRiffMode: boolean;
}

export interface PhDoomTelemetry {
  detectedNote: string;
  harmonyNote: string;
  intervalSemitones: number;
  signalActive: boolean;
  inputLevel: number;
  outputLevel: number;
  waveform: number[];
}

const VALID_PHDOOM_KEYS: ReadonlyArray<PhDoomKeyRoot> = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

export const DEFAULT_PHDOOM_PARAMS: PhDoomParams = {
  bypassed: false,
  mix: 0.52,
  toneHz: 4800,
  glide: 0.22,
  keyRoot: 'D',
  keyQuality: 'minor',
  scaleMode: 'harmonic',
  voicing: '+3rd',
  testRiffMode: false,
};

export function sanitizePhDoomParams(
  raw: unknown,
  fallback: PhDoomParams = DEFAULT_PHDOOM_PARAMS
): PhDoomParams {
  const obj = isRecord(raw) ? raw : {};
  return {
    bypassed: asBoolean(obj.bypassed, fallback.bypassed),
    mix: clampNumber(obj.mix, 0, 1, fallback.mix),
    toneHz: clampNumber(obj.toneHz, 1200, 8500, fallback.toneHz),
    glide: clampNumber(obj.glide, 0, 1, fallback.glide),
    keyRoot:
      typeof obj.keyRoot === 'string' &&
      (VALID_PHDOOM_KEYS as ReadonlyArray<string>).includes(obj.keyRoot)
        ? (obj.keyRoot as PhDoomKeyRoot)
        : fallback.keyRoot,
    keyQuality:
      obj.keyQuality === 'major' || obj.keyQuality === 'minor'
        ? obj.keyQuality
        : fallback.keyQuality,
    scaleMode:
      obj.scaleMode === 'natural' || obj.scaleMode === 'harmonic'
        ? obj.scaleMode
        : fallback.scaleMode,
    voicing:
      obj.voicing === '+3rd' || obj.voicing === '-6th' ? obj.voicing : fallback.voicing,
    testRiffMode: false,
  };
}
