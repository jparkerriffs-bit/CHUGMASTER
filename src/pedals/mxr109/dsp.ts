import type { PedalDspModule } from '../shared/pedalContract';

export const mxr109Dsp: PedalDspModule = {
  id: 'mxr109',
  name: 'DimeD 6-Band Graphic EQ',
  workletIndex: 3,
  paramDescriptors: `      // DimeD / MXR M109 Six Band Graphic Equalizer (+/-18 dB per band + true bypass)
      { name: 'mxrBypassed', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mxr100', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr200', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr400', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr800', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr1k6', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },
      { name: 'mxr3k2', defaultValue: 0, minValue: -18, maxValue: 18, automationRate: 'k-rate' },`,
  initCode: `    this.mxrBypassMix = 0;
    this.lastMxrKey = '';
    // DimeD Six-Band Electric Guitar Graphic EQ (100 Hz, 200 Hz, 400 Hz, 800 Hz, 1.6 kHz, 3.2 kHz)
    this.mxrSubHpf = makeBiquad();
    this.setBiquad(this.mxrSubHpf, 'hpf', 74, 0.707, 0, this.sr);
    this.mxrEq100 = makeBiquad();
    this.mxrEq200 = makeBiquad();
    this.mxrEq400 = makeBiquad();
    this.mxrEq800 = makeBiquad();
    this.mxrEq1k6 = makeBiquad();
    this.mxrEq3k2 = makeBiquad();
    this.mxrOutLpf = makeBiquad();
    this.setBiquad(this.mxrOutLpf, 'lpf', 6200, 0.707, 0, this.sr);
    this.mxrOutAdaa = makeAdaa();`,
  methodsCode: `  updateMxr109Eq(b100, b200, b400, b800, b1k6, b3k2) {
    const key =
      Math.round(b100 * 10) + '|' +
      Math.round(b200 * 10) + '|' +
      Math.round(b400 * 10) + '|' +
      Math.round(b800 * 10) + '|' +
      Math.round(b1k6 * 10) + '|' +
      Math.round(b3k2 * 10);
    if (key === this.lastMxrKey) return;
    this.lastMxrKey = key;

    this.setBiquad(this.mxrEq100, 'peaking', 100, 1.35, b100, this.sr);
    this.setBiquad(this.mxrEq200, 'peaking', 200, 1.35, b200, this.sr);
    this.setBiquad(this.mxrEq400, 'peaking', 400, 1.35, b400, this.sr);
    this.setBiquad(this.mxrEq800, 'peaking', 800, 1.35, b800, this.sr);
    this.setBiquad(this.mxrEq1k6, 'peaking', 1600, 1.35, b1k6, this.sr);
    this.setBiquad(this.mxrEq3k2, 'peaking', 3200, 1.25, b3k2, this.sr);
  }`,
  readBlockParamsCode: `    const mxrBypassed = parameters.mxrBypassed[0] >= 0.5;
    const mxr100 = parameters.mxr100[0];
    const mxr200 = parameters.mxr200[0];
    const mxr400 = parameters.mxr400[0];
    const mxr800 = parameters.mxr800[0];
    const mxr1k6 = parameters.mxr1k6[0];
    const mxr3k2 = parameters.mxr3k2[0];
    this.updateMxr109Eq(mxr100, mxr200, mxr400, mxr800, mxr1k6, mxr3k2);`,
  initBypassSlewCode: `      this.mxrBypassMix = mxrBypassed ? 1.0 : 0.0;`,
  stepBypassSlewCode: `      const targetMxrBypass = mxrBypassed ? 1.0 : 0.0;
      this.mxrBypassMix += (targetMxrBypass - this.mxrBypassMix) * bypassSlew;
      if (mxrBypassed && this.mxrBypassMix > 0.9999) {
        this.mxrBypassMix = 1.0;
      } else if (!mxrBypassed && this.mxrBypassMix < 1e-5) {
        this.mxrBypassMix = 0.0;
      }`,
  applyArgNames: [],
  applyCaseCode: `      if (this.mxrBypassMix >= 1.0) return sig;
      let eqOut = this.runBiquad(this.mxrSubHpf, sig);
      eqOut = this.runBiquad(this.mxrEq100, eqOut);
      eqOut = this.runBiquad(this.mxrEq200, eqOut);
      eqOut = this.runBiquad(this.mxrEq400, eqOut);
      eqOut = this.runBiquad(this.mxrEq800, eqOut);
      eqOut = this.runBiquad(this.mxrEq1k6, eqOut);
      eqOut = this.runBiquad(this.mxrEq3k2, eqOut);
      eqOut = this.runBiquad(this.mxrOutLpf, eqOut);
      // Clean high-headroom 18V op-amp rail protection (alias-free ADAA, zero low-end fizz)
      eqOut = this.tanhADAA(eqOut * 0.14, this.mxrOutAdaa) / 0.14;
      return this.mxrBypassMix <= 0.0
        ? eqOut
        : eqOut * (1.0 - this.mxrBypassMix) + sig * this.mxrBypassMix;`,
};
