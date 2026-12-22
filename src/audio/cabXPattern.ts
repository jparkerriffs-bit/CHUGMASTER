import type { CabSpeakerModel, CabSpeakerSlotId } from './types';

export interface CabSpeakerSlotSpec {
  id: CabSpeakerSlotId;
  shortLabel: string;
  positionLabel: string;
  row: 'top' | 'bottom';
  col: 'left' | 'right';
  model: CabSpeakerModel;
  modelName: string;
  shortModel: string;
  specsLine: string;
  voicingSummary: string;
  /** Normalized baffle coordinates (0..1) */
  x: number;
  y: number;
}

/**
 * 4x12 X-Pattern Cabinet Layout:
 *   TL: Celestion Vintage 30       |  TR: Randall Jaguar 12" (CFH)
 *   BL: Randall Jaguar 12" (CFH)   |  BR: Celestion Vintage 30
 */
export const CAB_X_PATTERN_SPEAKERS: ReadonlyArray<CabSpeakerSlotSpec> = [
  {
    id: 'tl',
    shortLabel: 'TL',
    positionLabel: 'Top-Left',
    row: 'top',
    col: 'left',
    model: 'v30',
    modelName: 'Celestion Vintage 30',
    shortModel: 'V30',
    specsLine: '12" · 60Wrms · 100 dB · 70–5000 Hz · Fs 75 Hz',
    voicingSummary: 'Forward 2–3 kHz vocal crunch & classic 3D midrange cut',
    x: 0.26,
    y: 0.26,
  },
  {
    id: 'tr',
    shortLabel: 'TR',
    positionLabel: 'Top-Right',
    row: 'top',
    col: 'right',
    model: 'jaguar',
    modelName: 'Randall Jaguar (CFH)',
    shortModel: 'Jaguar',
    specsLine: '12" · 80Wrms · 99.5 dB · 70–5500 Hz · CFH Voicing',
    voicingSummary: 'Cowboys From Hell scoop, tight 112 Hz attack & razor 1.45/3.5 kHz bite',
    x: 0.74,
    y: 0.26,
  },
  {
    id: 'bl',
    shortLabel: 'BL',
    positionLabel: 'Bottom-Left',
    row: 'bottom',
    col: 'left',
    model: 'jaguar',
    modelName: 'Randall Jaguar (CFH)',
    shortModel: 'Jaguar',
    specsLine: '12" · 80Wrms · 99.5 dB · 70–5500 Hz · CFH Voicing',
    voicingSummary: 'Floor-coupled Jaguar punch with scooped CFH grind & razor palm-mute snap',
    x: 0.26,
    y: 0.74,
  },
  {
    id: 'br',
    shortLabel: 'BR',
    positionLabel: 'Bottom-Right',
    row: 'bottom',
    col: 'right',
    model: 'v30',
    modelName: 'Celestion Vintage 30',
    shortModel: 'V30',
    specsLine: '12" · 60Wrms · 100 dB · 70–5000 Hz · Fs 75 Hz',
    voicingSummary: 'Floor-coupled V30 punch with warm lower-row body',
    x: 0.74,
    y: 0.74,
  },
];

export const CAB_SPEAKER_BY_ID: Record<CabSpeakerSlotId, CabSpeakerSlotSpec> = {
  tl: CAB_X_PATTERN_SPEAKERS[0],
  tr: CAB_X_PATTERN_SPEAKERS[1],
  bl: CAB_X_PATTERN_SPEAKERS[2],
  br: CAB_X_PATTERN_SPEAKERS[3],
};

export interface XPatternMicAnalysis {
  nearestSpeaker: CabSpeakerSlotSpec;
  /** 0 = pure Celestion V30, 1 = pure Randall Jaguar (CFH), 0.5 = equal X-pattern blend */
  jaguarWeight: number;
  /** 0 = top row, 1 = bottom row (floor-coupled low-end loading) */
  bottomRowWeight: number;
  /** Cap-to-edge normalized offset from nearest speaker center (0..1) */
  axisFromNearest: number;
  /** True when mic is positioned in the crossover blend zone between V30 and Jaguar */
  isBlendZone: boolean;
}

export function analyzeXPatternMicPosition(posX: number, posY: number): XPatternMicAnalysis {
  let nearest = CAB_X_PATTERN_SPEAKERS[0];
  let nearestDist = Infinity;

  let v30Accum = 0;
  let jaguarAccum = 0;

  for (const spk of CAB_X_PATTERN_SPEAKERS) {
    const d = Math.hypot(posX - spk.x, posY - spk.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = spk;
    }
    // Smooth inverse-distance power weighting: locks cleanly to ~100% over each speaker
    // and blends smoothly to 50/50 across the X-pattern boundary
    const w = 1 / Math.pow(Math.max(0.035, d), 4.2);
    if (spk.model === 'jaguar') {
      jaguarAccum += w;
    } else {
      v30Accum += w;
    }
  }

  const total = v30Accum + jaguarAccum || 1;
  const rawJaguar = jaguarAccum / total;
  // Snap cleanly to 0 or 1 inside each speaker's core cone so dedicated V30/Jaguar captures are pure
  const jaguarWeight = rawJaguar < 0.04 ? 0 : rawJaguar > 0.96 ? 1 : rawJaguar;
  const bottomRowWeight = Math.max(0, Math.min(1, (posY - 0.26) / (0.74 - 0.26)));
  const axisFromNearest = Math.max(0, Math.min(1, Math.round((nearestDist / 0.19) * 100) / 100));
  const isBlendZone = jaguarWeight > 0.22 && jaguarWeight < 0.78;

  return {
    nearestSpeaker: nearest,
    jaguarWeight,
    bottomRowWeight,
    axisFromNearest,
    isBlendZone,
  };
}
