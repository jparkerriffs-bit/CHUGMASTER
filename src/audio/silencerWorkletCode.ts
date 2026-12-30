import { composePedalWorkletSections } from '../pedals/dspRegistry';
import { WORKLET_DSP_HELPERS_CODE } from '../pedals/shared/workletDspHelpers';

const pedals = composePedalWorkletSections();
const extraTelemetryFields = pedals.telemetryFieldsCode
  ? `,\n${pedals.telemetryFieldsCode}`
  : '';

/**
 * High-Clarity Zero-Latency AudioWorkletProcessor for Dedicated Electric Metal Guitar:
 *   1. Dedicated Electric Guitar Hi-Z Input Conditioning (58 Hz – 6.4 kHz guitar-only bandwidth + 1MΩ pickup load)
 *   2. Input Trim & Hushmoney Noise Gate Circuit (fast transient-tracking JFET VCA stage)
 *   3. Modular Stompbox Pedal Chain composed from standalone folders in `src/pedals/<id>/dsp.ts`
 *   4. 2x Oversampled + ADAA (Antiderivative Anti-Aliasing) 4140 Dual-Channel Amp
 *      with High-Headroom Clean-Powered Metal Power Stage
 */
export const SILENCER_WORKLET_CODE = `
class SilencerProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      // Hushmoney Noise Gate Circuit & Input Trim
      { name: 'reductionDb', defaultValue: 0, minValue: -70, maxValue: 0, automationRate: 'k-rate' },
      { name: 'bypassed', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'inputGain', defaultValue: 1.0, minValue: 0.1, maxValue: 4.0, automationRate: 'k-rate' },

      // 4140 Amplifier Head
      { name: 'ampOperate', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ampChannel', defaultValue: 2, minValue: 1, maxValue: 2, automationRate: 'k-rate' },
      { name: 'ampGain', defaultValue: 8.2, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampLow', defaultValue: 6.8, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampMid', defaultValue: 4.6, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampHigh', defaultValue: 7.2, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampVolume', defaultValue: 5.4, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampMasterVolume', defaultValue: 7.0, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampPresence', defaultValue: 6.5, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampResonance', defaultValue: 6.4, minValue: 0, maxValue: 10, automationRate: 'k-rate' },

      // Cabinet IR offload flag (1 = external ConvolverNode loaded with Mesa 4x12 IR WAV)
      { name: 'cabIrActive', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },

      // Shure SM57 Dynamic Cardioid Fallback Microphone
      { name: 'micEnabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'micAxis', defaultValue: 0.22, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'micDist', defaultValue: 0.14, minValue: 0, maxValue: 1, automationRate: 'k-rate' },

${pedals.paramDescriptors}
    ];
  }

  constructor(options) {
    super();
    this.sr = sampleRate || 48000;
    // 2x oversampled internal sample rate for zero-aliasing tube distortion clarity (96 kHz @ 48 kHz, 192 kHz @ 96 kHz)
    this.osSr = this.sr * 2;

    const makeBiquad = () => ({ b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 });
    const makeAdaa = () => ({ x1: 0, F1: 0 });

    // Shared telemetry buffer dimensions (must initialize before pedal modules that allocate waveform taps)
    this.bypassInitialized = false;
    this.bypassMix = 0;
    this.operateMix = 1;
    this.waveLen = 128;
    this.wavePre = new Float32Array(this.waveLen);
    this.wavePost = new Float32Array(this.waveLen);
    this.waveIdx = 0;
    this.decimateCounter = 0;
    // Report telemetry at ~28 Hz regardless of 48 kHz or 96 kHz sample rate (zero audio-thread GC stalls)
    this.decimateFactor = Math.max(6, Math.round(this.sr / (this.waveLen * 28)));
    this.prePeak = 0;
    this.postPeak = 0;
    this.sidechainPeak = 0;

    // Input DC-blocking HPF (~18 Hz)
    this.hpAlpha = Math.exp((-2 * Math.PI * 18) / this.sr);
    this.hpPrevX = 0;
    this.hpPrevY = 0;

    // Dedicated Electric Guitar Hi-Z Input Conditioning (pure electric guitar bandwidth 58 Hz – 6.4 kHz)
    this.gtrInHpf = makeBiquad();
    this.gtrInLpf = makeBiquad();
    this.setBiquad(this.gtrInHpf, 'hpf', 58, 0.707, 0, this.sr);
    this.setBiquad(this.gtrInLpf, 'lpf', 6400, 0.707, 0, this.sr);

    // Channel 2 (Randall Dimebag x Sepultura Hybrid) Pre-Distortion Conditioning
    this.ch2InSubHpf = makeBiquad();
    this.gtrInTight = makeBiquad();
    this.gtrInClarity = makeBiquad();
    this.setBiquad(this.ch2InSubHpf, 'hpf', 86, 0.707, 0, this.osSr);
    this.setBiquad(this.gtrInTight, 'peaking', 235, 0.95, -1.7, this.osSr);
    this.setBiquad(this.gtrInClarity, 'peaking', 1780, 0.88, 2.7, this.osSr);

    // 2x Oversampling interpolation memory + crisp Butterworth downsampler anti-aliasing LPF
    this.prevToAmp = 0;
    this.osDownLpf1 = makeBiquad();
    this.osDownLpf2 = makeBiquad();
    const aaCutoff = Math.min(18500, this.sr * 0.41);
    this.setBiquad(this.osDownLpf1, 'lpf', aaCutoff, 0.5412, 0, this.osSr);
    this.setBiquad(this.osDownLpf2, 'lpf', aaCutoff, 1.3066, 0, this.osSr);

    // 1st-Order ADAA (Antiderivative Anti-Aliasing) states for every amp nonlinear stage
    this.adaaV1a = makeAdaa();
    this.adaaV1b = makeAdaa();
    this.adaaV2a = makeAdaa();
    this.adaaSepV1b = makeAdaa();
    this.adaaSepV2a = makeAdaa();
    this.adaaV2b = makeAdaa();
    this.adaaV3a = makeAdaa();
    this.adaaPi = makeAdaa();
    this.adaaPower = makeAdaa();
    this.adaaOrV1a = makeAdaa();
    this.adaaOrV1b = makeAdaa();
    this.adaaOrPi = makeAdaa();
    this.adaaOrPower = makeAdaa();
    this.adaaPost = makeAdaa();
    this.adaaSafeOut = makeAdaa();

    // Dynamic Pedal Routing: 0=cmoney, 3=eq6, 4=phdoom, 5=vitamind, 6=bossmt2, 7=bosschorus, 8=bossdelay, 9=bossreverb
    const initOpts = (options && options.processorOptions) || {};
    this.preOrder = Array.isArray(initOpts.preOrder) ? initOpts.preOrder.slice() : [0, 3, 4, 5, 6];
    this.postOrder = Array.isArray(initOpts.postOrder) ? initOpts.postOrder.slice() : [7, 8, 9];
    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'routing') {
        if (Array.isArray(data.preOrder)) {
          this.preOrder = data.preOrder.slice();
        }
        if (Array.isArray(data.postOrder)) {
          this.postOrder = data.postOrder.slice();
        }
      }
    };

    // 4140 Amp Internal Filters (all computed at 2x oversampled osSr for exact frequency accuracy)
    this.v1aRfiAlpha = Math.exp((-2 * Math.PI * 6900) / this.osSr);
    this.v1aRfiState = 0;

    this.v2aC48Alpha = Math.exp((-2 * Math.PI * 4550) / this.osSr);
    this.v2aC48State = 0;

    this.interStageHpAlpha = Math.exp((-2 * Math.PI * 148) / this.osSr);
    this.stageHpX = 0;
    this.stageHpY = 0;

    // Fallback speaker rolloff (~4.8 kHz at 1x)
    this.cabAlpha = Math.exp((-2 * Math.PI * 4800) / this.sr);
    this.cabState = 0;

    // Clean-Powered Output Section (all at 2x osSr)
    this.c53HpfAlpha = Math.exp((-2 * Math.PI * 72) / this.osSr);
    this.c53PrevX = 0;
    this.c53PrevY = 0;
    this.piC28Alpha = Math.exp((-2 * Math.PI * 24) / this.osSr);
    this.piC28PrevX = 0;
    this.piC28PrevY = 0;
    this.t2LpfAlpha = Math.exp((-2 * Math.PI * 5450) / this.osSr);
    this.t2LpfState = 0;
    this.screenSagEnv = 0;

    // Hushmoney internal envelope follower (ultra-fast 0.8 ms attack / 12 ms hold / 115 ms release)
    this.env = 0;
    this.gateGain = 1.0;
    this.gateOpen = false;
    this.holdCounter = 0;
    this.holdSamples = Math.floor(this.sr * 0.012);

    // Fallback Synthetic 4x12 Cabinet Voicing (at 1x sr, bypassed once real WAV IRs load)
    this.cabHpf = makeBiquad();
    this.cabThump = makeBiquad();
    this.cabScoop = makeBiquad();
    this.cabV30 = makeBiquad();
    this.cabNotch = makeBiquad();
    this.cabLpf = makeBiquad();

    this.setBiquad(this.cabHpf, 'hpf', 72, 0.78, 0, this.sr);
    this.setBiquad(this.cabThump, 'peaking', 115, 1.25, 1.8, this.sr);
    this.setBiquad(this.cabScoop, 'peaking', 550, 1.15, -1.6, this.sr);
    this.setBiquad(this.cabV30, 'peaking', 2750, 1.35, 3.4, this.sr);
    this.setBiquad(this.cabNotch, 'peaking', 4050, 5.0, -4.8, this.sr);
    this.setBiquad(this.cabLpf, 'lpf', 4650, 0.72, 0, this.sr);

    // Cathode Bypass Shelves at 2x osSr
    this.v1aCathodeShelf = makeBiquad();
    this.setBiquad(this.v1aCathodeShelf, 'lowshelf', 88, 0.707, -4.5, this.osSr);

    this.v1bCathodeShelf = makeBiquad();
    this.setBiquad(this.v1bCathodeShelf, 'lowshelf', 87.5, 0.707, -4.5, this.osSr);

    this.v2bCathodeShelf = makeBiquad();
    this.setBiquad(this.v2bCathodeShelf, 'lowshelf', 87.5, 0.707, -4.5, this.osSr);

    this.ch1BrightCap = makeBiquad();
    this.setBiquad(this.ch1BrightCap, 'highpass', 2150, 0.707, 0, this.osSr);

    // Channel 1 (SHEEN): Authentic British Clean Orange (OR120 / Rockerverb Clean) EL34 Channel at 2x osSr
    this.orInHpf = makeBiquad();
    this.setBiquad(this.orInHpf, 'hpf', 48, 0.707, 0, this.osSr);
    this.orJamesWarmth = makeBiquad();
    this.setBiquad(this.orJamesWarmth, 'peaking', 215, 0.78, 1.8, this.osSr);
    this.orBass = makeBiquad();
    this.orMid = makeBiquad();
    this.orTreb = makeBiquad();
    this.orFacHpf = makeBiquad();
    this.setBiquad(this.orFacHpf, 'hpf', 56, 0.68, 0, this.osSr);
    this.orChime = makeBiquad();
    this.setBiquad(this.orChime, 'peaking', 2850, 0.9, 1.8, this.osSr);
    this.orEl34Lpf = makeBiquad();
    this.setBiquad(this.orEl34Lpf, 'lpf', 6200, 0.707, 0, this.osSr);
    this.orRes = makeBiquad();
    this.orPres = makeBiquad();

    // Exact Bilinear 1st-Order Rhythm Network at 2x osSr
    const k = 2 * this.osSr;
    const tauZ = 0.001034;
    const tauP = 0.000625;
    const dcGain = 0.415;
    const a0Ch2 = 1 + k * tauP;
    this.ch2Net = {
      b0: (dcGain * (1 + k * tauZ)) / a0Ch2,
      b1: (dcGain * (1 - k * tauZ)) / a0Ch2,
      a1: (1 - k * tauP) / a0Ch2,
      x1: 0,
      y1: 0
    };

    // Channel 2 (FIRE) Randall Hybrid Preamp Filters at 2x osSr
    this.rt50BrightCap = makeBiquad();
    this.setBiquad(this.rt50BrightCap, 'highshelf', 2150, 0.707, 3.1, this.osSr);

    this.ch2TightHpf = makeBiquad();
    this.setBiquad(this.ch2TightHpf, 'hpf', 105, 0.72, 0, this.osSr);

    this.ch2MudCut = makeBiquad();
    this.setBiquad(this.ch2MudCut, 'peaking', 195, 0.98, -2.2, this.osSr);

    this.ch2PreBite = makeBiquad();
    this.setBiquad(this.ch2PreBite, 'peaking', 2250, 0.92, 2.5, this.osSr);

    this.ch2BoxCut = makeBiquad();
    this.setBiquad(this.ch2BoxCut, 'peaking', 370, 0.94, -2.6, this.osSr);

    this.ch2Grind = makeBiquad();
    this.setBiquad(this.ch2Grind, 'peaking', 720, 1.15, 2.8, this.osSr);

    this.ch2HonkDip = makeBiquad();
    this.setBiquad(this.ch2HonkDip, 'peaking', 1550, 1.15, 2.4, this.osSr);

    this.ch2Bite = makeBiquad();
    this.setBiquad(this.ch2Bite, 'peaking', 3350, 1.0, 2.8, this.osSr);

    // Exact 3rd-Order Passive FMV Tone Stack at 2x osSr
    this.fmv = { b0: 1, b1: 0, b2: 0, b3: 0, a1: 0, a2: 0, a3: 0 };
    this.fmvX1 = 0; this.fmvX2 = 0; this.fmvX3 = 0;
    this.fmvY1 = 0; this.fmvY2 = 0; this.fmvY3 = 0;

    // Hybrid Driver Recovery Shelf & Active Resonance / Presence at 2x osSr
    this.v3aShelf = makeBiquad();
    this.setBiquad(this.v3aShelf, 'highshelf', 5700, 0.707, -1.3, this.osSr);
    this.ampEqRes = makeBiquad();
    this.ampEqPres = makeBiquad();
    this.lastAmpEqKey = '';
    this.updateAmpToneStack(0.68, 0.46, 0.72, 0.65, 0.64);

    // Fallback Shure SM57 Filter Bank at 1x sr
    this.micHpf = makeBiquad();
    this.micProx = makeBiquad();
    this.micPunch = makeBiquad();
    this.micAirLpf = makeBiquad();
    this.micMix = 1;
    this.lastMicKey = '';
    this.updateSm57Voicing(0.22, 0.14);

    // Initialize every standalone pedal module from src/pedals/<id>/dsp.ts
${pedals.initCode}
  }

${WORKLET_DSP_HELPERS_CODE}

  updateAmpToneStack(low01, mid01, high01, pres01, res01) {
    const key =
      Math.round(low01 * 100) + '|' +
      Math.round(mid01 * 100) + '|' +
      Math.round(high01 * 100) + '|' +
      Math.round(pres01 * 100) + '|' +
      Math.round(res01 * 100);
    if (key === this.lastAmpEqKey) return;
    this.lastAmpEqKey = key;

    // 1. Exact 4x4 Nodal Admittance Polynomial -> Bilinear 3rd-Order IIR at 2x osSr
    const C1 = 470e-12;
    const C2 = 22e-9;
    const C3 = 22e-9;
    const R1 = 47e3;
    const R2 = 250e3;
    const Rb = Math.max(250, Math.pow(Math.max(0, Math.min(1, low01)), 1.5) * 500e3);
    const Rm = Math.max(250, Math.pow(Math.max(0, Math.min(1, mid01)), 1.25) * 50e3);
    const t = Math.max(0.01, Math.min(0.99, Math.pow(Math.max(0, Math.min(1, high01)), 1.4)));

    const G1 = 1 / R1;
    const G2 = 1 / R2;
    const Gb = 1 / Rb;
    const Gm = 1 / Rm;

    const pMul2 = (a, b) => {
      const r = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        if (a[i]) {
          for (let j = 0; j < 4; j++) {
            if (b[j] && i + j < 4) r[i + j] += a[i] * b[j];
          }
        }
      }
      return r;
    };

    const M = [
      [[G2, C1, 0, 0], [-G2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
      [[-G2, 0, 0, 0], [G2 + Gb, C2, 0, 0], [-Gb, 0, 0, 0], [0, -C2, 0, 0]],
      [[0, 0, 0, 0], [-Gb, 0, 0, 0], [Gb + Gm, C3, 0, 0], [0, -C3, 0, 0]],
      [[0, 0, 0, 0], [0, -C2, 0, 0], [0, -C3, 0, 0], [G1, C2 + C3, 0, 0]]
    ];
    const rhs = [[0, C1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [G1, 0, 0, 0]];

    const perms = [
      [0,1,2,3,1],[0,1,3,2,-1],[0,2,1,3,-1],[0,2,3,1,1],[0,3,1,2,1],[0,3,2,1,-1],
      [1,0,2,3,-1],[1,0,3,2,1],[1,2,0,3,1],[1,2,3,0,-1],[1,3,0,2,-1],[1,3,2,0,1],
      [2,0,1,3,1],[2,0,3,1,-1],[2,1,0,3,-1],[2,1,3,0,1],[2,3,0,1,1],[2,3,1,0,-1],
      [3,0,1,2,-1],[3,0,2,1,1],[3,1,0,2,1],[3,1,2,0,-1],[3,2,0,1,-1],[3,2,1,0,1]
    ];

    const det4 = (mat) => {
      const res = [0, 0, 0, 0];
      for (let p = 0; p < 24; p++) {
        const perm = perms[p];
        let prod = pMul2(mat[0][perm[0]], mat[1][perm[1]]);
        prod = pMul2(prod, mat[2][perm[2]]);
        prod = pMul2(prod, mat[3][perm[3]]);
        const sgn = perm[4];
        res[0] += sgn * prod[0];
        res[1] += sgn * prod[1];
        res[2] += sgn * prod[2];
        res[3] += sgn * prod[3];
      }
      return res;
    };

    const A = det4(M);
    const M0 = M.map((r, i) => r.map((v, j) => (j === 0 ? rhs[i] : v)));
    const M1 = M.map((r, i) => r.map((v, j) => (j === 1 ? rhs[i] : v)));
    const N0 = det4(M0);
    const N1 = det4(M1);

    const b0 = N1[0] + t * (N0[0] - N1[0]);
    const b1 = N1[1] + t * (N0[1] - N1[1]);
    const b2 = N1[2] + t * (N0[2] - N1[2]);
    const b3 = N1[3] + t * (N0[3] - N1[3]);
    const a0 = A[0], a1 = A[1], a2 = A[2], a3 = A[3];

    const c = 2 * this.osSr;
    const c2 = c * c;
    const c3 = c * c * c;
    const B0 = b0 + b1 * c + b2 * c2 + b3 * c3;
    const B1 = 3 * b0 + b1 * c - b2 * c2 - 3 * b3 * c3;
    const B2 = 3 * b0 - b1 * c - b2 * c2 + 3 * b3 * c3;
    const B3 = b0 - b1 * c + b2 * c2 - b3 * c3;
    const A0 = a0 + a1 * c + a2 * c2 + a3 * c3;
    const A1 = 3 * a0 + a1 * c - a2 * c2 - 3 * a3 * c3;
    const A2 = 3 * a0 - a1 * c - a2 * c2 + 3 * a3 * c3;
    const A3 = a0 - a1 * c + a2 * c2 - a3 * c3;

    this.fmv.b0 = B0 / A0;
    this.fmv.b1 = B1 / A0;
    this.fmv.b2 = B2 / A0;
    this.fmv.b3 = B3 / A0;
    this.fmv.a1 = A1 / A0;
    this.fmv.a2 = A2 / A0;
    this.fmv.a3 = A3 / A0;

    // 2. Randall Hybrid Active Resonance & Presence at 2x osSr
    const resDb = (Math.max(0, Math.min(1, res01)) - 0.14) * 9.0;
    const presDb = (Math.max(0, Math.min(1, pres01)) - 0.25) * 8.4;
    this.setBiquad(this.ampEqRes, 'peaking', 94, 1.26, resDb, this.osSr);
    this.setBiquad(this.ampEqPres, 'highshelf', 3150, 0.76, presDb, this.osSr);

    // 3. Channel 1 Clean Orange Baxandall / James Passive Tone Stack + British EL34 NFB at 2x osSr
    const orBassDb = (Math.max(0, Math.min(1, low01)) - 0.5) * 12.0 + 1.2;
    const orMidDb = (Math.max(0, Math.min(1, mid01)) - 0.5) * 10.5 + 1.3;
    const orTrebDb = (Math.max(0, Math.min(1, high01)) - 0.5) * 11.5 + 2.0;
    const orResDb = (Math.max(0, Math.min(1, res01)) - 0.35) * 7.5 + 1.0;
    const orPresDb = (Math.max(0, Math.min(1, pres01)) - 0.30) * 8.0 + 1.6;
    this.setBiquad(this.orBass, 'lowshelf', 120, 0.707, orBassDb, this.osSr);
    this.setBiquad(this.orMid, 'peaking', 580, 0.85, orMidDb, this.osSr);
    this.setBiquad(this.orTreb, 'highshelf', 1650, 0.707, orTrebDb, this.osSr);
    this.setBiquad(this.orRes, 'peaking', 102, 1.05, orResDb, this.osSr);
    this.setBiquad(this.orPres, 'highshelf', 2600, 0.707, orPresDb, this.osSr);
  }

  updateSm57Voicing(axis, dist) {
    const key = Math.round(axis * 100) + '|' + Math.round(dist * 100);
    if (key === this.lastMicKey) return;
    this.lastMicKey = key;

    const hpfFreq = 92 + dist * 22;
    const proxDb = (1.0 - dist) * 2.6 - 0.5;
    const punchFreq = 4500 - axis * 850;
    const punchDb = 2.6 - axis * 1.6;
    const airLpfFreq = 5800 - axis * 1900 - dist * 450;

    this.setBiquad(this.micHpf, 'hpf', hpfFreq, 0.62, 0, this.sr);
    this.setBiquad(this.micProx, 'peaking', 185, 1.0, proxDb, this.sr);
    this.setBiquad(this.micPunch, 'peaking', punchFreq, 1.1, punchDb, this.sr);
    this.setBiquad(this.micAirLpf, 'lpf', airLpfFreq, 0.707, 0, this.sr);
  }

${pedals.methodsCode}

  applyPedal(pedalIdx, sig, ${pedals.applyArgsList}) {
${pedals.applyCasesCode}
    return sig;
  }

  // Runs one sample of the dual-channel amp + clean-powered metal power stage at 2x oversampled rate
  processAmpSample2x(toAmpOs, isCh2, ampGain, gainCurve, rt50Gain, volTaper, masterTaper, ampVol) {
    if (isCh2) {
      // Channel 2 (FIRE): Phase-Coherent Dual-Core Randall Hybrid (2x Oversampled ADAA)
      let ch2In = this.runBiquad(this.ch2InSubHpf, toAmpOs);
      ch2In = this.runBiquad(this.gtrInTight, ch2In);
      ch2In = this.runBiquad(this.gtrInClarity, ch2In);
      this.v1aRfiState = this.v1aRfiAlpha * this.v1aRfiState + (1 - this.v1aRfiAlpha) * ch2In;

      // Stage 1: Shared High-Headroom Randall Input Stage
      const q1Grid = this.runBiquad(this.v1aCathodeShelf, this.v1aRfiState);
      const q1Out = this.jfetADAA(q1Grid * 2.25, 0.04, this.adaaV1a);

      let rtPre = this.runBiquad(this.ch2TightHpf, q1Out * 0.69);
      rtPre = this.runBiquad(this.ch2MudCut, rtPre);
      rtPre = this.runBiquad(this.ch2PreBite, rtPre);

      const rtGainBleed = this.runBiquad(this.rt50BrightCap, rtPre) * (0.26 * (1.0 - ampGain * 0.72));
      const rtNet =
        this.ch2Net.b0 * rtPre +
        this.ch2Net.b1 * this.ch2Net.x1 -
        this.ch2Net.a1 * this.ch2Net.y1;
      this.ch2Net.x1 = rtPre;
      this.ch2Net.y1 = rtNet;

      const toCore = rtNet * rt50Gain + rtGainBleed;
      const coreTight = this.runBiquad(this.v1bCathodeShelf, toCore);

      // Parallel Core A (52%): Dimebag Randall Solid-State JFET + Asymmetric Silicon/LED Diode Hard-Clipper
      const dimeJfet = this.jfetADAA(coreTight * 5.60, 0.05, this.adaaV1b) * 0.78;
      const dimeCore = this.randallDiodeADAA(dimeJfet * 2.35, 0.14, this.adaaV2a);

      // Parallel Core B (48%): Sepultura-Style Randall RT50 Asymmetric Tube Overdrive + Cold-Clipper
      const sepV1b = this.triodeADAA(coreTight * 5.25, 0.05, this.adaaSepV1b) * 0.74;
      const sepCore = this.triodeADAA(sepV1b * 2.80, -0.26, this.adaaSepV2a);

      const hybridClipped = dimeCore * 0.52 + sepCore * 0.48;
      this.v2aC48State = this.v2aC48Alpha * this.v2aC48State + (1 - this.v2aC48Alpha) * hybridClipped;

      // Stage 4: Tight Interstage HPF -> Hybrid Final Gain & Harmonic Recovery Stage (ADAA)
      const tight = this.interStageHpAlpha * (this.stageHpY + this.v2aC48State - this.stageHpX);
      this.stageHpX = this.v2aC48State;
      this.stageHpY = tight;
      const q3Tight = this.runBiquad(this.v2bCathodeShelf, tight);
      const q3Hybrid =
        this.randallDiodeADAA(q3Tight * 2.95, -0.08, this.adaaV2b) * 0.52 +
        this.triodeADAA(q3Tight * 5.10, 0.06, this.adaaV3a) * 0.48;

      let rtOut = q3Hybrid * (1.56 - gainCurve * 0.15);
      rtOut = this.runBiquad(this.ch2BoxCut, rtOut);
      rtOut = this.runBiquad(this.ch2Grind, rtOut);
      rtOut = this.runBiquad(this.ch2HonkDip, rtOut);
      const preampOut = this.runBiquad(this.ch2Bite, rtOut);

      // Passive 3-Band Randall / FMV Tone Stack (Low / Mid / High)
      const fmvOut =
        this.fmv.b0 * preampOut +
        this.fmv.b1 * this.fmvX1 +
        this.fmv.b2 * this.fmvX2 +
        this.fmv.b3 * this.fmvX3 -
        this.fmv.a1 * this.fmvY1 -
        this.fmv.a2 * this.fmvY2 -
        this.fmv.a3 * this.fmvY3;
      this.fmvX3 = this.fmvX2;
      this.fmvX2 = this.fmvX1;
      this.fmvX1 = preampOut;
      this.fmvY3 = this.fmvY2;
      this.fmvY2 = this.fmvY1;
      this.fmvY1 = fmvOut;

      // High-Headroom Randall Hybrid MOSFET/6L6 Power Stage
      const postVol = fmvOut * 2.0 * volTaper * masterTaper;
      const c53Coupled = this.c53HpfAlpha * (this.c53PrevY + postVol - this.c53PrevX);
      this.c53PrevX = postVol;
      this.c53PrevY = c53Coupled;
      const driverStage = this.runBiquad(
        this.v3aShelf,
        this.triodeADAA(c53Coupled * 0.84, 0.02, this.adaaPi) * 1.22
      );

      const piCoupled = this.piC28Alpha * (this.piC28PrevY + driverStage - this.piC28PrevX);
      this.piC28PrevX = driverStage;
      this.piC28PrevY = piCoupled;

      const absPi = Math.abs(piCoupled);
      const sagCoeff = absPi > this.screenSagEnv ? 0.0018 : 0.00028;
      this.screenSagEnv += (absPi - this.screenSagEnv) * sagCoeff;
      const hybridRailStiffness = 1.0 / (1.0 + this.screenSagEnv * 0.075);

      const hybridPower = this.tanhADAA(piCoupled * hybridRailStiffness * 0.66, this.adaaPower) * 1.54;

      this.t2LpfState = this.t2LpfAlpha * this.t2LpfState + (1 - this.t2LpfAlpha) * hybridPower;
      let pOut = this.runBiquad(this.ampEqRes, this.t2LpfState);
      pOut = this.runBiquad(this.ampEqPres, pOut);
      return pOut;
    }

    // Channel 1 (SHEEN): Lush British Clean Orange (OR120 / Rockerverb Clean) Tube Channel (ADAA 2x Oversampled)
    this.v1aRfiState = this.v1aRfiAlpha * this.v1aRfiState + (1 - this.v1aRfiAlpha) * toAmpOs;
    const orGrid = this.runBiquad(this.orInHpf, this.v1aRfiState);
    const orV1a = this.triodeADAA(orGrid * 1.55, 0.08, this.adaaOrV1a) * 1.16;

    let orTs = this.runBiquad(this.orJamesWarmth, orV1a);
    orTs = this.runBiquad(this.orBass, orTs);
    orTs = this.runBiquad(this.orMid, orTs);
    orTs = this.runBiquad(this.orTreb, orTs);

    const ch1CleanDrive = 0.36;
    const orGainTaper = 0.56 + Math.pow(ch1CleanDrive, 1.75) * 4.1;
    const orBright = this.runBiquad(this.ch1BrightCap, orTs) * 0.30;
    const toOrV1B = orTs * orGainTaper + orBright;
    const orV1b = this.triodeADAA(toOrV1B * 1.52, 0.075, this.adaaOrV1b) * 1.18;

    const orFac = this.runBiquad(this.orFacHpf, orV1b);
    const orChanVol = ampVol <= 0.002 ? 0.0 : Math.pow(ampVol, 1.55);
    const orPi = this.triodeADAA(orFac * 1.28 * orChanVol * masterTaper, 0.045, this.adaaOrPi) * 1.22;

    const absOrPi = Math.abs(orPi);
    const orSagCoeff = absOrPi > this.screenSagEnv ? 0.0014 : 0.00016;
    this.screenSagEnv += (absOrPi - this.screenSagEnv) * orSagCoeff;
    const el34Sag = 1.0 / (1.0 + this.screenSagEnv * 0.26);

    const quadEl34 = this.tanhADAA(orPi * el34Sag * 0.86, this.adaaOrPower) * 1.48;
    let orOut = this.runBiquad(this.orChime, quadEl34);
    orOut = this.runBiquad(this.orEl34Lpf, orOut);
    orOut = this.runBiquad(this.orRes, orOut);
    return this.runBiquad(this.orPres, orOut);
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || outL;
    const inL = input && input[0] ? input[0] : null;
    const blockSize = outL.length;

    const reductionDb = parameters.reductionDb[0];
    const isBypassed = parameters.bypassed[0] >= 0.5;
    const inputGain = parameters.inputGain[0];

    const ampOperate = parameters.ampOperate[0] >= 0.5;
    const ampChannel = Math.round(parameters.ampChannel[0]);
    const ampGain = parameters.ampGain[0] / 10;
    const ampLow = parameters.ampLow[0] / 10;
    const ampMid = parameters.ampMid[0] / 10;
    const ampHigh = parameters.ampHigh[0] / 10;
    const ampVol = parameters.ampVolume[0] / 10;
    const ampMaster = parameters.ampMasterVolume[0] / 10;
    const ampPresence = parameters.ampPresence[0] / 10;
    const ampResonance = parameters.ampResonance[0] / 10;
    this.updateAmpToneStack(ampLow, ampMid, ampHigh, ampPresence, ampResonance);

    const cabIrActive = parameters.cabIrActive[0] >= 0.5;
    const micEnabled = parameters.micEnabled[0] >= 0.5;
    const micAxis = parameters.micAxis[0];
    const micDist = parameters.micDist[0];
    if (!cabIrActive) {
      this.updateSm57Voicing(micAxis, micDist);
    }

${pedals.readBlockParamsCode}

    const attackCoeff = Math.exp(-1 / (this.sr * 0.0008));
    const envReleaseCoeff = Math.exp(-1 / (this.sr * 0.032));
    const gateAttackCoeff = Math.exp(-1 / (this.sr * 0.0010));
    const fixedReleaseCoeff = Math.exp(-1 / (this.sr * 0.115));
    const bypassSlew = 0.025;

    const openThresh = this.dbToLinear(-42);
    const closeThresh = this.dbToLinear(-45.5);
    const minGain = this.dbToLinear(reductionDb);

    const isCh2 = ampChannel >= 2;
    const gainCurve = Math.pow(Math.max(0, Math.min(1, ampGain)), 1.65);
    const volTaper = ampVol <= 0.002 ? 0.0 : Math.pow(ampVol, 1.85);
    const masterTaper = ampMaster <= 0.002 ? 0.0 : Math.pow(ampMaster, 1.75) * 1.85;
    const rt50Gain = 0.34 + gainCurve * 4.45;

    if (!this.bypassInitialized) {
      this.bypassMix = isBypassed ? 1.0 : 0.0;
${pedals.initBypassSlewCode}
      this.bypassInitialized = true;
    }

    for (let i = 0; i < blockSize; i++) {
      const rawIn = inL ? inL[i] * inputGain : 0;

      // 1. Input DC block + Dedicated Electric Guitar Hi-Z Bandwidth Conditioning (58 Hz – 6.4 kHz)
      const dcBlocked = this.hpAlpha * (this.hpPrevY + rawIn - this.hpPrevX);
      this.hpPrevX = rawIn;
      this.hpPrevY = dcBlocked;

      let bufferedIn = this.runBiquad(this.gtrInHpf, dcBlocked);
      bufferedIn = this.runBiquad(this.gtrInLpf, bufferedIn);

      // 1.5 Update Noise Gate & Standalone Pedal Bypass Slews
      const targetBypass = isBypassed ? 1.0 : 0.0;
      this.bypassMix += (targetBypass - this.bypassMix) * bypassSlew;
      if (isBypassed && this.bypassMix > 0.9999) {
        this.bypassMix = 1.0;
      } else if (!isBypassed && this.bypassMix < 1e-5) {
        this.bypassMix = 0.0;
      }

${pedals.stepBypassSlewCode}

${pedals.preProcessDiCode}

      // 2. Hushmoney Internal Detector (tracks dedicated electric guitar DI input)
      const detectorIn = muteAtten === 1.0 ? bufferedIn : bufferedIn * muteAtten;
      const rect = Math.abs(detectorIn);
      if (rect > this.env) {
        this.env = attackCoeff * this.env + (1 - attackCoeff) * rect;
      } else {
        this.env = envReleaseCoeff * this.env + (1 - envReleaseCoeff) * rect;
      }
      if (this.env > this.sidechainPeak) this.sidechainPeak = this.env;

      if (this.gateOpen) {
        if (this.env >= closeThresh) {
          this.holdCounter = this.holdSamples;
        } else if (this.holdCounter > 0) {
          this.holdCounter--;
        } else {
          this.gateOpen = false;
        }
      } else {
        if (this.env >= openThresh) {
          this.gateOpen = true;
          this.holdCounter = this.holdSamples;
        }
      }

      const targetGateGain = this.gateOpen ? 1.0 : minGain;
      if (targetGateGain > this.gateGain) {
        this.gateGain = gateAttackCoeff * this.gateGain + (1 - gateAttackCoeff) * targetGateGain;
      } else {
        this.gateGain = fixedReleaseCoeff * this.gateGain + (1 - fixedReleaseCoeff) * targetGateGain;
      }

      // 3. Input Noise Gate + Pre-Amp Pedal Chain
      const gatedIn = this.bypassMix >= 1.0
        ? bufferedIn
        : this.bypassMix <= 0.0
          ? bufferedIn * this.gateGain
          : (bufferedIn * this.gateGain) * (1.0 - this.bypassMix) + bufferedIn * this.bypassMix;

      let toAmp = gatedIn;
      for (let p = 0; p < this.preOrder.length; p++) {
        toAmp = this.applyPedal(this.preOrder[p], toAmp, ${pedals.applyArgsList});
      }

      // 4. 2x Oversampled + ADAA Dual-Channel Amp Head & Clean-Powered Metal Power Section
      const midIn = 0.5 * (this.prevToAmp + toAmp);
      this.prevToAmp = toAmp;

      const osOut0 = this.processAmpSample2x(midIn, isCh2, ampGain, gainCurve, rt50Gain, volTaper, masterTaper, ampVol);
      const aa0 = this.runBiquad(this.osDownLpf2, this.runBiquad(this.osDownLpf1, osOut0));

      const osOut1 = this.processAmpSample2x(toAmp, isCh2, ampGain, gainCurve, rt50Gain, volTaper, masterTaper, ampVol);
      const aa1 = this.runBiquad(this.osDownLpf2, this.runBiquad(this.osDownLpf1, osOut1));

      let powerOut = aa1;
      void aa0;
      if (volTaper === 0.0 || masterTaper === 0.0) powerOut = 0.0;

      const targetOp = ampOperate ? 1.0 : 0.0;
      this.operateMix += (targetOp - this.operateMix) * 0.015;

      // 5. Dynamic Post-Amp Pedal Chain (FX Loop) — ultra-high headroom so Resonance bass boost never clips into fizz
      let postAmpSignal = (this.tanhADAA(powerOut * 0.22, this.adaaPost) / 0.22) * this.operateMix;
      for (let p = 0; p < this.postOrder.length; p++) {
        postAmpSignal = this.applyPedal(this.postOrder[p], postAmpSignal, ${pedals.applyArgsList});
      }

      this.cabState = this.cabAlpha * this.cabState + (1 - this.cabAlpha) * postAmpSignal;

      let safeOut = 0;
      if (cabIrActive) {
        safeOut = (this.postOrder.length > 0 ? this.tanhADAA(postAmpSignal * 0.16, this.adaaSafeOut) / 0.16 : postAmpSignal) * muteAtten;
      } else {
        const ampOut = this.postOrder.length > 0 ? this.tanhADAA(this.cabState * 0.16, this.adaaSafeOut) / 0.16 : this.cabState;

        let cabProcessed = this.runBiquad(this.cabHpf, ampOut);
        cabProcessed = this.runBiquad(this.cabThump, cabProcessed);
        cabProcessed = this.runBiquad(this.cabScoop, cabProcessed);
        cabProcessed = this.runBiquad(this.cabV30, cabProcessed);
        cabProcessed = this.runBiquad(this.cabNotch, cabProcessed);
        cabProcessed = this.runBiquad(this.cabLpf, cabProcessed) * 1.12;

        let micOut = this.runBiquad(this.micHpf, cabProcessed);
        micOut = this.runBiquad(this.micProx, micOut);
        micOut = this.runBiquad(this.micPunch, micOut);
        micOut = this.runBiquad(this.micAirLpf, micOut) * (1.06 - micDist * 0.14);

        const targetMic = micEnabled ? 1.0 : 0.0;
        this.micMix += (targetMic - this.micMix) * 0.02;
        const postMic = micOut * this.micMix + cabProcessed * (1.0 - this.micMix);

        safeOut = Math.tanh(postMic * 0.90) * muteAtten;
      }

      outL[i] = safeOut;
      if (outR !== outL) outR[i] = safeOut;

      const absPre = Math.abs(bufferedIn);
      const absPost = Math.abs(safeOut);
      if (absPre > this.prePeak) this.prePeak = absPre;
      if (absPost > this.postPeak) this.postPeak = absPost;

      this.decimateCounter++;
      if (this.decimateCounter >= this.decimateFactor) {
        this.decimateCounter = 0;
        this.wavePre[this.waveIdx] = Math.max(-1, Math.min(1, bufferedIn));
        this.wavePost[this.waveIdx] = Math.max(-1, Math.min(1, safeOut));
${pedals.decimateSampleCode}
        this.waveIdx++;

        if (this.waveIdx >= this.waveLen) {
          this.waveIdx = 0;
          const grDb = isBypassed ? 0 : this.linearToDb(this.gateGain);
          const stateStr = isBypassed
            ? 'bypassed'
            : this.gateOpen
              ? 'open'
              : this.gateGain > minGain * 1.15
                ? 'closing'
                : 'closed';

${pedals.telemetryPrepareCode}

          this.port.postMessage({
            prePeakDb: this.linearToDb(this.prePeak),
            postPeakDb: this.linearToDb(this.postPeak),
            sidechainDb: this.linearToDb(this.sidechainPeak),
            gainReductionDb: grDb,
            gateState: stateStr,
            waveformPre: this.wavePre.slice(),
            waveformPost: this.wavePost.slice()${extraTelemetryFields}
          });

          this.prePeak *= 0.25;
          this.postPeak *= 0.25;
          this.sidechainPeak *= 0.25;
${pedals.telemetryDecayCode}
        }
      }
    }

    return true;
  }
}

registerProcessor('silencer-processor', SilencerProcessor);
`;
