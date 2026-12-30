import type { PhDoomTelemetry } from '../pedals/phdoom/types';

export type { PedalId } from '../pedals/shared/pedalContract';
export type { CMoneyParams, TunerSnapshot } from '../pedals/cmoney/types';
export type { Mxr109Params } from '../pedals/mxr109/types';
export type {
  PhDoomKeyQuality,
  PhDoomKeyRoot,
  PhDoomParams,
  PhDoomScaleMode,
  PhDoomTelemetry,
  PhDoomVoicing,
} from '../pedals/phdoom/types';
export type {
  VitaminDBand,
  VitaminDDirection,
  VitaminDParams,
  VitaminDRange,
  VitaminDResponse,
} from '../pedals/vitamind/types';
export type { BossMt2Params } from '../pedals/bossmt2/types';
export type { BossChorusParams } from '../pedals/bosschorus/types';
export type { BossDelayParams } from '../pedals/bossdelay/types';
export type { BossReverbParams } from '../pedals/bossreverb/types';

export type InputSourceMode = 'simulator' | 'uploaded' | 'live';

export type LiveInputChannel = 'ch1' | 'ch2' | 'sum';

export type EffectsLoopMode = 'bypass' | 'crunch-hum' | 'high-gain';

export type RiffPattern = 'djent-chug' | 'blues-lick' | 'sustained-chord' | 'idle-hum';

export type PipelineStageId =
  | 'input'
  | 'sidechain'
  | 'fx-loop'
  | 'jfet-gate'
  | 'output';

export interface SilencerParams {
  /** Maximum attenuation when gate closes in dB (-70 to 0) */
  reductionDb: number;
  /** True-bypass switch state (true = pedal bypassed / LED off) */
  bypassed: boolean;
}

export type PedalPlacement = 'front' | 'after';

export type AmpChannel = 1 | 2;

export interface AmpChannelSettings {
  gain: number;   // 0 to 10
  low: number;    // 0 to 10
  mid: number;    // 0 to 10
  high: number;   // 0 to 10
  volume: number; // 0 to 10
}

export interface Amp4140Params {
  powerOn: boolean;
  activeChannel: AmpChannel;
  channels: Record<AmpChannel, AmpChannelSettings>;
  masterVolume: number; // 0 to 10 (post-channel master for both channels)
  presence: number;     // 0 to 10
  resonance: number;    // 0 to 10
}

export type SlimeDMode = 'flanger' | 'doubler';
export type SlimeDWaveform = 'sine' | 'triangle';

export interface SlimeDParams {
  /** Main front-panel POWER toggle */
  powerOn: boolean;
  /** Front-panel ACTIVE / BYPASS toggle (true = effect bypassed, 40W power amp still passes clean signal) */
  bypassed: boolean;
  /** SWEEP mode toggle: FLANGER (short jet comb) vs DOUBLER (studio stereo double-track) */
  mode: SlimeDMode;
  /** MANUAL delay center offset (0 = MAX delay .. 1 = MIN delay, matching hardware silkscreen) */
  manual: number;
  /** SWEEP WIDTH depth (0..1 -> 0%..100%) */
  width: number;
  /** SWEEP SPEED LFO rate (0..1 -> 0.1 Hz .. 20 Hz) */
  speed: number;
  /** MIX blend (0 = DRY .. 1 = DELAY) */
  mix: number;
  /** INVERT phase polarity toggle on delayed wet path */
  invert: boolean;
  /** REGEN feedback amount (0..1 -> 0%..100%) */
  regen: number;
  /** LFO waveform toggle (sine vs triangle) */
  waveform: SlimeDWaveform;
  /** Rear-panel 40W RMS Power Amp enable switch */
  powerAmpOn: boolean;
  /** Rear-panel 40W RMS Power Amp output level (0..1) */
  powerAmpLevel: number;
}

export interface UploadedRiffState {
  fileName: string | null;
  durationSec: number;
  playing: boolean;
  loop: boolean;
  currentTimeSec: number;
  error: string | null;
}

export type Sm57IrPosition =
  | 'mesa-pos1'
  | 'center'
  | 'off-3cm'
  | 'off-5cm'
  | 'off-8cm'
  | 'axis-blend';

export type CabSpeakerSlotId = 'tl' | 'tr' | 'bl' | 'br';

export type CabSpeakerModel = 'v30' | 'jaguar';

export interface ShureSm57Params {
  enabled: boolean;
  /** Selected SM57 IR capture position or continuous cap-to-edge morph */
  irPosition: Sm57IrPosition;
  /** Close SM57 output mix level (0..1) */
  level: number;
  /** Normalized X/Y position on the 4x12 front baffle (0..1) */
  posX: number;
  posY: number;
  /** Cap-to-edge offset (0 = center cap, 1 = cone edge) */
  axis: number;
  /** Distance from grille cloth (0 = flush 0.5", 1 = 6.0") */
  distance: number;
  /** Cabinet stereo pan (-1 = full Left, 0 = Center, +1 = full Right) */
  pan?: number;
}

export type Lct240PolarPattern = 'cardioid' | 'wide-cardioid' | 'omni';

export interface LewittLct240Params {
  enabled: boolean;
  /** Room microphone mix level (0..1) */
  mix: number;
  /** Distance from cabinets in feet (2 to 24 ft) */
  distanceFt: number;
  /** Simulated studio room floor area in square feet (90 to 130 sq ft) */
  roomSizeSqFt: number;
  /** Polar pattern controlling room ambience vs direct focus */
  polarPattern: Lct240PolarPattern;
  /** Normalized room stage X position (0 = close 2 ft, 1 = far 24 ft) */
  posX: number;
  /** Normalized room stage Y height (0.15 = high / airy, 0.85 = low / warm floor bounce) */
  posY: number;
  /** Lateral room position (-1 = left toward Cab 1 / The Silencer, 0 = centered between both cabs, +1 = right toward Cab 2 / SlimeD) */
  lateral?: number;
}

export interface PipelineConfig {
  inputSource: InputSourceMode;
  inputGainDb: number;
  outputGainDb: number;
  loopMode: EffectsLoopMode;
  loopDrive: number; // 0 to 1
  pickupNoiseFloorDb: number; // -85 to -32 dB (for simulator pickup hum)
  riffPattern: RiffPattern;
  monitorEnabled: boolean;
}

export interface AudioDeviceInfo {
  deviceId: string;
  label: string;
  groupId?: string;
  isDefault?: boolean;
}

export interface LatencyMetrics {
  sampleRate: number;
  oversamplingFactor: number;
  quantumSize: number;
  inputLatencyMs: number;
  baseLatencyMs: number;
  outputLatencyMs: number;
  totalLatencyMs: number;
  contextState: AudioContextState | 'uninitialized';
}

export interface TelemetrySnapshot {
  prePeakDb: number;
  postPeakDb: number;
  sidechainDb: number;
  gainReductionDb: number;
  gateState: 'open' | 'closing' | 'closed' | 'bypassed';
  waveformPre: Float32Array;
  waveformPost: Float32Array;
  phDoom?: PhDoomTelemetry;
  vitaminDEnv?: number;
  vitaminDOverload?: number;
}
