export interface BossReverbParams {
  bypassed: boolean;
  /** Reverb wet level mix (0..1) */
  level: number;
  /** Reverb decay time (0..1) */
  time: number;
}

export const DEFAULT_BOSS_REVERB_PARAMS: BossReverbParams = {
  bypassed: true,
  level: 0.38,
  time: 0.48,
};

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function sanitizeBossReverbParams(
  raw: unknown,
  fallback: BossReverbParams = DEFAULT_BOSS_REVERB_PARAMS
): BossReverbParams {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    bypassed: typeof src.bypassed === 'boolean' ? src.bypassed : fallback.bypassed,
    level: clamp01(src.level, fallback.level),
    time: clamp01(src.time, fallback.time),
  };
}
