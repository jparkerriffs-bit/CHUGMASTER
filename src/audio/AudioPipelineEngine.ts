import { analyzeXPatternMicPosition } from './cabXPattern';
import { detectGuitarPitch, IDLE_TUNER_SNAPSHOT } from './pitchDetector';
import { GuitarRiffSimulator } from './riffSynthesizer';
import { SILENCER_WORKLET_CODE } from './silencerWorkletCode';
import type {
  Amp4140Params,
  AudioDeviceInfo,
  CMoneyParams,
  InputSourceMode,
  LatencyMetrics,
  LewittLct240Params,
  LiveInputChannel,
  Mxr109Params,
  PedalId,
  PipelineConfig,
  RiffPattern,
  ShureSm57Params,
  SilencerParams,
  Sm57IrPosition,
  TelemetrySnapshot,
  TunerSnapshot,
  UploadedRiffState,
} from './types';

export interface PedalRoutingConfig {
  preOrder: PedalId[];
  postOrder: PedalId[];
}

const PEDAL_WORKLET_INDEX: Record<PedalId, number> = {
  cmoney: 0,
  mxr109: 3,
};

export type TelemetryListener = (snapshot: TelemetrySnapshot) => void;

type Sm57IrKey = Exclude<Sm57IrPosition, 'axis-blend'>;

const CABINET_IR_URL = '/assets/aistudio/Mesa_OS_4x12_57_m160_50656f74.wav';

const SM57_IR_URLS: Record<Sm57IrKey, string> = {
  'mesa-pos1': '/assets/aistudio/Mesa_4x12_SPKR_1_position_1_b7da9e8e.wav',
  center: '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Center_aea2a24d.wav',
  'off-3cm': '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Off_3cm_bdf1e407.wav',
  'off-5cm': '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Off_5cm_5528baa9.wav',
  'off-8cm': '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Off_8cm_c2ead3ff.wav',
};

const SM57_IR_KEYS: Sm57IrKey[] = ['mesa-pos1', 'center', 'off-3cm', 'off-5cm', 'off-8cm'];

/**
 * Trim leading silence and normalize impulse polarity so all SM57 position IRs
 * stay phase-aligned (~0.5ms pre-ring before main peak) for zero-comb morphing.
 */
function alignAndTrimIrBuffer(ctx: AudioContext, raw: AudioBuffer): AudioBuffer {
  const ch0 = raw.getChannelData(0);
  let peakIdx = 0;
  let peakAbs = 0;
  for (let i = 0; i < ch0.length; i++) {
    const a = Math.abs(ch0[i]);
    if (a > peakAbs) {
      peakAbs = a;
      peakIdx = i;
    }
  }
  const sign = peakAbs > 0 && ch0[peakIdx] < 0 ? -1 : 1;
  const prePad = Math.round(0.0005 * raw.sampleRate);
  const startIdx = Math.max(0, peakIdx - prePad);
  const outLen = Math.max(1, raw.length - startIdx);
  const trimmed = ctx.createBuffer(raw.numberOfChannels, outLen, raw.sampleRate);
  for (let c = 0; c < raw.numberOfChannels; c++) {
    const src = raw.getChannelData(c);
    const dst = trimmed.getChannelData(c);
    for (let i = 0; i < outLen; i++) {
      dst[i] = src[startIdx + i] * sign;
    }
  }
  return trimmed;
}

/** Ultra-tight 95ms damped impulse for a very well-isolated guitar cab in an 8x10 treated iso room */
function createIsoBooth8x10Impulse(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = 0.095;
  const length = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(2, length, sr);

  // Heavily damped 8'x10'x8' boundary reflections (floor/side/back/ceiling absorbed by broadband traps)
  const earlyTaps: Array<[number, number, number]> = [
    [0.0044, 0.11, 0.09],
    [0.0071, -0.085, -0.095], // 8 ft wall bounce
    [0.0089, 0.075, -0.065],  // 10 ft wall bounce
    [0.0118, -0.055, 0.06],
    [0.0156, 0.04, -0.038],
    [0.0205, -0.028, 0.025],
  ];

  const dataL = buffer.getChannelData(0);
  const dataR = buffer.getChannelData(1);

  for (const [timeSec, gL, gR] of earlyTaps) {
    const idx = Math.floor(timeSec * sr);
    if (idx < length) {
      dataL[idx] += gL;
      dataR[idx] += gR;
    }
  }

  let seed = 0x3b71e94d;
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  };

  let lpL = 0;
  let lpR = 0;
  const dampAlpha = Math.exp((-2 * Math.PI * 2200) / sr);
  const tailStart = Math.floor(0.008 * sr);

  for (let i = tailStart; i < length; i++) {
    const t = (i - tailStart) / (length - tailStart);
    const env = Math.pow(1 - t, 3.6) * Math.min(1, (i - tailStart) / (sr * 0.006));
    lpL = dampAlpha * lpL + (1 - dampAlpha) * rand();
    lpR = dampAlpha * lpR + (1 - dampAlpha) * rand();
    dataL[i] += lpL * env * 0.06;
    dataR[i] += lpR * env * 0.06;
  }

  return buffer;
}

/**
 * Synthesize a physically-scaled treated guitar studio room impulse response for a given floor area (90–130 sq ft).
 * Uses ~1:1.22 golden studio footprint ratio with 8.5 ft ceiling height and broadband bass trapping.
 */
function createStudioRoomImpulse(ctx: AudioContext, areaSqFt: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const clampedArea = Math.max(90, Math.min(130, areaSqFt));
  const sizeNorm = (clampedArea - 90) / 40; // 0 at 90 sq ft -> 1 at 130 sq ft

  // Physical dimensions: 90 sq ft -> ~8.6' x 10.5' x 8.5'; 130 sq ft -> ~10.3' x 12.6' x 8.5'
  const widthFt = Math.sqrt(clampedArea / 1.22);
  const lengthFt = clampedArea / widthFt;
  const heightFt = 8.5;
  const speedOfSound = 1125; // ft/s

  // RT60 scales naturally with room volume: ~0.19s (90 sq ft) -> ~0.28s (130 sq ft)
  const durationSec = 0.19 + sizeNorm * 0.095;
  const length = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(2, length, sr);

  // First- and second-order boundary reflections derived from real wall/ceiling path lengths
  const tFloor = 4.6 / speedOfSound;
  const tSideA = (widthFt * 0.92) / speedOfSound;
  const tSideB = (widthFt * 1.08) / speedOfSound;
  const tCeiling = (heightFt * 1.04) / speedOfSound;
  const tBackWall = (lengthFt * 1.02) / speedOfSound;
  const tDiag1 = Math.hypot(widthFt, lengthFt) / speedOfSound;
  const tDiag2 = Math.hypot(widthFt * 1.15, lengthFt * 1.15) / speedOfSound;
  const tSecondOrder = (widthFt + lengthFt) / speedOfSound;
  const tLateEarly = (widthFt + lengthFt + heightFt * 0.7) / speedOfSound;

  const earlyTaps: Array<[number, number, number]> = [
    [tFloor, 0.22, 0.19],
    [tSideA, -0.21, -0.17],
    [tCeiling, 0.16, 0.18],
    [tSideB, 0.15, -0.19],
    [tBackWall, -0.17, 0.15],
    [tDiag1, 0.13, -0.12],
    [tDiag2, -0.095, 0.105],
    [tSecondOrder, 0.078, -0.072],
    [tLateEarly, -0.058, 0.054],
  ];

  const dataL = buffer.getChannelData(0);
  const dataR = buffer.getChannelData(1);

  for (const [timeSec, gL, gR] of earlyTaps) {
    const idx = Math.floor(timeSec * sr);
    if (idx < length) {
      dataL[idx] += gL;
      dataR[idx] += gR;
    }
  }

  // Distinct deterministic seed per size so 90 sq ft & 130 sq ft tails crossfade with zero comb-cancellation
  let seed = (0x51a7b3c9 ^ Math.floor(clampedArea * 2654435761)) >>> 0;
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  };

  let lpL = 0;
  let lpR = 0;
  const dampHz = 2650 + sizeNorm * 450; // Larger room breathes slightly more upper-mid air
  const dampAlpha = Math.exp((-2 * Math.PI * dampHz) / sr);
  const tailStart = Math.floor((0.01 + sizeNorm * 0.004) * sr);
  const decayPower = 3.15 - sizeNorm * 0.45;
  const tailGain = 0.105 + sizeNorm * 0.032;

  for (let i = tailStart; i < length; i++) {
    const t = (i - tailStart) / (length - tailStart);
    const env = Math.pow(1 - t, decayPower) * Math.min(1, (i - tailStart) / (sr * 0.009));
    lpL = dampAlpha * lpL + (1 - dampAlpha) * rand();
    lpR = dampAlpha * lpR + (1 - dampAlpha) * rand();
    dataL[i] += lpL * env * tailGain;
    dataR[i] += lpR * env * tailGain;
  }

  return buffer;
}

export class AudioPipelineEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private inputBusNode: GainNode | null = null;
  private tunerAnalyser: AnalyserNode | null = null;
  private tunerFloatBuf: Float32Array<ArrayBuffer> | null = null;
  private simulator: GuitarRiffSimulator | null = null;
  private liveStream: MediaStream | null = null;
  private liveSourceNode: MediaStreamAudioSourceNode | null = null;
  private liveSplitterNode: ChannelSplitterNode | null = null;
  private liveCh1GainNode: GainNode | null = null;
  private liveCh2GainNode: GainNode | null = null;
  private liveChannel: LiveInputChannel = 'ch1';
  private liveActiveLabel: string | null = null;
  private masterGainNode: GainNode | null = null;

  // Multi-position SM57 Convolvers shared by both close SM57 microphones (phase-locked)
  private sm57IrConvolvers = new Map<Sm57IrKey, ConvolverNode>();
  private cabConvolverNode: ConvolverNode | null = null;
  private irDryGainNode: GainNode | null = null;
  private irWetGainNode: GainNode | null = null;
  private micDryGainNode: GainNode | null = null;

  // 4 Phase-Coherent Close Microphone Buses (2x Shure SM57 Top Row + 2x Lewitt LCT 440 PURE Low-End Bottom Row)
  private sm57V30Bus: {
    micVoicing: 'sm57' | 'lct440';
    irMixGains: Map<Sm57IrKey, GainNode>;
    reampHpfNode: BiquadFilterNode;
    proxNode: BiquadFilterNode;
    mudDipNode: BiquadFilterNode;
    midGrowlNode: BiquadFilterNode;
    toneDeltaNode: BiquadFilterNode;
    highShelfNode: BiquadFilterNode;
    airLpfNode: BiquadFilterNode;
    xLowPunchNode: BiquadFilterNode;
    xMudTightNode: BiquadFilterNode;
    xMidScoopNode: BiquadFilterNode;
    xCfhGrindNode: BiquadFilterNode;
    xV30RelaxNode: BiquadFilterNode;
    xBiteNode: BiquadFilterNode;
    xSmoothTopNode: BiquadFilterNode;
    directIsoGainNode: GainNode;
    isoConvolverNode: ConvolverNode;
    isoRoomGainNode: GainNode;
    wetGainNode: GainNode;
  } | null = null;

  private sm57JaguarBus: typeof this.sm57V30Bus = null;
  private lct440BlBus: typeof this.sm57V30Bus = null;
  private lct440BrBus: typeof this.sm57V30Bus = null;

  // LCT240 Room Condenser Microphone Bus (4x12 X-Pattern 50/50 V30+Randall Jaguar CFH blend + LCT 240 Reamp Match)
  private roomDelayNode: DelayNode | null = null;
  private roomHpfNode: BiquadFilterNode | null = null;
  private roomLowShelfNode: BiquadFilterNode | null = null;
  private roomMudDipNode: BiquadFilterNode | null = null;
  private roomMidGrowlNode: BiquadFilterNode | null = null;
  private roomUpperScoopNode: BiquadFilterNode | null = null;
  private roomUpperSmoothNode: BiquadFilterNode | null = null;
  private roomAirShelfNode: BiquadFilterNode | null = null;
  private roomAirLpfNode: BiquadFilterNode | null = null;
  private roomXLowNode: BiquadFilterNode | null = null;
  private roomXMidScoopNode: BiquadFilterNode | null = null;
  private roomXCfhGrindNode: BiquadFilterNode | null = null;
  private roomXBiteNode: BiquadFilterNode | null = null;
  private roomReverbSmallConvolverNode: ConvolverNode | null = null;
  private roomReverbLargeConvolverNode: ConvolverNode | null = null;
  private roomSmallGainNode: GainNode | null = null;
  private roomLargeGainNode: GainNode | null = null;
  private roomDirectGainNode: GainNode | null = null;
  private roomAmbienceGainNode: GainNode | null = null;
  private roomMixGainNode: GainNode | null = null;

  private postMuteGainNode: GainNode | null = null;

  // Post-Cabinet Studio Guitar De-Harshing EQ (phase-clean low-end tightening, narrow mid notches & smooth sizzle removal)
  private deHarshSubHpfNode: BiquadFilterNode | null = null;
  private deHarshFlubDipNode: BiquadFilterNode | null = null;
  private deHarshMidHonkNode: BiquadFilterNode | null = null;
  private deHarshUpperGlareNode: BiquadFilterNode | null = null;
  private deHarshWhistleNotchNode: BiquadFilterNode | null = null;
  private deHarshSizzleNode: BiquadFilterNode | null = null;
  private deHarshFizzShelfNode: BiquadFilterNode | null = null;
  private deHarshSmoothLpfNode: BiquadFilterNode | null = null;

  private cabIrLoaded = false;
  private cabIrLoading = false;

  // Uploaded Clean Guitar Riff Player state
  private uploadedBuffer: AudioBuffer | null = null;
  private uploadedSource: AudioBufferSourceNode | null = null;
  private uploadedFileName: string | null = null;
  private uploadedPlaying = false;
  private uploadedLoop = true;
  private uploadedOffsetSec = 0;
  private uploadedStartedAtCtx = 0;

  private listeners = new Set<TelemetryListener>();
  private params: SilencerParams;
  private cmoneyParams: CMoneyParams;
  private mxr109Params: Mxr109Params;
  private ampParams: Amp4140Params;
  private sm57Params: ShureSm57Params;
  private sm57JaguarParams: ShureSm57Params;
  private lct440BlParams: ShureSm57Params;
  private lct440BrParams: ShureSm57Params;
  private roomMicParams: LewittLct240Params;
  private routing: PedalRoutingConfig = {
    preOrder: ['cmoney', 'mxr109'],
    postOrder: [],
  };
  private config: PipelineConfig;
  private selectedDeviceId: string | undefined;
  private initPromise: Promise<AudioContext> | null = null;
  private inputInitialized = false;
  private uiClickBuffer: AudioBuffer | null = null;

  constructor(
    initialParams: SilencerParams,
    initialCMoneyParams: CMoneyParams,
    initialMxr109Params: Mxr109Params,
    initialAmpParams: Amp4140Params,
    initialSm57Params: ShureSm57Params,
    initialSm57JaguarParams: ShureSm57Params,
    initialLct440BlParams: ShureSm57Params,
    initialLct440BrParams: ShureSm57Params,
    initialRoomMicParams: LewittLct240Params,
    initialConfig: PipelineConfig,
    initialRouting?: PedalRoutingConfig
  ) {
    this.params = { ...initialParams };
    this.cmoneyParams = { ...initialCMoneyParams };
    this.mxr109Params = { ...initialMxr109Params };
    this.ampParams = { ...initialAmpParams };
    this.sm57Params = { ...initialSm57Params };
    this.sm57JaguarParams = { ...initialSm57JaguarParams };
    this.lct440BlParams = { ...initialLct440BlParams };
    this.lct440BrParams = { ...initialLct440BrParams };
    this.roomMicParams = { ...initialRoomMicParams };
    this.config = { ...initialConfig };
    if (initialRouting) {
      this.routing = {
        preOrder: [...initialRouting.preOrder],
        postOrder: [...initialRouting.postOrder],
      };
    }
  }

  public subscribeTelemetry(listener: TelemetryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private ensureContextInitialized(): Promise<AudioContext> {
    if (this.ctx) {
      return Promise.resolve(this.ctx);
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      const ctx = new AudioCtx({
        latencyHint: 'interactive',
      });
      this.ctx = ctx;

      const blob = new Blob([SILENCER_WORKLET_CODE], { type: 'application/javascript' });
      const workletUrl = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }

      this.workletNode = new AudioWorkletNode(ctx, 'silencer-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });

      this.workletNode.port.onmessage = (event: MessageEvent<TelemetrySnapshot>) => {
        const snapshot = event.data;
        for (const listener of this.listeners) {
          listener(snapshot);
        }
      };

      // Input bus splits clean guitar signal to BOTH CMoney pitch analyser and Worklet DSP
      this.inputBusNode = this.ctx.createGain();
      this.inputBusNode.gain.value = 1.0;

      this.tunerAnalyser = this.ctx.createAnalyser();
      this.tunerAnalyser.fftSize = 4096;
      this.tunerAnalyser.smoothingTimeConstant = 0;
      this.tunerFloatBuf = new Float32Array(new ArrayBuffer(4096 * 4));

      this.masterGainNode = this.ctx.createGain();
      this.masterGainNode.gain.value = this.getEffectiveOutputGain();

      // Post-IR mute cut (instant silent tuning without IR tail ringing)
      this.postMuteGainNode = this.ctx.createGain();
      const effectiveMuted = !this.cmoneyParams.bypassed && this.cmoneyParams.muted;
      this.postMuteGainNode.gain.value = effectiveMuted ? 0.0 : 1.0;

      // Fallback path (active only until Mesa WAV IR finishes decoding)
      this.irDryGainNode = this.ctx.createGain();
      this.irDryGainNode.gain.value = this.cabIrLoaded ? 0.0 : 1.0;

      // Shared Parallel Shure SM57 Position Convolvers (Mesa Pos 1 + Hesu 2x12 T75 Center / 3cm / 5cm / 8cm)
      this.sm57IrConvolvers.clear();
      for (const key of SM57_IR_KEYS) {
        const conv = this.ctx.createConvolver();
        conv.normalize = true;
        this.sm57IrConvolvers.set(key, conv);
      }

      // Shared Cabinet ConvolverNode for LCT240 Room Condenser & Dry Fallback
      this.cabConvolverNode = this.ctx.createConvolver();
      this.cabConvolverNode.normalize = true;
      this.irWetGainNode = this.ctx.createGain();
      this.irWetGainNode.gain.value = this.cabIrLoaded ? 1.12 : 0.0;

      this.micDryGainNode = this.ctx.createGain();

      const isoBoothImpulse = createIsoBooth8x10Impulse(this.ctx);

      const createCloseMicBus = (
        initialMic: ShureSm57Params,
        micVoicing: 'sm57' | 'lct440'
      ) => {
        const ctxLocal = this.ctx!;
        const isLct440 = micVoicing === 'lct440';
        const irMixGains = new Map<Sm57IrKey, GainNode>();
        for (const key of SM57_IR_KEYS) {
          const mixGain = ctxLocal.createGain();
          mixGain.gain.value = key === initialMic.irPosition ? 1.0 : 0.0;
          irMixGains.set(key, mixGain);
        }

        const reampHpfNode = ctxLocal.createBiquadFilter();
        reampHpfNode.type = 'highpass';
        reampHpfNode.frequency.value = isLct440 ? 46 : 84;
        reampHpfNode.Q.value = isLct440 ? 0.707 : 0.76;

        // SM57: 112 Hz dynamic proximity peak | LCT 440 PURE: 1" large-diaphragm 128 Hz deep low-end shelf
        const proxNode = ctxLocal.createBiquadFilter();
        proxNode.type = isLct440 ? 'lowshelf' : 'peaking';
        proxNode.frequency.value = isLct440 ? 128 : 112;
        proxNode.Q.value = 1.2;

        // Low-mid tightness (keeps LCT 440 deep sub-weight punchy with zero wooly boom)
        const mudDipNode = ctxLocal.createBiquadFilter();
        mudDipNode.type = 'peaking';
        mudDipNode.frequency.value = isLct440 ? 230 : 235;
        mudDipNode.Q.value = isLct440 ? 1.35 : 0.85;
        mudDipNode.gain.value = isLct440 ? -2.8 : -4.8;

        // SM57: 760 Hz vocal growl | LCT 440 PURE: 94 Hz floor-coupled chest thump
        const midGrowlNode = ctxLocal.createBiquadFilter();
        midGrowlNode.type = 'peaking';
        midGrowlNode.frequency.value = isLct440 ? 94 : 760;
        midGrowlNode.Q.value = isLct440 ? 1.15 : 1.0;
        midGrowlNode.gain.value = isLct440 ? 2.8 : 2.2;

        const toneDeltaNode = ctxLocal.createBiquadFilter();
        toneDeltaNode.type = 'peaking';
        toneDeltaNode.frequency.value = isLct440 ? 1950 : 2150;
        toneDeltaNode.Q.value = isLct440 ? 0.95 : 1.05;

        const highShelfNode = ctxLocal.createBiquadFilter();
        highShelfNode.type = 'highshelf';
        highShelfNode.frequency.value = isLct440 ? 3600 : 5200;

        const airLpfNode = ctxLocal.createBiquadFilter();
        airLpfNode.type = 'lowpass';
        airLpfNode.Q.value = 0.707;

        // 4x12 X-Pattern Speaker Voicing Delta (Celestion V30 <-> Randall Jaguar Cowboys From Hell + floor loading)
        const xLowPunchNode = ctxLocal.createBiquadFilter();
        xLowPunchNode.type = 'peaking';
        xLowPunchNode.frequency.value = 112;
        xLowPunchNode.Q.value = 1.35;
        xLowPunchNode.gain.value = 0;

        const xMudTightNode = ctxLocal.createBiquadFilter();
        xMudTightNode.type = 'peaking';
        xMudTightNode.frequency.value = 215;
        xMudTightNode.Q.value = 1.4;
        xMudTightNode.gain.value = 0;

        const xMidScoopNode = ctxLocal.createBiquadFilter();
        xMidScoopNode.type = 'peaking';
        xMidScoopNode.frequency.value = 520;
        xMidScoopNode.Q.value = 1.05;
        xMidScoopNode.gain.value = 0;

        const xCfhGrindNode = ctxLocal.createBiquadFilter();
        xCfhGrindNode.type = 'peaking';
        xCfhGrindNode.frequency.value = 1450;
        xCfhGrindNode.Q.value = 1.5;
        xCfhGrindNode.gain.value = 0;

        const xV30RelaxNode = ctxLocal.createBiquadFilter();
        xV30RelaxNode.type = 'peaking';
        xV30RelaxNode.frequency.value = 2300;
        xV30RelaxNode.Q.value = 1.65;
        xV30RelaxNode.gain.value = 0;

        const xBiteNode = ctxLocal.createBiquadFilter();
        xBiteNode.type = 'peaking';
        xBiteNode.frequency.value = 3500;
        xBiteNode.Q.value = 1.45;
        xBiteNode.gain.value = 0;

        const xSmoothTopNode = ctxLocal.createBiquadFilter();
        xSmoothTopNode.type = 'peaking';
        xSmoothTopNode.frequency.value = 5350;
        xSmoothTopNode.Q.value = 1.6;
        xSmoothTopNode.gain.value = 0;

        const directIsoGainNode = ctxLocal.createGain();
        const isoConvolverNode = ctxLocal.createConvolver();
        isoConvolverNode.normalize = true;
        isoConvolverNode.buffer = isoBoothImpulse;
        const isoRoomGainNode = ctxLocal.createGain();
        const wetGainNode = ctxLocal.createGain();

        for (const key of SM57_IR_KEYS) {
          const conv = this.sm57IrConvolvers.get(key)!;
          const mixGain = irMixGains.get(key)!;
          conv.connect(mixGain);
          mixGain.connect(reampHpfNode);
        }

        reampHpfNode.connect(proxNode);
        proxNode.connect(mudDipNode);
        mudDipNode.connect(midGrowlNode);
        midGrowlNode.connect(toneDeltaNode);
        toneDeltaNode.connect(highShelfNode);
        highShelfNode.connect(airLpfNode);

        airLpfNode.connect(xLowPunchNode);
        xLowPunchNode.connect(xMudTightNode);
        xMudTightNode.connect(xMidScoopNode);
        xMidScoopNode.connect(xCfhGrindNode);
        xCfhGrindNode.connect(xV30RelaxNode);
        xV30RelaxNode.connect(xBiteNode);
        xBiteNode.connect(xSmoothTopNode);

        xSmoothTopNode.connect(directIsoGainNode);
        directIsoGainNode.connect(wetGainNode);

        xSmoothTopNode.connect(isoConvolverNode);
        isoConvolverNode.connect(isoRoomGainNode);
        isoRoomGainNode.connect(wetGainNode);

        wetGainNode.connect(this.postMuteGainNode!);

        return {
          micVoicing,
          irMixGains,
          reampHpfNode,
          proxNode,
          mudDipNode,
          midGrowlNode,
          toneDeltaNode,
          highShelfNode,
          airLpfNode,
          xLowPunchNode,
          xMudTightNode,
          xMidScoopNode,
          xCfhGrindNode,
          xV30RelaxNode,
          xBiteNode,
          xSmoothTopNode,
          directIsoGainNode,
          isoConvolverNode,
          isoRoomGainNode,
          wetGainNode,
        };
      };

      // Connect Worklet output once into each shared IR convolver
      for (const key of SM57_IR_KEYS) {
        this.workletNode.connect(this.sm57IrConvolvers.get(key)!);
      }

      // Build all 4 independent phase-locked close mic buses:
      // Top Row: Shure SM57 #1 (TL V30) + Shure SM57 #2 (TR Randall Jaguar CFH)
      // Bottom Row: Lewitt LCT 440 PURE #1 (BL Jaguar Low-End) + Lewitt LCT 440 PURE #2 (BR V30 Low-End)
      this.sm57V30Bus = createCloseMicBus(this.sm57Params, 'sm57');
      this.sm57JaguarBus = createCloseMicBus(this.sm57JaguarParams, 'sm57');
      this.lct440BlBus = createCloseMicBus(this.lct440BlParams, 'lct440');
      this.lct440BrBus = createCloseMicBus(this.lct440BrParams, 'lct440');

      // LCT240 Room Condenser Bus (4x12 X-Pattern 50/50 V30+Randall Jaguar CFH blend + LCT 240 Reamp Match)
      this.roomDelayNode = this.ctx.createDelay(0.1);

      this.roomHpfNode = this.ctx.createBiquadFilter();
      this.roomHpfNode.type = 'highpass';
      this.roomHpfNode.frequency.value = 55;
      this.roomHpfNode.Q.value = 0.707;

      this.roomLowShelfNode = this.ctx.createBiquadFilter();
      this.roomLowShelfNode.type = 'lowshelf';
      this.roomLowShelfNode.frequency.value = 82;
      this.roomLowShelfNode.gain.value = 2.0;

      this.roomMudDipNode = this.ctx.createBiquadFilter();
      this.roomMudDipNode.type = 'peaking';
      this.roomMudDipNode.frequency.value = 215;
      this.roomMudDipNode.Q.value = 0.85;
      this.roomMudDipNode.gain.value = -5.8;

      this.roomMidGrowlNode = this.ctx.createBiquadFilter();
      this.roomMidGrowlNode.type = 'peaking';
      this.roomMidGrowlNode.frequency.value = 820;
      this.roomMidGrowlNode.Q.value = 1.0;
      this.roomMidGrowlNode.gain.value = 2.1;

      this.roomUpperScoopNode = this.ctx.createBiquadFilter();
      this.roomUpperScoopNode.type = 'peaking';
      this.roomUpperScoopNode.frequency.value = 2100;
      this.roomUpperScoopNode.Q.value = 1.05;
      this.roomUpperScoopNode.gain.value = -3.6;

      this.roomUpperSmoothNode = this.ctx.createBiquadFilter();
      this.roomUpperSmoothNode.type = 'peaking';
      this.roomUpperSmoothNode.frequency.value = 4700;
      this.roomUpperSmoothNode.Q.value = 1.15;
      this.roomUpperSmoothNode.gain.value = -5.0;

      this.roomAirShelfNode = this.ctx.createBiquadFilter();
      this.roomAirShelfNode.type = 'highshelf';
      this.roomAirShelfNode.frequency.value = 5800;
      this.roomAirShelfNode.gain.value = -3.0;

      this.roomAirLpfNode = this.ctx.createBiquadFilter();
      this.roomAirLpfNode.type = 'lowpass';
      this.roomAirLpfNode.Q.value = 0.65;

      // 50/50 X-Pattern Room Sum (2x Celestion V30 + 2x Randall Jaguar CFH acoustic blend in room)
      this.roomXLowNode = this.ctx.createBiquadFilter();
      this.roomXLowNode.type = 'peaking';
      this.roomXLowNode.frequency.value = 112;
      this.roomXLowNode.Q.value = 1.35;
      this.roomXLowNode.gain.value = 1.2;

      this.roomXMidScoopNode = this.ctx.createBiquadFilter();
      this.roomXMidScoopNode.type = 'peaking';
      this.roomXMidScoopNode.frequency.value = 520;
      this.roomXMidScoopNode.Q.value = 1.05;
      this.roomXMidScoopNode.gain.value = -1.7;

      this.roomXCfhGrindNode = this.ctx.createBiquadFilter();
      this.roomXCfhGrindNode.type = 'peaking';
      this.roomXCfhGrindNode.frequency.value = 1450;
      this.roomXCfhGrindNode.Q.value = 1.5;
      this.roomXCfhGrindNode.gain.value = 1.4;

      this.roomXBiteNode = this.ctx.createBiquadFilter();
      this.roomXBiteNode.type = 'peaking';
      this.roomXBiteNode.frequency.value = 3500;
      this.roomXBiteNode.Q.value = 1.45;
      this.roomXBiteNode.gain.value = 1.7;

      // Dual parallel studio room convolvers (90 sq ft & 130 sq ft) for click-free continuous room size morphing
      this.roomReverbSmallConvolverNode = this.ctx.createConvolver();
      this.roomReverbSmallConvolverNode.normalize = true;
      this.roomReverbSmallConvolverNode.buffer = createStudioRoomImpulse(this.ctx, 90);

      this.roomReverbLargeConvolverNode = this.ctx.createConvolver();
      this.roomReverbLargeConvolverNode.normalize = true;
      this.roomReverbLargeConvolverNode.buffer = createStudioRoomImpulse(this.ctx, 130);

      this.roomSmallGainNode = this.ctx.createGain();
      this.roomLargeGainNode = this.ctx.createGain();
      this.roomDirectGainNode = this.ctx.createGain();
      this.roomAmbienceGainNode = this.ctx.createGain();
      this.roomMixGainNode = this.ctx.createGain();

      this.inputBusNode.connect(this.tunerAnalyser);
      this.inputBusNode.connect(this.workletNode);

      // Fallback branch
      this.workletNode.connect(this.irDryGainNode);
      this.irDryGainNode.connect(this.postMuteGainNode);

      // LCT240 Room Condenser Bus & All-Mics-Off Fallback
      this.workletNode.connect(this.cabConvolverNode);
      this.cabConvolverNode.connect(this.irWetGainNode);

      this.irWetGainNode.connect(this.micDryGainNode);
      this.micDryGainNode.connect(this.postMuteGainNode);

      this.irWetGainNode.connect(this.roomDelayNode);
      this.roomDelayNode.connect(this.roomHpfNode);
      this.roomHpfNode.connect(this.roomLowShelfNode);
      this.roomLowShelfNode.connect(this.roomMudDipNode);
      this.roomMudDipNode.connect(this.roomMidGrowlNode);
      this.roomMidGrowlNode.connect(this.roomUpperScoopNode);
      this.roomUpperScoopNode.connect(this.roomUpperSmoothNode);
      this.roomUpperSmoothNode.connect(this.roomAirShelfNode);
      this.roomAirShelfNode.connect(this.roomAirLpfNode);

      this.roomAirLpfNode.connect(this.roomXLowNode);
      this.roomXLowNode.connect(this.roomXMidScoopNode);
      this.roomXMidScoopNode.connect(this.roomXCfhGrindNode);
      this.roomXCfhGrindNode.connect(this.roomXBiteNode);

      this.roomXBiteNode.connect(this.roomDirectGainNode);
      this.roomDirectGainNode.connect(this.roomMixGainNode);

      this.roomXBiteNode.connect(this.roomReverbSmallConvolverNode);
      this.roomReverbSmallConvolverNode.connect(this.roomSmallGainNode);
      this.roomSmallGainNode.connect(this.roomAmbienceGainNode);

      this.roomXBiteNode.connect(this.roomReverbLargeConvolverNode);
      this.roomReverbLargeConvolverNode.connect(this.roomLargeGainNode);
      this.roomLargeGainNode.connect(this.roomAmbienceGainNode);

      this.roomAmbienceGainNode.connect(this.roomMixGainNode);

      this.roomMixGainNode.connect(this.postMuteGainNode);

      // Post-Cabinet Studio Guitar De-Harshing EQ (full tight low end, surgical mid notches, zero sizzle)
      // 1. Low End: gentle 52 Hz sub-rumble filter (preserves 80-140 Hz punch with zero phase flub) + narrow 165 Hz boom dip
      this.deHarshSubHpfNode = this.ctx.createBiquadFilter();
      this.deHarshSubHpfNode.type = 'highpass';
      this.deHarshSubHpfNode.frequency.value = 52;
      this.deHarshSubHpfNode.Q.value = 0.707;

      this.deHarshFlubDipNode = this.ctx.createBiquadFilter();
      this.deHarshFlubDipNode.type = 'peaking';
      this.deHarshFlubDipNode.frequency.value = 165;
      this.deHarshFlubDipNode.Q.value = 3.5;
      this.deHarshFlubDipNode.gain.value = -2.0;

      // 2. Mid Range: razor-narrow surgical notches (preserves full guitar body while killing honk, glare & whistle)
      this.deHarshMidHonkNode = this.ctx.createBiquadFilter();
      this.deHarshMidHonkNode.type = 'peaking';
      this.deHarshMidHonkNode.frequency.value = 880;
      this.deHarshMidHonkNode.Q.value = 4.5;
      this.deHarshMidHonkNode.gain.value = -2.0;

      this.deHarshUpperGlareNode = this.ctx.createBiquadFilter();
      this.deHarshUpperGlareNode.type = 'peaking';
      this.deHarshUpperGlareNode.frequency.value = 2950;
      this.deHarshUpperGlareNode.Q.value = 5.5;
      this.deHarshUpperGlareNode.gain.value = -3.5;

      this.deHarshWhistleNotchNode = this.ctx.createBiquadFilter();
      this.deHarshWhistleNotchNode.type = 'peaking';
      this.deHarshWhistleNotchNode.frequency.value = 4050;
      this.deHarshWhistleNotchNode.Q.value = 6.0;
      this.deHarshWhistleNotchNode.gain.value = -5.5;

      // 3. High End: kills 5.4 kHz sandpaper sizzle + smooth non-resonant 6.0 kHz LPF to eliminate high-gain fizz
      this.deHarshSizzleNode = this.ctx.createBiquadFilter();
      this.deHarshSizzleNode.type = 'peaking';
      this.deHarshSizzleNode.frequency.value = 5400;
      this.deHarshSizzleNode.Q.value = 2.8;
      this.deHarshSizzleNode.gain.value = -5.0;

      this.deHarshFizzShelfNode = this.ctx.createBiquadFilter();
      this.deHarshFizzShelfNode.type = 'highshelf';
      this.deHarshFizzShelfNode.frequency.value = 6000;
      this.deHarshFizzShelfNode.gain.value = -4.5;

      this.deHarshSmoothLpfNode = this.ctx.createBiquadFilter();
      this.deHarshSmoothLpfNode.type = 'lowpass';
      this.deHarshSmoothLpfNode.frequency.value = 6000;
      this.deHarshSmoothLpfNode.Q.value = 0.65;

      this.postMuteGainNode.connect(this.deHarshSubHpfNode);
      this.deHarshSubHpfNode.connect(this.deHarshFlubDipNode);
      this.deHarshFlubDipNode.connect(this.deHarshMidHonkNode);
      this.deHarshMidHonkNode.connect(this.deHarshUpperGlareNode);
      this.deHarshUpperGlareNode.connect(this.deHarshWhistleNotchNode);
      this.deHarshWhistleNotchNode.connect(this.deHarshSizzleNode);
      this.deHarshSizzleNode.connect(this.deHarshFizzShelfNode);
      this.deHarshFizzShelfNode.connect(this.deHarshSmoothLpfNode);
      this.deHarshSmoothLpfNode.connect(this.masterGainNode);
      this.masterGainNode.connect(this.ctx.destination);

      this.simulator = new GuitarRiffSimulator(this.ctx);
      this.simulator.setPattern(this.config.riffPattern);
      this.simulator.setNoiseFloorDb(this.config.pickupNoiseFloorDb);

      this.syncWorkletParams();
      this.syncWorkletRouting();
      await this.loadCabinetIr();

      return ctx;
    })();

    return this.initPromise;
  }

  private async loadCabinetIr(): Promise<void> {
    if (
      !this.ctx ||
      this.sm57IrConvolvers.size === 0 ||
      !this.cabConvolverNode ||
      this.cabIrLoaded ||
      this.cabIrLoading
    ) {
      return;
    }
    this.cabIrLoading = true;
    try {
      const ctx = this.ctx;
      const [cabIrAligned, ...decodedEntries] = await Promise.all([
        (async () => {
          const res = await fetch(CABINET_IR_URL);
          if (!res.ok) {
            throw new Error(`Failed to fetch Cabinet IR (${res.status})`);
          }
          const arrayBuf = await res.arrayBuffer();
          const rawIr = await ctx.decodeAudioData(arrayBuf);
          return alignAndTrimIrBuffer(ctx, rawIr);
        })(),
        ...SM57_IR_KEYS.map(async (key) => {
          const res = await fetch(SM57_IR_URLS[key]);
          if (!res.ok) {
            throw new Error(`Failed to fetch SM57 IR "${key}" (${res.status})`);
          }
          const arrayBuf = await res.arrayBuffer();
          const rawIr = await ctx.decodeAudioData(arrayBuf);
          return [key, alignAndTrimIrBuffer(ctx, rawIr)] as const;
        }),
      ]);

      if (!this.ctx || !this.cabConvolverNode) return;

      this.cabConvolverNode.buffer = cabIrAligned;
      for (const [key, alignedIr] of decodedEntries) {
        const conv = this.sm57IrConvolvers.get(key);
        if (conv) {
          conv.buffer = alignedIr;
        }
      }
      this.cabIrLoaded = true;

      const now = this.ctx.currentTime;
      this.irDryGainNode?.gain.setTargetAtTime(0.0, now, 0.012);
      this.irWetGainNode?.gain.setTargetAtTime(1.12, now, 0.012);
      this.syncWorkletParams();
    } catch {
      // Keep synthetic cabinet fallback active if IR fetch/decode fails
    } finally {
      this.cabIrLoading = false;
    }
  }

  public async start(): Promise<LatencyMetrics> {
    const ctx = await this.ensureContextInitialized();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (!this.inputInitialized) {
      await this.applyInputSource(this.config.inputSource, this.selectedDeviceId);
      this.inputInitialized = true;
    }
    return this.getLatencyMetrics();
  }

  public async ensureRunning(): Promise<boolean> {
    const ctx = await this.ensureContextInitialized();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay blocked until next user gesture
      }
    }
    if (!this.inputInitialized && ctx.state === 'running') {
      await this.applyInputSource(this.config.inputSource, this.selectedDeviceId);
      this.inputInitialized = true;
    }
    return ctx.state === 'running';
  }

  public playUiDetentClick(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    try {
      if (!this.uiClickBuffer) {
        const len = Math.max(1, Math.floor(ctx.sampleRate * 0.008));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          const env = Math.exp((-i / len) * 6.5);
          data[i] = (i === 0 ? 1 : Math.sin(i * 1.45) * 0.65) * env;
        }
        this.uiClickBuffer = buf;
      }

      const src = ctx.createBufferSource();
      src.buffer = this.uiClickBuffer;

      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 2600;
      bpf.Q.value = 1.8;

      const gain = ctx.createGain();
      gain.gain.value = 0.08;

      src.connect(bpf);
      bpf.connect(gain);
      gain.connect(ctx.destination);
      src.start(ctx.currentTime);
    } catch {
      // ignore
    }
  }

  public async stop(): Promise<void> {
    this.simulator?.stop();
    this.stopUploadedSource(true);
    this.teardownLiveInput();
    this.inputInitialized = false;
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
  }

  public async getAudioInputDevices(): Promise<AudioDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Audio Input Driver ${idx + 1}`,
        groupId: d.groupId,
        isDefault: d.deviceId === 'default',
      }));
  }

  public async authorizeAndListAudioInputs(): Promise<AudioDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    let devices = await navigator.mediaDevices.enumerateDevices();
    const audioInputs = devices.filter((d) => d.kind === 'audioinput');
    const needsPermission =
      audioInputs.length === 0 || audioInputs.some((d) => !d.label || d.label.trim() === '');

    if (needsPermission && navigator.mediaDevices.getUserMedia) {
      const tempStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
      for (const track of tempStream.getTracks()) {
        track.stop();
      }
      devices = await navigator.mediaDevices.enumerateDevices();
    }

    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Audio Input Driver ${idx + 1}`,
        groupId: d.groupId,
        isDefault: d.deviceId === 'default',
      }));
  }

  public async setInputSource(source: InputSourceMode, deviceId?: string): Promise<void> {
    this.config.inputSource = source;
    if (deviceId !== undefined) {
      this.selectedDeviceId = deviceId;
    }
    if (this.ctx && this.ctx.state === 'running') {
      await this.applyInputSource(source, this.selectedDeviceId);
      this.inputInitialized = true;
    }
  }

  public setLiveInputChannel(channel: LiveInputChannel): void {
    this.liveChannel = channel;
    this.applyLiveChannelGains();
  }

  public getLiveInputInfo(): {
    active: boolean;
    deviceId: string | undefined;
    label: string | null;
    channel: LiveInputChannel;
  } {
    return {
      active: this.config.inputSource === 'live' && this.liveStream !== null,
      deviceId: this.selectedDeviceId,
      label: this.liveActiveLabel,
      channel: this.liveChannel,
    };
  }

  public setRiffPattern(pattern: RiffPattern): void {
    this.config.riffPattern = pattern;
    this.simulator?.setPattern(pattern);
  }

  private async applyInputSource(source: InputSourceMode, deviceId?: string): Promise<void> {
    if (!this.ctx || !this.inputBusNode || !this.simulator) return;

    try {
      this.simulator.getOutputNode().disconnect(this.inputBusNode);
    } catch {
      // not connected
    }

    if (source === 'simulator') {
      this.stopUploadedSource(true);
      this.teardownLiveInput();
      this.simulator.getOutputNode().connect(this.inputBusNode);
      this.simulator.start();
    } else if (source === 'uploaded') {
      this.simulator.stop();
      this.teardownLiveInput();
      if (this.uploadedBuffer) {
        this.startUploadedSource(this.uploadedOffsetSec);
      }
    } else {
      this.simulator.stop();
      this.stopUploadedSource(true);
      await this.connectLiveInstrument(deviceId);
    }
  }

  public async loadUploadedRiff(file: File): Promise<UploadedRiffState> {
    const ctx = await this.ensureContextInitialized();
    const arrayBuf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf);

    this.stopUploadedSource(false);
    this.uploadedBuffer = decoded;
    this.uploadedFileName = file.name;
    this.uploadedOffsetSec = 0;
    this.config.inputSource = 'uploaded';

    if (ctx.state === 'running') {
      await this.applyInputSource('uploaded');
    }

    return this.getUploadedRiffState();
  }

  private startUploadedSource(offsetSec: number): void {
    if (!this.ctx || !this.inputBusNode || !this.uploadedBuffer) return;
    this.stopUploadedSource(false);

    const dur = this.uploadedBuffer.duration || 1;
    const safeOffset = ((offsetSec % dur) + dur) % dur;

    const src = this.ctx.createBufferSource();
    src.buffer = this.uploadedBuffer;
    src.loop = this.uploadedLoop;
    src.connect(this.inputBusNode);

    src.onended = () => {
      if (this.uploadedSource === src && !this.uploadedLoop) {
        this.uploadedPlaying = false;
        this.uploadedOffsetSec = 0;
        this.uploadedSource = null;
      }
    };

    src.start(0, safeOffset);
    this.uploadedSource = src;
    this.uploadedPlaying = true;
    this.uploadedStartedAtCtx = this.ctx.currentTime - safeOffset;
  }

  private stopUploadedSource(preservePosition: boolean): void {
    if (this.uploadedSource) {
      if (preservePosition && this.ctx && this.uploadedBuffer) {
        const elapsed = this.ctx.currentTime - this.uploadedStartedAtCtx;
        const dur = this.uploadedBuffer.duration || 1;
        this.uploadedOffsetSec = this.uploadedLoop ? elapsed % dur : Math.min(dur, elapsed);
      }
      try {
        this.uploadedSource.onended = null;
        this.uploadedSource.stop();
        this.uploadedSource.disconnect();
      } catch {
        // ignore already stopped
      }
      this.uploadedSource = null;
    }
    this.uploadedPlaying = false;
  }

  public async playUploadedRiff(): Promise<void> {
    if (!this.uploadedBuffer) return;
    const ctx = await this.ensureContextInitialized();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.config.inputSource = 'uploaded';
    await this.applyInputSource('uploaded');
  }

  public pauseUploadedRiff(): void {
    this.stopUploadedSource(true);
  }

  public restartUploadedRiff(): void {
    this.uploadedOffsetSec = 0;
    if (this.ctx && this.ctx.state === 'running' && this.config.inputSource === 'uploaded') {
      this.startUploadedSource(0);
    }
  }

  public setUploadedLoop(loop: boolean): void {
    this.uploadedLoop = loop;
    if (this.uploadedSource) {
      this.uploadedSource.loop = loop;
    }
  }

  public getUploadedRiffState(): UploadedRiffState {
    const durationSec = this.uploadedBuffer?.duration ?? 0;
    let currentTimeSec = this.uploadedOffsetSec;
    if (this.uploadedPlaying && this.ctx && durationSec > 0) {
      const elapsed = this.ctx.currentTime - this.uploadedStartedAtCtx;
      currentTimeSec = this.uploadedLoop ? elapsed % durationSec : Math.min(durationSec, elapsed);
    }
    return {
      fileName: this.uploadedFileName,
      durationSec,
      playing: this.uploadedPlaying,
      loop: this.uploadedLoop,
      currentTimeSec,
      error: null,
    };
  }

  private applyLiveChannelGains(): void {
    if (!this.ctx || !this.liveCh1GainNode || !this.liveCh2GainNode) return;
    const now = this.ctx.currentTime;
    const g1 = this.liveChannel === 'ch1' ? 1.0 : this.liveChannel === 'sum' ? 0.707 : 0.0;
    const g2 = this.liveChannel === 'ch2' ? 1.0 : this.liveChannel === 'sum' ? 0.707 : 0.0;
    this.liveCh1GainNode.gain.setTargetAtTime(g1, now, 0.008);
    this.liveCh2GainNode.gain.setTargetAtTime(g2, now, 0.008);
  }

  private async connectLiveInstrument(deviceId?: string): Promise<void> {
    if (!this.ctx || !this.inputBusNode) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser audio driver access (getUserMedia) is unavailable.');
    }
    this.teardownLiveInput();

    const rawConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };

    try {
      this.liveStream = await navigator.mediaDevices.getUserMedia({
        audio: rawConstraints,
        video: false,
      });
    } catch {
      // Fallback if a PC driver rejects exact deviceId or ideal channelCount
      this.liveStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
        },
        video: false,
      });
    }

    const track = this.liveStream.getAudioTracks()[0];
    const settings = track?.getSettings?.();
    if (settings?.deviceId) {
      this.selectedDeviceId = settings.deviceId;
    }
    this.liveActiveLabel = track?.label || 'PC Audio Driver Input';

    this.liveSourceNode = this.ctx.createMediaStreamSource(this.liveStream);
    this.liveSplitterNode = this.ctx.createChannelSplitter(2);
    this.liveCh1GainNode = this.ctx.createGain();
    this.liveCh2GainNode = this.ctx.createGain();

    const detectedChannels = settings?.channelCount ?? 1;
    if (detectedChannels < 2 && this.liveChannel === 'ch2') {
      this.liveChannel = 'ch1';
    }
    const g1 = this.liveChannel === 'ch1' ? 1.0 : this.liveChannel === 'sum' ? 0.707 : 0.0;
    const g2 = this.liveChannel === 'ch2' ? 1.0 : this.liveChannel === 'sum' ? 0.707 : 0.0;
    this.liveCh1GainNode.gain.value = g1;
    this.liveCh2GainNode.gain.value = g2;

    this.liveSourceNode.connect(this.liveSplitterNode);
    this.liveSplitterNode.connect(this.liveCh1GainNode, 0);
    this.liveSplitterNode.connect(this.liveCh2GainNode, 1);
    this.liveCh1GainNode.connect(this.inputBusNode);
    this.liveCh2GainNode.connect(this.inputBusNode);
  }

  private teardownLiveInput(): void {
    if (this.liveCh1GainNode) {
      try {
        this.liveCh1GainNode.disconnect();
      } catch {
        // ignore
      }
      this.liveCh1GainNode = null;
    }
    if (this.liveCh2GainNode) {
      try {
        this.liveCh2GainNode.disconnect();
      } catch {
        // ignore
      }
      this.liveCh2GainNode = null;
    }
    if (this.liveSplitterNode) {
      try {
        this.liveSplitterNode.disconnect();
      } catch {
        // ignore
      }
      this.liveSplitterNode = null;
    }
    if (this.liveSourceNode) {
      try {
        this.liveSourceNode.disconnect();
      } catch {
        // ignore
      }
      this.liveSourceNode = null;
    }
    if (this.liveStream) {
      for (const track of this.liveStream.getTracks()) {
        track.stop();
      }
      this.liveStream = null;
    }
    this.liveActiveLabel = null;
  }

  public readTunerSnapshot(): TunerSnapshot {
    if (
      this.cmoneyParams.bypassed ||
      !this.ctx ||
      !this.tunerAnalyser ||
      !this.tunerFloatBuf ||
      this.ctx.state !== 'running'
    ) {
      return IDLE_TUNER_SNAPSHOT;
    }
    this.tunerAnalyser.getFloatTimeDomainData(this.tunerFloatBuf);
    return detectGuitarPitch(this.tunerFloatBuf, this.ctx.sampleRate, this.cmoneyParams.referenceHz);
  }

  public updateSilencerParams(next: Partial<SilencerParams>): void {
    this.params = { ...this.params, ...next };
    this.syncWorkletParams();
  }

  public updateCMoneyParams(next: Partial<CMoneyParams>): void {
    this.cmoneyParams = { ...this.cmoneyParams, ...next };
    this.syncWorkletParams();
  }

  public updateMxr109Params(next: Partial<Mxr109Params>): void {
    this.mxr109Params = { ...this.mxr109Params, ...next };
    this.syncWorkletParams();
  }

  public updatePedalRouting(next: PedalRoutingConfig): void {
    this.routing = {
      preOrder: [...next.preOrder],
      postOrder: [...next.postOrder],
    };
    this.syncWorkletRouting();
  }

  private syncWorkletRouting(): void {
    if (!this.workletNode) return;
    this.workletNode.port.postMessage({
      type: 'routing',
      preOrder: this.routing.preOrder.map((id) => PEDAL_WORKLET_INDEX[id]),
      postOrder: this.routing.postOrder.map((id) => PEDAL_WORKLET_INDEX[id]),
    });
  }

  public updateAmpParams(next: Amp4140Params): void {
    this.ampParams = next;
    this.syncWorkletParams();
  }

  public updateSm57Params(next: Partial<ShureSm57Params>): void {
    this.sm57Params = { ...this.sm57Params, ...next };
    this.syncWorkletParams();
  }

  public updateSm57JaguarParams(next: Partial<ShureSm57Params>): void {
    this.sm57JaguarParams = { ...this.sm57JaguarParams, ...next };
    this.syncWorkletParams();
  }

  public updateLct440BlParams(next: Partial<ShureSm57Params>): void {
    this.lct440BlParams = { ...this.lct440BlParams, ...next };
    this.syncWorkletParams();
  }

  public updateLct440BrParams(next: Partial<ShureSm57Params>): void {
    this.lct440BrParams = { ...this.lct440BrParams, ...next };
    this.syncWorkletParams();
  }

  public updateRoomMicParams(next: Partial<LewittLct240Params>): void {
    this.roomMicParams = { ...this.roomMicParams, ...next };
    this.syncWorkletParams();
  }

  private getEffectiveOutputGain(): number {
    if (!this.config.monitorEnabled) return 0.0;
    return 0.96 * Math.pow(10, this.config.outputGainDb / 20);
  }

  public updateConfig(next: Partial<PipelineConfig>): void {
    this.config = { ...this.config, ...next };
    if (next.riffPattern !== undefined) {
      this.simulator?.setPattern(next.riffPattern);
    }
    if (next.pickupNoiseFloorDb !== undefined) {
      this.simulator?.setNoiseFloorDb(next.pickupNoiseFloorDb);
    }
    if (
      (next.monitorEnabled !== undefined || next.outputGainDb !== undefined) &&
      this.masterGainNode &&
      this.ctx
    ) {
      this.masterGainNode.gain.setTargetAtTime(
        this.getEffectiveOutputGain(),
        this.ctx.currentTime,
        0.015
      );
    }
    this.syncWorkletParams();
  }

  public triggerTestPluck(): void {
    this.simulator?.triggerManualPluck();
  }

  public getLatencyMetrics(): LatencyMetrics {
    if (!this.ctx) {
      return {
        sampleRate: 48000,
        quantumSize: 128,
        baseLatencyMs: 0,
        outputLatencyMs: 0,
        totalLatencyMs: 0,
        contextState: 'uninitialized',
      };
    }

    const baseLatencyMs = (this.ctx.baseLatency ?? 0) * 1000;
    const outputLatencyMs =
      ((this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) * 1000;
    const quantumMs = (128 / this.ctx.sampleRate) * 1000;

    return {
      sampleRate: this.ctx.sampleRate,
      quantumSize: 128,
      baseLatencyMs,
      outputLatencyMs,
      totalLatencyMs: baseLatencyMs + outputLatencyMs + quantumMs,
      contextState: this.ctx.state,
    };
  }

  private syncWorkletParams(): void {
    if (!this.workletNode || !this.ctx) return;
    const now = this.ctx.currentTime;
    const params = this.workletNode.parameters;

    const setSmooth = (name: string, val: number) => {
      const p = params.get(name);
      if (p) {
        p.setTargetAtTime(val, now, 0.008);
      }
    };

    // CMoney Digital Tuner (when bypassed, audio always passes straight through)
    const effectiveMuted = !this.cmoneyParams.bypassed && this.cmoneyParams.muted;
    setSmooth('tunerMuted', effectiveMuted ? 1 : 0);

    // Noise Gate & Input Trim
    setSmooth('reductionDb', this.params.reductionDb);
    setSmooth('bypassed', this.params.bypassed ? 1 : 0);
    setSmooth('inputGain', Math.pow(10, this.config.inputGainDb / 20));

    // MXR M109 Six Band Graphic Equalizer
    setSmooth('mxrBypassed', this.mxr109Params.bypassed ? 1 : 0);
    setSmooth('mxr100', this.mxr109Params.band100);
    setSmooth('mxr200', this.mxr109Params.band200);
    setSmooth('mxr400', this.mxr109Params.band400);
    setSmooth('mxr800', this.mxr109Params.band800);
    setSmooth('mxr1k6', this.mxr109Params.band1k6);
    setSmooth('mxr3k2', this.mxr109Params.band3k2);

    // 4140 6L6 Amp
    const activeCh = this.ampParams.channels[this.ampParams.activeChannel];
    const operate = this.ampParams.powerOn ? 1 : 0;

    setSmooth('ampOperate', operate);
    setSmooth('ampChannel', this.ampParams.activeChannel);
    setSmooth('ampGain', activeCh.gain);
    setSmooth('ampLow', activeCh.low);
    setSmooth('ampMid', activeCh.mid);
    setSmooth('ampHigh', activeCh.high);
    setSmooth('ampVolume', activeCh.volume);
    setSmooth('ampMasterVolume', this.ampParams.masterVolume);
    setSmooth('ampPresence', this.ampParams.presence);
    setSmooth('ampResonance', this.ampParams.resonance);

    // Cabinet IR offload + Fallback Close Microphone parameters
    const anyCloseMicActive =
      this.sm57Params.enabled ||
      this.sm57JaguarParams.enabled ||
      this.lct440BlParams.enabled ||
      this.lct440BrParams.enabled;
    setSmooth('cabIrActive', this.cabIrLoaded ? 1 : 0);
    setSmooth('micEnabled', anyCloseMicActive ? 1 : 0);
    setSmooth('micAxis', this.sm57Params.axis);
    setSmooth('micDist', this.sm57Params.distance);

    // Sync post-IR Web Audio nodes (CMoney mute tail cut + 4-Mic 4x12 X-Pattern shaping)
    this.postMuteGainNode?.gain.setTargetAtTime(
      effectiveMuted ? 0.0 : 1.0,
      now,
      0.008
    );

    if (this.micDryGainNode) {
      const allMicsOff = !anyCloseMicActive && !this.roomMicParams.enabled;
      this.micDryGainNode.gain.setTargetAtTime(allMicsOff ? 1.0 : 0.0, now, 0.012);
    }

    // Equal-power 4-close-mic headroom compensation so summing both SM57s + both LCT 440s stays huge without clipping
    const m1ActiveLvl = this.cabIrLoaded && this.sm57Params.enabled ? this.sm57Params.level : 0;
    const m2ActiveLvl =
      this.cabIrLoaded && this.sm57JaguarParams.enabled ? this.sm57JaguarParams.level : 0;
    const m3ActiveLvl =
      this.cabIrLoaded && this.lct440BlParams.enabled ? this.lct440BlParams.level : 0;
    const m4ActiveLvl =
      this.cabIrLoaded && this.lct440BrParams.enabled ? this.lct440BrParams.level : 0;
    const closeActiveSum = m1ActiveLvl + m2ActiveLvl + m3ActiveLvl + m4ActiveLvl;
    const closeHeadroomScale =
      closeActiveSum > 1.0 ? 1 / Math.sqrt(closeActiveSum * 1.1) : 1.0;

    const syncCloseMicBus = (
      bus: NonNullable<typeof this.sm57V30Bus> | null,
      mic: ShureSm57Params
    ) => {
      if (!bus) return;
      const isLct440 = bus.micVoicing === 'lct440';
      const axis = mic.axis;
      const dist = mic.distance;
      const irPos = mic.irPosition;
      const isMesaPos1 = irPos === 'mesa-pos1';
      const axisDelta = isMesaPos1 ? axis - 0.22 : 0;
      const distDelta = dist - 0.14;

      // Compute active position IR blend weights
      const weights: Record<Sm57IrKey, number> = {
        'mesa-pos1': 0,
        center: 0,
        'off-3cm': 0,
        'off-5cm': 0,
        'off-8cm': 0,
      };
      if (irPos === 'axis-blend') {
        const clamped = Math.max(0, Math.min(1, axis));
        if (clamped <= 0.35) {
          const t = clamped / 0.35;
          weights.center = 1 - t;
          weights['off-3cm'] = t;
        } else if (clamped <= 0.65) {
          const t = (clamped - 0.35) / 0.3;
          weights['off-3cm'] = 1 - t;
          weights['off-5cm'] = t;
        } else {
          const t = (clamped - 0.65) / 0.35;
          weights['off-5cm'] = 1 - t;
          weights['off-8cm'] = t;
        }
      } else {
        weights[irPos] = 1;
      }
      for (const key of SM57_IR_KEYS) {
        bus.irMixGains.get(key)?.gain.setTargetAtTime(weights[key], now, 0.015);
      }

      if (isLct440) {
        // Lewitt LCT 440 PURE (1" Gold-Sputtered Large-Diaphragm Condenser tuned for deep, tight low-end capture)
        bus.reampHpfNode.frequency.setTargetAtTime(
          Math.max(42, 46 + distDelta * 12),
          now,
          0.015
        );

        // Deep large-diaphragm 128 Hz low-shelf proximity weight (strongest flush on grille)
        const lctProxDb = 3.4 + (distDelta <= 0 ? -distDelta * 6.0 : -distDelta * 2.8);
        bus.proxNode.gain.setTargetAtTime(lctProxDb, now, 0.015);

        // Smooth upper-mid recession so LCT 440 supports the SM57s from underneath without mid clutter
        const lctMidDeltaDb = -3.2 + (axisDelta <= 0 ? -axisDelta * 3.5 : -axisDelta * 2.4);
        bus.toneDeltaNode.gain.setTargetAtTime(lctMidDeltaDb, now, 0.015);

        // Silky high-end roll-off for pure low-end girth and zero fizz
        const lctShelfDb = -4.4 - Math.max(0, axisDelta) * 2.8;
        bus.highShelfNode.gain.setTargetAtTime(lctShelfDb, now, 0.015);

        const lctAirCutoffHz =
          axisDelta <= 0
            ? Math.min(4900, 4500 - axisDelta * 1100)
            : Math.max(3000, 4500 - (axisDelta / 0.78) * 1400 - Math.max(0, distDelta) * 500);
        bus.airLpfNode.frequency.setTargetAtTime(lctAirCutoffHz, now, 0.015);
      } else {
        // Shure SM57 Close Dynamic Voicing
        bus.reampHpfNode.frequency.setTargetAtTime(
          Math.max(76, 84 + distDelta * 14),
          now,
          0.015
        );

        // 112 Hz chesty palm-mute thump + proximity trim
        const proxDb = 2.4 + (distDelta <= 0 ? -distDelta * 5.0 : -distDelta * 2.5);
        bus.proxNode.gain.setTargetAtTime(proxDb, now, 0.015);

        // 2.15 kHz glare control + cap-to-edge modulation for Mesa Pos 1
        const toneDeltaDb = -3.8 + (axisDelta <= 0 ? -axisDelta * 6.0 : -axisDelta * 3.2);
        bus.toneDeltaNode.gain.setTargetAtTime(toneDeltaDb, now, 0.015);

        // Smooth dynamic-mic top-end rolloff
        const shelfDb = -4.2 - Math.max(0, axisDelta) * 3.0;
        bus.highShelfNode.gain.setTargetAtTime(shelfDb, now, 0.015);

        const airCutoffHz =
          axisDelta <= 0
            ? Math.min(6400, 6000 - axisDelta * 1600)
            : Math.max(3900, 6000 - (axisDelta / 0.78) * 2100 - Math.max(0, distDelta) * 600);
        bus.airLpfNode.frequency.setTargetAtTime(airCutoffHz, now, 0.015);
      }

      // 4x12 X-Pattern Speaker Voicing Morph: Celestion V30 (0) <-> Randall Jaguar Cowboys From Hell (1) + Bottom-Row Floor Coupling
      const { jaguarWeight, bottomRowWeight } = analyzeXPatternMicPosition(mic.posX, mic.posY);
      bus.xLowPunchNode.gain.setTargetAtTime(
        jaguarWeight * 2.4 + bottomRowWeight * (isLct440 ? 1.8 : 1.3),
        now,
        0.015
      );
      bus.xMudTightNode.gain.setTargetAtTime(jaguarWeight * -2.6, now, 0.015);
      bus.xMidScoopNode.gain.setTargetAtTime(jaguarWeight * -3.6, now, 0.015);
      bus.xCfhGrindNode.gain.setTargetAtTime(jaguarWeight * (isLct440 ? 1.8 : 3.0), now, 0.015);
      bus.xV30RelaxNode.gain.setTargetAtTime(jaguarWeight * -2.2, now, 0.015);
      bus.xBiteNode.gain.setTargetAtTime(
        jaguarWeight * (isLct440 ? 2.1 : 3.6) - bottomRowWeight * 0.6,
        now,
        0.015
      );
      bus.xSmoothTopNode.gain.setTargetAtTime(jaguarWeight * -1.4, now, 0.015);

      // Tight iso reflections only when pulled back from grille
      const isoBleed = Math.max(0, distDelta) * (isLct440 ? 0.085 : 0.065);
      bus.directIsoGainNode.gain.setTargetAtTime(1.0 - isoBleed * 0.5, now, 0.015);
      bus.isoRoomGainNode.gain.setTargetAtTime(isoBleed, now, 0.015);

      const levelTrim =
        ((isLct440 ? 1.16 : 1.22) - Math.max(0, distDelta) * 0.14) *
        mic.level *
        closeHeadroomScale;
      bus.wetGainNode.gain.setTargetAtTime(
        this.cabIrLoaded && mic.enabled ? levelTrim : 0.0,
        now,
        0.012
      );
    };

    syncCloseMicBus(this.sm57V30Bus, this.sm57Params);
    syncCloseMicBus(this.sm57JaguarBus, this.sm57JaguarParams);
    syncCloseMicBus(this.lct440BlBus, this.lct440BlParams);
    syncCloseMicBus(this.lct440BrBus, this.lct440BrParams);

    // Sync LCT240 Room Condenser Microphone (LCT 240 Reamp Spectral Match + 90–130 sq ft studio room)
    if (
      this.roomDelayNode &&
      this.roomLowShelfNode &&
      this.roomAirLpfNode &&
      this.roomSmallGainNode &&
      this.roomLargeGainNode &&
      this.roomDirectGainNode &&
      this.roomAmbienceGainNode &&
      this.roomMixGainNode
    ) {
      const sqFt = Math.max(90, Math.min(130, this.roomMicParams.roomSizeSqFt ?? 110));
      const sizeNorm = (sqFt - 90) / 40; // 0 = 90 sq ft, 1 = 130 sq ft

      // Equal-power crossfade between 90 sq ft and 130 sq ft acoustic room impulses (zero click while dragging)
      this.roomSmallGainNode.gain.setTargetAtTime(Math.cos(sizeNorm * Math.PI * 0.5), now, 0.02);
      this.roomLargeGainNode.gain.setTargetAtTime(Math.sin(sizeNorm * Math.PI * 0.5), now, 0.02);

      // Subtle low-end modal shift: tighter 90 sq ft boundary loading vs cleaner, deeper 130 sq ft room
      this.roomLowShelfNode.frequency.setTargetAtTime(88 - sizeNorm * 12, now, 0.02);
      this.roomLowShelfNode.gain.setTargetAtTime(2.35 - sizeNorm * 0.7, now, 0.02);

      const distFt = Math.max(2, Math.min(10, this.roomMicParams.distanceFt));
      // Speed of sound in studio room (~1125 ft/s): 2ft ~ 1.8ms, 10ft ~ 8.9ms
      const delaySec = distFt / 1125;
      this.roomDelayNode.delayTime.setTargetAtTime(delaySec, now, 0.02);

      // Smooth warm LCT 240 room top-end with zero distortion sizzle (breathes slightly more in 130 sq ft room)
      const airCutoffHz = 6650 + sizeNorm * 350 - ((distFt - 2) / 8) * 1650;
      this.roomAirLpfNode.frequency.setTargetAtTime(airCutoffHz, now, 0.02);

      // Polar pattern + room size scale direct-cab focus vs studio room reflection bloom
      const pattern = this.roomMicParams.polarPattern;
      const directAmt = pattern === 'cardioid' ? 0.74 : pattern === 'wide-cardioid' ? 0.60 : 0.44;
      const baseRoomAmt = pattern === 'cardioid' ? 0.34 : pattern === 'wide-cardioid' ? 0.54 : 0.78;
      const roomSizeScale = 0.92 + sizeNorm * 0.22; // 90 sq ft tighter -> 130 sq ft more open bloom
      this.roomDirectGainNode.gain.setTargetAtTime(directAmt, now, 0.015);
      this.roomAmbienceGainNode.gain.setTargetAtTime(baseRoomAmt * roomSizeScale, now, 0.015);

      const roomMixLevel = this.roomMicParams.enabled ? this.roomMicParams.mix * 1.24 : 0.0;
      this.roomMixGainNode.gain.setTargetAtTime(roomMixLevel, now, 0.012);
    }
  }

  public dispose(): void {
    this.simulator?.stop();
    this.stopUploadedSource(false);
    this.teardownLiveInput();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
