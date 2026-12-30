import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DIST_ASSETS_DIR = path.join(DIST_DIR, 'assets');
const ELECTRON_SRC_DIR = path.join(ROOT_DIR, 'electron');
const ELECTRON_OUT_DIR = path.join(ROOT_DIR, 'build-electron');

/** Strong anti-theft profile for proprietary app code, DSP, and 3D rig logic (fast 60+ FPS runtime) */
const APP_OBFUSCATION_OPTIONS = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.2,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: true,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: false,
  renameGlobals: false,
  selfDefending: true,
  simplify: true,
  splitStrings: false,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.85,
  stringArrayEncoding: ['rc4'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 4,
  stringArrayWrappersType: 'function',
  stringArrayThreshold: 0.9,
  target: 'browser',
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
};

/** Fast runtime-safe scrambling for third-party render/UI chunks so 3D FPS stays maxed out */
const VENDOR_OBFUSCATION_OPTIONS = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: true,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: false,
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  splitStrings: false,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayThreshold: 0.45,
  target: 'browser',
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
};

/** Hardened Node/Electron desktop shell obfuscation profile */
const ELECTRON_OBFUSCATION_OPTIONS = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.5,
  deadCodeInjection: true,
  deadCodeInjectionThreshold: 0.25,
  debugProtection: false,
  disableConsoleOutput: true,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: true,
  renameGlobals: false,
  selfDefending: true,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 10,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayEncoding: ['rc4'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersType: 'function',
  stringArrayThreshold: 0.9,
  target: 'node',
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
};

function stripSourceMaps(dir) {
  if (!fs.existsSync(dir)) return 0;
  let removed = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      removed += stripSourceMaps(fullPath);
    } else if (entry.name.endsWith('.map')) {
      fs.unlinkSync(fullPath);
      removed += 1;
    }
  }
  return removed;
}

function obfuscateFile(inputPath, outputPath, options, label) {
  const source = fs.readFileSync(inputPath, 'utf8');
  const start = Date.now();
  const result = JavaScriptObfuscator.obfuscate(source, options);
  const obfuscated = result.getObfuscatedCode();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, obfuscated, 'utf8');
  const elapsed = ((Date.now() - start) / 1000).toFixed(2);
  const kbIn = (Buffer.byteLength(source, 'utf8') / 1024).toFixed(1);
  const kbOut = (Buffer.byteLength(obfuscated, 'utf8') / 1024).toFixed(1);
  console.log(`[protect] ${label}: ${kbIn} KB -> ${kbOut} KB (${elapsed}s)`);
}

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('[protect] dist/ not found. Run "vite build" before obfuscating.');
    process.exit(1);
  }

  const markerPath = path.join(DIST_DIR, '.obfuscated');
  const distAlreadyObfuscated = fs.existsSync(markerPath);

  const mapsRemoved = stripSourceMaps(DIST_DIR);
  if (mapsRemoved > 0) {
    console.log(`[protect] Stripped ${mapsRemoved} source map file(s).`);
  }

  if (distAlreadyObfuscated) {
    console.log('[protect] dist/assets already scrambled (run "npm run build:protected" for a fresh build).');
  } else if (fs.existsSync(DIST_ASSETS_DIR)) {
    const jsFiles = fs
      .readdirSync(DIST_ASSETS_DIR)
      .filter((name) => name.endsWith('.js') || name.endsWith('.mjs'));

    for (const fileName of jsFiles) {
      const fullPath = path.join(DIST_ASSETS_DIR, fileName);
      const isVendor = fileName.startsWith('vendor-');
      obfuscateFile(
        fullPath,
        fullPath,
        isVendor ? VENDOR_OBFUSCATION_OPTIONS : APP_OBFUSCATION_OPTIONS,
        `dist/assets/${fileName} (${isVendor ? 'vendor' : 'app-max'})`
      );
    }
    fs.writeFileSync(markerPath, 'ok\n', 'utf8');
  }

  if (fs.existsSync(ELECTRON_SRC_DIR)) {
    fs.rmSync(ELECTRON_OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(ELECTRON_OUT_DIR, { recursive: true });

    const electronFiles = fs
      .readdirSync(ELECTRON_SRC_DIR)
      .filter((name) => name.endsWith('.cjs') || name.endsWith('.js'));

    for (const fileName of electronFiles) {
      const srcPath = path.join(ELECTRON_SRC_DIR, fileName);
      const outPath = path.join(ELECTRON_OUT_DIR, fileName);
      obfuscateFile(
        srcPath,
        outPath,
        ELECTRON_OBFUSCATION_OPTIONS,
        `build-electron/${fileName} (desktop-max)`
      );
    }
  }

  console.log('[protect] Scrambling complete. Ready for portable .exe packaging.');
}

main();
