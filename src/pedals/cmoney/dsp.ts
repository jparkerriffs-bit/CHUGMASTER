import type { PedalDspModule } from '../shared/pedalContract';

export const cmoneyDsp: PedalDspModule = {
  id: 'cmoney',
  name: 'CMoney Chromatic Tuner',
  workletIndex: 0,
  paramDescriptors: `      // CMoney Digital Tuner Mute
      { name: 'tunerMuted', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },`,
  initCode: `    this.tunerMuteMix = 0;`,
  methodsCode: ``,
  readBlockParamsCode: `    const tunerMuted = parameters.tunerMuted[0] >= 0.5;`,
  initBypassSlewCode: `      this.tunerMuteMix = tunerMuted ? 1.0 : 0.0;`,
  stepBypassSlewCode: `      const targetMute = tunerMuted ? 1.0 : 0.0;
      this.tunerMuteMix += (targetMute - this.tunerMuteMix) * bypassSlew;
      if (!tunerMuted && this.tunerMuteMix < 1e-5) {
        this.tunerMuteMix = 0.0;
      } else if (tunerMuted && this.tunerMuteMix > 0.9999) {
        this.tunerMuteMix = 1.0;
      }
      const muteAtten = this.tunerMuteMix >= 1.0 ? 0.0 : this.tunerMuteMix <= 0.0 ? 1.0 : (1.0 - this.tunerMuteMix);`,
  applyArgNames: ['muteAtten'],
  applyCaseCode: `      return muteAtten === 1.0 ? sig : sig * muteAtten;`,
};
