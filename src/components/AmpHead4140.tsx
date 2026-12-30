import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Amp4140Params, AmpChannel, AmpChannelSettings } from '../audio/types';
import ampHeadCleanCh1Bg from '../assets/images/amp_head_clean_ch1_cutout.png';
import paddedIsoStudioRoom from '../assets/images/padded_iso_studio_room_1798403248726.jpg';

interface AmpHead4140Props {
  params: Amp4140Params;
  onChange: (next: Amp4140Params) => void;
  integratedGpuMode?: boolean;
  hdSharpness?: 'native' | 'crisp';
  fluidMode?: boolean;
}

const SCENE_WIDTH = 2752;
const SCENE_HEIGHT = 1536;
const SCENE_RATIO = SCENE_WIDTH / SCENE_HEIGHT;

const SHEEN_KNOB_XS = [24.63, 31.91, 39.27, 46.64] as const;
const FIRE_KNOB_XS = [54.01, 61.51, 68.89, 76.3, 83.52] as const;
const CHANNEL_KNOB_Y = 46.12;
const TUBE_GLOW_XS = [21.5, 36.2, 46.5, 57.5, 76.8] as const;
const SHEEN_KNOB_KEYS: ReadonlyArray<{ key: keyof AmpChannelSettings; label: string }> = [
  { key: 'low', label: 'LOW' },
  { key: 'mid', label: 'MID' },
  { key: 'high', label: 'HIGH' },
  { key: 'volume', label: 'VOL' },
];
const FIRE_KNOB_KEYS: ReadonlyArray<{ key: keyof AmpChannelSettings; label: string }> = [
  { key: 'gain', label: 'GAIN' },
  { key: 'low', label: 'LOW' },
  { key: 'mid', label: 'MID' },
  { key: 'high', label: 'HIGH' },
  { key: 'volume', label: 'VOL' },
];

interface SceneBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SceneKnobProps {
  id: string;
  label: string;
  channelName: string;
  value: number;
  defaultValue?: number;
  leftPct: number;
  topPct: number;
  onChange: (next: number) => void;
}

interface RotaryDialProps {
  id: string;
  ariaLabel: string;
  title: string;
  tooltipText: string;
  value: number;
  defaultValue?: number;
  onChange: (next: number) => void;
}

const RotaryDial: React.FC<RotaryDialProps> = ({
  id,
  ariaLabel,
  title,
  tooltipText,
  value,
  defaultValue = 5,
  onChange,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const dragStartY = useRef(0);
  const dragStartVal = useRef(value);

  const clamped = Math.max(0, Math.min(10, value));
  const angleDeg = -135 + (clamped / 10) * 270;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      dragStartY.current = e.clientY;
      dragStartVal.current = clamped;
    },
    [clamped]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDragging) return;
      const sensitivity = e.shiftKey ? 32 : 16;
      const deltaY = dragStartY.current - e.clientY;
      const raw = dragStartVal.current + deltaY / sensitivity;
      const next = Math.round(Math.max(0, Math.min(10, raw)) * 10) / 10;
      onChange(next);
    },
    [isDragging, onChange]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      const step = e.shiftKey ? 0.1 : 0.4;
      const dir = e.deltaY < 0 ? 1 : -1;
      const next = Math.round(Math.max(0, Math.min(10, clamped + dir * step)) * 10) / 10;
      onChange(next);
    },
    [clamped, onChange]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 0.1 : 0.5;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault();
        onChange(Math.round(Math.min(10, clamped + step) * 10) / 10);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault();
        onChange(Math.round(Math.max(0, clamped - step) * 10) / 10);
      } else if (e.key === 'Home') {
        e.preventDefault();
        onChange(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onChange(10);
      }
    },
    [clamped, onChange]
  );

  return (
    <div className="relative h-full w-full select-none">
      {(isDragging || isFocused) && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute -top-7 left-1/2 z-30 -translate-x-1/2 rounded bg-zinc-950/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap text-zinc-100 shadow-lg ring-1 ring-white/25"
        >
          {tooltipText}
        </div>
      )}

      <div
        id={id}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={clamped}
        title={title}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        className="relative h-full w-full cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        <div
          aria-hidden="true"
          className="h-full w-full rounded-full border border-zinc-700/45 bg-[#111317] shadow-[0_4px_10px_rgba(0,0,0,0.92),inset_0_1px_2px_rgba(255,255,255,0.12)] transition-transform duration-75 ease-out"
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
            <defs>
              <radialGradient id={`${id}-cap`} cx="38%" cy="32%" r="68%">
                <stop offset="0%" stopColor="#3a3d45" />
                <stop offset="55%" stopColor="#16181d" />
                <stop offset="100%" stopColor="#090a0d" />
              </radialGradient>
            </defs>
            <circle cx="50" cy="50" r="46" fill={`url(#${id}-cap)`} stroke="#07080a" strokeWidth="2.5" />
            <path
              d="M44 10 L56 10 L66 56 C67 69 60 79 50 79 C40 79 33 69 34 56 Z"
              fill="#1c1e24"
              stroke="#090a0d"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <rect x="47.8" y="10" width="4.4" height="30" rx="1.8" fill="#f4f4f5" />
            <circle cx="50" cy="54" r="10" fill="#272930" stroke="#52525b" strokeWidth="1.2" />
          </svg>
        </div>
      </div>
    </div>
  );
};

const SceneKnob: React.FC<SceneKnobProps> = ({
  id,
  label,
  channelName,
  value,
  defaultValue = 5,
  leftPct,
  topPct,
  onChange,
}) => {
  const clamped = Math.max(0, Math.min(10, value));
  return (
    <div
      style={{ left: `${leftPct}%`, top: `${topPct}%`, width: '2.85%' }}
      className="absolute z-20 aspect-square -translate-x-1/2 -translate-y-1/2 select-none"
    >
      <RotaryDial
        id={id}
        ariaLabel={
          channelName
            ? `${channelName} ${label} (${clamped.toFixed(1)} of 10)`
            : `${label} (${clamped.toFixed(1)} of 10)`
        }
        title={
          channelName
            ? `${channelName} ${label}: ${clamped.toFixed(1)} / 10 (Drag, scroll, or double-click to reset)`
            : `${label}: ${clamped.toFixed(1)} / 10 (Drag, scroll, or double-click to reset)`
        }
        tooltipText={
          channelName
            ? `${channelName} ${label}: ${clamped.toFixed(1)}`
            : `${label}: ${clamped.toFixed(1)}`
        }
        value={clamped}
        defaultValue={defaultValue}
        onChange={onChange}
      />
    </div>
  );
};

export const AmpHead4140: React.FC<AmpHead4140Props> = ({
  params,
  onChange,
  integratedGpuMode = false,
  hdSharpness = 'crisp',
  fluidMode = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [sceneBox, setSceneBox] = useState<SceneBox | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateBox = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;

      if (fluidMode) {
        // Leave a sleek, breathing studio margin above the amp head (matching the pedalboard stage)
        // while keeping both the full amp head AND the Grim Reaper cabinet large and clearly visible.
        const topCropFrac = 0.032;
        const visibleHeightFrac = 0.962; // Shows y = 3.2%..99.4% (clean top margin + full head + cabinet)
        const visibleWidthFrac = 0.955;  // Keeps outer amp corners, POWER, and MASTER safely inside frame

        const baseH = ch / visibleHeightFrac;
        const baseW = baseH * SCENE_RATIO;
        const maxW = cw / visibleWidthFrac;

        if (baseW <= maxW) {
          // Wide Fluid viewport: allow a gentle boost (up to 1.08x) so the stack feels monumental
          // while still keeping y = 5%..92.5% visible (entire head + full upper cabinet & reaper face).
          const wideBoost = Math.min(1.08, maxW / baseW);
          const height = baseH * wideBoost;
          const width = height * SCENE_RATIO;
          setSceneBox({
            left: (cw - width) * 0.5,
            top: -height * topCropFrac,
            width,
            height,
          });
        } else {
          // Taller/narrower Fluid viewport: fit width cleanly so POWER and MASTER never clip
          const width = maxW;
          const height = width / SCENE_RATIO;
          setSceneBox({
            left: (cw - width) * 0.5,
            top: Math.max(-height * topCropFrac, (ch - height) * 0.35),
            width,
            height,
          });
        }
        return;
      }

      if (cw / ch > SCENE_RATIO) {
        const width = cw;
        const height = cw / SCENE_RATIO;
        setSceneBox({
          left: 0,
          top: Math.min(0, (ch - height) * 0.14),
          width,
          height,
        });
      } else {
        let height = ch;
        let width = ch * SCENE_RATIO;
        // Keep POWER (~9.5%) and MASTER (~91.5%) cleanly visible on narrower viewports
        if (width * 0.9 > cw) {
          width = cw / 0.9;
          height = width / SCENE_RATIO;
        }
        setSceneBox({
          left: (cw - width) * 0.5,
          top: Math.max(0, (ch - height) * 0.35),
          width,
          height,
        });
      }
    };

    updateBox();
    const observer = new ResizeObserver(updateBox);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fluidMode]);

  const toggleChannel = () => {
    const nextCh: AmpChannel = params.activeChannel === 1 ? 2 : 1;
    onChange({ ...params, activeChannel: nextCh });
  };

  const updateChannelKnob = (
    ch: AmpChannel,
    key: keyof AmpChannelSettings,
    val: number
  ) => {
    onChange({
      ...params,
      channels: {
        ...params.channels,
        [ch]: {
          ...params.channels[ch],
          [key]: val,
        },
      },
    });
  };

  const fireActive = params.powerOn && params.activeChannel === 2;

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-0 w-full flex-1 overflow-hidden bg-[#050608]"
    >
      {/* Darker Matching Matte-Black Padded Acoustic Studio Room Backdrop */}
      <img
        src={paddedIsoStudioRoom}
        alt=""
        aria-hidden="true"
        draggable={false}
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
        style={{
          transform: 'scale(2.85)',
          transformOrigin: '49.45% 44.0%',
          filter: 'brightness(0.42) contrast(1.12) blur(1.2px)',
        }}
      />

      {/* Deep Studio Track Vignette & Subtle Overhead Falloff */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 46% 58% at 50% 24%, rgba(255,248,236,0.035) 0%, transparent 58%), radial-gradient(ellipse 80% 80% at 50% 50%, rgba(2, 3, 6, 0.28) 38%, rgba(2, 3, 5, 0.9) 100%)',
        }}
      />

      {/* SEAMLESS STUDIO AMPLIFIER STACK CUTOUT + PIXEL-ALIGNED CONTROLS */}
      <div
        className="absolute z-10 [container-type:inline-size]"
        style={
          sceneBox
            ? {
                left: `${sceneBox.left}px`,
                top: `${sceneBox.top}px`,
                width: `${sceneBox.width}px`,
                height: `${sceneBox.height}px`,
              }
            : { inset: 0 }
        }
      >
        <img
          src={ampHeadCleanCh1Bg}
          alt="Studio amplifier stack with expanded-mesh tube head, SHEEN clean and FIRE rhythm dual channels, and master volume"
          referrerPolicy="no-referrer"
          decoding="sync"
          draggable={false}
          className="hd-stage-image h-full w-full object-fill select-none transition-all duration-300"
          style={{
            filter: params.powerOn
              ? hdSharpness === 'crisp'
                ? 'brightness(1) contrast(1.035) saturate(1.03) drop-shadow(0 24px 28px rgba(0, 0, 0, 0.84)) drop-shadow(0 8px 12px rgba(0, 0, 0, 0.72))'
                : 'brightness(1) drop-shadow(0 24px 28px rgba(0, 0, 0, 0.84)) drop-shadow(0 8px 12px rgba(0, 0, 0, 0.72))'
              : 'brightness(0.72) saturate(0.85) drop-shadow(0 24px 28px rgba(0, 0, 0, 0.84)) drop-shadow(0 8px 12px rgba(0, 0, 0, 0.72))',
          }}
        />

        {/* Warm tube filament glow visible behind expanded metal grille when powered on */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[7.5%] top-[13.5%] h-[19%] overflow-hidden transition-opacity duration-500"
          style={{
            opacity: params.powerOn ? (integratedGpuMode ? 0.78 : 1) : 0,
            mixBlendMode: integratedGpuMode ? 'normal' : 'screen',
          }}
        >
          {TUBE_GLOW_XS.map((xPct) => (
            <div
              key={xPct}
              style={{
                left: `${((xPct - 7.5) / 85) * 100}%`,
                top: '56%',
                width: '13%',
                height: '88%',
                background: fireActive
                  ? 'radial-gradient(ellipse at center, rgba(251, 146, 60, 0.34) 0%, rgba(239, 68, 68, 0.16) 45%, transparent 74%)'
                  : 'radial-gradient(ellipse at center, rgba(253, 186, 116, 0.28) 0%, rgba(245, 158, 11, 0.12) 45%, transparent 74%)',
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2"
            />
          ))}
        </div>

        {/* Interactive Green POWER Rocker Switch precision-aligned onto left chassis bezel cutout */}
        <button
          type="button"
          onClick={() => onChange({ ...params, powerOn: !params.powerOn })}
          aria-pressed={params.powerOn}
          aria-label={params.powerOn ? 'Turn amplifier power off' : 'Turn amplifier power on'}
          title={params.powerOn ? 'Power ON (click to turn off)' : 'Power OFF (click to turn on)'}
          style={{ left: '9.45%', top: '44.14%', width: '4.46%', height: '11.10%' }}
          className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[3px] border border-[#121317] bg-[#1e2026] p-[0.26%] shadow-[0_4px_10px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.12),inset_0_-1px_0_rgba(0,0,0,0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          {/* Inner dark bezel recess */}
          <span
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center rounded-[2px] bg-[#0b0c10] p-[8%]"
          >
            {/* Outer green rocker shoulder */}
            <span
              className="relative flex h-full w-full items-center justify-center rounded-[2px] transition-all duration-150"
              style={{
                background: params.powerOn
                  ? 'linear-gradient(180deg, #276e42 0%, #1e5b35 100%)'
                  : 'linear-gradient(180deg, #133120 0%, #0b2014 100%)',
                boxShadow: params.powerOn
                  ? '0 0 16px 3px rgba(56, 150, 90, 0.55), 0 0 32px 8px rgba(34, 197, 94, 0.25)'
                  : 'none',
              }}
            >
              {/* Raised inner green rocker paddle with single crisp white 'I' */}
              <span
                className="relative flex h-[80%] w-[90%] flex-col items-center rounded-[2px] transition-transform duration-150"
                style={{
                  background: params.powerOn
                    ? 'linear-gradient(180deg, #39995c 0%, #2f854e 68%, #297644 100%)'
                    : 'linear-gradient(180deg, #1a472c 0%, #12331f 100%)',
                  boxShadow: params.powerOn
                    ? 'inset 0 1px 1px rgba(255, 255, 255, 0.24), 0 2px 4px rgba(0, 0, 0, 0.45)'
                    : 'inset 0 -2px 4px rgba(0, 0, 0, 0.65)',
                  transform: params.powerOn
                    ? 'translateY(-3%) perspective(100px) rotateX(8deg)'
                    : 'translateY(5%) perspective(100px) rotateX(-12deg)',
                }}
              >
                <span
                  className={`mt-[14%] h-[28%] w-[12%] rounded-[0.5px] transition-opacity ${
                    params.powerOn
                      ? 'bg-[#eef4f0] shadow-[0_0_5px_rgba(255,255,255,0.65)]'
                      : 'bg-zinc-400/35'
                  }`}
                />
              </span>
            </span>
          </span>
        </button>

        {/* Pilot Jewel LED mounted cleanly above the CH switch beside POWER */}
        <div
          aria-label={
            !params.powerOn
              ? 'Amplifier off'
              : params.activeChannel === 1
                ? 'SHEEN Channel Active'
                : 'FIRE Channel Active'
          }
          style={{ left: '16.6%', top: '39.2%', width: '0.95%', forcedColorAdjust: 'none' }}
          className="pointer-events-none absolute z-20 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-zinc-800 bg-zinc-950 p-[1px]"
        >
          <div
            className="h-full w-full rounded-full transition-all duration-150"
            style={{
              background: !params.powerOn
                ? '#260b0b'
                : fireActive
                  ? 'radial-gradient(circle at 35% 35%, #ffffff 0%, #fca5a5 28%, #ef4444 65%, #991b1b 100%)'
                  : 'radial-gradient(circle at 35% 35%, #ffffff 0%, #bbf7d0 28%, #22c55e 65%, #15803d 100%)',
              boxShadow: !params.powerOn
                ? 'none'
                : fireActive
                  ? '0 0 12px 4px rgba(239, 68, 68, 0.92), 0 0 24px 8px rgba(239, 68, 68, 0.45)'
                  : '0 0 12px 4px rgba(34, 197, 94, 0.92), 0 0 24px 8px rgba(34, 197, 94, 0.45)',
            }}
          />
        </div>

        {/* Matte-Black Bat-Handle CHANNEL Toggle Switch positioned beside POWER (clear of channel knobs) */}
        <button
          type="button"
          onClick={toggleChannel}
          role="switch"
          aria-checked={params.activeChannel === 2}
          aria-label="Toggle between SHEEN (Channel 1) and FIRE (Channel 2)"
          title={`Toggle Channel — Active: ${params.activeChannel === 1 ? 'SHEEN (Clean)' : 'FIRE (Rhythm)'}`}
          style={{ left: '16.6%', top: '46.12%', width: '2.45%', forcedColorAdjust: 'none' }}
          className="absolute z-20 flex aspect-square -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <svg
            viewBox="0 0 64 64"
            aria-hidden="true"
            className="h-full w-full overflow-visible drop-shadow-[0_3px_6px_rgba(0,0,0,0.92)]"
            style={{ forcedColorAdjust: 'none' }}
          >
            <defs>
              <linearGradient id="amp-ch-black-nut" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3f434e" />
                <stop offset="45%" stopColor="#1b1d23" />
                <stop offset="100%" stopColor="#08090c" />
              </linearGradient>
              <linearGradient id="amp-ch-black-bat" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#090a0d" />
                <stop offset="32%" stopColor="#343844" />
                <stop offset="68%" stopColor="#14161b" />
                <stop offset="100%" stopColor="#050608" />
              </linearGradient>
            </defs>
            {/* Dark anodized mounting washer */}
            <circle cx="32" cy="32" r="24" fill="#0d0e12" stroke="#2c303a" strokeWidth="2.2" />
            {/* Matte-black hex lock nut */}
            <polygon
              points="32,12 49,22 49,42 32,52 15,42 15,22"
              fill="url(#amp-ch-black-nut)"
              stroke="#3b404d"
              strokeWidth="1.5"
            />
            {/* Recessed bushing collar */}
            <circle cx="32" cy="32" r="11.5" fill="#07080a" stroke="#272a33" strokeWidth="1.4" />
            {/* Matte-black toggle bat handle flipping up (SHEEN Ch1) or down (FIRE Ch2) */}
            {params.activeChannel === 1 ? (
              <g>
                <path
                  d="M 27.5 34 L 24.5 6 C 24.2 1.5 39.8 1.5 39.5 6 L 36.5 34 Z"
                  fill="url(#amp-ch-black-bat)"
                  stroke="#464b59"
                  strokeWidth="1.3"
                />
                <ellipse cx="32" cy="6.5" rx="6.2" ry="3.2" fill="#2d313b" stroke="#525868" strokeWidth="0.9" />
              </g>
            ) : (
              <g>
                <path
                  d="M 27.5 30 L 24.5 58 C 24.2 62.5 39.8 62.5 39.5 58 L 36.5 30 Z"
                  fill="url(#amp-ch-black-bat)"
                  stroke="#464b59"
                  strokeWidth="1.3"
                />
                <ellipse cx="32" cy="57.5" rx="6.2" ry="3.2" fill="#2d313b" stroke="#525868" strokeWidth="0.9" />
              </g>
            )}
          </svg>
        </button>
        <span
          aria-hidden="true"
          style={{ left: '16.6%', top: '52.0%', transform: 'translate(-50%, -50%) scaleX(0.84)' }}
          className="pointer-events-none absolute z-20 font-sans text-[0.95cqw] font-medium tracking-[0.04em] text-[#b4bac4] uppercase select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
        >
          CH
        </span>

        {/* SHEEN (Channel 1) 4 Interactive Knobs (LOW, MID, HIGH, VOL — no GAIN) */}
        {SHEEN_KNOB_KEYS.map(({ key, label }, idx) => (
          <SceneKnob
            key={`sheen-${key}`}
            id={`amp-ch1-${key}`}
            label={label}
            channelName="SHEEN"
            value={params.channels[1][key]}
            defaultValue={5.0}
            leftPct={SHEEN_KNOB_XS[idx]}
            topPct={CHANNEL_KNOB_Y}
            onChange={(v) => updateChannelKnob(1, key, v)}
          />
        ))}

        {/* FIRE (Channel 2) 5 Interactive Knobs (GAIN, LOW, MID, HIGH, VOL) */}
        {FIRE_KNOB_KEYS.map(({ key, label }, idx) => (
          <SceneKnob
            key={`fire-${key}`}
            id={`amp-ch2-${key}`}
            label={label}
            channelName="FIRE"
            value={params.channels[2][key]}
            defaultValue={5.0}
            leftPct={FIRE_KNOB_XS[idx]}
            topPct={CHANNEL_KNOB_Y}
            onChange={(v) => updateChannelKnob(2, key, v)}
          />
        ))}

        {/* MASTER VOLUME Knob aligned onto far-right shaft (Both SHEEN & FIRE channels) */}
        <SceneKnob
          id="amp-master-volume"
          label="MASTER"
          channelName=""
          value={params.masterVolume}
          defaultValue={7.0}
          leftPct={91.45}
          topPct={46.05}
          onChange={(v) => onChange({ ...params, masterVolume: v })}
        />
      </div>
    </div>
  );
};
