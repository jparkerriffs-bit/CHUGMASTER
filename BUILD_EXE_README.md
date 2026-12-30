# Building Protected Desktop Apps (Windows `.exe` & macOS `.dmg`) for Dropbox

This project is pre-configured with code scrambling, anti-inspection lockdown, ASAR binary packing, and ultra-high 3D studio graphics for both **Windows** and **macOS**.

## Windows (Portable `.exe`)
Run on a **Windows PC** in the unzipped project root folder (the folder containing `package.json`):
```bash
npm install
npm run dist:exe
```
Upload to Dropbox:
```
release/The-Silencer-Studio-Portable.exe
```

## macOS (Universal `.dmg` — Apple Silicon & Intel)
Run on a **Mac** in the unzipped project root folder (the folder containing `package.json`):
```bash
npm install
npm run dist:mac
```
Upload to Dropbox:
```
release/The-Silencer-Studio-Mac.dmg
```
> **Note for Mac recipients (unsigned app):** Because the `.dmg` is not notarized with an Apple Developer certificate unless you add signing credentials, Mac users opening it from Dropbox for the first time can **Right-click → Open** (or allow it once in *System Settings → Privacy & Security*).

## Protection & Graphics Included on Both Platforms
- **Zero Source Maps / Zero Source Files**: `src/`, `electron/`, `scripts/`, and `.map` files are excluded from the package.
- **JavaScript Scrambler (`scripts/obfuscate-dist.mjs`)**: RC4 encrypted string arrays, control-flow flattening, hexadecimal symbol mangling, console stripping, and `selfDefending` anti-beautify traps on both the frontend/AudioWorklet DSP bundle and the Electron runtime (`build-electron/`).
- **Desktop Lockdown (`electron/main.cjs` & `electron/preload.cjs`)**: DevTools disabled, menu bar removed, F12 / Ctrl+Shift+I / Cmd+Option+I / Ctrl+U / Cmd+U / right-click inspect blocked, external navigation blocked, and all assets served strictly inside `app.asar` via a private `silencer-app://` secure origin.
- **Ultra-High Graphics**: Hardware GPU acceleration (D3D11 on Windows, Metal on macOS), native Retina/4K scaling (up to 3× DPR), 4K soft shadows, twin spotlight shadows, dual stack softboxes, 2K cabinet & studio floor textures, full anisotropic filtering, and shader pre-warming.
- **Live Guitar Interface Audio**: Includes macOS `NSMicrophoneUsageDescription` & audio-input entitlements so USB guitar interfaces work out of the box.
