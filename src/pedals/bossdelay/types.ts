export interface BossDelayParams {
  bypassed: boolean;
  /** Wet delay repeat level (0..1) */
  level: number;
  /** Delay time (0..1, mapped logarithmically across 40 ms – 800 ms) */
  time: number;
}

export const DEFAULT_BOSS_DELAY_PARAMS: BossDelayParams = {
  bypassed: true,
  level: 0.45,
  time: 0.56,
};

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function sanitizeBossDelayParams(
  raw: unknown,
  fallback: BossDelayParams = DEFAULT_BOSS_DELAY_PARAMS
): BossDelayParams {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    bypassed: typeof src.bypassed === 'boolean' ? src.bypassed : fallback.bypassed,
    level: clamp01(src.level, fallback.level),
    time: clamp01(src.time, fallback.time),
  };
}
