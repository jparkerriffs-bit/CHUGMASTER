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

export type PedalId = 'cmoney' | 'mxr109';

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

export interface Mxr109Params {
  bypassed: boolean;
  band100: number;  // -18 to +18 dB
  band200: number;  // -18 to +18 dB
  band400: number;  // -18 to +18 dB
  band800: number;  // -18 to +18 dB
  band1k6: number;  // -18 to +18 dB
  band3k2: number;  // -18 to +18 dB
}

export interface CMoneyParams {
  /** When true, tuner turns off (true bypass) while signal keeps playing straight through */
  bypassed: boolean;
  /** Optional silent-tuning mute (only active when tuner is on and mute is engaged) */
  muted: boolean;
  /** Reference pitch for A4 (default 440 Hz) */
  referenceHz: number;
}

export interface TunerSnapshot {
  noteName: string;
  octave: number | null;
  cents: number;
  frequencyHz: number | null;
  inTune: boolean;
  signalActive: boolean;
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
}

export type Lct240PolarPattern = 'cardioid' | 'wide-cardioid' | 'omni';

export interface LewittLct240Params {
  enabled: boolean;
  /** Room microphone mix level (0..1) */
  mix: number;
  /** Distance from cabinet in feet (2 to 10 ft) */
  distanceFt: number;
  /** Simulated studio room floor area in square feet (90 to 130 sq ft) */
  roomSizeSqFt: number;
  /** Polar pattern controlling room ambience vs direct focus */
  polarPattern: Lct240PolarPattern;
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
  quantumSize: number;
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
}
