# Portable Standalone Pedal Folders

Every stompbox on the pedalboard lives in its own self-contained folder under `src/pedals/<id>/` so you can copy any single pedal into a separate workbench project, develop its schematic/DSP or UI in isolation, and drop the folder straight back here with zero rewiring.

## Folder Map

| Folder | Pedal | Extra Art Asset (if any) |
| --- | --- | --- |
| `src/pedals/cmoney/` | CMoney Chromatic Tuner | `public/assets/aistudio/image_d0d6193d_071a9356.jpg` |
| `src/pedals/mxr109/` | DimeD 6-Band Graphic EQ | `public/assets/aistudio/dimed_backwards_d.jpg` |
| `src/pedals/phdoom/` | Ph. DooM Diatonic Harmonizer | `src/assets/images/ph_doom_cutout.png` |
| `src/pedals/vitamind/` | Vitamin D Q-Tron Envelope Filter | `src/assets/images/vitamin_d_dr_mario_1798411625411.jpg` |
| `src/pedals/bossmt2/` | Chuginn High-Gain Distortion | `public/assets/aistudio/image_ac81af0c.png` |
| `src/pedals/bosschorus/` | EHX Stereo Electric Mistress Flanger / Chorus (2-slot) | _(custom die-cast SVG silkscreen)_ |
| `src/pedals/bossdelay/` | Digital Delay (LEVEL & TIME) | _(custom die-cast enclosure)_ |
| `src/pedals/bossreverb/` | Reverb (LEVEL & TIME) | _(custom die-cast enclosure)_ |

Each pedal folder contains the exact same 4 files:
- `types.ts` — parameter interface, `DEFAULT_*_PARAMS`, and `sanitize*Params()`
- `dsp.ts` — AudioWorklet DSP module implementing `PedalDspModule`
- `<PedalName>Pedal.tsx` — interactive pedal UI component
- `index.ts` — single barrel export

## Taking One Pedal Out to Another Project

1. Copy `src/pedals/shared/` and the pedal folder you want (for example `src/pedals/vitamind/`), plus its art asset from the table above if it uses one.
2. Boot it standalone on Web Audio using `createStandalonePedalWorklet`:

```ts
import { createStandalonePedalWorklet } from './pedals/shared/pedalContract';
import { vitaminDDsp, VitaminDPedal, DEFAULT_VITAMIND_PARAMS } from './pedals/vitamind';

const code = createStandalonePedalWorklet(vitaminDDsp);
const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
await audioCtx.audioWorklet.addModule(url);
const node = new AudioWorkletNode(audioCtx, 'standalone-vitamind-processor');
```

## Bringing an Updated Pedal Back

Replace `src/pedals/<id>/` in this project with your updated folder. As long as its exported `index.ts` symbols and AudioParam names stay intact, `src/pedals/registry.ts` automatically stitches the updated DSP into `SilencerProcessor`, updates the pedalboard UI, and picks up any updated defaults or preset sanitization.
