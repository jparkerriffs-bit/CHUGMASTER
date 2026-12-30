import React, { useCallback, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { Mxr109Params } from './types';

interface Mxr109PedalProps {
  params: Mxr109Params;
  audioRunning: boolean;
  onChangeParams: (next: Partial<Mxr109Params>) => void;
  onDetentClick?: () => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

type BandKey = 'band100' | 'band200' | 'band400' | 'band800' | 'band1k6' | 'band3k2';

// 6 symmetrically spaced EQ bands in 320x528 chassis coordinates (with clean center channel at x=160 for dB scale)
const BANDS: ReadonlyArray<{ key: BandKey; label: string; freqText: string; cx: number }> = [
  { key: 'band100', label: '60Hz', freqText: '60 Hz', cx: 36 },
  { key: 'band200', label: '150Hz', freqText: '150 Hz', cx: 82 },
  { key: 'band400', label: '400Hz', freqText: '400 Hz', cx: 128 },
  { key: 'band800', label: '1kHz', freqText: '1 kHz', cx: 192 },
  { key: 'band1k6', label: '2.5kHz', freqText: '2.5 kHz', cx: 238 },
  { key: 'band3k2', label: '6kHz', freqText: '6 kHz', cx: 284 },
];

const MAX_DB = 12;
const DETENT_POINTS = [-6, 0, 6] as const;
const DB_SCALE_MARKS = [
  { label: '+12', norm: 1 },
  { label: '+6', norm: 0.75 },
  { label: '0dB', norm: 0.5 },
  { label: '-6', norm: 0.25 },
  { label: '-12', norm: 0 },
] as const;

// Vertical slider geometry inside the EQ bay (y=172..364)
const TRACK_TOP_Y = 172;
const TRACK_HEIGHT = 192;
const TRAVEL_TOP_PAD = 12;
const TRAVEL_SPAN = 168;

const ChromeJackBushing: React.FC<{
  side: 'left' | 'right';
  label: string;
}> = ({ side, label }) => {
  const isLeft = side === 'left';
  return (
    <div
      aria-label={`${label} 1/4-inch jack`}
      title={`${label} 1/4" TS Jack`}
      className={`absolute top-[220px] ${
        isLeft ? '-left-[15px]' : '-right-[15px]'
      } z-10 flex h-11 w-[16px] items-center`}
    >
      <div
        className={`relative flex h-10 w-full items-center ${
          isLeft ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div className="h-[38px] w-[3px] bg-gradient-to-b from-zinc-300 via-zinc-500 to-zinc-800 shadow-sm" />
        <div className="h-[34px] w-[7px] rounded-[1px] border-y border-white/25 bg-gradient-to-b from-zinc-200 via-zinc-500 to-zinc-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]" />
        <div
          className={`h-[24px] w-[6px] bg-gradient-to-b from-zinc-300 via-zinc-600 to-zinc-900 ${
            isLeft ? 'rounded-l-[2px]' : 'rounded-r-[2px]'
          }`}
        />
      </div>
    </div>
  );
};

const CornerScrew: React.FC<{ posClass: string }> = ({ posClass }) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none absolute z-30 flex h-[11px] w-[11px] items-center justify-center rounded-full border border-black/90 ${posClass}`}
    style={{
      background:
        'radial-gradient(circle at 32% 28%, #71717a 0%, #3f3f46 48%, #18181b 88%, #09090b 100%)',
      boxShadow: '0 1px 2px rgba(0,0,0,0.95), inset 0 1px 1px rgba(255,255,255,0.22)',
    }}
  >
    <div className="h-[1.5px] w-[6px] rotate-45 rounded-full bg-black/90" />
  </div>
);

interface DimeDEqSliderProps {
  freqText: string;
  cx: number;
  valueDb: number;
  isActive: boolean;
  readoutScale: number;
  onChange: (db: number) => void;
  onDetentClick?: () => void;
}

const clampStepDb = (db: number): number => {
  const clamped = Math.max(-MAX_DB, Math.min(MAX_DB, db));
  return Math.round(clamped * 2) / 2;
};

const snapWithDetents = (rawDb: number): number => {
  const clamped = Math.max(-MAX_DB, Math.min(MAX_DB, rawDb));
  for (const detent of DETENT_POINTS) {
    if (Math.abs(clamped - detent) <= 0.85) {
      return detent;
    }
  }
  return clampStepDb(clamped);
};

const isDetentValue = (db: number): boolean =>
  DETENT_POINTS.some((detent) => Math.abs(db - detent) < 0.01);

const dbToThumbTopPx = (db: number): number => {
  const clamped = Math.max(-MAX_DB, Math.min(MAX_DB, db));
  const norm = (clamped + MAX_DB) / (MAX_DB * 2); // 0 = -12dB, 1 = +12dB
  return TRAVEL_TOP_PAD + (1 - norm) * TRAVEL_SPAN;
};

const DimeDEqSlider: React.FC<DimeDEqSliderProps> = ({
  freqText,
  cx,
  valueDb,
  isActive,
  readoutScale,
  onChange,
  onDetentClick,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [clickFlash, setClickFlash] = useState(false);
  const lastCommittedDbRef = useRef(valueDb);
  lastCommittedDbRef.current = valueDb;

  const commitDb = useCallback(
    (nextDb: number) => {
      const prevDb = lastCommittedDbRef.current;
      if (nextDb !== prevDb && isDetentValue(nextDb)) {
        onDetentClick?.();
        setClickFlash(true);
        window.setTimeout(() => setClickFlash(false), 180);
      }
      if (nextDb !== prevDb) {
        onChange(nextDb);
      }
    },
    [onChange, onDetentClick]
  );

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const topPadPx = rect.height * (TRAVEL_TOP_PAD / TRACK_HEIGHT);
      const usablePx = Math.max(1, rect.height * (TRAVEL_SPAN / TRACK_HEIGHT));
      const ratio = 1 - (clientY - (rect.top + topPadPx)) / usablePx;
      const rawDb = (Math.max(0, Math.min(1, ratio)) - 0.5) * (MAX_DB * 2);
      commitDb(snapWithDetents(rawDb));
    },
    [commitDb]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 1.0 : -1.0;
    const rawNext = clampStepDb(valueDb + step);
    for (const detent of DETENT_POINTS) {
      if ((valueDb < detent && rawNext >= detent) || (valueDb > detent && rawNext <= detent)) {
        commitDb(detent);
        return;
      }
    }
    commitDb(rawNext);
  };

  const thumbTopPx = dbToThumbTopPx(valueDb);
  const parkedOnDetent = isDetentValue(valueDb);
  const displayDb = Math.max(-MAX_DB, Math.min(MAX_DB, valueDb));

  // Centerline green active fill from 0dB center up/down to current slider position
  const zeroY = TRAVEL_TOP_PAD + TRAVEL_SPAN * 0.5;
  const fillTop = Math.min(zeroY, thumbTopPx);
  const fillHeight = Math.abs(thumbTopPx - zeroY);

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={`DimeD ${freqText} gain`}
      aria-valuemin={-MAX_DB}
      aria-valuemax={MAX_DB}
      aria-valuenow={displayDb}
      title={`DimeD ${freqText}: ${displayDb > 0 ? '+' : ''}${displayDb.toFixed(1)} dB (clicks at -6, 0, +6 dB · double-click for 0 dB)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={(e) => {
        e.stopPropagation();
        commitDb(0);
      }}
      onWheel={handleWheel}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          commitDb(clampStepDb(displayDb + 1));
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          commitDb(clampStepDb(displayDb - 1));
        } else if (e.key === '0' || e.key === 'Home') {
          e.preventDefault();
          commitDb(0);
        }
      }}
      style={{
        left: `${cx}px`,
        top: `${TRACK_TOP_Y}px`,
        height: `${TRACK_HEIGHT}px`,
        width: '38px',
        transform: 'translateX(-50%)',
      }}
      className="absolute z-20 cursor-ns-resize touch-none rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
    >
      {/* Milled Precision Tick Marks on Left & Right of Slot */}
      {[0, 0.25, 0.5, 0.75, 1].map((norm) => {
        const y = TRAVEL_TOP_PAD + (1 - norm) * TRAVEL_SPAN;
        const isZero = norm === 0.5;
        return (
          <React.Fragment key={norm}>
            <div
              aria-hidden="true"
              style={{ top: `${y}px` }}
              className={`pointer-events-none absolute left-[3px] -translate-y-1/2 rounded-full ${
                isZero ? 'h-[2px] w-[7px] bg-lime-400/70' : 'h-[1px] w-[5px] bg-zinc-500/55'
              }`}
            />
            <div
              aria-hidden="true"
              style={{ top: `${y}px` }}
              className={`pointer-events-none absolute right-[3px] -translate-y-1/2 rounded-full ${
                isZero ? 'h-[2px] w-[7px] bg-lime-400/70' : 'h-[1px] w-[5px] bg-zinc-500/55'
              }`}
            />
          </React.Fragment>
        );
      })}

      {/* Recessed Milled Black Fader Slot Track */}
      <div
        aria-hidden="true"
        style={{
          top: `${TRAVEL_TOP_PAD - 4}px`,
          height: `${TRAVEL_SPAN + 8}px`,
        }}
        className="pointer-events-none absolute left-1/2 w-[8px] -translate-x-1/2 rounded-full border border-white/[0.08] bg-[#040506] shadow-[inset_0_2px_6px_rgba(0,0,0,1),inset_0_0_2px_rgba(0,0,0,0.95)]"
      />

      {/* Toxic-Green Illuminated Meter Bar from 0dB Center to Fader Cap */}
      {fillHeight > 2 && (
        <div
          aria-hidden="true"
          style={{
            top: `${fillTop}px`,
            height: `${fillHeight}px`,
          }}
          className={`pointer-events-none absolute left-1/2 w-[4px] -translate-x-1/2 rounded-full transition-opacity duration-150 ${
            isActive
              ? 'bg-gradient-to-b from-[#a3ff3c] via-[#4ade80] to-[#16a34a] opacity-90 shadow-[0_0_8px_rgba(132,255,58,0.95)]'
              : 'bg-emerald-700/55 opacity-60'
          }`}
        />
      )}

      {/* Sculpted Toxic-Green Fader Slider Cap */}
      <div
        aria-hidden="true"
        style={{
          top: `${thumbTopPx}px`,
          transform: 'translate(-50%, -50%)',
          background: isActive
            ? 'linear-gradient(180deg, #bef264 0%, #65d62e 18%, #22c55e 48%, #15803d 80%, #0d4b24 100%)'
            : 'linear-gradient(180deg, #4d7c4f 0%, #2d6a36 28%, #1e4d27 65%, #112d17 100%)',
          boxShadow: dragging
            ? '0 0 16px rgba(132, 255, 58, 0.9), 2px 6px 10px rgba(0,0,0,0.95), inset 0 1.5px 1px rgba(255,255,255,0.55)'
            : isActive
              ? '0 0 8px rgba(74, 222, 128, 0.45), 2px 5px 8px rgba(0,0,0,0.92), inset 0 1.5px 1px rgba(236,252,203,0.6), inset 0 -2px 3px rgba(0,0,0,0.72)'
              : '2px 5px 8px rgba(0,0,0,0.92), inset 0 1px 1px rgba(187,247,208,0.28), inset 0 -2px 3px rgba(0,0,0,0.85)',
        }}
        className={`pointer-events-none absolute left-1/2 z-20 flex h-[24px] w-[28px] flex-col items-center justify-center gap-[2.5px] rounded-[4px] border transition-transform duration-75 ${
          clickFlash ? 'scale-110' : 'scale-100'
        } ${
          isActive
            ? parkedOnDetent
              ? 'border-[#d9f99d]'
              : 'border-[#86efac]/90'
            : 'border-emerald-700/75'
        }`}
      >
        {/* Top grip ridge */}
        <div className="h-[1.5px] w-[18px] rounded-full bg-black/30" />
        {/* Center dark/glowing hairline pointer */}
        <div
          className={`h-[3px] w-[20px] rounded-full transition-all duration-100 ${
            isActive
              ? 'bg-[#07150a] shadow-[0_0_3px_rgba(236,252,203,0.9)]'
              : 'bg-black/70'
          }`}
        />
        {/* Bottom grip ridge */}
        <div className="h-[1.5px] w-[18px] rounded-full bg-black/30" />
      </div>

      {/* Floating live gain readout while dragging */}
      {dragging && (
        <div
          style={{
            transform: `translate(-50%, -100%) scale(${readoutScale})`,
            transformOrigin: 'bottom center',
          }}
          className="pointer-events-none absolute -top-2 left-1/2 z-40 rounded border border-lime-400/55 bg-[#070d08]/95 px-2 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap text-lime-200 shadow-[0_6px_16px_rgba(0,0,0,0.92)]"
        >
          {freqText}: {displayDb > 0 ? '+' : ''}
          {displayDb.toFixed(1)} dB{parkedOnDetent ? ' · CLICK' : ''}
        </div>
      )}
    </div>
  );
};

const BASE_PEDAL_WIDTH = 320;
const BASE_PEDAL_HEIGHT = 528;

export const Mxr109Pedal: React.FC<Mxr109PedalProps> = ({
  params,
  audioRunning,
  onChangeParams,
  onDetentClick,
  scale = 0.45,
  selected = false,
  expandedView = false,
  onRequestExpand,
}) => {
  const [stompPressed, setStompPressed] = useState(false);
  const isActive = !params.bypassed;
  const ledLit = isActive && audioRunning;
  const invScale = 1 / scale;

  return (
    <div
      className="relative shrink-0 select-none"
      style={{
        width: `${Math.round(BASE_PEDAL_WIDTH * scale)}px`,
        height: `${Math.round(BASE_PEDAL_HEIGHT * scale)}px`,
      }}
    >
      {/* Close-Up Studio Zoom button (only on compact Pedalboard view) */}
      {!expandedView && onRequestExpand && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestExpand();
          }}
          title="Open DimeD 6-Band EQ Full-Size Close-Up"
          aria-label="Open DimeD 6-Band EQ close-up view"
          className="absolute top-1.5 right-1.5 z-30 flex h-5 w-5 cursor-pointer items-center justify-center rounded border border-lime-400/45 bg-[#070d08]/88 text-lime-300 opacity-75 shadow-md transition-all hover:scale-105 hover:border-lime-300 hover:bg-lime-950/90 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
      )}

      <div
        style={{
          width: `${BASE_PEDAL_WIDTH}px`,
          height: `${BASE_PEDAL_HEIGHT}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {/* Darker Distressed Die-Cast Metal Stompbox Enclosure */}
        <div
          className="relative h-[528px] w-[320px] rounded-[20px] transition-shadow duration-150"
          style={{
            background:
              'linear-gradient(166deg, #1b1e21 0%, #101215 36%, #090b0d 72%, #050608 100%)',
            boxShadow: selected
              ? '0 26px 48px -10px rgba(0, 0, 0, 0.94), 0 10px 18px -4px rgba(0, 0, 0, 0.9), 0 0 0 2.5px rgba(132, 255, 58, 0.78), 0 0 24px rgba(74, 222, 128, 0.25), inset 0 2px 2px rgba(255,255,255,0.14), inset 0 -4px 8px rgba(0,0,0,0.9)'
              : '0 26px 48px -10px rgba(0, 0, 0, 0.94), 0 10px 18px -4px rgba(0, 0, 0, 0.9), inset 0 2px 2px rgba(255,255,255,0.12), inset 0 -4px 8px rgba(0,0,0,0.9)',
            border: '2px solid #262a2f',
            forcedColorAdjust: 'none',
          }}
        >
          {/* Top 9V DC Barrel Collar */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-[4px] left-1/2 h-[6px] w-[26px] -translate-x-1/2 rounded-t-[3px] border-x border-t border-zinc-500/40 bg-gradient-to-r from-zinc-800 via-zinc-500 to-zinc-900"
          />

          {/* Side Machined Chrome 1/4" Jacks */}
          <ChromeJackBushing side="left" label="OUT" />
          <ChromeJackBushing side="right" label="IN" />

          {/* Clipped Enclosure Surface with Distressed Weathered Metal Texture & DimeD Header Artwork */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]">
            {/* Distressed dark metal wear, micro-grain, edge scuffs, and subtle scratches */}
            <svg
              aria-hidden="true"
              viewBox="0 0 320 528"
              className="absolute inset-0 h-full w-full opacity-90"
            >
              <defs>
                <filter id="dimed-metal-grit" x="0" y="0" width="100%" height="100%">
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.82"
                    numOctaves="4"
                    seed="17"
                    result="noise"
                  />
                  <feColorMatrix
                    type="matrix"
                    values="0 0 0 0 0.72  0 0 0 0 0.76  0 0 0 0 0.74  0 0 0 0.095 0"
                  />
                </filter>
                <radialGradient id="dimed-scuff-tl" cx="8%" cy="6%" r="36%">
                  <stop offset="0%" stopColor="#9ca3af" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="dimed-scuff-br" cx="92%" cy="94%" r="42%">
                  <stop offset="0%" stopColor="#71717a" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="dimed-grime-mid" cx="50%" cy="54%" r="58%">
                  <stop offset="0%" stopColor="#1f2428" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#020304" stopOpacity="0.58" />
                </radialGradient>
              </defs>
              <rect width="320" height="528" fill="url(#dimed-grime-mid)" />
              <rect width="320" height="528" filter="url(#dimed-metal-grit)" />
              <rect width="320" height="528" fill="url(#dimed-scuff-tl)" />
              <rect width="320" height="528" fill="url(#dimed-scuff-br)" />
              {/* Distressed battle-worn metallic scratches & chipped paint marks */}
              <g stroke="#d4d4d8" strokeLinecap="round" fill="none">
                <path d="M 14 156 L 34 148" strokeWidth="0.9" opacity="0.22" />
                <path d="M 11 162 L 24 158" strokeWidth="0.6" opacity="0.16" />
                <path d="M 288 164 L 309 175" strokeWidth="0.85" opacity="0.2" />
                <path d="M 294 276 L 312 269" strokeWidth="0.8" opacity="0.18" />
                <path d="M 8 318 L 23 326" strokeWidth="0.9" opacity="0.2" />
                <path d="M 18 378 L 54 381" strokeWidth="0.7" opacity="0.14" />
                <path d="M 252 383 L 298 377" strokeWidth="0.8" opacity="0.17" />
                <path d="M 12 468 L 28 482" strokeWidth="0.9" opacity="0.22" />
                <path d="M 294 494 L 311 482" strokeWidth="0.85" opacity="0.24" />
                <path d="M 64 516 L 106 520" strokeWidth="0.75" opacity="0.18" />
                <path d="M 218 519 L 258 514" strokeWidth="0.7" opacity="0.16" />
              </g>
              {/* Dark pitted distress dings */}
              <g fill="#000000" opacity="0.45">
                <circle cx="21" cy="204" r="1.4" />
                <circle cx="303" cy="242" r="1.6" />
                <circle cx="17" cy="346" r="1.2" />
                <circle cx="304" cy="364" r="1.3" />
                <circle cx="298" cy="434" r="1.5" />
                <circle cx="26" cy="498" r="1.4" />
              </g>
            </svg>

            {/* New User-Supplied Dripping Chrome DimeD Logo Header (cleanly cropped above bottom frequency strip) */}
            <div className="relative h-[142px] w-full overflow-hidden">
              <img
                src="/assets/aistudio/image_ad4edd43.png"
                alt="DimeD Metallic Slime Logo"
                draggable={false}
                referrerPolicy="no-referrer"
                style={{
                  width: '320px',
                  height: '168px',
                  filter: 'contrast(1.06) brightness(0.94)',
                }}
                className="block max-w-none object-cover object-top select-none"
              />
              {/* Seamless darkened distressed vignette blending logo into the dark enclosure */}
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(5,7,8,0.34) 0%, rgba(5,7,8,0.04) 24%, rgba(5,7,8,0.04) 76%, rgba(10,12,14,0.96) 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(6,8,10,0.45) 0%, transparent 10%, transparent 90%, rgba(6,8,10,0.45) 100%)',
                }}
              />
            </div>

            {/* Recessed Distressed EQ Deck Frame */}
            <div
              aria-hidden="true"
              style={{
                left: '10px',
                top: '146px',
                width: '300px',
                height: '234px',
                background:
                  'linear-gradient(180deg, rgba(7,9,11,0.92) 0%, rgba(13,16,19,0.86) 50%, rgba(6,8,10,0.94) 100%)',
                boxShadow:
                  'inset 0 3px 10px rgba(0,0,0,0.95), 0 1px 0 rgba(255,255,255,0.07)',
              }}
              className="absolute rounded-[10px] border border-zinc-800/90"
            />

            {/* Distressed beveled edge highlight */}
            <div
              aria-hidden="true"
              className="absolute inset-[5px] rounded-[14px] border border-white/[0.06]"
            />
          </div>

          <CornerScrew posClass="top-[10px] left-[10px]" />
          <CornerScrew posClass="top-[10px] right-[10px]" />
          <CornerScrew posClass="bottom-[10px] left-[10px]" />
          <CornerScrew posClass="bottom-[10px] right-[10px]" />

          {/* Top Band Frequency Silkscreen Labels */}
          {BANDS.map((band) => (
            <span
              key={`top-lbl-${band.key}`}
              style={{ left: `${band.cx}px`, top: '154px' }}
              className="pointer-events-none absolute z-10 -translate-x-1/2 font-mono text-[10px] font-bold tracking-tight text-zinc-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
            >
              {band.label}
            </span>
          ))}

          {/* Center dB Reference Scale between 400Hz & 1kHz */}
          <div
            aria-hidden="true"
            style={{
              left: '160px',
              top: `${TRACK_TOP_Y}px`,
              height: `${TRACK_HEIGHT}px`,
            }}
            className="pointer-events-none absolute z-10 -translate-x-1/2"
          >
            {DB_SCALE_MARKS.map((mark) => {
              const y = TRAVEL_TOP_PAD + (1 - mark.norm) * TRAVEL_SPAN;
              const isZero = mark.norm === 0.5;
              return (
                <span
                  key={mark.label}
                  style={{ top: `${y}px` }}
                  className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 font-mono text-[9px] font-bold whitespace-nowrap ${
                    isZero ? 'text-lime-400/90' : 'text-zinc-400/80'
                  }`}
                >
                  {mark.label}
                </span>
              );
            })}
          </div>

          {/* 6 Precision Graphic EQ Green Sliders */}
          {BANDS.map((band) => (
            <DimeDEqSlider
              key={band.key}
              freqText={band.freqText}
              cx={band.cx}
              valueDb={params[band.key]}
              isActive={isActive}
              readoutScale={invScale}
              onChange={(db) => onChangeParams({ [band.key]: db })}
              onDetentClick={onDetentClick}
            />
          ))}

          {/* Bottom Subtle Jack Silkscreen Markers */}
          <div className="pointer-events-none absolute top-[366px] inset-x-4 z-10 flex items-center justify-between font-mono text-[8.5px] font-bold tracking-[0.12em] text-zinc-500 uppercase">
            <span>◄ OUT</span>
            <span className="text-lime-400/60">6-BAND GRAPHIC EQ</span>
            <span>IN ◄</span>
          </div>

          {/* Heavy-Duty Black Molded Rubber Stomp Foot Pad + Active Toxic-Green Status LED */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDetentClick?.();
              onChangeParams({ bypassed: !params.bypassed });
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              setStompPressed(true);
            }}
            onPointerUp={() => setStompPressed(false)}
            onPointerLeave={() => setStompPressed(false)}
            onPointerCancel={() => setStompPressed(false)}
            aria-pressed={isActive}
            aria-label={isActive ? 'Bypass DimeD pedal' : 'Engage DimeD pedal'}
            title={
              isActive
                ? 'DimeD Active — Click to Bypass (True Bypass)'
                : 'DimeD Bypassed — Click to Engage'
            }
            style={{
              left: '16px',
              top: '388px',
              width: '288px',
              height: '126px',
              transform: stompPressed ? 'translateY(2px) scale(0.988)' : 'translateY(0) scale(1)',
              background:
                'linear-gradient(180deg, #17191c 0%, #0d0e11 45%, #060708 100%)',
              boxShadow: stompPressed
                ? 'inset 0 4px 10px rgba(0,0,0,0.98), 0 1px 2px rgba(0,0,0,0.9)'
                : '0 6px 14px rgba(0,0,0,0.92), inset 0 2px 2px rgba(255,255,255,0.09), inset 0 -4px 8px rgba(0,0,0,0.92)',
            }}
            className="group absolute z-20 flex cursor-pointer flex-col items-center justify-between overflow-hidden rounded-[12px] border-2 border-[#030405] px-3.5 py-2 transition-transform duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
          >
            {/* Molded Black Rubber Tread Ribs (Top) */}
            <div className="flex w-full flex-col gap-[3.5px]">
              {[0, 1, 2].map((rib) => (
                <div
                  key={`top-rib-${rib}`}
                  className="h-[3.5px] w-full rounded-full bg-gradient-to-b from-[#272a30] via-[#131518] to-[#040506] shadow-[0_1px_1px_rgba(0,0,0,0.95)]"
                />
              ))}
            </div>

            {/* Center Matte-Black Recessed Foot Pad Plaque with Big Faceted Green Jewel LED (matching Ph. DooM) */}
            <div
              className="flex w-full items-center justify-between rounded-[7px] border px-4 py-1 transition-all duration-150"
              style={
                isActive
                  ? {
                      background:
                        'linear-gradient(180deg, #101316 0%, #07080a 100%)',
                      borderColor: 'rgba(132, 255, 58, 0.44)',
                      boxShadow:
                        'inset 0 2px 6px rgba(0,0,0,0.95), 0 0 16px rgba(74, 222, 128, 0.2)',
                    }
                  : {
                      background:
                        'linear-gradient(180deg, #0d0f12 0%, #060709 100%)',
                      borderColor: 'rgba(255, 255, 255, 0.06)',
                      boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.95)',
                    }
              }
            >
              <span className="font-mono text-[10px] font-bold tracking-[0.22em] text-zinc-400 uppercase">
                STOMP
              </span>

              {/* Large Faceted Green Amp-Style Jewel Lens LED (matching Ph. DooM's red jewel) */}
              <div
                aria-label={isActive ? 'DimeD Green Jewel LED On' : 'DimeD Green Jewel LED Off'}
                className="relative flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full p-[5px]"
                style={{
                  background:
                    'radial-gradient(circle at 35% 30%, #4b525c 0%, #23272e 52%, #0a0b0e 100%)',
                  boxShadow: isActive
                    ? '0 2px 8px rgba(0,0,0,0.95), 0 0 20px 5px rgba(74, 222, 128, 0.52), inset 0 1px 1px rgba(255,255,255,0.28)'
                    : '0 2px 6px rgba(0,0,0,0.95), inset 0 1px 1px rgba(255,255,255,0.18)',
                }}
              >
                {/* Faceted green crystal jewel dome */}
                <div
                  className="relative h-full w-full overflow-hidden rounded-full transition-all duration-150"
                  style={
                    isActive
                      ? {
                          background: ledLit
                            ? 'radial-gradient(circle at 44% 40%, #ffffff 0%, #ecfccb 18%, #65ff26 48%, #16a34a 78%, #064e23 100%)'
                            : 'radial-gradient(circle at 44% 40%, #f7fee7 0%, #bef264 22%, #4ade80 54%, #15803d 82%, #052e16 100%)',
                          boxShadow: ledLit
                            ? '0 0 16px 6px rgba(101, 255, 38, 0.94), 0 0 34px 12px rgba(34, 197, 94, 0.62)'
                            : '0 0 12px 4px rgba(74, 222, 128, 0.85), 0 0 26px 8px rgba(34, 197, 94, 0.45)',
                        }
                      : {
                          background:
                            'radial-gradient(circle at 38% 34%, #1f4726 0%, #0d2412 58%, #040d06 100%)',
                          boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.92)',
                          border: '1px solid rgba(56, 120, 68, 0.42)',
                        }
                  }
                >
                  {/* Diamond-cut jewel facets catching internal light */}
                  <svg
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                    className="pointer-events-none h-full w-full"
                  >
                    <polygon
                      points="50,8 78,24 92,50 78,76 50,92 22,76 8,50 22,24"
                      fill="none"
                      stroke={isActive ? 'rgba(255,255,255,0.45)' : 'rgba(134,239,172,0.14)'}
                      strokeWidth="2.2"
                    />
                    <polygon
                      points="50,24 68,35 68,65 50,76 32,65 32,35"
                      fill={isActive ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.04)'}
                      stroke={isActive ? 'rgba(255,255,255,0.55)' : 'rgba(134,239,172,0.16)'}
                      strokeWidth="1.8"
                    />
                    <line x1="50" y1="8" x2="50" y2="24" stroke={isActive ? 'rgba(255,255,255,0.42)' : 'rgba(134,239,172,0.12)'} strokeWidth="1.6" />
                    <line x1="78" y1="24" x2="68" y2="35" stroke={isActive ? 'rgba(255,255,255,0.36)' : 'rgba(134,239,172,0.1)'} strokeWidth="1.6" />
                    <line x1="92" y1="50" x2="68" y2="65" stroke={isActive ? 'rgba(255,255,255,0.3)' : 'rgba(134,239,172,0.1)'} strokeWidth="1.6" />
                    <line x1="50" y1="92" x2="50" y2="76" stroke={isActive ? 'rgba(255,255,255,0.26)' : 'rgba(134,239,172,0.1)'} strokeWidth="1.6" />
                    <line x1="22" y1="76" x2="32" y2="65" stroke={isActive ? 'rgba(255,255,255,0.3)' : 'rgba(134,239,172,0.1)'} strokeWidth="1.6" />
                    <line x1="22" y1="24" x2="32" y2="35" stroke={isActive ? 'rgba(255,255,255,0.46)' : 'rgba(134,239,172,0.14)'} strokeWidth="1.6" />
                    {/* Bright specular hotspot facet */}
                    <ellipse
                      cx="42"
                      cy="38"
                      rx="14"
                      ry="10"
                      transform="rotate(-24 42 38)"
                      fill={isActive ? 'rgba(255,255,255,0.68)' : 'rgba(187,247,208,0.14)'}
                    />
                  </svg>
                </div>
              </div>

              <span
                className={`font-mono text-[10px] font-bold tracking-[0.2em] uppercase ${
                  isActive ? 'text-lime-400' : 'text-zinc-500'
                }`}
              >
                {isActive ? 'ACTIVE' : 'BYPASS'}
              </span>
            </div>

            {/* Molded Black Rubber Tread Ribs (Bottom) */}
            <div className="flex w-full flex-col gap-[3.5px]">
              {[0, 1, 2].map((rib) => (
                <div
                  key={`bot-rib-${rib}`}
                  className="h-[3.5px] w-full rounded-full bg-gradient-to-b from-[#272a30] via-[#131518] to-[#040506] shadow-[0_1px_1px_rgba(0,0,0,0.95)]"
                />
              ))}
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
