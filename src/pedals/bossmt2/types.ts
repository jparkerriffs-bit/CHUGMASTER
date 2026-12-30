import { asBoolean, clampNumber, isRecord } from '../shared/pedalContract';

export interface BossMt2Params {
  bypassed: boolean;
  /** LEVEL knob (0..1): pedal output volume */
  level: number;
  /** DIST knob (0..1): dual-stage cascaded high-gain saturation */
  dist: number;
}

export const DEFAULT_BOSS_MT2_PARAMS: BossMt2Params = {
  bypassed: true,
  level: 0.54,
  dist: 0.72,
};

export function sanitizeBossMt2Params(
  raw: unknown,
  fallback: BossMt2Params = DEFAULT_BOSS_MT2_PARAMS
): BossMt2Params {
  const src = isRecord(raw) ? raw : {};
  return {
    bypassed: asBoolean(src.bypassed, fallback.bypassed),
    level: clampNumber(src.level, 0, 1, fallback.level),
    dist: clampNumber(src.dist, 0, 1, fallback.dist),
  };
}
