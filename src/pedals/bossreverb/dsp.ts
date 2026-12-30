import type { PedalDspModule } from '../shared/pedalContract';

export const bossReverbDsp: PedalDspModule = {
  id: 'bossreverb',
  name: 'Reverb',
  workletIndex: 9,
  paramDescriptors: `
      // Studio Hall Reverb (4-Comb + 2-Allpass Schroeder Tank — LEVEL & TIME)
      { name: 'rv6Bypassed', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'rv6Level', defaultValue: 0.38, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'rv6Time', defaultValue: 0.48, minValue: 0, maxValue: 1, automationRate: 'k-rate' }`,
  initCode: `
    // Studio Hall Reverb (4 Parallel Damped Combs + 2 Diffusing Allpass Filters + Pre-Delay)
    this.rv6PreLen = 4096;
    this.rv6PreBuf = new Float32Array(this.rv6PreLen);
    this.rv6PreIdx = 0;

    const scaleSr = this.sr / 48000;
    this.rv6CombBase = [
      Math.max(128, Math.round(1429 * scaleSr)),
      Math.max(128, Math.round(1613 * scaleSr)),
      Math.max(128, Math.round(1811 * scaleSr)),
      Math.max(128, Math.round(2017 * scaleSr)),
    ];
    this.rv6CombMax = this.rv6CombBase.map((n) => Math.ceil(n * 1.45) + 16);
    this.rv6CombBufs = this.rv6CombMax.map((len) => new Float32Array(len));
    this.rv6CombIdx = [0, 0, 0, 0];
    this.rv6CombLp = [0, 0, 0, 0];

    this.rv6ApLens = [
      Math.max(32, Math.round(241 * scaleSr)),
      Math.max(32, Math.round(557 * scaleSr)),
    ];
    this.rv6ApBufs = this.rv6ApLens.map((len) => new Float32Array(len));
    this.rv6ApIdx = [0, 0];

    this.rv6ToneLpf = makeBiquad();
    this.rv6WetHpf = makeBiquad();
    this.setBiquad(this.rv6WetHpf, 'hpf', 150, 0.707, 0, this.sr);
    this.setBiquad(this.rv6ToneLpf, 'lpf', Math.min(this.sr * 0.42, 4600), 0.707, 0, this.sr);
    this.rv6BypassMix = 0;`,
  methodsCode: `
  // Studio Hall Reverb: 4 Parallel Damped Combs + 2 Diffusing Allpasses (LEVEL & TIME)
  processBossReverbSample(sig, rv6Level, rv6Time) {
    // Fixed lush studio Hall geometry & balanced warmth
    const sizeScale = 1.18;
    const preMs = 16;
    const damp = 0.34;
    const fb = 0.56 + Math.pow(rv6Time, 0.85) * (0.91 - 0.56);

    // Pre-delay line
    const preSamp = Math.max(1, Math.min(this.rv6PreLen - 2, Math.round((preMs * this.sr) / 1000)));
    const preReadIdx = (this.rv6PreIdx - preSamp + this.rv6PreLen) & 4095;
    const tankIn = this.rv6PreBuf[preReadIdx];
    this.rv6PreBuf[this.rv6PreIdx] = sig * this.rv6BypassMix;
    this.rv6PreIdx = (this.rv6PreIdx + 1) & 4095;

    // 4 Parallel damped comb filters
    let combSum = 0;
    for (let c = 0; c < 4; c++) {
      const buf = this.rv6CombBufs[c];
      const maxLen = this.rv6CombMax[c];
      const delayLen = Math.min(maxLen - 2, Math.max(64, Math.round(this.rv6CombBase[c] * sizeScale)));
      const wIdx = this.rv6CombIdx[c];
      let rIdx = wIdx - delayLen;
      if (rIdx < 0) rIdx += maxLen;
      const out = buf[rIdx];
      this.rv6CombLp[c] = out * (1 - damp) + this.rv6CombLp[c] * damp;
      buf[wIdx] = Math.tanh((tankIn + this.rv6CombLp[c] * fb) * 0.9) / 0.9;
      this.rv6CombIdx[c] = wIdx + 1 >= maxLen ? 0 : wIdx + 1;
      combSum += out;
    }
    let diffuse = combSum * 0.32;

    // 2 Cascaded allpass diffusers
    const apG = 0.56;
    for (let a = 0; a < 2; a++) {
      const buf = this.rv6ApBufs[a];
      const len = this.rv6ApLens[a];
      const idx = this.rv6ApIdx[a];
      const bufOut = buf[idx];
      const apOut = -diffuse * apG + bufOut;
      buf[idx] = diffuse + bufOut * apG;
      this.rv6ApIdx[a] = idx + 1 >= len ? 0 : idx + 1;
      diffuse = apOut;
    }

    const wetShaped = this.runBiquad(this.rv6ToneLpf, this.runBiquad(this.rv6WetHpf, diffuse));
    const wetMix = Math.pow(rv6Level, 1.1) * 0.95;
    return sig + wetShaped * wetMix * this.rv6BypassMix;
  }`,
  readBlockParamsCode: `
    // Studio Hall Reverb Parameters (LEVEL & TIME)
    const rv6Bypassed = parameters.rv6Bypassed[0] > 0.5;
    const rv6Level = Math.max(0, Math.min(1, parameters.rv6Level[0]));
    const rv6Time = Math.max(0, Math.min(1, parameters.rv6Time[0]));`,
  initBypassSlewCode: `
      this.rv6BypassMix = rv6Bypassed ? 0 : 1;`,
  stepBypassSlewCode: `
      this.rv6BypassMix += ((rv6Bypassed ? 0 : 1) - this.rv6BypassMix) * bypassSlew;`,
  applyArgNames: ['rv6Level', 'rv6Time'],
  applyCaseCode: `
      return this.processBossReverbSample(sig, rv6Level, rv6Time);`,
};
