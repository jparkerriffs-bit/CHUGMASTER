import type { PedalDspModule } from '../shared/pedalContract';

export const bossMt2Dsp: PedalDspModule = {
  id: 'bossmt2',
  name: 'Chuginn',
  workletIndex: 6,
  paramDescriptors: `
      // Chuginn High-Gain Metal Distortion (Dual-Stage Silicon/Triode Clipping — LEVEL & DIST)
      { name: 'mt2Bypassed', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mt2Level', defaultValue: 0.54, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mt2Dist', defaultValue: 0.72, minValue: 0, maxValue: 1, automationRate: 'k-rate' }`,
  initCode: `
    // Chuginn High-Gain Distortion Circuit (Pre-Emphasis + Dual Cascaded ADAA Clipping Stages)
    this.mt2BypassMix = 1;
    this.mt2PreHpf = makeBiquad();
    this.mt2PreMid = makeBiquad();
    this.setBiquad(this.mt2PreHpf, 'hpf', 145, 0.72, 0, this.sr);
    this.setBiquad(this.mt2PreMid, 'peaking', 1050, 1.15, 5.5, this.sr);
    this.mt2Adaa1 = makeAdaa();
    this.mt2Adaa2 = makeAdaa();
    this.mt2OutAdaa = makeAdaa();
    this.mt2PostBody = makeBiquad();
    this.setBiquad(this.mt2PostBody, 'peaking', 420, 0.9, -2.2, this.sr);
    this.mt2OutLpf = makeBiquad();
    this.setBiquad(this.mt2OutLpf, 'lpf', 6000, 0.707, 0, this.sr);`,
  methodsCode: `
  // Chuginn: High-Gain Dual-Stage Cascaded Distortion (LEVEL & DIST)
  processBossMt2Sample(sig, mt2Level, mt2Dist) {
    if (this.mt2BypassMix >= 1.0) {
      return sig;
    }

    // 1. Pre-clipping high-pass tightness + 1 kHz mid push
    let x = this.runBiquad(this.mt2PreHpf, sig);
    x = this.runBiquad(this.mt2PreMid, x);

    // 2. Dual cascaded ADAA silicon/triode clipping stages (razor metal saturation from crunch to chug)
    const drive1 = 2.4 + Math.pow(mt2Dist, 1.45) * 14.5;
    const s1 = this.randallDiodeADAA(x * drive1, 0.12, this.mt2Adaa1) * 0.86;
    const drive2 = 1.65 + mt2Dist * 3.8;
    const s2 = this.triodeADAA(s1 * drive2, -0.18, this.mt2Adaa2);

    // 3. Fixed tight metal voicing + output low-pass filter
    let voiced = this.runBiquad(this.mt2PostBody, s2);
    voiced = this.runBiquad(this.mt2OutLpf, voiced);

    // 4. Output level control & alias-free high-headroom soft rail protection
    const outGain = 0.24 + Math.pow(mt2Level, 1.35) * 1.42;
    const wet = this.tanhADAA(voiced * outGain * 0.24, this.mt2OutAdaa) / 0.24;

    return this.mt2BypassMix <= 0.0
      ? wet
      : wet * (1.0 - this.mt2BypassMix) + sig * this.mt2BypassMix;
  }`,
  readBlockParamsCode: `
    // Chuginn Distortion Parameters
    const mt2Bypassed = parameters.mt2Bypassed[0] >= 0.5;
    const mt2Level = Math.max(0, Math.min(1, parameters.mt2Level[0]));
    const mt2Dist = Math.max(0, Math.min(1, parameters.mt2Dist[0]));`,
  initBypassSlewCode: `
      this.mt2BypassMix = mt2Bypassed ? 1.0 : 0.0;`,
  stepBypassSlewCode: `
      const targetMt2Bypass = mt2Bypassed ? 1.0 : 0.0;
      this.mt2BypassMix += (targetMt2Bypass - this.mt2BypassMix) * bypassSlew;
      if (mt2Bypassed && this.mt2BypassMix > 0.9999) this.mt2BypassMix = 1.0;
      else if (!mt2Bypassed && this.mt2BypassMix < 1e-5) this.mt2BypassMix = 0.0;`,
  applyArgNames: ['mt2Level', 'mt2Dist'],
  applyCaseCode: `
      return this.processBossMt2Sample(sig, mt2Level, mt2Dist);`,
};
