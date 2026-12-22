import type {
  Amp4140Params,
  CMoneyParams,
  Mxr109Params,
  PedalId,
  SilencerParams,
} from '../audio/types';
import type { BoardSlot } from '../components/Pedalboard';

export const PRESET_STORAGE_KEY = 'rig_presets_v1';

export type PedalSlotsMap = Record<PedalId, BoardSlot>;

export interface RigPresetData {
  inputGainDb: number;
  outputGainDb: number;
  hushmoney: SilencerParams;
  cmoney: CMoneyParams;
  mxr109: Mxr109Params;
  amp: Amp4140Params;
  slots: PedalSlotsMap;
}

export interface RigPreset {
  id: string;
  name: string;
  updatedAt: number;
  data: RigPresetData;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function cloneSlot(slot: unknown, fallback: BoardSlot): BoardSlot {
  if (!isObject(slot)) return { ...fallback };
  const row = slot.row === 1 ? 1 : 0;
  const col =
    typeof slot.col === 'number' && Number.isInteger(slot.col) && slot.col >= 0 && slot.col < 6
      ? slot.col
      : fallback.col;
  return { row, col };
}

export function clonePresetData(data: RigPresetData): RigPresetData {
  return {
    inputGainDb: data.inputGainDb,
    outputGainDb: data.outputGainDb,
    hushmoney: { ...data.hushmoney },
    cmoney: { ...data.cmoney },
    mxr109: { ...data.mxr109 },
    amp: {
      powerOn: data.amp.powerOn,
      activeChannel: data.amp.activeChannel,
      channels: {
        1: { ...data.amp.channels[1] },
        2: { ...data.amp.channels[2] },
      },
      masterVolume: data.amp.masterVolume,
      presence: data.amp.presence,
      resonance: data.amp.resonance,
    },
    slots: {
      cmoney: { ...data.slots.cmoney },
      mxr109: { ...data.slots.mxr109 },
    },
  };
}

function sanitizePresetData(raw: unknown, defaults: RigPresetData): RigPresetData | null {
  if (!isObject(raw)) return null;

  const rawHush = isObject(raw.hushmoney) ? raw.hushmoney : {};
  const rawCm = isObject(raw.cmoney) ? raw.cmoney : {};
  const rawMxr = isObject(raw.mxr109) ? raw.mxr109 : {};
  const rawAmp = isObject(raw.amp) ? raw.amp : {};
  const rawChannels = isObject(rawAmp.channels) ? rawAmp.channels : {};
  const rawCh1 = isObject(rawChannels['1']) ? rawChannels['1'] : {};
  const rawCh2 = isObject(rawChannels['2']) ? rawChannels['2'] : {};
  const rawSlots = isObject(raw.slots) ? raw.slots : {};

  const slots: PedalSlotsMap = {
    cmoney: cloneSlot(rawSlots.cmoney, defaults.slots.cmoney),
    mxr109: cloneSlot(rawSlots.mxr109, defaults.slots.mxr109),
  };

  return {
    inputGainDb: clampNumber(raw.inputGainDb, -12, 12, defaults.inputGainDb),
    outputGainDb: clampNumber(raw.outputGainDb, -12, 12, defaults.outputGainDb),
    hushmoney: {
      reductionDb: clampNumber(rawHush.reductionDb, -70, 0, defaults.hushmoney.reductionDb),
      bypassed: asBoolean(rawHush.bypassed, defaults.hushmoney.bypassed),
    },
    cmoney: {
      bypassed: asBoolean(rawCm.bypassed, defaults.cmoney.bypassed),
      muted: asBoolean(rawCm.muted, defaults.cmoney.muted),
      referenceHz: clampNumber(rawCm.referenceHz, 425, 455, defaults.cmoney.referenceHz),
    },
    mxr109: {
      bypassed: asBoolean(rawMxr.bypassed, defaults.mxr109.bypassed),
      band100: clampNumber(rawMxr.band100, -18, 18, defaults.mxr109.band100),
      band200: clampNumber(rawMxr.band200, -18, 18, defaults.mxr109.band200),
      band400: clampNumber(rawMxr.band400, -18, 18, defaults.mxr109.band400),
      band800: clampNumber(rawMxr.band800, -18, 18, defaults.mxr109.band800),
      band1k6: clampNumber(rawMxr.band1k6, -18, 18, defaults.mxr109.band1k6),
      band3k2: clampNumber(rawMxr.band3k2, -18, 18, defaults.mxr109.band3k2),
    },
    amp: {
      powerOn: asBoolean(rawAmp.powerOn, defaults.amp.powerOn),
      activeChannel: rawAmp.activeChannel === 1 ? 1 : 2,
      channels: {
        1: {
          gain: clampNumber(rawCh1.gain, 0, 10, defaults.amp.channels[1].gain),
          low: clampNumber(rawCh1.low, 0, 10, defaults.amp.channels[1].low),
          mid: clampNumber(rawCh1.mid, 0, 10, defaults.amp.channels[1].mid),
          high: clampNumber(rawCh1.high, 0, 10, defaults.amp.channels[1].high),
          volume: clampNumber(rawCh1.volume, 0, 10, defaults.amp.channels[1].volume),
        },
        2: {
          gain: clampNumber(rawCh2.gain, 0, 10, defaults.amp.channels[2].gain),
          low: clampNumber(rawCh2.low, 0, 10, defaults.amp.channels[2].low),
          mid: clampNumber(rawCh2.mid, 0, 10, defaults.amp.channels[2].mid),
          high: clampNumber(rawCh2.high, 0, 10, defaults.amp.channels[2].high),
          volume: clampNumber(rawCh2.volume, 0, 10, defaults.amp.channels[2].volume),
        },
      },
      presence: clampNumber(rawAmp.presence, 0, 10, defaults.amp.presence),
      resonance: clampNumber(rawAmp.resonance, 0, 10, defaults.amp.resonance),
      masterVolume: clampNumber(rawAmp.masterVolume, 0, 10, defaults.amp.masterVolume),
    },
    slots,
  };
}

export function loadPresetsFromStorage(defaults: RigPresetData): RigPreset[] {
  try {
    const raw = window.localStorage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: RigPreset[] = [];
    for (const item of parsed) {
      if (!isObject(item)) continue;
      if (typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const trimmedName = item.name.trim();
      if (!trimmedName) continue;
      const sanitized = sanitizePresetData(item.data, defaults);
      if (!sanitized) continue;

      valid.push({
        id: item.id,
        name: trimmedName,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        data: sanitized,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function writePresetsToStorage(presets: RigPreset[]): boolean {
  try {
    window.localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

export function createPresetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
