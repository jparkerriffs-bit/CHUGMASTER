'use strict';

const { app, BrowserWindow, Menu, protocol, session, systemPreferences } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_SCHEME = 'silencer-app';
const APP_HOST = 'studio';
const DIST_ROOT = path.resolve(__dirname, '..', 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

// Force maximum dedicated GPU acceleration & zero-throttle audio for the 3D studio .exe
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-webgl2-compute-context');
app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('use-angle', 'd3d11');
} else if (process.platform === 'darwin') {
  app.commandLine.appendSwitch('use-angle', 'metal');
}

// Register privileged secure custom scheme so /assets/aistudio/... IRs, AudioWorklet & getUserMedia work offline inside app.asar
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: false,
    },
  },
]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;

function resolveSafeDistFile(rawPathname) {
  let decoded = '/';
  try {
    decoded = decodeURIComponent(rawPathname || '/');
  } catch {
    decoded = '/';
  }
  const cleanRel = decoded.replace(/^\/+/, '');
  const candidate = path.resolve(DIST_ROOT, cleanRel || 'index.html');

  // Strict directory jail check (prevents path traversal)
  if (!candidate.startsWith(DIST_ROOT)) {
    return path.join(DIST_ROOT, 'index.html');
  }

  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }

  return path.join(DIST_ROOT, 'index.html');
}

function registerAppProtocol() {
  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const urlObj = new URL(request.url);
      const filePath = resolveSafeDistFile(urlObj.pathname);
      const ext = path.extname(filePath).toLowerCase();
      const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fs.promises.readFile(filePath);

      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(data.byteLength),
          'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

function createStudioWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    title: 'The Silencer Studio',
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#05070b',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  const wc = mainWindow.webContents;

  // Hard anti-inspection lockdown
  wc.on('devtools-opened', () => {
    wc.closeDevTools();
  });

  wc.on('context-menu', (event) => {
    event.preventDefault();
  });

  wc.on('before-input-event', (event, input) => {
    const key = (input.key || '').toLowerCase();
    const ctrlOrMeta = Boolean(input.control || input.meta);
    const isInspectShortcut =
      key === 'f12' ||
      (ctrlOrMeta && (input.shift || input.alt) && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) ||
      (ctrlOrMeta && (key === 'u' || key === 's' || key === 'p'));
    if (isInspectShortcut) {
      event.preventDefault();
    }
  });

  wc.setWindowOpenHandler(() => ({ action: 'deny' }));

  wc.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(`${APP_SCHEME}://${APP_HOST}`)) {
      event.preventDefault();
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(`${APP_SCHEME}://${APP_HOST}/`);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  // On macOS, explicitly request OS-level audio-input permission so live USB guitar interfaces work seamlessly
  if (process.platform === 'darwin' && typeof systemPreferences?.askForMediaAccess === 'function') {
    try {
      await systemPreferences.askForMediaAccess('microphone');
    } catch {
      // Ignore if OS denies or headless
    }
  }

  // Automatically allow live guitar audio interface capture & fullscreen inside our trusted app origin
  const defaultSession = session.defaultSession;
  defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const origin = webContents.getURL();
    const trusted = origin.startsWith(`${APP_SCHEME}://${APP_HOST}`);
    if (trusted && (permission === 'media' || permission === 'audioCapture' || permission === 'fullscreen')) {
      callback(true);
      return;
    }
    callback(false);
  });

  defaultSession.setPermissionCheckHandler((webContents, permission) => {
    const origin = webContents ? webContents.getURL() : '';
    const trusted = origin.startsWith(`${APP_SCHEME}://${APP_HOST}`);
    return trusted && (permission === 'media' || permission === 'audioCapture');
  });

  registerAppProtocol();
  createStudioWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
