import * as THREE from 'three';
import type { CMoneyParams, PhDoomParams, TunerSnapshot, VitaminDParams } from '../../audio/types';
import phDoomChassisImg from '../../assets/images/ph_doom_cutout.png';
import vitaminDFaceplateImg from '../../assets/images/vitamin_d_no_mario_1798557653442.jpg';

export interface SharedPbrResources {
  maxAnisotropy: number;
  brushedBump: THREE.CanvasTexture;
  glowSpriteTex: THREE.CanvasTexture;
  chromeMat: THREE.MeshStandardMaterial;
  brushedAlumMat: THREE.MeshStandardMaterial;
  blackAnodizedMat: THREE.MeshStandardMaterial;
  darkPowderMat: THREE.MeshStandardMaterial;
  rubberMat: THREE.MeshStandardMaterial;
  rubberFootMat: THREE.MeshStandardMaterial;
  cableJacketMat: THREE.MeshStandardMaterial;
  cablePlugBodyMat: THREE.MeshStandardMaterial;
  screwMat: THREE.MeshStandardMaterial;
  velcroMat: THREE.MeshStandardMaterial;
  slotHoverMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/** Generate a subtle horizontal brushed-metal grayscale bump/roughness texture */
function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Fine brushed streaks
  for (let y = 0; y < size; y++) {
    const base = 115 + Math.floor(Math.sin(y * 1.7) * 8 + (Math.random() - 0.5) * 26);
    ctx.fillStyle = `rgb(${base},${base},${base})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 840; i++) {
    const y = Math.random() * size;
    const x = Math.random() * size;
    const w = 36 + Math.random() * 140;
    const v = 90 + Math.floor(Math.random() * 75);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, w, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Soft radial glow texture for crystal jewel stage bloom sprites */
function createGlowSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.78)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.06)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSharedPbrResources(renderer: THREE.WebGLRenderer): SharedPbrResources {
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const brushedBump = createBrushedMetalTexture(maxAnisotropy);
  const glowSpriteTex = createGlowSpriteTexture();

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.96,
    roughness: 0.16,
    envMapIntensity: 1.05,
  });

  const brushedAlumMat = new THREE.MeshStandardMaterial({
    color: 0xbcc6d2,
    metalness: 0.88,
    roughness: 0.32,
    bumpMap: brushedBump,
    bumpScale: 0.004,
    envMapIntensity: 0.85,
  });

  const blackAnodizedMat = new THREE.MeshStandardMaterial({
    color: 0x0e1015,
    metalness: 0.62,
    roughness: 0.38,
    bumpMap: brushedBump,
    bumpScale: 0.002,
    envMapIntensity: 0.5,
  });

  const darkPowderMat = new THREE.MeshStandardMaterial({
    color: 0x0f1116,
    metalness: 0.28,
    roughness: 0.64,
    bumpMap: brushedBump,
    bumpScale: 0.003,
    envMapIntensity: 0.28,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c0f,
    metalness: 0.02,
    roughness: 0.92,
    envMapIntensity: 0.15,
  });

  const rubberFootMat = new THREE.MeshStandardMaterial({
    color: 0x08090b,
    metalness: 0.02,
    roughness: 0.94,
    envMapIntensity: 0.12,
  });

  const cableJacketMat = new THREE.MeshStandardMaterial({
    color: 0x0e1014,
    metalness: 0.06,
    roughness: 0.68,
    envMapIntensity: 0.25,
  });

  const cablePlugBodyMat = new THREE.MeshStandardMaterial({
    color: 0xcfd8e3,
    metalness: 0.94,
    roughness: 0.18,
    envMapIntensity: 1.0,
  });

  const screwMat = new THREE.MeshStandardMaterial({
    color: 0xaab4c0,
    metalness: 0.92,
    roughness: 0.24,
    envMapIntensity: 0.95,
  });

  const velcroMat = new THREE.MeshStandardMaterial({
    color: 0x0c0e12,
    metalness: 0.04,
    roughness: 0.96,
    envMapIntensity: 0.12,
  });

  const slotHoverMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.35,
    roughness: 0.6,
  });

  return {
    maxAnisotropy,
    brushedBump,
    glowSpriteTex,
    chromeMat,
    brushedAlumMat,
    blackAnodizedMat,
    darkPowderMat,
    rubberMat,
    rubberFootMat,
    cableJacketMat,
    cablePlugBodyMat,
    screwMat,
    velcroMat,
    slotHoverMat,
    dispose: () => {
      brushedBump.dispose();
      glowSpriteTex.dispose();
      chromeMat.dispose();
      brushedAlumMat.dispose();
      blackAnodizedMat.dispose();
      darkPowderMat.dispose();
      rubberMat.dispose();
      rubberFootMat.dispose();
      cableJacketMat.dispose();
      cablePlugBodyMat.dispose();
      screwMat.dispose();
      velcroMat.dispose();
      slotHoverMat.dispose();
    },
  };
}

/** Safe helper to load an image URL and redraw a canvas texture when ready */
function loadImageSafe(url: string, onLoad: (img: HTMLImageElement) => void): void {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => onLoad(img);
  img.src = url;
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawKnobTickRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  steps = 11,
  lineWidth = 3.2
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const deg = -135 + t * 270 - 90;
    const rad = (deg * Math.PI) / 180;
    const major = i === 0 || i === steps - 1 || i === Math.floor(steps / 2);
    const r0 = radius;
    const r1 = radius + (major ? 14 : 9);
    ctx.lineWidth = major ? lineWidth * 1.25 : lineWidth;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
    ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/** 1. CMONEY TUNER FACEPLATE + LIVE GAME BOY DMG-01 LCD TEXTURE */
export function createCMoneyFaceplateTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 844;
  const ctx = canvas.getContext('2d')!;

  const renderBase = (bgImg?: HTMLImageElement) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (bgImg) {
      // Draw user's CMoney artwork cleanly with punchy saturation & contrast
      ctx.save();
      ctx.filter = 'contrast(1.18) saturate(1.28) brightness(0.92)';
      ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
      shade.addColorStop(0, 'rgba(8,10,18,0.34)');
      shade.addColorStop(0.55, 'rgba(8,10,18,0.16)');
      shade.addColorStop(1, 'rgba(5,7,12,0.52)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 512, 844);
      grad.addColorStop(0, '#3a4254');
      grad.addColorStop(0.5, '#1e2433');
      grad.addColorStop(1, '#121620');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 844);
    }

    // Brushed outer pinstripe border
    ctx.strokeStyle = 'rgba(226,232,240,0.42)';
    ctx.lineWidth = 6;
    drawRoundedRectPath(ctx, 18, 18, 476, 808, 28);
    ctx.stroke();

    // Game Boy DMG-01 gray bezel surround around recessed screen window
    drawRoundedRectPath(ctx, 42, 92, 428, 360, 20);
    ctx.fillStyle = '#4e5566';
    ctx.fill();
    ctx.strokeStyle = '#1b1f29';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Classic Nintendo magenta/navy double stripe at top of DMG bezel
    ctx.fillStyle = '#8b1d5a';
    ctx.fillRect(62, 110, 120, 5);
    ctx.fillStyle = '#243a7a';
    ctx.fillRect(62, 119, 120, 4);
    ctx.fillStyle = '#d1d5db';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DOT MATRIX TUNER', 284, 122);

    // Control badges below screen
    ctx.fillStyle = 'rgba(10,14,22,0.84)';
    drawRoundedRectPath(ctx, 56, 476, 178, 44, 10);
    ctx.fill();
    drawRoundedRectPath(ctx, 278, 476, 178, 44, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(155,188,15,0.55)';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, 56, 476, 178, 44, 10);
    ctx.stroke();
    drawRoundedRectPath(ctx, 278, 476, 178, 44, 10);
    ctx.stroke();

    ctx.fillStyle = '#d9f99d';
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MUTE', 145, 505);
    ctx.fillText('A4 CAL', 367, 505);

    // Lower nameplate
    ctx.fillStyle = 'rgba(8,10,16,0.82)';
    drawRoundedRectPath(ctx, 64, 548, 384, 62, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 32px system-ui, sans-serif';
    ctx.fillText('CMONEY TUNER', 256, 590);

    // BYPASS label beneath footswitch
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('TRUE BYPASS', 256, 804);
  };

  renderBase();
  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe('/assets/aistudio/image_d0d6193d_071a9356.jpg', (img) => {
    renderBase(img);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });
  return tex;
}

export interface DynamicLcdTexture {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  draw: (params: CMoneyParams, tuner: TunerSnapshot, audioRunning: boolean) => void;
}

export function createCMoneyLcdTexture(maxAnisotropy: number): DynamicLcdTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const texture = finalizeColorTexture(canvas, maxAnisotropy);

  const draw = (params: CMoneyParams, tuner: TunerSnapshot, audioRunning: boolean) => {
    const active = !params.bypassed;
    // Authentic Game Boy DMG-01 olive-green reflective LCD palette
    ctx.fillStyle = active ? '#9bbc0f' : '#6b7d1a';
    ctx.fillRect(0, 0, 512, 384);

    // Subtle olive vignette & inner LCD bevel shadow
    const vig = ctx.createRadialGradient(256, 180, 60, 256, 192, 320);
    vig.addColorStop(0, 'rgba(205,232,68,0.18)');
    vig.addColorStop(1, 'rgba(15,56,15,0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 384);

    // Pixel matrix grid lines
    ctx.strokeStyle = 'rgba(15,56,15,0.11)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 384);
      ctx.stroke();
    }
    for (let y = 0; y < 384; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Top banner bar: DONT BE OUTTA TUNE MAN
    ctx.fillStyle = '#0f380f';
    ctx.fillRect(16, 14, 480, 38);
    ctx.fillStyle = active ? '#9bbc0f' : '#73881d';
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DONT BE OUTTA TUNE MAN', 256, 40);

    // Status row
    ctx.fillStyle = '#0f380f';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`A4=${params.referenceHz}Hz`, 22, 78);
    ctx.textAlign = 'right';
    ctx.fillText(params.muted ? '[MUTE]' : '[THRU]', 490, 78);

    if (!active) {
      ctx.fillStyle = '#306230';
      ctx.font = 'bold 46px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('STANDBY', 256, 212);
      ctx.font = 'bold 20px monospace';
      ctx.fillText('STOMP TO ENGAGE', 256, 256);
    } else {
      const hasSig = audioRunning && tuner.signalActive && tuner.noteName && tuner.noteName !== '--';
      const noteText = hasSig ? `${tuner.noteName}${tuner.octave ?? ''}` : '--';

      // Big DMG pixel note readout
      ctx.fillStyle = '#0f380f';
      ctx.font = 'bold 124px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(noteText, 256, 206);

      // Tuning status / Hz readout
      ctx.font = 'bold 22px monospace';
      if (hasSig) {
        const centsSign = tuner.cents > 0 ? '+' : '';
        const statusStr = tuner.inTune
          ? '★ IN TUNE ★'
          : `${centsSign}${Math.round(tuner.cents)} CENTS`;
        ctx.fillText(statusStr, 256, 246);
        if (tuner.frequencyHz) {
          ctx.font = 'bold 17px monospace';
          ctx.fillStyle = '#306230';
          ctx.fillText(`${tuner.frequencyHz.toFixed(1)} Hz`, 256, 274);
        }
      } else {
        ctx.fillStyle = '#306230';
        ctx.fillText(audioRunning ? 'PLAY A STRING...' : 'START RIG AUDIO', 256, 248);
      }

      // 17-segment DMG dot-matrix cent meter bar
      const segCount = 17;
      const barLeft = 30;
      const barW = 452;
      const segGap = 4;
      const segW = (barW - segGap * (segCount - 1)) / segCount;
      const norm = hasSig ? Math.max(-1, Math.min(1, tuner.cents / 50)) : 0;
      const activeIdx = hasSig ? Math.round(((norm + 1) / 2) * (segCount - 1)) : -1;
      const centerIdx = Math.floor(segCount / 2);

      for (let i = 0; i < segCount; i++) {
        const sx = barLeft + i * (segW + segGap);
        const isCenter = i === centerIdx;
        const litSeg =
          activeIdx === i || (hasSig && tuner.inTune && Math.abs(i - centerIdx) <= 1);
        ctx.fillStyle = litSeg ? '#0f380f' : isCenter ? '#306230' : 'rgba(15,56,15,0.22)';
        ctx.fillRect(sx, isCenter ? 298 : 308, segW, isCenter ? 46 : 36);
      }

      ctx.fillStyle = '#0f380f';
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('b FLAT', 30, 368);
      ctx.textAlign = 'center';
      ctx.fillText('0', 256, 368);
      ctx.textAlign = 'right';
      ctx.fillText('SHARP #', 482, 368);
    }

    texture.needsUpdate = true;
  };

  return { canvas, ctx, texture, draw };
}

/** 2. DIMED 6-BAND EQ FACEPLATE (Distressed dark charcoal + dripping chrome logo + green scale) */
export function createDimeDFaceplateTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 844;
  const ctx = canvas.getContext('2d')!;

  const renderBase = (logoImg?: HTMLImageElement) => {
    // Deep distressed dark brushed charcoal metal
    const grad = ctx.createLinearGradient(0, 0, 512, 844);
    grad.addColorStop(0, '#16191d');
    grad.addColorStop(0.45, '#0d0f12');
    grad.addColorStop(1, '#07080a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 844);

    // Distressed scratch / grime marks for road-worn metal feel
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 844;
      const len = 10 + Math.random() * 65;
      const angle = (Math.random() - 0.5) * 0.4;
      ctx.strokeStyle =
        Math.random() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 1 + Math.random() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }

    // Worn edge bevel frame
    ctx.strokeStyle = 'rgba(132, 204, 22, 0.45)';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, 16, 16, 480, 812, 24);
    ctx.stroke();

    // User's dripping chrome DimeD logo banner near top
    if (logoImg) {
      ctx.save();
      drawRoundedRectPath(ctx, 26, 26, 460, 178, 14);
      ctx.clip();
      ctx.filter = 'contrast(1.22) saturate(1.32) brightness(0.92)';
      ctx.drawImage(logoImg, 26, 22, 460, 198);
      ctx.restore();
      ctx.strokeStyle = 'rgba(132, 204, 22, 0.58)';
      ctx.lineWidth = 2.5;
      drawRoundedRectPath(ctx, 26, 26, 460, 178, 14);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#84cc16';
      ctx.font = '900 58px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DimeD', 256, 134);
    }

    // Subtitle
    ctx.fillStyle = '#a3e635';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SIX BAND GRAPHIC EQ', 256, 228);

    // 6 EQ fader tracks & dB calibration lines
    const bands = ['100', '200', '400', '800', '1.6K', '3.2K'];
    const trackTop = 274;
    const trackBottom = 514;
    const trackMid = (trackTop + trackBottom) / 2;

    // Horizontal +18 / 0 / -18 guide rules
    ctx.strokeStyle = 'rgba(163,230,53,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(36, trackMid);
    ctx.lineTo(476, trackMid);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(226,232,240,0.22)';
    ctx.lineWidth = 1.5;
    for (const frac of [0, 0.25, 0.75, 1]) {
      const yy = trackTop + frac * (trackBottom - trackTop);
      ctx.beginPath();
      ctx.moveTo(46, yy);
      ctx.lineTo(466, yy);
      ctx.stroke();
    }

    ctx.fillStyle = '#bef264';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('+18', 12, trackTop + 5);
    ctx.fillText('0dB', 10, trackMid + 5);
    ctx.fillText('-18', 12, trackBottom + 5);

    for (let i = 0; i < 6; i++) {
      const cx = 76 + i * 72;
      // Recessed slot visual under 3D fader
      ctx.fillStyle = '#050608';
      drawRoundedRectPath(ctx, cx - 7, trackTop - 8, 14, trackBottom - trackTop + 16, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(132,204,22,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Frequency label
      ctx.fillStyle = '#e5e7eb';
      ctx.font = 'bold 19px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bands[i], cx, 556);
    }

    // Side jack silkscreen
    ctx.fillStyle = '#9ca3af';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('OUT', 26, 594);
    ctx.textAlign = 'right';
    ctx.fillText('IN', 486, 594);
  };

  renderBase();
  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe('/assets/aistudio/image_ad4edd43.png', (img) => {
    renderBase(img);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });
  return tex;
}

/** 3. PH. DOOM HARMONIZER FACEPLATE + DYNAMIC CYAN OLED */
export function createPhDoomFaceplateTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 838;
  const ctx = canvas.getContext('2d')!;

  const renderBase = (bgImg?: HTMLImageElement) => {
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (bgImg) {
      ctx.save();
      ctx.filter = 'contrast(1.25) saturate(1.22) brightness(0.86)';
      ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    } else {
      const g = ctx.createLinearGradient(0, 0, 1024, 838);
      g.addColorStop(0, '#1e2430');
      g.addColorStop(0.5, '#0e1118');
      g.addColorStop(1, '#181c26');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 838);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '900 58px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('Ph. DooM', 512, 480);
    }

    // Subtle dark backing disks behind where real 3D knobs/switches sit so 2D baked highlights don't double up
    const knobCenters = [
      { x: 1024 * 0.2974, y: 838 * 0.4248, label: 'MIX' },
      { x: 1024 * 0.5, y: 838 * 0.4279, label: 'TONE' },
      { x: 1024 * 0.6987, y: 838 * 0.4185, label: 'GLIDE' },
    ];
    for (const k of knobCenters) {
      ctx.fillStyle = 'rgba(7,9,14,0.82)';
      ctx.beginPath();
      ctx.arc(k.x, k.y, 70, 0, Math.PI * 2);
      ctx.fill();
      drawKnobTickRing(ctx, k.x, k.y, 72, 'rgba(186,230,253,0.72)', 11, 3);
      ctx.fillStyle = '#070a10';
      drawRoundedRectPath(ctx, k.x - 42, k.y + 78, 84, 28, 6);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(k.label, k.x, k.y + 99);
    }

    // Toggle labels
    const toggles = [
      { x: 1024 * 0.3654, y: 838 * 0.671, top: 'NAT', bot: 'HARM' },
      { x: 1024 * 0.502, y: 838 * 0.671, top: 'MAJ', bot: 'MIN' },
      { x: 1024 * 0.6449, y: 838 * 0.672, top: '+3RD', bot: '-6TH' },
    ];
    for (const t of toggles) {
      ctx.fillStyle = 'rgba(7,9,14,0.88)';
      drawRoundedRectPath(ctx, t.x - 40, t.y - 68, 80, 24, 5);
      ctx.fill();
      drawRoundedRectPath(ctx, t.x - 40, t.y + 44, 80, 24, 5);
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 17px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t.top, t.x, t.y - 50);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(t.bot, t.x, t.y + 62);
    }
  };

  renderBase();
  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe(phDoomChassisImg, (img) => {
    renderBase(img);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });
  return tex;
}

export interface DynamicPhDoomOled {
  texture: THREE.CanvasTexture;
  draw: (params: PhDoomParams) => void;
}

export function createPhDoomOledTexture(maxAnisotropy: number): DynamicPhDoomOled {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const texture = finalizeColorTexture(canvas, maxAnisotropy);

  const draw = (params: PhDoomParams) => {
    const isActive = !params.bypassed;
    ctx.fillStyle = '#03080f';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle OLED scanlines
    ctx.fillStyle = 'rgba(75,238,255,0.08)';
    for (let y = 0; y < 256; y += 6) {
      ctx.fillRect(0, y, 512, 2);
    }

    const keyScreenText =
      params.keyQuality === 'major'
        ? `${params.keyRoot} MAJOR`
        : params.scaleMode === 'harmonic'
          ? `${params.keyRoot} HARMONIC`
          : `${params.keyRoot} MINOR`;

    ctx.strokeStyle = isActive ? 'rgba(75,238,255,0.55)' : 'rgba(75,238,255,0.18)';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = isActive ? '#7ef9ff' : '#2a5f6c';
    ctx.font = `bold ${keyScreenText.length > 8 ? 62 : 76}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(keyScreenText, 256, 146);

    ctx.fillStyle = isActive ? '#38bdf8' : '#1f4452';
    ctx.font = 'bold 26px monospace';
    const sub = `${params.voicing.toUpperCase()}  ·  ${params.testRiffMode ? 'RIFF SYNTH' : 'LIVE RIG'}`;
    ctx.fillText(sub, 256, 206);

    texture.needsUpdate = true;
  };

  return { texture, draw };
}

/** 4. VITAMIN D (DR. MARIO Q-ENVELOPE FILTER) FACEPLATE */
export interface DynamicVitaminDFaceplate {
  texture: THREE.CanvasTexture;
  draw: (params: VitaminDParams) => void;
}

export function createVitaminDFaceplateTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): DynamicVitaminDFaceplate {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 872;
  const ctx = canvas.getContext('2d')!;
  let loadedArt: HTMLImageElement | null = null;
  let lastParams: VitaminDParams | null = null;

  const scaleX = 1024 / 620;
  const scaleY = 872 / 528;

  const draw = (params: VitaminDParams) => {
    lastParams = params;
    ctx.save();
    ctx.scale(scaleX, scaleY);

    // 16-bit SNES Dr. Mario clinical tile background (richer saturated hospital blue)
    ctx.fillStyle = '#8ecae6';
    ctx.fillRect(0, 0, 620, 528);
    for (let x = 0; x < 620; x += 36) {
      for (let y = 0; y < 528; y += 36) {
        ctx.fillStyle = '#bfe4f5';
        ctx.fillRect(x, y, 36, 2.4);
        ctx.fillRect(x, y, 2.4, 36);
        ctx.fillStyle = '#5e9ec0';
        ctx.fillRect(x, y + 33.8, 36, 2.2);
        ctx.fillRect(x + 33.8, y, 2.2, 36);
      }
    }

    // Dr. Mario pill bottle & virus art on lower-right
    if (loadedArt) {
      ctx.save();
      drawRoundedRectPath(ctx, 274, 248, 332, 266, 12);
      ctx.clip();
      ctx.filter = 'contrast(1.16) saturate(1.28) brightness(0.95)';
      ctx.drawImage(loadedArt, 265, 2, 352, 525);
      ctx.restore();
    }

    // Double arcade border (Navy + Red)
    ctx.strokeStyle = '#0e1e4a';
    ctx.lineWidth = 8;
    drawRoundedRectPath(ctx, 4, 4, 612, 520, 18);
    ctx.stroke();
    ctx.strokeStyle = '#d91e26';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, 10, 10, 600, 508, 14);
    ctx.stroke();

    // 4 knob dial tick rings & labels
    const knobXs = [94, 238, 382, 526];
    const knobLabels = ['MODE', 'PEAK', 'GAIN', 'OUT'];
    for (let i = 0; i < 4; i++) {
      const cx = knobXs[i];
      if (i > 0) {
        drawKnobTickRing(ctx, cx, 104, 46, '#0e1e4a', 11, 3.6);
      } else {
        // Mode stop arc
        const stops: Array<{ key: VitaminDParams['band']; lbl: string; x: number; y: number; bg: string }> = [
          { key: 'lp', lbl: 'LP', x: 35, y: 66, bg: '#e62429' },
          { key: 'bp', lbl: 'BP', x: 72, y: 45, bg: '#1d74e8' },
          { key: 'hp', lbl: 'HP', x: 112, y: 45, bg: '#f5b800' },
          { key: 'mix', lbl: 'MIX', x: 152, y: 66, bg: '#10b981' },
        ];
        for (const s of stops) {
          const active = params.band === s.key;
          ctx.fillStyle = active ? s.bg : '#ffffff';
          drawRoundedRectPath(ctx, s.x - 17, s.y - 11, 34, 22, 5);
          ctx.fill();
          ctx.strokeStyle = '#0e1e4a';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = active ? (s.key === 'hp' ? '#0e1e4a' : '#ffffff') : '#0e1e4a';
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(s.lbl, s.x, s.y + 4);
        }
      }

      ctx.fillStyle = '#0e1e4a';
      drawRoundedRectPath(ctx, cx - 40, 152, 80, 24, 6);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = i === 3 ? '#ffffff' : '#ffe047';
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(knobLabels[i], cx, 169);
    }

    // 4 toggle switch headers & active indicators
    const togDefs = [
      { cx: 94, title: 'RESPONSE', left: 'FAST', right: 'SLOW', isRight: params.response === 'slow' },
      { cx: 238, title: 'RANGE', left: 'LO', right: 'HI', isRight: params.range === 'hi' },
      { cx: 382, title: 'BOOST', left: 'OFF', right: 'ON', isRight: params.boost },
      { cx: 526, title: 'SWEEP', left: 'UP', right: 'DN', isRight: params.direction === 'down' },
    ];
    for (const t of togDefs) {
      ctx.fillStyle = !t.isRight ? '#1d74e8' : '#ffffff';
      drawRoundedRectPath(ctx, t.cx - 68, 194, 42, 22, 5);
      ctx.fill();
      ctx.strokeStyle = '#0e1e4a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = !t.isRight ? '#ffffff' : '#0e1e4a';
      ctx.font = 'bold 11.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t.left, t.cx - 47, 209);

      ctx.fillStyle = t.isRight ? '#e62429' : '#ffffff';
      drawRoundedRectPath(ctx, t.cx + 26, 194, 42, 22, 5);
      ctx.fill();
      ctx.strokeStyle = '#0e1e4a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = t.isRight ? '#ffffff' : '#0e1e4a';
      ctx.fillText(t.right, t.cx + 47, 209);

      ctx.fillStyle = '#0e1e4a';
      drawRoundedRectPath(ctx, t.cx - 46, 226, 92, 20, 5);
      ctx.fill();
      ctx.fillStyle = '#9be7ff';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(t.title, t.cx, 240);
    }

    // Giant Retro SNES Dr. Mario Arcade Banner on lower-left
    ctx.fillStyle = '#0c1a42';
    drawRoundedRectPath(ctx, 22, 274, 246, 94, 13);
    ctx.fill();
    ctx.strokeStyle = '#e62429';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#ffe047';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, 27, 279, 236, 84, 9);
    ctx.stroke();

    ctx.fillStyle = '#ffca28';
    ctx.font = '900 42px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Vitamin D', 145, 328);
    ctx.fillStyle = '#9be7ff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('Q-ENVELOPE FILTER +', 145, 352);

    // Decorative megavitamin capsules
    const drawCapsule = (x: number, y: number, rot: number, c1: string, c2: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = c1;
      drawRoundedRectPath(ctx, -26, -11, 28, 22, 10);
      ctx.fill();
      ctx.fillStyle = c2;
      drawRoundedRectPath(ctx, -2, -11, 28, 22, 10);
      ctx.fill();
      ctx.strokeStyle = '#0e1e4a';
      ctx.lineWidth = 3;
      drawRoundedRectPath(ctx, -26, -11, 52, 22, 11);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(0, 11);
      ctx.stroke();
      ctx.restore();
    };
    drawCapsule(72, 412, -0.45, '#e62429', '#1d74e8');
    drawCapsule(168, 408, 0.4, '#f5b800', '#e62429');
    drawCapsule(122, 474, -0.22, '#1d74e8', '#f5b800');

    // Top OVERLOAD badge
    ctx.fillStyle = '#0c1a42';
    drawRoundedRectPath(ctx, 368, 13, 112, 24, 6);
    ctx.fill();
    ctx.strokeStyle = '#ffe047';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11.5px monospace';
    ctx.fillText('OVERLOAD', 432, 29);

    ctx.restore();
    texture.needsUpdate = true;
  };

  const texture = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe(vitaminDFaceplateImg, (img) => {
    loadedArt = img;
    if (lastParams) {
      draw(lastParams);
      onAsyncUpdate();
    }
  });

  return { texture, draw };
}

/** 5. CHUGINN DISTORTION FACEPLATE (User's matte-black Celtic raven + full moon artwork) */
export function createChuginnFaceplateTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 844;
  const ctx = canvas.getContext('2d')!;

  const renderBase = (artImg?: HTMLImageElement) => {
    // Deep bluish-black matte powder coat
    const grad = ctx.createLinearGradient(0, 0, 0, 844);
    grad.addColorStop(0, '#070a10');
    grad.addColorStop(0.5, '#05070c');
    grad.addColorStop(1, '#030508');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 844);

    if (artImg) {
      // Crop cleanly inside the pedal borders of image_ac81af0c.png with high-contrast dark blacks & glowing silver raven
      const sx = artImg.width * 0.095;
      const sy = artImg.height * 0.055;
      const sw = artImg.width * 0.81;
      const sh = artImg.height * 0.89;
      ctx.save();
      ctx.filter = 'contrast(1.32) saturate(1.18) brightness(0.84)';
      ctx.drawImage(artImg, sx, sy, sw, sh, 0, 0, 512, 844);
      ctx.restore();

      // Cleanly mask the baked 2D top toggle & knob regions so our real 3D fluted knobs & top-center crystal jewel gleam cleanly
      ctx.fillStyle = '#07090e';
      ctx.fillRect(198, 22, 116, 178); // Clear old CLIP label/toggle area for our big red crystal jewel
      ctx.beginPath();
      ctx.arc(118, 134, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(394, 134, 62, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '900 54px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('CHUGINN', 256, 620);
    }

    // Crisp silver VOLUME & GAIN headers & tick arcs around our 3D fluted knobs
    drawKnobTickRing(ctx, 118, 134, 58, 'rgba(203,213,225,0.75)', 11, 2.8);
    drawKnobTickRing(ctx, 394, 134, 58, 'rgba(203,213,225,0.75)', 11, 2.8);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VOLUME', 118, 52);
    ctx.fillText('GAIN', 394, 52);
  };

  renderBase();
  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe('/assets/aistudio/image_ac81af0c.png', (img) => {
    renderBase(img);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });
  return tex;
}

/** 6. MISTRESS STEREO FLANGER / CHORUS (2-slot wide custom pirate pin-up graphic + neon MistresS nameplate) */
export function createElectricMistressFaceplateTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext('2d')!;

  const drawMistressNameplate = () => {
    // 1. Seamlessly erase "ELECTRO-HARMONIX" over dark charcoal background
    ctx.save();
    ctx.fillStyle = '#181b20';
    drawRoundedRectPath(ctx, 404, 360, 218, 40, 8);
    ctx.fill();
    ctx.restore();

    // 2. Cleanly replace "ELECTRIC MISTRESS" with a sleek dark-charcoal neon nameplate badge reading "MistresS"
    ctx.save();
    const px = 210;
    const py = 396;
    const pw = 604;
    const ph = 70;

    // Outer neon drop glow
    ctx.shadowColor = 'rgba(34, 211, 238, 0.55)';
    ctx.shadowBlur = 16;
    const plateGrad = ctx.createLinearGradient(px, py, px, py + ph);
    plateGrad.addColorStop(0, '#141820');
    plateGrad.addColorStop(0.5, '#0b0e14');
    plateGrad.addColorStop(1, '#141820');
    ctx.fillStyle = plateGrad;
    drawRoundedRectPath(ctx, px, py, pw, ph, 12);
    ctx.fill();

    // Dual neon border (cyan top / pink bottom accent)
    ctx.shadowBlur = 10;
    const borderGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
    borderGrad.addColorStop(0, '#22d3ee');
    borderGrad.addColorStop(0.5, '#e879f9');
    borderGrad.addColorStop(1, '#22d3ee');
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 3.5;
    drawRoundedRectPath(ctx, px, py, pw, ph, 12);
    ctx.stroke();

    // Inner subtle hairline frame
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, px + 5, py + 5, pw - 10, ph - 10, 8);
    ctx.stroke();

    // Stylized metallic-neon "MistresS" logotype
    ctx.font = 'italic 900 54px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Cyan-pink electric shadow
    ctx.fillStyle = 'rgba(236, 72, 153, 0.65)';
    ctx.fillText('MistresS', 514, py + ph / 2 + 3);
    ctx.fillStyle = 'rgba(6, 182, 212, 0.85)';
    ctx.fillText('MistresS', 510, py + ph / 2 + 1);

    const textGrad = ctx.createLinearGradient(0, py + 8, 0, py + ph - 8);
    textGrad.addColorStop(0, '#ffffff');
    textGrad.addColorStop(0.55, '#e0faff');
    textGrad.addColorStop(1, '#67e8f9');
    ctx.fillStyle = textGrad;
    ctx.fillText('MistresS', 512, py + ph / 2 + 1);
    ctx.restore();
  };

  const renderBase = (artImg?: HTMLImageElement) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (artImg) {
      ctx.save();
      ctx.filter = 'contrast(1.14) saturate(1.18) brightness(0.98)';
      ctx.drawImage(artImg, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      drawMistressNameplate();
    } else {
      // Fallback dark charcoal panel until graphic loads
      ctx.fillStyle = '#15181e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 6;
      drawRoundedRectPath(ctx, 20, 20, 984, 728, 22);
      ctx.stroke();

      const kXs = [213, 512, 809];
      const kLabels = ['RATE', 'FLANGER DEPTH', 'CHORUS DEPTH'];
      for (let i = 0; i < 3; i++) {
        drawKnobTickRing(ctx, kXs[i], 178, 80, '#67e8f9', 13, 4);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '900 24px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(kLabels[i], kXs[i], 298);
      }
      drawMistressNameplate();
      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 22px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('STEREO FLANGER · CHORUS', 512, 488);
    }
  };

  renderBase();
  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe('/assets/aistudio/image_ac4f8328.png', (img) => {
    renderBase(img);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });
  return tex;
}

/** 7. DIGITAL DELAY FACEPLATE (Glacier-white & cobalt boutique, LEVEL & TIME only, ZERO BOSS) */
export function createDigitalDelayFaceplateTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 844;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 844);
  grad.addColorStop(0, '#f4f7fb');
  grad.addColorStop(0.55, '#e2e8f0');
  grad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 844);

  // Cobalt racing stripes & boutique frame
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 8;
  drawRoundedRectPath(ctx, 20, 20, 472, 804, 24);
  ctx.stroke();

  // Top cobalt control plate
  ctx.fillStyle = '#0f2557';
  drawRoundedRectPath(ctx, 32, 34, 448, 300, 18);
  ctx.fill();

  drawKnobTickRing(ctx, 140, 198, 62, '#93c5fd', 11, 3.2);
  drawKnobTickRing(ctx, 372, 198, 62, '#93c5fd', 11, 3.2);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LEVEL', 140, 306);
  ctx.fillText('TIME', 372, 306);

  ctx.fillStyle = '#93c5fd';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('40ms', 300, 274);
  ctx.fillText('800ms', 444, 274);

  // Subtle geometric echo wave graphic
  ctx.strokeStyle = 'rgba(29, 78, 216, 0.25)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(256, 468, 48 + i * 28, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  ctx.fillStyle = '#0f2557';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText('DIGITAL', 256, 476);
  ctx.fillStyle = '#1d4ed8';
  ctx.font = '900 50px system-ui, sans-serif';
  ctx.fillText('DELAY', 256, 532);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('24-BIT STUDIO ECHO', 256, 570);

  ctx.fillStyle = '#0f2557';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('BYPASS', 256, 804);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/** 8. REVERB FACEPLATE (Anodized dark twilight-slate boutique, LEVEL & TIME only, ZERO BOSS) */
export function createReverbFaceplateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 844;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 844);
  grad.addColorStop(0, '#1c2436');
  grad.addColorStop(0.5, '#101624');
  grad.addColorStop(1, '#080c14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 844);

  // Subtle brushed anodized frame
  ctx.strokeStyle = 'rgba(148,163,184,0.45)';
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 20, 20, 472, 804, 24);
  ctx.stroke();

  // Concentric studio hall wave rings
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 3;
  for (let r = 56; r <= 196; r += 28) {
    ctx.beginPath();
    ctx.arc(256, 488, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawKnobTickRing(ctx, 140, 198, 62, '#cbd5e1', 11, 3.2);
  drawKnobTickRing(ctx, 372, 198, 62, '#cbd5e1', 11, 3.2);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '900 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LEVEL', 140, 306);
  ctx.fillText('TIME', 372, 306);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText('REVERB', 256, 504);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('AMBIENT HALL ENGINE', 256, 548);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('BYPASS', 256, 804);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/** Studio floor rug texture (loads user's Chuggo woven rug at ultra 2K resolution) */
export function createStudioRugTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const size = 2048;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const drawFallback = () => {
    const g = ctx.createRadialGradient(half, half, 160, half, half, 1400);
    g.addColorStop(0, '#2a221d');
    g.addColorStop(0.6, '#1a1512');
    g.addColorStop(1, '#0c0a09');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  };
  drawFallback();

  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe('/assets/aistudio/image_8511fde2_08c360b1.jpg', (img) => {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, size, size);
    ctx.restore();
    // Subtle dark edge vignette so floor seamlessly blends into dark studio backdrop
    const vig = ctx.createRadialGradient(half, half, 520, half, half, 1160);
    vig.addColorStop(0, 'rgba(0,0,0,0.0)');
    vig.addColorStop(0.72, 'rgba(5,7,11,0.38)');
    vig.addColorStop(1, 'rgba(5,7,11,0.92)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, size, size);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });

  return tex;
}

/** Graffiti pedalboard rail accent texture (loads user's custom neon-graffiti board art) */
export function createBoardGraffitiTexture(
  maxAnisotropy: number,
  onAsyncUpdate: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const drawFallback = () => {
    const g = ctx.createLinearGradient(0, 0, 1024, 512);
    g.addColorStop(0, '#1e222b');
    g.addColorStop(0.5, '#14171f');
    g.addColorStop(1, '#1c202a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
  };
  drawFallback();

  const tex = finalizeColorTexture(canvas, maxAnisotropy);
  loadImageSafe('/assets/aistudio/image_56cc31f9.png', (img) => {
    // Crop tightly to the board area measured in Pedalboard.tsx (x=102..1048, y=206..658 of 1152x864)
    ctx.drawImage(img, 102, 206, 947, 453, 0, 0, 1024, 512);
    tex.needsUpdate = true;
    onAsyncUpdate();
  });

  return tex;
}
