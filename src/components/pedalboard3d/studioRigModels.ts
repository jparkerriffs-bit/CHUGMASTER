import * as THREE from 'three';
import { CAB_SPEAKER_BY_ID } from '../../audio/cabXPattern';
import type {
  Amp4140Params,
  AmpChannelSettings,
  LewittLct240Params,
  ShureSm57Params,
  SlimeDParams,
} from '../../audio/types';
import cabinetOnlyFront from '../../assets/images/cabinet_only_front.png';
import ampHeadOnlyFront from '../../assets/images/amp_head_only_front.png';
import type { SharedPbrResources } from './materialsAndTextures';
import {
  BOARD_D,
  BOARD_WORLD_Z,
  CAB1_X,
  CAB2_X,
  CAB_CASTER_H,
  CAB_CENTER_Z,
  CAB_D,
  CAB_FRONT_Z,
  CAB_H,
  CAB_TOP_Y,
  CAB_W,
  HEAD_CENTER_X,
  HEAD_CENTER_Y,
  HEAD_CENTER_Z,
  HEAD_D,
  HEAD_FEET_H,
  HEAD_FRONT_Z,
  HEAD_H,
  HEAD_W,
  SLIMED_CENTER_X,
  SLIMED_CENTER_Y,
  SLIMED_CENTER_Z,
  SLIMED_D,
  SLIMED_FEET_H,
  SLIMED_FRONT_Z,
  SLIMED_H,
  SLIMED_W,
  type ActiveMicId,
  type HitTarget,
  type Pedalboard3DState,
} from './types';

// Exact inner white-piping 4x12 baffle bounds (matching CabinetRoom.tsx)
const BAFFLE_INSET_X = 0.048;
const BAFFLE_INSET_Y = 0.052;
const BAFFLE_W = CAB_W * (1 - BAFFLE_INSET_X * 2);
const BAFFLE_H = CAB_H * (1 - BAFFLE_INSET_Y * 2);
const BAFFLE_LEFT_X = -BAFFLE_W / 2;
const BAFFLE_TOP_Y = CAB_CASTER_H + CAB_H * (1 - BAFFLE_INSET_Y);

// Speaker cone constraints (identical math to CabinetRoom.tsx so audio DSP stays 100% identical)
export const SPEAKER_CONE_VISUAL_R = 0.205;
export const SPEAKER_MIC_MAX_R = 0.182;
export const SM57_SPEAKER = CAB_SPEAKER_BY_ID.tl; // Cabinet 2 (SlimeD) Top-Left Celestion V30
export const LCT440_SPEAKER = CAB_SPEAKER_BY_ID.tr; // Cabinet 1 (The Silencer) Top-Right Randall Jaguar

const HEAD_TUBE_GLOW_XS = [21.5, 36.2, 46.5, 57.5, 76.8] as const;
const HEAD_SHEEN_KNOB_XS = [24.63, 31.91, 39.27, 46.64] as const;
const HEAD_FIRE_KNOB_XS = [54.01, 61.51, 68.89, 76.3, 83.52] as const;
const HEAD_SHEEN_KEYS: ReadonlyArray<{ key: keyof AmpChannelSettings; label: string }> = [
  { key: 'low', label: 'The Silencer · SHEEN LOW' },
  { key: 'mid', label: 'The Silencer · SHEEN MID' },
  { key: 'high', label: 'The Silencer · SHEEN HIGH' },
  { key: 'volume', label: 'The Silencer · SHEEN VOL' },
];
const HEAD_FIRE_KEYS: ReadonlyArray<{ key: keyof AmpChannelSettings; label: string }> = [
  { key: 'gain', label: 'The Silencer · FIRE GAIN' },
  { key: 'low', label: 'The Silencer · FIRE LOW' },
  { key: 'mid', label: 'The Silencer · FIRE MID' },
  { key: 'high', label: 'The Silencer · FIRE HIGH' },
  { key: 'volume', label: 'The Silencer · FIRE VOL' },
];

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Exact same speaker cone clamping math used by CabinetRoom & audio engine */
export function clampInsideSpeakerCircle(
  posX: number,
  posY: number,
  centerX: number,
  centerY: number
): { posX: number; posY: number; axis: number } {
  const dx = posX - centerX;
  const dy = posY - centerY;
  const dist = Math.hypot(dx, dy);
  let nx = posX;
  let ny = posY;
  let clampedDist = dist;
  if (dist > SPEAKER_MIC_MAX_R && dist > 1e-6) {
    const scale = SPEAKER_MIC_MAX_R / dist;
    nx = centerX + dx * scale;
    ny = centerY + dy * scale;
    clampedDist = SPEAKER_MIC_MAX_R;
  }
  return {
    posX: Math.round(nx * 1000) / 1000,
    posY: Math.round(ny * 1000) / 1000,
    axis: Math.round(clamp(clampedDist / SPEAKER_MIC_MAX_R, 0, 1) * 100) / 100,
  };
}

/** Map AmpHead4140 percentage coordinates (1376x768 source, cropped 1314x440 at 34,48) to local Amp Head face X/Y */
function headPctToLocalX(pctX: number): number {
  const u = ((pctX / 100) * 1376 - 34) / 1314;
  return (u - 0.5) * HEAD_W;
}

function headPctToLocalY(pctY: number): number {
  const v = ((pctY / 100) * 768 - 48) / 440;
  return (0.5 - v) * HEAD_H;
}

/** Map normalized baffle (posX, posY) -> 3D world coordinates on a 4x12 cabinet centered at cabCenterX */
export function baffleNormToWorld(
  posX: number,
  posY: number,
  distanceNorm: number,
  out: THREE.Vector3,
  cabCenterX = CAB1_X
): THREE.Vector3 {
  const wx = cabCenterX + BAFFLE_LEFT_X + posX * BAFFLE_W;
  const wy = BAFFLE_TOP_Y - posY * BAFFLE_H;
  // 0.5" flush (0.34 units) -> 6.0" back (1.78 units)
  const wz = CAB_FRONT_Z + 0.34 + clamp(distanceNorm, 0, 1) * 1.44;
  return out.set(wx, wy, wz);
}

/** Convert 3D world X/Y on a cabinet's front plane back into normalized baffle coordinates */
export function worldToBaffleNorm(
  wx: number,
  wy: number,
  cabCenterX = CAB1_X
): { posX: number; posY: number } {
  return {
    posX: (wx - cabCenterX - BAFFLE_LEFT_X) / BAFFLE_W,
    posY: (BAFFLE_TOP_Y - wy) / BAFFLE_H,
  };
}

export const ROOM_MIN_DIST_FT = 2;
export const ROOM_MAX_DIST_FT = 24;
const ROOM_NEAR_Z = -1.75;
const ROOM_FAR_Z = 15.85; // 24 ft deep in the studio live room (well behind pedalboard to blend both cabs!)

/** Map LCT 240 PRO room mic distanceFt (2..24 ft) -> 3D studio floor Z coordinate */
export function roomDistFtToWorldZ(distanceFt: number): number {
  const t = clamp(
    (distanceFt - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT),
    0,
    1
  );
  return ROOM_NEAR_Z + t * (ROOM_FAR_Z - ROOM_NEAR_Z);
}

export function worldZToRoomDistFt(wz: number): number {
  const t = clamp((wz - ROOM_NEAR_Z) / (ROOM_FAR_Z - ROOM_NEAR_Z), 0, 1);
  return Math.round((ROOM_MIN_DIST_FT + t * (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 10) / 10;
}

/** Map room mic posY (0.15 = high overhead .. 0.85 = low floor) -> capsule Y in world units */
export function roomPosYToWorldY(posY: number): number {
  const heightNorm = clamp((0.85 - posY) / 0.7, 0, 1);
  return 2.15 + heightNorm * 6.45;
}

export function roomLateralToWorldX(lateral: number): number {
  return clamp(lateral, -1, 1) * 14.2;
}

class RigResourceBag {
  geos: THREE.BufferGeometry[] = [];
  mats: THREE.Material[] = [];
  texs: THREE.Texture[] = [];

  geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }
  mat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }
  tex<T extends THREE.Texture>(t: T): T {
    this.texs.push(t);
    return t;
  }
  dispose() {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
  }
}

function loadImageTexture(
  src: string,
  width: number,
  height: number,
  maxAnisotropy: number,
  onLoaded: () => void,
  contrastFilter?: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e1015';
  ctx.fillRect(0, 0, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (contrastFilter) ctx.filter = contrastFilter;
    ctx.drawImage(img, 0, 0, width, height);
    ctx.restore();
    tex.needsUpdate = true;
    onLoaded();
  };
  img.src = src;
  return tex;
}

/** Draw clean radial tick marks around a knob position on an amp faceplate */
function drawKnobDialTicks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  tickColor: string,
  accentColor?: string
): void {
  ctx.save();
  for (let i = 0; i <= 10; i++) {
    const deg = -225 + i * 27; // 7:30 o'clock (-225 deg) clockwise to 4:30 o'clock (+45 deg)
    const rad = (deg * Math.PI) / 180;
    const isMajor = i === 0 || i === 5 || i === 10;
    const r0 = innerR;
    const r1 = isMajor ? outerR + 5 : outerR;
    ctx.strokeStyle = isMajor && accentColor ? accentColor : tickColor;
    ctx.lineWidth = isMajor ? 3.5 : 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
    ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/** Fixed-size 2048x688 ultra-crisp faceplate for The Silencer (photorealistic chassis + razor-sharp readable labels & dial scales) */
function createSilencerFrontTexture(
  maxAnisotropy: number,
  onLoaded: () => void
): THREE.CanvasTexture {
  const W = 2048;
  const H = 688;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const uToPx = (pctX: number) => (((pctX / 100) * 1376 - 34) / 1314) * W;
  const vToPx = (pctY: number) => (((pctY / 100) * 768 - 48) / 440) * H;

  const paintCrispOverlay = () => {
    // 1. Clean matte anodized dark fascia band over the faint original text row so crisp labels pop with zero ghosting
    const stripTop = vToPx(49.2);
    const stripBot = vToPx(58.4);
    const bandGrad = ctx.createLinearGradient(0, stripTop, 0, stripBot);
    bandGrad.addColorStop(0, 'rgba(13, 15, 20, 0.94)');
    bandGrad.addColorStop(0.5, 'rgba(17, 20, 26, 0.96)');
    bandGrad.addColorStop(1, 'rgba(11, 13, 17, 0.94)');
    ctx.fillStyle = bandGrad;
    ctx.fillRect(W * 0.045, stripTop, W * 0.91, stripBot - stripTop);

    // Subtle upper & lower brushed chrome pinstripe framing the control deck
    ctx.fillStyle = 'rgba(203, 213, 225, 0.28)';
    ctx.fillRect(W * 0.045, vToPx(34.6), W * 0.91, 2.5);
    ctx.fillRect(W * 0.045, stripBot - 2, W * 0.91, 2);

    // 2. Bold metallic "THE SILENCER" nameplate badge centered cleanly along the top lip
    ctx.save();
    const badgeW = 360;
    const badgeH = 44;
    const bx = W * 0.5 - badgeW / 2;
    const by = 14;
    ctx.fillStyle = '#090b0f';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 28px "Arial Black", Impact, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('THE SILENCER', W * 0.5, by + badgeH * 0.52);
    ctx.restore();

    // 3. Channel Header Brackets (CH 1 · SHEEN in crisp emerald, CH 2 · FIRE in crisp red-amber)
    const headerY = vToPx(37.6);
    const drawChannelBracket = (x1: number, x2: number, title: string, color: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      const mid = (x1 + x2) * 0.5;
      ctx.beginPath();
      ctx.moveTo(x1, headerY + 12);
      ctx.lineTo(x1, headerY);
      ctx.lineTo(x2, headerY);
      ctx.lineTo(x2, headerY + 12);
      ctx.stroke();

      ctx.font = '800 22px system-ui, -apple-system, "Segoe UI", sans-serif';
      const tw = ctx.measureText(title).width + 26;
      ctx.fillStyle = '#0d1016';
      ctx.fillRect(mid - tw / 2, headerY - 14, tw, 28);
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, mid, headerY);
      ctx.restore();
    };

    drawChannelBracket(uToPx(22.2), uToPx(49.1), 'CH 1 · SHEEN', '#4ade80');
    drawChannelBracket(uToPx(51.6), uToPx(86.0), 'CH 2 · FIRE', '#f87171');

    // 4. Radial dial tick marks around every single knob
    const knobY = vToPx(46.12);
    for (const xPct of HEAD_SHEEN_KNOB_XS) {
      drawKnobDialTicks(ctx, uToPx(xPct), knobY, 44, 54, 'rgba(226,232,240,0.72)', '#4ade80');
    }
    for (const xPct of HEAD_FIRE_KNOB_XS) {
      drawKnobDialTicks(ctx, uToPx(xPct), knobY, 44, 54, 'rgba(226,232,240,0.72)', '#f87171');
    }
    drawKnobDialTicks(ctx, uToPx(91.45), vToPx(46.05), 44, 55, 'rgba(248,250,252,0.82)', '#38bdf8');

    // 5. Crisp high-contrast bright white control labels
    const labelY = vToPx(53.8);
    const drawCrispLabel = (text: string, x: number, y: number, size = 29, color = '#f8fafc') => {
      ctx.save();
      ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#05070a';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      ctx.restore();
    };

    drawCrispLabel('POWER', uToPx(9.45), labelY, 28, '#86efac');
    drawCrispLabel('CH', uToPx(16.6), labelY, 28, '#fbbf24');

    const sheenLabels = ['LOW', 'MID', 'HIGH', 'VOL'];
    HEAD_SHEEN_KNOB_XS.forEach((xPct, idx) => {
      drawCrispLabel(sheenLabels[idx], uToPx(xPct), labelY, 29, '#f1f5f9');
    });

    const fireLabels = ['GAIN', 'LOW', 'MID', 'HIGH', 'VOL'];
    HEAD_FIRE_KNOB_XS.forEach((xPct, idx) => {
      drawCrispLabel(fireLabels[idx], uToPx(xPct), labelY, 29, idx === 0 ? '#fca5a5' : '#f1f5f9');
    });

    drawCrispLabel('MASTER', uToPx(91.45), labelY, 28, '#ffffff');
  };

  ctx.fillStyle = '#0e1015';
  ctx.fillRect(0, 0, W, H);
  paintCrispOverlay();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'contrast(1.16) saturate(1.1) brightness(1.06)';
    ctx.drawImage(img, 0, 0, W, H);
    ctx.restore();
    paintCrispOverlay();
    tex.needsUpdate = true;
    onLoaded();
  };
  img.src = ampHeadOnlyFront;
  return tex;
}

/** Procedural black pebble tolex bump texture for authentic amp & cabinet wrap */
function createTolexBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 0.8 + Math.random() * 2.2;
    const shade =
      Math.random() > 0.45
        ? 165 + Math.floor(Math.random() * 70)
        : 35 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.65)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

/** Procedural matte-black acoustic foam wedge wall texture + matching bump */
function createAcousticFoamTextures(): { color: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const cColor = document.createElement('canvas');
  cColor.width = size;
  cColor.height = size;
  const ctxC = cColor.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const ctxB = cBump.getContext('2d')!;

  ctxC.fillStyle = '#0c0e13';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#303030';
  ctxB.fillRect(0, 0, size, size);

  const tiles = 4;
  const tileSize = size / tiles;
  const ribs = 6;

  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const horizontal = (tx + ty) % 2 === 0;
      const ox = tx * tileSize;
      const oy = ty * tileSize;
      const step = tileSize / ribs;

      for (let r = 0; r < ribs; r++) {
        if (horizontal) {
          const y0 = oy + r * step;
          const gradC = ctxC.createLinearGradient(ox, y0, ox, y0 + step);
          gradC.addColorStop(0.0, '#07080c');
          gradC.addColorStop(0.45, '#191d26');
          gradC.addColorStop(0.55, '#13161e');
          gradC.addColorStop(1.0, '#06070a');
          ctxC.fillStyle = gradC;
          ctxC.fillRect(ox + 1, y0, tileSize - 2, step);

          const gradB = ctxB.createLinearGradient(ox, y0, ox, y0 + step);
          gradB.addColorStop(0.0, '#141414');
          gradB.addColorStop(0.5, '#e8e8e8');
          gradB.addColorStop(1.0, '#141414');
          ctxB.fillStyle = gradB;
          ctxB.fillRect(ox + 1, y0, tileSize - 2, step);
        } else {
          const x0 = ox + r * step;
          const gradC = ctxC.createLinearGradient(x0, oy, x0 + step, oy);
          gradC.addColorStop(0.0, '#07080c');
          gradC.addColorStop(0.45, '#181c24');
          gradC.addColorStop(0.55, '#12151c');
          gradC.addColorStop(1.0, '#06070a');
          ctxC.fillStyle = gradC;
          ctxC.fillRect(x0, oy + 1, step, tileSize - 2);

          const gradB = ctxB.createLinearGradient(x0, oy, x0 + step, oy);
          gradB.addColorStop(0.0, '#141414');
          gradB.addColorStop(0.5, '#e8e8e8');
          gradB.addColorStop(1.0, '#141414');
          ctxB.fillStyle = gradB;
          ctxB.fillRect(x0, oy + 1, step, tileSize - 2);
        }
      }
      ctxC.strokeStyle = 'rgba(0,0,0,0.85)';
      ctxC.lineWidth = 2;
      ctxC.strokeRect(ox, oy, tileSize, tileSize);
    }
  }

  const color = new THREE.CanvasTexture(cColor);
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = THREE.RepeatWrapping;
  color.wrapT = THREE.RepeatWrapping;
  color.repeat.set(7, 2.8);

  const bump = new THREE.CanvasTexture(cBump);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(7, 2.8);

  return { color, bump };
}

// =========================================================================
// PROCEDURAL SLIMED (BLACK + DRIPPING TOXIC GREEN SLIME) TEXTURES
// =========================================================================

function drawSlimeDripBorder(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  drips: ReadonlyArray<{ x: number; w: number; len: number; drop?: number }>,
  bottomPuddles: ReadonlyArray<{ x: number; w: number; h: number }>
): void {
  // Top continuous oozing toxic slime wave with hanging bulbous tendrils
  ctx.save();
  const slimeGrad = ctx.createLinearGradient(0, 0, 0, H * 0.65);
  slimeGrad.addColorStop(0.0, '#bef264');
  slimeGrad.addColorStop(0.28, '#65e020');
  slimeGrad.addColorStop(0.7, '#22c55e');
  slimeGrad.addColorStop(1.0, '#15803d');

  ctx.shadowColor = 'rgba(57, 255, 20, 0.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = slimeGrad;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, 24);

  const sorted = [...drips].sort((a, b) => b.x - a.x);
  for (const d of sorted) {
    const rx = d.x + d.w * 0.5;
    const lx = d.x - d.w * 0.5;
    ctx.lineTo(rx + 18, 22);
    ctx.bezierCurveTo(rx + 4, 24, rx + 2, d.len * 0.52, d.x + d.w * 0.36, d.len - d.w * 0.45);
    ctx.arc(d.x, d.len - d.w * 0.45, d.w * 0.36, 0, Math.PI, false);
    ctx.bezierCurveTo(lx - 2, d.len * 0.52, lx - 4, 24, lx - 18, 22);
  }
  ctx.lineTo(0, 24);
  ctx.closePath();
  ctx.fill();

  // Detached falling slime teardrops + wet specular glints
  ctx.shadowBlur = 10;
  for (const d of drips) {
    if (d.drop) {
      const dy = d.len + d.drop;
      const r = Math.max(5, d.w * 0.24);
      ctx.fillStyle = '#84cc16';
      ctx.beginPath();
      ctx.arc(d.x, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(236, 253, 215, 0.85)';
      ctx.beginPath();
      ctx.arc(d.x - r * 0.32, dy - r * 0.28, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wet glossy highlight streak inside each drip bulb
    ctx.fillStyle = 'rgba(236, 253, 215, 0.72)';
    ctx.beginPath();
    ctx.ellipse(
      d.x - d.w * 0.13,
      d.len - d.w * 0.52,
      Math.max(2.2, d.w * 0.1),
      Math.max(5, d.w * 0.2),
      -0.18,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Bottom corner ooze pools
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#16a34a';
  for (const p of bottomPuddles) {
    ctx.beginPath();
    ctx.ellipse(p.x, H + 4, p.w * 0.5, p.h, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(190, 242, 100, 0.45)';
    ctx.beginPath();
    ctx.ellipse(p.x - p.w * 0.14, H - p.h * 0.35, p.w * 0.16, p.h * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16a34a';
  }
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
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

/** Fixed-size 2048x576 Ultra-Crisp Black + Dripping Toxic Green Slime Front Faceplate for SlimeD (zero Warhead/Dimebag) */
function createSlimeDFrontTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 2048;
  const H = 576;
  const sx = W / 1536;
  const sy = H / 430;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Deep jet-black satin anodized faceplate for maximum text contrast
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#101315');
  bgGrad.addColorStop(0.5, '#07090b');
  bgGrad.addColorStop(1, '#040608');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle brushed metal grain
  ctx.fillStyle = 'rgba(255,255,255,0.015)';
  for (let y = 0; y < H; y += 3) {
    ctx.fillRect(0, y, W, 1);
  }

  // Oozing radioactive toxic-green slime cleanly framing top gaps & edges (NEVER obscuring labels!)
  drawSlimeDripBorder(
    ctx,
    W,
    H,
    [
      { x: 58 * sx, w: 30, len: 74, drop: 20 },
      { x: 168 * sx, w: 34, len: 118, drop: 28 },
      { x: 450 * sx, w: 34, len: 136, drop: 30 },
      { x: 767 * sx, w: 38, len: 132, drop: 26 },
      { x: 1198 * sx, w: 30, len: 110, drop: 24 },
      { x: 1492 * sx, w: 30, len: 88, drop: 22 },
    ],
    [
      { x: 150 * sx, w: 190, h: 20 },
      { x: 768 * sx, w: 150, h: 16 },
      { x: 1430 * sx, w: 200, h: 22 },
    ]
  );

  // Crisp neon-lime perimeter pinstripe
  ctx.strokeStyle = 'rgba(132, 204, 22, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, W - 24, H - 24);

  // Ultra-legible high-contrast bold non-italic silkscreen label helper with pure-black outline
  const drawLabel = (
    text: string,
    px: number,
    py: number,
    size = 32,
    color = '#f0fdf4',
    align: CanvasTextAlign = 'center'
  ) => {
    const x = px * sx;
    const y = py * sy;
    ctx.save();
    ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", "Arial Black", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#030506';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  // --- SECTION 1: POWER ---
  drawLabel('POWER', 108, 222, 34, '#d9f99d');

  // --- SECTION 2: MANUAL BOX ---
  ctx.save();
  ctx.strokeStyle = '#65e020';
  ctx.lineWidth = 5;
  drawRoundedRectPath(ctx, 206 * sx, 44 * sy, 232 * sx, 344 * sy, 26);
  ctx.stroke();
  ctx.fillStyle = '#07090b';
  ctx.fillRect(248 * sx, 24 * sy, 148 * sx, 42 * sy);
  ctx.restore();
  drawLabel('MANUAL', 322, 44, 34, '#bef264');
  drawKnobDialTicks(ctx, 322 * sx, 232 * sy, 74, 88, 'rgba(217,249,157,0.75)', '#84cc16');
  drawLabel('MAX', 252, 362, 30, '#f0fdf4');
  drawLabel('MIN', 392, 362, 30, '#f0fdf4');

  // --- SECTION 3: SWEEP BOX ---
  ctx.save();
  ctx.strokeStyle = '#65e020';
  ctx.lineWidth = 5;
  drawRoundedRectPath(ctx, 460 * sx, 44 * sy, 290 * sx, 344 * sy, 26);
  ctx.stroke();
  ctx.fillStyle = '#07090b';
  ctx.fillRect(540 * sx, 24 * sy, 132 * sx, 42 * sy);
  ctx.restore();
  drawLabel('SWEEP', 606, 44, 34, '#bef264');
  drawLabel('FLANGER', 520, 114, 26, '#f0fdf4');
  drawLabel('DOUBLER', 692, 114, 26, '#f0fdf4');
  drawKnobDialTicks(ctx, 534 * sx, 232 * sy, 72, 86, 'rgba(217,249,157,0.75)', '#84cc16');
  drawKnobDialTicks(ctx, 676 * sx, 232 * sy, 72, 86, 'rgba(217,249,157,0.75)', '#84cc16');
  drawLabel('WIDTH', 534, 336, 26, '#bef264');
  drawLabel('0  %  100', 534, 368, 25, '#f0fdf4');
  drawLabel('SPEED', 676, 336, 26, '#bef264');
  drawLabel('0.1 Hz 20', 676, 368, 25, '#f0fdf4');

  // --- SECTION 4: MIX / INVERT / REGEN BOX ---
  ctx.save();
  ctx.strokeStyle = '#65e020';
  ctx.lineWidth = 5;
  drawRoundedRectPath(ctx, 784 * sx, 44 * sy, 400 * sx, 344 * sy, 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(984 * sx, 148 * sy);
  ctx.lineTo(984 * sx, 388 * sy);
  ctx.stroke();
  ctx.fillStyle = '#07090b';
  ctx.fillRect(834 * sx, 24 * sy, 88 * sx, 42 * sy);
  ctx.fillRect(928 * sx, 24 * sy, 116 * sx, 42 * sy);
  ctx.fillRect(1054 * sx, 24 * sy, 108 * sx, 42 * sy);
  ctx.restore();
  drawLabel('MIX', 878, 44, 34, '#bef264');
  drawLabel('INVERT', 986, 44, 34, '#bef264');
  drawLabel('REGEN', 1106, 44, 34, '#bef264');
  drawKnobDialTicks(ctx, 886 * sx, 232 * sy, 74, 88, 'rgba(217,249,157,0.75)', '#84cc16');
  drawKnobDialTicks(ctx, 1084 * sx, 232 * sy, 74, 88, 'rgba(217,249,157,0.75)', '#84cc16');
  drawLabel('DRY', 834, 366, 28, '#f0fdf4');
  drawLabel('DELAY', 934, 366, 28, '#f0fdf4');
  drawLabel('0    %    100', 1084, 366, 27, '#f0fdf4');

  // --- SECTION 5: WAVEFORM / ACTIVE / BYPASS COLUMN ---
  ctx.save();
  ctx.strokeStyle = '#d9f99d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(1212 * sx, 178 * sy);
  ctx.bezierCurveTo(1224 * sx, 148 * sy, 1236 * sx, 148 * sy, 1244 * sx, 178 * sy);
  ctx.bezierCurveTo(1252 * sx, 208 * sy, 1264 * sx, 208 * sy, 1276 * sx, 178 * sy);
  ctx.stroke();
  ctx.restore();
  drawLabel('ACTIVE', 1244, 282, 29, '#d9f99d');
  drawLabel('BYPASS', 1244, 376, 29, '#f0fdf4');

  // --- SECTION 6: FAR-RIGHT DRIPPING "SlimeD" LOGO + INPUT JACK ---
  ctx.save();
  ctx.font = 'italic 900 84px "Impact", "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lx = 1396 * sx;
  const ly = 104 * sy;
  const logoGrad = ctx.createLinearGradient(lx, ly - 50, lx, ly + 46);
  logoGrad.addColorStop(0, '#f7fee7');
  logoGrad.addColorStop(0.38, '#bef264');
  logoGrad.addColorStop(0.78, '#4ade80');
  logoGrad.addColorStop(1, '#16a34a');
  ctx.strokeStyle = '#030804';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.strokeText('SlimeD', lx, ly);
  ctx.fillStyle = logoGrad;
  ctx.fillText('SlimeD', lx, ly);

  // Crisp slime drips hanging off the "SlimeD" lettering
  ctx.fillStyle = '#84cc16';
  for (const [dx, dy, dh] of [
    [1326, 128, 22],
    [1370, 130, 30],
    [1414, 128, 18],
    [1456, 130, 26],
  ]) {
    ctx.beginPath();
    ctx.roundRect(dx * sx - 4.5, dy * sy, 9, dh * sy, 4.5);
    ctx.fill();
  }
  ctx.restore();

  drawLabel('40W POWER AMP', 1396, 174, 22, '#a3e635');
  drawLabel('INPUT', 1396, 372, 33, '#f0fdf4');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Fixed-size 2048x576 Ultra-Crisp Black + Green Slime Rear Panel Texture (matching reference layout, zero WARHEAD) */
function createSlimeDRearTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 2048;
  const H = 576;
  const sx = W / 1536;
  const sy = H / 430;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0f1214');
  bgGrad.addColorStop(1, '#050709');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  drawSlimeDripBorder(
    ctx,
    W,
    H,
    [
      { x: 64 * sx, w: 26, len: 68 },
      { x: 462 * sx, w: 30, len: 74 },
      { x: 944 * sx, w: 32, len: 84 },
      { x: 1478 * sx, w: 28, len: 66 },
    ],
    [{ x: 260 * sx, w: 180, h: 18 }]
  );

  const drawText = (text: string, px: number, py: number, size = 28, color = '#f0fdf4') => {
    const x = px * sx;
    const y = py * sy;
    ctx.save();
    ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#030506';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 4;
  for (const bx of [210, 412, 608, 804]) {
    drawRoundedRectPath(ctx, (bx - 34) * sx, 48 * sy, 68 * sx, 334 * sy, 20);
    ctx.stroke();
  }

  drawText('IN', 120, 108, 32, '#bef264');
  drawText('LINE', 210, 212, 22, '#f0fdf4');
  drawText('LVL', 210, 236, 22, '#f0fdf4');
  drawText('INST', 210, 324, 22, '#f0fdf4');
  drawText('LVL', 210, 348, 22, '#f0fdf4');

  drawText('DIRECT', 316, 94, 25, '#bef264');
  drawText('OUT', 316, 122, 25, '#bef264');

  drawText('KILL', 412, 212, 23, '#f0fdf4');
  drawText('DRY', 412, 238, 23, '#f0fdf4');

  drawText('REMOTE', 514, 94, 24, '#bef264');
  drawText('BYPASS', 514, 122, 24, '#bef264');

  drawText('V.C.', 608, 214, 24, '#f0fdf4');
  drawText('MIX', 608, 334, 24, '#f0fdf4');

  drawText('EXPR.', 710, 94, 24, '#bef264');
  drawText('PEDAL', 710, 122, 24, '#bef264');

  drawText('GND', 804, 240, 23, '#f0fdf4');
  drawText('LIFT', 804, 266, 23, '#f0fdf4');

  drawText('OUT', 902, 108, 32, '#bef264');

  // Boxed toxic-emerald POWER AMP panel
  ctx.save();
  ctx.fillStyle = '#062c1e';
  ctx.strokeStyle = '#65e020';
  ctx.lineWidth = 5;
  drawRoundedRectPath(ctx, 986 * sx, 48 * sy, 388 * sx, 336 * sy, 22);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawText('POWER', 1074, 86, 28, '#d9f99d');
  drawText('AMP', 1074, 116, 28, '#d9f99d');
  drawKnobDialTicks(ctx, 1074 * sx, 236 * sy, 72, 86, 'rgba(217,249,157,0.8)', '#bef264');
  drawText('LEVEL', 1074, 356, 28, '#ffffff');

  drawText('POWER', 1188, 194, 22, '#f0fdf4');
  drawText('AMP ON', 1188, 220, 22, '#f0fdf4');

  // High-voltage lightning warning triangle
  ctx.save();
  ctx.strokeStyle = '#d9f99d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(1188 * sx, 282 * sy);
  ctx.lineTo(1228 * sx, 354 * sy);
  ctx.lineTo(1148 * sx, 354 * sy);
  ctx.closePath();
  ctx.stroke();
  drawText('⚡', 1188, 332, 34, '#d9f99d');
  ctx.restore();

  drawText('SPEAKER', 1300, 86, 26, '#d9f99d');
  drawText('OUT', 1300, 116, 26, '#d9f99d');
  drawText('40W RMS', 1300, 356, 27, '#ffffff');

  drawText('24V DC 2A', 1456, 302, 22, '#f0fdf4');
  drawText('SlimeD', 120, 368, 36, '#bef264');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Fixed-size 1024x512 Matte Black + Dripping Toxic Green Slime Top/Side Chassis Texture */
function createSlimeDTopTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c0e10';
  ctx.fillRect(0, 0, W, H);

  // Subtle satin powder-coat speckle
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const v = 18 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Ventilation heat-sink slots across the rear half of the 40W power amp top cover
  ctx.fillStyle = '#040506';
  for (let i = 0; i < 16; i++) {
    const sx = 96 + i * 52;
    ctx.beginPath();
    ctx.roundRect(sx, 78, 26, 128, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Glossy radioactive slime splash puddles pooling toward the front edge (bottom of UV)
  ctx.save();
  ctx.shadowColor = 'rgba(74, 222, 128, 0.5)';
  ctx.shadowBlur = 18;
  const puddleGrad = ctx.createRadialGradient(512, 460, 30, 512, 460, 440);
  puddleGrad.addColorStop(0, '#bef264');
  puddleGrad.addColorStop(0.5, '#4ade80');
  puddleGrad.addColorStop(1, '#15803d');
  ctx.fillStyle = puddleGrad;

  const blobs: ReadonlyArray<[number, number, number, number]> = [
    [120, 488, 165, 68],
    [325, 496, 145, 58],
    [520, 480, 195, 78],
    [740, 494, 155, 62],
    [910, 486, 148, 66],
    [220, 382, 44, 32],
    [615, 366, 54, 36],
    [835, 398, 38, 28],
  ];
  for (const [bx, by, rx, ry] of blobs) {
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Specular highlights on slime puddles
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(236, 253, 215, 0.58)';
  for (const [bx, by, rx, ry] of blobs) {
    ctx.beginPath();
    ctx.ellipse(bx - rx * 0.2, by - ry * 0.2, rx * 0.26, ry * 0.2, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural speaker cone crosshair / guide texture for TL V30 & TR Jaguar */
function createSpeakerConeGuideTexture(hexColor: string, label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  const r = 232;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = hexColor === '#34d399' ? 'rgba(52, 211, 153, 0.10)' : 'rgba(245, 158, 11, 0.10)';
  ctx.fill();
  ctx.setLineDash([14, 10]);
  ctx.lineWidth = 6;
  ctx.strokeStyle = hexColor;
  ctx.stroke();

  // Dust cap ring
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = hexColor;
  ctx.stroke();

  // Crosshair ticks
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 28, cy);
  ctx.lineTo(cx + 28, cy);
  ctx.moveTo(cx, cy - 28);
  ctx.lineTo(cx, cy + 28);
  ctx.stroke();

  // Center dot
  ctx.globalAlpha = 1;
  ctx.fillStyle = hexColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();

  // Label along lower rim
  ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = hexColor;
  ctx.fillText(label, cx, cy + r - 26);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Floor gaffer-tape ruler texture (2 ft .. 24 ft) visible when positioning the Room Mic */
function createFloorDistanceMarksTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1536;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 1536);

  // Center acoustic twin-cab blend axis dashed line
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 18]);
  ctx.beginPath();
  ctx.moveTo(512, 36);
  ctx.lineTo(512, 1500);
  ctx.stroke();

  // Subtle left/right cabinet lane markers
  ctx.setLineDash([]);
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
  ctx.fillText('← CAB 1 · SILENCER', 240, 42);
  ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
  ctx.fillText('CENTER BLEND', 512, 42);
  ctx.fillStyle = 'rgba(132, 204, 22, 0.75)';
  ctx.fillText('CAB 2 · SLIMED →', 784, 42);

  const marks = [2, 4, 6, 8, 10, 14, 18, 22, 24];
  ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (const ft of marks) {
    const t = (ft - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT);
    const y = 76 + t * 1384;
    ctx.setLineDash([12, 14]);
    ctx.strokeStyle = ft >= 14 ? 'rgba(56, 189, 248, 0.62)' : 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = ft >= 14 ? 4.5 : 3.5;
    ctx.beginPath();
    ctx.moveTo(68, y);
    ctx.lineTo(956, y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
    ctx.fillRect(830, y - 22, 118, 42);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(830, y - 22, 118, 42);
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.fillText(`${ft} FT`, 889, y + 9);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Orient a cylinder/rod segment cleanly between two 3D points */
const _segDir = new THREE.Vector3();
const _segMid = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _segQuat = new THREE.Quaternion();

function alignRodBetween(
  mesh: THREE.Mesh,
  a: THREE.Vector3,
  b: THREE.Vector3,
  extendStart = 0,
  extendEnd = 0
): void {
  _segDir.subVectors(b, a);
  const len = _segDir.length();
  if (len < 1e-4) return;
  _segDir.divideScalar(len);

  const totalLen = len + extendStart + extendEnd;
  _segMid.copy(a).add(b).multiplyScalar(0.5);
  if (extendEnd !== extendStart) {
    _segMid.addScaledVector(_segDir, (extendEnd - extendStart) * 0.5);
  }
  mesh.position.copy(_segMid);
  _segQuat.setFromUnitVectors(_upAxis, _segDir);
  mesh.quaternion.copy(_segQuat);
  mesh.scale.set(1, totalLen, 1);
}

/** Build a 3-leg black studio boom tripod base */
function buildTripodBase(
  bag: RigResourceBag,
  standMat: THREE.Material,
  rubberMat: THREE.Material,
  spreadRadius: number,
  hubHeight: number
): THREE.Group {
  const group = new THREE.Group();
  const hubGeo = bag.geo(new THREE.CylinderGeometry(0.14, 0.17, 0.24, 16));
  const hub = new THREE.Mesh(hubGeo, standMat);
  hub.position.y = hubHeight;
  hub.castShadow = true;
  group.add(hub);

  const legGeo = bag.geo(new THREE.CylinderGeometry(0.055, 0.055, 1, 10));
  const footGeo = bag.geo(new THREE.CylinderGeometry(0.075, 0.085, 0.11, 10));

  const pA = new THREE.Vector3(0, hubHeight, 0);
  const pB = new THREE.Vector3();

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const fx = Math.cos(ang) * spreadRadius;
    const fz = Math.sin(ang) * spreadRadius;
    pB.set(fx, 0.05, fz);

    const leg = new THREE.Mesh(legGeo, standMat);
    alignRodBetween(leg, pA, pB);
    leg.castShadow = true;
    group.add(leg);

    const foot = new THREE.Mesh(footGeo, rubberMat);
    foot.position.set(fx, 0.055, fz);
    group.add(foot);
  }

  return group;
}

export interface StudioRigHandle {
  group: THREE.Group;
  controlMeshes: THREE.Object3D[];
  bodyMeshes: THREE.Object3D[];
  micMeshes: THREE.Object3D[];
  syncState: (
    state: Pedalboard3DState,
    activeMic: ActiveMicId,
    micModeActive: boolean,
    roomLateral: number
  ) => void;
  getMicWorldPosition: (micId: ActiveMicId, out: THREE.Vector3) => THREE.Vector3;
  getAmpWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getSlimeDWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getCabWorldPosition: (cabIndex: 1 | 2, out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export function createStudioRig(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): StudioRigHandle {
  const bag = new RigResourceBag();
  const group = new THREE.Group();
  const controlMeshes: THREE.Object3D[] = [];
  const bodyMeshes: THREE.Object3D[] = [];
  const micMeshes: THREE.Object3D[] = [];

  const tolexBump = bag.tex(createTolexBumpTexture());
  const foamTex = createAcousticFoamTextures();
  bag.tex(foamTex.color);
  bag.tex(foamTex.bump);

  const tolexMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x111318,
      roughness: 0.78,
      metalness: 0.08,
      bumpMap: tolexBump,
      bumpScale: 0.028,
      envMapIntensity: 0.25,
    })
  );

  const standSteelMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1f28,
      metalness: 0.78,
      roughness: 0.34,
      envMapIntensity: 0.7,
    })
  );

  const goldCapsuleMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0xe6b422,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.0,
    })
  );

  const sm57BodyMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4250,
      metalness: 0.68,
      roughness: 0.34,
      envMapIntensity: 0.75,
    })
  );

  const micGrilleMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x171a22,
      metalness: 0.62,
      roughness: 0.44,
      envMapIntensity: 0.55,
    })
  );

  const invisibleHitMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));

  // =========================================================================
  // 1. WIDE PADDED ACOUSTIC ISOLATION STUDIO ROOM ENCLOSURE (OPPOSITE-SIDE CABS)
  // =========================================================================
  const roomGroup = new THREE.Group();
  const outerFloorGeo = bag.geo(new THREE.PlaneGeometry(84, 84));
  outerFloorGeo.rotateX(-Math.PI / 2);
  const outerFloorMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x0a0c11,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.16,
    })
  );
  const outerFloor = new THREE.Mesh(outerFloorGeo, outerFloorMat);
  outerFloor.position.set(0, -0.025, 7);
  outerFloor.receiveShadow = true;
  roomGroup.add(outerFloor);

  const wallMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: foamTex.color,
      bumpMap: foamTex.bump,
      bumpScale: 0.14,
      roughness: 0.93,
      metalness: 0.03,
      envMapIntensity: 0.14,
    })
  );

  const backWall = new THREE.Mesh(bag.geo(new THREE.PlaneGeometry(56, 20)), wallMat);
  backWall.position.set(0, 9.6, -10.4);
  backWall.receiveShadow = true;
  roomGroup.add(backWall);

  const sideWallGeo = bag.geo(new THREE.PlaneGeometry(50, 20));
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-26.0, 9.6, 12.6);
  leftWall.rotation.y = Math.PI / 2;
  roomGroup.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(26.0, 9.6, 12.6);
  rightWall.rotation.y = -Math.PI / 2;
  roomGroup.add(rightWall);

  const baseboardMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x12141a,
      roughness: 0.65,
      metalness: 0.12,
      envMapIntensity: 0.2,
    })
  );
  const backTrim = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(56, 0.55, 0.22)), baseboardMat);
  backTrim.position.set(0, 0.275, -10.3);
  roomGroup.add(backTrim);

  // Center Studio Acoustic Isolation Gobo Divider (prevents acoustic bleed between Cab 1 & Cab 2)
  const goboGroup = new THREE.Group();
  goboGroup.position.set(0, 0, -5.2);
  const goboFrameMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x241c15,
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.25,
    })
  );
  const goboH = 8.4;
  const goboD = 5.6;
  const goboW = 0.36;
  const goboBaseY = 0.26;
  // Core padded acoustic foam absorber slab
  const goboCore = new THREE.Mesh(
    bag.geo(new THREE.BoxGeometry(goboW - 0.06, goboH - 0.36, goboD - 0.36)),
    wallMat
  );
  goboCore.position.y = goboBaseY + goboH / 2;
  goboCore.castShadow = true;
  goboCore.receiveShadow = true;
  goboGroup.add(goboCore);
  // Hardwood perimeter frame rails (top, bottom, front, back)
  const goboTopRail = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(goboW, 0.22, goboD)), goboFrameMat);
  goboTopRail.position.y = goboBaseY + goboH - 0.11;
  goboTopRail.castShadow = true;
  goboGroup.add(goboTopRail);
  const goboBotRail = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(goboW, 0.22, goboD)), goboFrameMat);
  goboBotRail.position.y = goboBaseY + 0.11;
  goboGroup.add(goboBotRail);
  for (const gz of [-goboD / 2 + 0.11, goboD / 2 - 0.11]) {
    const post = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(goboW, goboH, 0.22)), goboFrameMat);
    post.position.set(0, goboBaseY + goboH / 2, gz);
    post.castShadow = true;
    goboGroup.add(post);
  }
  // Weighted steel & rubber studio T-feet planted flush on floor (y = 0)
  const goboFootBarGeo = bag.geo(new THREE.BoxGeometry(1.75, 0.14, 0.32));
  const goboFootPadGeo = bag.geo(new THREE.BoxGeometry(0.28, 0.08, 0.34));
  for (const fz of [-goboD * 0.34, goboD * 0.34]) {
    const bar = new THREE.Mesh(goboFootBarGeo, shared.blackAnodizedMat);
    bar.position.set(0, 0.16, fz);
    bar.castShadow = true;
    goboGroup.add(bar);
    for (const fx of [-0.72, 0.72]) {
      const pad = new THREE.Mesh(goboFootPadGeo, shared.rubberMat);
      pad.position.set(fx, 0.04, fz);
      goboGroup.add(pad);
    }
  }
  roomGroup.add(goboGroup);

  // Overhead studio track lighting bar spanning both opposite-side stacks (4 warm track cans)
  const trussBar = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(36, 0.18, 0.24)), shared.blackAnodizedMat);
  trussBar.position.set(0, 14.8, -1.5);
  roomGroup.add(trussBar);

  const lampCanGeo = bag.geo(new THREE.CylinderGeometry(0.22, 0.28, 0.55, 16));
  const lampLensMat = bag.mat(new THREE.MeshBasicMaterial({ color: 0xfff3d4 }));
  for (const lx of [-15.2, -9.6, 9.6, 15.2]) {
    const can = new THREE.Mesh(lampCanGeo, shared.blackAnodizedMat);
    can.position.set(lx, 14.4, -1.5);
    can.rotation.x = 0.42;
    roomGroup.add(can);
    const lens = new THREE.Mesh(bag.geo(new THREE.CircleGeometry(0.2, 16)), lampLensMat);
    lens.position.set(lx, 14.16, -1.62);
    lens.rotation.x = Math.PI / 2 + 0.42;
    roomGroup.add(lens);
  }

  group.add(roomGroup);

  // =========================================================================
  // 2. TWIN IDENTICAL 4x12 GRIM REAPER SPEAKER CABINETS
  //    Cab 1 (Left, CAB1_X): Powered by The Silencer · Lewitt LCT 440 on TR Jaguar
  //    Cab 2 (Right, CAB2_X): Powered by SlimeD 40W · Shure SM57 on TL V30
  // =========================================================================
  const cabFrontTex = bag.tex(
    loadImageTexture(
      cabinetOnlyFront,
      2048,
      2048,
      shared.maxAnisotropy,
      onAsyncUpdate,
      'contrast(1.12) saturate(1.16) brightness(1.02)'
    )
  );
  const cabFrontMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: cabFrontTex,
      emissiveMap: cabFrontTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.16,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.18,
    })
  );

  const cabBodyGeo = bag.geo(new THREE.BoxGeometry(CAB_W, CAB_H, CAB_D));
  const cabFrontGeo = bag.geo(new THREE.PlaneGeometry(CAB_W, CAB_H));
  const cornerGeo = bag.geo(new THREE.BoxGeometry(0.42, 0.42, 0.42));
  const handleRecessGeo = bag.geo(new THREE.BoxGeometry(0.14, 1.35, 1.15));
  const handleBarGeo = bag.geo(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 12));
  handleBarGeo.rotateX(Math.PI / 2);
  const casterPlateGeo = bag.geo(new THREE.BoxGeometry(0.65, 0.08, 0.65));
  const casterWheelGeo = bag.geo(new THREE.CylinderGeometry(0.21, 0.21, 0.22, 16));
  casterWheelGeo.rotateZ(Math.PI / 2);

  const build4x12Cabinet = (cabX: number, cabIndex: 1 | 2, label: string): THREE.Group => {
    const cab = new THREE.Group();
    cab.position.set(cabX, 0, CAB_CENTER_Z);

    const body = new THREE.Mesh(cabBodyGeo, tolexMat);
    body.position.y = CAB_CASTER_H + CAB_H / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.hit = { kind: 'cabBody', cabIndex, label } satisfies HitTarget;
    bodyMeshes.push(body);
    cab.add(body);

    const front = new THREE.Mesh(cabFrontGeo, cabFrontMat);
    front.position.set(0, CAB_CASTER_H + CAB_H / 2, CAB_D / 2 + 0.018);
    front.receiveShadow = true;
    front.userData.hit = { kind: 'cabBody', cabIndex, label } satisfies HitTarget;
    bodyMeshes.push(front);
    cab.add(front);

    // Rear metal corner guards
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const c = new THREE.Mesh(cornerGeo, shared.blackAnodizedMat);
        c.position.set(
          sx * (CAB_W / 2 - 0.14),
          CAB_CASTER_H + CAB_H / 2 + sy * (CAB_H / 2 - 0.14),
          -(CAB_D / 2 - 0.14)
        );
        cab.add(c);
      }
    }

    // Side recessed carry handles
    for (const sx of [-1, 1]) {
      const rec = new THREE.Mesh(handleRecessGeo, shared.darkPowderMat);
      rec.position.set(sx * (CAB_W / 2 + 0.01), CAB_CASTER_H + CAB_H * 0.56, 0);
      cab.add(rec);
      const bar = new THREE.Mesh(handleBarGeo, shared.blackAnodizedMat);
      bar.position.set(sx * (CAB_W / 2 + 0.06), CAB_CASTER_H + CAB_H * 0.56, 0);
      cab.add(bar);
    }

    // 4 heavy studio rubber casters planted flush on y = 0
    for (const cx of [-CAB_W / 2 + 0.85, CAB_W / 2 - 0.85]) {
      for (const cz of [-CAB_D / 2 + 0.65, CAB_D / 2 - 0.65]) {
        const plate = new THREE.Mesh(casterPlateGeo, shared.blackAnodizedMat);
        plate.position.set(cx, CAB_CASTER_H - 0.04, cz);
        cab.add(plate);
        const wheel = new THREE.Mesh(casterWheelGeo, shared.rubberMat);
        wheel.position.set(cx, 0.21, cz);
        wheel.castShadow = true;
        cab.add(wheel);
      }
    }

    return cab;
  };

  const cab1Group = build4x12Cabinet(CAB1_X, 1, 'Cabinet 1 · The Silencer 4x12');
  const cab2Group = build4x12Cabinet(CAB2_X, 2, 'Cabinet 2 · SlimeD 4x12');

  // Speaker cone target guides: LCT 440 on Cab 1 TR Jaguar, SM57 on Cab 2 TL V30
  const coneDiam = BAFFLE_W * SPEAKER_CONE_VISUAL_R * 2;
  const coneGeo = bag.geo(new THREE.PlaneGeometry(coneDiam, coneDiam));
  const lct440GuideTex = bag.tex(createSpeakerConeGuideTexture('#f59e0b', 'CAB 1 · JAGUAR'));
  const sm57GuideTex = bag.tex(createSpeakerConeGuideTexture('#34d399', 'CAB 2 · V30'));

  const lct440ConeMat = bag.mat(
    new THREE.MeshBasicMaterial({
      map: lct440GuideTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const lct440ConeGuide = new THREE.Mesh(coneGeo, lct440ConeMat);
  lct440ConeGuide.position.set(
    BAFFLE_LEFT_X + LCT440_SPEAKER.x * BAFFLE_W,
    BAFFLE_TOP_Y - LCT440_SPEAKER.y * BAFFLE_H,
    CAB_D / 2 + 0.04
  );
  cab1Group.add(lct440ConeGuide);

  const sm57ConeMat = bag.mat(
    new THREE.MeshBasicMaterial({
      map: sm57GuideTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const sm57ConeGuide = new THREE.Mesh(coneGeo, sm57ConeMat);
  sm57ConeGuide.position.set(
    BAFFLE_LEFT_X + SM57_SPEAKER.x * BAFFLE_W,
    BAFFLE_TOP_Y - SM57_SPEAKER.y * BAFFLE_H,
    CAB_D / 2 + 0.04
  );
  cab2Group.add(sm57ConeGuide);

  group.add(cab1Group);
  group.add(cab2Group);

  // =========================================================================
  // 3. "THE SILENCER" TUBE AMPLIFIER HEAD (Sitting Squarely on Cabinet 1)
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(HEAD_CENTER_X, HEAD_CENTER_Y, HEAD_CENTER_Z);

  const headFootGeo = bag.geo(new THREE.CylinderGeometry(0.24, 0.28, HEAD_FEET_H, 14));
  for (const fx of [-HEAD_W / 2 + 0.7, HEAD_W / 2 - 0.7]) {
    for (const fz of [-HEAD_D / 2 + 0.55, HEAD_D / 2 - 0.55]) {
      const f = new THREE.Mesh(headFootGeo, shared.rubberFootMat);
      f.position.set(fx, -HEAD_H / 2 - HEAD_FEET_H / 2, fz);
      headGroup.add(f);
    }
  }

  const headShell = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(HEAD_W, HEAD_H, HEAD_D)), tolexMat);
  headShell.castShadow = true;
  headShell.receiveShadow = true;
  headShell.userData.hit = { kind: 'ampBody', label: 'The Silencer (Cab 1 Amp)' } satisfies HitTarget;
  bodyMeshes.push(headShell);
  headGroup.add(headShell);

  const topStrap = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(2.1, 0.14, 0.34)), shared.rubberMat);
  topStrap.position.set(0, HEAD_H / 2 + 0.11, 0);
  headGroup.add(topStrap);
  for (const sx of [-1.12, 1.12]) {
    const cap = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.28, 0.16, 0.42)), shared.chromeMat);
    cap.position.set(sx, HEAD_H / 2 + 0.08, 0);
    headGroup.add(cap);
  }

  const headCornerGeo = bag.geo(new THREE.BoxGeometry(0.34, 0.34, 0.34));
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const c = new THREE.Mesh(headCornerGeo, shared.blackAnodizedMat);
      c.position.set(
        sx * (HEAD_W / 2 - 0.1),
        sy * (HEAD_H / 2 - 0.1),
        -(HEAD_D / 2 - 0.1)
      );
      headGroup.add(c);
    }
  }

  const ampFrontTex = bag.tex(
    createSilencerFrontTexture(shared.maxAnisotropy, onAsyncUpdate)
  );
  const ampFrontMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: ampFrontTex,
      emissiveMap: ampFrontTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.22,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.14,
    })
  );
  const ampFront = new THREE.Mesh(bag.geo(new THREE.PlaneGeometry(HEAD_W, HEAD_H)), ampFrontMat);
  ampFront.position.set(0, 0, HEAD_D / 2 + 0.018);
  ampFront.userData.hit = { kind: 'ampBody', label: 'The Silencer (Cab 1 Amp)' } satisfies HitTarget;
  bodyMeshes.push(ampFront);
  headGroup.add(ampFront);

  // 5 warm-glowing vacuum tube filament halos
  const tubeHaloMats: THREE.SpriteMaterial[] = [];
  for (const xPct of HEAD_TUBE_GLOW_XS) {
    const spMat = bag.mat(
      new THREE.SpriteMaterial({
        map: shared.glowSpriteTex,
        color: 0xffa040,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    tubeHaloMats.push(spMat);
    const sp = new THREE.Sprite(spMat);
    sp.position.set(headPctToLocalX(xPct), headPctToLocalY(24.0), HEAD_D / 2 + 0.06);
    sp.scale.set(1.25, 0.72, 1);
    headGroup.add(sp);
  }

  // Interactive 3D Green POWER Rocker Switch
  const powerSwitchGroup = new THREE.Group();
  powerSwitchGroup.position.set(headPctToLocalX(9.45), headPctToLocalY(44.14), HEAD_D / 2 + 0.02);
  const powerBezel = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.42, 0.56, 0.08)), shared.blackAnodizedMat);
  powerSwitchGroup.add(powerBezel);
  const powerPaddleMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x2f8a52,
      emissive: 0x22c55e,
      emissiveIntensity: 0.85,
      roughness: 0.34,
      metalness: 0.1,
    })
  );
  const powerPaddle = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.28, 0.42, 0.14)), powerPaddleMat);
  powerPaddle.position.z = 0.05;
  powerPaddle.userData.hit = { kind: 'ampPower', label: 'The Silencer POWER' } satisfies HitTarget;
  controlMeshes.push(powerPaddle);
  powerSwitchGroup.add(powerPaddle);
  headGroup.add(powerSwitchGroup);

  // Live 3D Pilot Jewel LED
  const pilotLedPos = new THREE.Vector3(headPctToLocalX(16.6), headPctToLocalY(39.2), HEAD_D / 2 + 0.04);
  const pilotRing = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.085, 0.095, 0.05, 16)), shared.blackAnodizedMat);
  pilotRing.rotation.x = Math.PI / 2;
  pilotRing.position.copy(pilotLedPos);
  headGroup.add(pilotRing);
  const pilotDomeMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  const pilotDome = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.068, 16, 12)), pilotDomeMat);
  pilotDome.position.set(pilotLedPos.x, pilotLedPos.y, pilotLedPos.z + 0.025);
  headGroup.add(pilotDome);
  const pilotHaloMat = bag.mat(
    new THREE.SpriteMaterial({
      map: shared.glowSpriteTex,
      color: 0xef4444,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const pilotHalo = new THREE.Sprite(pilotHaloMat);
  pilotHalo.position.set(pilotLedPos.x, pilotLedPos.y, pilotLedPos.z + 0.08);
  pilotHalo.scale.set(0.46, 0.46, 1);
  headGroup.add(pilotHalo);

  // Interactive 3D CH Toggle Switch
  const chToggleGroup = new THREE.Group();
  chToggleGroup.position.set(headPctToLocalX(16.6), headPctToLocalY(46.12), HEAD_D / 2 + 0.02);
  const chNut = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 6)), shared.blackAnodizedMat);
  chNut.rotation.x = Math.PI / 2;
  chToggleGroup.add(chNut);
  const chBatPivot = new THREE.Group();
  chBatPivot.position.z = 0.03;
  const chBat = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.036, 0.024, 0.26, 12)), shared.blackAnodizedMat);
  chBat.rotation.x = Math.PI / 2;
  chBat.position.z = 0.12;
  chBatPivot.add(chBat);
  chToggleGroup.add(chBatPivot);
  const chHit = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.22, 10, 8)), invisibleHitMat);
  chHit.position.z = 0.1;
  chHit.userData.hit = { kind: 'ampChannel', label: 'The Silencer Channel (SHEEN / FIRE)' } satisfies HitTarget;
  controlMeshes.push(chHit);
  chToggleGroup.add(chHit);
  headGroup.add(chToggleGroup);

  // All 10 Interactive 3D Amp Head Knobs
  interface AmpKnobBinding {
    pivot: THREE.Group;
    channel: 1 | 2 | 'master';
    paramKey: 'gain' | 'low' | 'mid' | 'high' | 'volume' | 'masterVolume';
  }
  const ampKnobBindings: AmpKnobBinding[] = [];

  const knobSkirtGeo = bag.geo(new THREE.CylinderGeometry(0.155, 0.175, 0.15, 20));
  knobSkirtGeo.rotateX(Math.PI / 2);
  const knobPointerGeo = bag.geo(new THREE.BoxGeometry(0.038, 0.155, 0.055));
  const knobCapMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x16181f,
      roughness: 0.36,
      metalness: 0.28,
      envMapIntensity: 0.45,
    })
  );
  const knobLineMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      emissive: 0xffffff,
      emissiveIntensity: 0.18,
      roughness: 0.28,
    })
  );
  const ampKnobHitGeo = bag.geo(new THREE.CylinderGeometry(0.22, 0.22, 0.24, 12));
  ampKnobHitGeo.rotateX(Math.PI / 2);

  const addAmpKnob = (
    pctX: number,
    pctY: number,
    channel: 1 | 2 | 'master',
    paramKey: 'gain' | 'low' | 'mid' | 'high' | 'volume' | 'masterVolume',
    label: string,
    defaultVal: number
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(headPctToLocalX(pctX), headPctToLocalY(pctY), HEAD_D / 2 + 0.08);
    const body = new THREE.Mesh(knobSkirtGeo, knobCapMat);
    body.castShadow = true;
    pivot.add(body);
    const ptr = new THREE.Mesh(knobPointerGeo, knobLineMat);
    ptr.position.set(0, 0.06, 0.072);
    pivot.add(ptr);

    const hit = new THREE.Mesh(ampKnobHitGeo, invisibleHitMat);
    hit.userData.hit = {
      kind: 'ampKnob',
      channel,
      paramKey,
      label,
      defaultVal,
    } satisfies HitTarget;
    controlMeshes.push(hit);
    pivot.add(hit);
    headGroup.add(pivot);
    ampKnobBindings.push({ pivot, channel, paramKey });
  };

  HEAD_SHEEN_KNOB_XS.forEach((xPct, idx) => {
    addAmpKnob(xPct, 46.12, 1, HEAD_SHEEN_KEYS[idx].key, HEAD_SHEEN_KEYS[idx].label, 5.0);
  });
  HEAD_FIRE_KNOB_XS.forEach((xPct, idx) => {
    addAmpKnob(xPct, 46.12, 2, HEAD_FIRE_KEYS[idx].key, HEAD_FIRE_KEYS[idx].label, 5.0);
  });
  addAmpKnob(91.45, 46.05, 'master', 'masterVolume', 'The Silencer · MASTER', 7.0);

  group.add(headGroup);

  // =========================================================================
  // 4. "SlimeD" FLANGER/DOUBLER + 40W POWER AMP (Sitting Squarely on Cabinet 2)
  //    Black metal chassis with glossy dripping toxic green slime (zero Warhead/Dimebag)
  // =========================================================================
  const slimeDGroup = new THREE.Group();
  slimeDGroup.position.set(SLIMED_CENTER_X, SLIMED_CENTER_Y, SLIMED_CENTER_Z);

  // 4 chunky tapered rubber feet sitting flush on Cabinet 2 top surface (CAB_TOP_Y)
  const slimeFootGeo = bag.geo(new THREE.CylinderGeometry(0.24, 0.19, SLIMED_FEET_H, 16));
  for (const fx of [-SLIMED_W / 2 + 0.88, SLIMED_W / 2 - 0.88]) {
    for (const fz of [-SLIMED_D / 2 + 0.48, SLIMED_D / 2 - 0.48]) {
      const f = new THREE.Mesh(slimeFootGeo, shared.rubberFootMat);
      f.position.set(fx, -SLIMED_H / 2 - SLIMED_FEET_H / 2, fz);
      f.castShadow = true;
      slimeDGroup.add(f);
    }
  }

  // Procedural fixed-size Black + Green Slime textures
  const slimeFrontTex = bag.tex(createSlimeDFrontTexture(shared.maxAnisotropy));
  const slimeRearTex = bag.tex(createSlimeDRearTexture(shared.maxAnisotropy));
  const slimeTopTex = bag.tex(createSlimeDTopTexture(shared.maxAnisotropy));

  const slimeSideMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x0c0e11,
      roughness: 0.44,
      metalness: 0.56,
      envMapIntensity: 0.55,
    })
  );
  const slimeTopMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: slimeTopTex,
      roughness: 0.34,
      metalness: 0.42,
      envMapIntensity: 0.65,
    })
  );
  const slimeFrontMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: slimeFrontTex,
      emissiveMap: slimeFrontTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.2,
      roughness: 0.62,
      metalness: 0.14,
      envMapIntensity: 0.2,
    })
  );
  const slimeRearMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: slimeRearTex,
      emissiveMap: slimeRearTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.18,
      roughness: 0.62,
      metalness: 0.14,
      envMapIntensity: 0.2,
    })
  );

  // Main black metal desktop rack chassis (multi-material box: +x, -x, +y, -y, +z front, -z rear)
  const slimeChassis = new THREE.Mesh(
    bag.geo(new THREE.BoxGeometry(SLIMED_W, SLIMED_H, SLIMED_D)),
    [slimeSideMat, slimeSideMat, slimeTopMat, slimeSideMat, slimeFrontMat, slimeRearMat]
  );
  slimeChassis.castShadow = true;
  slimeChassis.receiveShadow = true;
  slimeChassis.userData.hit = { kind: 'slimeDBody', label: 'SlimeD · 40W Power Amp & Flanger/Doubler' } satisfies HitTarget;
  bodyMeshes.push(slimeChassis);
  slimeDGroup.add(slimeChassis);

  // Physical glossy 3D toxic green slime drips clinging to the top-front chassis lip!
  const glossySlimeMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0x65e020,
      emissive: 0x22c55e,
      emissiveIntensity: 0.38,
      roughness: 0.1,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.1,
    })
  );
  const dripSpec: ReadonlyArray<[number, number, number]> = [
    [-2.55, 0.24, 0.065],
    [-1.78, 0.19, 0.052],
    [-1.12, 0.31, 0.072],
    [-0.12, 0.29, 0.075],
    [0.92, 0.22, 0.058],
    [1.64, 0.28, 0.064],
    [2.32, 0.33, 0.076],
    [2.72, 0.21, 0.056],
  ];
  const dripBeadGeo = bag.geo(new THREE.SphereGeometry(1, 14, 10));
  const dripStemGeo = bag.geo(new THREE.CylinderGeometry(0.65, 0.85, 1, 12));
  for (const [dx, len, rad] of dripSpec) {
    // Ooze lip sitting across top-front bevel
    const lip = new THREE.Mesh(dripBeadGeo, glossySlimeMat);
    lip.scale.set(rad * 2.1, rad * 0.72, rad * 1.4);
    lip.position.set(dx, SLIMED_H / 2 - 0.01, SLIMED_D / 2 - 0.02);
    slimeDGroup.add(lip);

    // Hanging vertical slime tendril
    const stem = new THREE.Mesh(dripStemGeo, glossySlimeMat);
    stem.scale.set(rad * 0.78, len, rad * 0.62);
    stem.position.set(dx, SLIMED_H / 2 - len * 0.5, SLIMED_D / 2 + 0.015);
    slimeDGroup.add(stem);

    // Bulbous glossy drop at tip
    const drop = new THREE.Mesh(dripBeadGeo, glossySlimeMat);
    drop.scale.set(rad * 0.92, rad * 1.05, rad * 0.72);
    drop.position.set(dx, SLIMED_H / 2 - len, SLIMED_D / 2 + 0.022);
    slimeDGroup.add(drop);
  }

  // Helper to convert 1536x430 front texture coordinates -> local SlimeD front-panel coordinates
  const sdX = (px: number) => (px / 1536 - 0.5) * SLIMED_W;
  const sdY = (py: number) => (0.5 - py / 430) * SLIMED_H;
  const sdFrontZ = SLIMED_D / 2;

  // 6 Recessed Black Faceplate Screws (4 corners + top/bottom center, matching reference)
  const sdScrewGeo = bag.geo(new THREE.CylinderGeometry(0.052, 0.052, 0.032, 12));
  sdScrewGeo.rotateX(Math.PI / 2);
  for (const [sx, sy] of [
    [36, 40],
    [36, 390],
    [766, 40],
    [766, 390],
    [1500, 40],
    [1500, 390],
  ]) {
    const scr = new THREE.Mesh(sdScrewGeo, shared.blackAnodizedMat);
    scr.position.set(sdX(sx), sdY(sy), sdFrontZ + 0.014);
    slimeDGroup.add(scr);
  }

  // Translucent Square POWER Jewel Lamp (x=108, y=132)
  const sdPowerJewelMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9f99d,
      emissive: 0x4ade80,
      emissiveIntensity: 1.65,
      roughness: 0.16,
      transmission: 0.45,
      thickness: 0.18,
    })
  );
  const sdPowerJewel = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.24, 0.24, 0.13)), sdPowerJewelMat);
  sdPowerJewel.position.set(sdX(108), sdY(134), sdFrontZ + 0.06);
  slimeDGroup.add(sdPowerJewel);
  const sdPowerHaloMat = bag.mat(
    new THREE.SpriteMaterial({
      map: shared.glowSpriteTex,
      color: 0x4ade80,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sdPowerHalo = new THREE.Sprite(sdPowerHaloMat);
  sdPowerHalo.position.set(sdX(108), sdY(134), sdFrontZ + 0.15);
  sdPowerHalo.scale.set(0.62, 0.62, 1);
  slimeDGroup.add(sdPowerHalo);

  // Reusable Chrome Mini-Toggle Builder for SlimeD front switches
  const sdToggleNutGeo = bag.geo(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 6));
  sdToggleNutGeo.rotateX(Math.PI / 2);
  const sdToggleBatGeo = bag.geo(new THREE.CylinderGeometry(0.022, 0.015, 0.19, 10));
  sdToggleBatGeo.rotateX(Math.PI / 2);
  const sdToggleHitGeo = bag.geo(new THREE.SphereGeometry(0.16, 10, 8));

  const addSlimeDToggle = (
    px: number,
    py: number,
    toggleKey: 'powerOn' | 'mode' | 'invert' | 'waveform' | 'bypassed',
    label: string,
    horizontal = false
  ): THREE.Group => {
    const tGroup = new THREE.Group();
    tGroup.position.set(sdX(px), sdY(py), sdFrontZ + 0.016);
    const nut = new THREE.Mesh(sdToggleNutGeo, shared.chromeMat);
    tGroup.add(nut);
    const pivot = new THREE.Group();
    pivot.position.z = 0.022;
    const bat = new THREE.Mesh(sdToggleBatGeo, shared.chromeMat);
    bat.position.z = 0.092;
    pivot.add(bat);
    tGroup.add(pivot);

    const hit = new THREE.Mesh(sdToggleHitGeo, invisibleHitMat);
    hit.position.z = 0.08;
    hit.userData.hit = { kind: 'slimeDToggle', toggleKey, label } satisfies HitTarget;
    controlMeshes.push(hit);
    tGroup.add(hit);

    if (horizontal) {
      tGroup.userData.horizontal = true;
    }
    slimeDGroup.add(tGroup);
    return pivot;
  };

  const sdPowerTogglePivot = addSlimeDToggle(108, 302, 'powerOn', 'SlimeD POWER');
  const sdModeTogglePivot = addSlimeDToggle(606, 114, 'mode', 'SlimeD SWEEP (FLANGER / DOUBLER)', true);
  const sdInvertTogglePivot = addSlimeDToggle(986, 114, 'invert', 'SlimeD INVERT');
  const sdWaveTogglePivot = addSlimeDToggle(1244, 114, 'waveform', 'SlimeD WAVEFORM (SINE / TRI)');
  const sdBypassTogglePivot = addSlimeDToggle(1244, 326, 'bypassed', 'SlimeD FX BYPASS / ACTIVE');

  // 2 MANUAL LEDs + 1 ACTIVE Neon-Green LED
  const sdLedBezelGeo = bag.geo(new THREE.CylinderGeometry(0.048, 0.056, 0.03, 14));
  sdLedBezelGeo.rotateX(Math.PI / 2);
  const sdLedDomeGeo = bag.geo(new THREE.SphereGeometry(0.038, 12, 10));

  const createSdLed = (px: number, py: number, hexColor: number) => {
    const pos = new THREE.Vector3(sdX(px), sdY(py), sdFrontZ + 0.015);
    const bezel = new THREE.Mesh(sdLedBezelGeo, shared.blackAnodizedMat);
    bezel.position.copy(pos);
    slimeDGroup.add(bezel);
    const mat = bag.mat(
      new THREE.MeshStandardMaterial({
        color: hexColor,
        emissive: hexColor,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      })
    );
    const dome = new THREE.Mesh(sdLedDomeGeo, mat);
    dome.position.set(pos.x, pos.y, pos.z + 0.016);
    slimeDGroup.add(dome);
    const haloMat = bag.mat(
      new THREE.SpriteMaterial({
        map: shared.glowSpriteTex,
        color: hexColor,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(pos.x, pos.y, pos.z + 0.06);
    halo.scale.set(0.32, 0.32, 1);
    slimeDGroup.add(halo);
    return { mat, haloMat };
  };

  const sdManualLedL = createSdLed(258, 102, 0xef4444);
  const sdManualLedR = createSdLed(386, 102, 0x84cc16);
  const sdActiveLed = createSdLed(1244, 232, 0x39ff14);

  // 5 Interactive Front Black Fluted Knobs (with silver chamfer & crisp white indicator line)
  const sdKnobSkirtGeo = bag.geo(new THREE.CylinderGeometry(0.185, 0.215, 0.22, 24));
  sdKnobSkirtGeo.rotateX(Math.PI / 2);
  const sdKnobRimGeo = bag.geo(new THREE.TorusGeometry(0.178, 0.014, 8, 24));
  const sdKnobPtrGeo = bag.geo(new THREE.BoxGeometry(0.032, 0.145, 0.04));
  const sdKnobHitGeo = bag.geo(new THREE.CylinderGeometry(0.26, 0.26, 0.3, 12));
  sdKnobHitGeo.rotateX(Math.PI / 2);

  interface SlimeDKnobBinding {
    pivot: THREE.Group;
    paramKey: 'manual' | 'width' | 'speed' | 'mix' | 'regen' | 'powerAmpLevel';
    isRear?: boolean;
  }
  const slimeDKnobBindings: SlimeDKnobBinding[] = [];

  const addSlimeDKnob = (
    px: number,
    py: number,
    paramKey: 'manual' | 'width' | 'speed' | 'mix' | 'regen',
    label: string,
    defaultNorm: number
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(sdX(px), sdY(py), sdFrontZ + 0.11);
    const body = new THREE.Mesh(sdKnobSkirtGeo, knobCapMat);
    body.castShadow = true;
    pivot.add(body);
    const rim = new THREE.Mesh(sdKnobRimGeo, shared.chromeMat);
    rim.position.z = 0.105;
    pivot.add(rim);
    const ptr = new THREE.Mesh(sdKnobPtrGeo, knobLineMat);
    ptr.position.set(0, 0.075, 0.105);
    pivot.add(ptr);

    const hit = new THREE.Mesh(sdKnobHitGeo, invisibleHitMat);
    hit.userData.hit = { kind: 'slimeDKnob', paramKey, label, defaultNorm } satisfies HitTarget;
    controlMeshes.push(hit);
    pivot.add(hit);
    slimeDGroup.add(pivot);
    slimeDKnobBindings.push({ pivot, paramKey });
  };

  addSlimeDKnob(322, 232, 'manual', 'SlimeD · MANUAL', 0.42);
  addSlimeDKnob(534, 232, 'width', 'SlimeD · WIDTH', 0.45);
  addSlimeDKnob(676, 232, 'speed', 'SlimeD · SPEED', 0.25);
  addSlimeDKnob(886, 232, 'mix', 'SlimeD · MIX', 0.5);
  addSlimeDKnob(1084, 232, 'regen', 'SlimeD · REGEN', 0.3);

  // Far-Right Chrome 1/4" INPUT Hex Jack (x=1396, y=260)
  const sdJackNutGeo = bag.geo(new THREE.CylinderGeometry(0.145, 0.145, 0.075, 6));
  sdJackNutGeo.rotateX(Math.PI / 2);
  const sdJackRingGeo = bag.geo(new THREE.CylinderGeometry(0.175, 0.175, 0.032, 18));
  sdJackRingGeo.rotateX(Math.PI / 2);
  const sdJackHoleGeo = bag.geo(new THREE.CylinderGeometry(0.082, 0.082, 0.09, 14));
  sdJackHoleGeo.rotateX(Math.PI / 2);

  const buildQuarterInchJack = (x: number, y: number, z: number, facingRear = false) => {
    const jg = new THREE.Group();
    jg.position.set(x, y, z);
    if (facingRear) jg.rotation.y = Math.PI;
    const washer = new THREE.Mesh(sdJackRingGeo, shared.blackAnodizedMat);
    jg.add(washer);
    const nut = new THREE.Mesh(sdJackNutGeo, shared.chromeMat);
    nut.position.z = 0.038;
    jg.add(nut);
    const hole = new THREE.Mesh(sdJackHoleGeo, shared.rubberMat);
    hole.position.z = 0.042;
    jg.add(hole);
    slimeDGroup.add(jg);
  };

  buildQuarterInchJack(sdX(1396), sdY(260), sdFrontZ + 0.014, false);

  // --- REAR PANEL 3D HARDWARE (facing -Z, interactive 40W Power Amp Level & On button!) ---
  const sdRearX = (px: number) => (0.5 - px / 1536) * SLIMED_W; // mirrored X for -Z rear face
  const sdRearZ = -SLIMED_D / 2;

  // Rear 1/4" jacks (IN, DIRECT OUT, REMOTE BYPASS, EXPRESSION PEDAL, OUT, SPEAKER OUT 40W RMS)
  for (const jpx of [120, 316, 514, 710, 902, 1300]) {
    buildQuarterInchJack(sdRearX(jpx), sdY(236), sdRearZ - 0.014, true);
  }
  // Rear non-interactive black pushbuttons (LINE/INST, KILL DRY, V.C./MIX, GND LIFT)
  const rearBtnGeo = bag.geo(new THREE.CylinderGeometry(0.068, 0.072, 0.09, 14));
  rearBtnGeo.rotateX(Math.PI / 2);
  for (const bpx of [210, 412, 608, 804]) {
    const btn = new THREE.Mesh(rearBtnGeo, shared.rubberMat);
    btn.position.set(sdRearX(bpx), sdY(126), sdRearZ - 0.04);
    slimeDGroup.add(btn);
  }

  // Interactive Rear 40W POWER AMP LEVEL Knob (x=1074, y=236)
  const rearLevelPivot = new THREE.Group();
  rearLevelPivot.position.set(sdRearX(1074), sdY(236), sdRearZ - 0.11);
  rearLevelPivot.rotation.y = Math.PI;
  const rKnobBody = new THREE.Mesh(sdKnobSkirtGeo, knobCapMat);
  rearLevelPivot.add(rKnobBody);
  const rKnobRim = new THREE.Mesh(sdKnobRimGeo, shared.chromeMat);
  rKnobRim.position.z = 0.105;
  rearLevelPivot.add(rKnobRim);
  const rKnobPtr = new THREE.Mesh(sdKnobPtrGeo, knobLineMat);
  rKnobPtr.position.set(0, 0.075, 0.105);
  rearLevelPivot.add(rKnobPtr);
  const rKnobHit = new THREE.Mesh(sdKnobHitGeo, invisibleHitMat);
  rKnobHit.userData.hit = {
    kind: 'slimeDKnob',
    paramKey: 'powerAmpLevel',
    label: 'SlimeD · 40W POWER AMP LEVEL',
    defaultNorm: 0.85,
  } satisfies HitTarget;
  controlMeshes.push(rKnobHit);
  rearLevelPivot.add(rKnobHit);
  slimeDGroup.add(rearLevelPivot);
  slimeDKnobBindings.push({ pivot: rearLevelPivot, paramKey: 'powerAmpLevel', isRear: true });

  // Interactive Rear POWER AMP ON Pushbutton (x=1188, y=126)
  const rearPwrBtn = new THREE.Mesh(rearBtnGeo, shared.blackAnodizedMat);
  rearPwrBtn.position.set(sdRearX(1188), sdY(126), sdRearZ - 0.048);
  rearPwrBtn.userData.hit = {
    kind: 'slimeDToggle',
    toggleKey: 'powerAmpOn',
    label: 'SlimeD · 40W POWER AMP ON',
  } satisfies HitTarget;
  controlMeshes.push(rearPwrBtn);
  slimeDGroup.add(rearPwrBtn);

  group.add(slimeDGroup);

  // =========================================================================
  // 5. STUDIO RIG CABLES (The Silencer -> Cab 1, SlimeD 40W -> Cab 2, Board Looms)
  // =========================================================================
  // Speaker Cable 1: The Silencer -> Cabinet 1
  const spk1Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(HEAD_CENTER_X + 2.2, HEAD_CENTER_Y - 0.3, HEAD_CENTER_Z - HEAD_D / 2),
    new THREE.Vector3(HEAD_CENTER_X + 2.55, HEAD_CENTER_Y - 1.2, HEAD_CENTER_Z - HEAD_D / 2 - 0.52),
    new THREE.Vector3(CAB1_X + 1.8, CAB_TOP_Y - 1.6, CAB_CENTER_Z - CAB_D / 2 - 0.4),
    new THREE.Vector3(CAB1_X + 0.3, CAB_CASTER_H + CAB_H * 0.45, CAB_CENTER_Z - CAB_D / 2),
  ]);
  group.add(new THREE.Mesh(bag.geo(new THREE.TubeGeometry(spk1Curve, 22, 0.055, 8, false)), shared.cableJacketMat));

  // Speaker Cable 2: SlimeD Rear "SPEAKER OUT 40W RMS" -> Cabinet 2 Rear Input
  const spk2Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(SLIMED_CENTER_X + sdRearX(1300), SLIMED_CENTER_Y + sdY(236), SLIMED_CENTER_Z - SLIMED_D / 2 - 0.05),
    new THREE.Vector3(SLIMED_CENTER_X + sdRearX(1300) - 0.35, SLIMED_CENTER_Y - 0.85, CAB_CENTER_Z - CAB_D / 2 - 0.65),
    new THREE.Vector3(CAB2_X - 0.6, CAB_TOP_Y - 2.1, CAB_CENTER_Z - CAB_D / 2 - 0.48),
    new THREE.Vector3(CAB2_X, CAB_CASTER_H + CAB_H * 0.45, CAB_CENTER_Z - CAB_D / 2),
  ]);
  group.add(new THREE.Mesh(bag.geo(new THREE.TubeGeometry(spk2Curve, 22, 0.055, 8, false)), shared.cableJacketMat));

  // Interconnect Slave Cable: The Silencer Rear FX/Slave Out -> routed cleanly along back wall baseboard -> SlimeD Rear IN
  const slaveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(HEAD_CENTER_X + 3.4, HEAD_CENTER_Y - 0.25, HEAD_CENTER_Z - HEAD_D / 2),
    new THREE.Vector3(HEAD_CENTER_X + 3.8, 1.4, -9.2),
    new THREE.Vector3(HEAD_CENTER_X + 5.2, 0.08, -9.6),
    new THREE.Vector3(0.0, 0.08, -9.65),
    new THREE.Vector3(SLIMED_CENTER_X - 4.4, 0.08, -9.6),
    new THREE.Vector3(SLIMED_CENTER_X + sdRearX(120) - 0.6, 1.6, -9.1),
    new THREE.Vector3(SLIMED_CENTER_X + sdRearX(120), SLIMED_CENTER_Y + sdY(236), SLIMED_CENTER_Z - SLIMED_D / 2 - 0.05),
  ]);
  group.add(new THREE.Mesh(bag.geo(new THREE.TubeGeometry(slaveCurve, 44, 0.045, 8, false)), shared.cableJacketMat));

  // Pedalboard Floor Loom -> The Silencer (Cab 1 on Far Left)
  const loomCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.2, 0.16, BOARD_WORLD_Z - BOARD_D / 2),
    new THREE.Vector3(-8.8, 0.05, 0.2),
    new THREE.Vector3(CAB1_X - 4.6, 0.05, CAB_CENTER_Z - 0.2),
    new THREE.Vector3(CAB1_X - 3.6, 0.06, CAB_CENTER_Z - CAB_D / 2 - 0.5),
  ]);
  group.add(new THREE.Mesh(bag.geo(new THREE.TubeGeometry(loomCurve, 32, 0.048, 8, false)), shared.cableJacketMat));

  // =========================================================================
  // 6. THREE ARTICULATED 3D STUDIO MICROPHONES ON BOOM STANDS
  //    - Lewitt LCT 440 PURE -> Cabinet 1 (The Silencer · Left Bay) TR Randall Jaguar CFH
  //    - Shure SM57 -> Cabinet 2 (SlimeD · Right Bay) TL Celestion Vintage 30
  //    - Lewitt LCT 240 PRO -> Movable Studio Room Condenser
  // =========================================================================
  const unitRodGeo = bag.geo(new THREE.CylinderGeometry(0.045, 0.045, 1, 10));
  const thinRodGeo = bag.geo(new THREE.CylinderGeometry(0.032, 0.032, 1, 10));
  const clutchGeo = bag.geo(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 12));
  const counterGeo = bag.geo(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12));
  counterGeo.rotateX(Math.PI / 2);

  // Floor gaffer-tape guide overlay (fades in smoothly when Room Mic is active)
  const floorMarksTex = bag.tex(createFloorDistanceMarksTexture());
  const floorMarksMat = bag.mat(
    new THREE.MeshBasicMaterial({
      map: floorMarksTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const floorMarksPlane = new THREE.Mesh(bag.geo(new THREE.PlaneGeometry(28.6, 19.2)), floorMarksMat);
  floorMarksPlane.rotation.x = -Math.PI / 2;
  floorMarksPlane.position.set(0, 0.018, 7.05);
  group.add(floorMarksPlane);

  // --- 6A. SHURE SM57 (Cabinet 2 · Right Bay · SlimeD · TL Celestion Vintage 30) ---
  const sm57RigGroup = new THREE.Group();
  const sm57PolePos = new THREE.Vector3(CAB2_X - 3.45, 0, -1.95);
  const sm57Tripod = buildTripodBase(bag, standSteelMat, shared.rubberMat, 0.92, 0.42);
  sm57Tripod.position.copy(sm57PolePos);
  sm57RigGroup.add(sm57Tripod);

  const sm57Mast = new THREE.Mesh(unitRodGeo, standSteelMat);
  sm57Mast.castShadow = true;
  sm57RigGroup.add(sm57Mast);

  const sm57Clutch = new THREE.Mesh(clutchGeo, shared.blackAnodizedMat);
  sm57RigGroup.add(sm57Clutch);

  const sm57Boom = new THREE.Mesh(thinRodGeo, standSteelMat);
  sm57Boom.castShadow = true;
  sm57RigGroup.add(sm57Boom);

  const sm57MicGroup = new THREE.Group();
  const sm57Barrel = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.115, 0.085, 0.88, 18)), sm57BodyMat);
  sm57Barrel.rotation.x = Math.PI / 2;
  sm57Barrel.position.z = 0.46;
  sm57Barrel.castShadow = true;
  sm57MicGroup.add(sm57Barrel);

  const sm57Grille = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.128, 0.122, 0.24, 20)), micGrilleMat);
  sm57Grille.rotation.x = Math.PI / 2;
  sm57Grille.position.z = 0.06;
  sm57Grille.castShadow = true;
  sm57MicGroup.add(sm57Grille);

  const sm57Band = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.122, 0.122, 0.05, 18)), shared.chromeMat);
  sm57Band.rotation.x = Math.PI / 2;
  sm57Band.position.z = 0.2;
  sm57MicGroup.add(sm57Band);

  const sm57Clip = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.12, 0.032, 8, 16)), shared.rubberMat);
  sm57Clip.position.set(0, -0.04, 0.56);
  sm57MicGroup.add(sm57Clip);

  const sm57AccentMat = bag.mat(
    new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.0 })
  );
  const sm57Ring = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.24, 0.018, 8, 24)), sm57AccentMat);
  sm57Ring.position.z = 0.08;
  sm57MicGroup.add(sm57Ring);

  const sm57Hit = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.56, 12, 10)), invisibleHitMat);
  sm57Hit.position.set(0, 0, 0.35);
  sm57Hit.userData.hit = { kind: 'mic', micId: 'sm57', label: 'Shure SM57 (Cab 2 · V30)' } satisfies HitTarget;
  micMeshes.push(sm57Hit);
  sm57MicGroup.add(sm57Hit);

  sm57MicGroup.rotation.y = 0.22;
  sm57RigGroup.add(sm57MicGroup);
  group.add(sm57RigGroup);

  // --- 6B. LEWITT LCT 440 PURE (Cabinet 1 · Left Bay · The Silencer · TR Randall Jaguar CFH) ---
  const lct440RigGroup = new THREE.Group();
  const lct440PolePos = new THREE.Vector3(CAB1_X + 3.45, 0, -1.95);
  const lct440Tripod = buildTripodBase(bag, standSteelMat, shared.rubberMat, 0.92, 0.42);
  lct440Tripod.position.copy(lct440PolePos);
  lct440RigGroup.add(lct440Tripod);

  const lct440Mast = new THREE.Mesh(unitRodGeo, standSteelMat);
  lct440Mast.castShadow = true;
  lct440RigGroup.add(lct440Mast);

  const lct440Clutch = new THREE.Mesh(clutchGeo, shared.blackAnodizedMat);
  lct440RigGroup.add(lct440Clutch);

  const lct440Boom = new THREE.Mesh(thinRodGeo, standSteelMat);
  lct440Boom.castShadow = true;
  lct440RigGroup.add(lct440Boom);

  const lct440MicGroup = new THREE.Group();
  const lct440Body = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.32, 0.46, 0.2)), shared.blackAnodizedMat);
  lct440Body.position.set(0, -0.34, 0.14);
  lct440Body.castShadow = true;
  lct440MicGroup.add(lct440Body);

  const lct440Cage = new THREE.Mesh(
    bag.geo(new THREE.BoxGeometry(0.33, 0.36, 0.21)),
    bag.mat(
      new THREE.MeshStandardMaterial({
        color: 0x161920,
        metalness: 0.72,
        roughness: 0.38,
        transparent: true,
        opacity: 0.72,
      })
    )
  );
  lct440Cage.position.set(0, 0.05, 0.14);
  lct440Cage.castShadow = true;
  lct440MicGroup.add(lct440Cage);

  const lct440Capsule = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 20)), goldCapsuleMat);
  lct440Capsule.rotation.x = Math.PI / 2;
  lct440Capsule.position.set(0, 0.05, 0.14);
  lct440MicGroup.add(lct440Capsule);

  const lct440Shock = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.24, 0.028, 8, 20)), shared.darkPowderMat);
  lct440Shock.rotation.x = Math.PI / 2;
  lct440Shock.position.set(0, -0.46, 0.14);
  lct440MicGroup.add(lct440Shock);

  const lct440AccentMat = bag.mat(
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.0 })
  );
  const lct440Ring = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.3, 0.018, 8, 24)), lct440AccentMat);
  lct440Ring.position.set(0, 0.04, 0.14);
  lct440MicGroup.add(lct440Ring);

  const lct440Hit = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.58, 12, 10)), invisibleHitMat);
  lct440Hit.position.set(0, -0.12, 0.14);
  lct440Hit.userData.hit = { kind: 'mic', micId: 'lct440', label: 'Lewitt LCT 440 PURE (Cab 1 · Jaguar)' } satisfies HitTarget;
  micMeshes.push(lct440Hit);
  lct440MicGroup.add(lct440Hit);

  lct440MicGroup.rotation.y = -0.14;
  lct440RigGroup.add(lct440MicGroup);
  group.add(lct440RigGroup);

  // --- 6C. LEWITT LCT 240 PRO (Movable Tall Studio Room Mic Tripod Stand) ---
  const lct240RigGroup = new THREE.Group();
  const lct240Tripod = buildTripodBase(bag, standSteelMat, shared.rubberMat, 1.15, 0.5);
  lct240RigGroup.add(lct240Tripod);

  const lct240Mast = new THREE.Mesh(unitRodGeo, standSteelMat);
  lct240Mast.castShadow = true;
  lct240RigGroup.add(lct240Mast);

  const lct240Clutch = new THREE.Mesh(clutchGeo, shared.blackAnodizedMat);
  lct240RigGroup.add(lct240Clutch);

  const lct240Boom = new THREE.Mesh(thinRodGeo, standSteelMat);
  lct240Boom.castShadow = true;
  lct240RigGroup.add(lct240Boom);

  const lct240Counter = new THREE.Mesh(counterGeo, shared.rubberMat);
  lct240RigGroup.add(lct240Counter);

  const lct240MicGroup = new THREE.Group();
  const lct240Body = new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.28, 0.44, 0.18)), shared.blackAnodizedMat);
  lct240Body.position.set(0, -0.28, 0);
  lct240Body.castShadow = true;
  lct240MicGroup.add(lct240Body);

  const lct240Cage = new THREE.Mesh(
    bag.geo(new THREE.BoxGeometry(0.29, 0.34, 0.19)),
    bag.mat(
      new THREE.MeshStandardMaterial({
        color: 0x1a1e28,
        metalness: 0.72,
        roughness: 0.36,
        transparent: true,
        opacity: 0.74,
      })
    )
  );
  lct240Cage.position.set(0, 0.08, 0);
  lct240MicGroup.add(lct240Cage);

  const lct240Capsule = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 18)), goldCapsuleMat);
  lct240Capsule.rotation.x = Math.PI / 2;
  lct240Capsule.position.set(0, 0.08, 0);
  lct240MicGroup.add(lct240Capsule);

  const lct240Shock = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.21, 0.024, 8, 18)), shared.darkPowderMat);
  lct240Shock.rotation.x = Math.PI / 2;
  lct240Shock.position.set(0, -0.38, 0);
  lct240MicGroup.add(lct240Shock);

  const lct240AccentMat = bag.mat(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.0 })
  );
  const lct240Ring = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.28, 0.018, 8, 24)), lct240AccentMat);
  lct240Ring.position.set(0, 0.06, 0);
  lct240MicGroup.add(lct240Ring);

  const lct240FloorRing = new THREE.Mesh(bag.geo(new THREE.RingGeometry(1.12, 1.24, 32)), lct240AccentMat);
  lct240FloorRing.rotation.x = -Math.PI / 2;
  lct240FloorRing.position.y = 0.022;
  lct240RigGroup.add(lct240FloorRing);

  const lct240HitHead = new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.62, 12, 10)), invisibleHitMat);
  lct240HitHead.position.set(0, -0.05, 0);
  lct240HitHead.userData.hit = { kind: 'mic', micId: 'lct240', label: 'Lewitt LCT 240 PRO (Room Mic)' } satisfies HitTarget;
  micMeshes.push(lct240HitHead);
  lct240MicGroup.add(lct240HitHead);

  const lct240HitBase = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.75, 1.15, 2.2, 12)), invisibleHitMat);
  lct240HitBase.position.y = 1.1;
  lct240HitBase.userData.hit = { kind: 'mic', micId: 'lct240', label: 'Lewitt LCT 240 PRO (Room Mic)' } satisfies HitTarget;
  micMeshes.push(lct240HitBase);
  lct240RigGroup.add(lct240HitBase);

  lct240RigGroup.add(lct240MicGroup);
  group.add(lct240RigGroup);

  // Reusable vectors for zero-GC kinematics updates
  const _sm57Pos = new THREE.Vector3();
  const _lct440Pos = new THREE.Vector3();
  const _lct240Pos = new THREE.Vector3();
  const _tmpA = new THREE.Vector3();
  const _tmpB = new THREE.Vector3();

  const syncAmpHead = (amp: Amp4140Params) => {
    const on = amp.powerOn;
    const fire = on && amp.activeChannel === 2;

    powerPaddle.rotation.x = on ? -0.18 : 0.22;
    powerPaddleMat.color.setHex(on ? 0x34a862 : 0x163824);
    powerPaddleMat.emissiveIntensity = on ? 0.95 : 0.04;

    if (!on) {
      pilotDomeMat.color.setHex(0x2a0f12);
      pilotDomeMat.emissiveIntensity = 0;
      pilotHaloMat.opacity = 0;
    } else if (fire) {
      pilotDomeMat.color.setHex(0xf87171);
      pilotDomeMat.emissive.setHex(0xef4444);
      pilotDomeMat.emissiveIntensity = 1.85;
      pilotHaloMat.color.setHex(0xef4444);
      pilotHaloMat.opacity = 0.78;
    } else {
      pilotDomeMat.color.setHex(0x4ade80);
      pilotDomeMat.emissive.setHex(0x22c55e);
      pilotDomeMat.emissiveIntensity = 1.85;
      pilotHaloMat.color.setHex(0x22c55e);
      pilotHaloMat.opacity = 0.78;
    }

    chBatPivot.rotation.x = amp.activeChannel === 1 ? -0.45 : 0.45;

    for (const spMat of tubeHaloMats) {
      spMat.opacity = on ? (fire ? 0.56 : 0.44) : 0;
      spMat.color.setHex(fire ? 0xff6b2b : 0xffaa44);
    }

    ampFrontMat.color.setHex(on ? 0xffffff : 0x8f96a6);
    ampFrontMat.emissiveIntensity = on ? 0.18 : 0.04;

    for (const kb of ampKnobBindings) {
      const val =
        kb.channel === 'master'
          ? amp.masterVolume
          : amp.channels[kb.channel][kb.paramKey as keyof AmpChannelSettings];
      const norm = clamp(val, 0, 10) / 10;
      kb.pivot.rotation.z = THREE.MathUtils.degToRad(135 - norm * 270);
    }
  };

  const syncSlimeD = (sd: SlimeDParams) => {
    const on = sd.powerOn;
    const fxActive = on && !sd.bypassed;

    // Power jewel lamp + toggle
    sdPowerJewelMat.emissiveIntensity = on ? 1.85 : 0.03;
    sdPowerJewelMat.color.setHex(on ? 0xd9f99d : 0x262b26);
    sdPowerHaloMat.opacity = on ? 0.82 : 0;
    sdPowerTogglePivot.rotation.x = on ? -0.48 : 0.48;

    // Mode toggle swings left (FLANGER) vs right (DOUBLER)
    sdModeTogglePivot.rotation.y = sd.mode === 'flanger' ? -0.48 : 0.48;

    // Invert / Waveform / Bypass toggles
    sdInvertTogglePivot.rotation.x = sd.invert ? -0.48 : 0.48;
    sdWaveTogglePivot.rotation.x = sd.waveform === 'triangle' ? -0.48 : 0.48;
    sdBypassTogglePivot.rotation.x = fxActive ? -0.48 : 0.48;

    // LEDs
    const setLed = (led: { mat: THREE.MeshStandardMaterial; haloMat: THREE.SpriteMaterial }, lit: boolean, hex: number) => {
      led.mat.color.setHex(lit ? hex : 0x1a1e1c);
      led.mat.emissiveIntensity = lit ? 1.8 : 0;
      led.haloMat.opacity = lit ? 0.72 : 0;
    };
    setLed(sdManualLedL, fxActive && sd.manual > 0.5, 0xef4444);
    setLed(sdManualLedR, fxActive && sd.manual <= 0.5, 0x84cc16);
    setLed(sdActiveLed, fxActive, 0x39ff14);

    // Subtle faceplate emissive dim when unit powered off
    slimeFrontMat.emissiveIntensity = on ? (sd.powerAmpOn ? 0.22 : 0.14) : 0.04;
    glossySlimeMat.emissiveIntensity = on ? 0.42 : 0.12;

    // Rear Power Amp On latching pushbutton depth
    rearPwrBtn.position.z = sdRearZ - (sd.powerAmpOn ? 0.032 : 0.064);

    // Rotate all 5 front knobs + rear 40W Power Amp Level knob
    for (const kb of slimeDKnobBindings) {
      const norm = clamp(sd[kb.paramKey], 0, 1);
      kb.pivot.rotation.z = THREE.MathUtils.degToRad(135 - norm * 270);
    }
  };

  const syncMicrophones = (
    sm57: ShureSm57Params,
    lct440: ShureSm57Params,
    room: LewittLct240Params,
    activeMic: ActiveMicId,
    micModeActive: boolean,
    roomLateral: number
  ) => {
    // 1. Shure SM57 kinematics -> Cabinet 2 (SlimeD) TL Celestion Vintage 30
    const smC = clampInsideSpeakerCircle(sm57.posX, sm57.posY, SM57_SPEAKER.x, SM57_SPEAKER.y);
    baffleNormToWorld(smC.posX, smC.posY, sm57.distance, _sm57Pos, CAB2_X);
    sm57MicGroup.position.copy(_sm57Pos);

    const sm57ClutchY = clamp(_sm57Pos.y - 0.65, 1.5, 5.8);
    _tmpA.set(sm57PolePos.x, 0.42, sm57PolePos.z);
    _tmpB.set(sm57PolePos.x, sm57ClutchY, sm57PolePos.z);
    alignRodBetween(sm57Mast, _tmpA, _tmpB);
    sm57Clutch.position.copy(_tmpB);

    _tmpA.set(_sm57Pos.x + 0.08, _sm57Pos.y - 0.05, _sm57Pos.z + 0.56);
    alignRodBetween(sm57Boom, _tmpB, _tmpA, 0.72, 0.02);

    sm57RigGroup.visible = true;
    const sm57Selected = micModeActive && activeMic === 'sm57';
    sm57AccentMat.opacity = sm57Selected ? 0.92 : 0.0;
    sm57ConeMat.opacity = sm57Selected ? 0.92 : micModeActive ? 0.28 : 0.0;
    sm57BodyMat.opacity = sm57.enabled ? 1 : 0.45;
    sm57BodyMat.transparent = !sm57.enabled;

    // 2. Lewitt LCT 440 PURE kinematics -> Cabinet 1 (The Silencer) TR Randall Jaguar CFH
    const l4C = clampInsideSpeakerCircle(lct440.posX, lct440.posY, LCT440_SPEAKER.x, LCT440_SPEAKER.y);
    baffleNormToWorld(l4C.posX, l4C.posY, lct440.distance, _lct440Pos, CAB1_X);
    lct440MicGroup.position.copy(_lct440Pos);

    const lct440ClutchY = clamp(_lct440Pos.y - 0.75, 1.5, 5.8);
    _tmpA.set(lct440PolePos.x, 0.42, lct440PolePos.z);
    _tmpB.set(lct440PolePos.x, lct440ClutchY, lct440PolePos.z);
    alignRodBetween(lct440Mast, _tmpA, _tmpB);
    lct440Clutch.position.copy(_tmpB);

    _tmpA.set(_lct440Pos.x, _lct440Pos.y - 0.48, _lct440Pos.z + 0.14);
    alignRodBetween(lct440Boom, _tmpB, _tmpA, 0.72, 0.02);

    const lct440Selected = micModeActive && activeMic === 'lct440';
    lct440AccentMat.opacity = lct440Selected ? 0.92 : 0.0;
    lct440ConeMat.opacity = lct440Selected ? 0.92 : micModeActive ? 0.28 : 0.0;

    // 3. Lewitt LCT 240 PRO Room Mic kinematics
    const rx = roomLateralToWorldX(roomLateral);
    const rz = roomDistFtToWorldZ(room.distanceFt);
    const ry = roomPosYToWorldY(room.posY ?? 0.52);

    lct240RigGroup.position.set(rx, 0, rz);
    const boomDir = roomLateral >= 0 ? -1 : 1;
    const micLocalX = boomDir * 1.15;
    const micLocalY = ry;
    const micLocalZ = -0.35;

    lct240MicGroup.position.set(micLocalX, micLocalY, micLocalZ);
    const yawToCab = Math.atan2(-(rx + micLocalX), -(rz + micLocalZ - CAB_FRONT_Z));
    lct240MicGroup.rotation.y = yawToCab;

    const mastTopY = Math.max(1.3, micLocalY - 0.52);
    _tmpA.set(0, 0.5, 0);
    _tmpB.set(0, mastTopY, 0);
    alignRodBetween(lct240Mast, _tmpA, _tmpB);
    lct240Clutch.position.copy(_tmpB);

    _tmpA.set(micLocalX, micLocalY - 0.4, micLocalZ);
    alignRodBetween(lct240Boom, _tmpB, _tmpA, 0.95, 0.02);
    _segDir.subVectors(_tmpA, _tmpB).normalize();
    lct240Counter.position.copy(_tmpB).addScaledVector(_segDir, -0.92);
    lct240Counter.quaternion.setFromUnitVectors(_upAxis, _segDir);

    _lct240Pos.set(rx + micLocalX, micLocalY, rz + micLocalZ);

    const roomSelected = micModeActive && activeMic === 'lct240';
    lct240AccentMat.opacity = roomSelected ? 0.92 : 0.0;
    floorMarksMat.opacity = roomSelected ? 0.72 : 0.0;
  };

  return {
    group,
    controlMeshes,
    bodyMeshes,
    micMeshes,
    syncState: (state, activeMic, micModeActive, roomLateral) => {
      syncAmpHead(state.ampParams);
      syncSlimeD(state.slimeDParams);
      syncMicrophones(
        state.sm57Params,
        state.lct440Params,
        state.roomMicParams,
        activeMic,
        micModeActive,
        roomLateral
      );
    },
    getMicWorldPosition: (micId, out) => {
      if (micId === 'sm57') return out.copy(_sm57Pos);
      if (micId === 'lct440') return out.copy(_lct440Pos);
      return out.copy(_lct240Pos);
    },
    getAmpWorldPosition: (out) => out.set(HEAD_CENTER_X, HEAD_CENTER_Y, HEAD_FRONT_Z),
    getSlimeDWorldPosition: (out) => out.set(SLIMED_CENTER_X, SLIMED_CENTER_Y, SLIMED_FRONT_Z),
    getCabWorldPosition: (cabIndex, out) =>
      out.set(cabIndex === 2 ? CAB2_X : CAB1_X, CAB_CASTER_H + CAB_H * 0.54, CAB_FRONT_Z),
    dispose: () => bag.dispose(),
  };
}
