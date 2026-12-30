import React, { useCallback, useId, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import phDoomChassisImg from '../../assets/images/ph_doom_cutout.png';
import type { PhDoomKeyRoot, PhDoomParams, PhDoomTelemetry } from './types';

export const PH_DOOM_ASPECT = 780 / 638;

const PH_DOOM_KEYS: ReadonlyArray<PhDoomKeyRoot> = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

export const IDLE_PH_DOOM_TELEMETRY: PhDoomTelemetry = {
  detectedNote: '--',
  harmonyNote: '--',
  intervalSemitones: 0,
  signalActive: false,
  inputLevel: 0,
  outputLevel: 0,
  waveform: new Array(24).fill(0),
};

interface PhDoomPedalProps {
  params: PhDoomParams;
  telemetry: PhDoomTelemetry;
  audioRunning: boolean;
  width: number;
  selected?: boolean;
  expandedView?: boolean;
  onChangeParams: (next: Partial<PhDoomParams>) => void;
  onToggleMode: () => void;
  onDetentClick?: () => void;
  onRequestExpand?: () => void;
}

const TONE_MIN_HZ = 1200;
const TONE_MAX_HZ = 8500;

function toneHzToNorm(hz: number): number {
  const clamped = Math.max(TONE_MIN_HZ, Math.min(TONE_MAX_HZ, hz));
  return Math.log(clamped / TONE_MIN_HZ) / Math.log(TONE_MAX_HZ / TONE_MIN_HZ);
}

function normToToneHz(norm: number): number {
  const clamped = Math.max(0, Math.min(1, norm));
  return Math.round(TONE_MIN_HZ * Math.pow(TONE_MAX_HZ / TONE_MIN_HZ, clamped));
}

interface FlutedKnobProps {
  id: string;
  label: string;
  leftPct: number;
  topPct: number;
  sizePct: number;
  normalized: number;
  defaultNormalized: number;
  formattedValue: string;
  palette: {
    highlight: string;
    mid: string;
    dark: string;
    rim: string;
  };
  onChangeNormalized: (norm: number) => void;
}

const FlutedKnob: React.FC<FlutedKnobProps> = ({
  id,
  label,
  leftPct,
  topPct,
  sizePct,
  normalized,
  defaultNormalized,
  formattedValue,
  palette,
  onChangeNormalized,
}) => {
  const uid = useId().replace(/:/g, '');
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const startYRef = useRef(0);
  const startNormRef = useRef(normalized);

  const clamped = Math.max(0, Math.min(1, normalized));
  const angleDeg = -135 + clamped * 270;

  const commit = useCallback(
    (next: number) => {
      onChangeNormalized(Math.max(0, Math.min(1, next)));
    },
    [onChangeNormalized]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    startYRef.current = e.clientY;
    startNormRef.current = clamped;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    const dy = startYRef.current - e.clientY;
    const sensitivity = e.shiftKey ? 420 : 140;
    commit(startNormRef.current + dy / sensitivity);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 0.015 : 0.045;
    commit(clamped + (e.deltaY < 0 ? step : -step));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.02 : 0.06;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      commit(clamped + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      commit(clamped - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commit(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      commit(1);
    }
  };

  return (
    <div
      id={id}
      role="slider"
      tabIndex={0}
      aria-label={`Ph. DooM ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      aria-valuetext={formattedValue}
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
        commit(defaultNormalized);
      }}
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: `${sizePct}%`,
        aspectRatio: '1 / 1',
        transform: 'translate(-50%, -50%)',
      }}
      className="absolute z-20 cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
    >
      {/* Floating live value tooltip while adjusting or hovering */}
      {(dragging || hovered) && (
        <div className="pointer-events-none absolute -top-6 left-1/2 z-40 -translate-x-1/2 rounded border border-cyan-400/50 bg-[#050b12]/95 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-cyan-200 whitespace-nowrap shadow-[0_4px_12px_rgba(0,0,0,0.9)]">
          {label} {formattedValue}
        </div>
      )}

      {/* Photorealistic 6-Fluted Davies Stompbox Knob SVG rotating smoothly */}
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full overflow-visible drop-shadow-[0_4px_5px_rgba(0,0,0,0.85)]"
      >
        <defs>
          <radialGradient id={`ph-knob-base-${uid}`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor={palette.highlight} />
            <stop offset="52%" stopColor={palette.mid} />
            <stop offset="100%" stopColor={palette.dark} />
          </radialGradient>
          <radialGradient id={`ph-knob-cap-${uid}`} cx="36%" cy="30%" r="68%">
            <stop offset="0%" stopColor={palette.highlight} />
            <stop offset="60%" stopColor={palette.mid} />
            <stop offset="100%" stopColor={palette.dark} />
          </radialGradient>
          <linearGradient id={`ph-knob-sheen-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
            <stop offset="45%" stopColor="rgba(255,255,255,0.04)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.34)" />
          </linearGradient>
        </defs>

        {/* Ground shadow ring masking the underlying baked knob cleanly */}
        <circle cx="50" cy="52" r="47" fill="rgba(0,0,0,0.68)" />

        <g transform={`rotate(${angleDeg} 50 50)`}>
          {/* Skirted 6-fluted Davies 1510 body */}
          <circle
            cx="50"
            cy="50"
            r="44.5"
            fill={`url(#ph-knob-base-${uid})`}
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
            fill={`url(#ph-knob-cap-${uid})`}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
          <circle
            cx="50"
            cy="50"
            r="32.5"
            fill={`url(#ph-knob-sheen-${uid})`}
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

interface FlipToggleProps {
  label: string;
  isUp: boolean;
  upLabel: string;
  downLabel: string;
  leftPct: number;
  topPct: number;
  caption?: string;
  onToggle: () => void;
}

const FlipToggle: React.FC<FlipToggleProps> = ({
  label,
  isUp,
  upLabel,
  downLabel,
  leftPct,
  topPct,
  caption,
  onToggle,
}) => {
  const uid = useId().replace(/:/g, '');
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isUp}
      aria-label={`${label}: currently ${isUp ? upLabel : downLabel}`}
      title={`${label}: ${isUp ? upLabel : downLabel} (click to flip)`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: '8.8%',
        height: '11.4%',
        transform: 'translate(-50%, -50%)',
        forcedColorAdjust: 'none',
      }}
      className="group absolute z-20 flex cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
    >
      <svg
        viewBox="0 0 64 64"
        style={{ forcedColorAdjust: 'none' }}
        className="h-full w-full overflow-visible"
      >
        <defs>
          <radialGradient id={`tog-nut-${uid}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#3a3d46" />
            <stop offset="52%" stopColor="#17191f" />
            <stop offset="100%" stopColor="#050608" />
          </radialGradient>
          <linearGradient id={`tog-bat-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#050507" />
            <stop offset="30%" stopColor="#2e313a" />
            <stop offset="55%" stopColor="#14161b" />
            <stop offset="100%" stopColor="#020203" />
          </linearGradient>
        </defs>

        {/* Matte-black anodized mounting bezel & hex nut */}
        <circle cx="32" cy="32" r="24" fill="#06070a" stroke="#2c2f38" strokeWidth="2.4" />
        <circle cx="32" cy="32" r="17.5" fill={`url(#tog-nut-${uid})`} stroke="#090a0d" strokeWidth="1.8" />
        <circle cx="32" cy="32" r="10.5" fill="#020304" />

        {/* Subtle cyan micro-dot indicating active throw side (UP vs DOWN) */}
        <circle
          cx="32"
          cy={isUp ? 6 : 58}
          r="3.2"
          fill="#4beeff"
          className="opacity-90 transition-all duration-150"
        />

        {/* Matte-black pivoting toggle bat pointing UP or DOWN */}
        <g className="transition-transform duration-150 ease-out">
          {isUp ? (
            <>
              <path
                d="M 27.5 34 L 25 11 C 25 7.5 39 7.5 39 11 L 36.5 34 Z"
                fill="rgba(0,0,0,0.72)"
                transform="translate(2.5, 3)"
              />
              <path
                d="M 27.5 34 L 25 10.5 C 25 6.8 39 6.8 39 10.5 L 36.5 34 Z"
                fill={`url(#tog-bat-${uid})`}
                stroke="#3f4350"
                strokeWidth="1.1"
              />
              <ellipse cx="32" cy="11.5" rx="6.0" ry="4.1" fill="#2a2d36" opacity="0.92" />
            </>
          ) : (
            <>
              <path
                d="M 27.5 30 L 25 53.5 C 25 57.2 39 57.2 39 53.5 L 36.5 30 Z"
                fill="rgba(0,0,0,0.72)"
                transform="translate(2.5, 3)"
              />
              <path
                d="M 27.5 30 L 25 53.5 C 25 57.2 39 57.2 39 53.5 L 36.5 30 Z"
                fill={`url(#tog-bat-${uid})`}
                stroke="#3f4350"
                strokeWidth="1.1"
              />
              <ellipse cx="32" cy="52.5" rx="6.0" ry="4.1" fill="#262932" opacity="0.88" />
            </>
          )}
        </g>
      </svg>
      {caption && (
        <span
          style={{ forcedColorAdjust: 'none' }}
          className="pointer-events-none absolute top-[106%] left-1/2 -translate-x-1/2 rounded-[2px] border border-zinc-700/75 bg-[#090a0e]/92 px-1 py-[0.5px] font-mono text-[6.5px] font-bold tracking-[0.06em] text-zinc-200 whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
        >
          {caption}
        </span>
      )}
    </button>
  );
};

export const PhDoomPedal: React.FC<PhDoomPedalProps> = ({
  params,
  telemetry,
  audioRunning,
  width,
  selected = false,
  expandedView = false,
  onChangeParams,
  onToggleMode,
  onDetentClick,
  onRequestExpand,
}) => {
  const [bypassPressed, setBypassPressed] = useState(false);
  const [modePressed, setModePressed] = useState(false);

  const height = Math.round(width / PH_DOOM_ASPECT);
  const isActive = !params.bypassed;
  const redLedLit = isActive && audioRunning;
  const blueLedLit = params.testRiffMode;

  // Clean key-only OLED readout: e.g. "D MAJOR", "D MINOR", or "D HARMONIC"
  const keyScreenText =
    params.keyQuality === 'major'
      ? `${params.keyRoot} MAJOR`
      : params.scaleMode === 'harmonic'
        ? `${params.keyRoot} HARMONIC`
        : `${params.keyRoot} MINOR`;

  // Dynamic font sizing proportional to chassis width so OLED is razor-crisp on BOTH board & close-up modal
  const oledScale = width / 260;
  void telemetry;

  return (
    <div
      style={{
        width: `${width}px`,
        height: `${height}px`,
      }}
      className={`relative select-none transition-shadow duration-150 ${
        selected && !expandedView
          ? 'ring-1 ring-cyan-400/55 ring-offset-2 ring-offset-transparent rounded-[12px]'
          : ''
      }`}
    >
      {/* Photorealistic Gothic Stained-Glass "Ph. DooM" Chassis Centerpiece */}
      <img
        src={phDoomChassisImg}
        alt="Ph. DooM Intelligent Diatonic Harmonizer Pedal"
        draggable={false}
        className="pointer-events-none h-full w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.85)]"
      />

      {/* Optional Close-Up Studio Zoom button (only on compact Pedalboard view) */}
      {!expandedView && onRequestExpand && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestExpand();
          }}
          title="Open Ph. DooM Full-Size Close-Up"
          aria-label="Open Ph. DooM close-up view"
          className="absolute top-[3.5%] right-[3.5%] z-30 flex h-5 w-5 cursor-pointer items-center justify-center rounded border border-cyan-400/40 bg-[#070b12]/88 text-cyan-300 opacity-75 shadow-md transition-all hover:scale-105 hover:border-cyan-300 hover:bg-cyan-950/90 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
      )}

      {/* 1. TOP CYAN OLED SCREEN — Clean Key-Only Display */}
      <div
        style={{
          left: '33.6%',
          top: '7.8%',
          width: '32.8%',
          height: '20.4%',
          forcedColorAdjust: 'none',
        }}
        className="pointer-events-none absolute z-10 flex items-center justify-center overflow-hidden rounded-[3px] border border-cyan-400/25 bg-[#03080e] px-[4%] py-[3%] shadow-[inset_0_2px_8px_rgba(0,0,0,0.95)]"
      >
        {/* Subtle CRT/OLED pixel scanline sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(75,238,255,0.12) 0px, rgba(75,238,255,0.12) 1px, transparent 1px, transparent 2px)',
          }}
        />

        <span
          style={{
            fontSize: `${Math.max(9.5, (keyScreenText.length > 8 ? 11.4 : 13.5) * oledScale)}px`,
            lineHeight: 1.05,
            forcedColorAdjust: 'none',
          }}
          className={`relative z-10 font-mono font-bold tracking-[0.06em] whitespace-nowrap ${
            isActive
              ? 'text-[#72f6ff] drop-shadow-[0_0_8px_rgba(75,238,255,0.85)]'
              : 'text-cyan-400/45'
          }`}
        >
          {keyScreenText}
        </span>
      </div>

      {/* 1.5 SCALE KEY SELECTOR STRIP (C D E F G A B) nestled cleanly under OLED bezel */}
      <div
        role="radiogroup"
        aria-label="Ph. DooM Scale Key"
        style={{
          left: '50%',
          top: '31.4%',
          width: '49%',
          transform: 'translate(-50%, -50%)',
          forcedColorAdjust: 'none',
        }}
        className="absolute z-20 flex items-center justify-between gap-[2px] rounded-[4px] border border-zinc-700/80 bg-[#080a0f]/92 px-[3px] py-[2px] shadow-[0_2px_6px_rgba(0,0,0,0.88)]"
      >
        {PH_DOOM_KEYS.map((keyLetter) => {
          const activeKey = params.keyRoot === keyLetter;
          return (
            <button
              key={keyLetter}
              type="button"
              role="radio"
              aria-checked={activeKey}
              aria-label={`Key of ${keyLetter}`}
              title={`Set scale key to ${keyLetter}`}
              onClick={(e) => {
                e.stopPropagation();
                onDetentClick?.();
                onChangeParams({ keyRoot: keyLetter });
              }}
              style={{
                fontSize: `${Math.max(7.2, 8.6 * oledScale)}px`,
                lineHeight: 1.15,
                forcedColorAdjust: 'none',
                backgroundColor: activeKey ? '#0e3a46' : '#141720',
                color: activeKey ? '#7ef9ff' : '#a1a1aa',
                borderColor: activeKey ? '#4beeff' : 'rgba(82,82,91,0.55)',
                boxShadow: activeKey ? '0 0 6px rgba(75,238,255,0.45)' : 'none',
              }}
              className="flex-1 cursor-pointer rounded-[2px] border py-[1.5px] text-center font-mono font-bold transition-all hover:brightness-125 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
            >
              {keyLetter}
            </button>
          );
        })}
      </div>

      {/* 2. THREE INTERACTIVE ROTATING KNOBS (MIX Blue, TONE Yellow, GLIDE Green) */}
      <FlutedKnob
        id={`phdoom-mix-${expandedView ? 'zoom' : 'board'}`}
        label="MIX"
        leftPct={29.74}
        topPct={42.48}
        sizePct={14.6}
        normalized={params.mix}
        defaultNormalized={0.52}
        formattedValue={`${Math.round(params.mix * 100)}%`}
        palette={{
          highlight: '#3b82f6',
          mid: '#1550b8',
          dark: '#0a2564',
          rim: '#07173d',
        }}
        onChangeNormalized={(norm) => onChangeParams({ mix: Math.round(norm * 100) / 100 })}
      />

      <FlutedKnob
        id={`phdoom-tone-${expandedView ? 'zoom' : 'board'}`}
        label="TONE"
        leftPct={50.0}
        topPct={42.79}
        sizePct={14.6}
        normalized={toneHzToNorm(params.toneHz)}
        defaultNormalized={toneHzToNorm(4800)}
        formattedValue={`${(params.toneHz / 1000).toFixed(1)} kHz`}
        palette={{
          highlight: '#fde047',
          mid: '#e5b30f',
          dark: '#8c6205',
          rim: '#593d03',
        }}
        onChangeNormalized={(norm) => onChangeParams({ toneHz: normToToneHz(norm) })}
      />

      <FlutedKnob
        id={`phdoom-glide-${expandedView ? 'zoom' : 'board'}`}
        label="GLIDE"
        leftPct={69.87}
        topPct={41.85}
        sizePct={14.6}
        normalized={params.glide}
        defaultNormalized={0.22}
        formattedValue={`${Math.round(params.glide * 100)}%`}
        palette={{
          highlight: '#34d399',
          mid: '#14844b',
          dark: '#084024',
          rim: '#042615',
        }}
        onChangeNormalized={(norm) => onChangeParams({ glide: Math.round(norm * 100) / 100 })}
      />

      {/* 3. THREE MATTE-BLACK FLIP-TOGGLE SWITCHES (Left: NAT / HARM, Center: MAJ / MIN, Right: +3RD / -6TH) */}
      <FlipToggle
        label="Scale Mode"
        isUp={params.scaleMode === 'natural'}
        upLabel={`${params.keyRoot} Natural Minor`}
        downLabel={`${params.keyRoot} Harmonic Minor`}
        leftPct={36.54}
        topPct={67.08}
        onToggle={() => {
          onDetentClick?.();
          onChangeParams({
            scaleMode: params.scaleMode === 'natural' ? 'harmonic' : 'natural',
          });
        }}
      />

      <FlipToggle
        label="Major / Minor"
        isUp={params.keyQuality === 'major'}
        upLabel={`${params.keyRoot} Major`}
        downLabel={`${params.keyRoot} Minor`}
        leftPct={50.2}
        topPct={67.15}
        caption="MAJ / MIN"
        onToggle={() => {
          onDetentClick?.();
          onChangeParams({
            keyQuality: params.keyQuality === 'major' ? 'minor' : 'major',
          });
        }}
      />

      <FlipToggle
        label="Harmony Voicing"
        isUp={params.voicing === '+3rd'}
        upLabel="+3RD Above"
        downLabel="-6TH Below"
        leftPct={64.49}
        topPct={67.24}
        onToggle={() => {
          onDetentClick?.();
          onChangeParams({
            voicing: params.voicing === '+3rd' ? '-6th' : '+3rd',
          });
        }}
      />

      {/* 4. RED & BLUE FACETED JEWEL LEDS */}
      {/* Left Red Jewel LED — illuminates when pedal is active (not bypassed) */}
      <div
        aria-hidden="true"
        style={{
          left: '16.03%',
          top: '66.77%',
          width: '8.6%',
          aspectRatio: '1 / 1',
          transform: 'translate(-50%, -50%)',
        }}
        className="pointer-events-none absolute z-10 flex items-center justify-center rounded-full"
      >
        <div
          className="h-full w-full rounded-full transition-all duration-150"
          style={
            redLedLit
              ? {
                  background:
                    'radial-gradient(circle at 44% 40%, #ffffff 0%, #ffb4a8 18%, #ff2b2b 52%, #a80808 82%, #3a0303 100%)',
                  boxShadow:
                    '0 0 12px 4px rgba(255, 42, 42, 0.88), 0 0 26px 8px rgba(255, 28, 28, 0.48)',
                }
              : {
                  background:
                    'radial-gradient(circle at 38% 34%, #5e2020 0%, #2c0b0b 58%, #100404 100%)',
                  boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.9)',
                  border: '1px solid rgba(110,45,45,0.45)',
                }
          }
        />
      </div>

      {/* Right Blue Jewel LED — illuminates when built-in Test Riff Synth MODE is active */}
      <div
        aria-hidden="true"
        style={{
          left: '83.85%',
          top: '66.77%',
          width: '8.6%',
          aspectRatio: '1 / 1',
          transform: 'translate(-50%, -50%)',
        }}
        className="pointer-events-none absolute z-10 flex items-center justify-center rounded-full"
      >
        <div
          className="h-full w-full rounded-full transition-all duration-150"
          style={
            blueLedLit
              ? {
                  background:
                    'radial-gradient(circle at 44% 40%, #ffffff 0%, #bae6fd 20%, #3b82f6 52%, #1d4ed8 82%, #0c1f63 100%)',
                  boxShadow:
                    '0 0 12px 4px rgba(59, 130, 246, 0.9), 0 0 26px 8px rgba(37, 99, 235, 0.5)',
                }
              : {
                  background:
                    'radial-gradient(circle at 38% 34%, #1e3154 0%, #0d1629 58%, #050912 100%)',
                  boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.9)',
                  border: '1px solid rgba(60,95,155,0.45)',
                }
          }
        />
      </div>

      {/* 5. TWO MOMENTARY FOOTSWITCHES (Left: BYPASS, Right: MODE) */}
      <button
        type="button"
        aria-pressed={isActive}
        aria-label={isActive ? 'Bypass Ph. DooM pedal' : 'Engage Ph. DooM pedal'}
        title={isActive ? 'BYPASS: Pedal Active (click to bypass)' : 'BYPASS: Bypassed (click to engage)'}
        onPointerDown={(e) => {
          e.stopPropagation();
          setBypassPressed(true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          setBypassPressed(false);
        }}
        onPointerLeave={() => setBypassPressed(false)}
        onClick={(e) => {
          e.stopPropagation();
          onDetentClick?.();
          onChangeParams({ bypassed: !params.bypassed });
        }}
        style={{
          left: '17.31%',
          top: '85.42%',
          width: '15.2%',
          aspectRatio: '1 / 1',
          transform: `translate(-50%, -50%) scale(${bypassPressed ? 0.92 : 1})`,
        }}
        className="absolute z-20 cursor-pointer rounded-full transition-transform duration-75 hover:ring-2 hover:ring-rose-400/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
      />

      <button
        type="button"
        aria-pressed={params.testRiffMode}
        aria-label={
          params.testRiffMode
            ? 'Switch Ph. DooM mode from built-in test riff synth to live guitar input'
            : 'Switch Ph. DooM mode to built-in D Minor test riff synthesizer'
        }
        title={
          params.testRiffMode
            ? 'MODE: Built-in Test Riff Synth ON (click to switch to Live Input)'
            : 'MODE: Live Guitar / Rig Input (click to play built-in D Minor Test Riff)'
        }
        onPointerDown={(e) => {
          e.stopPropagation();
          setModePressed(true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          setModePressed(false);
        }}
        onPointerLeave={() => setModePressed(false)}
        onClick={(e) => {
          e.stopPropagation();
          onDetentClick?.();
          onToggleMode();
        }}
        style={{
          left: '84.36%',
          top: '84.95%',
          width: '15.2%',
          aspectRatio: '1 / 1',
          transform: `translate(-50%, -50%) scale(${modePressed ? 0.92 : 1})`,
        }}
        className="absolute z-20 cursor-pointer rounded-full transition-transform duration-75 hover:ring-2 hover:ring-sky-400/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      />
    </div>
  );
};
