import React from 'react';
import type { PedalId } from '../audio/types';

export interface PlacedPedalGeometry {
  id: PedalId;
  row: 0 | 1;
  col: number;
  colSpan?: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
  /** Exact left side 1/4" jack contact point (in board SVG coords) */
  leftJackX: number;
  leftJackY: number;
  /** Exact right side 1/4" jack contact point (in board SVG coords) */
  rightJackX: number;
  rightJackY: number;
  /** Exact top 9V DC barrel jack contact point (in board SVG coords) */
  topDcX: number;
  topDcY: number;
}

interface PedalboardCablesProps {
  boardW: number;
  boardH: number;
  stagePadX: number;
  stagePadTop: number;
  stagePadBottom: number;
  pedals: PlacedPedalGeometry[];
  audioRunning: boolean;
}

/**
 * Compute SVG path for a photorealistic coiled guitar instrument cable trailing downward
 * from (startX, startY) to the bottom of the stage, matching classic studio photography.
 */
function buildCoiledCablePath(
  startX: number,
  startY: number,
  endY: number,
  coilCount = 11,
  coilRadiusX = 11.5
): string {
  const leadLen = 34;
  const coilStartY = startY + leadLen;
  const usableH = Math.max(48, endY - coilStartY);
  const stepY = usableH / coilCount;

  let d = `M ${startX.toFixed(1)} ${startY.toFixed(1)} `;
  d += `C ${(startX + 4).toFixed(1)} ${(startY + leadLen * 0.45).toFixed(1)}, ${(startX + 8).toFixed(1)} ${(coilStartY - 8).toFixed(1)}, ${(startX + 6).toFixed(1)} ${coilStartY.toFixed(1)} `;

  const cx = startX + 6;
  for (let i = 0; i < coilCount; i++) {
    const y0 = coilStartY + i * stepY;
    const yMid = y0 + stepY * 0.54;
    const y1 = y0 + stepY;
    const sway = Math.sin(i * 0.55) * 1.6;
    const rx = coilRadiusX + (i % 2 === 0 ? 0.6 : -0.4);
    d += `C ${(cx + rx + sway).toFixed(1)} ${(y0 + stepY * 0.08).toFixed(1)}, ${(cx + rx + sway).toFixed(1)} ${(yMid + stepY * 0.2).toFixed(1)}, ${(cx + sway).toFixed(1)} ${yMid.toFixed(1)} `;
    d += `C ${(cx - rx + sway).toFixed(1)} ${(yMid - stepY * 0.16).toFixed(1)}, ${(cx - rx + sway).toFixed(1)} ${(y1 - stepY * 0.08).toFixed(1)}, ${(cx + sway).toFixed(1)} ${y1.toFixed(1)} `;
  }
  return d;
}

/** Three-layer photorealistic rubber cable: soft directional cast shadow + matte jacket + top-left specular sheen */
const RubberCable: React.FC<{
  d: string;
  idPrefix: string;
  thickness?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  isPower?: boolean;
}> = ({ d, idPrefix, thickness = 6.2, shadowOffsetX = 4, shadowOffsetY = 7, isPower = false }) => {
  const outerStroke = thickness + 1.4;
  const innerStroke = thickness;
  const sheenStroke = Math.max(1.1, thickness * 0.25);

  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke="rgba(0, 0, 0, 0.58)"
        strokeWidth={outerStroke + 1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform={`translate(${shadowOffsetX}, ${shadowOffsetY})`}
        filter={`url(#${idPrefix}-cable-shadow)`}
      />
      <path
        d={d}
        fill="none"
        stroke="#08090c"
        strokeWidth={outerStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill="none"
        stroke={isPower ? '#1c1e24' : '#22252d'}
        strokeWidth={innerStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill="none"
        stroke={isPower ? 'rgba(255, 255, 255, 0.17)' : 'rgba(255, 255, 255, 0.26)'}
        strokeWidth={sheenStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(-1.1, -1.1)"
      />
    </g>
  );
};

/**
 * Photorealistic Right-Angle Brushed Chrome 1/4" TS Patch Plug (matches studio photography)
 */
const RightAngleTsPlug: React.FC<{
  x: number;
  y: number;
  side: 'left' | 'right';
  idPrefix: string;
}> = ({ x, y, side, idPrefix }) => {
  const dir = side === 'right' ? 1 : -1;

  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* Cast shadow onto graffiti rail */}
      <g transform="translate(3.5, 5.5)" opacity="0.6" filter={`url(#${idPrefix}-plug-shadow)`}>
        <rect x={dir === 1 ? 0 : -15} y={-6} width={15} height={12} rx={2} fill="#000" />
        <rect x={dir === 1 ? 6 : -14} y={-5} width={8.5} height={29} rx={2.5} fill="#000" />
      </g>

      {/* Stepped machined steel plug collar entering pedal jack */}
      <rect
        x={dir === 1 ? -1 : -6.5}
        y={-5.2}
        width={7.5}
        height={10.4}
        rx={1}
        fill={`url(#${idPrefix}-chrome-v)`}
        stroke="#27272a"
        strokeWidth="0.7"
      />
      <line
        x1={dir === 1 ? 5.5 : -5.5}
        y1={-5.2}
        x2={dir === 1 ? 5.5 : -5.5}
        y2={5.2}
        stroke="#18181b"
        strokeWidth="1"
      />

      {/* Right-angle brushed chrome L-head cap */}
      <rect
        x={dir === 1 ? 5.5 : -15}
        y={-6.4}
        width={9.5}
        height={13.5}
        rx={2.2}
        fill={`url(#${idPrefix}-chrome-h)`}
        stroke="#3f3f46"
        strokeWidth="0.8"
      />
      {/* Top specular chamfer highlight */}
      <line
        x1={dir === 1 ? 7 : -13.5}
        y1={-4.8}
        x2={dir === 1 ? 13.5 : -7}
        y2={-4.8}
        stroke="rgba(255,255,255,0.82)"
        strokeWidth="1.15"
        strokeLinecap="round"
      />

      {/* Vertical knurled chrome barrel sleeve */}
      <rect
        x={dir === 1 ? 6.2 : -14.3}
        y={5.5}
        width={8.1}
        height={14.5}
        rx={1.4}
        fill={`url(#${idPrefix}-chrome-h)`}
        stroke="#27272a"
        strokeWidth="0.75"
      />
      <line
        x1={dir === 1 ? 6.8 : -13.7}
        y1={9.5}
        x2={dir === 1 ? 13.7 : -6.8}
        y2={9.5}
        stroke="rgba(24,24,27,0.48)"
        strokeWidth="0.8"
      />
      <line
        x1={dir === 1 ? 6.8 : -13.7}
        y1={12.5}
        x2={dir === 1 ? 13.7 : -6.8}
        y2={12.5}
        stroke="rgba(24,24,27,0.48)"
        strokeWidth="0.8"
      />
      <line
        x1={dir === 1 ? 6.8 : -13.7}
        y1={15.5}
        x2={dir === 1 ? 13.7 : -6.8}
        y2={15.5}
        stroke="rgba(24,24,27,0.48)"
        strokeWidth="0.8"
      />

      {/* Molded black rubber strain-relief boot */}
      <path
        d={
          dir === 1
            ? 'M 6.8 19.5 L 13.7 19.5 L 12.8 26.5 L 7.7 26.5 Z'
            : 'M -13.7 19.5 L -6.8 19.5 L -7.7 26.5 L -12.8 26.5 Z'
        }
        fill="#16181e"
        stroke="#090a0d"
        strokeWidth="0.7"
      />
      <line
        x1={dir === 1 ? 8.3 : -12.2}
        y1={20.5}
        x2={dir === 1 ? 8.8 : -11.7}
        y2={25.5}
        stroke="rgba(255,255,255,0.24)"
        strokeWidth="1"
        strokeLinecap="round"
      />
    </g>
  );
};

/** Compact Matte-Black Right-Angle 9V DC Barrel Power Plug seated on top edge of each pedal */
const TopDcPowerPlug: React.FC<{
  x: number;
  y: number;
  exitDir: -1 | 1;
  idPrefix: string;
}> = ({ x, y, exitDir, idPrefix }) => (
  <g transform={`translate(${x}, ${y})`}>
    <rect
      x={exitDir === 1 ? -4.5 : -13}
      y={-11}
      width={17.5}
      height={11}
      rx={2.5}
      fill="rgba(0,0,0,0.55)"
      transform="translate(2.5, 3.5)"
      filter={`url(#${idPrefix}-plug-shadow)`}
    />
    <rect
      x={-4.2}
      y={-6.5}
      width={8.4}
      height={7.5}
      rx={1.2}
      fill="#1b1d24"
      stroke="#090a0d"
      strokeWidth="0.75"
    />
    <rect
      x={exitDir === 1 ? -4.8 : -13.5}
      y={-13.2}
      width={18.3}
      height={8.2}
      rx={2.4}
      fill={`url(#${idPrefix}-dc-grad)`}
      stroke="#0b0c10"
      strokeWidth="0.8"
    />
    <line
      x1={exitDir === 1 ? -3 : -11.5}
      y1={-11.6}
      x2={exitDir === 1 ? 11.5 : 3}
      y2={-11.6}
      stroke="rgba(255,255,255,0.26)"
      strokeWidth="1"
      strokeLinecap="round"
    />
    <line
      x1={exitDir === 1 ? 11.2 : -11.2}
      y1={-12.5}
      x2={exitDir === 1 ? 11.2 : -11.2}
      y2={-5.8}
      stroke="rgba(228,228,231,0.38)"
      strokeWidth="1"
    />
  </g>
);

const CableDefs: React.FC<{ idPrefix: string }> = ({ idPrefix }) => (
  <defs>
    <filter id={`${idPrefix}-cable-shadow`} x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.5" />
    </filter>
    <filter id={`${idPrefix}-plug-shadow`} x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="1.8" />
    </filter>
    <linearGradient id={`${idPrefix}-chrome-h`} x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stopColor="#6b707a" />
      <stop offset="22%" stopColor="#f2f4f8" />
      <stop offset="48%" stopColor="#9fa4ae" />
      <stop offset="76%" stopColor="#e1e4eb" />
      <stop offset="100%" stopColor="#4c5058" />
    </linearGradient>
    <linearGradient id={`${idPrefix}-chrome-v`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#eef0f4" />
      <stop offset="35%" stopColor="#a1a1aa" />
      <stop offset="70%" stopColor="#52525b" />
      <stop offset="100%" stopColor="#27272a" />
    </linearGradient>
    <linearGradient id={`${idPrefix}-dc-grad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#353844" />
      <stop offset="45%" stopColor="#1b1d24" />
      <stop offset="100%" stopColor="#0d0e12" />
    </linearGradient>
    <linearGradient id={`${idPrefix}-psu-grad`} x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#1f222b" />
      <stop offset="50%" stopColor="#13151c" />
      <stop offset="100%" stopColor="#090a0e" />
    </linearGradient>
  </defs>
);

function buildOrderedChain(pedals: PlacedPedalGeometry[]) {
  const pre = pedals.filter((p) => p.row === 0).sort((a, b) => a.col - b.col);
  const post = pedals.filter((p) => p.row === 1).sort((a, b) => a.col - b.col);
  return { pre, post, ordered: [...pre, ...post] };
}

/**
 * UNDER-RAIL LAYER (z-[5]): sits BEHIND the transparent-slotted graffiti pedalboard PNG.
 * Shows the isolated 9V DC power supply brick, under-rail DC leads, and cross-row patch runs
 * peeking authentically through the open horizontal slots between the graffiti rails.
 */
export const PedalboardUnderCables: React.FC<PedalboardCablesProps> = ({
  boardW,
  boardH,
  stagePadX,
  stagePadTop,
  stagePadBottom,
  pedals,
  audioRunning,
}) => {
  const idPrefix = 'pb-under';
  const totalW = boardW + stagePadX * 2;
  const totalH = boardH + stagePadTop + stagePadBottom;
  const ox = stagePadX;
  const oy = stagePadTop;

  const { pre, post, ordered } = buildOrderedChain(pedals);
  const psuX = ox + boardW * 0.5;
  const psuY = oy + boardH * 0.5;

  const underPaths: Array<{ key: string; d: string; isPower: boolean }> = [];

  for (const p of ordered) {
    const exitDir: -1 | 1 = p.cx < boardW * 0.5 ? 1 : -1;
    const entryX = ox + p.topDcX + exitDir * 24;
    const entryY = oy + p.topDcY - 6;
    const targetX = psuX + (p.cx - boardW * 0.5) * 0.14;
    const targetY = psuY + (p.row === 0 ? -18 : 18);

    const d = `M ${entryX.toFixed(1)} ${entryY.toFixed(1)} C ${(entryX + exitDir * 36).toFixed(1)} ${(entryY + 32).toFixed(1)}, ${(targetX - exitDir * 35).toFixed(1)} ${(targetY - (p.row === 0 ? 45 : -45)).toFixed(1)}, ${targetX.toFixed(1)} ${targetY.toFixed(1)}`;
    underPaths.push({ key: `dc-under-${p.id}`, d, isPower: true });
  }

  if (ordered.length > 0) {
    const first = ordered[0];
    const plugTailX = ox + first.leftJackX - 10;
    const plugTailY = oy + first.leftJackY + 26;
    const underEdgeX = ox + boardW * 0.03;
    const underEdgeY = oy + boardH * (first.row === 0 ? 0.49 : 0.78);
    const d = `M ${plugTailX.toFixed(1)} ${(plugTailY + 14).toFixed(1)} C ${(plugTailX - 24).toFixed(1)} ${(plugTailY + 46).toFixed(1)}, ${(underEdgeX + 26).toFixed(1)} ${(underEdgeY + 8).toFixed(1)}, ${(underEdgeX - 24).toFixed(1)} ${(underEdgeY + 24).toFixed(1)}`;
    underPaths.push({ key: 'guitar-in-under', d, isPower: false });
  }

  if (pre.length > 0 && post.length > 0) {
    const lastPre = pre[pre.length - 1];
    const firstPost = post[0];
    const sx = ox + lastPre.rightJackX + 10;
    const sy = oy + lastPre.rightJackY + 26;
    const ex = ox + firstPost.leftJackX - 10;
    const ey = oy + firstPost.leftJackY + 26;
    const midY = oy + boardH * 0.5;
    const d = `M ${sx.toFixed(1)} ${(sy + 10).toFixed(1)} C ${(sx + 18).toFixed(1)} ${(midY + 8).toFixed(1)}, ${(ex - 28).toFixed(1)} ${(midY - 12).toFixed(1)}, ${ex.toFixed(1)} ${(ey + 10).toFixed(1)}`;
    underPaths.push({ key: 'cross-row-under', d, isPower: false });
  }

  for (const rowList of [pre, post]) {
    for (let i = 0; i < rowList.length - 1; i++) {
      const a = rowList[i];
      const b = rowList[i + 1];
      if (b.col > a.col + (a.colSpan ?? 1)) {
        const sx = ox + a.rightJackX + 10;
        const sy = oy + a.rightJackY + 26;
        const ex = ox + b.leftJackX - 10;
        const ey = oy + b.leftJackY + 26;
        const dipY = Math.max(sy, ey) + 46;
        const d = `M ${sx.toFixed(1)} ${(sy + 8).toFixed(1)} C ${(sx + 20).toFixed(1)} ${dipY.toFixed(1)}, ${(ex - 20).toFixed(1)} ${dipY.toFixed(1)}, ${ex.toFixed(1)} ${(ey + 8).toFixed(1)}`;
        underPaths.push({ key: `jump-under-${a.id}-${b.id}`, d, isPower: false });
      }
    }
  }

  if (ordered.length > 0) {
    const last = ordered[ordered.length - 1];
    const isBottomRight = last.row === 1 && last.col + (last.colSpan ?? 1) - 1 >= 6;
    if (!isBottomRight) {
      const sx = ox + last.rightJackX + 10;
      const sy = oy + last.rightJackY + 26;
      const coilExitX = ox + boardW * 0.875;
      const coilExitY = oy + boardH * 0.94;
      const d = `M ${sx.toFixed(1)} ${(sy + 8).toFixed(1)} C ${(sx + 26).toFixed(1)} ${(sy + 86).toFixed(1)}, ${(coilExitX - 60).toFixed(1)} ${(coilExitY - 52).toFixed(1)}, ${coilExitX.toFixed(1)} ${coilExitY.toFixed(1)}`;
      underPaths.push({ key: 'out-to-coil-under', d, isPower: false });
    }
  }

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${totalW} ${totalH}`}
      width={totalW}
      height={totalH}
      className="pointer-events-none absolute inset-0 z-[5] overflow-visible"
    >
      <CableDefs idPrefix={idPrefix} />

      {/* Under-board Isolated 9V Power Brick peeking through middle graffiti gap */}
      <g transform={`translate(${psuX - 82}, ${psuY - 38})`}>
        <rect
          width={164}
          height={76}
          rx={6}
          fill={`url(#${idPrefix}-psu-grad)`}
          stroke="rgba(255,255,255,0.07)"
          strokeWidth="1"
        />
        <line x1={16} y1={22} x2={148} y2={22} stroke="rgba(255,255,255,0.045)" strokeWidth="1.5" />
        <line x1={16} y1={54} x2={148} y2={54} stroke="rgba(255,255,255,0.045)" strokeWidth="1.5" />
        <circle
          cx={24}
          cy={38}
          r={2.3}
          fill={audioRunning ? '#10b981' : '#3f3f46'}
          opacity={audioRunning ? 0.78 : 0.45}
        />
      </g>

      {underPaths.map((item) => (
        <RubberCable
          key={item.key}
          idPrefix={idPrefix}
          d={item.d}
          thickness={item.isPower ? 3.8 : 6.0}
          shadowOffsetX={3}
          shadowOffsetY={6}
          isPower={item.isPower}
        />
      ))}
    </svg>
  );
};

/**
 * OVER-RAIL LAYER (z-[25]): renders brushed-chrome right-angle 1/4" TS plugs,
 * top-mounted 9V DC plugs, adjacent hanging U-loop patch cables, and the coiled
 * output instrument cable cascading off the bottom-right corner of the concrete floor.
 */
export const PedalboardOverCables: React.FC<PedalboardCablesProps> = ({
  boardW,
  boardH,
  stagePadX,
  stagePadTop,
  stagePadBottom,
  pedals,
}) => {
  const idPrefix = 'pb-over';
  const totalW = boardW + stagePadX * 2;
  const totalH = boardH + stagePadTop + stagePadBottom;
  const ox = stagePadX;
  const oy = stagePadTop;

  const { pre, post, ordered } = buildOrderedChain(pedals);
  const overLoops: Array<{ key: string; d: string; isPower?: boolean }> = [];

  for (const p of ordered) {
    const exitDir: -1 | 1 = p.cx < boardW * 0.5 ? 1 : -1;
    const sx = ox + p.topDcX + exitDir * 12;
    const sy = oy + p.topDcY - 9;
    const ex = ox + p.topDcX + exitDir * 24;
    const ey = oy + p.topDcY - 6;
    const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${(sx + exitDir * 10).toFixed(1)} ${(sy - 1).toFixed(1)}, ${ex.toFixed(1)} ${(ey + 4).toFixed(1)}`;
    overLoops.push({ key: `dc-stub-${p.id}`, d, isPower: true });
  }

  for (const rowList of [pre, post]) {
    for (let i = 0; i < rowList.length - 1; i++) {
      const a = rowList[i];
      const b = rowList[i + 1];
      const sx = ox + a.rightJackX + 10;
      const sy = oy + a.rightJackY + 25;
      const ex = ox + b.leftJackX - 10;
      const ey = oy + b.leftJackY + 25;

      if (b.col === a.col + (a.colSpan ?? 1)) {
        const loopBottomY = Math.max(sy, ey) + 46;
        const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + 1).toFixed(1)} ${loopBottomY.toFixed(1)}, ${(ex - 1).toFixed(1)} ${loopBottomY.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
        overLoops.push({ key: `u-loop-${a.id}-${b.id}`, d });
      } else {
        overLoops.push({
          key: `stub-out-${a.id}`,
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + 2).toFixed(1)} ${(sy + 14).toFixed(1)}, ${(sx + 6).toFixed(1)} ${(sy + 18).toFixed(1)}, ${(sx + 8).toFixed(1)} ${(sy + 22).toFixed(1)}`,
        });
        overLoops.push({
          key: `stub-in-${b.id}`,
          d: `M ${ex.toFixed(1)} ${ey.toFixed(1)} C ${(ex - 2).toFixed(1)} ${(ey + 14).toFixed(1)}, ${(ex - 6).toFixed(1)} ${(ey + 18).toFixed(1)}, ${(ex - 8).toFixed(1)} ${(ey + 22).toFixed(1)}`,
        });
      }
    }
  }

  if (ordered.length > 0) {
    const first = ordered[0];
    const sx = ox + first.leftJackX - 10;
    const sy = oy + first.leftJackY + 25;
    overLoops.push({
      key: 'entry-stub',
      d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx - 2).toFixed(1)} ${(sy + 16).toFixed(1)}, ${(sx - 6).toFixed(1)} ${(sy + 20).toFixed(1)}, ${(sx - 8).toFixed(1)} ${(sy + 24).toFixed(1)}`,
    });
  }

  if (pre.length > 0 && post.length > 0) {
    const lastPre = pre[pre.length - 1];
    const firstPost = post[0];
    const sx = ox + lastPre.rightJackX + 10;
    const sy = oy + lastPre.rightJackY + 25;
    const ex = ox + firstPost.leftJackX - 10;
    const ey = oy + firstPost.leftJackY + 25;
    overLoops.push({
      key: 'cross-exit-stub',
      d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + 2).toFixed(1)} ${(sy + 14).toFixed(1)}, ${(sx + 5).toFixed(1)} ${(sy + 18).toFixed(1)}, ${(sx + 7).toFixed(1)} ${(sy + 22).toFixed(1)}`,
    });
    overLoops.push({
      key: 'cross-entry-stub',
      d: `M ${ex.toFixed(1)} ${ey.toFixed(1)} C ${(ex - 2).toFixed(1)} ${(ey + 14).toFixed(1)}, ${(ex - 5).toFixed(1)} ${(ey + 18).toFixed(1)}, ${(ex - 7).toFixed(1)} ${(ey + 22).toFixed(1)}`,
    });
  }

  let coiledPath: string | null = null;
  if (ordered.length > 0) {
    const last = ordered[ordered.length - 1];
    const isBottomRight = last.row === 1 && last.col + (last.colSpan ?? 1) - 1 >= 6;
    if (isBottomRight) {
      coiledPath = buildCoiledCablePath(
        ox + last.rightJackX + 10,
        oy + last.rightJackY + 25,
        totalH + 96,
        12,
        11.5
      );
    } else {
      const sx = ox + last.rightJackX + 10;
      const sy = oy + last.rightJackY + 25;
      overLoops.push({
        key: 'last-exit-stub',
        d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + 2).toFixed(1)} ${(sy + 14).toFixed(1)}, ${(sx + 6).toFixed(1)} ${(sy + 18).toFixed(1)}, ${(sx + 9).toFixed(1)} ${(sy + 22).toFixed(1)}`,
      });
      const coilStartX = ox + boardW * 0.875;
      const coilStartY = oy + boardH * 0.94;
      coiledPath = buildCoiledCablePath(coilStartX, coilStartY, totalH + 96, 11, 11.5);
    }
  }

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${totalW} ${totalH}`}
      width={totalW}
      height={totalH}
      className="pointer-events-none absolute inset-0 z-[25] overflow-visible"
    >
      <CableDefs idPrefix={idPrefix} />

      {overLoops.map((item) => (
        <RubberCable
          key={item.key}
          idPrefix={idPrefix}
          d={item.d}
          thickness={item.isPower ? 3.8 : 6.2}
          shadowOffsetX={4}
          shadowOffsetY={7}
          isPower={item.isPower}
        />
      ))}

      {coiledPath && (
        <RubberCable
          idPrefix={idPrefix}
          d={coiledPath}
          thickness={6.4}
          shadowOffsetX={5}
          shadowOffsetY={8}
        />
      )}

      {ordered.map((p) => {
        const dcExitDir: -1 | 1 = p.cx < boardW * 0.5 ? 1 : -1;
        return (
          <g key={`plugs-${p.id}`}>
            <RightAngleTsPlug
              x={ox + p.leftJackX}
              y={oy + p.leftJackY}
              side="left"
              idPrefix={idPrefix}
            />
            <RightAngleTsPlug
              x={ox + p.rightJackX}
              y={oy + p.rightJackY}
              side="right"
              idPrefix={idPrefix}
            />
            <TopDcPowerPlug
              x={ox + p.topDcX}
              y={oy + p.topDcY}
              exitDir={dcExitDir}
              idPrefix={idPrefix}
            />
          </g>
        );
      })}
    </svg>
  );
};
