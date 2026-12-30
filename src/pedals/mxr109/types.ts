import { asBoolean, clampNumber, isRecord } from '../shared/pedalContract';

export interface Mxr109Params {
  bypassed: boolean;
  band100: number; // -18 to +18 dB
  band200: number; // -18 to +18 dB
  band400: number; // -18 to +18 dB
  band800: number; // -18 to +18 dB
  band1k6: number; // -18 to +18 dB
  band3k2: number; // -18 to +18 dB
}

export const DEFAULT_MXR109_PARAMS: Mxr109Params = {
  bypassed: false,
  band100: 0,
  band200: 0,
  band400: 0,
  band800: 0,
  band1k6: 0,
  band3k2: 0,
};

export function sanitizeMxr109Params(
  raw: unknown,
  fallback: Mxr109Params = DEFAULT_MXR109_PARAMS
): Mxr109Params {
  const obj = isRecord(raw) ? raw : {};
  return {
    bypassed: asBoolean(obj.bypassed, fallback.bypassed),
    band100: clampNumber(obj.band100, -18, 18, fallback.band100),
    band200: clampNumber(obj.band200, -18, 18, fallback.band200),
    band400: clampNumber(obj.band400, -18, 18, fallback.band400),
    band800: clampNumber(obj.band800, -18, 18, fallback.band800),
    band1k6: clampNumber(obj.band1k6, -18, 18, fallback.band1k6),
    band3k2: clampNumber(obj.band3k2, -18, 18, fallback.band3k2),
  };
}
