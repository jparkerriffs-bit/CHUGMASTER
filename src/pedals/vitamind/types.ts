import { asBoolean, clampNumber, isRecord } from '../shared/pedalContract';

export type VitaminDBand = 'lp' | 'bp' | 'hp' | 'mix';
export type VitaminDRange = 'lo' | 'hi';
export type VitaminDDirection = 'up' | 'down';
export type VitaminDResponse = 'fast' | 'slow';

export interface VitaminDParams {
  /** True-bypass stomp footswitch (true = bypassed, false = active) */
  bypassed: boolean;
  /** GAIN knob (0..1): 150k log preamp sensitivity (and filter drive when BOOST is ON) */
  gain: number;
  /** PEAK knob (0..1): 150k log 2-pole SVF filter resonance / Q */
  peak: number;
  /** MODE 4-way rotary switch: Low-Pass, Band-Pass, High-Pass, or Q-Tron Mix (BP + Dry) */
  band: VitaminDBand;
  /** RANGE toggle switch: LO (0.0040uF) vs HI (0.0018uF) sweep range */
  range: VitaminDRange;
  /** SWEEP toggle switch: UP (22k drive up) vs DOWN (12k drive down) */
  direction: VitaminDDirection;
  /** RESPONSE switch: FAST (stock Q-Tron 220R/47k/4.7uF) vs SLOW (vocal swell) */
  response: VitaminDResponse;
  /** BOOST switch: OFF = unity buffer into SVF; ON = 4558 Gain preamp into SVF */
  boost: boolean;
  /** Output Level trim (0..1, ~0.55 unity gain) */
  output: number;
}

export const DEFAULT_VITAMIND_PARAMS: VitaminDParams = {
  bypassed: true,
  gain: 0.58,
  peak: 0.62,
  band: 'bp',
  range: 'lo',
  direction: 'up',
  response: 'fast',
  boost: false,
  output: 0.55,
};

export function sanitizeVitaminDParams(
  raw: unknown,
  fallback: VitaminDParams = DEFAULT_VITAMIND_PARAMS
): VitaminDParams {
  const obj = isRecord(raw) ? raw : {};
  return {
    bypassed: asBoolean(obj.bypassed, fallback.bypassed),
    gain: clampNumber(obj.gain, 0, 1, fallback.gain),
    peak: clampNumber(obj.peak, 0, 1, fallback.peak),
    band:
      obj.band === 'lp' || obj.band === 'bp' || obj.band === 'hp' || obj.band === 'mix'
        ? obj.band
        : fallback.band,
    range: obj.range === 'lo' || obj.range === 'hi' ? obj.range : fallback.range,
    direction:
      obj.direction === 'up' || obj.direction === 'down' ? obj.direction : fallback.direction,
    response:
      obj.response === 'fast' || obj.response === 'slow' ? obj.response : fallback.response,
    boost: asBoolean(obj.boost, fallback.boost),
    output: clampNumber(obj.output, 0, 1, fallback.output),
  };
}
