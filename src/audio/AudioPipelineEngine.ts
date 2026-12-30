import { analyzeXPatternMicPosition } from './cabXPattern';
import { encodeAudioBufferToMp3 } from './mp3Encoder';
import { PhDoomTestRiffSynth } from './phDoomRiffSynth';
import { detectGuitarPitch, IDLE_TUNER_SNAPSHOT } from './pitchDetector';
import { GuitarRiffSimulator } from './riffSynthesizer';
import { SILENCER_WORKLET_CODE } from './silencerWorkletCode';
import type {
  Amp4140Params,
  AudioDeviceInfo,
  BossChorusParams,
  BossDelayParams,
  BossMt2Params,
  BossReverbParams,
  CMoneyParams,
  InputSourceMode,
  LatencyMetrics,
  LewittLct240Params,
  LiveInputChannel,
  Mxr109Params,
  PedalId,
  PhDoomKeyRoot,
  PhDoomParams,
  PipelineConfig,
  RiffPattern,
  ShureSm57Params,
  SilencerParams,
  SlimeDParams,
  Sm57IrPosition,
  TelemetrySnapshot,
  TunerSnapshot,
  UploadedRiffState,
  VitaminDParams,
} from './types';

export interface PedalRoutingConfig {
  preOrder: PedalId[];
  postOrder: PedalId[];
}

const PEDAL_WORKLET_INDEX: Record<PedalId, number> = {
  cmoney: 0,
  mxr109: 3,
  phdoom: 4,
  vitamind: 5,
  bossmt2: 6,
  bosschorus: 7,
  bossdelay: 8,
  bossreverb: 9,
};

const PH_DOOM_KEY_TO_PC: Record<PhDoomKeyRoot, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export type TelemetryListener = (snapshot: TelemetrySnapshot) => void;

type Sm57IrKey = Exclude<Sm57IrPosition, 'axis-blend'>;

const CABINET_IR_URL = '/assets/aistudio/Mesa_OS_4x12_57_m160_50656f74.wav';
const SM57_PRIMARY_IR_URL = '/assets/aistudio/Ola_Mesa_Oversize_4x12_M160_-_Cabclone_e3eacb3d.wav';

const SM57_IR_URLS: Record<Sm57IrKey, string> = {
  'mesa-pos1': '/assets/aistudio/Mesa_4x12_SPKR_1_position_1_b7da9e8e.wav',
  center: '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Center_aea2a24d.wav',
  'off-3cm': '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Off_3cm_bdf1e407.wav',
  'off-5cm': '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Off_5cm_5528baa9.wav',
  'off-8cm': '/assets/aistudio/Hesu_2x12_-_T75_-_440_-_Off_8cm_c2ead3ff.wav',
};

const SM57_IR_KEYS: Sm57IrKey[] = ['mesa-pos1', 'center', 'off-3cm', 'off-5cm', 'off-8cm'];

/**
 * Trim leading silence and normalize impulse polarity so the master reference IR
 * sits at an ultra-tight 0.18 ms pre-ring for minimal latency.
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
  // Ultra-tight 0.18 ms pre-ring keeps all IRs phase-locked at minimal latency
  const prePad = Math.round(0.00018 * raw.sampleRate);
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

/**
 * Sample-accurate cross-correlation time & polarity alignment against the master reference IR.
 * Guarantees that SM57, LCT 440 PURE, and LCT 240 Room IRs arrive at the exact same sample
 * with identical positive acoustic polarity — eliminating multi-mic comb filtering and hollow phase dips.
 */
function phaseAlignIrToReference(
  ctx: AudioContext,
  target: AudioBuffer,
  ref: AudioBuffer
): AudioBuffer {
  const sr = target.sampleRate;
  const refData = ref.getChannelData(0);
  const tgtData = target.getChannelData(0);

  // Compare the primary acoustic wavefront window (first 12 ms) across +/-3 ms lag range
  const windowLen = Math.min(refData.length, tgtData.length, Math.floor(sr * 0.012));
  const maxLag = Math.min(Math.floor(sr * 0.003), Math.max(8, Math.floor(windowLen * 0.45)));

  // Gentle 1-pole lowpass weighting (~2.8 kHz) focuses alignment on the core guitar body & midrange wavefront
  const lpAlpha = Math.exp((-2 * Math.PI * 2800) / sr);
  const refFilt = new Float32Array(windowLen);
  const tgtFilt = new Float32Array(windowLen);
  let rLp = 0;
  let tLp = 0;
  for (let i = 0; i < windowLen; i++) {
    rLp = lpAlpha * rLp + (1 - lpAlpha) * refData[i];
    tLp = lpAlpha * tLp + (1 - lpAlpha) * tgtData[i];
    refFilt[i] = rLp;
    tgtFilt[i] = tLp;
  }

  let bestLag = 0;
  let bestSignedCorr = 0;
  let bestAbsCorr = -1;

  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let dot = 0;
    let eRef = 0;
    let eTgt = 0;
    const iStart = Math.max(0, -lag);
    const iEnd = Math.min(windowLen, windowLen - lag);
    for (let i = iStart; i < iEnd; i++) {
      const r = refFilt[i];
      const t = tgtFilt[i + lag];
      dot += r * t;
      eRef += r * r;
      eTgt += t * t;
    }
    const denom = Math.sqrt(eRef * eTgt);
    const corr = denom > 1e-12 ? dot / denom : 0;
    const absCorr = Math.abs(corr);
    if (absCorr > bestAbsCorr) {
      bestAbsCorr = absCorr;
      bestSignedCorr = corr;
      bestLag = lag;
    }
  }

  const polarity = bestSignedCorr < 0 ? -1 : 1;
  const outLen = target.length;
  const aligned = ctx.createBuffer(target.numberOfChannels, outLen, sr);

  for (let c = 0; c < target.numberOfChannels; c++) {
    const src = target.getChannelData(c);
    const dst = aligned.getChannelData(c);
    for (let i = 0; i < outLen; i++) {
      const srcIdx = i + bestLag;
      dst[i] = srcIdx >= 0 && srcIdx < src.length ? src[srcIdx] * polarity : 0;
    }
  }
  return aligned;
}

/** Ultra-tight 95ms damped impulse for a very well-isolated guitar cab in an 8x10 treated iso room */
function createIsoBooth8x10Impulse(ctx: BaseAudioContext): AudioBuffer {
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
function createStudioRoomImpulse(ctx: BaseAudioContext, areaSqFt: number): AudioBuffer {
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
  private liveInputLatencyMs = 0;
  private masterGainNode: GainNode | null = null;

  // Dedicated Shure SM57 primary IR convolver (Ola Mesa Oversize 4x12 M160 CabClone) + shared position convolvers (phase-locked)
  private sm57PrimaryIrConvolver: ConvolverNode | null = null;
  private sm57IrConvolvers = new Map<Sm57IrKey, ConvolverNode>();
  private cabConvolverNode: ConvolverNode | null = null;
  private irDryGainNode: GainNode | null = null;
  private irWetGainNode: GainNode | null = null;
  private micDryGainNode: GainNode | null = null;

  // 2 Phase-Locked Close Microphone Buses (Shure SM57 on TL V30 + Lewitt LCT 440 PURE on TR Randall Jaguar)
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
    pannerNode: StereoPannerNode;
  } | null = null;

  private lct440JaguarBus: typeof this.sm57V30Bus = null;

  // SlimeD Flanger/Doubler + 40W Power Amp Stage (powering Cabinet 2 / Shure SM57 V30 bus)
  private slimeDInputNode: GainNode | null = null;
  private slimeDDryGainNode: GainNode | null = null;
  private slimeDWetGainNode: GainNode | null = null;
  private slimeDDelayNode: DelayNode | null = null;
  private slimeDFeedbackGainNode: GainNode | null = null;
  private slimeDInvertGainNode: GainNode | null = null;
  private slimeDLfoNode: OscillatorNode | null = null;
  private slimeDLfoDepthNode: GainNode | null = null;
  private slimeDPowerAmpGainNode: GainNode | null = null;

  // LCT 240 PRO Movable Studio Room Condenser Bus (0 ms Phase-Locked Direct Focus + Distance-Delayed Diffuse Room Reflections)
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
  private roomPannerNode: StereoPannerNode | null = null;
  private roomMixGainNode: GainNode | null = null;
  private roomCab1SendGainNode: GainNode | null = null;
  private roomCab2SendGainNode: GainNode | null = null;
  private roomCab1PannerNode: StereoPannerNode | null = null;
  private roomCab2PannerNode: StereoPannerNode | null = null;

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

  private phDoomSynth: PhDoomTestRiffSynth | null = null;
  private listeners = new Set<TelemetryListener>();
  private params: SilencerParams;
  private cmoneyParams: CMoneyParams;
  private mxr109Params: Mxr109Params;
  private phDoomParams: PhDoomParams;
  private vitaminDParams: VitaminDParams;
  private bossMt2Params: BossMt2Params;
  private bossChorusParams: BossChorusParams;
  private bossDelayParams: BossDelayParams;
  private bossReverbParams: BossReverbParams;
  private ampParams: Amp4140Params;
  private slimeDParams: SlimeDParams;
  private sm57Params: ShureSm57Params;
  private lct440Params: ShureSm57Params;
  private roomMicParams: LewittLct240Params;
  private routing: PedalRoutingConfig = {
    preOrder: ['cmoney', 'mxr109', 'phdoom', 'vitamind', 'bossmt2'],
    postOrder: ['bosschorus', 'bossdelay', 'bossreverb'],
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
    initialPhDoomParams: PhDoomParams,
    initialAmpParams: Amp4140Params,
    initialSm57Params: ShureSm57Params,
    initialLct440Params: ShureSm57Params,
    initialRoomMicParams: LewittLct240Params,
    initialConfig: PipelineConfig,
    initialRouting?: PedalRoutingConfig,
    initialVitaminDParams?: VitaminDParams,
    initialBossParams?: {
      bossmt2?: BossMt2Params;
      bosschorus?: BossChorusParams;
      bossdelay?: BossDelayParams;
      bossreverb?: BossReverbParams;
    }
  ) {
    this.params = { ...initialParams };
    this.cmoneyParams = { ...initialCMoneyParams };
    this.mxr109Params = { ...initialMxr109Params };
    this.phDoomParams = { ...initialPhDoomParams };
    this.vitaminDParams = initialVitaminDParams
      ? { ...initialVitaminDParams }
      : {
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
    this.bossMt2Params = initialBossParams?.bossmt2
      ? { ...initialBossParams.bossmt2 }
      : {
          bypassed: true,
          level: 0.54,
          dist: 0.72,
        };
    this.bossChorusParams = initialBossParams?.bosschorus
      ? { ...initialBossParams.bosschorus }
      : {
          bypassed: true,
          rate: 0.34,
          flangerDepth: 0.58,
          chorusDepth: 0.52,
        };
    this.bossDelayParams = initialBossParams?.bossdelay
      ? { ...initialBossParams.bossdelay }
      : {
          bypassed: true,
          level: 0.45,
          time: 0.56,
        };
    this.bossReverbParams = initialBossParams?.bossreverb
      ? { ...initialBossParams.bossreverb }
      : {
          bypassed: true,
          level: 0.38,
          time: 0.48,
        };
    this.ampParams = { ...initialAmpParams };
    this.slimeDParams = {
      powerOn: true,
      bypassed: true,
      mode: 'doubler',
      manual: 0.42,
      width: 0.45,
      speed: 0.25,
      mix: 0.5,
      invert: false,
      regen: 0.3,
      waveform: 'sine',
      powerAmpOn: true,
      powerAmpLevel: 0.85,
    };
    this.sm57Params = { ...initialSm57Params };
    this.lct440Params = { ...initialLct440Params };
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

      // Lock onto lowest hardware audio buffer quantum (latencyHint: 0) at studio-grade >=48 kHz clock.
      // Preserves native 48 kHz / 96 kHz interface clocks with zero OS software resampling buffers,
      // and upgrades sub-48 kHz defaults (e.g., 44.1 kHz) to 48 kHz for crisp metal clarity & lower quantum ms.
      const createOptimalAudioContext = async (): Promise<AudioContext> => {
        let candidate: AudioContext;
        try {
          candidate = new AudioCtx({ latencyHint: 0 });
        } catch {
          candidate = new AudioCtx({ latencyHint: 'interactive' });
        }

        if (candidate.sampleRate < 48000) {
          try {
            const upgraded = new AudioCtx({ latencyHint: 0, sampleRate: 48000 });
            if (upgraded.sampleRate >= 48000) {
              candidate.close().catch(() => {});
              return upgraded;
            }
            upgraded.close().catch(() => {});
          } catch {
            // Keep hardware default if driver rejects explicit 48 kHz
          }
        }
        return candidate;
      };

      const ctx = await createOptimalAudioContext();
      this.ctx = ctx;

      const blob = new Blob([SILENCER_WORKLET_CODE], { type: 'application/javascript' });
      const workletUrl = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }

      // Dedicated mono electric-guitar DI input eliminates stereo upmix/downmix overhead
      this.workletNode = new AudioWorkletNode(ctx, 'silencer-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 1,
        channelCountMode: 'explicit',
        channelInterpretation: 'discrete',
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

      // Dedicated Shure SM57 primary IR (Ola Mesa Oversize 4x12 M160 CabClone) + shared position convolvers
      this.sm57PrimaryIrConvolver = this.ctx.createConvolver();
      this.sm57PrimaryIrConvolver.normalize = true;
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

        // Matched phase-coherent 56 Hz HPF across ALL 3 microphones (0 deg differential low-end phase shift)
        const reampHpfNode = ctxLocal.createBiquadFilter();
        reampHpfNode.type = 'highpass';
        reampHpfNode.frequency.value = 56;
        reampHpfNode.Q.value = 0.707;

        // SM57: tight 115 Hz punch | LCT 440 PURE: 1" gold large-diaphragm 104 Hz deep palm-mute authority
        const proxNode = ctxLocal.createBiquadFilter();
        proxNode.type = isLct440 ? 'lowshelf' : 'peaking';
        proxNode.frequency.value = isLct440 ? 108 : 115;
        proxNode.Q.value = 1.05;

        // Low-mid clarity (keeps both mics tight and interlocking without mud)
        const mudDipNode = ctxLocal.createBiquadFilter();
        mudDipNode.type = 'peaking';
        mudDipNode.frequency.value = isLct440 ? 225 : 240;
        mudDipNode.Q.value = 1.15;
        mudDipNode.gain.value = isLct440 ? -2.4 : -3.4;

        // SM57 (V30): 880 Hz vocal growl | LCT 440 PURE (Jaguar): 1.35 kHz harmonic authority & tightness
        const midGrowlNode = ctxLocal.createBiquadFilter();
        midGrowlNode.type = 'peaking';
        midGrowlNode.frequency.value = isLct440 ? 1350 : 880;
        midGrowlNode.Q.value = 1.05;
        midGrowlNode.gain.value = isLct440 ? 1.6 : 1.8;

        // Complementary presence focus (V30 crisp 2.2 kHz vs LCT 440 smooth 2.4 kHz clarity)
        const toneDeltaNode = ctxLocal.createBiquadFilter();
        toneDeltaNode.type = 'peaking';
        toneDeltaNode.frequency.value = isLct440 ? 2400 : 2150;
        toneDeltaNode.Q.value = 1.05;

        // Phase-gentle high shelf handles cap-to-edge warmth & condenser sheen without shifting steep LPF phase
        const highShelfNode = ctxLocal.createBiquadFilter();
        highShelfNode.type = 'highshelf';
        highShelfNode.frequency.value = isLct440 ? 4800 : 4600;

        // Matched 7.2 kHz Butterworth LPF across BOTH close mics (0 deg differential upper-band phase shift)
        const airLpfNode = ctxLocal.createBiquadFilter();
        airLpfNode.type = 'lowpass';
        airLpfNode.frequency.value = 7200;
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
          const conv =
            !isLct440 && key === 'mesa-pos1'
              ? this.sm57PrimaryIrConvolver!
              : this.sm57IrConvolvers.get(key)!;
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

        const pannerNode = this.ctx!.createStereoPanner();
        pannerNode.pan.value = Math.max(-1, Math.min(1, initialMic.pan ?? 0));

        xSmoothTopNode.connect(directIsoGainNode);
        xSmoothTopNode.connect(isoConvolverNode);
        isoConvolverNode.connect(isoRoomGainNode);

        if (micVoicing === 'lct440') {
          directIsoGainNode.connect(wetGainNode);
          isoRoomGainNode.connect(wetGainNode);
          wetGainNode.connect(pannerNode);
          pannerNode.connect(this.postMuteGainNode!);
        }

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
          pannerNode,
        };
      };

      // Connect Worklet output once into the dedicated SM57 primary IR & shared position convolvers
      this.workletNode.connect(this.sm57PrimaryIrConvolver);
      for (const key of SM57_IR_KEYS) {
        this.workletNode.connect(this.sm57IrConvolvers.get(key)!);
      }

      // Build 2 phase-locked studio close mic buses (zero redundant close-mic phasing):
      // Cab 2 (SlimeD 40W Power Amp): Shure SM57 on TL Celestion Vintage 30
      // Cab 1 (The Silencer Tube Head): Lewitt LCT 440 PURE on TR Randall Jaguar CFH
      this.sm57V30Bus = createCloseMicBus(this.sm57Params, 'sm57');
      this.lct440JaguarBus = createCloseMicBus(this.lct440Params, 'lct440');

      // SlimeD Flanger/Doubler + 40W Power Amp Stage feeding Cabinet 2 (SM57 V30 bus)
      this.slimeDInputNode = this.ctx.createGain();
      this.slimeDDryGainNode = this.ctx.createGain();
      this.slimeDWetGainNode = this.ctx.createGain();
      this.slimeDDelayNode = this.ctx.createDelay(0.12);
      this.slimeDFeedbackGainNode = this.ctx.createGain();
      this.slimeDInvertGainNode = this.ctx.createGain();
      this.slimeDLfoNode = this.ctx.createOscillator();
      this.slimeDLfoNode.type = 'sine';
      this.slimeDLfoNode.frequency.value = 0.8;
      this.slimeDLfoDepthNode = this.ctx.createGain();
      this.slimeDLfoDepthNode.gain.value = 0.002;
      this.slimeDPowerAmpGainNode = this.ctx.createGain();

      // Feed SlimeD pre-close-mic-fader so Cabinet 2 stays live in the room even when SM57 close mic is muted
      this.sm57V30Bus.directIsoGainNode.connect(this.slimeDInputNode);
      this.sm57V30Bus.isoRoomGainNode.connect(this.slimeDInputNode);
      // Dry path
      this.slimeDInputNode.connect(this.slimeDDryGainNode);
      this.slimeDDryGainNode.connect(this.slimeDPowerAmpGainNode);
      // Wet modulated delay path with regen feedback & phase invert
      this.slimeDInputNode.connect(this.slimeDDelayNode);
      this.slimeDDelayNode.connect(this.slimeDFeedbackGainNode);
      this.slimeDFeedbackGainNode.connect(this.slimeDDelayNode);
      this.slimeDDelayNode.connect(this.slimeDInvertGainNode);
      this.slimeDInvertGainNode.connect(this.slimeDWetGainNode);
      this.slimeDWetGainNode.connect(this.slimeDPowerAmpGainNode);
      // LFO modulation into delay time
      this.slimeDLfoNode.connect(this.slimeDLfoDepthNode);
      this.slimeDLfoDepthNode.connect(this.slimeDDelayNode.delayTime);
      this.slimeDLfoNode.start();
      // Power amp stage output -> SM57 close-mic fader -> Cab 2 stereo panner -> master post-mute bus
      this.slimeDPowerAmpGainNode.connect(this.sm57V30Bus.wetGainNode);
      this.sm57V30Bus.wetGainNode.connect(this.sm57V30Bus.pannerNode);
      this.sm57V30Bus.pannerNode.connect(this.postMuteGainNode!);

      // Mic 3: Lewitt LCT 240 PRO Movable Studio Room Condenser (0 ms Phase-Locked Direct Focus + Distance-Delayed Diffuse Reflections)
      this.roomDelayNode = this.ctx.createDelay(0.1);

      // Matched 56 Hz Butterworth HPF identical to SM57 & LCT 440 (zero low-end phase cancellation)
      this.roomHpfNode = this.ctx.createBiquadFilter();
      this.roomHpfNode.type = 'highpass';
      this.roomHpfNode.frequency.value = 56;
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
      this.roomPannerNode = this.ctx.createStereoPanner();
      this.roomPannerNode.pan.value = 0;
      this.roomMixGainNode = this.ctx.createGain();
      this.roomCab1SendGainNode = this.ctx.createGain();
      this.roomCab1SendGainNode.gain.value = 0.65;
      this.roomCab2SendGainNode = this.ctx.createGain();
      this.roomCab2SendGainNode.gain.value = 0.65;
      this.roomCab1PannerNode = this.ctx.createStereoPanner();
      this.roomCab1PannerNode.pan.value = 0;
      this.roomCab2PannerNode = this.ctx.createStereoPanner();
      this.roomCab2PannerNode.pan.value = 0;

      this.inputBusNode.connect(this.tunerAnalyser);
      this.inputBusNode.connect(this.workletNode);

      // Fallback branch
      this.workletNode.connect(this.irDryGainNode);
      this.irDryGainNode.connect(this.postMuteGainNode);

      // LCT 240 PRO Room Condenser Bus & All-Mics-Off Fallback
      this.workletNode.connect(this.cabConvolverNode);
      this.cabConvolverNode.connect(this.irWetGainNode);

      this.irWetGainNode.connect(this.micDryGainNode);
      this.micDryGainNode.connect(this.postMuteGainNode);

      // Twin-Cabinet Acoustic Room Feed:
      // Cab 1 (The Silencer) + Cab 2 (SlimeD 40W) both sum naturally into LCT 240 PRO Room Mic with stereo perspective
      this.irWetGainNode.connect(this.roomCab1SendGainNode);
      this.roomCab1SendGainNode.connect(this.roomCab1PannerNode);
      this.roomCab1PannerNode.connect(this.roomHpfNode);
      this.slimeDPowerAmpGainNode.connect(this.roomCab2SendGainNode);
      this.roomCab2SendGainNode.connect(this.roomCab2PannerNode);
      this.roomCab2PannerNode.connect(this.roomHpfNode);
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

      // Direct room focus stays at 0 ms (sample-accurate phase-locked to SM57 + LCT 440 -> ZERO comb filtering!)
      this.roomXBiteNode.connect(this.roomDirectGainNode);
      this.roomDirectGainNode.connect(this.roomPannerNode);

      // Physical distance time-of-flight delay (2-10 ft) feeds ONLY the diffuse stereo studio room convolvers
      this.roomXBiteNode.connect(this.roomDelayNode);
      this.roomDelayNode.connect(this.roomReverbSmallConvolverNode);
      this.roomReverbSmallConvolverNode.connect(this.roomSmallGainNode);
      this.roomSmallGainNode.connect(this.roomAmbienceGainNode);

      this.roomDelayNode.connect(this.roomReverbLargeConvolverNode);
      this.roomReverbLargeConvolverNode.connect(this.roomLargeGainNode);
      this.roomLargeGainNode.connect(this.roomAmbienceGainNode);

      this.roomAmbienceGainNode.connect(this.roomPannerNode);
      this.roomPannerNode.connect(this.roomMixGainNode);
      this.roomMixGainNode.connect(this.postMuteGainNode);

      // Post-Cabinet Dedicated Electric Guitar Bandwidth & De-Harshing EQ (tight 58 Hz - 5.8 kHz guitar focus, zero fizz)
      // 1. Low End: 58 Hz electric-guitar sub-rumble floor (locks palm-mute 75-140 Hz punch) + narrow 165 Hz boom dip
      this.deHarshSubHpfNode = this.ctx.createBiquadFilter();
      this.deHarshSubHpfNode.type = 'highpass';
      this.deHarshSubHpfNode.frequency.value = 58;
      this.deHarshSubHpfNode.Q.value = 0.707;

      this.deHarshFlubDipNode = this.ctx.createBiquadFilter();
      this.deHarshFlubDipNode.type = 'peaking';
      this.deHarshFlubDipNode.frequency.value = 160;
      this.deHarshFlubDipNode.Q.value = 2.8;
      this.deHarshFlubDipNode.gain.value = -2.4;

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

      // 3. High End: kills 5.4 kHz sandpaper sizzle + crisp 5.8 kHz electric guitar speaker ceiling
      this.deHarshSizzleNode = this.ctx.createBiquadFilter();
      this.deHarshSizzleNode.type = 'peaking';
      this.deHarshSizzleNode.frequency.value = 5400;
      this.deHarshSizzleNode.Q.value = 2.8;
      this.deHarshSizzleNode.gain.value = -5.0;

      this.deHarshFizzShelfNode = this.ctx.createBiquadFilter();
      this.deHarshFizzShelfNode.type = 'highshelf';
      this.deHarshFizzShelfNode.frequency.value = 5800;
      this.deHarshFizzShelfNode.gain.value = -4.5;

      this.deHarshSmoothLpfNode = this.ctx.createBiquadFilter();
      this.deHarshSmoothLpfNode.type = 'lowpass';
      this.deHarshSmoothLpfNode.frequency.value = 5800;
      this.deHarshSmoothLpfNode.Q.value = 0.707;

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

      this.phDoomSynth = new PhDoomTestRiffSynth(this.ctx);
      this.phDoomSynth.setKey(
        this.phDoomParams.keyRoot,
        this.phDoomParams.keyQuality,
        this.phDoomParams.scaleMode
      );
      this.phDoomSynth.getOutputNode().connect(this.inputBusNode);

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
      !this.sm57PrimaryIrConvolver ||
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

      const fetchIrBufferWithRetry = async (url: string, label: string): Promise<AudioBuffer> => {
        const maxAttempts = 4;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const res = await fetch(url);
          if (res.ok) {
            const arrayBuf = await res.arrayBuffer();
            const rawIr = await ctx.decodeAudioData(arrayBuf);
            return alignAndTrimIrBuffer(ctx, rawIr);
          }
          if ((res.status === 429 || res.status === 503) && attempt < maxAttempts - 1) {
            const delayMs = 350 * Math.pow(2, attempt);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          throw new Error(`Failed to fetch ${label} (${res.status})`);
        }
        throw new Error(`Failed to fetch ${label}`);
      };

      // Load cabinet IRs sequentially in small batches to avoid proxy burst rate limits
      const sm57PrimaryAligned = await fetchIrBufferWithRetry(SM57_PRIMARY_IR_URL, 'SM57 Primary IR');
      const cabIrAligned = await fetchIrBufferWithRetry(CABINET_IR_URL, 'Cabinet IR');
      const decodedEntries: Array<readonly [Sm57IrKey, AudioBuffer]> = [];
      for (const key of SM57_IR_KEYS) {
        const aligned = await fetchIrBufferWithRetry(SM57_IR_URLS[key], `SM57 IR "${key}"`);
        decodedEntries.push([key, aligned] as const);
      }

      if (!this.ctx || !this.cabConvolverNode || !this.sm57PrimaryIrConvolver) return;

      // Cross-correlation time & polarity lock ALL loaded IRs against the SM57 primary IR
      // (Ola Mesa Oversize 4x12 M160 CabClone) so SM57, LCT 440 PURE, and LCT 240 Room Mic
      // sum with rock-solid positive phase coherence.
      const masterRefIr = sm57PrimaryAligned;
      this.sm57PrimaryIrConvolver.buffer = masterRefIr;

      this.cabConvolverNode.buffer = phaseAlignIrToReference(ctx, cabIrAligned, masterRefIr);
      for (const [key, trimmedIr] of decodedEntries) {
        const conv = this.sm57IrConvolvers.get(key);
        if (conv) {
          conv.buffer = phaseAlignIrToReference(ctx, trimmedIr, masterRefIr);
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
    this.phDoomSynth?.stop();
    this.phDoomParams.testRiffMode = false;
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
        audio: this.buildGuitarCaptureConstraints(undefined, false),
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

    // Switching primary input source stops the built-in Ph. DooM test riff synth so sources never clash
    this.phDoomSynth?.stop();
    this.phDoomParams.testRiffMode = false;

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

  /**
   * Build raw, zero-voice-DSP, ultra-low-latency capture constraints dedicated to an electric guitar DI input.
   * Explicitly disables speech filters (AEC, AGC, NS, voice isolation, Chromium highpass) and requests the
   * lowest hardware capture buffer (~2 ms) locked to the AudioContext's native sample rate at 24-bit depth.
   */
  private buildGuitarCaptureConstraints(
    deviceId?: string,
    strict = true
  ): MediaTrackConstraints {
    const targetSr = this.ctx?.sampleRate ?? 48000;
    const base: MediaTrackConstraints & Record<string, unknown> = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      voiceIsolation: false,
      googEchoCancellation: false,
      googAutoGainControl: false,
      googNoiseSuppression: false,
      googHighpassFilter: false,
      googTypingNoiseDetection: false,
    };

    if (strict) {
      return {
        ...base,
        latency: { ideal: 0.002, max: 0.01 },
        sampleRate: { ideal: targetSr },
        sampleSize: { ideal: 24 },
        channelCount: { ideal: 2 },
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      } as MediaTrackConstraints;
    }

    return {
      ...base,
      ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    } as MediaTrackConstraints;
  }

  private async connectLiveInstrument(deviceId?: string): Promise<void> {
    if (!this.ctx || !this.inputBusNode) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser audio driver access (getUserMedia) is unavailable.');
    }
    this.teardownLiveInput();

    try {
      this.liveStream = await navigator.mediaDevices.getUserMedia({
        audio: this.buildGuitarCaptureConstraints(deviceId, true),
        video: false,
      });
    } catch {
      // Graceful fallback if a PC driver rejects exact deviceId or explicit sampleRate/latency bounds
      this.liveStream = await navigator.mediaDevices.getUserMedia({
        audio: this.buildGuitarCaptureConstraints(deviceId, false),
        video: false,
      });
    }

    const track = this.liveStream.getAudioTracks()[0];
    const settings = track?.getSettings?.() as
      | (MediaTrackSettings & { latency?: number })
      | undefined;
    if (settings?.deviceId) {
      this.selectedDeviceId = settings.deviceId;
    }
    this.liveActiveLabel = track?.label || 'PC Audio Driver Input';
    this.liveInputLatencyMs =
      typeof settings?.latency === 'number' && Number.isFinite(settings.latency)
        ? settings.latency * 1000
        : 0;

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
    this.liveInputLatencyMs = 0;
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

  /** Fast zero-allocation live input peak reader (post Input Trim) for 60fps auto-refreshing IN SIG bar */
  public getLiveInputPeakDb(): number {
    if (
      !this.ctx ||
      !this.tunerAnalyser ||
      !this.tunerFloatBuf ||
      this.ctx.state !== 'running'
    ) {
      return -90;
    }
    this.tunerAnalyser.getFloatTimeDomainData(this.tunerFloatBuf);
    const buf = this.tunerFloatBuf;
    const len = buf.length;
    // Scan the latest ~512 samples (~10 ms at 48 kHz) for crisp, zero-lag peak ballistics
    const start = Math.max(0, len - 512);
    let peak = 0;
    for (let i = start; i < len; i++) {
      const a = Math.abs(buf[i]);
      if (a > peak) peak = a;
    }
    const trimLin = Math.pow(10, this.config.inputGainDb / 20);
    const scaled = peak * trimLin;
    if (scaled <= 1e-5) {
      return -90;
    }
    return Math.max(-90, Math.min(6, 20 * Math.log10(scaled)));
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

  public updatePhDoomParams(next: Partial<PhDoomParams>): void {
    this.phDoomParams = { ...this.phDoomParams, ...next };
    if (
      next.keyRoot !== undefined ||
      next.keyQuality !== undefined ||
      next.scaleMode !== undefined
    ) {
      this.phDoomSynth?.setKey(
        this.phDoomParams.keyRoot,
        this.phDoomParams.keyQuality,
        this.phDoomParams.scaleMode
      );
    }
    this.syncWorkletParams();
  }

  public updateVitaminDParams(next: Partial<VitaminDParams>): void {
    this.vitaminDParams = { ...this.vitaminDParams, ...next };
    this.syncWorkletParams();
  }

  public updateBossMt2Params(next: Partial<BossMt2Params>): void {
    this.bossMt2Params = { ...this.bossMt2Params, ...next };
    this.syncWorkletParams();
  }

  public updateBossChorusParams(next: Partial<BossChorusParams>): void {
    this.bossChorusParams = { ...this.bossChorusParams, ...next };
    this.syncWorkletParams();
  }

  public updateBossDelayParams(next: Partial<BossDelayParams>): void {
    this.bossDelayParams = { ...this.bossDelayParams, ...next };
    this.syncWorkletParams();
  }

  public updateBossReverbParams(next: Partial<BossReverbParams>): void {
    this.bossReverbParams = { ...this.bossReverbParams, ...next };
    this.syncWorkletParams();
  }

  public async setPhDoomTestRiffMode(
    enabled: boolean
  ): Promise<{ mode: 'synth' | 'live' | 'rig'; liveLabel?: string | null }> {
    const ctx = await this.ensureContextInitialized();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.inputInitialized = true;

    if (enabled) {
      this.simulator?.stop();
      this.stopUploadedSource(true);
      this.teardownLiveInput();
      this.phDoomParams.testRiffMode = true;
      this.phDoomSynth?.setKey(
        this.phDoomParams.keyRoot,
        this.phDoomParams.keyQuality,
        this.phDoomParams.scaleMode
      );
      this.phDoomSynth?.start();
      this.syncWorkletParams();
      return { mode: 'synth' };
    }

    this.phDoomSynth?.stop();
    this.phDoomParams.testRiffMode = false;
    this.syncWorkletParams();

    // Cycle back to live guitar/microphone input with voice DSP disabled
    try {
      this.config.inputSource = 'live';
      await this.applyInputSource('live', this.selectedDeviceId);
      return { mode: 'live', liveLabel: this.liveActiveLabel };
    } catch {
      // Fallback gracefully if microphone permission is unavailable or declined
      this.config.inputSource = 'uploaded';
      return { mode: 'rig', liveLabel: null };
    }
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

  public updateSlimeDParams(next: Partial<SlimeDParams>): void {
    this.slimeDParams = { ...this.slimeDParams, ...next };
    this.syncWorkletParams();
  }

  public updateSm57Params(next: Partial<ShureSm57Params>): void {
    this.sm57Params = { ...this.sm57Params, ...next };
    this.syncWorkletParams();
  }

  public updateLct440Params(next: Partial<ShureSm57Params>): void {
    this.lct440Params = { ...this.lct440Params, ...next };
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
        oversamplingFactor: 2,
        quantumSize: 128,
        inputLatencyMs: 0,
        baseLatencyMs: 0,
        outputLatencyMs: 0,
        totalLatencyMs: 0,
        contextState: 'uninitialized',
      };
    }

    const inputLatencyMs = this.liveInputLatencyMs;
    const baseLatencyMs = (this.ctx.baseLatency ?? 0) * 1000;
    const outputLatencyMs =
      ((this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) * 1000;
    const quantumMs = (128 / this.ctx.sampleRate) * 1000;

    return {
      sampleRate: this.ctx.sampleRate,
      oversamplingFactor: 2,
      quantumSize: 128,
      inputLatencyMs,
      baseLatencyMs,
      outputLatencyMs,
      totalLatencyMs: inputLatencyMs + baseLatencyMs + outputLatencyMs + quantumMs,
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

    // Ph. DooM Intelligent Diatonic Harmonizer (YIN + Dual-Tap Granular Delay + Tone LPF)
    setSmooth('phDoomBypassed', this.phDoomParams.bypassed ? 1 : 0);
    setSmooth('phDoomMix', this.phDoomParams.mix);
    setSmooth('phDoomToneHz', this.phDoomParams.toneHz);
    setSmooth('phDoomGlide', this.phDoomParams.glide);
    setSmooth('phDoomKeyRoot', PH_DOOM_KEY_TO_PC[this.phDoomParams.keyRoot] ?? 2);
    setSmooth('phDoomKeyQuality', this.phDoomParams.keyQuality === 'major' ? 1 : 0);
    setSmooth('phDoomScale', this.phDoomParams.scaleMode === 'harmonic' ? 1 : 0);
    setSmooth('phDoomVoicing', this.phDoomParams.voicing === '-6th' ? 1 : 0);

    // Vitamin D Optocoupler 2-Pole SVF Envelope Filter (Keeley Neutrino V2 x EHX Q-Tron+)
    setSmooth('vitDBypassed', this.vitaminDParams.bypassed ? 1 : 0);
    setSmooth('vitDGain', this.vitaminDParams.gain);
    setSmooth('vitDPeak', this.vitaminDParams.peak);
    setSmooth(
      'vitDBand',
      this.vitaminDParams.band === 'lp'
        ? 0
        : this.vitaminDParams.band === 'bp'
          ? 1
          : this.vitaminDParams.band === 'hp'
            ? 2
            : 3
    );
    setSmooth('vitDRange', this.vitaminDParams.range === 'hi' ? 1 : 0);
    setSmooth('vitDDir', this.vitaminDParams.direction === 'down' ? 1 : 0);
    setSmooth('vitDResponse', this.vitaminDParams.response === 'slow' ? 1 : 0);
    setSmooth('vitDBoost', this.vitaminDParams.boost ? 1 : 0);
    setSmooth('vitDOut', this.vitaminDParams.output);

    // Chuginn Distortion
    setSmooth('mt2Bypassed', this.bossMt2Params.bypassed ? 1 : 0);
    setSmooth('mt2Level', this.bossMt2Params.level);
    setSmooth('mt2Dist', this.bossMt2Params.dist);

    // EHX Stereo Electric Mistress Flanger / Chorus
    setSmooth('ch1Bypassed', this.bossChorusParams.bypassed ? 1 : 0);
    setSmooth('ch1Rate', this.bossChorusParams.rate);
    setSmooth('ch1FlangerDepth', this.bossChorusParams.flangerDepth);
    setSmooth('ch1ChorusDepth', this.bossChorusParams.chorusDepth);

    // Digital Delay
    setSmooth('dd3Bypassed', this.bossDelayParams.bypassed ? 1 : 0);
    setSmooth('dd3Level', this.bossDelayParams.level);
    setSmooth('dd3Time', this.bossDelayParams.time);

    // Reverb
    setSmooth('rv6Bypassed', this.bossReverbParams.bypassed ? 1 : 0);
    setSmooth('rv6Level', this.bossReverbParams.level);
    setSmooth('rv6Time', this.bossReverbParams.time);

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

    // Channel-adaptive post-cabinet studio EQ:
    // Channel 1 (Clean Orange) opens up warm low-mids & glassy British sparkle;
    // Channel 2 (Randall Dimebag x Sepultura Hybrid) keeps tight sub punch while letting raw thrash growl & 2.2-4.2 kHz chainsaw bite cut cleanly.
    const isCh1Clean = this.ampParams.activeChannel === 1;
    this.deHarshSubHpfNode?.frequency.setTargetAtTime(isCh1Clean ? 50 : 72, now, 0.015);
    this.deHarshFlubDipNode?.gain.setTargetAtTime(isCh1Clean ? 0.0 : -2.4, now, 0.015);
    this.deHarshMidHonkNode?.gain.setTargetAtTime(isCh1Clean ? 0.0 : -1.5, now, 0.015);
    this.deHarshUpperGlareNode?.gain.setTargetAtTime(isCh1Clean ? -0.6 : -1.4, now, 0.015);
    this.deHarshWhistleNotchNode?.gain.setTargetAtTime(isCh1Clean ? -1.0 : -2.8, now, 0.015);
    this.deHarshSizzleNode?.gain.setTargetAtTime(isCh1Clean ? -0.8 : -4.4, now, 0.015);
    this.deHarshFizzShelfNode?.gain.setTargetAtTime(isCh1Clean ? -0.8 : -4.6, now, 0.015);
    this.deHarshSmoothLpfNode?.frequency.setTargetAtTime(isCh1Clean ? 6400 : 5700, now, 0.015);

    // Cabinet IR offload + Fallback Close Microphone parameters (2 phase-locked close mics: SM57 V30 + LCT 440 Jaguar)
    const anyCloseMicActive = this.sm57Params.enabled || this.lct440Params.enabled;
    setSmooth('cabIrActive', this.cabIrLoaded ? 1 : 0);
    setSmooth('micEnabled', anyCloseMicActive ? 1 : 0);
    setSmooth('micAxis', this.sm57Params.axis);
    setSmooth('micDist', this.sm57Params.distance);

    // Sync post-IR Web Audio nodes (CMoney mute tail cut + 3-Mic Phase-Locked Studio Capture)
    this.postMuteGainNode?.gain.setTargetAtTime(
      effectiveMuted ? 0.0 : 1.0,
      now,
      0.008
    );

    if (this.micDryGainNode) {
      const allMicsOff = !anyCloseMicActive && !this.roomMicParams.enabled;
      this.micDryGainNode.gain.setTargetAtTime(allMicsOff ? 1.0 : 0.0, now, 0.012);
    }

    // Smooth equal-power 2-close-mic headroom compensation so soloing 1 mic or blending SM57 + LCT 440 hits full studio punch
    const m1ActiveLvl = this.cabIrLoaded && this.sm57Params.enabled ? this.sm57Params.level : 0;
    const m2ActiveLvl = this.cabIrLoaded && this.lct440Params.enabled ? this.lct440Params.level : 0;
    const closeActiveSum = m1ActiveLvl + m2ActiveLvl;
    const closeHeadroomScale =
      closeActiveSum > 0.95 ? 1 / Math.sqrt(closeActiveSum * 1.04) : 1.0;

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

      // Compute active position IR blend weights (all 5 IRs are sample-accurate phase-locked to mesa-pos1)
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

      // Lock boundary HPF (56 Hz) & LPF (7.2 kHz) identically across SM57 and LCT 440 -> zero differential phase shift!
      bus.reampHpfNode.frequency.setTargetAtTime(56, now, 0.015);
      bus.airLpfNode.frequency.setTargetAtTime(7200, now, 0.015);

      if (isLct440) {
        // Lewitt LCT 440 PURE (1" Gold-Sputtered Large-Diaphragm Condenser on Randall Jaguar CFH)
        // Deep, authoritative low-end shelf + crisp harmonic detail that locks cleanly under the SM57
        const lctProxDb = 2.4 + (distDelta <= 0 ? -distDelta * 3.6 : -distDelta * 1.9);
        bus.proxNode.gain.setTargetAtTime(lctProxDb, now, 0.015);

        // Realistic subtle cap-to-edge upper-mid sweep inside the 12" Jaguar cone
        const lctMidDeltaDb = -1.6 + (axisDelta <= 0 ? -axisDelta * 1.9 : -axisDelta * 1.4);
        bus.toneDeltaNode.gain.setTargetAtTime(lctMidDeltaDb, now, 0.015);

        // Open, silky 1" condenser top-end shelf (natural brightness shift from dust cap to cone edge)
        const lctShelfDb = -1.2 + (axisDelta <= 0 ? -axisDelta * 2.1 : -axisDelta * 1.8) - Math.max(0, distDelta) * 1.0;
        bus.highShelfNode.gain.setTargetAtTime(lctShelfDb, now, 0.015);
      } else {
        // Shure SM57 Close Dynamic on Celestion Vintage 30
        // Tight 115 Hz palm-mute punch + focused midrange articulation
        const proxDb = 1.9 + (distDelta <= 0 ? -distDelta * 3.2 : -distDelta * 1.8);
        bus.proxNode.gain.setTargetAtTime(proxDb, now, 0.015);

        // Subtle, authentic 2.15 kHz V30 bite sweep from dust cap to outer cone
        const toneDeltaDb = -2.0 + (axisDelta <= 0 ? -axisDelta * 2.4 : -axisDelta * 1.6);
        bus.toneDeltaNode.gain.setTargetAtTime(toneDeltaDb, now, 0.015);

        // Classic SM57 smooth high-shelf taper (natural warmth toward cone edge without drastic loss)
        const shelfDb = -2.8 + (axisDelta <= 0 ? -axisDelta * 1.8 : -axisDelta * 2.0) - Math.max(0, distDelta) * 1.1;
        bus.highShelfNode.gain.setTargetAtTime(shelfDb, now, 0.015);
      }

      // 4x12 X-Pattern Speaker Voicing Morph: Celestion V30 (0) <-> Randall Jaguar Cowboys From Hell (1) + Floor Coupling
      const { jaguarWeight, bottomRowWeight } = analyzeXPatternMicPosition(mic.posX, mic.posY);
      bus.xLowPunchNode.gain.setTargetAtTime(
        jaguarWeight * 2.2 + bottomRowWeight * (isLct440 ? 1.5 : 1.1),
        now,
        0.015
      );
      bus.xMudTightNode.gain.setTargetAtTime(jaguarWeight * -2.2, now, 0.015);
      bus.xMidScoopNode.gain.setTargetAtTime(jaguarWeight * -3.0, now, 0.015);
      bus.xCfhGrindNode.gain.setTargetAtTime(jaguarWeight * (isLct440 ? 2.4 : 2.8), now, 0.015);
      bus.xV30RelaxNode.gain.setTargetAtTime(jaguarWeight * -1.8, now, 0.015);
      bus.xBiteNode.gain.setTargetAtTime(
        jaguarWeight * (isLct440 ? 2.6 : 3.2) - bottomRowWeight * 0.5,
        now,
        0.015
      );
      bus.xSmoothTopNode.gain.setTargetAtTime(jaguarWeight * -1.0, now, 0.015);

      // Zero cross-cabinet bleed (cabs sit on opposite sides of the room behind an acoustic gobo)
      const isoBleed = Math.max(0, distDelta) * (isLct440 ? 0.018 : 0.014);
      bus.directIsoGainNode.gain.setTargetAtTime(1.0 - isoBleed * 0.45, now, 0.015);
      bus.isoRoomGainNode.gain.setTargetAtTime(isoBleed, now, 0.015);

      const levelTrim =
        ((isLct440 ? 1.18 : 1.24) - Math.max(0, distDelta) * 0.12) *
        mic.level *
        closeHeadroomScale;
      bus.wetGainNode.gain.setTargetAtTime(
        this.cabIrLoaded && mic.enabled ? levelTrim : 0.0,
        now,
        0.012
      );
      bus.pannerNode.pan.setTargetAtTime(
        Math.max(-1, Math.min(1, mic.pan ?? 0)),
        now,
        0.014
      );
    };

    syncCloseMicBus(this.sm57V30Bus, this.sm57Params);
    syncCloseMicBus(this.lct440JaguarBus, this.lct440Params);

    // Sync SlimeD Flanger/Doubler + 40W Power Amp powering Cabinet 2 (SM57 V30)
    if (
      this.slimeDDryGainNode &&
      this.slimeDWetGainNode &&
      this.slimeDDelayNode &&
      this.slimeDFeedbackGainNode &&
      this.slimeDInvertGainNode &&
      this.slimeDLfoNode &&
      this.slimeDLfoDepthNode &&
      this.slimeDPowerAmpGainNode
    ) {
      const sd = this.slimeDParams;
      const unitOn = sd.powerOn;
      const fxActive = unitOn && !sd.bypassed;
      const isFlanger = sd.mode === 'flanger';

      // Delay center time: Flanger (1.5ms..12ms) vs Doubler (12ms..44ms)
      const manualNorm = Math.max(0, Math.min(1, sd.manual));
      const baseDelaySec = isFlanger
        ? 0.0018 + (1 - manualNorm) * 0.0102
        : 0.012 + (1 - manualNorm) * 0.032;

      // LFO rate 0.1 Hz .. 20 Hz (log sweep)
      const speedNorm = Math.max(0, Math.min(1, sd.speed));
      const lfoHz = 0.1 * Math.pow(200, speedNorm);
      const maxSwingSec = isFlanger ? Math.min(0.0052, baseDelaySec * 0.72) : Math.min(0.0095, baseDelaySec * 0.45);
      const lfoDepthSec = fxActive ? Math.max(0, Math.min(1, sd.width)) * maxSwingSec : 0;

      const targetWave: OscillatorType = sd.waveform === 'triangle' ? 'triangle' : 'sine';
      if (this.slimeDLfoNode.type !== targetWave) {
        this.slimeDLfoNode.type = targetWave;
      }
      this.slimeDLfoNode.frequency.setTargetAtTime(lfoHz, now, 0.018);
      this.slimeDLfoDepthNode.gain.setTargetAtTime(lfoDepthSec, now, 0.018);
      this.slimeDDelayNode.delayTime.setTargetAtTime(baseDelaySec, now, 0.018);

      const regenAmt = fxActive ? Math.max(0, Math.min(1, sd.regen)) * (isFlanger ? 0.78 : 0.45) : 0;
      const polarity = sd.invert ? -1 : 1;
      this.slimeDFeedbackGainNode.gain.setTargetAtTime(regenAmt * polarity, now, 0.015);
      this.slimeDInvertGainNode.gain.setTargetAtTime(polarity, now, 0.012);

      const mixNorm = Math.max(0, Math.min(1, sd.mix));
      this.slimeDDryGainNode.gain.setTargetAtTime(fxActive ? 1.0 - mixNorm * 0.65 : 1.0, now, 0.014);
      this.slimeDWetGainNode.gain.setTargetAtTime(fxActive ? mixNorm * 0.92 : 0.0, now, 0.014);

      // 40W Power Amp Level powering Cabinet 2 (unity punch around 0.85)
      const pwrGain =
        unitOn && sd.powerAmpOn ? 0.14 + Math.max(0, Math.min(1, sd.powerAmpLevel)) * 1.02 : 0.0;
      this.slimeDPowerAmpGainNode.gain.setTargetAtTime(pwrGain, now, 0.016);
    }

    // Sync Mic 3: Lewitt LCT 240 PRO Movable Studio Room Condenser (Twin-Cab Acoustic Sum + 2..24 ft Room Depth)
    if (
      this.roomDelayNode &&
      this.roomHpfNode &&
      this.roomLowShelfNode &&
      this.roomAirShelfNode &&
      this.roomAirLpfNode &&
      this.roomSmallGainNode &&
      this.roomLargeGainNode &&
      this.roomDirectGainNode &&
      this.roomAmbienceGainNode &&
      this.roomPannerNode &&
      this.roomMixGainNode &&
      this.roomCab1SendGainNode &&
      this.roomCab2SendGainNode
    ) {
      const sqFt = Math.max(90, Math.min(130, this.roomMicParams.roomSizeSqFt ?? 115));
      const sizeNorm = (sqFt - 90) / 40; // 0 = 90 sq ft, 1 = 130 sq ft
      const distFt = Math.max(2, Math.min(24, this.roomMicParams.distanceFt));
      const distNorm = (distFt - 2) / 22; // 0 = 2 ft close, 1 = 24 ft deep back in the live room
      const heightY = Math.max(0.15, Math.min(0.85, this.roomMicParams.posY ?? 0.52));
      const heightNorm = (0.52 - heightY) / 0.37; // +1 = high stand (airy), -1 = low stand (warm floor bloom)
      const lateral = Math.max(-1, Math.min(1, this.roomMicParams.lateral ?? 0.72));

      // Wide opposite-side isolation: up close on one side isolates that cabinet cleanly behind the center gobo;
      // backing out to center (12..24 ft) fuses both isolated cabinets evenly across the studio!
      const lateralInfluence = 0.66 * (1 - distNorm * 0.64);
      const rawCab1 = Math.max(0.06, Math.min(0.98, 0.56 - lateral * lateralInfluence));
      const rawCab2 = Math.max(0.06, Math.min(0.98, 0.56 + lateral * lateralInfluence));
      const cabEnergyNorm = 0.94 / Math.hypot(rawCab1, rawCab2);
      const cab2Live = this.slimeDParams.powerOn && this.slimeDParams.powerAmpOn;
      this.roomCab1SendGainNode.gain.setTargetAtTime(
        cab2Live ? rawCab1 * cabEnergyNorm : 0.96,
        now,
        0.02
      );
      this.roomCab2SendGainNode.gain.setTargetAtTime(
        cab2Live ? rawCab2 * cabEnergyNorm * 0.86 : 0.0,
        now,
        0.02
      );
      const cab1Pan = Math.max(-1, Math.min(1, this.lct440Params.pan ?? 0));
      const cab2Pan = Math.max(-1, Math.min(1, this.sm57Params.pan ?? 0));
      this.roomCab1PannerNode?.pan.setTargetAtTime(cab1Pan * 0.65, now, 0.02);
      this.roomCab2PannerNode?.pan.setTargetAtTime(cab2Pan * 0.65, now, 0.02);

      // Matched 56 Hz Butterworth HPF identical to SM57 + LCT 440 -> rock-solid low-end phase lock
      this.roomHpfNode.frequency.setTargetAtTime(56, now, 0.015);

      // Equal-power crossfade between 90 sq ft and 130 sq ft acoustic room impulses (opens deeper as mic backs up)
      const effectiveSizeNorm = Math.max(0, Math.min(1, sizeNorm * 0.55 + distNorm * 0.55));
      this.roomSmallGainNode.gain.setTargetAtTime(Math.cos(effectiveSizeNorm * Math.PI * 0.5), now, 0.02);
      this.roomLargeGainNode.gain.setTargetAtTime(Math.sin(effectiveSizeNorm * Math.PI * 0.5), now, 0.02);

      // Floor-height coupling: lowering the LCT 240 stand warms the low-end; raising it tightens bass & opens studio air
      this.roomLowShelfNode.frequency.setTargetAtTime(92 - effectiveSizeNorm * 10, now, 0.02);
      this.roomLowShelfNode.gain.setTargetAtTime(
        1.9 - effectiveSizeNorm * 0.45 - heightNorm * 1.15,
        now,
        0.02
      );

      // Vertical stand height + distance shape LCT 240 PRO top-end air smoothly via highshelf (keeps LPF phase matched!)
      const airShelfDb = -1.6 + heightNorm * 1.65 - distNorm * 3.4;
      this.roomAirShelfNode.gain.setTargetAtTime(airShelfDb, now, 0.02);
      this.roomAirLpfNode.frequency.setTargetAtTime(7200, now, 0.02);

      // Physical speed-of-sound pre-delay (~1125 ft/s) applied ONLY to diffuse room ambience reflections
      // (2 ft -> 2.4 ms, 24 ft -> 21.8 ms) so moving farther back deepens the room without comb filtering!
      const ambiencePreDelaySec = 0.0024 + distNorm * 0.0194;
      this.roomDelayNode.delayTime.setTargetAtTime(ambiencePreDelaySec, now, 0.02);

      // Distance + Polar Pattern smoothly trade 0 ms phase-locked direct focus against lush diffuse twin-cab room ambience
      const pattern = this.roomMicParams.polarPattern;
      const baseDirect = pattern === 'cardioid' ? 0.68 : pattern === 'wide-cardioid' ? 0.54 : 0.38;
      const baseRoom = pattern === 'cardioid' ? 0.44 : pattern === 'wide-cardioid' ? 0.7 : 0.96;
      const directAmt = baseDirect * (1.12 - distNorm * 0.62);
      const roomSizeScale = (0.9 + effectiveSizeNorm * 0.32) * (0.76 + distNorm * 0.72);

      this.roomDirectGainNode.gain.setTargetAtTime(directAmt, now, 0.015);
      this.roomAmbienceGainNode.gain.setTargetAtTime(baseRoom * roomSizeScale, now, 0.015);

      // Natural lateral studio perspective (narrows toward dead center as mic backs deep into the room)
      const subtlePan = Math.max(-0.22, Math.min(0.22, lateral * (0.22 - distNorm * 0.14)));
      this.roomPannerNode.pan.setTargetAtTime(subtlePan, now, 0.02);

      const roomMixLevel = this.roomMicParams.enabled ? this.roomMicParams.mix * 1.32 : 0.0;
      this.roomMixGainNode.gain.setTargetAtTime(roomMixLevel, now, 0.012);
    }
  }

  /**
   * Renders the currently uploaded clean guitar DI riff faster-than-realtime through the EXACT live rig
   * (Pedalboard routing + 4140 Dual-Channel 6L6 Amp + 3-Mic Phase-Locked Cabinet Room + Studio EQ)
   * and encodes the stereo result into a 320 kbps MP3 Blob ready for download.
   */
  public async exportReampedMp3(
    onProgress?: (stage: 'rendering' | 'encoding', percent: number) => void
  ): Promise<{ blob: Blob; fileName: string; durationSec: number }> {
    const liveCtx = await this.ensureContextInitialized();
    if (!this.uploadedBuffer) {
      throw new Error('Upload a clean guitar riff first before exporting MP3.');
    }

    onProgress?.('rendering', 10);

    const srcBuf = this.uploadedBuffer;
    const sr = liveCtx.sampleRate;
    const hasTimeTail = !this.bossDelayParams.bypassed || !this.bossReverbParams.bypassed;
    const tailSec = hasTimeTail ? 2.8 : 1.25; // Lets delay/reverb/cabinet room tails ring out cleanly
    const totalFrames = Math.max(1, Math.ceil((srcBuf.duration + tailSec) * sr));
    const offlineCtx = new OfflineAudioContext(2, totalFrames, sr);

    const workletBlob = new Blob([SILENCER_WORKLET_CODE], { type: 'application/javascript' });
    const workletUrl = URL.createObjectURL(workletBlob);
    try {
      await offlineCtx.audioWorklet.addModule(workletUrl);
    } finally {
      URL.revokeObjectURL(workletUrl);
    }

    const offlineWorklet = new AudioWorkletNode(offlineCtx, 'silencer-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'discrete',
      processorOptions: {
        preOrder: this.routing.preOrder.map((id) => PEDAL_WORKLET_INDEX[id]),
        postOrder: this.routing.postOrder.map((id) => PEDAL_WORKLET_INDEX[id]),
      },
    });

    const setParam = (name: string, val: number) => {
      const p = offlineWorklet.parameters.get(name);
      if (p) p.setValueAtTime(val, 0);
    };

    // Sync EVERY active pedal, gate, and amp parameter at t=0 (keep tuner unmuted so reamp always outputs sound)
    setParam('tunerMuted', 0);
    setParam('reductionDb', this.params.reductionDb);
    setParam('bypassed', this.params.bypassed ? 1 : 0);
    setParam('inputGain', Math.pow(10, this.config.inputGainDb / 20));

    // DimeD 6-Band EQ
    setParam('mxrBypassed', this.mxr109Params.bypassed ? 1 : 0);
    setParam('mxr100', this.mxr109Params.band100);
    setParam('mxr200', this.mxr109Params.band200);
    setParam('mxr400', this.mxr109Params.band400);
    setParam('mxr800', this.mxr109Params.band800);
    setParam('mxr1k6', this.mxr109Params.band1k6);
    setParam('mxr3k2', this.mxr109Params.band3k2);

    // Ph. DooM Harmonizer
    setParam('phDoomBypassed', this.phDoomParams.bypassed ? 1 : 0);
    setParam('phDoomMix', this.phDoomParams.mix);
    setParam('phDoomToneHz', this.phDoomParams.toneHz);
    setParam('phDoomGlide', this.phDoomParams.glide);
    setParam('phDoomKeyRoot', PH_DOOM_KEY_TO_PC[this.phDoomParams.keyRoot] ?? 2);
    setParam('phDoomKeyQuality', this.phDoomParams.keyQuality === 'major' ? 1 : 0);
    setParam('phDoomScale', this.phDoomParams.scaleMode === 'harmonic' ? 1 : 0);
    setParam('phDoomVoicing', this.phDoomParams.voicing === '-6th' ? 1 : 0);

    // Vitamin D Q-Envelope Filter
    setParam('vitDBypassed', this.vitaminDParams.bypassed ? 1 : 0);
    setParam('vitDGain', this.vitaminDParams.gain);
    setParam('vitDPeak', this.vitaminDParams.peak);
    setParam(
      'vitDBand',
      this.vitaminDParams.band === 'lp'
        ? 0
        : this.vitaminDParams.band === 'bp'
          ? 1
          : this.vitaminDParams.band === 'hp'
            ? 2
            : 3
    );
    setParam('vitDRange', this.vitaminDParams.range === 'hi' ? 1 : 0);
    setParam('vitDDir', this.vitaminDParams.direction === 'down' ? 1 : 0);
    setParam('vitDResponse', this.vitaminDParams.response === 'slow' ? 1 : 0);
    setParam('vitDBoost', this.vitaminDParams.boost ? 1 : 0);
    setParam('vitDOut', this.vitaminDParams.output);

    // Chuginn Distortion
    setParam('mt2Bypassed', this.bossMt2Params.bypassed ? 1 : 0);
    setParam('mt2Level', this.bossMt2Params.level);
    setParam('mt2Dist', this.bossMt2Params.dist);

    // EHX Stereo Electric Mistress Flanger / Chorus
    setParam('ch1Bypassed', this.bossChorusParams.bypassed ? 1 : 0);
    setParam('ch1Rate', this.bossChorusParams.rate);
    setParam('ch1FlangerDepth', this.bossChorusParams.flangerDepth);
    setParam('ch1ChorusDepth', this.bossChorusParams.chorusDepth);

    // Digital Delay
    setParam('dd3Bypassed', this.bossDelayParams.bypassed ? 1 : 0);
    setParam('dd3Level', this.bossDelayParams.level);
    setParam('dd3Time', this.bossDelayParams.time);

    // Reverb
    setParam('rv6Bypassed', this.bossReverbParams.bypassed ? 1 : 0);
    setParam('rv6Level', this.bossReverbParams.level);
    setParam('rv6Time', this.bossReverbParams.time);

    // 4140 Dual-Channel 6L6 Amp Head
    const activeCh = this.ampParams.channels[this.ampParams.activeChannel];
    setParam('ampOperate', this.ampParams.powerOn ? 1 : 0);
    setParam('ampChannel', this.ampParams.activeChannel);
    setParam('ampGain', activeCh.gain);
    setParam('ampLow', activeCh.low);
    setParam('ampMid', activeCh.mid);
    setParam('ampHigh', activeCh.high);
    setParam('ampVolume', activeCh.volume);
    setParam('ampMasterVolume', this.ampParams.masterVolume);
    setParam('ampPresence', this.ampParams.presence);
    setParam('ampResonance', this.ampParams.resonance);

    const anyCloseMicActive = this.sm57Params.enabled || this.lct440Params.enabled;
    setParam('cabIrActive', this.cabIrLoaded ? 1 : 0);
    setParam('micEnabled', anyCloseMicActive ? 1 : 0);
    setParam('micAxis', this.sm57Params.axis);
    setParam('micDist', this.sm57Params.distance);

    // Build exact 1:1 offline cabinet room (SM57 V30 + LCT 440 Jaguar + LCT 240 Room + Post-Cab Studio EQ)
    const inputMonoSum = offlineCtx.createGain();
    inputMonoSum.channelCount = 1;
    inputMonoSum.channelCountMode = 'explicit';
    inputMonoSum.channelInterpretation = 'speakers';
    inputMonoSum.gain.value = 1.0;

    const srcNode = offlineCtx.createBufferSource();
    srcNode.buffer = srcBuf;
    srcNode.connect(inputMonoSum);
    inputMonoSum.connect(offlineWorklet);

    const postSum = offlineCtx.createGain();
    postSum.gain.value = 1.0;

    if (!this.cabIrLoaded) {
      offlineWorklet.connect(postSum);
    } else {
      const offSm57Primary = offlineCtx.createConvolver();
      offSm57Primary.normalize = true;
      offSm57Primary.buffer = this.sm57PrimaryIrConvolver?.buffer ?? null;
      offlineWorklet.connect(offSm57Primary);

      const offIrConvolvers = new Map<Sm57IrKey, ConvolverNode>();
      for (const key of SM57_IR_KEYS) {
        const conv = offlineCtx.createConvolver();
        conv.normalize = true;
        conv.buffer = this.sm57IrConvolvers.get(key)?.buffer ?? null;
        offlineWorklet.connect(conv);
        offIrConvolvers.set(key, conv);
      }

      const offCabConv = offlineCtx.createConvolver();
      offCabConv.normalize = true;
      offCabConv.buffer = this.cabConvolverNode?.buffer ?? null;
      offlineWorklet.connect(offCabConv);

      const offIrWet = offlineCtx.createGain();
      offIrWet.gain.value = 1.12;
      offCabConv.connect(offIrWet);

      const allMicsOff = !anyCloseMicActive && !this.roomMicParams.enabled;
      if (allMicsOff) {
        offIrWet.connect(postSum);
      }

      const isoBoothImpulse = createIsoBooth8x10Impulse(offlineCtx);
      const m1ActiveLvl = this.sm57Params.enabled ? this.sm57Params.level : 0;
      const m2ActiveLvl = this.lct440Params.enabled ? this.lct440Params.level : 0;
      const closeActiveSum = m1ActiveLvl + m2ActiveLvl;
      const closeHeadroomScale =
        closeActiveSum > 0.95 ? 1 / Math.sqrt(closeActiveSum * 1.04) : 1.0;

      const buildOfflineCloseMic = (mic: ShureSm57Params, micVoicing: 'sm57' | 'lct440') => {
        if (!mic.enabled || mic.level <= 0.0001) return;
        const isLct440 = micVoicing === 'lct440';
        const axis = mic.axis;
        const dist = mic.distance;
        const irPos = mic.irPosition;
        const isMesaPos1 = irPos === 'mesa-pos1';
        const axisDelta = isMesaPos1 ? axis - 0.22 : 0;
        const distDelta = dist - 0.14;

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

        const reampHpf = offlineCtx.createBiquadFilter();
        reampHpf.type = 'highpass';
        reampHpf.frequency.value = 56;
        reampHpf.Q.value = 0.707;

        for (const key of SM57_IR_KEYS) {
          if (weights[key] <= 0.0001) continue;
          const conv = !isLct440 && key === 'mesa-pos1' ? offSm57Primary : offIrConvolvers.get(key)!;
          const g = offlineCtx.createGain();
          g.gain.value = weights[key];
          conv.connect(g);
          g.connect(reampHpf);
        }

        const prox = offlineCtx.createBiquadFilter();
        prox.type = isLct440 ? 'lowshelf' : 'peaking';
        prox.frequency.value = isLct440 ? 108 : 115;
        prox.Q.value = 1.05;
        prox.gain.value = isLct440
          ? 2.4 + (distDelta <= 0 ? -distDelta * 3.6 : -distDelta * 1.9)
          : 1.9 + (distDelta <= 0 ? -distDelta * 3.2 : -distDelta * 1.8);

        const mudDip = offlineCtx.createBiquadFilter();
        mudDip.type = 'peaking';
        mudDip.frequency.value = isLct440 ? 225 : 240;
        mudDip.Q.value = 1.15;
        mudDip.gain.value = isLct440 ? -2.4 : -3.4;

        const midGrowl = offlineCtx.createBiquadFilter();
        midGrowl.type = 'peaking';
        midGrowl.frequency.value = isLct440 ? 1350 : 880;
        midGrowl.Q.value = 1.05;
        midGrowl.gain.value = isLct440 ? 1.6 : 1.8;

        const toneDelta = offlineCtx.createBiquadFilter();
        toneDelta.type = 'peaking';
        toneDelta.frequency.value = isLct440 ? 2400 : 2150;
        toneDelta.Q.value = 1.05;
        toneDelta.gain.value = isLct440
          ? -1.6 + (axisDelta <= 0 ? -axisDelta * 1.9 : -axisDelta * 1.4)
          : -2.0 + (axisDelta <= 0 ? -axisDelta * 2.4 : -axisDelta * 1.6);

        const highShelf = offlineCtx.createBiquadFilter();
        highShelf.type = 'highshelf';
        highShelf.frequency.value = isLct440 ? 4800 : 4600;
        highShelf.gain.value = isLct440
          ? -1.2 + (axisDelta <= 0 ? -axisDelta * 2.1 : -axisDelta * 1.8) - Math.max(0, distDelta) * 1.0
          : -2.8 + (axisDelta <= 0 ? -axisDelta * 1.8 : -axisDelta * 2.0) - Math.max(0, distDelta) * 1.1;

        const airLpf = offlineCtx.createBiquadFilter();
        airLpf.type = 'lowpass';
        airLpf.frequency.value = 7200;
        airLpf.Q.value = 0.707;

        const { jaguarWeight, bottomRowWeight } = analyzeXPatternMicPosition(mic.posX, mic.posY);

        const mkPeak = (freq: number, q: number, gainDb: number) => {
          const f = offlineCtx.createBiquadFilter();
          f.type = 'peaking';
          f.frequency.value = freq;
          f.Q.value = q;
          f.gain.value = gainDb;
          return f;
        };

        const xLow = mkPeak(112, 1.35, jaguarWeight * 2.2 + bottomRowWeight * (isLct440 ? 1.5 : 1.1));
        const xMud = mkPeak(215, 1.4, jaguarWeight * -2.2);
        const xMid = mkPeak(520, 1.05, jaguarWeight * -3.0);
        const xCfh = mkPeak(1450, 1.5, jaguarWeight * (isLct440 ? 2.4 : 2.8));
        const xV30 = mkPeak(2300, 1.65, jaguarWeight * -1.8);
        const xBite = mkPeak(3500, 1.45, jaguarWeight * (isLct440 ? 2.6 : 3.2) - bottomRowWeight * 0.5);
        const xTop = mkPeak(5350, 1.6, jaguarWeight * -1.0);

        const isoBleed = Math.max(0, distDelta) * (isLct440 ? 0.018 : 0.014);
        const directIso = offlineCtx.createGain();
        directIso.gain.value = 1.0 - isoBleed * 0.45;
        const isoConv = offlineCtx.createConvolver();
        isoConv.normalize = true;
        isoConv.buffer = isoBoothImpulse;
        const isoGain = offlineCtx.createGain();
        isoGain.gain.value = isoBleed;

        const slimeDPwrScale =
          !isLct440
            ? this.slimeDParams.powerOn && this.slimeDParams.powerAmpOn
              ? 0.14 + Math.max(0, Math.min(1, this.slimeDParams.powerAmpLevel)) * 1.02
              : 0.0
            : 1.0;

        const wetGain = offlineCtx.createGain();
        wetGain.gain.value =
          ((isLct440 ? 1.18 : 1.24) - Math.max(0, distDelta) * 0.12) *
          mic.level *
          closeHeadroomScale *
          slimeDPwrScale;

        reampHpf.connect(prox);
        prox.connect(mudDip);
        mudDip.connect(midGrowl);
        midGrowl.connect(toneDelta);
        toneDelta.connect(highShelf);
        highShelf.connect(airLpf);
        airLpf.connect(xLow);
        xLow.connect(xMud);
        xMud.connect(xMid);
        xMid.connect(xCfh);
        xCfh.connect(xV30);
        xV30.connect(xBite);
        xBite.connect(xTop);
        const offPan = offlineCtx.createStereoPanner();
        offPan.pan.value = Math.max(-1, Math.min(1, mic.pan ?? 0));

        xTop.connect(directIso);
        directIso.connect(wetGain);
        xTop.connect(isoConv);
        isoConv.connect(isoGain);
        isoGain.connect(wetGain);
        wetGain.connect(offPan);
        offPan.connect(postSum);
      };

      buildOfflineCloseMic(this.sm57Params, 'sm57');
      buildOfflineCloseMic(this.lct440Params, 'lct440');

      // Mic 3: LCT 240 PRO Room Condenser
      if (this.roomMicParams.enabled && this.roomMicParams.mix > 0.0001) {
        const sqFt = Math.max(90, Math.min(130, this.roomMicParams.roomSizeSqFt ?? 115));
        const sizeNorm = (sqFt - 90) / 40;
        const distFt = Math.max(2, Math.min(24, this.roomMicParams.distanceFt));
        const distNorm = (distFt - 2) / 22;
        const heightY = Math.max(0.15, Math.min(0.85, this.roomMicParams.posY ?? 0.52));
        const heightNorm = (0.52 - heightY) / 0.37;
        const lateral = Math.max(-1, Math.min(1, this.roomMicParams.lateral ?? 0.72));
        const effectiveSizeNorm = Math.max(0, Math.min(1, sizeNorm * 0.55 + distNorm * 0.55));

        const rHpf = offlineCtx.createBiquadFilter();
        rHpf.type = 'highpass';
        rHpf.frequency.value = 56;
        rHpf.Q.value = 0.707;

        const rLow = offlineCtx.createBiquadFilter();
        rLow.type = 'lowshelf';
        rLow.frequency.value = 92 - effectiveSizeNorm * 10;
        rLow.gain.value = 1.9 - effectiveSizeNorm * 0.45 - heightNorm * 1.15;

        const mkRoomPeak = (freq: number, q: number, gainDb: number) => {
          const f = offlineCtx.createBiquadFilter();
          f.type = 'peaking';
          f.frequency.value = freq;
          f.Q.value = q;
          f.gain.value = gainDb;
          return f;
        };

        const rMud = mkRoomPeak(215, 0.85, -5.8);
        const rMid = mkRoomPeak(820, 1.0, 2.1);
        const rScoop = mkRoomPeak(2100, 1.05, -3.6);
        const rSmooth = mkRoomPeak(4700, 1.15, -5.0);

        const rAirShelf = offlineCtx.createBiquadFilter();
        rAirShelf.type = 'highshelf';
        rAirShelf.frequency.value = 5800;
        rAirShelf.gain.value = -1.6 + heightNorm * 1.65 - distNorm * 3.4;

        const rAirLpf = offlineCtx.createBiquadFilter();
        rAirLpf.type = 'lowpass';
        rAirLpf.frequency.value = 7200;
        rAirLpf.Q.value = 0.65;

        const rXLow = mkRoomPeak(112, 1.35, 1.2);
        const rXMid = mkRoomPeak(520, 1.05, -1.7);
        const rXCfh = mkRoomPeak(1450, 1.5, 1.4);
        const rXBite = mkRoomPeak(3500, 1.45, 1.7);

        const pattern = this.roomMicParams.polarPattern;
        const baseDirect = pattern === 'cardioid' ? 0.68 : pattern === 'wide-cardioid' ? 0.54 : 0.38;
        const baseRoom = pattern === 'cardioid' ? 0.44 : pattern === 'wide-cardioid' ? 0.7 : 0.96;
        const directAmt = baseDirect * (1.12 - distNorm * 0.62);
        const roomSizeScale = (0.9 + effectiveSizeNorm * 0.32) * (0.76 + distNorm * 0.72);

        const rDirect = offlineCtx.createGain();
        rDirect.gain.value = directAmt;

        const rDelay = offlineCtx.createDelay(0.1);
        rDelay.delayTime.value = 0.0024 + distNorm * 0.0194;

        const rConvS = offlineCtx.createConvolver();
        rConvS.normalize = true;
        rConvS.buffer = createStudioRoomImpulse(offlineCtx, 90);
        const rGainS = offlineCtx.createGain();
        rGainS.gain.value = Math.cos(effectiveSizeNorm * Math.PI * 0.5);

        const rConvL = offlineCtx.createConvolver();
        rConvL.normalize = true;
        rConvL.buffer = createStudioRoomImpulse(offlineCtx, 130);
        const rGainL = offlineCtx.createGain();
        rGainL.gain.value = Math.sin(effectiveSizeNorm * Math.PI * 0.5);

        const rAmb = offlineCtx.createGain();
        rAmb.gain.value = baseRoom * roomSizeScale;

        const rPan = offlineCtx.createStereoPanner();
        rPan.pan.value = Math.max(-0.22, Math.min(0.22, lateral * (0.22 - distNorm * 0.14)));

        const rMix = offlineCtx.createGain();
        rMix.gain.value = this.roomMicParams.mix * 1.32;

        offIrWet.connect(rHpf);
        rHpf.connect(rLow);
        rLow.connect(rMud);
        rMud.connect(rMid);
        rMid.connect(rScoop);
        rScoop.connect(rSmooth);
        rSmooth.connect(rAirShelf);
        rAirShelf.connect(rAirLpf);
        rAirLpf.connect(rXLow);
        rXLow.connect(rXMid);
        rXMid.connect(rXCfh);
        rXCfh.connect(rXBite);

        rXBite.connect(rDirect);
        rDirect.connect(rPan);

        rXBite.connect(rDelay);
        rDelay.connect(rConvS);
        rConvS.connect(rGainS);
        rGainS.connect(rAmb);
        rDelay.connect(rConvL);
        rConvL.connect(rGainL);
        rGainL.connect(rAmb);
        rAmb.connect(rPan);

        rPan.connect(rMix);
        rMix.connect(postSum);
      }
    }

    // Channel-adaptive Post-Cabinet Dedicated Electric Guitar De-Harshing EQ
    const isCh1Clean = this.ampParams.activeChannel === 1;
    const dSub = offlineCtx.createBiquadFilter();
    dSub.type = 'highpass';
    dSub.frequency.value = isCh1Clean ? 50 : 72;
    dSub.Q.value = 0.707;

    const mkDePeak = (freq: number, q: number, gainDb: number) => {
      const f = offlineCtx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = freq;
      f.Q.value = q;
      f.gain.value = gainDb;
      return f;
    };

    const dFlub = mkDePeak(160, 2.8, isCh1Clean ? 0.0 : -2.4);
    const dMid = mkDePeak(880, 4.5, isCh1Clean ? 0.0 : -1.5);
    const dGlare = mkDePeak(2950, 5.5, isCh1Clean ? -0.6 : -1.4);
    const dWhistle = mkDePeak(4050, 6.0, isCh1Clean ? -1.0 : -2.8);
    const dSizzle = mkDePeak(5400, 2.8, isCh1Clean ? -0.8 : -4.4);

    const dFizz = offlineCtx.createBiquadFilter();
    dFizz.type = 'highshelf';
    dFizz.frequency.value = 5800;
    dFizz.gain.value = isCh1Clean ? -0.8 : -4.6;

    const dLpf = offlineCtx.createBiquadFilter();
    dLpf.type = 'lowpass';
    dLpf.frequency.value = isCh1Clean ? 6400 : 5700;
    dLpf.Q.value = 0.707;

    // Master output trim (always active for export even when speaker MON is muted)
    const masterOut = offlineCtx.createGain();
    masterOut.gain.value = Math.pow(10, this.config.outputGainDb / 20);

    postSum.connect(dSub);
    dSub.connect(dFlub);
    dFlub.connect(dMid);
    dMid.connect(dGlare);
    dGlare.connect(dWhistle);
    dWhistle.connect(dSizzle);
    dSizzle.connect(dFizz);
    dFizz.connect(dLpf);
    dLpf.connect(masterOut);
    masterOut.connect(offlineCtx.destination);

    srcNode.start(0);
    onProgress?.('rendering', 35);
    const renderedBuffer = await offlineCtx.startRendering();

    onProgress?.('encoding', 0);
    const blob = await encodeAudioBufferToMp3(renderedBuffer, 320, (pct) => {
      onProgress?.('encoding', pct);
    });

    const baseName = (this.uploadedFileName || 'clean_guitar')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'guitar_riff';
    const chTag = this.ampParams.activeChannel === 1 ? 'ch1_clean' : 'ch2_fire';
    const fileName = `${baseName}_reamped_${chTag}.mp3`;

    return {
      blob,
      fileName,
      durationSec: renderedBuffer.duration,
    };
  }

  public dispose(): void {
    this.simulator?.stop();
    this.phDoomSynth?.stop();
    this.stopUploadedSource(false);
    this.teardownLiveInput();
    try {
      this.slimeDLfoNode?.stop();
    } catch {
      // Oscillator already stopped
    }
    this.slimeDLfoNode = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
