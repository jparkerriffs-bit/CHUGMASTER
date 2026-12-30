import type { PedalDspModule } from '../shared/pedalContract';

export const phDoomDsp: PedalDspModule = {
  id: 'phdoom',
  name: 'Ph. DooM Intelligent Diatonic Harmonizer',
  workletIndex: 4,
  paramDescriptors: `      // Ph. DooM Intelligent Diatonic Harmonizer Pedal
      { name: 'phDoomBypassed', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'phDoomMix', defaultValue: 0.52, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'phDoomToneHz', defaultValue: 4800, minValue: 1200, maxValue: 8500, automationRate: 'k-rate' },
      { name: 'phDoomGlide', defaultValue: 0.22, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'phDoomKeyRoot', defaultValue: 2, minValue: 0, maxValue: 11, automationRate: 'k-rate' },
      { name: 'phDoomKeyQuality', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'phDoomScale', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'phDoomVoicing', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },`,
  initCode: `    this.phBypassMix = 0;
    // Ph. DooM Real-Time YIN Pitch Detector (~900 Hz Pre-Filter) + Dual-Tap Overlapping Granular Pitch Shifter
    this.phRelMajorOffsets = [4, 3, 3, 4, 3, 4, 3, 4, 3, 3, 4, 3];
    this.phRelNatOffsets = [3, 3, 3, 4, 3, 3, 4, 3, 4, 3, 4, 3];
    this.phRelHarmOffsets = [3, 3, 3, 4, 3, 3, 4, 4, 4, 3, 4, 3];
    this.phNoteNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

    this.phYinPreLpf = makeBiquad();
    this.setBiquad(this.phYinPreLpf, 'lpf', 900, 0.707, 0, this.sr);
    this.phYinBuf = new Float32Array(1024);
    this.phYinFrame = new Float32Array(1024);
    this.phYinCmndf = new Float32Array(513);
    this.phYinWriteIdx = 0;
    this.phYinHop = 0;

    this.phDelaySize = 8192;
    this.phDelayMask = 8191;
    this.phDelayBuf = new Float32Array(this.phDelaySize);
    this.phDelayWrite = 0;
    this.phGrainLen = Math.max(512, Math.round(this.sr * 0.036));
    this.phPhase = 0;

    this.phToneLpf = makeBiquad();
    this.phLastToneHz = 4800;
    this.setBiquad(this.phToneLpf, 'lpf', 4800, 0.707, 0, this.sr);

    this.phLastMidi = 57; // A3 default until signal arrives
    this.phPitchClass = 9; // A
    this.phTargetSemi = 4; // A -> C# (+4) in D Harm Minor
    this.phCurrentSemi = 4;
    this.phSignalActive = false;
    this.phHoldFrames = 0;
    this.phInPeak = 0;
    this.phOutPeak = 0;
    this.phKeyRoot = 2; // D
    this.phKeyQuality = 0; // Minor
    this.phScaleMode = 1; // Harmonic
    this.phVoicing = 0;
    this.wavePh = new Float32Array(this.waveLen);
    this.phLastOut = 0;`,
  methodsCode: `  getPhDoomBaseOffset(pitchClass, keyRoot, keyQuality, scaleMode) {
    const rel = (((pitchClass - keyRoot) % 12) + 12) % 12;
    if (keyQuality >= 1) {
      return this.phRelMajorOffsets[rel];
    }
    return scaleMode >= 1 ? this.phRelHarmOffsets[rel] : this.phRelNatOffsets[rel];
  }

  runPhDoomYin(keyRoot, keyQuality, scaleMode, voicing) {
    const N = 1024;
    const W = 512;
    const buf = this.phYinBuf;
    const frame = this.phYinFrame;
    const start = this.phYinWriteIdx;

    let energy = 0;
    for (let i = 0; i < N; i++) {
      const v = buf[(start + i) & 1023];
      frame[i] = v;
      energy += v * v;
    }

    const rms = Math.sqrt(energy / N);
    if (rms < 0.0045) {
      if (this.phHoldFrames > 0) {
        this.phHoldFrames--;
      } else {
        this.phSignalActive = false;
      }
      return;
    }

    const tauMin = Math.max(20, Math.floor(this.sr / 950));
    const tauMax = Math.min(W - 2, Math.floor(this.sr / 70));
    const cmndf = this.phYinCmndf;
    cmndf[0] = 1.0;

    let runningSum = 0;
    let firstBelow = -1;
    let globalMinTau = -1;
    let globalMinVal = 10;

    for (let tau = 1; tau <= tauMax; tau++) {
      let diff = 0;
      for (let j = 0; j < W; j++) {
        const d = frame[j] - frame[j + tau];
        diff += d * d;
      }
      runningSum += diff;
      const val = runningSum > 1e-12 ? (diff * tau) / runningSum : 1.0;
      cmndf[tau] = val;

      if (tau >= tauMin) {
        if (val < globalMinVal) {
          globalMinVal = val;
          globalMinTau = tau;
        }
        if (firstBelow === -1 && val < 0.16) {
          firstBelow = tau;
        }
      }
    }

    let bestTau = firstBelow;
    if (bestTau !== -1) {
      while (bestTau + 1 <= tauMax && cmndf[bestTau + 1] < cmndf[bestTau]) {
        bestTau++;
      }
    } else if (globalMinTau !== -1 && globalMinVal < 0.26) {
      bestTau = globalMinTau;
    }

    if (bestTau > tauMin && bestTau < tauMax) {
      const s0 = cmndf[bestTau - 1];
      const s1 = cmndf[bestTau];
      const s2 = cmndf[bestTau + 1];
      const denom = 2 * (s0 - 2 * s1 + s2);
      const shift = Math.abs(denom) > 1e-9 ? (s0 - s2) / denom : 0;
      const refinedTau = bestTau + Math.max(-0.5, Math.min(0.5, shift));
      const f0 = this.sr / refinedTau;

      if (f0 >= 68 && f0 <= 960) {
        const midiFloat = 69 + 12 * Math.log2(f0 / 440);
        // Gentle +/-0.28 semitone hysteresis keeps vibrato rock-steady without chattering between intervals
        if (!this.phSignalActive || Math.abs(midiFloat - this.phLastMidi) > 0.28) {
          this.phLastMidi = Math.round(midiFloat);
        }
        this.phPitchClass = ((this.phLastMidi % 12) + 12) % 12;
        this.phSignalActive = true;
        this.phHoldFrames = 14;
      }
    }

    const baseOffset = this.getPhDoomBaseOffset(this.phPitchClass, keyRoot, keyQuality, scaleMode);
    this.phTargetSemi = voicing >= 1 ? baseOffset - 12 : baseOffset;
  }

  readPhDelayFrac(delaySamples) {
    const mask = this.phDelayMask;
    const buf = this.phDelayBuf;
    const readPos = this.phDelayWrite - delaySamples;
    const i0 = Math.floor(readPos);
    const frac = readPos - i0;
    const s0 = buf[i0 & mask];
    const s1 = buf[(i0 + 1) & mask];
    return s0 + (s1 - s0) * frac;
  }

  processPhDoomSample(sig, phMix, phGlideCoeff) {
    const absIn = Math.abs(sig);
    if (absIn > this.phInPeak) this.phInPeak = absIn;

    // Write current sample into circular granular delay buffer
    this.phDelayBuf[this.phDelayWrite & this.phDelayMask] = sig;

    // Smooth interval slewing controlled by Green GLIDE knob
    this.phCurrentSemi += (this.phTargetSemi - this.phCurrentSemi) * phGlideCoeff;

    // Dual-tap overlapping Hann-windowed granular delay-line pitch shifter (zero clicks, constant power)
    const ratio = Math.pow(2, this.phCurrentSemi / 12);
    const W = this.phGrainLen;
    let ph1 = this.phPhase + (1.0 - ratio) / W;
    ph1 = ph1 - Math.floor(ph1);
    this.phPhase = ph1;

    const ph2 = ph1 >= 0.5 ? ph1 - 0.5 : ph1 + 0.5;
    const d1 = 4.0 + ph1 * W;
    const d2 = 4.0 + ph2 * W;

    const win1 = 0.5 - 0.5 * Math.cos(6.283185307179586 * ph1);
    const win2 = 1.0 - win1; // Exact complementary Hann window pair (win1 + win2 === 1.0)

    const shiftedRaw = this.readPhDelayFrac(d1) * win1 + this.readPhDelayFrac(d2) * win2;
    this.phDelayWrite = (this.phDelayWrite + 1) & this.phDelayMask;

    // Yellow TONE knob: biquad low-pass filter on the harmony voice (1200 Hz - 8500 Hz)
    const harmonyTone = this.runBiquad(this.phToneLpf, shiftedRaw);

    if (this.phBypassMix >= 1.0) {
      if (absIn > this.phOutPeak) this.phOutPeak = absIn;
      this.phLastOut = sig;
      return sig;
    }

    // Blue MIX knob: musical dry/harmony blend (at 50% gives lush twin-guitar equal level; 100% full wet harmony)
    const dryGain = Math.cos(phMix * 1.5707963267948966);
    const wetGain = Math.sin(phMix * 1.5707963267948966) * 1.08;
    const blended = sig * dryGain + harmonyTone * wetGain;
    const out =
      this.phBypassMix <= 0.0
        ? blended
        : blended * (1.0 - this.phBypassMix) + sig * this.phBypassMix;

    const absOut = Math.abs(out);
    if (absOut > this.phOutPeak) this.phOutPeak = absOut;
    this.phLastOut = out;
    return out;
  }`,
  readBlockParamsCode: `    // Ph. DooM Harmonizer Parameters
    const phBypassed = parameters.phDoomBypassed[0] >= 0.5;
    const phMix = Math.max(0, Math.min(1, parameters.phDoomMix[0]));
    const phToneHz = Math.max(1200, Math.min(8500, parameters.phDoomToneHz[0]));
    const phGlide = Math.max(0, Math.min(1, parameters.phDoomGlide[0]));
    const phKeyRoot = Math.max(0, Math.min(11, Math.round(parameters.phDoomKeyRoot[0])));
    const phKeyQuality = parameters.phDoomKeyQuality[0] >= 0.5 ? 1 : 0;
    const phScale = parameters.phDoomScale[0] >= 0.5 ? 1 : 0;
    const phVoicing = parameters.phDoomVoicing[0] >= 0.5 ? 1 : 0;
    if (Math.abs(phToneHz - this.phLastToneHz) > 4) {
      this.phLastToneHz = phToneHz;
      this.setBiquad(this.phToneLpf, 'lpf', phToneHz, 0.707, 0, this.sr);
    }
    if (
      phKeyRoot !== this.phKeyRoot ||
      phKeyQuality !== this.phKeyQuality ||
      phScale !== this.phScaleMode ||
      phVoicing !== this.phVoicing
    ) {
      this.phKeyRoot = phKeyRoot;
      this.phKeyQuality = phKeyQuality;
      this.phScaleMode = phScale;
      this.phVoicing = phVoicing;
      const baseOff = this.getPhDoomBaseOffset(this.phPitchClass, phKeyRoot, phKeyQuality, phScale);
      this.phTargetSemi = phVoicing >= 1 ? baseOff - 12 : baseOff;
    }
    const phGlideSec = 0.004 + Math.pow(phGlide, 1.8) * 0.216;
    const phGlideCoeff = 1.0 - Math.exp(-1.0 / (this.sr * phGlideSec));`,
  initBypassSlewCode: `      this.phBypassMix = phBypassed ? 1.0 : 0.0;`,
  stepBypassSlewCode: `      const targetPhBypass = phBypassed ? 1.0 : 0.0;
      this.phBypassMix += (targetPhBypass - this.phBypassMix) * bypassSlew;
      if (phBypassed && this.phBypassMix > 0.9999) {
        this.phBypassMix = 1.0;
      } else if (!phBypassed && this.phBypassMix < 1e-5) {
        this.phBypassMix = 0.0;
      }`,
  preProcessDiCode: `      // Feed Ph. DooM YIN monophonic pitch detector from clean ~900 Hz pre-filtered DI signal
      const yinPre = this.runBiquad(this.phYinPreLpf, bufferedIn);
      this.phYinBuf[this.phYinWriteIdx] = yinPre;
      this.phYinWriteIdx = (this.phYinWriteIdx + 1) & 1023;
      this.phYinHop++;
      if (this.phYinHop >= 256) {
        this.phYinHop = 0;
        this.runPhDoomYin(phKeyRoot, phKeyQuality, phScale, phVoicing);
      }`,
  applyArgNames: ['phMix', 'phGlideCoeff'],
  applyCaseCode: `      return this.processPhDoomSample(sig, phMix, phGlideCoeff);`,
  decimateSampleCode: `        this.wavePh[this.waveIdx] = Math.max(-1, Math.min(1, this.phLastOut));`,
  telemetryPrepareCode: `          const harmPc = ((this.phPitchClass + this.phTargetSemi) % 12 + 12) % 12;
          const phWave = [];
          for (let w = 0; w < 24; w++) {
            phWave.push(this.wavePh[Math.floor((w / 24) * this.waveLen)]);
          }`,
  telemetryFieldsCode: `            phDoom: {
              detectedNote: this.phNoteNames[this.phPitchClass],
              harmonyNote: this.phNoteNames[harmPc],
              intervalSemitones: this.phTargetSemi,
              signalActive: this.phSignalActive,
              inputLevel: Math.min(1, this.phInPeak * 1.9),
              outputLevel: Math.min(1, this.phOutPeak * 1.9),
              waveform: phWave
            }`,
  telemetryDecayCode: `          this.phInPeak *= 0.32;
          this.phOutPeak *= 0.32;`,
};
