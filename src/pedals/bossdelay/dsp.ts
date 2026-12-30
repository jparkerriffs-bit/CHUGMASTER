import type { PedalDspModule } from '../shared/pedalContract';

export const bossDelayDsp: PedalDspModule = {
  id: 'bossdelay',
  name: 'Digital Delay',
  workletIndex: 8,
  paramDescriptors: `
      // Digital Delay (Smooth Fractional Slew Delay — LEVEL & TIME)
      { name: 'dd3Bypassed', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'dd3Level', defaultValue: 0.45, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'dd3Time', defaultValue: 0.56, minValue: 0, maxValue: 1, automationRate: 'k-rate' }`,
  initCode: `
    // Digital Delay (131072-sample circular delay buffer with smooth fractional slew)
    this.dd3Len = 131072;
    this.dd3Buf = new Float32Array(this.dd3Len);
    this.dd3Idx = 0;
    this.dd3DelaySlew = 0.32 * this.sr;
    this.dd3FbLpf = 0;
    this.dd3BypassMix = 0;`,
  methodsCode: `
  // Digital Delay: Smooth Fractional Slew Studio Echo (LEVEL & TIME)
  processBossDelaySample(sig, dd3Level, dd3TargetDelaySamples) {
    // Smooth delay time slew eliminates clicks and adds authentic pitch-glide when twisting TIME
    this.dd3DelaySlew += 0.0018 * (dd3TargetDelaySamples - this.dd3DelaySlew);
    const delaySamp = Math.max(8, Math.min(this.dd3Len - 8, this.dd3DelaySlew));

    const rPos = this.dd3Idx - delaySamp;
    const rWrap = rPos < 0 ? rPos + this.dd3Len : rPos;
    const idx0 = Math.floor(rWrap) & 131071;
    const idx1 = (idx0 + 1) & 131071;
    const frac = rWrap - Math.floor(rWrap);
    const delayed = this.dd3Buf[idx0] * (1 - frac) + this.dd3Buf[idx1] * frac;

    // Crisp digital repeat voicing with gentle 5.4 kHz anti-harsh rolloff in feedback loop
    const lpfCoeff = Math.exp((-2 * Math.PI * 5400) / this.sr);
    this.dd3FbLpf = lpfCoeff * this.dd3FbLpf + (1 - lpfCoeff) * delayed;

    // Balanced fixed studio repeat decay (~4–5 clean musical repeats)
    const fbGain = 0.42;
    const writeVal = Math.tanh((sig * this.dd3BypassMix + this.dd3FbLpf * fbGain) * 0.92) / 0.92;
    this.dd3Buf[this.dd3Idx] = writeVal;
    this.dd3Idx = (this.dd3Idx + 1) & 131071;

    // Direct dry signal + clean wet echo repeats (tails ring out naturally when bypassed)
    const wetGain = Math.pow(dd3Level, 1.15) * 0.95;
    return sig + delayed * wetGain * this.dd3BypassMix;
  }`,
  readBlockParamsCode: `
    // Digital Delay Parameters (LEVEL & TIME across 40 ms – 800 ms)
    const dd3Bypassed = parameters.dd3Bypassed[0] > 0.5;
    const dd3Level = Math.max(0, Math.min(1, parameters.dd3Level[0]));
    const dd3Time = Math.max(0, Math.min(1, parameters.dd3Time[0]));
    const dd3Ms = 40 * Math.pow(800 / 40, dd3Time);
    const dd3TargetDelaySamples = Math.min(
      this.dd3Len - 8,
      Math.max(16, (dd3Ms * this.sr) / 1000)
    );`,
  initBypassSlewCode: `
      this.dd3BypassMix = dd3Bypassed ? 0 : 1;`,
  stepBypassSlewCode: `
      this.dd3BypassMix += ((dd3Bypassed ? 0 : 1) - this.dd3BypassMix) * bypassSlew;`,
  applyArgNames: ['dd3Level', 'dd3TargetDelaySamples'],
  applyCaseCode: `
      return this.processBossDelaySample(sig, dd3Level, dd3TargetDelaySamples);`,
};
