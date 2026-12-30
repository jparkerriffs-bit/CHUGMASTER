export interface BossChorusParams {
  bypassed: boolean;
  /** LFO Rate (0..1; below 0.04 freezes sweep into Filter Matrix comb mode, 0.04..1 sweeps 0.08..7.5 Hz) */
  rate: number;
  /** Flanger modulation depth, comb resonance & regeneration (0..1) */
  flangerDepth: number;
  /** Parallel analog chorus modulation depth & blend (0..1) */
  chorusDepth: number;
}

export const DEFAULT_BOSS_CHORUS_PARAMS: BossChorusParams = {
  bypassed: true,
  rate: 0.34,
  flangerDepth: 0.58,
  chorusDepth: 0.52,
};

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function sanitizeBossChorusParams(
  raw: unknown,
  fallback: BossChorusParams = DEFAULT_BOSS_CHORUS_PARAMS
): BossChorusParams {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const legacyDepth =
    typeof src.depth === 'number' && Number.isFinite(src.depth) ? src.depth : undefined;
  return {
    bypassed: typeof src.bypassed === 'boolean' ? src.bypassed : fallback.bypassed,
    rate: clamp01(src.rate, fallback.rate),
    flangerDepth: clamp01(src.flangerDepth ?? legacyDepth, fallback.flangerDepth),
    chorusDepth: clamp01(src.chorusDepth ?? legacyDepth, fallback.chorusDepth),
  };
}
