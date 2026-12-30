import type { PedalDspModule } from '../shared/pedalContract';

export const bossChorusDsp: PedalDspModule = {
  id: 'bosschorus',
  name: 'EHX Stereo Electric Mistress',
  workletIndex: 7,
  paramDescriptors: `
      // Electro-Harmonix Stereo Electric Mistress (Parallel Flanger + Chorus + Filter Matrix)
      { name: 'ch1Bypassed', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ch1Rate', defaultValue: 0.34, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ch1FlangerDepth', defaultValue: 0.58, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'ch1ChorusDepth', defaultValue: 0.52, minValue: 0, maxValue: 1, automationRate: 'k-rate' }`,
  initCode: `
    // EHX Stereo Electric Mistress: Dual BBD Delay Lines (Resonant Jet Flanger + Parallel Lush Chorus)
    this.emFlangeLen = 4096;
    this.emFlangeBuf = new Float32Array(this.emFlangeLen);
    this.emFlangeIdx = 0;
    this.emFlangeLpf = 0;

    this.emChorusLen = 4096;
    this.emChorusBuf = new Float32Array(this.emChorusLen);
    this.emChorusIdx = 0;
    this.emChorusLpf = 0;

    this.emLfoPhase = 0;
    this.emMatrixSlew = 0.5;
    this.ch1BypassMix = 0;`,
  methodsCode: `
  // EHX Stereo Electric Mistress: Parallel Analog Flanger + Lush Chorus + Filter Matrix Mode
  processBossChorusSample(sig, ch1Rate, ch1FlangerDepth, ch1ChorusDepth) {
    const inMatrixMode = ch1Rate < 0.04;
    if (!inMatrixMode) {
      const rateNorm = (ch1Rate - 0.04) / 0.96;
      const lfoHz = 0.08 * Math.pow(7.5 / 0.08, rateNorm);
      this.emLfoPhase += lfoHz / this.sr;
      if (this.emLfoPhase >= 1) this.emLfoPhase -= 1;
    }

    // Smooth triangle-sine hybrid LFO for natural analog clock sweep
    const tri1 = 1 - Math.abs(2 * this.emLfoPhase - 1);
    const sin1 = 0.5 + 0.5 * Math.sin(2 * Math.PI * this.emLfoPhase);
    const flangeLfo = inMatrixMode
      ? this.emMatrixSlew
      : 0.68 * tri1 + 0.32 * sin1;

    // Filter Matrix mode freezes sweep cleanly to a chimey resonant comb position
    const matrixTarget = 0.18 + ch1FlangerDepth * 0.62;
    this.emMatrixSlew += 0.0025 * (matrixTarget - this.emMatrixSlew);

    // 1. Resonant Jet Flanger Voice (short exponential BBD sweep 0.45 ms .. 7.8 ms + positive feedback)
    const expSweep = Math.pow(flangeLfo, 1.85);
    const flangeDelayMs = 0.45 + expSweep * (0.65 + ch1FlangerDepth * 6.9);
    const flangeDelaySamp = Math.min(this.emFlangeLen - 4, Math.max(2, (flangeDelayMs * this.sr) / 1000));
    const fRead = this.emFlangeIdx - flangeDelaySamp;
    const fReadWrap = fRead < 0 ? fRead + this.emFlangeLen : fRead;
    const fIdx0 = Math.floor(fReadWrap) & 4095;
    const fIdx1 = (fIdx0 + 1) & 4095;
    const fFrac = fReadWrap - Math.floor(fReadWrap);
    const flangeDelayed = this.emFlangeBuf[fIdx0] * (1 - fFrac) + this.emFlangeBuf[fIdx1] * fFrac;

    // Analog BBD low-pass warmth in feedback path (~4.8 kHz)
    const fLpfCoeff = Math.exp((-2 * Math.PI * 4800) / this.sr);
    this.emFlangeLpf = fLpfCoeff * this.emFlangeLpf + (1 - fLpfCoeff) * flangeDelayed;
    const flangeFbGain = ch1FlangerDepth > 0.005 ? 0.16 + ch1FlangerDepth * 0.64 : 0;
    const flangeWrite = Math.tanh((sig + this.emFlangeLpf * flangeFbGain) * 1.08) / 1.08;
    this.emFlangeBuf[this.emFlangeIdx] = flangeWrite;
    this.emFlangeIdx = (this.emFlangeIdx + 1) & 4095;

    // 2. Parallel Lush Chorus Voice (quadrature LFO sweeping 9.2 ms .. 20.8 ms BBD delay)
    const quadPhase = (this.emLfoPhase + 0.25) % 1;
    const chorusLfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * quadPhase);
    const chorusDelayMs = 13.4 + (chorusLfo - 0.5) * (1.2 + ch1ChorusDepth * 9.8);
    const chorusDelaySamp = Math.min(this.emChorusLen - 4, Math.max(4, (chorusDelayMs * this.sr) / 1000));
    const cRead = this.emChorusIdx - chorusDelaySamp;
    const cReadWrap = cRead < 0 ? cRead + this.emChorusLen : cRead;
    const cIdx0 = Math.floor(cReadWrap) & 4095;
    const cIdx1 = (cIdx0 + 1) & 4095;
    const cFrac = cReadWrap - Math.floor(cReadWrap);
    const chorusDelayed = this.emChorusBuf[cIdx0] * (1 - cFrac) + this.emChorusBuf[cIdx1] * cFrac;

    const cLpfCoeff = Math.exp((-2 * Math.PI * 5600) / this.sr);
    this.emChorusLpf = cLpfCoeff * this.emChorusLpf + (1 - cLpfCoeff) * chorusDelayed;
    this.emChorusBuf[this.emChorusIdx] = sig;
    this.emChorusIdx = (this.emChorusIdx + 1) & 4095;

    // Blend dry + independent Flanger Depth + independent Chorus Depth with balanced headroom
    const flangeMix = ch1FlangerDepth > 0.005 ? 0.14 + ch1FlangerDepth * 0.58 : 0;
    const chorusMix = ch1ChorusDepth > 0.005 ? 0.12 + ch1ChorusDepth * 0.56 : 0;
    const dryGain = 1.0 - (flangeMix * 0.24 + chorusMix * 0.22);
    const wet = sig * dryGain + this.emFlangeLpf * flangeMix + this.emChorusLpf * chorusMix;

    return sig + (wet - sig) * this.ch1BypassMix;
  }`,
  readBlockParamsCode: `
    // EHX Stereo Electric Mistress Parameters
    const ch1Bypassed = parameters.ch1Bypassed[0] > 0.5;
    const ch1Rate = Math.max(0, Math.min(1, parameters.ch1Rate[0]));
    const ch1FlangerDepth = Math.max(0, Math.min(1, parameters.ch1FlangerDepth[0]));
    const ch1ChorusDepth = Math.max(0, Math.min(1, parameters.ch1ChorusDepth[0]));`,
  initBypassSlewCode: `
      this.ch1BypassMix = ch1Bypassed ? 0 : 1;`,
  stepBypassSlewCode: `
      this.ch1BypassMix += ((ch1Bypassed ? 0 : 1) - this.ch1BypassMix) * bypassSlew;`,
  applyArgNames: ['ch1Rate', 'ch1FlangerDepth', 'ch1ChorusDepth'],
  applyCaseCode: `
      return this.processBossChorusSample(sig, ch1Rate, ch1FlangerDepth, ch1ChorusDepth);`,
};
