import type { TunerSnapshot } from './types';

const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export const IDLE_TUNER_SNAPSHOT: TunerSnapshot = {
  noteName: '--',
  octave: null,
  cents: 0,
  frequencyHz: null,
  inTune: false,
  signalActive: false,
};

/**
 * YIN-inspired cumulative mean normalized difference pitch detector
 * tuned for electric guitar fundamentals (40 Hz E1/Drop up to ~1200 Hz).
 */
export function detectGuitarPitch(
  buffer: Float32Array,
  sampleRate: number,
  referenceHz = 440
): TunerSnapshot {
  const n = buffer.length;
  let rmsSum = 0;
  for (let i = 0; i < n; i++) {
    rmsSum += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(rmsSum / n);
  if (rms < 0.0045) {
    return IDLE_TUNER_SNAPSHOT;
  }

  const halfN = Math.floor(n / 2);
  const minTau = Math.max(16, Math.floor(sampleRate / 1200));
  const maxTau = Math.min(halfN - 2, Math.floor(sampleRate / 45));
  if (maxTau <= minTau + 4) {
    return IDLE_TUNER_SNAPSHOT;
  }

  const cmndf = new Float32Array(maxTau + 2);
  cmndf[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= maxTau + 1; tau++) {
    let diffSq = 0;
    for (let j = 0; j < halfN; j++) {
      const d = buffer[j] - buffer[j + tau];
      diffSq += d * d;
    }
    runningSum += diffSq;
    cmndf[tau] = runningSum > 0 ? (diffSq * tau) / runningSum : 1;
  }

  // Find first dip below threshold (0.18), or fall back to global minimum
  const threshold = 0.18;
  let bestTau = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (minVal > 0.38 || bestTau <= minTau) {
      return {
        ...IDLE_TUNER_SNAPSHOT,
        signalActive: true,
      };
    }
  }

  // Parabolic interpolation around bestTau for sub-cent precision
  let refinedTau = bestTau;
  if (bestTau > minTau && bestTau < maxTau) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-9) {
      refinedTau = bestTau + (s2 - s0) / denom;
    }
  }

  const frequencyHz = sampleRate / refinedTau;
  if (!Number.isFinite(frequencyHz) || frequencyHz < 42 || frequencyHz > 1250) {
    return {
      ...IDLE_TUNER_SNAPSHOT,
      signalActive: true,
    };
  }

  const midiFloat = 69 + 12 * Math.log2(frequencyHz / referenceHz);
  const nearestMidi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - nearestMidi) * 100);
  const noteIdx = ((nearestMidi % 12) + 12) % 12;
  const octave = Math.floor(nearestMidi / 12) - 1;

  return {
    noteName: NOTE_NAMES[noteIdx],
    octave,
    cents: Math.max(-50, Math.min(50, cents)),
    frequencyHz: Math.round(frequencyHz * 10) / 10,
    inTune: Math.abs(cents) <= 3,
    signalActive: true,
  };
}
