import { bossChorusDsp } from './bosschorus/dsp';
import { bossDelayDsp } from './bossdelay/dsp';
import { bossMt2Dsp } from './bossmt2/dsp';
import { bossReverbDsp } from './bossreverb/dsp';
import { cmoneyDsp } from './cmoney/dsp';
import { mxr109Dsp } from './mxr109/dsp';
import { phDoomDsp } from './phdoom/dsp';
import type { PedalDspModule, PedalId } from './shared/pedalContract';
import { vitaminDDsp } from './vitamind/dsp';

/**
 * Pure DSP-only registry (zero React or image asset imports) used to compose
 * the multi-pedal rig AudioWorklet (`SilencerProcessor`) cleanly.
 */
export const PEDAL_DSP_MODULES: readonly PedalDspModule[] = [
  cmoneyDsp,
  mxr109Dsp,
  phDoomDsp,
  vitaminDDsp,
  bossMt2Dsp,
  bossChorusDsp,
  bossDelayDsp,
  bossReverbDsp,
];

/** Maps each PedalId to its numeric routing index inside SilencerProcessor. */
export const PEDAL_WORKLET_INDEX: Record<PedalId, number> = {
  cmoney: cmoneyDsp.workletIndex,
  mxr109: mxr109Dsp.workletIndex,
  phdoom: phDoomDsp.workletIndex,
  vitamind: vitaminDDsp.workletIndex,
  bossmt2: bossMt2Dsp.workletIndex,
  bosschorus: bossChorusDsp.workletIndex,
  bossdelay: bossDelayDsp.workletIndex,
  bossreverb: bossReverbDsp.workletIndex,
};

export interface ComposedPedalWorkletSections {
  paramDescriptors: string;
  initCode: string;
  methodsCode: string;
  readBlockParamsCode: string;
  initBypassSlewCode: string;
  stepBypassSlewCode: string;
  preProcessDiCode: string;
  applyArgsList: string;
  applyCasesCode: string;
  decimateSampleCode: string;
  telemetryPrepareCode: string;
  telemetryFieldsCode: string;
  telemetryDecayCode: string;
}

function stripTrailingComma(code: string): string {
  return code.trim().replace(/,\s*$/, '');
}

/**
 * Stitches every standalone pedal folder's DSP module into cohesive AudioWorklet
 * code sections at module load time (zero runtime allocation / GC overhead).
 */
export function composePedalWorkletSections(
  modules: readonly PedalDspModule[] = PEDAL_DSP_MODULES
): ComposedPedalWorkletSections {
  const paramDescriptors = modules
    .map((m) => stripTrailingComma(m.paramDescriptors))
    .filter(Boolean)
    .join(',\n');

  const initCode = modules
    .map((m) => m.initCode.trimEnd())
    .filter(Boolean)
    .join('\n\n');

  const methodsCode = modules
    .map((m) => m.methodsCode.trimEnd())
    .filter(Boolean)
    .join('\n\n');

  const readBlockParamsCode = modules
    .map((m) => m.readBlockParamsCode.trimEnd())
    .filter(Boolean)
    .join('\n\n');

  const initBypassSlewCode = modules
    .map((m) => m.initBypassSlewCode.trimEnd())
    .filter(Boolean)
    .join('\n');

  const stepBypassSlewCode = modules
    .map((m) => m.stepBypassSlewCode.trimEnd())
    .filter(Boolean)
    .join('\n\n');

  const preProcessDiCode = modules
    .map((m) => m.preProcessDiCode?.trimEnd() ?? '')
    .filter(Boolean)
    .join('\n\n');

  const allApplyArgs = modules.flatMap((m) => m.applyArgNames);
  const applyArgsList = allApplyArgs.join(', ');

  const applyCasesCode = modules
    .map(
      (m) => `    if (pedalIdx === ${m.workletIndex}) {\n${m.applyCaseCode.trimEnd()}\n    }`
    )
    .join('\n');

  const decimateSampleCode = modules
    .map((m) => m.decimateSampleCode?.trimEnd() ?? '')
    .filter(Boolean)
    .join('\n');

  const telemetryPrepareCode = modules
    .map((m) => m.telemetryPrepareCode?.trimEnd() ?? '')
    .filter(Boolean)
    .join('\n');

  const telemetryFieldsCode = modules
    .map((m) => (m.telemetryFieldsCode ? stripTrailingComma(m.telemetryFieldsCode) : ''))
    .filter(Boolean)
    .join(',\n');

  const telemetryDecayCode = modules
    .map((m) => m.telemetryDecayCode?.trimEnd() ?? '')
    .filter(Boolean)
    .join('\n');

  return {
    paramDescriptors,
    initCode,
    methodsCode,
    readBlockParamsCode,
    initBypassSlewCode,
    stepBypassSlewCode,
    preProcessDiCode,
    applyArgsList,
    applyCasesCode,
    decimateSampleCode,
    telemetryPrepareCode,
    telemetryFieldsCode,
    telemetryDecayCode,
  };
}
