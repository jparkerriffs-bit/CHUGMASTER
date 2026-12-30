import React, { useCallback, useId, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { VitaminDBand, VitaminDParams } from './types';
import { CrystalJewelLed } from '../shared/CrystalJewelLed';
import vitaminDFaceplate from '../../assets/images/vitamin_d_no_mario_1798557653442.jpg';

interface VitaminDPedalProps {
  params: VitaminDParams;
  envelopeLevel: number;
  overloadLevel: number;
  audioRunning: boolean;
  onChangeParams: (next: Partial<VitaminDParams>) => void;
  onDetentClick?: () => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

const BAND_ORDER: ReadonlyArray<VitaminDBand> = ['lp', 'bp', 'hp', 'mix'];
const BAND_ANGLES: Record<VitaminDBand, number> = {
  lp: -54,
  bp: -18,
  hp: 18,
  mix: 54,
};
const BAND_LABELS: Record<VitaminDBand, string> = {
  lp: 'LP (Low-Pass)',
  bp: 'BP (Band-Pass)',
  hp: 'HP (High-Pass)',
  mix: 'MIX (BP + Dry)',
};

interface FlutedKnobPalette {
  highlight: string;
  mid: string;
  dark: string;
  rim: string;
}

const VITD_KNOB_BLUE: FlutedKnobPalette = {
  highlight: '#3b82f6',
  mid: '#1550b8',
  dark: '#0a2564',
  rim: '#07173d',
};

const VITD_KNOB_YELLOW: FlutedKnobPalette = {
  highlight: '#fde047',
  mid: '#e5b30f',
  dark: '#8c6205',
  rim: '#593d03',
};

const VITD_KNOB_RED: FlutedKnobPalette = {
  highlight: '#f87171',
  mid: '#dc2626',
  dark: '#7f1d1d',
  rim: '#450a0a',
};

interface DrMarioKnobProps {
  id: string;
  label: string;
  size: number;
  left: number;
  top: number;
  angleDeg: number;
  ariaValueNow: number;
  ariaValueText: string;
  palette: FlutedKnobPalette;
  onDragDeltaNorm?: (norm: number) => void;
  currentNorm?: number;
  defaultNorm?: number;
  onStepBand?: (dir: 1 | -1) => void;
  onClickBand?: () => void;
  isSelector?: boolean;
}

const DrMarioFlutedKnob: React.FC<DrMarioKnobProps> = ({
  id,
  label,
  size,
  left,
  top,
  angleDeg,
  ariaValueNow,
  ariaValueText,
  palette,
  onDragDeltaNorm,
  currentNorm = 0.5,
  defaultNorm = 0.5,
  onStepBand,
  onClickBand,
  isSelector = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const startYRef = useRef(0);
  const startNormRef = useRef(currentNorm);
  const movedRef = useRef(false);

  const commitNorm = useCallback(
    (next: number) => {
      onDragDeltaNorm?.(Math.max(0, Math.min(1, next)));
    },
    [onDragDeltaNorm]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    movedRef.current = false;
    startYRef.current = e.clientY;
    startNormRef.current = currentNorm;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    const dy = startYRef.current - e.clientY;
    if (Math.abs(dy) > 3) {
      movedRef.current = true;
    }
    if (isSelector) {
      if (Math.abs(dy) >= 22) {
        onStepBand?.(dy > 0 ? 1 : -1);
        startYRef.current = e.clientY;
      }
      return;
    }
    const sensitivity = e.shiftKey ? 360 : 125;
    commitNorm(startNormRef.current + dy / sensitivity);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    if (isSelector && !movedRef.current) {
      onClickBand?.();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSelector) {
      onStepBand?.(e.deltaY < 0 ? 1 : -1);
      return;
    }
    const step = e.shiftKey ? 0.015 : 0.05;
    commitNorm(currentNorm + (e.deltaY < 0 ? step : -step));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isSelector) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        onStepBand?.(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        onStepBand?.(-1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClickBand?.();
      }
      return;
    }
    const step = e.shiftKey ? 0.02 : 0.06;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      commitNorm(currentNorm + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      commitNorm(currentNorm - step);
    }
  };

  return (
    <div
      id={id}
      role="slider"
      tabIndex={0}
      aria-label={`Vitamin D ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={ariaValueNow}
      aria-valuetext={ariaValueText}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!isSelector) commitNorm(defaultNorm);
      }}
      style={{
        left: `${left}px`,
        top: `${top}px`,
        width: `${size}px`,
        height: `${size}px`,
        transform: 'translate(-50%, -50%)',
        forcedColorAdjust: 'none',
      }}
      className={`absolute z-20 touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
        isSelector ? 'cursor-pointer' : 'cursor-ns-resize'
      }`}
    >
      {(dragging || hovered) && (
        <div
          style={{ forcedColorAdjust: 'none' }}
          className="pointer-events-none absolute -top-8 left-1/2 z-40 -translate-x-1/2 rounded border-2 border-amber-300 bg-[#0b173d]/95 px-2.5 py-0.5 font-mono text-[12px] font-bold tracking-wider text-amber-200 whitespace-nowrap shadow-[0_4px_12px_rgba(0,0,0,0.85)]"
        >
          {label}: {ariaValueText}
        </div>
      )}

      {/* Photorealistic 6-Fluted Davies Stompbox Knob SVG matching Ph. DooM */}
      <svg
        viewBox="0 0 100 100"
        style={{ forcedColorAdjust: 'none' }}
        className="h-full w-full overflow-visible drop-shadow-[0_5px_6px_rgba(9,19,52,0.65)]"
      >
        <defs>
          <radialGradient id={`vd-knob-base-${uid}`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor={palette.highlight} />
            <stop offset="52%" stopColor={palette.mid} />
            <stop offset="100%" stopColor={palette.dark} />
          </radialGradient>
          <radialGradient id={`vd-knob-cap-${uid}`} cx="36%" cy="30%" r="68%">
            <stop offset="0%" stopColor={palette.highlight} />
            <stop offset="60%" stopColor={palette.mid} />
            <stop offset="100%" stopColor={palette.dark} />
          </radialGradient>
          <linearGradient id={`vd-knob-sheen-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
            <stop offset="45%" stopColor="rgba(255,255,255,0.04)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.34)" />
          </linearGradient>
        </defs>

        {/* Ground cast shadow ring */}
        <circle cx="50" cy="52" r="47" fill="rgba(8,18,48,0.52)" />

        <g transform={`rotate(${angleDeg} 50 50)`}>
          {/* Skirted 6-fluted Davies 1510 body */}
          <circle
            cx="50"
            cy="50"
            r="44.5"
            fill={`url(#vd-knob-base-${uid})`}
            stroke={palette.rim}
            strokeWidth="2.4"
          />

          {/* 6 sculpted concave finger flutes around perimeter */}
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 50 50)`}>
              <ellipse
                cx="50"
                cy="12.5"
                rx="11.5"
                ry="7.5"
                fill="rgba(0,0,0,0.22)"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="0.9"
              />
            </g>
          ))}

          {/* Raised beveled crown cap */}
          <circle
            cx="50"
            cy="50"
            r="32.5"
            fill={`url(#vd-knob-cap-${uid})`}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
          <circle
            cx="50"
            cy="50"
            r="32.5"
            fill={`url(#vd-knob-sheen-${uid})`}
          />

          {/* Crisp recessed white pointer indicator stripe */}
          <rect
            x="47.2"
            y="10.5"
            width="5.6"
            height="27"
            rx="2.6"
            fill="#f8fafc"
            stroke="rgba(0,0,0,0.45)"
            strokeWidth="0.9"
          />
        </g>
      </svg>
    </div>
  );
};

interface MiniToggleProps {
  left: number;
  top: number;
  checked: boolean;
  ariaLabel: string;
  title: string;
  leftTipColor: string;
  rightTipColor: string;
  onToggle: () => void;
}

const DrMarioToggleSwitch: React.FC<MiniToggleProps> = ({
  left,
  top,
  checked,
  ariaLabel,
  title,
  leftTipColor,
  rightTipColor,
  onToggle,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    title={title}
    onClick={(e) => {
      e.stopPropagation();
      onToggle();
    }}
    style={{
      left: `${left}px`,
      top: `${top}px`,
      width: '48px',
      height: '48px',
      transform: 'translate(-50%, -50%)',
      forcedColorAdjust: 'none',
    }}
    className="absolute z-20 flex cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
  >
    <svg viewBox="0 0 64 64" style={{ forcedColorAdjust: 'none' }} className="h-full w-full overflow-visible">
      <circle cx="32" cy="32" r="23" fill="#0e1e4a" stroke="#ffe047" strokeWidth="2.8" />
      <circle cx="32" cy="32" r="14" fill="#070e24" stroke="#60a5fa" strokeWidth="1.6" />
      <g className="transition-transform duration-150">
        {!checked ? (
          <>
            <path d="M 32 24.5 L 9 25.5 C 5 25.5 5 38.5 9 38.5 L 32 39.5 Z" fill="rgba(0,0,0,0.48)" transform="translate(2,3)" />
            <path d="M 32 24.5 L 9 25.5 C 5 25.5 5 38.5 9 38.5 L 32 39.5 Z" fill="#e2e8f0" stroke="#0e1e4a" strokeWidth="1.8" />
            <circle cx="11.5" cy="32" r="5.4" fill={leftTipColor} />
          </>
        ) : (
          <>
            <path d="M 32 24.5 L 55 25.5 C 59 25.5 59 38.5 55 38.5 L 32 39.5 Z" fill="rgba(0,0,0,0.48)" transform="translate(2,3)" />
            <path d="M 32 24.5 L 55 25.5 C 59 25.5 59 38.5 55 38.5 L 32 39.5 Z" fill="#e2e8f0" stroke="#0e1e4a" strokeWidth="1.8" />
            <circle cx="52.5" cy="32" r="5.4" fill={rightTipColor} />
          </>
        )}
      </g>
    </svg>
  </button>
);

export const VitaminDPedal: React.FC<VitaminDPedalProps> = ({
  params,
  envelopeLevel,
  overloadLevel,
  audioRunning,
  onChangeParams,
  onDetentClick,
  scale = 1,
  selected = false,
  expandedView = false,
  onRequestExpand,
}) => {
  const uid = useId().replace(/:/g, '');
  const [stompPressed, setStompPressed] = useState(false);

  const isActive = !params.bypassed;
  const ledLit = isActive && audioRunning;
  const envGlow = ledLit ? Math.min(1, 0.35 + envelopeLevel * 0.95) : 0;
  const overloadGlow =
    ledLit && overloadLevel > 0.08 ? Math.min(1, 0.35 + overloadLevel * 0.9) : 0;

  // Wide Q-Tron+ double-slot stompbox footprint (matches Ph. DooM 2-slot width)
  const baseW = 620;
  const baseH = 528;

  const stepBand = (dir: 1 | -1) => {
    const idx = BAND_ORDER.indexOf(params.band);
    const nextIdx = Math.max(0, Math.min(BAND_ORDER.length - 1, idx + dir));
    if (nextIdx !== idx) {
      onDetentClick?.();
      onChangeParams({ band: BAND_ORDER[nextIdx] });
    }
  };

  const cycleBand = () => {
    const idx = BAND_ORDER.indexOf(params.band);
    const nextIdx = (idx + 1) % BAND_ORDER.length;
    onDetentClick?.();
    onChangeParams({ band: BAND_ORDER[nextIdx] });
  };

  // Graduated Dr. Mario Megavitamin tick marks (blue -> yellow -> red) around big pill knobs
  const renderKnobTicks = (cx: number, cy: number, radius: number) => {
    const ticks: React.ReactNode[] = [];
    const total = 21;
    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      const deg = -135 + t * 270 - 90;
      const rad = (deg * Math.PI) / 180;
      const rIn = radius - 2;
      const rOut = radius + 7;
      const x1 = cx + Math.cos(rad) * rIn;
      const y1 = cy + Math.sin(rad) * rIn;
      const x2 = cx + Math.cos(rad) * rOut;
      const y2 = cy + Math.sin(rad) * rOut;
      const stroke = t < 0.33 ? '#1d74e8' : t < 0.67 ? '#f5b800' : '#e62429';
      ticks.push(
        <g key={i}>
          <line
            x1={x1.toFixed(1)}
            y1={y1.toFixed(1)}
            x2={x2.toFixed(1)}
            y2={y2.toFixed(1)}
            stroke="#0e1e4a"
            strokeWidth={i % 2 === 0 ? 5.8 : 4.0}
            strokeLinecap="round"
          />
          <line
            x1={x1.toFixed(1)}
            y1={y1.toFixed(1)}
            x2={x2.toFixed(1)}
            y2={y2.toFixed(1)}
            stroke={stroke}
            strokeWidth={i % 2 === 0 ? 3.2 : 2.1}
            strokeLinecap="round"
          />
        </g>
      );
    }
    return ticks;
  };

  // Big readable 4-way Q-Tron+ MODE selector badges arched over the 88px MODE pill knob (cx=94, cy=102)
  const modeStopItems: Array<{
    key: VitaminDBand;
    label: string;
    x: number;
    y: number;
    w: number;
    activeBg: string;
    activeText: string;
  }> = [
    { key: 'lp', label: 'LP', x: 35, y: 66, w: 32, activeBg: '#e62429', activeText: '#ffffff' },
    { key: 'bp', label: 'BP', x: 72, y: 45, w: 32, activeBg: '#1d74e8', activeText: '#ffffff' },
    { key: 'hp', label: 'HP', x: 112, y: 45, w: 32, activeBg: '#f5b800', activeText: '#0e1e4a' },
    { key: 'mix', label: 'MIX', x: 152, y: 66, w: 38, activeBg: '#10b981', activeText: '#ffffff' },
  ];

  return (
    <div
      style={{
        width: `${Math.round(baseW * scale)}px`,
        height: `${Math.round(baseH * scale)}px`,
        forcedColorAdjust: 'none',
      }}
      className="relative shrink-0 select-none"
    >
      <div
        style={{
          width: `${baseW}px`,
          height: `${baseH}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          forcedColorAdjust: 'none',
        }}
        className={`relative rounded-[18px] transition-shadow duration-150 ${
          selected && !expandedView
            ? 'ring-2 ring-amber-300/85 ring-offset-2 ring-offset-transparent'
            : ''
        }`}
      >
        {/* Left Side 1/4" OUT Chrome Jack Nut */}
        <div
          aria-hidden="true"
          style={{
            left: '-9px',
            top: '229px',
            width: '11px',
            height: '40px',
            background:
              'linear-gradient(180deg, #525866 0%, #e4e8f0 24%, #8a92a4 54%, #eef2f8 78%, #343944 100%)',
            forcedColorAdjust: 'none',
          }}
          className="pointer-events-none absolute rounded-l-[4px] border border-zinc-800/70 shadow-md"
        />

        {/* Right Side 1/4" IN Chrome Jack Nut */}
        <div
          aria-hidden="true"
          style={{
            right: '-9px',
            top: '229px',
            width: '11px',
            height: '40px',
            background:
              'linear-gradient(180deg, #525866 0%, #e4e8f0 24%, #8a92a4 54%, #eef2f8 78%, #343944 100%)',
            forcedColorAdjust: 'none',
          }}
          className="pointer-events-none absolute rounded-r-[4px] border border-zinc-800/70 shadow-md"
        />

        {/* Wide 620x528 Dr. Mario Clinical Tile Base + Unstretched Dr. Mario Pill Bottle Scene */}
        <div
          style={{
            backgroundColor: '#BDE1EF',
            forcedColorAdjust: 'none',
          }}
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px] border-[3px] border-[#0e1e4a] shadow-[0_20px_32px_rgba(0,0,0,0.84)]"
        >
          {/* Seamless 16-bit SNES Dr. Mario Clinical Hospital Tile Grid across full 620x528 */}
          <svg
            viewBox="0 0 620 528"
            width={baseW}
            height={baseH}
            style={{ forcedColorAdjust: 'none' }}
            className="absolute inset-0 h-full w-full"
          >
            <defs>
              <pattern
                id={`vd-snes-tiles-${uid}`}
                width="36"
                height="36"
                patternUnits="userSpaceOnUse"
              >
                <rect width="36" height="36" fill="#BDE1EF" />
                <rect x="0" y="0" width="36" height="2.4" fill="#E1F4F8" />
                <rect x="0" y="0" width="2.4" height="36" fill="#E1F4F8" />
                <rect x="0" y="33.8" width="36" height="2.2" fill="#92BED3" />
                <rect x="33.8" y="0" width="2.2" height="36" fill="#92BED3" />
              </pattern>
            </defs>
            <rect width="620" height="528" fill={`url(#vd-snes-tiles-${uid})`} />
          </svg>

          {/* Unstretched 16-Bit SNES Dr. Mario + Pill Bottle + 3 Viruses Art seamlessly blended on Lower-Right */}
          <div
            style={{
              left: '274px',
              top: '244px',
              width: '334px',
              height: '272px',
              WebkitMaskImage:
                'linear-gradient(to right, transparent 0%, black 9%, black 100%), linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
              WebkitMaskComposite: 'source-in',
              maskImage:
                'linear-gradient(to right, transparent 0%, black 9%, black 100%), linear-gradient(to bottom, transparent 0%, black 7%, black 100%)',
              maskComposite: 'intersect',
              forcedColorAdjust: 'none',
            }}
            className="absolute overflow-hidden"
          >
            <img
              src={vitaminDFaceplate}
              alt="Vitamin D Q-Envelope Filter"
              draggable={false}
              referrerPolicy="no-referrer"
              style={{
                width: '352px',
                height: '525px',
                left: '-9px',
                top: '-242px',
                maxWidth: 'none',
              }}
              className="absolute select-none"
            />
          </div>

          {/* Authentic Double Dr. Mario Arcade Frame Border (Navy + Red) around entire 620x528 face */}
          <div
            aria-hidden="true"
            style={{
              border: '4px solid #d91e26',
              boxShadow: 'inset 0 0 0 3px #0e1e4a',
              forcedColorAdjust: 'none',
            }}
            className="absolute inset-[3px] rounded-[13px]"
          />

          {/* Subtle top beveled enamel sheen */}
          <div
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(150deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 30%, rgba(0,0,0,0.16) 100%)',
              forcedColorAdjust: 'none',
            }}
            className="absolute inset-0"
          />
        </div>

        {/* Crisp Vector Dial Markings, Wide Q-Tron+ Control Labels & Giant Dr. Mario Arcade Signboard */}
        <svg
          viewBox="0 0 620 528"
          width={baseW}
          height={baseH}
          style={{ forcedColorAdjust: 'none' }}
          className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-hidden rounded-[18px]"
        >
          <defs>
            <linearGradient id={`vd-dm-title-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fff380" />
              <stop offset="52%" stopColor="#ffca28" />
              <stop offset="100%" stopColor="#f57c00" />
            </linearGradient>
            <linearGradient id={`vd-dm-mode-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#e62429" />
              <stop offset="34%" stopColor="#1d74e8" />
              <stop offset="68%" stopColor="#f5b800" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
          </defs>

          {/* Top-Left 24V DC Power Badge */}
          <g transform="translate(22, 14)">
            <rect
              x="0"
              y="0"
              width="76"
              height="22"
              rx="5"
              fill="rgba(255,255,255,0.92)"
              stroke="#0e1e4a"
              strokeWidth="2"
            />
            <text
              x="38"
              y="15"
              textAnchor="middle"
              fill="#0e1e4a"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              24V DC
            </text>
          </g>

          {/* Q-Tron+ OVERLOAD Badge (top right-center beside active LED) */}
          <g transform="translate(358, 13)">
            <rect
              x="0"
              y="0"
              width="124"
              height="24"
              rx="6"
              fill="#0c1a42"
              stroke={overloadGlow > 0.1 ? '#ff4d4f' : '#ffe047'}
              strokeWidth="2"
            />
            <text
              x="73"
              y="16.2"
              textAnchor="middle"
              fill={overloadGlow > 0.1 ? '#ff8587' : '#e2e8f0'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12"
              letterSpacing="1"
            >
              OVERLOAD
            </text>
          </g>

          {/* ROW 1 — 4 BIG MEGAVITAMIN PILL KNOBS: MODE (94), PEAK (238), GAIN (382), OUT (526) */}
          {/* 1. MODE (LP / BP / HP / MIX) */}
          <circle
            cx="94"
            cy="104"
            r="47"
            fill="rgba(255,255,255,0.68)"
            stroke="#0e1e4a"
            strokeWidth="7.5"
          />
          <circle
            cx="94"
            cy="104"
            r="47"
            fill="none"
            stroke={`url(#vd-dm-mode-${uid})`}
            strokeWidth="4.2"
          />
          {modeStopItems.map((item) => {
            const active = params.band === item.key;
            return (
              <g key={item.key}>
                <rect
                  x={item.x - item.w / 2}
                  y={item.y - 10}
                  width={item.w}
                  height="20"
                  rx="5"
                  fill={active ? item.activeBg : 'rgba(255,255,255,0.96)'}
                  stroke="#0e1e4a"
                  strokeWidth="2"
                />
                <text
                  x={item.x}
                  y={item.y + 4.2}
                  textAnchor="middle"
                  fill={active ? item.activeText : '#0e1e4a'}
                  fontFamily="monospace"
                  fontWeight="900"
                  fontSize="13"
                >
                  {item.label}
                </text>
              </g>
            );
          })}
          <rect
            x="54"
            y="153"
            width="80"
            height="23"
            rx="6"
            fill="#0e1e4a"
            stroke="#ffffff"
            strokeWidth="1.8"
          />
          <text
            x="94"
            y="169.5"
            textAnchor="middle"
            fill="#ffe047"
            fontFamily="monospace"
            fontWeight="900"
            fontSize="15.5"
            letterSpacing="1.4"
          >
            MODE
          </text>

          {/* 2. PEAK */}
          <g>{renderKnobTicks(238, 104, 47)}</g>
          <rect
            x="198"
            y="153"
            width="80"
            height="23"
            rx="6"
            fill="#0e1e4a"
            stroke="#ffffff"
            strokeWidth="1.8"
          />
          <text
            x="238"
            y="169.5"
            textAnchor="middle"
            fill="#ffe047"
            fontFamily="monospace"
            fontWeight="900"
            fontSize="15.5"
            letterSpacing="1.4"
          >
            PEAK
          </text>

          {/* 3. GAIN */}
          <g>{renderKnobTicks(382, 104, 47)}</g>
          <rect
            x="342"
            y="153"
            width="80"
            height="23"
            rx="6"
            fill="#0e1e4a"
            stroke="#ffffff"
            strokeWidth="1.8"
          />
          <text
            x="382"
            y="169.5"
            textAnchor="middle"
            fill="#ffe047"
            fontFamily="monospace"
            fontWeight="900"
            fontSize="15.5"
            letterSpacing="1.4"
          >
            GAIN
          </text>

          {/* 4. OUT */}
          <g>{renderKnobTicks(526, 104, 42)}</g>
          <rect
            x="486"
            y="153"
            width="80"
            height="23"
            rx="6"
            fill="#0e1e4a"
            stroke="#ffffff"
            strokeWidth="1.8"
          />
          <text
            x="526"
            y="169.5"
            textAnchor="middle"
            fill="#ffffff"
            fontFamily="monospace"
            fontWeight="900"
            fontSize="15.5"
            letterSpacing="1.4"
          >
            OUT
          </text>

          {/* ROW 2 — WIDE Q-TRON+ TOGGLE SWITCH DECK (y=212) */}
          {/* Subtle clinical divider strip separating upper controls from lower showcase */}
          <line x1="20" y1="254" x2="600" y2="254" stroke="#0e1e4a" strokeWidth="2.5" strokeDasharray="8 6" opacity="0.35" />

          {/* 1. RESPONSE (FAST / SLOW) centered at x=94 */}
          <g>
            <rect
              x="21"
              y="196"
              width="47"
              height="22"
              rx="5"
              fill={params.response === 'fast' ? '#1d74e8' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="44.5"
              y="211"
              textAnchor="middle"
              fill={params.response === 'fast' ? '#ffffff' : '#0e1e4a'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              FAST
            </text>
            <rect
              x="120"
              y="196"
              width="47"
              height="22"
              rx="5"
              fill={params.response === 'slow' ? '#f5b800' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="143.5"
              y="211"
              textAnchor="middle"
              fill="#0e1e4a"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              SLOW
            </text>
            <rect
              x="44"
              y="228"
              width="100"
              height="20"
              rx="5"
              fill="#0e1e4a"
              stroke="#ffffff"
              strokeWidth="1.4"
            />
            <text
              x="94"
              y="242"
              textAnchor="middle"
              fill="#9be7ff"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="13"
              letterSpacing="1"
            >
              RESPONSE
            </text>
          </g>

          {/* 2. RANGE (LO / HI) centered at x=238 */}
          <g>
            <rect
              x="179"
              y="196"
              width="34"
              height="22"
              rx="5"
              fill={params.range === 'lo' ? '#1d74e8' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="196"
              y="211"
              textAnchor="middle"
              fill={params.range === 'lo' ? '#ffffff' : '#0e1e4a'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="13"
            >
              LO
            </text>
            <rect
              x="263"
              y="196"
              width="34"
              height="22"
              rx="5"
              fill={params.range === 'hi' ? '#e62429' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="280"
              y="211"
              textAnchor="middle"
              fill={params.range === 'hi' ? '#ffffff' : '#0e1e4a'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="13"
            >
              HI
            </text>
            <rect
              x="194"
              y="228"
              width="88"
              height="20"
              rx="5"
              fill="#0e1e4a"
              stroke="#ffffff"
              strokeWidth="1.4"
            />
            <text
              x="238"
              y="242"
              textAnchor="middle"
              fill="#9be7ff"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="13"
              letterSpacing="1.2"
            >
              RANGE
            </text>
          </g>

          {/* 3. BOOST (OFF / ON) centered at x=382 */}
          <g>
            <rect
              x="316"
              y="196"
              width="40"
              height="22"
              rx="5"
              fill={!params.boost ? '#0e1e4a' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="336"
              y="211"
              textAnchor="middle"
              fill={!params.boost ? '#9be7ff' : '#0e1e4a'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              OFF
            </text>
            <rect
              x="408"
              y="196"
              width="36"
              height="22"
              rx="5"
              fill={params.boost ? '#e62429' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="426"
              y="211"
              textAnchor="middle"
              fill={params.boost ? '#ffffff' : '#0e1e4a'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              ON
            </text>
            <rect
              x="338"
              y="228"
              width="88"
              height="20"
              rx="5"
              fill="#0e1e4a"
              stroke="#ffffff"
              strokeWidth="1.4"
            />
            <text
              x="382"
              y="242"
              textAnchor="middle"
              fill={params.boost ? '#ff7b7b' : '#9be7ff'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="13"
              letterSpacing="1.2"
            >
              BOOST
            </text>
          </g>

          {/* 4. SWEEP (UP / DN) centered at x=526 */}
          <g>
            <rect
              x="456"
              y="196"
              width="44"
              height="22"
              rx="5"
              fill={params.direction === 'up' ? '#ffe047' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="478"
              y="211"
              textAnchor="middle"
              fill="#0e1e4a"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              ▲UP
            </text>
            <rect
              x="552"
              y="196"
              width="44"
              height="22"
              rx="5"
              fill={params.direction === 'down' ? '#e62429' : 'rgba(255,255,255,0.94)'}
              stroke="#0e1e4a"
              strokeWidth="1.8"
            />
            <text
              x="574"
              y="211"
              textAnchor="middle"
              fill={params.direction === 'down' ? '#ffffff' : '#0e1e4a'}
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
            >
              ▼DN
            </text>
            <rect
              x="482"
              y="228"
              width="88"
              height="20"
              rx="5"
              fill="#0e1e4a"
              stroke="#ffffff"
              strokeWidth="1.4"
            />
            <text
              x="526"
              y="242"
              textAnchor="middle"
              fill="#9be7ff"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="13"
              letterSpacing="1.2"
            >
              SWEEP
            </text>
          </g>

          {/* LOWER-LEFT SHOWCASE: Giant Retro SNES Dr. Mario Arcade Banner + Decorative Capsules */}
          <g transform="translate(22, 274)">
            <rect
              x="0"
              y="0"
              width="256"
              height="92"
              rx="13"
              fill="#0c1a42"
              stroke="#e62429"
              strokeWidth="4"
            />
            <rect
              x="4.5"
              y="4.5"
              width="247"
              height="83"
              rx="9"
              fill="none"
              stroke="#ffe047"
              strokeWidth="2"
            />
            {/* Thick arcade drop shadow for "Vitamin D" */}
            <text
              x="130"
              y="55"
              textAnchor="middle"
              fill="#000000"
              fontFamily="'Trebuchet MS', 'Arial Black', system-ui, sans-serif"
              fontWeight="900"
              fontSize="44"
              letterSpacing="1.2"
            >
              Vitamin D
            </text>
            <text
              x="128"
              y="52"
              textAnchor="middle"
              fill={`url(#vd-dm-title-${uid})`}
              stroke="#b71c1c"
              strokeWidth="1.8"
              paintOrder="stroke"
              fontFamily="'Trebuchet MS', 'Arial Black', system-ui, sans-serif"
              fontWeight="900"
              fontSize="44"
              letterSpacing="1.2"
            >
              Vitamin D
            </text>
            <text
              x="128"
              y="76"
              textAnchor="middle"
              fill="#9be7ff"
              fontFamily="monospace"
              fontWeight="900"
              fontSize="12.5"
              letterSpacing="2.4"
            >
              Q-ENVELOPE FILTER +
            </text>
          </g>

          {/* Decorative Floating Glossy SNES Megavitamin Capsules under the Vitamin D Signboard */}
          <g>
            {/* Capsule 1: Red / Blue */}
            <g transform="translate(72, 412) rotate(-28)">
              <rect x="-26" y="-12" width="26" height="24" rx="11" fill="#e62429" />
              <rect x="0" y="-12" width="26" height="24" rx="11" fill="#1d74e8" />
              <rect x="-8" y="-12" width="8" height="24" fill="#e62429" />
              <rect x="0" y="-12" width="8" height="24" fill="#1d74e8" />
              <rect x="-26" y="-12" width="52" height="24" rx="12" fill="none" stroke="#0e1e4a" strokeWidth="3.2" />
              <line x1="0" y1="-12" x2="0" y2="12" stroke="#0e1e4a" strokeWidth="2.8" />
              <rect x="-18" y="-7.5" width="36" height="4.5" rx="2.2" fill="rgba(255,255,255,0.48)" />
            </g>
            {/* Capsule 2: Yellow / Red */}
            <g transform="translate(168, 408) rotate(24)">
              <rect x="-24" y="-11" width="24" height="22" rx="10" fill="#f5b800" />
              <rect x="0" y="-11" width="24" height="22" rx="10" fill="#e62429" />
              <rect x="-8" y="-11" width="8" height="22" fill="#f5b800" />
              <rect x="0" y="-11" width="8" height="22" fill="#e62429" />
              <rect x="-24" y="-11" width="48" height="22" rx="11" fill="none" stroke="#0e1e4a" strokeWidth="3.2" />
              <line x1="0" y1="-11" x2="0" y2="11" stroke="#0e1e4a" strokeWidth="2.8" />
              <rect x="-16" y="-7" width="32" height="4.2" rx="2" fill="rgba(255,255,255,0.48)" />
            </g>
            {/* Capsule 3: Blue / Yellow */}
            <g transform="translate(122, 474) rotate(-14)">
              <rect x="-28" y="-12.5" width="28" height="25" rx="12" fill="#1d74e8" />
              <rect x="0" y="-12.5" width="28" height="25" rx="12" fill="#f5b800" />
              <rect x="-9" y="-12.5" width="9" height="25" fill="#1d74e8" />
              <rect x="0" y="-12.5" width="9" height="25" fill="#f5b800" />
              <rect x="-28" y="-12.5" width="56" height="25" rx="12.5" fill="none" stroke="#0e1e4a" strokeWidth="3.2" />
              <line x1="0" y1="-12.5" x2="0" y2="12.5" stroke="#0e1e4a" strokeWidth="2.8" />
              <rect x="-20" y="-8" width="40" height="4.6" rx="2.2" fill="rgba(255,255,255,0.48)" />
            </g>
            {/* Capsule 4: Small Emerald / Yellow (MIX nod) */}
            <g transform="translate(226, 466) rotate(36)">
              <rect x="-20" y="-9.5" width="20" height="19" rx="9" fill="#10b981" />
              <rect x="0" y="-9.5" width="20" height="19" rx="9" fill="#f5b800" />
              <rect x="-7" y="-9.5" width="7" height="19" fill="#10b981" />
              <rect x="0" y="-9.5" width="7" height="19" fill="#f5b800" />
              <rect x="-20" y="-9.5" width="40" height="19" rx="9.5" fill="none" stroke="#0e1e4a" strokeWidth="3" />
              <line x1="0" y1="-9.5" x2="0" y2="9.5" stroke="#0e1e4a" strokeWidth="2.5" />
              <rect x="-13" y="-6" width="26" height="3.6" rx="1.8" fill="rgba(255,255,255,0.48)" />
            </g>
          </g>

          {/* Side Jack Badges (OUT / IN) */}
          <g>
            <rect x="14" y="258" width="40" height="17" rx="4" fill="#0c1a42" stroke="#9be7ff" strokeWidth="1.4" />
            <text x="34" y="270" textAnchor="middle" fill="#ffffff" fontFamily="monospace" fontWeight="900" fontSize="11">
              OUT
            </text>
            <rect x="574" y="258" width="32" height="17" rx="4" fill="#0c1a42" stroke="#9be7ff" strokeWidth="1.4" />
            <text x="590" y="270" textAnchor="middle" fill="#ffffff" fontFamily="monospace" fontWeight="900" fontSize="11">
              IN
            </text>
          </g>
        </svg>

        {/* Optional Close-Up Expand Button (top-right corner on compact Pedalboard view) */}
        {!expandedView && onRequestExpand && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestExpand();
            }}
            title="Open Vitamin D Close-Up"
            aria-label="Open Vitamin D close-up view"
            style={{ forcedColorAdjust: 'none' }}
            className="absolute top-2.5 right-2.5 z-30 flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border-2 border-amber-300/85 bg-[#0c1a42]/92 text-amber-300 opacity-90 shadow-md transition-all hover:scale-105 hover:border-amber-200 hover:bg-[#0c1a42] hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}

        {/* Top-Center Big Faceted Red Amp-Style Crystal Jewel ON/OFF Bubble */}
        <div
          style={{
            left: '310px',
            top: '38px',
            transform: 'translate(-50%, -50%)',
            forcedColorAdjust: 'none',
          }}
          className="pointer-events-none absolute z-20"
        >
          <CrystalJewelLed
            lit={isActive}
            audioRunning={audioRunning}
            color="red"
            size={48}
            boost={envGlow}
            ariaLabel={isActive ? 'Vitamin D Active' : 'Vitamin D Bypassed'}
          />
        </div>

        {/* Q-Tron+ Red OVERLOAD Peak LED inside OVERLOAD Badge */}
        <div
          aria-hidden="true"
          title="Q-Tron+ Input Overload Indicator"
          style={{
            left: '374px',
            top: '25px',
            width: '15px',
            height: '15px',
            transform: 'translate(-50%, -50%)',
            forcedColorAdjust: 'none',
          }}
          className="pointer-events-none absolute z-20 flex items-center justify-center rounded-full border border-slate-900 bg-zinc-900 p-[1.5px]"
        >
          <div
            className="h-full w-full rounded-full transition-all duration-75"
            style={
              overloadGlow > 0.05
                ? {
                    background: 'radial-gradient(circle at 35% 35%, #ffffff 0%, #ff4d4f 45%, #b91c1c 100%)',
                    boxShadow: `0 0 ${Math.round(7 + overloadGlow * 14)}px ${Math.round(2 + overloadGlow * 5)}px rgba(255, 42, 42, ${overloadGlow.toFixed(2)})`,
                    forcedColorAdjust: 'none',
                  }
                : {
                    background: 'radial-gradient(circle at 35% 35%, #7f1d1d 0%, #450a0a 80%)',
                    forcedColorAdjust: 'none',
                  }
            }
          />
        </div>

        {/* ROW 1 — 4 FLUTED DAVIES KNOBS (BLUE, YELLOW, RED, YELLOW) */}
        <DrMarioFlutedKnob
          id={`vitd-band-${expandedView ? 'zoom' : 'board'}`}
          label="MODE"
          size={86}
          left={94}
          top={104}
          angleDeg={BAND_ANGLES[params.band]}
          ariaValueNow={Math.round((BAND_ORDER.indexOf(params.band) / (BAND_ORDER.length - 1)) * 100)}
          ariaValueText={BAND_LABELS[params.band]}
          palette={VITD_KNOB_BLUE}
          isSelector
          onStepBand={stepBand}
          onClickBand={cycleBand}
        />

        <DrMarioFlutedKnob
          id={`vitd-peak-${expandedView ? 'zoom' : 'board'}`}
          label="PEAK"
          size={86}
          left={238}
          top={104}
          angleDeg={-135 + params.peak * 270}
          currentNorm={params.peak}
          defaultNorm={0.62}
          ariaValueNow={Math.round(params.peak * 100)}
          ariaValueText={`${Math.round(params.peak * 100)}%`}
          palette={VITD_KNOB_YELLOW}
          onDragDeltaNorm={(norm) => onChangeParams({ peak: Math.round(norm * 100) / 100 })}
        />

        <DrMarioFlutedKnob
          id={`vitd-gain-${expandedView ? 'zoom' : 'board'}`}
          label="GAIN"
          size={86}
          left={382}
          top={104}
          angleDeg={-135 + params.gain * 270}
          currentNorm={params.gain}
          defaultNorm={0.58}
          ariaValueNow={Math.round(params.gain * 100)}
          ariaValueText={`${Math.round(params.gain * 100)}%`}
          palette={VITD_KNOB_RED}
          onDragDeltaNorm={(norm) => onChangeParams({ gain: Math.round(norm * 100) / 100 })}
        />

        <DrMarioFlutedKnob
          id={`vitd-out-${expandedView ? 'zoom' : 'board'}`}
          label="OUT"
          size={76}
          left={526}
          top={104}
          angleDeg={-135 + params.output * 270}
          currentNorm={params.output}
          defaultNorm={0.55}
          ariaValueNow={Math.round(params.output * 100)}
          ariaValueText={`${Math.round(params.output * 100)}%`}
          palette={VITD_KNOB_YELLOW}
          onDragDeltaNorm={(norm) => onChangeParams({ output: Math.round(norm * 100) / 100 })}
        />

        {/* ROW 2 — 4 WIDE Q-TRON+ HARDWARE TOGGLE SWITCHES */}
        {/* 1. RESPONSE (FAST / SLOW) */}
        <DrMarioToggleSwitch
          left={94}
          top={207}
          checked={params.response === 'slow'}
          ariaLabel={`Envelope Response: ${params.response === 'slow' ? 'SLOW' : 'FAST'}`}
          title={`Q-Tron+ Response: ${params.response === 'slow' ? 'SLOW (smooth vocal swell)' : 'FAST (snappy funk quack)'} — click to flip`}
          leftTipColor="#38bdf8"
          rightTipColor="#facc15"
          onToggle={() => {
            onDetentClick?.();
            onChangeParams({ response: params.response === 'fast' ? 'slow' : 'fast' });
          }}
        />

        {/* 2. RANGE (LO / HI) */}
        <DrMarioToggleSwitch
          left={238}
          top={207}
          checked={params.range === 'hi'}
          ariaLabel={`Filter Range: ${params.range === 'hi' ? 'HI' : 'LO'}`}
          title={`Range: ${params.range === 'hi' ? 'HI (0.0018µF: ~420 Hz – 4.8 kHz)' : 'LO (0.0040µF: ~190 Hz – 2.2 kHz)'} — click to flip`}
          leftTipColor="#60a5fa"
          rightTipColor="#ef4444"
          onToggle={() => {
            onDetentClick?.();
            onChangeParams({ range: params.range === 'lo' ? 'hi' : 'lo' });
          }}
        />

        {/* 3. BOOST (OFF / ON) */}
        <DrMarioToggleSwitch
          left={382}
          top={207}
          checked={params.boost}
          ariaLabel={`Q-Tron Preamp Boost: ${params.boost ? 'ON' : 'OFF'}`}
          title={`Q-Tron Boost: ${params.boost ? 'ON (4558 GAIN preamp drives SVF input)' : 'OFF (unity buffer feeds SVF; GAIN controls envelope only)'} — click to flip`}
          leftTipColor="#94a3b8"
          rightTipColor="#ef4444"
          onToggle={() => {
            onDetentClick?.();
            onChangeParams({ boost: !params.boost });
          }}
        />

        {/* 4. SWEEP (UP / DN) */}
        <DrMarioToggleSwitch
          left={526}
          top={207}
          checked={params.direction === 'down'}
          ariaLabel={`Sweep Direction: ${params.direction === 'up' ? 'UP' : 'DOWN'}`}
          title={`Q-Tron+ Sweep Direction: ${params.direction === 'up' ? 'UP (opens brighter on pick)' : 'DOWN (sweeps darker on pick)'} — click to flip`}
          leftTipColor="#ffe047"
          rightTipColor="#ef4444"
          onToggle={() => {
            onDetentClick?.();
            onChangeParams({ direction: params.direction === 'up' ? 'down' : 'up' });
          }}
        />

        {/* Big Chrome 3PDT Stomp Footswitch — centered dead-center inside the dark-navy Dr. Mario pill bottle */}
        <button
          type="button"
          aria-pressed={isActive}
          aria-label={isActive ? 'Bypass Vitamin D Envelope Filter' : 'Engage Vitamin D Envelope Filter'}
          title={
            isActive
              ? 'Vitamin D Active — click to bypass'
              : 'Vitamin D Bypassed — click to engage'
          }
          onPointerDown={(e) => {
            e.stopPropagation();
            setStompPressed(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setStompPressed(false);
          }}
          onPointerLeave={() => setStompPressed(false)}
          onClick={(e) => {
            e.stopPropagation();
            onDetentClick?.();
            onChangeParams({ bypassed: !params.bypassed });
          }}
          style={{
            left: '480px',
            top: '364px',
            width: '84px',
            height: '84px',
            transform: `translate(-50%, -50%) scale(${stompPressed ? 0.93 : 1})`,
            forcedColorAdjust: 'none',
          }}
          className="absolute z-20 cursor-pointer rounded-full transition-transform duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <svg
            viewBox="0 0 100 100"
            style={{ forcedColorAdjust: 'none' }}
            className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)]"
          >
            <defs>
              <radialGradient id={`vd-stomp-washer-${uid}`} cx="32%" cy="28%" r="72%">
                <stop offset="0%" stopColor="#3f4652" />
                <stop offset="46%" stopColor="#1b1e24" />
                <stop offset="85%" stopColor="#0b0c10" />
                <stop offset="100%" stopColor="#040507" />
              </radialGradient>
              <linearGradient id={`vd-stomp-nut-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
                <stop offset="0%" stopColor="#464d59" />
                <stop offset="30%" stopColor="#20242b" />
                <stop offset="68%" stopColor="#121418" />
                <stop offset="100%" stopColor="#060709" />
              </linearGradient>
              <radialGradient id={`vd-stomp-cap-${uid}`} cx="34%" cy="28%" r="70%">
                <stop offset="0%" stopColor="#525a68" />
                <stop offset="32%" stopColor="#262b33" />
                <stop offset="72%" stopColor="#111317" />
                <stop offset="100%" stopColor="#050608" />
              </radialGradient>
            </defs>

            {/* Matte-black anodized outer dress washer */}
            <circle
              cx="50"
              cy="50"
              r="46"
              fill={`url(#vd-stomp-washer-${uid})`}
              stroke="#050608"
              strokeWidth="2.4"
            />
            <circle
              cx="50"
              cy="50"
              r="42.5"
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.1"
            />

            {/* Knurled dark steel perimeter serrations */}
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
              <line
                key={deg}
                x1="50"
                y1="5.5"
                x2="50"
                y2="9.5"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1.6"
                strokeLinecap="round"
                transform={`rotate(${deg} 50 50)`}
              />
            ))}

            {/* Black anodized machined hex mounting nut */}
            <polygon
              points="50,10 85,30 85,70 50,90 15,70 15,30"
              fill={`url(#vd-stomp-nut-${uid})`}
              stroke="#3b424d"
              strokeWidth="1.8"
            />

            {/* Deep recessed black threaded bushing collar */}
            <circle cx="50" cy="50" r="30.5" fill="#060709" stroke="#2d323b" strokeWidth="2" />
            <circle cx="50" cy="50" r="27" fill="#0c0e12" stroke="rgba(255,255,255,0.1)" strokeWidth="1" />

            {/* Matte-black metallic stomp plunger actuator */}
            <circle
              cx="50"
              cy="50"
              r="23.5"
              fill={`url(#vd-stomp-cap-${uid})`}
              stroke="#383f4a"
              strokeWidth="1.6"
            />
            {/* Crisp metallic edge glint matching Ph. DooM black switch hardware */}
            <ellipse
              cx="42"
              cy="41"
              rx="8.5"
              ry="5"
              transform="rotate(-32 42 41)"
              fill="rgba(226,232,240,0.28)"
            />
          </svg>
        </button>
      </div>
    </div>
  );
};
