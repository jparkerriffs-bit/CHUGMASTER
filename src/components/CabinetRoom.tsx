import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import cabinetRoomCleanBg from '../assets/images/cabinet_room_clean_1797265850976.jpg';
import {
  analyzeXPatternMicPosition,
  CAB_X_PATTERN_SPEAKERS,
  type CabSpeakerSlotSpec,
} from '../audio/cabXPattern';
import type {
  Amp4140Params,
  Lct240PolarPattern,
  LewittLct240Params,
  ShureSm57Params,
  Sm57IrPosition,
} from '../audio/types';

type CloseMicId = 'sm57-v30' | 'sm57-jaguar' | 'lct440-bl' | 'lct440-br';
type MicTabId = CloseMicId | 'lct240';

interface CabinetRoomProps {
  ampParams: Amp4140Params;
  sm57Params: ShureSm57Params;
  sm57JaguarParams: ShureSm57Params;
  lct440BlParams: ShureSm57Params;
  lct440BrParams: ShureSm57Params;
  roomMicParams: LewittLct240Params;
  audioRunning: boolean;
  onChangeAmp: (next: Amp4140Params) => void;
  onChangeSm57: (next: Partial<ShureSm57Params>) => void;
  onChangeSm57Jaguar: (next: Partial<ShureSm57Params>) => void;
  onChangeLct440Bl: (next: Partial<ShureSm57Params>) => void;
  onChangeLct440Br: (next: Partial<ShureSm57Params>) => void;
  onChangeRoomMic: (next: Partial<LewittLct240Params>) => void;
}

const SM57_IR_PRESETS: Array<{
  id: Exclude<Sm57IrPosition, 'axis-blend'>;
  label: string;
  axis: number;
  refName: string;
}> = [
  { id: 'mesa-pos1', label: 'Pos 1', axis: 0.22, refName: 'Mesa 4×12 Pos 1' },
  { id: 'center', label: 'Center', axis: 0.0, refName: 'Hesu T75 · Center' },
  { id: 'off-3cm', label: 'Off 3cm', axis: 0.35, refName: 'Hesu T75 · Off 3cm' },
  { id: 'off-5cm', label: 'Off 5cm', axis: 0.65, refName: 'Hesu T75 · Off 5cm' },
  { id: 'off-8cm', label: 'Off 8cm', axis: 1.0, refName: 'Hesu T75 · Off 8cm' },
];

const SCENE_W = 1376;
const SCENE_H = 768;

// Perspective corners (% of 1376x768 studio photo) matching the 4x12 cab's angled grille plane
const GRILLE_CORNERS = {
  tl: { x: 27.4, y: 31.8 },
  tr: { x: 54.5, y: 33.9 },
  bl: { x: 27.8, y: 91.6 },
  br: { x: 54.6, y: 85.4 },
} as const;

function projectGrillePoint(u: number, v: number): { xPct: number; yPct: number } {
  const topX = GRILLE_CORNERS.tl.x + u * (GRILLE_CORNERS.tr.x - GRILLE_CORNERS.tl.x);
  const topY = GRILLE_CORNERS.tl.y + u * (GRILLE_CORNERS.tr.y - GRILLE_CORNERS.tl.y);
  const botX = GRILLE_CORNERS.bl.x + u * (GRILLE_CORNERS.br.x - GRILLE_CORNERS.bl.x);
  const botY = GRILLE_CORNERS.bl.y + u * (GRILLE_CORNERS.br.y - GRILLE_CORNERS.bl.y);
  return {
    xPct: topX + v * (botX - topX),
    yPct: topY + v * (botY - topY),
  };
}

function unprojectFullGrille(xPct: number, yPct: number): { u: number; v: number } {
  let u = 0.5;
  let v = 0.5;
  for (let i = 0; i < 3; i++) {
    const leftX = GRILLE_CORNERS.tl.x + v * (GRILLE_CORNERS.bl.x - GRILLE_CORNERS.tl.x);
    const rightX = GRILLE_CORNERS.tr.x + v * (GRILLE_CORNERS.br.x - GRILLE_CORNERS.tr.x);
    u = (xPct - leftX) / Math.max(0.01, rightX - leftX);
    const topY = GRILLE_CORNERS.tl.y + u * (GRILLE_CORNERS.tr.y - GRILLE_CORNERS.tl.y);
    const botY = GRILLE_CORNERS.bl.y + u * (GRILLE_CORNERS.br.y - GRILLE_CORNERS.bl.y);
    v = (yPct - topY) / Math.max(0.01, botY - topY);
  }
  return {
    u: Math.max(0.08, Math.min(0.92, u)),
    v: Math.max(0.08, Math.min(0.92, v)),
  };
}

function positionOnSpeaker(
  speaker: CabSpeakerSlotSpec,
  axis: number
): { posX: number; posY: number } {
  // Left-column speakers offset inward (+x), right-column speakers offset inward (-x)
  const dir = speaker.col === 'left' ? 1 : -1;
  const posX = Math.max(
    0.08,
    Math.min(0.92, Math.round((speaker.x + dir * axis * 0.16) * 1000) / 1000)
  );
  return { posX, posY: speaker.y };
}

/** Interactive hotspot aligned over the photographed LCT240 Room condenser mic */
const Lct240RoomHotspot: React.FC<{
  roomMicParams: LewittLct240Params;
  audioRunning: boolean;
  selected: boolean;
  onSelect: () => void;
}> = ({ roomMicParams, audioRunning, selected, onSelect }) => {
  const isActive = roomMicParams.enabled && roomMicParams.mix > 0.01;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      title="LCT240 Room Condenser Microphone (click to edit room mix)"
      aria-label="Select LCT240 Room microphone"
      className="group absolute z-20 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center focus-visible:outline-none"
      style={{
        left: '59.7%',
        top: '54.2%',
      }}
    >
      <div
        className={`relative h-14 w-12 rounded-xl border transition-all duration-150 ${
          selected
            ? 'border-sky-400/80 bg-sky-400/[0.08] shadow-[0_0_16px_rgba(56,189,248,0.35)]'
            : isActive && audioRunning
              ? 'border-sky-400/35 bg-sky-400/[0.03] group-hover:border-sky-400/70'
              : 'border-white/15 bg-transparent group-hover:border-white/40 group-hover:bg-white/[0.04]'
        }`}
      />
      <span
        className={`mt-1.5 rounded px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap transition-colors ${
          selected
            ? 'bg-sky-950/90 text-sky-300 ring-1 ring-sky-400/45'
            : 'bg-black/75 text-zinc-300 group-hover:text-white'
        }`}
      >
        LCT240 Room · {roomMicParams.distanceFt.toFixed(1)} ft · {Math.round(roomMicParams.roomSizeSqFt)} sq ft
      </span>
    </button>
  );
};

const STUDIO_IMG_RATIO = SCENE_W / SCENE_H;

interface CoverBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface MicPose {
  xPct: number;
  yPct: number;
  distance: number;
}

/** Smoothly animates an articulated SM57 rig on preset/slider changes while staying 1:1 instant during drag */
function useAnimatedMicPose(target: MicPose, instant: boolean): MicPose {
  const [pose, setPose] = useState<MicPose>(target);
  const currentRef = useRef<MicPose>(target);
  const targetRef = useRef<MicPose>(target);
  targetRef.current = target;

  useEffect(() => {
    if (instant) {
      currentRef.current = target;
      setPose(target);
      return;
    }

    let rafId = 0;
    const step = () => {
      const cur = currentRef.current;
      const dst = targetRef.current;
      const dx = dst.xPct - cur.xPct;
      const dy = dst.yPct - cur.yPct;
      const dd = dst.distance - cur.distance;

      if (Math.abs(dx) < 0.02 && Math.abs(dy) < 0.02 && Math.abs(dd) < 0.002) {
        currentRef.current = dst;
        setPose(dst);
        return;
      }

      const next: MicPose = {
        xPct: cur.xPct + dx * 0.24,
        yPct: cur.yPct + dy * 0.24,
        distance: cur.distance + dd * 0.24,
      };
      currentRef.current = next;
      setPose(next);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target.xPct, target.yPct, target.distance, instant]);

  return instant ? target : pose;
}

/**
 * Articulated Close Cabinet Microphone Rig — supports both Shure SM57 dynamic mics (upper stands)
 * and Lewitt LCT 440 PURE 1" large-diaphragm condensers (lower low-end capture stands).
 */
const ArticulatedCabinetMicRig: React.FC<{
  idPrefix: string;
  micModel: 'sm57' | 'lct440';
  standSide: 'left' | 'right';
  standTier: 'upper' | 'lower';
  accent: 'emerald' | 'amber' | 'cyan' | 'rose';
  shortBadge: string;
  dragLabel: string;
  pose: MicPose;
  enabled: boolean;
  selected: boolean;
  audioRunning: boolean;
  dragging: boolean;
  onPointerDownMic: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerMoveMic: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerUpMic: () => void;
}> = ({
  idPrefix,
  micModel,
  standSide,
  standTier,
  accent,
  shortBadge,
  dragLabel,
  pose,
  enabled,
  selected,
  audioRunning,
  dragging,
  onPointerDownMic,
  onPointerMoveMic,
  onPointerUpMic,
}) => {
  const isRight = standSide === 'right';
  const isLower = standTier === 'lower';
  const isLct440 = micModel === 'lct440';
  const parallaxSign = isRight ? 1 : -1;

  // Subtle perspective parallax as mic pulls back from grille (distance: 0..1)
  const tipX = (pose.xPct / 100) * SCENE_W + parallaxSign * pose.distance * 16;
  const tipY = (pose.yPct / 100) * SCENE_H + pose.distance * 12;
  const s = 1 + pose.distance * 0.14;

  // Upper SM57 stands sit closer to cab edges; lower LCT 440 short stands step slightly wider & lower for zero visual overlap
  const standX = isRight
    ? isLower
      ? Math.max(710, Math.min(820, 782 + (tipX - 654) * 0.22))
      : Math.max(665, Math.min(760, 728 + (tipX - 654) * 0.24))
    : isLower
      ? Math.max(310, Math.min(420, 358 + (tipX - 475) * 0.22))
      : Math.max(365, Math.min(470, 415 + (tipX - 475) * 0.26));
  const clutchY = isLower
    ? Math.min(732, Math.max(635, tipY + 115))
    : Math.min(680, Math.max(530, tipY + 188));
  const clipOffsetX = (isRight ? (isLct440 ? 22 : 15) : isLct440 ? -22 : -15) * s;
  const clipX = tipX + clipOffsetX;
  const clipY = tipY + (isLct440 ? 64 : 78) * s;

  const dx = clipX - standX;
  const dy = clipY - clutchY;
  const distLen = Math.hypot(dx, dy) || 1;
  const ux = dx / distLen;
  const uy = dy / distLen;
  const boomAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  const tailLen = isLower ? 84 : 112;
  const tailX = standX - ux * tailLen;
  const tailY = clutchY - uy * tailLen;

  // Dynamic XLR cable hanging from mic bottom around the stand toward floor
  const xlrBottomX = tipX + (isRight ? -1.5 : 1.5) * s;
  const xlrBottomY = tipY + (isLct440 ? 106 : 126) * s;
  const cableMidX = (xlrBottomX + standX) * 0.5 + (isRight ? 10 : -8);
  const cableMidY = Math.max(xlrBottomY, clutchY) + (isLower ? 56 : 92);
  const cableEndX = standX + (isRight ? 88 : -104);
  const cableEndY = SCENE_H + 14;

  // Soft cast shadow on grille cloth (separates as distance increases)
  const shadowOffsetX = (isRight ? -9 : 9) + (isRight ? -1 : 1) * pose.distance * 18;
  const shadowOffsetY = 6 + pose.distance * 10;
  const shadowOpacity = Math.max(0.18, 0.48 - pose.distance * 0.22);

  const ACCENT_PALETTE = {
    emerald: {
      ringDrag: '#34d399',
      ringLive: 'rgba(52, 211, 153, 0.9)',
      fillDrag: 'rgba(16, 185, 129, 0.24)',
      fillLive: 'rgba(16, 185, 129, 0.14)',
      dot: '#6ee7b7',
      tape: '#10b981',
      badgeStroke: 'rgba(52, 211, 153, 0.55)',
      badgeText: '#6ee7b7',
    },
    amber: {
      ringDrag: '#fbbf24',
      ringLive: 'rgba(251, 191, 36, 0.9)',
      fillDrag: 'rgba(245, 158, 11, 0.26)',
      fillLive: 'rgba(245, 158, 11, 0.14)',
      dot: '#fde68a',
      tape: '#f59e0b',
      badgeStroke: 'rgba(251, 191, 36, 0.55)',
      badgeText: '#fde68a',
    },
    cyan: {
      ringDrag: '#22d3ee',
      ringLive: 'rgba(34, 211, 238, 0.92)',
      fillDrag: 'rgba(6, 182, 212, 0.26)',
      fillLive: 'rgba(6, 182, 212, 0.15)',
      dot: '#a5f3fc',
      tape: '#06b6d4',
      badgeStroke: 'rgba(34, 211, 238, 0.6)',
      badgeText: '#a5f3fc',
    },
    rose: {
      ringDrag: '#fb7185',
      ringLive: 'rgba(251, 113, 133, 0.92)',
      fillDrag: 'rgba(244, 63, 94, 0.26)',
      fillLive: 'rgba(244, 63, 94, 0.15)',
      dot: '#fecdd3',
      tape: '#f43f5e',
      badgeStroke: 'rgba(251, 113, 133, 0.6)',
      badgeText: '#fecdd3',
    },
  } as const;

  const colors = ACCENT_PALETTE[accent];

  return (
    <svg
      viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
      preserveAspectRatio="none"
      className={`pointer-events-none absolute inset-0 h-full w-full overflow-visible select-none ${
        selected || dragging ? 'z-30' : 'z-20'
      }`}
      style={{ opacity: enabled ? 1 : 0.44, transition: 'opacity 150ms ease-out' }}
    >
      <defs>
        <linearGradient id={`${idPrefix}-barrel-grad`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#191b20" />
          <stop offset="28%" stopColor="#454952" />
          <stop offset="52%" stopColor="#2c2f36" />
          <stop offset="82%" stopColor="#14161a" />
          <stop offset="100%" stopColor="#090a0d" />
        </linearGradient>
        <linearGradient id={`${idPrefix}-cap-grad`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#111216" />
          <stop offset="32%" stopColor="#353840" />
          <stop offset="62%" stopColor="#1c1e24" />
          <stop offset="100%" stopColor="#08090c" />
        </linearGradient>
        <radialGradient id={`${idPrefix}-gold-capsule`} cx="45%" cy="40%" r="55%">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#d97706" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#78350f" stopOpacity="0.35" />
        </radialGradient>
        <linearGradient id={`${idPrefix}-xlr-metal`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#4c4a46" />
          <stop offset="32%" stopColor="#c4bca8" />
          <stop offset="64%" stopColor="#7a7468" />
          <stop offset="100%" stopColor="#2c2a26" />
        </linearGradient>
        <linearGradient id={`${idPrefix}-stand-tube`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0c0d10" />
          <stop offset="34%" stopColor="#3a3d45" />
          <stop offset="68%" stopColor="#17191e" />
          <stop offset="100%" stopColor="#07080a" />
        </linearGradient>
        <filter id={`${idPrefix}-cast-shadow`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5.5" />
        </filter>
        <filter id={`${idPrefix}-reticle-glow`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Soft ambient cast shadow on cabinet grille */}
      <g
        transform={`translate(${tipX + shadowOffsetX}, ${tipY + shadowOffsetY}) scale(${s})`}
        opacity={shadowOpacity}
        filter={`url(#${idPrefix}-cast-shadow)`}
      >
        <rect x="-12" y="2" width="24" height="122" rx="8" fill="#000000" />
      </g>

      {/* Hanging XLR Microphone Cable */}
      <path
        d={`M ${xlrBottomX} ${xlrBottomY} C ${xlrBottomX + (isRight ? -4 : 4)} ${xlrBottomY + 68}, ${cableMidX + (isRight ? -22 : 24)} ${cableMidY}, ${standX + (isRight ? 16 : -18)} ${clutchY + 94} S ${cableEndX + (isRight ? -20 : 24)} ${SCENE_H - 36}, ${cableEndX} ${cableEndY}`}
        fill="none"
        stroke="#0a0b0e"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d={`M ${xlrBottomX} ${xlrBottomY} C ${xlrBottomX + (isRight ? -4 : 4)} ${xlrBottomY + 68}, ${cableMidX + (isRight ? -22 : 24)} ${cableMidY}, ${standX + (isRight ? 16 : -18)} ${clutchY + 94} S ${cableEndX + (isRight ? -20 : 24)} ${SCENE_H - 36}, ${cableEndX} ${cableEndY}`}
        fill="none"
        stroke="rgba(180,190,210,0.18)"
        strokeWidth="1.3"
        strokeLinecap="round"
      />

      {/* Vertical Floor Stand Pole */}
      <rect
        x={standX - 8}
        y={clutchY - 4}
        width="16"
        height={Math.max(24, SCENE_H - clutchY + 12)}
        rx="2"
        fill={`url(#${idPrefix}-stand-tube)`}
        stroke="#050608"
        strokeWidth="1"
      />
      {/* Stand Height-Adjustment Collar */}
      {clutchY + 84 < SCENE_H && (
        <rect
          x={standX - 11}
          y={clutchY + 84}
          width="22"
          height="18"
          rx="3.5"
          fill="#15171c"
          stroke="#2f333c"
          strokeWidth="1"
        />
      )}

      {/* Articulated Telescoping Boom Arm */}
      <g>
        <line
          x1={tailX + 4}
          y1={tailY + 6}
          x2={clipX + 4}
          y2={clipY + 6}
          stroke="rgba(0,0,0,0.4)"
          strokeWidth="13"
          strokeLinecap="round"
        />
        <line
          x1={tailX}
          y1={tailY}
          x2={clipX}
          y2={clipY}
          stroke="#13151a"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <line
          x1={tailX}
          y1={tailY - 2}
          x2={clipX}
          y2={clipY - 2}
          stroke="rgba(210,218,232,0.22)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Counterweight Rubber End-Cap */}
        <g transform={`translate(${tailX}, ${tailY}) rotate(${boomAngleDeg})`}>
          <rect
            x="-15"
            y="-8"
            width="26"
            height="16"
            rx="4"
            fill="#111317"
            stroke="#2a2d35"
            strokeWidth="1"
          />
        </g>
        {/* Boom Clutch / Swivel Joint on Top of Vertical Stand */}
        <g transform={`translate(${standX}, ${clutchY}) rotate(${boomAngleDeg})`}>
          <rect
            x="-21"
            y="-13"
            width="42"
            height="26"
            rx="5"
            fill="#181a20"
            stroke="#343842"
            strokeWidth="1.2"
          />
          <circle cx="0" cy="0" r="7.5" fill="#242730" stroke="#4b505d" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="2.8" fill="#0d0e12" />
          <rect
            x="-4.5"
            y="11"
            width="9"
            height="13"
            rx="2.5"
            fill="#121419"
            stroke="#363a44"
            strokeWidth="1"
          />
        </g>
      </g>

      {/* Interactive Close Microphone Body + Attached Aim Reticle (Directly Draggable) */}
      <g
        role="slider"
        aria-label={`Drag ${dragLabel} across 4x12 X-Pattern cabinet`}
        aria-valuetext={`${Math.round(pose.xPct)}%, ${Math.round(pose.yPct)}%`}
        onPointerDown={onPointerDownMic}
        onPointerMove={onPointerMoveMic}
        onPointerUp={onPointerUpMic}
        onPointerCancel={onPointerUpMic}
        className={`pointer-events-auto ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        <g transform={`translate(${tipX}, ${tipY}) scale(${s}) rotate(${isRight ? 1.5 : -1.5})`}>
          {/* Generous invisible hit area around mic body + capsule */}
          <rect x="-28" y="-14" width="56" height="148" rx="16" fill="transparent" />

          {isLct440 ? (
            <>
              {/* Lewitt LCT 40 SH Rectangular Spider Shockmount + Knuckle */}
              <g transform={isRight ? 'scale(-1, 1)' : undefined}>
                <path
                  d="M -23 56 L -16 42 L -16 74 L -23 68 Z"
                  fill="#15181e"
                  stroke="#323743"
                  strokeWidth="1"
                />
                <circle cx="-22" cy="64" r="6" fill="#1a1d24" stroke="#474d5c" strokeWidth="1.2" />
                <circle cx="-22" cy="64" r="2.1" fill="#8b92a3" />
              </g>
              {/* Outer Shockmount Cradle Cage */}
              <rect
                x="-21"
                y="37"
                width="42"
                height="44"
                rx="5"
                fill="none"
                stroke="#2b2f39"
                strokeWidth="2.8"
              />
              <line x1="-20" y1="43" x2="-15" y2="54" stroke="#525866" strokeWidth="1.1" />
              <line x1="20" y1="43" x2="15" y2="54" stroke="#525866" strokeWidth="1.1" />
              <line x1="-20" y1="75" x2="-15" y2="64" stroke="#525866" strokeWidth="1.1" />
              <line x1="20" y1="75" x2="15" y2="64" stroke="#525866" strokeWidth="1.1" />

              {/* Lower XLR Tail Connector */}
              <rect
                x="-6.5"
                y="84"
                width="13"
                height="12"
                rx="1.5"
                fill={`url(#${idPrefix}-xlr-metal)`}
                stroke="#1c1d21"
                strokeWidth="0.9"
              />
              <path
                d="M -6 96 L 6 96 L 4.5 108 L -4.5 108 Z"
                fill="#111318"
                stroke="#282b33"
                strokeWidth="0.8"
              />

              {/* Lewitt LCT 440 PURE Iconic Chamfered Matte-Black Rectangular Zinc Body */}
              <path
                d="M -15.5 34 L 15.5 34 L 15.5 81 L 12 84.5 L -12 84.5 L -15.5 81 Z"
                fill={`url(#${idPrefix}-barrel-grad)`}
                stroke="#090a0d"
                strokeWidth="1.1"
              />
              <line
                x1="-11"
                y1="38"
                x2="-11"
                y2="81"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* Lewitt Accent Badge Dot + Subtle Tape Strip */}
              <rect
                x="-14.5"
                y="41"
                width="29"
                height="3.6"
                fill={colors.tape}
                opacity={enabled ? 0.78 : 0.35}
              />
              <circle
                cx="0"
                cy="62"
                r="2.6"
                fill={enabled ? colors.dot : '#71717a'}
                opacity="0.9"
              />
              <text
                x="0"
                y="76"
                textAnchor="middle"
                fill="rgba(228,228,231,0.58)"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fontSize="6.4"
                fontWeight="700"
              >
                LCT440
              </text>

              {/* Lewitt Rectangular Wire-Mesh Headbasket with 1" Gold-Sputtered Condenser Capsule */}
              <rect
                x="-16"
                y="-4"
                width="32"
                height="38"
                rx="4.2"
                fill={`url(#${idPrefix}-cap-grad)`}
                stroke="#22262f"
                strokeWidth="1.2"
              />
              {/* 1" Gold-Sputtered Large Diaphragm Glint Inside Mesh */}
              <circle
                cx="0"
                cy="14"
                r="10.2"
                fill={`url(#${idPrefix}-gold-capsule)`}
                stroke="rgba(251,191,36,0.45)"
                strokeWidth="0.9"
              />
              {/* Fine Horizontal & Vertical Headbasket Mesh */}
              {[-10, -5, 0, 5, 10].map((mx) => (
                <line
                  key={`v-${mx}`}
                  x1={mx}
                  y1="-2"
                  x2={mx}
                  y2="32"
                  stroke="rgba(9,10,14,0.58)"
                  strokeWidth="1.1"
                />
              ))}
              {[2, 8, 14, 20, 26].map((my) => (
                <line
                  key={`h-${my}`}
                  x1="-14.5"
                  y1={my}
                  x2="14.5"
                  y2={my}
                  stroke="rgba(9,10,14,0.52)"
                  strokeWidth="1"
                />
              ))}
              <rect
                x="-15.5"
                y="32"
                width="31"
                height="2.5"
                fill="#717785"
                opacity="0.55"
              />
            </>
          ) : (
            <>
              {/* Shure A25D Black Mic Clip + Boom Knuckle Connector (mirrored for right-side stand) */}
              <g transform={isRight ? 'scale(-1, 1)' : undefined}>
                <path
                  d="M -16 78 L -5 66 L 10 66 L 10 92 L -5 92 L -16 84 Z"
                  fill="#16181e"
                  stroke="#2f333d"
                  strokeWidth="1"
                />
                <circle cx="-15" cy="78" r="6.5" fill="#1b1d24" stroke="#454a57" strokeWidth="1.2" />
                <circle cx="-15" cy="78" r="2.2" fill="#7c8290" />
              </g>

              {/* Lower Rubberized XLR Connector Boot */}
              <path
                d="M -7 107 L 7 107 L 5 126 L -5 126 Z"
                fill="#121418"
                stroke="#272a32"
                strokeWidth="0.9"
              />
              {/* Brushed Nickel / Chrome XLR Plug Sleeve */}
              <rect
                x="-7.5"
                y="95"
                width="15"
                height="12.5"
                rx="1"
                fill={`url(#${idPrefix}-xlr-metal)`}
                stroke="#1e1d1b"
                strokeWidth="0.9"
              />
              <line x1="-7" y1="101" x2="7" y2="101" stroke="rgba(0,0,0,0.45)" strokeWidth="1" />

              {/* Iconic Tapered Shure SM57 Dark-Grey Metallic Barrel */}
              <path
                d="M -10.5 23 L 10.5 23 L 9.4 66 L 8.2 95.5 L -8.2 95.5 L -9.4 66 Z"
                fill={`url(#${idPrefix}-barrel-grad)`}
                stroke="#0a0b0e"
                strokeWidth="1"
              />
              <rect x="-10.2" y="23" width="20.4" height="3.2" fill="#20232a" />
              <rect x="-9.6" y="65" width="19.2" height="22" rx="2" fill="rgba(12,13,17,0.58)" />
              <line x1="-9.5" y1="65.5" x2="9.5" y2="65.5" stroke="rgba(255,255,255,0.14)" strokeWidth="0.8" />
              <line
                x1="-4.5"
                y1="26"
                x2="-3.5"
                y2="93"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />

              {/* Subtle colored tape band around barrel to tell Mic #1 (V30) & Mic #2 (Randall Jaguar) apart */}
              <rect
                x="-9.7"
                y="34"
                width="19.4"
                height="4"
                fill={colors.tape}
                opacity={enabled ? 0.72 : 0.35}
              />

              {/* Shure SM57 Slotted Black Resonator Capsule Grille Cap */}
              <rect
                x="-11.5"
                y="0"
                width="23"
                height="22.5"
                rx="3.2"
                fill={`url(#${idPrefix}-cap-grad)`}
                stroke="#090a0d"
                strokeWidth="1.1"
              />
              <rect x="-10.5" y="1" width="21" height="2.4" rx="1" fill="rgba(255,255,255,0.16)" />
              {[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].map((gx) => (
                <line
                  key={gx}
                  x1={gx}
                  y1="4.5"
                  x2={gx}
                  y2="19.5"
                  stroke="rgba(0,0,0,0.72)"
                  strokeWidth="1.5"
                />
              ))}
              <rect x="-11.2" y="10.5" width="22.4" height="2.2" fill="#2c3039" opacity="0.85" />
              <rect x="-10.6" y="21.2" width="21.2" height="1.8" fill="#8b909c" opacity="0.55" />
            </>
          )}

          {/* Attached Target Aim Reticle centered right on the Mic Capsule */}
          <g
            transform={`translate(0, ${isLct440 ? 14 : 6})`}
            filter={
              enabled && (audioRunning || dragging || selected)
                ? `url(#${idPrefix}-reticle-glow)`
                : undefined
            }
          >
            <circle
              cx="0"
              cy="0"
              r={dragging ? 13 : selected ? 11.5 : 10}
              fill={
                dragging
                  ? colors.fillDrag
                  : enabled && (audioRunning || selected)
                    ? colors.fillLive
                    : 'rgba(0, 0, 0, 0.45)'
              }
              stroke={
                dragging
                  ? colors.ringDrag
                  : enabled && (audioRunning || selected)
                    ? colors.ringLive
                    : 'rgba(228, 228, 231, 0.72)'
              }
              strokeWidth={dragging ? 2.4 : selected ? 2.0 : 1.5}
            />
            <circle cx="0" cy="0" r="3" fill={enabled ? colors.dot : '#d4d4d8'} />
          </g>
        </g>

        {/* Compact Mic badge pill above the capsule (expanded readout while dragging) */}
        <g transform={`translate(${tipX}, ${tipY - (isLct440 ? 20 : 22)})`}>
          {dragging ? (
            <>
              <rect
                x="-68"
                y="-12"
                width="136"
                height="20"
                rx="4"
                fill="rgba(5, 7, 10, 0.92)"
                stroke={colors.badgeStroke}
                strokeWidth="1"
              />
              <text
                x="0"
                y="2"
                textAnchor="middle"
                fill={colors.badgeText}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fontSize="10"
                fontWeight="600"
              >
                {dragLabel}
              </text>
            </>
          ) : (
            <>
              <rect
                x="-38"
                y="-11"
                width="76"
                height="18"
                rx="4"
                fill="rgba(5, 7, 10, 0.8)"
                stroke={selected ? colors.badgeStroke : 'rgba(255,255,255,0.16)'}
                strokeWidth={selected ? '1.1' : '0.8'}
              />
              <text
                x="0"
                y="1.5"
                textAnchor="middle"
                fill={selected ? colors.badgeText : '#e4e4e7'}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fontSize="9.2"
                fontWeight="600"
              >
                {shortBadge}
              </text>
            </>
          )}
        </g>
      </g>
    </svg>
  );
};

export const CabinetRoom: React.FC<CabinetRoomProps> = ({
  sm57Params,
  sm57JaguarParams,
  lct440BlParams,
  lct440BrParams,
  roomMicParams,
  audioRunning,
  onChangeSm57,
  onChangeSm57Jaguar,
  onChangeLct440Bl,
  onChangeLct440Br,
  onChangeRoomMic,
}) => {
  const [selectedMicTab, setSelectedMicTab] = useState<MicTabId>('sm57-v30');
  const [micPanelOpen, setMicPanelOpen] = useState(true);
  const [showV30Datasheet, setShowV30Datasheet] = useState(false);
  const [draggingMic, setDraggingMic] = useState<CloseMicId | null>(null);
  const [coverBox, setCoverBox] = useState<CoverBox | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const micGrabOffsetRef = useRef<{ dxPct: number; dyPct: number }>({ dxPct: 0, dyPct: 0 });
  const grilleDragTargetRef = useRef<CloseMicId>('sm57-v30');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateCover = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;

      if (cw / ch > STUDIO_IMG_RATIO) {
        const width = cw;
        const height = cw / STUDIO_IMG_RATIO;
        setCoverBox({
          left: 0,
          top: (ch - height) * 0.56,
          width,
          height,
        });
      } else {
        const height = ch;
        const width = ch * STUDIO_IMG_RATIO;
        setCoverBox({
          left: (cw - width) * 0.27,
          top: 0,
          width,
          height,
        });
      }
    };

    updateCover();
    const observer = new ResizeObserver(updateCover);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const updateMicFromPointer = (
    targetMic: CloseMicId,
    clientX: number,
    clientY: number,
    applyGrabOffset = false
  ) => {
    const el = sceneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let xPct = ((clientX - rect.left) / rect.width) * 100;
    let yPct = ((clientY - rect.top) / rect.height) * 100;
    if (applyGrabOffset) {
      xPct += micGrabOffsetRef.current.dxPct;
      yPct += micGrabOffsetRef.current.dyPct;
    }
    const { u, v } = unprojectFullGrille(xPct, yPct);
    const posX = Math.round(u * 1000) / 1000;
    const posY = Math.round(v * 1000) / 1000;
    const analysis = analyzeXPatternMicPosition(posX, posY);
    setSelectedMicTab(targetMic);
    const updaterMap: Record<CloseMicId, (next: Partial<ShureSm57Params>) => void> = {
      'sm57-v30': onChangeSm57,
      'sm57-jaguar': onChangeSm57Jaguar,
      'lct440-bl': onChangeLct440Bl,
      'lct440-br': onChangeLct440Br,
    };
    updaterMap[targetMic]({ posX, posY, axis: analysis.axisFromNearest, irPosition: 'axis-blend' });
  };

  const v30Analysis = analyzeXPatternMicPosition(sm57Params.posX, sm57Params.posY);
  const jaguarAnalysis = analyzeXPatternMicPosition(sm57JaguarParams.posX, sm57JaguarParams.posY);
  const lct440BlAnalysis = analyzeXPatternMicPosition(lct440BlParams.posX, lct440BlParams.posY);
  const lct440BrAnalysis = analyzeXPatternMicPosition(lct440BrParams.posX, lct440BrParams.posY);

  const v30MicPos = projectGrillePoint(sm57Params.posX, sm57Params.posY);
  const jaguarMicPos = projectGrillePoint(sm57JaguarParams.posX, sm57JaguarParams.posY);
  const lct440BlMicPos = projectGrillePoint(lct440BlParams.posX, lct440BlParams.posY);
  const lct440BrMicPos = projectGrillePoint(lct440BrParams.posX, lct440BrParams.posY);

  const animatedV30Pose = useAnimatedMicPose(
    { xPct: v30MicPos.xPct, yPct: v30MicPos.yPct, distance: sm57Params.distance },
    draggingMic === 'sm57-v30'
  );
  const animatedJaguarPose = useAnimatedMicPose(
    { xPct: jaguarMicPos.xPct, yPct: jaguarMicPos.yPct, distance: sm57JaguarParams.distance },
    draggingMic === 'sm57-jaguar'
  );
  const animatedLct440BlPose = useAnimatedMicPose(
    { xPct: lct440BlMicPos.xPct, yPct: lct440BlMicPos.yPct, distance: lct440BlParams.distance },
    draggingMic === 'lct440-bl'
  );
  const animatedLct440BrPose = useAnimatedMicPose(
    { xPct: lct440BrMicPos.xPct, yPct: lct440BrMicPos.yPct, distance: lct440BrParams.distance },
    draggingMic === 'lct440-br'
  );

  const formatDragBadge = (
    prefix: string,
    analysis: ReturnType<typeof analyzeXPatternMicPosition>
  ) => {
    if (analysis.isBlendZone) {
      const jPct = Math.round(analysis.jaguarWeight * 100);
      return `${prefix} · V30 ${100 - jPct}/JAG ${jPct}`;
    }
    return `${prefix} · ${analysis.nearestSpeaker.shortLabel} ${analysis.nearestSpeaker.shortModel.toUpperCase()}`;
  };

  const makeMicPointerHandlers = (micId: CloseMicId, currentPos: { xPct: number; yPct: number }) => ({
    onPointerDownMic: (e: React.PointerEvent<SVGGElement>) => {
      e.stopPropagation();
      const el = sceneRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const pointerXPct = ((e.clientX - rect.left) / rect.width) * 100;
        const pointerYPct = ((e.clientY - rect.top) / rect.height) * 100;
        micGrabOffsetRef.current = {
          dxPct: currentPos.xPct - pointerXPct,
          dyPct: currentPos.yPct - pointerYPct,
        };
      } else {
        micGrabOffsetRef.current = { dxPct: 0, dyPct: 0 };
      }
      setDraggingMic(micId);
      setSelectedMicTab(micId);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMoveMic: (e: React.PointerEvent<SVGGElement>) => {
      if (draggingMic !== micId) return;
      e.stopPropagation();
      updateMicFromPointer(micId, e.clientX, e.clientY, true);
    },
    onPointerUpMic: () => {
      setDraggingMic((cur) => (cur === micId ? null : cur));
      micGrabOffsetRef.current = { dxPct: 0, dyPct: 0 };
    },
  });

  const v30Handlers = makeMicPointerHandlers('sm57-v30', v30MicPos);
  const jaguarHandlers = makeMicPointerHandlers('sm57-jaguar', jaguarMicPos);
  const lct440BlHandlers = makeMicPointerHandlers('lct440-bl', lct440BlMicPos);
  const lct440BrHandlers = makeMicPointerHandlers('lct440-br', lct440BrMicPos);

  // Active Close Mic panel bindings when any of the 4 close mics is selected
  const activeCloseMicId: CloseMicId =
    selectedMicTab === 'lct240' ? 'sm57-v30' : selectedMicTab;

  const closeMicMetaMap: Record<
    CloseMicId,
    {
      title: string;
      params: ShureSm57Params;
      updater: (next: Partial<ShureSm57Params>) => void;
      analysis: ReturnType<typeof analyzeXPatternMicPosition>;
      isLct440: boolean;
      btnActiveCls: string;
      textAccentCls: string;
      tabActiveCls: string;
    }
  > = {
    'sm57-v30': {
      title: 'Shure SM57 #1 (Celestion)',
      params: sm57Params,
      updater: onChangeSm57,
      analysis: v30Analysis,
      isLct440: false,
      btnActiveCls:
        'border border-emerald-500/55 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 focus-visible:ring-emerald-400',
      textAccentCls: 'text-emerald-300',
      tabActiveCls: 'bg-zinc-800 text-emerald-300 shadow-sm focus-visible:ring-emerald-400',
    },
    'sm57-jaguar': {
      title: 'Shure SM57 #2 (Jaguar CFH)',
      params: sm57JaguarParams,
      updater: onChangeSm57Jaguar,
      analysis: jaguarAnalysis,
      isLct440: false,
      btnActiveCls:
        'border border-amber-500/55 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 focus-visible:ring-amber-400',
      textAccentCls: 'text-amber-300',
      tabActiveCls: 'bg-zinc-800 text-amber-300 shadow-sm focus-visible:ring-amber-400',
    },
    'lct440-bl': {
      title: 'Lewitt LCT 440 #1 (Low End)',
      params: lct440BlParams,
      updater: onChangeLct440Bl,
      analysis: lct440BlAnalysis,
      isLct440: true,
      btnActiveCls:
        'border border-cyan-500/55 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 focus-visible:ring-cyan-400',
      textAccentCls: 'text-cyan-300',
      tabActiveCls: 'bg-zinc-800 text-cyan-300 shadow-sm focus-visible:ring-cyan-400',
    },
    'lct440-br': {
      title: 'Lewitt LCT 440 #2 (Low End)',
      params: lct440BrParams,
      updater: onChangeLct440Br,
      analysis: lct440BrAnalysis,
      isLct440: true,
      btnActiveCls:
        'border border-rose-500/55 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 focus-visible:ring-rose-400',
      textAccentCls: 'text-rose-300',
      tabActiveCls: 'bg-zinc-800 text-rose-300 shadow-sm focus-visible:ring-rose-400',
    },
  };

  const activeCloseMeta = closeMicMetaMap[activeCloseMicId];
  const activeCloseParams = activeCloseMeta.params;
  const activeCloseUpdater = activeCloseMeta.updater;
  const activeCloseAnalysis = activeCloseMeta.analysis;

  const distanceInches = (0.5 + activeCloseParams.distance * 5.5).toFixed(1);
  const activeIrRef =
    activeCloseParams.irPosition === 'axis-blend'
      ? `Hesu T75 Blend (${Math.round(activeCloseParams.axis * 100)}%)`
      : (SM57_IR_PRESETS.find((p) => p.id === activeCloseParams.irPosition)?.refName ??
          'Mesa 4×12 Pos 1');

  const activeSpeakerSubtitle = activeCloseAnalysis.isBlendZone
    ? `X-Blend · V30 ${Math.round((1 - activeCloseAnalysis.jaguarWeight) * 100)}% / Jaguar ${Math.round(activeCloseAnalysis.jaguarWeight * 100)}%`
    : `${activeCloseAnalysis.nearestSpeaker.shortLabel} — ${activeCloseAnalysis.nearestSpeaker.modelName}`;

  return (
    <div
      ref={containerRef}
      className="relative w-full flex-1 min-h-[560px] overflow-hidden bg-[#0b0c0f]"
    >
      {/* FULL-BLEED STUDIO ROOM STAGE + ALIGNED INTERACTIVE LAYER */}
      <div
        ref={sceneRef}
        className="absolute"
        style={
          coverBox
            ? {
                left: `${coverBox.left}px`,
                top: `${coverBox.top}px`,
                width: `${coverBox.width}px`,
                height: `${coverBox.height}px`,
              }
            : { inset: 0 }
        }
      >
        <img
          src={cabinetRoomCleanBg}
          alt="Studio isolation room with amplifier stack, grim reaper 4x12 X-pattern cabinet, LCT240 Room condenser mic, guitars, and outboard racks"
          referrerPolicy="no-referrer"
          draggable={false}
          className="h-full w-full object-fill select-none"
        />

        {/* Subtle edge vignette so overlaid HUD controls remain crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(8,9,12,0.22) 0%, transparent 18%, transparent 82%, rgba(8,9,12,0.55) 100%)',
          }}
        />

        {/* Full 4x12 X-Pattern Speaker Grille Hit Zone mapped over the 3/4 cabinet cloth */}
        <div
          role="application"
          aria-label="4x12 X-Pattern speaker grille (2 Celestion V30 + 2 Randall Jaguar CFH) — click or drag to position the selected close microphone"
          onPointerDown={(e) => {
            micGrabOffsetRef.current = { dxPct: 0, dyPct: 0 };
            let targetMic: CloseMicId =
              selectedMicTab === 'lct240' ? 'sm57-v30' : selectedMicTab;
            if (selectedMicTab === 'lct240' && sceneRef.current) {
              const rect = sceneRef.current.getBoundingClientRect();
              const xPct = ((e.clientX - rect.left) / rect.width) * 100;
              const yPct = ((e.clientY - rect.top) / rect.height) * 100;
              const candidates: Array<{ id: CloseMicId; dist: number }> = [
                { id: 'sm57-v30', dist: Math.hypot(xPct - v30MicPos.xPct, yPct - v30MicPos.yPct) },
                { id: 'sm57-jaguar', dist: Math.hypot(xPct - jaguarMicPos.xPct, yPct - jaguarMicPos.yPct) },
                { id: 'lct440-bl', dist: Math.hypot(xPct - lct440BlMicPos.xPct, yPct - lct440BlMicPos.yPct) },
                { id: 'lct440-br', dist: Math.hypot(xPct - lct440BrMicPos.xPct, yPct - lct440BrMicPos.yPct) },
              ];
              candidates.sort((a, b) => a.dist - b.dist);
              targetMic = candidates[0].id;
            }
            grilleDragTargetRef.current = targetMic;
            setDraggingMic(targetMic);
            e.currentTarget.setPointerCapture(e.pointerId);
            updateMicFromPointer(targetMic, e.clientX, e.clientY, false);
          }}
          onPointerMove={(e) => {
            if (draggingMic) {
              updateMicFromPointer(grilleDragTargetRef.current, e.clientX, e.clientY, false);
            }
          }}
          onPointerUp={() => setDraggingMic(null)}
          onPointerCancel={() => setDraggingMic(null)}
          className="absolute inset-0 z-10 cursor-crosshair select-none"
          style={{
            clipPath: `polygon(${GRILLE_CORNERS.tl.x}% ${GRILLE_CORNERS.tl.y}%, ${GRILLE_CORNERS.tr.x}% ${GRILLE_CORNERS.tr.y}%, ${GRILLE_CORNERS.br.x}% ${GRILLE_CORNERS.br.y}%, ${GRILLE_CORNERS.bl.x}% ${GRILLE_CORNERS.bl.y}%)`,
          }}
        >
          {/* 4x12 X-Pattern Speaker Centers & Cone Guides visible while dragging any close mic */}
          {draggingMic &&
            CAB_X_PATTERN_SPEAKERS.map((spk) => {
              const pt = projectGrillePoint(spk.x, spk.y);
              const isJaguar = spk.model === 'jaguar';
              const dragAnalysisMap: Record<CloseMicId, ReturnType<typeof analyzeXPatternMicPosition>> = {
                'sm57-v30': v30Analysis,
                'sm57-jaguar': jaguarAnalysis,
                'lct440-bl': lct440BlAnalysis,
                'lct440-br': lct440BrAnalysis,
              };
              const isTargetOfDrag = dragAnalysisMap[draggingMic].nearestSpeaker.id === spk.id;
              return (
                <div
                  key={spk.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${pt.xPct}%`, top: `${pt.yPct}%` }}
                >
                  <div
                    className={`flex h-20 w-20 items-center justify-center rounded-full border border-dashed transition-opacity ${
                      isJaguar
                        ? isTargetOfDrag
                          ? 'border-amber-400/80 bg-amber-400/[0.08]'
                          : 'border-amber-400/35 bg-black/15'
                        : isTargetOfDrag
                          ? 'border-emerald-400/80 bg-emerald-400/[0.08]'
                          : 'border-emerald-400/35 bg-black/15'
                    }`}
                  >
                    <div
                      className={`h-2.5 w-2.5 rounded-full border ${
                        isJaguar
                          ? 'border-amber-300 bg-amber-950/90'
                          : 'border-emerald-300 bg-emerald-950/90'
                      }`}
                    />
                  </div>
                  <span
                    className={`mt-0.5 block text-center font-mono text-[9.5px] font-semibold tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${
                      isJaguar ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {spk.shortLabel} · {spk.shortModel.toUpperCase()}
                  </span>
                </div>
              );
            })}
        </div>

        {/* Articulated Shure SM57 #1 (Upper-Left Stand — Celestion Vintage 30) */}
        <ArticulatedCabinetMicRig
          idPrefix="sm57-v30"
          micModel="sm57"
          standSide="left"
          standTier="upper"
          accent="emerald"
          shortBadge="57 #1 · V30"
          dragLabel={formatDragBadge('57 #1', v30Analysis)}
          pose={animatedV30Pose}
          enabled={sm57Params.enabled}
          selected={selectedMicTab === 'sm57-v30'}
          audioRunning={audioRunning}
          dragging={draggingMic === 'sm57-v30'}
          {...v30Handlers}
        />

        {/* Articulated Shure SM57 #2 (Upper-Right Stand — Randall Jaguar CFH) */}
        <ArticulatedCabinetMicRig
          idPrefix="sm57-jaguar"
          micModel="sm57"
          standSide="right"
          standTier="upper"
          accent="amber"
          shortBadge="57 #2 · JAG"
          dragLabel={formatDragBadge('57 #2', jaguarAnalysis)}
          pose={animatedJaguarPose}
          enabled={sm57JaguarParams.enabled}
          selected={selectedMicTab === 'sm57-jaguar'}
          audioRunning={audioRunning}
          dragging={draggingMic === 'sm57-jaguar'}
          {...jaguarHandlers}
        />

        {/* Articulated Lewitt LCT 440 PURE #1 (Lower-Left Stand — Bottom-Left Jaguar Low-End) */}
        <ArticulatedCabinetMicRig
          idPrefix="lct440-bl"
          micModel="lct440"
          standSide="left"
          standTier="lower"
          accent="cyan"
          shortBadge="440 #1 · LOW"
          dragLabel={formatDragBadge('440 #1', lct440BlAnalysis)}
          pose={animatedLct440BlPose}
          enabled={lct440BlParams.enabled}
          selected={selectedMicTab === 'lct440-bl'}
          audioRunning={audioRunning}
          dragging={draggingMic === 'lct440-bl'}
          {...lct440BlHandlers}
        />

        {/* Articulated Lewitt LCT 440 PURE #2 (Lower-Right Stand — Bottom-Right V30 Low-End) */}
        <ArticulatedCabinetMicRig
          idPrefix="lct440-br"
          micModel="lct440"
          standSide="right"
          standTier="lower"
          accent="rose"
          shortBadge="440 #2 · LOW"
          dragLabel={formatDragBadge('440 #2', lct440BrAnalysis)}
          pose={animatedLct440BrPose}
          enabled={lct440BrParams.enabled}
          selected={selectedMicTab === 'lct440-br'}
          audioRunning={audioRunning}
          dragging={draggingMic === 'lct440-br'}
          {...lct440BrHandlers}
        />

        {/* Interactive LCT240 Room Condenser Mic Hotspot */}
        <Lct240RoomHotspot
          roomMicParams={roomMicParams}
          audioRunning={audioRunning}
          selected={micPanelOpen && selectedMicTab === 'lct240'}
          onSelect={() => {
            setSelectedMicTab('lct240');
            setMicPanelOpen(true);
          }}
        />
      </div>

      {/* IN-SCENE FLOATING RIGHT: Collapsible Studio Microphone Choices & Levels Menu */}
      <div className="absolute top-4 right-4 z-40 flex max-h-[calc(100%-2rem)] w-[372px] max-w-[calc(100%-2rem)] flex-col rounded-xl border border-zinc-700/75 bg-[#0e1015]/88 shadow-[0_24px_60px_rgba(0,0,0,0.88)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => setMicPanelOpen((prev) => !prev)}
          aria-expanded={micPanelOpen}
          aria-controls="cabinet-mic-module-body"
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-5 py-3.5 text-left transition-colors hover:bg-white/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-sm font-semibold tracking-tight text-zinc-100">
              Microphones
            </span>
            <span className="truncate font-mono text-[10.5px] text-zinc-400">
              2×57 · 2×440 · Room{' '}
              {roomMicParams.enabled ? `${Math.round(roomMicParams.mix * 100)}%` : 'Off'}
            </span>
          </div>
          {micPanelOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
        </button>

        {micPanelOpen && (
          <div
            id="cabinet-mic-module-body"
            className="overflow-y-auto border-t border-zinc-800/80 px-5 pt-4 pb-5"
          >
            {/* 5-Microphone Selector Tabs: Top Row 2x SM57 | Bottom Row 2x LCT 440 Low-End + LCT240 Room */}
            <div
              role="tablist"
              aria-label="Cabinet Room Microphones"
              className="mb-4 space-y-1 rounded-lg bg-zinc-950 p-1 ring-1 ring-zinc-800"
            >
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMicTab === 'sm57-v30'}
                  onClick={() => setSelectedMicTab('sm57-v30')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    selectedMicTab === 'sm57-v30'
                      ? 'bg-zinc-800 text-emerald-300 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      sm57Params.enabled ? 'bg-emerald-400' : 'bg-zinc-600'
                    }`}
                  />
                  SM57 #1 · V30
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMicTab === 'sm57-jaguar'}
                  onClick={() => setSelectedMicTab('sm57-jaguar')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    selectedMicTab === 'sm57-jaguar'
                      ? 'bg-zinc-800 text-amber-300 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      sm57JaguarParams.enabled ? 'bg-amber-400' : 'bg-zinc-600'
                    }`}
                  />
                  SM57 #2 · Jag
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMicTab === 'lct440-bl'}
                  onClick={() => setSelectedMicTab('lct440-bl')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    selectedMicTab === 'lct440-bl'
                      ? 'bg-zinc-800 text-cyan-300 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      lct440BlParams.enabled ? 'bg-cyan-400' : 'bg-zinc-600'
                    }`}
                  />
                  440 #1
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMicTab === 'lct440-br'}
                  onClick={() => setSelectedMicTab('lct440-br')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
                    selectedMicTab === 'lct440-br'
                      ? 'bg-zinc-800 text-rose-300 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      lct440BrParams.enabled ? 'bg-rose-400' : 'bg-zinc-600'
                    }`}
                  />
                  440 #2
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedMicTab === 'lct240'}
                  onClick={() => setSelectedMicTab('lct240')}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    selectedMicTab === 'lct240'
                      ? 'bg-zinc-800 text-sky-300 shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      roomMicParams.enabled && roomMicParams.mix > 0
                        ? 'bg-sky-400'
                        : 'bg-zinc-600'
                    }`}
                  />
                  LCT240
                </button>
              </div>
            </div>

            {selectedMicTab !== 'lct240' ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3.5">
                  <div className="min-w-0">
                    <h1 className="text-base font-semibold tracking-tight text-zinc-100">
                      {activeCloseMeta.title}
                    </h1>
                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {activeSpeakerSubtitle}
                    </p>
                    {activeCloseMeta.isLct440 && (
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        1&quot; Gold Condenser · Low-End Capture · 46 Hz–4.5 kHz
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => activeCloseUpdater({ enabled: !activeCloseParams.enabled })}
                    aria-pressed={activeCloseParams.enabled}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                      activeCloseParams.enabled
                        ? activeCloseMeta.btnActiveCls
                        : 'border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200 focus-visible:ring-zinc-400'
                    }`}
                  >
                    {activeCloseParams.enabled ? 'Mic Active' : 'Muted'}
                  </button>
                </div>

                {/* 4x12 X-Pattern Interactive Speaker Grid (2x Celestion V30 + 2x Randall Jaguar CFH) */}
                <div className="mt-3.5 rounded-lg border border-zinc-800 bg-zinc-950/90 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-tight text-zinc-200">
                      4×12 X-Pattern Baffle
                    </span>
                    {activeCloseAnalysis.nearestSpeaker.model === 'v30' ? (
                      <button
                        type="button"
                        onClick={() => setShowV30Datasheet((prev) => !prev)}
                        className="shrink-0 cursor-pointer rounded border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[10.5px] font-medium text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                      >
                        {showV30Datasheet ? 'Hide V30 Spec' : 'V30 Spec'}
                      </button>
                    ) : (
                      <span className="shrink-0 font-mono text-[10px] font-medium text-amber-300/90">
                        Cowboys From Hell
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {CAB_X_PATTERN_SPEAKERS.map((spk) => {
                      const hasMic1 = v30Analysis.nearestSpeaker.id === spk.id && !v30Analysis.isBlendZone;
                      const hasMic2 = jaguarAnalysis.nearestSpeaker.id === spk.id && !jaguarAnalysis.isBlendZone;
                      const hasMic3 = lct440BlAnalysis.nearestSpeaker.id === spk.id && !lct440BlAnalysis.isBlendZone;
                      const hasMic4 = lct440BrAnalysis.nearestSpeaker.id === spk.id && !lct440BrAnalysis.isBlendZone;
                      const isActiveTarget = activeCloseAnalysis.nearestSpeaker.id === spk.id;
                      const isJaguar = spk.model === 'jaguar';

                      return (
                        <button
                          key={spk.id}
                          type="button"
                          onClick={() => {
                            const { posX, posY } = positionOnSpeaker(spk, activeCloseParams.axis);
                            activeCloseUpdater({ posX, posY });
                          }}
                          className={`group flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                            isActiveTarget
                              ? isJaguar
                                ? 'border-amber-500/60 bg-amber-500/10 focus-visible:ring-amber-400'
                                : 'border-emerald-500/60 bg-emerald-500/10 focus-visible:ring-emerald-400'
                              : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-600 focus-visible:ring-zinc-400'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="block font-mono text-[10px] font-bold text-zinc-400">
                              {spk.shortLabel}
                            </span>
                            <span
                              className={`block truncate text-[11px] font-semibold ${
                                isJaguar ? 'text-amber-200' : 'text-emerald-200'
                              }`}
                            >
                              {spk.shortModel}
                            </span>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center justify-end gap-0.5">
                            {hasMic1 && (
                              <span
                                title="SM57 #1 positioned here"
                                className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/25 font-mono text-[9px] font-bold text-emerald-300 ring-1 ring-emerald-400/60"
                              >
                                1
                              </span>
                            )}
                            {hasMic2 && (
                              <span
                                title="SM57 #2 positioned here"
                                className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-500/25 font-mono text-[9px] font-bold text-amber-300 ring-1 ring-amber-400/60"
                              >
                                2
                              </span>
                            )}
                            {hasMic3 && (
                              <span
                                title="LCT 440 #1 (Low End) positioned here"
                                className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500/25 font-mono text-[9px] font-bold text-cyan-300 ring-1 ring-cyan-400/60"
                              >
                                3
                              </span>
                            )}
                            {hasMic4 && (
                              <span
                                title="LCT 440 #2 (Low End) positioned here"
                                className="flex h-4 w-4 items-center justify-center rounded-full bg-rose-500/25 font-mono text-[9px] font-bold text-rose-300 ring-1 ring-rose-400/60"
                              >
                                4
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-2 font-mono text-[10px] text-zinc-400">
                    {activeCloseAnalysis.nearestSpeaker.specsLine}
                  </p>

                  {showV30Datasheet && activeCloseAnalysis.nearestSpeaker.model === 'v30' && (
                    <div className="mt-2.5 overflow-hidden rounded-md border border-zinc-800 bg-white">
                      <img
                        src="/assets/aistudio/image_ee1ee080.png"
                        alt="Celestion Classic Vintage 30 specification sheet and 20Hz-20kHz frequency response curve"
                        referrerPolicy="no-referrer"
                        className="w-full object-contain"
                      />
                    </div>
                  )}
                </div>

                {/* Close Mic IR Capture Positions */}
                <div className="mt-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-300">IR Mic Position</span>
                    <span className={`font-mono text-[11px] ${activeCloseMeta.textAccentCls}`}>
                      {activeIrRef}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1 rounded-lg bg-zinc-950 p-1 ring-1 ring-zinc-800">
                    {SM57_IR_PRESETS.map((preset) => {
                      const active = activeCloseParams.irPosition === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            const { posX, posY } = positionOnSpeaker(
                              activeCloseAnalysis.nearestSpeaker,
                              preset.axis
                            );
                            activeCloseUpdater({
                              irPosition: preset.id,
                              axis: preset.axis,
                              posX,
                              posY,
                            });
                          }}
                          className={`cursor-pointer rounded-md px-1 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                            active
                              ? activeCloseMeta.tabActiveCls
                              : 'text-zinc-400 hover:text-zinc-200 focus-visible:ring-zinc-400'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* SM57 Mix Level, Cap-to-Edge Axis & Grille Distance */}
                <div className="mt-3.5 space-y-3.5">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label htmlFor="sm57-level-slider" className="font-medium text-zinc-300">
                        Close Mic Level
                      </label>
                      <span className="font-mono text-zinc-300">
                        {Math.round(activeCloseParams.level * 100)}%
                      </span>
                    </div>
                    <input
                      id="sm57-level-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={activeCloseParams.level}
                      onChange={(e) => activeCloseUpdater({ level: parseFloat(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label htmlFor="sm57-axis-slider" className="font-medium text-zinc-300">
                        {activeCloseAnalysis.nearestSpeaker.shortLabel} Cap → Edge Axis (IR Blend)
                      </label>
                      <span className="font-mono text-zinc-300">
                        {Math.round(activeCloseParams.axis * 100)}%
                      </span>
                    </div>
                    <input
                      id="sm57-axis-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={activeCloseParams.axis}
                      onChange={(e) => {
                        const axis = parseFloat(e.target.value);
                        const { posX, posY } = positionOnSpeaker(
                          activeCloseAnalysis.nearestSpeaker,
                          axis
                        );
                        activeCloseUpdater({
                          axis,
                          posX,
                          posY,
                          irPosition: 'axis-blend',
                        });
                      }}
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label htmlFor="sm57-dist-slider" className="font-medium text-zinc-300">
                        Grille Distance (Proximity)
                      </label>
                      <span className="font-mono text-zinc-300">{distanceInches}"</span>
                    </div>
                    <input
                      id="sm57-dist-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={activeCloseParams.distance}
                      onChange={(e) =>
                        activeCloseUpdater({ distance: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
                  <div>
                    <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
                      LCT240 Room
                    </h1>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      4×12 X-Pattern (2× V30 + 2× Randall Jaguar CFH) ·{' '}
                      {Math.round(roomMicParams.roomSizeSqFt)} sq ft Room
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeRoomMic({ enabled: !roomMicParams.enabled })}
                    aria-pressed={roomMicParams.enabled}
                    className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      roomMicParams.enabled
                        ? 'border border-sky-500/55 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                        : 'border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {roomMicParams.enabled ? 'Room Active' : 'Muted'}
                  </button>
                </div>

                {/* Polar Pattern Selector */}
                <div className="mt-5">
                  <span className="text-xs font-medium text-zinc-300">
                    Polar Pattern (Room Reflection Ratio)
                  </span>
                  <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-zinc-950 p-1 ring-1 ring-zinc-800">
                    {(
                      [
                        ['cardioid', 'Cardioid'],
                        ['wide-cardioid', 'Wide'],
                        ['omni', 'Omni'],
                      ] as Array<[Lct240PolarPattern, string]>
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onChangeRoomMic({ polarPattern: val })}
                        className={`cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                          roomMicParams.polarPattern === val
                            ? 'bg-zinc-800 text-sky-300 shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Room Mix, Room Size (90–130 sq ft) & Room Distance Sliders */}
                <div className="mt-5 space-y-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label htmlFor="lct240-mix-slider" className="font-medium text-zinc-300">
                        Room Mic Mix
                      </label>
                      <span className="font-mono text-zinc-300">
                        {Math.round(roomMicParams.mix * 100)}%
                      </span>
                    </div>
                    <input
                      id="lct240-mix-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={roomMicParams.mix}
                      onChange={(e) => onChangeRoomMic({ mix: parseFloat(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label htmlFor="lct240-room-size-slider" className="font-medium text-zinc-300">
                        Room Size (90–130 sq ft)
                      </label>
                      <span className="font-mono text-sky-300">
                        {Math.round(roomMicParams.roomSizeSqFt)} sq ft ·{' '}
                        {Math.sqrt(roomMicParams.roomSizeSqFt / 1.22).toFixed(1)}×
                        {(
                          roomMicParams.roomSizeSqFt /
                          Math.sqrt(roomMicParams.roomSizeSqFt / 1.22)
                        ).toFixed(1)}{' '}
                        ft
                      </span>
                    </div>
                    <input
                      id="lct240-room-size-slider"
                      type="range"
                      min={90}
                      max={130}
                      step={1}
                      value={roomMicParams.roomSizeSqFt}
                      onChange={(e) =>
                        onChangeRoomMic({ roomSizeSqFt: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label htmlFor="lct240-dist-slider" className="font-medium text-zinc-300">
                        Room Distance from Cab
                      </label>
                      <span className="font-mono text-zinc-300">
                        {roomMicParams.distanceFt.toFixed(1)} ft ·{' '}
                        {((roomMicParams.distanceFt / 1125) * 1000).toFixed(1)} ms
                      </span>
                    </div>
                    <input
                      id="lct240-dist-slider"
                      type="range"
                      min={2}
                      max={10}
                      step={0.5}
                      value={roomMicParams.distanceFt}
                      onChange={(e) =>
                        onChangeRoomMic({ distanceFt: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>

                {/* LCT240 Room Condenser Specifications */}
                <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-zinc-800 pt-4 text-xs">
                  <div>
                    <dt className="text-zinc-500">Capsule</dt>
                    <dd className="font-mono text-zinc-200">17 mm Condenser</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Cabinet Sum</dt>
                    <dd className="font-mono text-zinc-200">50/50 V30 + Jaguar CFH</dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Room Volume</dt>
                    <dd className="font-mono text-zinc-200">
                      {Math.round(roomMicParams.roomSizeSqFt)} sq ft ·{' '}
                      {Math.round(roomMicParams.roomSizeSqFt * 8.5)} ft³
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Max SPL</dt>
                    <dd className="font-mono text-zinc-200">142 dB SPL</dd>
                  </div>
                </dl>
              </>
            )}

            {/* Quiet 5-Mic Blend Summary */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-1 border-t border-zinc-800/70 pt-3 font-mono text-[10px] text-zinc-400">
              <span className="text-emerald-300/90">
                57#1 {sm57Params.enabled ? `${Math.round(sm57Params.level * 100)}%` : 'Off'}
              </span>
              <span className="text-amber-300/90">
                57#2 {sm57JaguarParams.enabled ? `${Math.round(sm57JaguarParams.level * 100)}%` : 'Off'}
              </span>
              <span className="text-cyan-300/90">
                440#1 {lct440BlParams.enabled ? `${Math.round(lct440BlParams.level * 100)}%` : 'Off'}
              </span>
              <span className="text-rose-300/90">
                440#2 {lct440BrParams.enabled ? `${Math.round(lct440BrParams.level * 100)}%` : 'Off'}
              </span>
              <span className="text-sky-300/90">
                Rm {roomMicParams.enabled ? `${Math.round(roomMicParams.mix * 100)}%` : 'Off'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Quiet inline hardware specs overlaid inside bottom-left of studio floor */}
      <div className="pointer-events-none absolute bottom-3 left-4 z-20 hidden flex-wrap items-center gap-2.5 rounded-md border border-white/[0.06] bg-black/55 px-3 py-1.5 font-mono text-[11px] text-zinc-300 backdrop-blur-sm sm:flex">
        <span>4×12 X-Pattern · 2× Celestion V30 · 2× Randall Jaguar (CFH)</span>
        <span aria-hidden="true" className="text-zinc-500">·</span>
        <span>240Wrms</span>
        <span aria-hidden="true" className="text-zinc-500">·</span>
        <span>2× SM57 + 2× LCT440 + LCT240</span>
      </div>
    </div>
  );
};
