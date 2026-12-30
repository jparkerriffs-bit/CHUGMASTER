import type { PedalDspModule } from '../shared/pedalContract';

/**
 * Vitamin D — Exact Electro-Harmonix Q-Tron Schematic Circuit
 *   - Op-Amp 1 (RC4558): 0.047uF / 390k Unity Input Buffer (~8.68 Hz HPF)
 *   - Op-Amp 2 (RC4558): 12k / (1.2k + 150k log) Inverting Gain Stage (0.1x – 12.6x)
 *   - Boost Switch: Normal (unity buffer -> SVF) vs Boost (4558 Gain stage -> SVF)
 *   - Op-Amp 6 (RC4558): 22k (UP) / 12k (DOWN) -> 1N4148 Precision Half-Wave Rectifier
 *   - RC Timing: 220R attack / 47k decay on 4.7uF cap (FAST) + vocal swell cap (SLOW)
 *   - Op-Amp 7 & 8: 120k/0.01uF Opto LED Driver (50k trim) + 12k/22k Overload LED Comparator
 *   - Op-Amps 3, 4, 5: 2x-Oversampled Dual-Opto (LDR || 220k) + 0.0018uF (HI) / 0.0040uF (LO) TPT SVF
 *   - Op-Amp 9: 12k/12k post-Boost Dry + BP MIX Summer
 */
export const vitaminDDsp: PedalDspModule = {
  id: 'vitamind',
  name: 'Vitamin D Q-Tron Envelope Filter',
  workletIndex: 5,
  paramDescriptors: `      // Vitamin D — Exact Electro-Harmonix Q-Tron Schematic Circuit
      { name: 'vitDBypassed', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDGain', defaultValue: 0.58, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDPeak', defaultValue: 0.62, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDBand', defaultValue: 1, minValue: 0, maxValue: 3, automationRate: 'k-rate' },
      { name: 'vitDRange', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDDir', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDResponse', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDBoost', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'vitDOut', defaultValue: 0.55, minValue: 0, maxValue: 1, automationRate: 'k-rate' },`,
  initCode: `    this.vitDBypassMix = 1;
    // Vitamin D — Exact Electro-Harmonix Q-Tron Schematic Circuit (RC4558 + Dual Opto SVF + 1N4148 Rectifier)
    this.vitDInHpAlpha = Math.exp((-2 * Math.PI * 8.68) / this.sr);
    this.vitDInHpX = 0;
    this.vitDInHpY = 0;
    this.vitDOutHpAlpha = Math.exp((-2 * Math.PI * 1.6) / this.sr);
    this.vitDOutHpX = 0;
    this.vitDOutHpY = 0;
    this.vitDEnvCap = 0;
    this.vitDEnvSmooth = 0;
    this.vitDLdr1 = 0;
    this.vitDLdr2 = 0;
    this.vitDEnvPeak = 0;
    this.vitDOverloadPeak = 0;
    this.vitDPrevInput = 0;
    this.vitDIc1 = 0;
    this.vitDIc2 = 0;
    this.vitDAtkFast = Math.exp(-1.0 / (this.sr * 0.001034));
    this.vitDDecFast = Math.exp(-1.0 / (this.sr * 0.165));
    this.vitDAtkSlow = Math.exp(-1.0 / (this.sr * 0.032));
    this.vitDDecSlow = Math.exp(-1.0 / (this.sr * 0.310));
    this.vitDLedFilterAlpha = Math.exp(-1.0 / (this.sr * 0.0012));
    this.vitDLdrRiseFast = Math.exp(-1.0 / (this.sr * 0.0038));
    this.vitDLdrFallFast = Math.exp(-1.0 / (this.sr * 0.048));
    this.vitDLdrRiseSlow = Math.exp(-1.0 / (this.sr * 0.024));
    this.vitDLdrFallSlow = Math.exp(-1.0 / (this.sr * 0.095));`,
  methodsCode: `  processVitaminDSample(sig, vitDGain, vitDPeak, vitDBand, vitDRange, vitDDir, vitDResponse, vitDBoost, vitDOut) {
    // 1. Input Buffer (Op-Amp 1: 0.047uF + 390k -> 8.68 Hz HPF, unity gain)
    const bufSig = this.vitDInHpAlpha * (this.vitDInHpY + sig - this.vitDInHpX);
    this.vitDInHpX = sig;
    this.vitDInHpY = bufSig;

    // 2. Inverting Gain Preamp (Op-Amp 2: R_in = 12k, R_fb = 1.2k + 150k audio-log pot -> gain 0.1x to 12.6x)
    const logTaper = (Math.pow(10.0, vitDGain * 1.45) - 1.0) / 27.183829312644537;
    const gainStageA = (1200.0 + logTaper * 150000.0) / 12000.0;
    const rawPreamp = -bufSig * gainStageA;
    const preampOut = 1.85 * Math.tanh(rawPreamp / 1.85);

    // 3. Precision 1N4148 Half-Wave Rectifier + Drive UP/DOWN Input Scaling (22k UP vs 12k DOWN)
    const isDown = vitDDir >= 0.5;
    const driveResScale = isDown ? (22000.0 / 12000.0) : 1.0;
    const rectIn = Math.max(0.0, -preampOut) * driveResScale;

    // 4. 220R Attack / 47k Decay on 4.7uF Cap (FAST = stock Q-Tron; SLOW = Q-Tron+ vocal swell)
    const isSlow = vitDResponse >= 0.5;
    const atkAlpha = isSlow ? this.vitDAtkSlow : this.vitDAtkFast;
    const decAlpha = isSlow ? this.vitDDecSlow : this.vitDDecFast;
    if (rectIn > this.vitDEnvCap) {
      this.vitDEnvCap = atkAlpha * this.vitDEnvCap + (1.0 - atkAlpha) * rectIn;
    } else {
      this.vitDEnvCap = decAlpha * this.vitDEnvCap + (1.0 - decAlpha) * rectIn;
    }

    // 5. Overload LED Comparator (Op-Amp 8: 12k/22k divider on +18V rail vs envelope cap)
    const ovlNormalized = Math.max(0.0, (this.vitDEnvCap - 0.34) * 2.85);
    if (ovlNormalized > this.vitDOverloadPeak) {
      this.vitDOverloadPeak = Math.min(1.0, ovlNormalized);
    }

    // 6. Optocoupler LED Driver (Op-Amp 7: 120k/120k + 0.01uF smoothing, 50k alignment trim)
    this.vitDEnvSmooth =
      this.vitDLedFilterAlpha * this.vitDEnvSmooth + (1.0 - this.vitDLedFilterAlpha) * this.vitDEnvCap;
    const envDrive = 1.0 - Math.exp(-this.vitDEnvSmooth * 3.45);
    const targetLedCurrent = isDown ? Math.max(0.0, 1.0 - envDrive * 1.06) : envDrive;

    // 7. Dual CdS Vactrol Optocouplers (OPTO 1 & OPTO 2)
    const riseAlpha = isSlow ? this.vitDLdrRiseSlow : this.vitDLdrRiseFast;
    const fallAlpha = isSlow ? this.vitDLdrFallSlow : this.vitDLdrFallFast;
    const c1Alpha = targetLedCurrent > this.vitDLdr1 ? riseAlpha : fallAlpha;
    this.vitDLdr1 = c1Alpha * this.vitDLdr1 + (1.0 - c1Alpha) * targetLedCurrent;
    const c2Alpha = targetLedCurrent > this.vitDLdr2 ? riseAlpha * 0.992 : fallAlpha * 0.994;
    this.vitDLdr2 = c2Alpha * this.vitDLdr2 + (1.0 - c2Alpha) * targetLedCurrent;

    if (envDrive > this.vitDEnvPeak) this.vitDEnvPeak = envDrive;

    // Boost Switch (SPDT): OFF = unity buffer feeds filter; ON = 4558 Gain Preamp feeds filter
    const boostOn = vitDBoost >= 0.5;
    const filterIn = boostOn ? -preampOut : bufSig;

    if (this.vitDBypassMix >= 1.0) {
      this.vitDPrevInput = filterIn;
      return sig;
    }

    // 8. Exact Physical Optocoupler Resistance (LDR || 220k) & Range Capacitors (HI = 1.8 nF, LO = 4.0 nF)
    const rDark = 5000000.0;
    const rMin = 16500.0;
    const condScale = rDark / rMin - 1.0;

    const ldr1R = rDark / (1.0 + condScale * Math.pow(Math.max(0.0, this.vitDLdr1), 0.82));
    const ldr2R = (rDark / (1.0 + condScale * Math.pow(Math.max(0.0, this.vitDLdr2), 0.82))) * 1.025;
    const rEff1 = (ldr1R * 220000.0) / (ldr1R + 220000.0);
    const rEff2 = (ldr2R * 220000.0) / (ldr2R + 220000.0);

    const capF = vitDRange >= 0.5 ? 1.8e-9 : 4.0e-9;
    const fc1 = Math.min(this.osSr * 0.36, 1.0 / (6.283185307179586 * rEff1 * capF));
    const fc2 = Math.min(this.osSr * 0.36, 1.0 / (6.283185307179586 * rEff2 * capF));

    // 9. Peak (150k log pot + 12k resistor): Q = 0.72 to 11.2
    const peakTaper = Math.pow(vitDPeak, 1.48);
    const Q = 0.72 + peakTaper * 10.48;
    const k = 1.0 / Q;

    // 10. 2x Oversampled Dual-Opto Cytomic TPT State-Variable Filter (Op-Amps 3, 4, 5)
    const g1 = Math.tan((3.141592653589793 * fc1) / this.osSr);
    const g2 = Math.tan((3.141592653589793 * fc2) / this.osSr);
    const denom = 1.0 + g1 * (g2 + k);
    const invDenom = 1.0 / denom;

    const midIn = 0.5 * (this.vitDPrevInput + filterIn);
    this.vitDPrevInput = filterIn;

    let hpAcc = 0.0;
    let bpAcc = 0.0;
    let lpAcc = 0.0;
    let dryAcc = 0.0;

    for (let os = 0; os < 2; os++) {
      const xRaw = os === 0 ? midIn : filterIn;
      const x = 1.95 * Math.tanh(xRaw / 1.95);

      const hp = (x - k * this.vitDIc1 - this.vitDIc2 - g2 * this.vitDIc1) * invDenom;
      const v1 = g1 * hp;
      const bpRaw = v1 + this.vitDIc1;
      const bp = 2.1 * Math.tanh(bpRaw / 2.1);
      this.vitDIc1 = 2.0 * bp - this.vitDIc1;

      const v2 = g2 * bp;
      const lpRaw = v2 + this.vitDIc2;
      const lp = 2.1 * Math.tanh(lpRaw / 2.1);
      this.vitDIc2 = 2.0 * lp - this.vitDIc2;

      hpAcc += hp;
      bpAcc += bp;
      lpAcc += lp;
      dryAcc += x;
    }

    const hpOut = 0.5 * hpAcc;
    const bpOut = 0.5 * bpAcc;
    const lpOut = 0.5 * lpAcc;
    const dryPostBoost = 0.5 * dryAcc;

    // 11. Mode 4-Way Rotary Switch: LP / BP / HP / MIX (Op-Amp 9 exact 12k/12k summing dryPostBoost + BP)
    let modeOut;
    if (vitDBand < 0.5) {
      modeOut = lpOut * 1.08;
    } else if (vitDBand < 1.5) {
      modeOut = bpOut * (1.42 / (1.0 + peakTaper * 0.42));
    } else if (vitDBand < 2.5) {
      modeOut = hpOut * 1.08;
    } else {
      modeOut = dryPostBoost * 0.72 + bpOut * (0.94 / (1.0 + peakTaper * 0.34));
    }

    const acOut = this.vitDOutHpAlpha * (this.vitDOutHpY + modeOut - this.vitDOutHpX);
    this.vitDOutHpX = modeOut;
    this.vitDOutHpY = acOut;

    const outGain = 0.35 + Math.pow(vitDOut, 1.25) * 1.55;
    const wet = 2.2 * Math.tanh((acOut * outGain) / 2.2);

    return this.vitDBypassMix <= 0.0
      ? wet
      : wet * (1.0 - this.vitDBypassMix) + sig * this.vitDBypassMix;
  }`,
  readBlockParamsCode: `    // Vitamin D Envelope Filter Parameters
    const vitDBypassed = parameters.vitDBypassed[0] >= 0.5;
    const vitDGain = Math.max(0, Math.min(1, parameters.vitDGain[0]));
    const vitDPeak = Math.max(0, Math.min(1, parameters.vitDPeak[0]));
    const vitDBand = Math.max(0, Math.min(3, Math.round(parameters.vitDBand[0])));
    const vitDRange = parameters.vitDRange[0] >= 0.5 ? 1 : 0;
    const vitDDir = parameters.vitDDir[0] >= 0.5 ? 1 : 0;
    const vitDResponse = parameters.vitDResponse[0] >= 0.5 ? 1 : 0;
    const vitDBoost = parameters.vitDBoost[0] >= 0.5 ? 1 : 0;
    const vitDOut = Math.max(0, Math.min(1, parameters.vitDOut[0]));`,
  initBypassSlewCode: `      this.vitDBypassMix = vitDBypassed ? 1.0 : 0.0;`,
  stepBypassSlewCode: `      const targetVitDBypass = vitDBypassed ? 1.0 : 0.0;
      this.vitDBypassMix += (targetVitDBypass - this.vitDBypassMix) * bypassSlew;
      if (vitDBypassed && this.vitDBypassMix > 0.9999) {
        this.vitDBypassMix = 1.0;
      } else if (!vitDBypassed && this.vitDBypassMix < 1e-5) {
        this.vitDBypassMix = 0.0;
      }`,
  applyArgNames: [
    'vitDGain',
    'vitDPeak',
    'vitDBand',
    'vitDRange',
    'vitDDir',
    'vitDResponse',
    'vitDBoost',
    'vitDOut',
  ],
  applyCaseCode: `      return this.processVitaminDSample(
        sig,
        vitDGain,
        vitDPeak,
        vitDBand,
        vitDRange,
        vitDDir,
        vitDResponse,
        vitDBoost,
        vitDOut
      );`,
  telemetryFieldsCode: `            vitaminDEnv: Math.min(1, this.vitDEnvPeak),
            vitaminDOverload: Math.min(1, this.vitDOverloadPeak)`,
  telemetryDecayCode: `          this.vitDEnvPeak *= 0.38;
          this.vitDOverloadPeak *= 0.32;`,
};
