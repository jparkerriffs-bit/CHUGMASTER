import { WORKLET_DSP_HELPERS_CODE } from './workletDspHelpers';

export type PedalId =
  | 'cmoney'
  | 'mxr109'
  | 'phdoom'
  | 'vitamind'
  | 'bossmt2'
  | 'bosschorus'
  | 'bossdelay'
  | 'bossreverb';

/**
 * Self-contained AudioWorklet DSP module contract for every portable pedal folder.
 * Each pedal in `src/pedals/<id>/dsp.ts` implements this contract so it can:
 *   1. Be stitched automatically into the full multi-pedal rig worklet (`SilencerProcessor`)
 *   2. Run completely standalone in another project via `createStandalonePedalWorklet(dsp)`
 */
export interface PedalDspModule {
  id: PedalId;
  name: string;
  /** Numeric routing ID inside SilencerProcessor's preOrder / postOrder arrays */
  workletIndex: number;
  /** Entries inserted into static get parameterDescriptors() */
  paramDescriptors: string;
  /** Statements inserted inside the AudioWorkletProcessor constructor (has `this.sr`, `this.osSr`, `makeBiquad`, `makeAdaa`) */
  initCode: string;
  /** Class methods (e.g. `processVitaminDSample(...) { ... }`) */
  methodsCode: string;
  /** Statements executed once per 128-sample block inside `process()` to read AudioParams */
  readBlockParamsCode: string;
  /** Statements executed once on first block inside `if (!this.bypassInitialized)` */
  initBypassSlewCode: string;
  /** Statements executed per sample to slew bypass mix smoothly (has `bypassSlew`) */
  stepBypassSlewCode: string;
  /** Optional statements executed per sample on the clean buffered DI input (e.g. pitch detector sidechain) */
  preProcessDiCode?: string;
  /** Local block variable names forwarded into `applyPedal(pedalIdx, sig, ...)` */
  applyArgNames: readonly string[];
  /** Body executed when `pedalIdx === workletIndex` inside `applyPedal()` (must `return` processed sample) */
  applyCaseCode: string;
  /** Optional per-decimated-frame statement before telemetry postMessage (e.g. waveform capture) */
  decimateSampleCode?: string;
  /** Optional setup statements right before `this.port.postMessage({ ... })` */
  telemetryPrepareCode?: string;
  /** Optional extra properties merged into telemetry `this.port.postMessage({ ... })` */
  telemetryFieldsCode?: string;
  /** Optional peak decay statements executed after `this.port.postMessage(...)` */
  telemetryDecayCode?: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Generates a standalone, zero-dependency AudioWorkletProcessor JavaScript string
 * for testing or developing ONE pedal in isolation in another project.
 *
 * Example usage in a standalone pedal workbench project:
 *   const code = createStandalonePedalWorklet(vitaminDDsp);
 *   const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
 *   await audioCtx.audioWorklet.addModule(url);
 *   const node = new AudioWorkletNode(audioCtx, 'standalone-vitamind-processor');
 */
export function createStandalonePedalWorklet(
  dsp: PedalDspModule,
  processorName = `standalone-${dsp.id}-processor`
): string {
  const applyArgs = dsp.applyArgNames.length > 0 ? `, ${dsp.applyArgNames.join(', ')}` : '';
  const telemetryFields = dsp.telemetryFieldsCode?.trim()
    ? `,\n${dsp.telemetryFieldsCode}`
    : '';

  return `
class StandalonePedalProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
${dsp.paramDescriptors}
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate || 48000;
    this.osSr = this.sr * 2;
    const makeBiquad = () => ({ b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 });
    const makeAdaa = () => ({ x1: 0, F1: 0 });
    this.bypassInitialized = false;
    this.waveLen = 128;
    this.waveIdx = 0;
    this.decimateCounter = 0;
    this.decimateFactor = Math.max(6, Math.round(this.sr / (this.waveLen * 28)));
    this.prePeak = 0;
    this.postPeak = 0;
${dsp.initCode}
  }

${WORKLET_DSP_HELPERS_CODE}

${dsp.methodsCode}

  applySinglePedal(sig${applyArgs}) {
${dsp.applyCaseCode}
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output[1] || outL;
    const inL = input && input[0] ? input[0] : null;
    const blockSize = outL.length;
    const bypassSlew = 0.025;

${dsp.readBlockParamsCode}

    if (!this.bypassInitialized) {
${dsp.initBypassSlewCode}
      this.bypassInitialized = true;
    }

    for (let i = 0; i < blockSize; i++) {
      const bufferedIn = inL ? inL[i] : 0;
${dsp.stepBypassSlewCode}
${dsp.preProcessDiCode ?? ''}
      const safeOut = this.applySinglePedal(bufferedIn${applyArgs});
      outL[i] = safeOut;
      if (outR !== outL) outR[i] = safeOut;

      const absPre = Math.abs(bufferedIn);
      const absPost = Math.abs(safeOut);
      if (absPre > this.prePeak) this.prePeak = absPre;
      if (absPost > this.postPeak) this.postPeak = absPost;

      this.decimateCounter++;
      if (this.decimateCounter >= this.decimateFactor) {
        this.decimateCounter = 0;
${dsp.decimateSampleCode ?? ''}
        this.waveIdx++;
        if (this.waveIdx >= this.waveLen) {
          this.waveIdx = 0;
${dsp.telemetryPrepareCode ?? ''}
          this.port.postMessage({
            prePeakDb: this.linearToDb(this.prePeak),
            postPeakDb: this.linearToDb(this.postPeak)${telemetryFields}
          });
          this.prePeak *= 0.25;
          this.postPeak *= 0.25;
${dsp.telemetryDecayCode ?? ''}
        }
      }
    }
    return true;
  }
}

registerProcessor('${processorName}', StandalonePedalProcessor);
`;
}
