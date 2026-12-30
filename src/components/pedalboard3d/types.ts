import type * as THREE from 'three';
import type {
  Amp4140Params,
  BossChorusParams,
  BossDelayParams,
  BossMt2Params,
  BossReverbParams,
  CMoneyParams,
  LewittLct240Params,
  Mxr109Params,
  PedalId,
  PhDoomKeyRoot,
  PhDoomParams,
  PhDoomTelemetry,
  ShureSm57Params,
  SlimeDParams,
  TunerSnapshot,
  VitaminDParams,
} from '../../audio/types';

export interface BoardSlot3D {
  row: 0 | 1;
  col: number;
}

export type ActiveMicId = 'sm57' | 'lct440' | 'lct240';

export type CameraPresetId =
  | 'studio'
  | 'stage'
  | 'amp'
  | 'slimed'
  | 'cab'
  | 'cab2'
  | 'mic'
  | 'overhead'
  | 'hero'
  | 'focus';

export interface Pedalboard3DState {
  cmoneyParams: CMoneyParams;
  mxr109Params: Mxr109Params;
  phDoomParams: PhDoomParams;
  phDoomTelemetry: PhDoomTelemetry;
  vitaminDParams: VitaminDParams;
  vitaminDEnv: number;
  vitaminDOverload: number;
  bossMt2Params: BossMt2Params;
  bossChorusParams: BossChorusParams;
  bossDelayParams: BossDelayParams;
  bossReverbParams: BossReverbParams;
  tunerSnapshot: TunerSnapshot;
  audioRunning: boolean;
  cmoneySlot: BoardSlot3D;
  mxr109Slot: BoardSlot3D;
  phDoomSlot: BoardSlot3D;
  vitaminDSlot: BoardSlot3D;
  bossMt2Slot: BoardSlot3D;
  bossChorusSlot: BoardSlot3D;
  bossDelaySlot: BoardSlot3D;
  bossReverbSlot: BoardSlot3D;
  selectedPedal: PedalId;
  // Unified 3D Studio Twin-Stack Amp Heads (The Silencer + SlimeD) & Cabinet Microphones state
  ampParams: Amp4140Params;
  slimeDParams: SlimeDParams;
  sm57Params: ShureSm57Params;
  lct440Params: ShureSm57Params;
  roomMicParams: LewittLct240Params;
  cameraPreset?: CameraPresetId;
  cameraPresetTrigger?: number;
}

export interface Pedalboard3DCallbacks {
  onSelectPedal: (pedal: PedalId) => void;
  onRequestExpand: (pedal: PedalId) => void;
  onMovePedal: (pedal: PedalId, slot: BoardSlot3D) => void;
  onTogglePedalPlacement: (pedal: PedalId) => void;
  onChangeCMoneyParams: (next: Partial<CMoneyParams>) => void;
  onChangeMxr109Params: (next: Partial<Mxr109Params>) => void;
  onChangePhDoomParams: (next: Partial<PhDoomParams>) => void;
  onChangeVitaminDParams: (next: Partial<VitaminDParams>) => void;
  onChangeBossMt2Params: (next: Partial<BossMt2Params>) => void;
  onChangeBossChorusParams: (next: Partial<BossChorusParams>) => void;
  onChangeBossDelayParams: (next: Partial<BossDelayParams>) => void;
  onChangeBossReverbParams: (next: Partial<BossReverbParams>) => void;
  onTogglePhDoomMode: () => void;
  onChangeAmp: (next: Amp4140Params) => void;
  onChangeSlimeD: (next: Partial<SlimeDParams>) => void;
  onChangeSm57: (next: Partial<ShureSm57Params>) => void;
  onChangeLct440: (next: Partial<ShureSm57Params>) => void;
  onChangeRoomMic: (next: Partial<LewittLct240Params>) => void;
  onEqDetentClick?: () => void;
  onCameraPresetChange?: (preset: CameraPresetId) => void;
}

export type Pedalboard3DProps = Pedalboard3DState & Pedalboard3DCallbacks;

export type HitTarget =
  | {
      kind: 'stomp';
      pedalId: PedalId;
      switchId?: 'bypass' | 'mode';
      label: string;
    }
  | {
      kind: 'knob';
      pedalId: PedalId;
      paramKey: string;
      label: string;
      isSelector?: boolean;
      defaultNorm: number;
    }
  | {
      kind: 'slider';
      pedalId: 'mxr109';
      bandKey: 'band100' | 'band200' | 'band400' | 'band800' | 'band1k6' | 'band3k2';
      label: string;
    }
  | {
      kind: 'toggle';
      pedalId: PedalId;
      toggleKey: string;
      label: string;
    }
  | {
      kind: 'button';
      pedalId: PedalId;
      buttonKey: string;
      keyRoot?: PhDoomKeyRoot;
      label: string;
    }
  | {
      kind: 'pedal';
      pedalId: PedalId;
      label: string;
    }
  | {
      kind: 'slot';
      row: 0 | 1;
      col: number;
      label: string;
    }
  | {
      kind: 'ampKnob';
      channel: 1 | 2 | 'master';
      paramKey: 'gain' | 'low' | 'mid' | 'high' | 'volume' | 'masterVolume';
      label: string;
      defaultVal: number;
    }
  | {
      kind: 'ampPower';
      label: string;
    }
  | {
      kind: 'ampChannel';
      label: string;
    }
  | {
      kind: 'ampBody';
      label: string;
    }
  | {
      kind: 'slimeDKnob';
      paramKey: 'manual' | 'width' | 'speed' | 'mix' | 'regen' | 'powerAmpLevel';
      label: string;
      defaultNorm: number;
    }
  | {
      kind: 'slimeDToggle';
      toggleKey: 'powerOn' | 'mode' | 'invert' | 'waveform' | 'bypassed' | 'powerAmpOn';
      label: string;
    }
  | {
      kind: 'slimeDBody';
      label: string;
    }
  | {
      kind: 'cabBody';
      cabIndex: 1 | 2;
      label: string;
    }
  | {
      kind: 'mic';
      micId: ActiveMicId;
      label: string;
    };

export interface CrystalJewelHandle {
  domeMat: THREE.MeshPhysicalMaterial;
  coreMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  baseColor: THREE.Color;
  offColor: THREE.Color;
  setLit: (lit: boolean, boost?: number) => void;
}

export interface StompHandle {
  plunger: THREE.Object3D;
  restY: number;
  pressDepth: number;
  pressAmount: number;
  triggerPress: () => void;
}

export interface PedalModelHandle {
  id: PedalId;
  colSpan: 1 | 2;
  width: number;
  depth: number;
  height: number;
  jackOffsetZ: number;
  group: THREE.Group;
  selectionRing: THREE.LineLoop;
  interactiveMeshes: THREE.Object3D[];
  stompHandles: Record<string, StompHandle>;
  syncState: (state: Pedalboard3DState) => void;
  tick: (dt: number) => boolean;
  dispose: () => void;
}

export const PEDAL_LABELS: Record<PedalId, string> = {
  cmoney: 'CMoney Tuner',
  mxr109: 'DimeD 6-Band EQ',
  phdoom: 'Ph. DooM',
  vitamind: 'Vitamin D',
  bossmt2: 'Chuginn',
  bosschorus: 'MistresS',
  bossdelay: 'Digital Delay',
  bossreverb: 'Reverb',
};

export const MIC_LABELS: Record<ActiveMicId, string> = {
  sm57: 'Shure SM57 (Cab 2 · V30)',
  lct440: 'Lewitt LCT 440 (Cab 1 · Jaguar)',
  lct240: 'Lewitt LCT 240 (Room)',
};

export const PEDAL_COL_SPAN: Record<PedalId, 1 | 2> = {
  cmoney: 1,
  mxr109: 1,
  phdoom: 2,
  vitamind: 2,
  bossmt2: 1,
  bosschorus: 2,
  bossdelay: 1,
  bossreverb: 1,
};

/** Board & Unified Studio spatial constants in Three.js world units (1 unit ≈ 10 cm) */
export const BOARD_COLS = 8;
export const SLOT_W = 1.48;
export const ROW_Z: Record<0 | 1, number> = {
  0: -1.22,
  1: 1.22,
};
export const BOARD_W = 12.65;
export const BOARD_D = 5.15;
export const RAIL_TOP_Y = 0.24;
export const BOARD_TILT_RAD = 0.135;
export const BOARD_WORLD_Z = 3.55;

/** Twin 4x12 Cabinets positioned on opposite sides of the studio room for zero mic bleed */
export const CAB1_X = -12.4;
export const CAB2_X = 12.4;
export const CAB_CENTER_Z = -5.45;
export const CAB_W = 8.4;
export const CAB_H = 8.4;
export const CAB_D = 3.8;
export const CAB_CASTER_H = 0.48;
export const CAB_FRONT_Z = CAB_CENTER_Z + CAB_D / 2; // -3.55
export const CAB_TOP_Y = CAB_CASTER_H + CAB_H; // 8.88

/** The Silencer Tube Amp Head sitting squarely on Cabinet 1 (Left) */
export const HEAD_W = 8.2;
export const HEAD_H = 2.82;
export const HEAD_D = 3.1;
export const HEAD_FEET_H = 0.12;
export const HEAD_CENTER_X = CAB1_X;
export const HEAD_CENTER_Z = CAB_CENTER_Z - 0.15; // -5.6
export const HEAD_FRONT_Z = HEAD_CENTER_Z + HEAD_D / 2; // -4.05
export const HEAD_CENTER_Y = CAB_TOP_Y + HEAD_FEET_H + HEAD_H / 2; // 10.41

/** SlimeD Flanger/Doubler + 40W Power Amplifier sitting squarely on Cabinet 2 (Right) */
export const SLIMED_W = 5.85;
export const SLIMED_H = 1.62;
export const SLIMED_D = 2.68;
export const SLIMED_FEET_H = 0.2;
export const SLIMED_CENTER_X = CAB2_X;
export const SLIMED_CENTER_Z = CAB_CENTER_Z + 0.12; // -5.33
export const SLIMED_FRONT_Z = SLIMED_CENTER_Z + SLIMED_D / 2; // -3.99
export const SLIMED_CENTER_Y = CAB_TOP_Y + SLIMED_FEET_H + SLIMED_H / 2; // 9.89

export function getSlotLocalPosition(slot: BoardSlot3D, colSpan: 1 | 2 = 1): { x: number; z: number } {
  const x = (-((BOARD_COLS - 1) / 2) + slot.col + (colSpan - 1) * 0.5) * SLOT_W;
  return { x, z: ROW_Z[slot.row] };
}
