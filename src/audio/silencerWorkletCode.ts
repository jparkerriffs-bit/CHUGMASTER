/**
 * AudioWorkletProcessor code for:
 *   1. Input Trim & Hushmoney Noise Gate Circuit (Crime/Reduction VCA stage with fixed internal detector)
 *   2. CMoney Digital Tuner Mute & 6-Band Graphic EQ
 *   3. 4140 2-Channel Tube Amplifier Head
 */
export const SILENCER_WORKLET_CODE = `
class SilencerProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      // CMoney Digital Tuner Mute
      { name: 'tunerMuted', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },

      // Hushmoney Noise Gate Circuit & Input Trim
      { name: 'reductionDb', defaultValue: 0, minValue: -70, maxValue: 0, automationRate: 'k-rate' },
      { name: 'bypassed', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'inputGain', defaultValue: 1.0, minValue: 0.1, maxValue: 4.0, automationRate: 'k-rate' },

      // MXR M109 Six Band Graphic Equalizer (+/-18 dB per band + true bypass)
      { name: 'mxrBypassed', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mxr100', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr200', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr400', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr800', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr1k6', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr3k2', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },

      // 4140 Amplifier Head
      { name: 'ampOperate', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ampChannel', defaultValue: 2, minValue: 1, maxValue: 2, automationRate: 'k-rate' },
      { name: 'ampGain', defaultValue: 7.6, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampLow', defaultValue: 6.2, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampMid', defaultValue: 4.5, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampHigh', defaultValue: 6.4, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampVolume', defaultValue: 5.0, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampMasterVolume', defaultValue: 7.0, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampPresence', defaultValue: 5.8, minValue: 0, maxValue: 10, automationRate: 'k-rate' },
      { name: 'ampResonance', defaultValue: 5.6, minValue: 0, maxValue: 10, automationRate: 'k-rate' },

      // Cabinet IR offload flag (1 = external ConvolverNode loaded with Mesa 4x12 IR WAV)
      { name: 'cabIrActive', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },

      // Shure SM57 Dynamic Cardioid Fallback Microphone (40 Hz - 15 kHz)
      { name: 'micEnabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'micAxis', defaultValue: 0.22, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'micDist', defaultValue: 0.14, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate || 48000;

    // Input DC-blocking HPF (~16 Hz)
    this.hpAlpha = Math.exp((-2 * Math.PI * 16) / this.sr);
    this.hpPrevX = 0;
    this.hpPrevY = 0;

    // CMoney Tuner Mute & 6-Band EQ Bypass Slew
    this.bypassInitialized = false;
    this.tunerMuteMix = 0;
    this.mxrBypassMix = 0;

    // Dynamic Pedal Routing: 0=cmoney, 3=eq6
    this.preOrder = [0, 3];
    this.postOrder = [];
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

    // 4140 V1A Input Stage & V2A->V2B C48 Channel 2 Rhythm Voicing (~5.6 kHz crisp rhythm pick attack)
    this.v1aRfiAlpha = Math.exp((-2 * Math.PI * 16000) / this.sr);
    this.v1aRfiState = 0;

    this.v2aC48Alpha = Math.exp((-2 * Math.PI * 5600) / this.sr);
    this.v2aC48State = 0;

    // 4140 Tight coupling HPF between high-gain 12AX7 stages (~115 Hz)
    this.interStageHpAlpha = Math.exp((-2 * Math.PI * 115) / this.sr);
    this.stageHpX = 0;
    this.stageHpY = 0;

    // Speaker-friendly output transformer rolloff (~4.8 kHz fallback)
    this.cabAlpha = Math.exp((-2 * Math.PI * 4800) / this.sr);
    this.cabState = 0;

    // 4140 Output Section: C53/R103 (48Hz), C28/C29 (.047uF + 220K = 15.4Hz), R210 Screen Sag, T2 (70500207) Transformer
    this.c53HpfAlpha = Math.exp((-2 * Math.PI * 48) / this.sr);
    this.c53PrevX = 0;
    this.c53PrevY = 0;
    this.piC28Alpha = Math.exp((-2 * Math.PI * 15.4) / this.sr);
    this.piC28PrevX = 0;
    this.piC28PrevY = 0;
    this.t2LpfAlpha = Math.exp((-2 * Math.PI * 7400) / this.sr);
    this.t2LpfState = 0;
    this.screenSagEnv = 0;

    // Hushmoney internal envelope follower (fixed -42 dB detect / 120 ms release)
    this.env = 0;
    this.gateGain = 1.0;
    this.gateOpen = false;
    this.holdCounter = 0;
    this.holdSamples = Math.floor(this.sr * 0.012);

    this.bypassMix = 0;
    this.operateMix = 1;

    this.humPhase = 0;
    this.noiseSeed = 0x12345678;

    this.waveLen = 128;
    this.wavePre = new Float32Array(this.waveLen);
    this.wavePost = new Float32Array(this.waveLen);
    this.waveIdx = 0;
    this.decimateCounter = 0;
    this.decimateFactor = 6;

    this.prePeak = 0;
    this.postPeak = 0;
    this.sidechainPeak = 0;

    // Fixed Mesa/Boogie 4FB Standard 4x12 Oversized Straight Cabinet Voicing (4x Celestion V30)
    const makeBiquad = () => ({ b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 });
    this.cabHpf = makeBiquad();
    this.cabThump = makeBiquad();
    this.cabScoop = makeBiquad();
    this.cabV30 = makeBiquad();
    this.cabNotch = makeBiquad();
    this.cabLpf = makeBiquad();

    this.setBiquad(this.cabHpf, 'hpf', 75, 0.8, 0);
    this.setBiquad(this.cabThump, 'peaking', 115, 1.25, 1.8);
    this.setBiquad(this.cabScoop, 'peaking', 550, 1.15, -1.6);
    this.setBiquad(this.cabV30, 'peaking', 2750, 1.35, 3.6);
    this.setBiquad(this.cabNotch, 'peaking', 4050, 5.0, -4.5);
    this.setBiquad(this.cabLpf, 'lpf', 4650, 0.72, 0);

    // V1A (R12 1.8K // C3 1uF), V1B (R17 1.82K // C4 1uF), V2B (R13 1.82K // C5 1uF) 87.5-88 Hz Cathode Bypass Shelves
    this.v1aCathodeShelf = makeBiquad();
    this.setBiquad(this.v1aCathodeShelf, 'lowshelf', 88, 0.707, -4.5);

    this.v1bCathodeShelf = makeBiquad();
    this.setBiquad(this.v1bCathodeShelf, 'lowshelf', 87.5, 0.707, -4.5);

    this.v2bCathodeShelf = makeBiquad();
    this.setBiquad(this.v2bCathodeShelf, 'lowshelf', 87.5, 0.707, -4.5);

    this.ch1Peaking = makeBiquad();
    this.setBiquad(this.ch1Peaking, 'highshelf', 1254, 0.707, 4.2);

    this.ch1BrightCap = makeBiquad();
    this.setBiquad(this.ch1BrightCap, 'highpass', 2400, 0.707, 0);

    // Orange O.T.R. 120 (OR120) Clean Channel Stage & James/Baxandall Passive Tone Stack
    // V1A/V1B: 220k plate, 2k2 // 47uF full-range cathode (1.54 Hz), 100pF bright cap across 1M LOG VOL
    // F.A.C. coupling network -> ECC83 LTP PI -> Dual 1M LOG PPIMV Master -> Quad EL34 + Feedback Presence
    this.orInHpf = makeBiquad();
    this.setBiquad(this.orInHpf, 'hpf', 28, 0.707, 0);
    this.orJamesDip = makeBiquad();
    this.setBiquad(this.orJamesDip, 'peaking', 165, 0.8, -3.2);
    this.orBass = makeBiquad();
    this.orMid = makeBiquad();
    this.orTreb = makeBiquad();
    this.orFacHpf = makeBiquad();
    this.setBiquad(this.orFacHpf, 'hpf', 68, 0.65, 0);
    this.orEl34Lpf = makeBiquad();
    this.setBiquad(this.orEl34Lpf, 'lpf', 6000, 0.707, 0);
    this.orPres = makeBiquad();
    this.setBiquad(this.orPres, 'highshelf', 2800, 0.707, 1.6);

    // Exact Bilinear 1st-Order Filter for EVH Blue/Rhythm Network:
    // R29 (470K) // C17 (.0022uF) into R41 (1M) || R40 (1M) || VR2 (1M) || C19 (.001uF)
    // H(s) = 0.415 * (1 + s*1.034e-3) / (1 + s*0.625e-3)  [154 Hz zero, 255 Hz pole]
    const k = 2 * this.sr;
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

    // Randall RT50 Distortion/Overdrive Channel (V1A -> Overdrive Gain -> V1B -> V2A snubbed -> V2B -> V3A Cathode Follower -> Passive 3-Band EQ)
    this.rt50BrightCap = makeBiquad();
    this.setBiquad(this.rt50BrightCap, 'highshelf', 2100, 0.707, 2.6);

    this.ch2TightHpf = makeBiquad();
    this.setBiquad(this.ch2TightHpf, 'hpf', 96, 0.68, 0);

    this.ch2MudCut = makeBiquad();
    this.setBiquad(this.ch2MudCut, 'peaking', 175, 0.9, -1.8);

    this.ch2PreBite = makeBiquad();
    this.setBiquad(this.ch2PreBite, 'peaking', 3200, 0.85, 2.0);

    this.ch2BoxCut = makeBiquad();
    this.setBiquad(this.ch2BoxCut, 'peaking', 340, 0.95, -1.4);

    this.ch2Grind = makeBiquad();
    this.setBiquad(this.ch2Grind, 'peaking', 680, 1.15, 4.8);

    this.ch2HonkDip = makeBiquad();
    this.setBiquad(this.ch2HonkDip, 'peaking', 1350, 1.05, 1.0);

    this.ch2Bite = makeBiquad();
    this.setBiquad(this.ch2Bite, 'peaking', 3400, 0.95, 2.4);

    // 4140 Exact 3rd-Order Passive FMV Tone Stack (R28=47K, C16=470pF, C18/C21=22nF, VR5=250K, VR3=500K, VR4=50K)
    this.fmv = { b0: 1, b1: 0, b2: 0, b3: 0, a1: 0, a2: 0, a3: 0 };
    this.fmvX1 = 0; this.fmvX2 = 0; this.fmvX3 = 0;
    this.fmvY1 = 0; this.fmvY2 = 0; this.fmvY3 = 0;

    // V3A Recovery Shelf (flat upper extension without harsh 10kHz boost) & NFB VR8 Resonance / VR9 Presence
    this.v3aShelf = makeBiquad();
    this.setBiquad(this.v3aShelf, 'highshelf', 6800, 0.707, -1.0);
    this.ampEqRes = makeBiquad();
    this.ampEqPres = makeBiquad();
    this.lastAmpEqKey = '';
    this.updateAmpToneStack(0.62, 0.45, 0.64, 0.58, 0.56);

    // Shure SM57 Dynamic Cardioid Voicing Filter Bank (fallback until IR loads)
    this.micHpf = makeBiquad();
    this.micProx = makeBiquad();
    this.micPunch = makeBiquad();
    this.micAirLpf = makeBiquad();
    this.micMix = 1;
    this.lastMicKey = '';
    this.updateSm57Voicing(0.22, 0.14);

    // MXR M109 Six-Band Graphic Equalizer (6 gyrator/RC bands from M109 schematic: 101Hz, 199Hz, 405Hz, 787Hz, 1627Hz, 3.2kHz)
    this.mxrEq100 = makeBiquad();
    this.mxrEq200 = makeBiquad();
    this.mxrEq400 = makeBiquad();
    this.mxrEq800 = makeBiquad();
    this.mxrEq1k6 = makeBiquad();
    this.mxrEq3k2 = makeBiquad();
    this.mxrOutLpf = makeBiquad();
    this.setBiquad(this.mxrOutLpf, 'lpf', 12000, 0.707, 0);
  }

  updateMxr109Eq(b100, b200, b400, b800, b1k6, b3k2) {
    const key =
      Math.round(b100 * 10) + '|' +
      Math.round(b200 * 10) + '|' +
      Math.round(b400 * 10) + '|' +
      Math.round(b800 * 10) + '|' +
      Math.round(b1k6 * 10) + '|' +
      Math.round(b3k2 * 10);
    if (key === this.lastMxrKey) return;
    this.lastMxrKey = key;

    // Exact schematic resonant frequencies (R/C gyrators) with +/-18 dB range
    this.setBiquad(this.mxrEq100, 'peaking', 101, 1.45, b100);
    this.setBiquad(this.mxrEq200, 'peaking', 199, 1.40, b200);
    this.setBiquad(this.mxrEq400, 'peaking', 405, 1.35, b400);
    this.setBiquad(this.mxrEq800, 'peaking', 787, 1.35, b800);
    this.setBiquad(this.mxrEq1k6, 'peaking', 1627, 1.40, b1k6);
    this.setBiquad(this.mxrEq3k2, 'peaking', 3200, 1.20, b3k2);
  }

  updateAmpToneStack(low01, mid01, high01, pres01, res01) {
    const key =
      Math.round(low01 * 100) + '|' +
      Math.round(mid01 * 100) + '|' +
      Math.round(high01 * 100) + '|' +
      Math.round(pres01 * 100) + '|' +
      Math.round(res01 * 100);
    if (key === this.lastAmpEqKey) return;
    this.lastAmpEqKey = key;

    // 1. Exact 4x4 Nodal Admittance Polynomial -> Bilinear 3rd-Order IIR for EVH 5150 FMV Tone Stack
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

    const c = 2 * this.sr;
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

    // 2. NFB Power Stage VR8 Resonance (C12=.0068uF, 92Hz thump) & VR9 Presence (C62=.039uF, 3.1kHz)
    const resDb = (Math.max(0, Math.min(1, res01)) - 0.15) * 9.0;
    const presDb = (Math.max(0, Math.min(1, pres01)) - 0.28) * 8.2;
    this.setBiquad(this.ampEqRes, 'peaking', 92, 1.15, resDb);
    this.setBiquad(this.ampEqPres, 'highshelf', 3000, 0.75, presDb);

    // 3. Orange O.T.R. 120 James/Baxandall Passive Tone Stack (100k/.022uF/22k Bass + 330pF/.01uF Treble + 2200pF Mid coupling)
    const orBassDb = (Math.max(0, Math.min(1, low01)) - 0.5) * 11.0 - 1.2;
    const orMidDb = (Math.max(0, Math.min(1, mid01)) - 0.5) * 9.5 - 1.5;
    const orTrebDb = (Math.max(0, Math.min(1, high01)) - 0.5) * 10.0 + 1.5;
    this.setBiquad(this.orBass, 'lowshelf', 115, 0.707, orBassDb);
    this.setBiquad(this.orMid, 'peaking', 560, 0.95, orMidDb);
    this.setBiquad(this.orTreb, 'highshelf', 1350, 0.707, orTrebDb);
  }

  updateSm57Voicing(axis, dist) {
    const key = Math.round(axis * 100) + '|' + Math.round(dist * 100);
    if (key === this.lastMicKey) return;
    this.lastMicKey = key;

    // Shure SM57 low-end rolloff
    const hpfFreq = 96 + dist * 22;
    // Cardioid proximity around 190 Hz
    const proxDb = (1.0 - dist) * 2.6 - 0.5;
    // Controlled presence lift without harsh upper-treble spike
    const punchFreq = 4600 - axis * 850;
    const punchDb = 2.8 - axis * 1.6;
    // Smooth high-frequency rolloff keeping sizzle out
    const airLpfFreq = 6200 - axis * 2000 - dist * 450;

    this.setBiquad(this.micHpf, 'hpf', hpfFreq, 0.56, 0);
    this.setBiquad(this.micProx, 'peaking', 190, 1.0, proxDb);
    this.setBiquad(this.micPunch, 'peaking', punchFreq, 1.1, punchDb);
    this.setBiquad(this.micAirLpf, 'lpf', airLpfFreq, 0.707, 0);
  }

  setBiquad(bq, type, freq, q, gainDb) {
    const f = Math.max(25, Math.min(this.sr * 0.44, freq));
    const w0 = (2 * Math.PI * f) / this.sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const A = Math.pow(10, gainDb / 40);

    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (type === 'hpf') {
      b0 = (1 + cosW0) / 2;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'lpf') {
      b0 = (1 - cosW0) / 2;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'lowshelf') {
      const shelfAlpha = sinW0 / Math.SQRT2;
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * shelfAlpha;
      b0 = A * ((A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
      b2 = A * ((A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = (A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = -2 * ((A - 1) + (A + 1) * cosW0);
      a2 = (A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha;
    } else if (type === 'highshelf') {
      const shelfAlpha = sinW0 / Math.SQRT2;
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * shelfAlpha;
      b0 = A * ((A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
      b2 = A * ((A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = (A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = 2 * ((A - 1) - (A + 1) * cosW0);
      a2 = (A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha;
    } else {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
    }

    bq.b0 = b0 / a0;
    bq.b1 = b1 / a0;
    bq.b2 = b2 / a0;
    bq.a1 = a1 / a0;
    bq.a2 = a2 / a0;
  }

  runBiquad(bq, x) {
    const y = bq.b0 * x + bq.b1 * bq.x1 + bq.b2 * bq.x2 - bq.a1 * bq.y1 - bq.a2 * bq.y2;
    bq.x2 = bq.x1;
    bq.x1 = x;
    bq.y2 = bq.y1;
    bq.y1 = y;
    return y;
  }

  nextWhiteNoise() {
    this.noiseSeed = (1664525 * this.noiseSeed + 1013904223) >>> 0;
    return (this.noiseSeed / 4294967296) * 2 - 1;
  }

  dbToLinear(db) {
    return Math.pow(10, db / 20);
  }

  linearToDb(lin) {
    return 20 * Math.log10(Math.max(lin, 1e-5));
  }

  triodeClip(x, bias) {
    const shifted = x + bias;
    const y = shifted > 0 ? Math.tanh(shifted * 1.15) : Math.tanh(shifted * 0.88);
    return y - Math.tanh(bias);
  }

  applyPedal(pedalIdx, sig, muteAtten) {
    if (pedalIdx === 0) {
      // CMoney Tuner Mute Stage (true bypass straight thru when off or unmuted)
      return muteAtten === 1.0 ? sig : sig * muteAtten;
    }
    if (pedalIdx === 3) {
      // 6-Band Graphic Equalizer / True Bypass straight wire when off
      if (this.mxrBypassMix >= 1.0) return sig;
      let eqOut = this.runBiquad(this.mxrEq100, sig);
      eqOut = this.runBiquad(this.mxrEq200, eqOut);
      eqOut = this.runBiquad(this.mxrEq400, eqOut);
      eqOut = this.runBiquad(this.mxrEq800, eqOut);
      eqOut = this.runBiquad(this.mxrEq1k6, eqOut);
      eqOut = this.runBiquad(this.mxrEq3k2, eqOut);
      eqOut = this.runBiquad(this.mxrOutLpf, eqOut);
      // Gentle 18V-equivalent op-amp headroom limit only at extreme signal peaks
      eqOut = Math.tanh(eqOut * 0.35) / 0.35;
      return this.mxrBypassMix <= 0.0
        ? eqOut
        : eqOut * (1.0 - this.mxrBypassMix) + sig * this.mxrBypassMix;
    }
    return sig;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || outL;
    const inL = input && input[0] ? input[0] : null;
    const blockSize = outL.length;

    const tunerMuted = parameters.tunerMuted[0] >= 0.5;
    const reductionDb = parameters.reductionDb[0];
    const isBypassed = parameters.bypassed[0] >= 0.5;
    const inputGain = parameters.inputGain[0];

    const mxrBypassed = parameters.mxrBypassed[0] >= 0.5;
    const mxr100 = parameters.mxr100[0];
    const mxr200 = parameters.mxr200[0];
    const mxr400 = parameters.mxr400[0];
    const mxr800 = parameters.mxr800[0];
    const mxr1k6 = parameters.mxr1k6[0];
    const mxr3k2 = parameters.mxr3k2[0];
    this.updateMxr109Eq(mxr100, mxr200, mxr400, mxr800, mxr1k6, mxr3k2);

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

    const attackCoeff = Math.exp(-1 / (this.sr * 0.0012));
    const envReleaseCoeff = Math.exp(-1 / (this.sr * 0.035));
    const gateAttackCoeff = Math.exp(-1 / (this.sr * 0.0015));
    const fixedReleaseCoeff = Math.exp(-1 / (this.sr * 0.12));
    const bypassSlew = 0.025;

    const openThresh = this.dbToLinear(-42);
    const closeThresh = this.dbToLinear(-45.5);
    const minGain = this.dbToLinear(reductionDb);

    const isCh2 = ampChannel >= 2;
    const gainCurve = Math.pow(Math.max(0, Math.min(1, ampGain)), 1.65);
    const volTaper = ampVol <= 0.002 ? 0.0 : Math.pow(ampVol, 1.85);
    // Post-channel Master Volume for both channels (unity ~0.99 at 7.0, pushes power stage 7.0..10.0)
    const masterTaper = ampMaster <= 0.002 ? 0.0 : Math.pow(ampMaster, 1.75) * 1.85;
    // VR2 Randall RT50 Overdrive Gain wiper
    const rt50Gain = 0.24 + gainCurve * 3.85;

    if (!this.bypassInitialized) {
      this.tunerMuteMix = tunerMuted ? 1.0 : 0.0;
      this.bypassMix = isBypassed ? 1.0 : 0.0;
      this.mxrBypassMix = mxrBypassed ? 1.0 : 0.0;
      this.bypassInitialized = true;
    }

    for (let i = 0; i < blockSize; i++) {
      const rawIn = inL ? inL[i] * inputGain : 0;

      // 1. Input buffer & DC block
      const bufferedIn = this.hpAlpha * (this.hpPrevY + rawIn - this.hpPrevX);
      this.hpPrevX = rawIn;
      this.hpPrevY = bufferedIn;

      // 1.5 Update CMoney, Noise Gate & 6-Band EQ bypass slews
      const targetMute = tunerMuted ? 1.0 : 0.0;
      this.tunerMuteMix += (targetMute - this.tunerMuteMix) * bypassSlew;
      if (!tunerMuted && this.tunerMuteMix < 1e-5) {
        this.tunerMuteMix = 0.0;
      } else if (tunerMuted && this.tunerMuteMix > 0.9999) {
        this.tunerMuteMix = 1.0;
      }
      const muteAtten = this.tunerMuteMix >= 1.0 ? 0.0 : this.tunerMuteMix <= 0.0 ? 1.0 : (1.0 - this.tunerMuteMix);

      const targetBypass = isBypassed ? 1.0 : 0.0;
      this.bypassMix += (targetBypass - this.bypassMix) * bypassSlew;
      if (isBypassed && this.bypassMix > 0.9999) {
        this.bypassMix = 1.0;
      } else if (!isBypassed && this.bypassMix < 1e-5) {
        this.bypassMix = 0.0;
      }

      const targetMxrBypass = mxrBypassed ? 1.0 : 0.0;
      this.mxrBypassMix += (targetMxrBypass - this.mxrBypassMix) * bypassSlew;
      if (mxrBypassed && this.mxrBypassMix > 0.9999) {
        this.mxrBypassMix = 1.0;
      } else if (!mxrBypassed && this.mxrBypassMix < 1e-5) {
        this.mxrBypassMix = 0.0;
      }

      // 2. Hushmoney Internal Detector (tracks clean guitar input as 4-cable key detector)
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

      // 3. Input Noise Gate Circuit (from Hushmoney JFET VCA reduction stage) + Pre-Amp Pedal Chain
      const gatedIn = this.bypassMix >= 1.0
        ? bufferedIn
        : this.bypassMix <= 0.0
          ? bufferedIn * this.gateGain
          : (bufferedIn * this.gateGain) * (1.0 - this.bypassMix) + bufferedIn * this.bypassMix;

      let toAmp = gatedIn;
      for (let p = 0; p < this.preOrder.length; p++) {
        toAmp = this.applyPedal(this.preOrder[p], toAmp, muteAtten);
      }

      // 5. Amplifier Head Signal Path
      // Channel 1 (SHEEN): Orange O.T.R. 120 Clean Channel
      // Channel 2 (FIRE): Randall RT50 Overdrive / Distortion Channel -> Master Volume -> Push-Pull Power Amp
      let powerOut = 0;
      if (isCh2) {
        // Randall RT50 Input V1A (12AX7) -> Coupling -> Overdrive Gain & Bright Bleed
        this.v1aRfiState = this.v1aRfiAlpha * this.v1aRfiState + (1 - this.v1aRfiAlpha) * toAmp;
        const v1aGrid = this.runBiquad(this.v1aCathodeShelf, this.v1aRfiState);
        const v1aPlate = this.triodeClip(v1aGrid * 2.05, 0.04);

        let rtPre = this.runBiquad(this.ch2TightHpf, v1aPlate * 0.66);
        rtPre = this.runBiquad(this.ch2MudCut, rtPre);
        rtPre = this.runBiquad(this.ch2PreBite, rtPre);

        // Overdrive pot bright bleed keeps pick attack tight at lower gain settings
        const rtGainBleed = this.runBiquad(this.rt50BrightCap, rtPre) * (0.22 * (1.0 - ampGain));
        const rtNet =
          this.ch2Net.b0 * rtPre +
          this.ch2Net.b1 * this.ch2Net.x1 -
          this.ch2Net.a1 * this.ch2Net.y1;
        this.ch2Net.x1 = rtPre;
        this.ch2Net.y1 = rtNet;

        const toV1B = rtNet * rt50Gain + rtGainBleed;

        // Stage 2: V1B Overdrive Triode
        const v1bCath = this.runBiquad(this.v1bCathodeShelf, toV1B);
        const v1bPlate = this.triodeClip(v1bCath * 5.2, 0.05);
        const v1bDiv = v1bPlate * 0.72;

        // Stage 3: V2A Asymmetric Cold-Clipper + Plate Snubber LPF (~4.9 kHz)
        const v2aPlate = this.triodeClip(v1bDiv * 2.75, -0.28);
        this.v2aC48State = this.v2aC48Alpha * this.v2aC48State + (1 - this.v2aC48Alpha) * v2aPlate;

        // Stage 4: V2B Saturated Gain -> V3A Cathode Follower -> Randall RT50 Passive EQ
        const tight = this.interStageHpAlpha * (this.stageHpY + this.v2aC48State - this.stageHpX);
        this.stageHpX = this.v2aC48State;
        this.stageHpY = tight;
        const v2bCath = this.runBiquad(this.v2bCathodeShelf, tight);
        const v2bPlate = this.triodeClip(v2bCath * 5.6, 0.06);
        const v3aCathFollower = Math.tanh(v2bPlate * 0.92 + 0.05) - Math.tanh(0.05);

        let rtOut = v3aCathFollower * (1.52 - gainCurve * 0.18);
        rtOut = this.runBiquad(this.ch2BoxCut, rtOut);
        rtOut = this.runBiquad(this.ch2Grind, rtOut);
        rtOut = this.runBiquad(this.ch2HonkDip, rtOut);
        const preampOut = this.runBiquad(this.ch2Bite, rtOut);

        // Passive 3-Band Bass / Mid / Treble Tone Stack driven by Cathode Follower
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

        // Channel Volume -> Amp Master Volume -> 12AX7 Phase Inverter -> 50W Push-Pull Power Stage
        const postVol = fmvOut * 1.9 * volTaper * masterTaper;
        const c53Coupled = this.c53HpfAlpha * (this.c53PrevY + postVol - this.c53PrevX);
        this.c53PrevX = postVol;
        this.c53PrevY = c53Coupled;
        const piStage = this.runBiquad(this.v3aShelf, this.triodeClip(c53Coupled * 1.1, 0.03));

        const piCoupled = this.piC28Alpha * (this.piC28PrevY + piStage - this.piC28PrevX);
        this.piC28PrevX = piStage;
        this.piC28PrevY = piCoupled;

        const absPi = Math.abs(piCoupled);
        const sagCoeff = absPi > this.screenSagEnv ? 0.0024 : 0.00022;
        this.screenSagEnv += (absPi - this.screenSagEnv) * sagCoeff;
        const sagGain = 1.0 / (1.0 + this.screenSagEnv * 0.38);

        const pushPullPower = Math.tanh(piCoupled * sagGain * 0.90) * 1.15;

        this.t2LpfState = this.t2LpfAlpha * this.t2LpfState + (1 - this.t2LpfAlpha) * pushPullPower;
        powerOut = this.runBiquad(this.ampEqRes, this.t2LpfState);
        powerOut = this.runBiquad(this.ampEqPres, powerOut);
      } else {
        // Orange O.T.R. 120 (OR120) Clean Channel -> Master Volume -> Power Amp:
        this.v1aRfiState = this.v1aRfiAlpha * this.v1aRfiState + (1 - this.v1aRfiAlpha) * toAmp;
        const orGrid = this.runBiquad(this.orInHpf, this.v1aRfiState);
        const orV1a = this.triodeClip(orGrid * 1.55, 0.03);

        // Passive James/Baxandall Bass & Treble + Midrange network
        let orTs = this.runBiquad(this.orJamesDip, orV1a);
        orTs = this.runBiquad(this.orBass, orTs);
        orTs = this.runBiquad(this.orMid, orTs);
        orTs = this.runBiquad(this.orTreb, orTs);

        // Fixed clean-channel headroom drive + 100pF bright bleed -> ECC83 V1B (Gain is Channel 2 only)
        const ch1CleanDrive = 0.35;
        const orGainTaper = 0.42 + Math.pow(ch1CleanDrive, 1.85) * 4.4;
        const orBright = this.runBiquad(this.ch1BrightCap, orTs) * 0.28 * (1.0 - ch1CleanDrive);
        const toOrV1B = orTs * orGainTaper + orBright;
        const orV1b = this.triodeClip(toOrV1B * 1.75, 0.04);

        // .068uF -> F.A.C. -> Channel Volume -> Amp Master Volume -> Phase Inverter
        const orFac = this.runBiquad(this.orFacHpf, orV1b);
        const orChanVol = ampVol <= 0.002 ? 0.0 : Math.pow(ampVol, 1.65);
        const orPi = this.triodeClip(orFac * 1.45 * orChanVol * masterTaper, 0.02);

        // Power Stage (screen sag -> warm symmetry -> Output Transformer + NFB Presence)
        const absOrPi = Math.abs(orPi);
        const orSagCoeff = absOrPi > this.screenSagEnv ? 0.0018 : 0.00018;
        this.screenSagEnv += (absOrPi - this.screenSagEnv) * orSagCoeff;
        const el34Sag = 1.0 / (1.0 + this.screenSagEnv * 0.28);

        const quadEl34 = Math.tanh(orPi * el34Sag * 1.45 * 0.82) * 1.18;
        const orTrafo = this.runBiquad(this.orEl34Lpf, quadEl34);
        powerOut = this.runBiquad(this.orPres, orTrafo);
      }
      if (volTaper === 0.0 || masterTaper === 0.0) powerOut = 0.0;

      const targetOp = ampOperate ? 1.0 : 0.0;
      this.operateMix += (targetOp - this.operateMix) * 0.015;

      // Dynamic Post-Amp Pedal Chain (Row 1, left-to-right after Amp Head before Cabinet/Mics)
      let postAmpSignal = Math.tanh(powerOut * 0.92) * this.operateMix;
      for (let p = 0; p < this.postOrder.length; p++) {
        postAmpSignal = this.applyPedal(this.postOrder[p], postAmpSignal, muteAtten);
      }

      this.cabState = this.cabAlpha * this.cabState + (1 - this.cabAlpha) * postAmpSignal;

      let safeOut = 0;
      if (cabIrActive) {
        // Dedicated Shure SM57 / Mesa ConvolverNodes + Room stage run downstream in Web Audio graph
        safeOut = (this.postOrder.length > 0 ? Math.tanh(postAmpSignal * 0.28) / 0.28 : postAmpSignal) * muteAtten;
      } else {
        const ampOut = this.postOrder.length > 0 ? Math.tanh(this.cabState * 0.28) / 0.28 : this.cabState;

        // 6. Fallback Synthetic 4x12 Cabinet Voicing (until Mesa WAV IR finishes decoding)
        let cabProcessed = this.runBiquad(this.cabHpf, ampOut);
        cabProcessed = this.runBiquad(this.cabThump, cabProcessed);
        cabProcessed = this.runBiquad(this.cabScoop, cabProcessed);
        cabProcessed = this.runBiquad(this.cabV30, cabProcessed);
        cabProcessed = this.runBiquad(this.cabNotch, cabProcessed);
        cabProcessed = this.runBiquad(this.cabLpf, cabProcessed) * 1.12;

        // 7. Fallback Shure SM57 Dynamic Cardioid Microphone Stage
        let micOut = this.runBiquad(this.micHpf, cabProcessed);
        micOut = this.runBiquad(this.micProx, micOut);
        micOut = this.runBiquad(this.micPunch, micOut);
        micOut = this.runBiquad(this.micAirLpf, micOut) * (1.06 - micDist * 0.14);

        const targetMic = micEnabled ? 1.0 : 0.0;
        this.micMix += (targetMic - this.micMix) * 0.02;
        const postMic = micOut * this.micMix + cabProcessed * (1.0 - this.micMix);

        // Final output cut when CMoney Silent Mute is engaged (zero amp/tube static leakage)
        safeOut = Math.tanh(postMic * 0.92) * muteAtten;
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

          this.port.postMessage({
            prePeakDb: this.linearToDb(this.prePeak),
            postPeakDb: this.linearToDb(this.postPeak),
            sidechainDb: this.linearToDb(this.sidechainPeak),
            gainReductionDb: grDb,
            gateState: stateStr,
            waveformPre: this.wavePre.slice(),
            waveformPost: this.wavePost.slice()
          });

          this.prePeak *= 0.25;
          this.postPeak *= 0.25;
          this.sidechainPeak *= 0.25;
        }
      }
    }

    return true;
  }
}

registerProcessor('silencer-processor', SilencerProcessor);
`;
