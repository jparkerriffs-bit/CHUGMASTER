'use strict';

const { contextBridge } = require('electron');

// Minimal, immutable desktop capability bridge (no Node/fs/ipc exposure)
contextBridge.exposeInMainWorld('__SILENCER_DESKTOP__', Object.freeze({
  isDesktopExe: true,
  ultraGraphics: true,
  platform: process.platform,
}));

// Reinforce anti-inspection guards inside the renderer document
window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
}, { capture: true });

window.addEventListener('keydown', (event) => {
  const key = (event.key || '').toLowerCase();
  const ctrlOrMeta = event.ctrlKey || event.metaKey;
  if (
    key === 'f12' ||
    (ctrlOrMeta && (event.shiftKey || event.altKey) && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) ||
    (ctrlOrMeta && (key === 'u' || key === 's'))
  ) {
    event.preventDefault();
    event.stopPropagation();
  }
}, { capture: true });
