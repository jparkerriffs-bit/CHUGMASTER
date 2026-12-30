import type {
  Amp4140Params,
  BossChorusParams,
  BossDelayParams,
  BossMt2Params,
  BossReverbParams,
  CMoneyParams,
  Mxr109Params,
  PedalId,
  PhDoomParams,
  SilencerParams,
  VitaminDParams,
} from '../audio/types';
import { PEDALBOARD_COLS, type BoardSlot } from '../components/Pedalboard';
import { sanitizeBossChorusParams } from '../pedals/bosschorus';
import { sanitizeBossDelayParams } from '../pedals/bossdelay';
import { sanitizeBossMt2Params } from '../pedals/bossmt2';
import { sanitizeBossReverbParams } from '../pedals/bossreverb';
import { sanitizeCMoneyParams } from '../pedals/cmoney';
import { sanitizeMxr109Params } from '../pedals/mxr109';
import { sanitizePhDoomParams } from '../pedals/phdoom';
import { asBoolean, clampNumber, isRecord } from '../pedals/shared/pedalContract';
import { sanitizeVitaminDParams } from '../pedals/vitamind';

export const PRESET_STORAGE_KEY = 'rig_presets_v1';

export type PedalSlotsMap = Record<PedalId, BoardSlot>;

export interface RigPresetData {
  inputGainDb: number;
  outputGainDb: number;
  hushmoney: SilencerParams;
  cmoney: CMoneyParams;
  mxr109: Mxr109Params;
  phdoom: PhDoomParams;
  vitamind: VitaminDParams;
  bossmt2: BossMt2Params;
  bosschorus: BossChorusParams;
  bossdelay: BossDelayParams;
  bossreverb: BossReverbParams;
  amp: Amp4140Params;
  slots: PedalSlotsMap;
}

export interface RigPreset {
  id: string;
  name: string;
  updatedAt: number;
  data: RigPresetData;
}

function cloneSlot(slot: unknown, fallback: BoardSlot): BoardSlot {
  if (!isRecord(slot)) return { ...fallback };
  const row = slot.row === 1 ? 1 : 0;
  const col =
    typeof slot.col === 'number' &&
    Number.isInteger(slot.col) &&
    slot.col >= 0 &&
    slot.col < PEDALBOARD_COLS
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
    phdoom: { ...data.phdoom },
    vitamind: { ...data.vitamind },
    bossmt2: { ...data.bossmt2 },
    bosschorus: { ...data.bosschorus },
    bossdelay: { ...data.bossdelay },
    bossreverb: { ...data.bossreverb },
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
      phdoom: { ...data.slots.phdoom },
      vitamind: { ...data.slots.vitamind },
      bossmt2: { ...data.slots.bossmt2 },
      bosschorus: { ...data.slots.bosschorus },
      bossdelay: { ...data.slots.bossdelay },
      bossreverb: { ...data.slots.bossreverb },
    },
  };
}

function sanitizePresetData(raw: unknown, defaults: RigPresetData): RigPresetData | null {
  if (!isRecord(raw)) return null;

  const rawHush = isRecord(raw.hushmoney) ? raw.hushmoney : {};
  const rawAmp = isRecord(raw.amp) ? raw.amp : {};
  const rawChannels = isRecord(rawAmp.channels) ? rawAmp.channels : {};
  const rawCh1 = isRecord(rawChannels['1']) ? rawChannels['1'] : {};
  const rawCh2 = isRecord(rawChannels['2']) ? rawChannels['2'] : {};
  const rawSlots = isRecord(raw.slots) ? raw.slots : {};

  const occupied = new Set<string>();
  const isFree = (s: BoardSlot, span: 1 | 2): boolean => {
    if (s.col < 0 || s.col + span > PEDALBOARD_COLS) return false;
    for (let i = 0; i < span; i++) {
      if (occupied.has(`${s.row}:${s.col + i}`)) return false;
    }
    return true;
  };
  const reserve = (s: BoardSlot, span: 1 | 2): BoardSlot => {
    for (let i = 0; i < span; i++) {
      occupied.add(`${s.row}:${s.col + i}`);
    }
    return s;
  };
  const allocateSlot = (rawValue: unknown, fallback: BoardSlot, span: 1 | 2): BoardSlot => {
    const maxCol = PEDALBOARD_COLS - span;
    const requested = cloneSlot(rawValue, fallback);
    const clamped: BoardSlot = { row: requested.row, col: Math.min(maxCol, requested.col) };
    if (isFree(clamped, span)) return reserve(clamped, span);

    const fbClamped: BoardSlot = { row: fallback.row, col: Math.min(maxCol, fallback.col) };
    if (isFree(fbClamped, span)) return reserve(fbClamped, span);

    for (const r of [clamped.row, clamped.row === 0 ? 1 : 0] as const) {
      for (let c = 0; c <= maxCol; c++) {
        const candidate: BoardSlot = { row: r, col: c };
        if (isFree(candidate, span)) return reserve(candidate, span);
      }
    }
    return fbClamped;
  };

  const slots: PedalSlotsMap = {
    cmoney: allocateSlot(rawSlots.cmoney, defaults.slots.cmoney, 1),
    mxr109: allocateSlot(rawSlots.mxr109, defaults.slots.mxr109, 1),
    phdoom: allocateSlot(rawSlots.phdoom, defaults.slots.phdoom, 2),
    vitamind: allocateSlot(rawSlots.vitamind, defaults.slots.vitamind, 2),
    bossmt2: allocateSlot(rawSlots.bossmt2, defaults.slots.bossmt2, 1),
    bosschorus: allocateSlot(rawSlots.bosschorus, defaults.slots.bosschorus, 2),
    bossdelay: allocateSlot(rawSlots.bossdelay, defaults.slots.bossdelay, 1),
    bossreverb: allocateSlot(rawSlots.bossreverb, defaults.slots.bossreverb, 1),
  };

  return {
    inputGainDb: clampNumber(raw.inputGainDb, -12, 12, defaults.inputGainDb),
    outputGainDb: clampNumber(raw.outputGainDb, -12, 12, defaults.outputGainDb),
    hushmoney: {
      reductionDb: clampNumber(rawHush.reductionDb, -70, 0, defaults.hushmoney.reductionDb),
      bypassed: asBoolean(rawHush.bypassed, defaults.hushmoney.bypassed),
    },
    cmoney: sanitizeCMoneyParams(raw.cmoney, defaults.cmoney),
    mxr109: sanitizeMxr109Params(raw.mxr109, defaults.mxr109),
    phdoom: sanitizePhDoomParams(raw.phdoom, defaults.phdoom),
    vitamind: sanitizeVitaminDParams(raw.vitamind, defaults.vitamind),
    bossmt2: sanitizeBossMt2Params(raw.bossmt2, defaults.bossmt2),
    bosschorus: sanitizeBossChorusParams(raw.bosschorus, defaults.bosschorus),
    bossdelay: sanitizeBossDelayParams(raw.bossdelay, defaults.bossdelay),
    bossreverb: sanitizeBossReverbParams(raw.bossreverb, defaults.bossreverb),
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
      if (!isRecord(item)) continue;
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
