import { asBoolean, clampNumber, isRecord } from '../shared/pedalContract';

export interface CMoneyParams {
  /** When true, tuner turns off (true bypass) while signal keeps playing straight through */
  bypassed: boolean;
  /** Optional silent-tuning mute (only active when tuner is on and mute is engaged) */
  muted: boolean;
  /** Reference pitch for A4 (default 440 Hz) */
  referenceHz: number;
}

export interface TunerSnapshot {
  noteName: string;
  octave: number | null;
  cents: number;
  frequencyHz: number | null;
  inTune: boolean;
  signalActive: boolean;
}

export const DEFAULT_CMONEY_PARAMS: CMoneyParams = {
  bypassed: false,
  muted: false,
  referenceHz: 440,
};

export function sanitizeCMoneyParams(
  raw: unknown,
  fallback: CMoneyParams = DEFAULT_CMONEY_PARAMS
): CMoneyParams {
  const obj = isRecord(raw) ? raw : {};
  return {
    bypassed: asBoolean(obj.bypassed, fallback.bypassed),
    muted: asBoolean(obj.muted, fallback.muted),
    referenceHz: clampNumber(obj.referenceHz, 425, 455, fallback.referenceHz),
  };
}
