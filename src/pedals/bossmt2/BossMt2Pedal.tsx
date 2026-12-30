import React, { useCallback, useId, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { BOSS_CHASSIS_H, BOSS_CHASSIS_W } from '../shared/BossChassis';
import { CrystalJewelLed } from '../shared/CrystalJewelLed';
import type { BossMt2Params } from './types';

const CHUGINN_GRAPHIC_URL = '/assets/aistudio/image_ac81af0c.png';

const ChromeJackBushing: React.FC<{ side: 'left' | 'right'; label: string }> = ({
  side,
  label,
}) => {
  const isLeft = side === 'left';
  return (
    <div
      aria-label={`${label} 1/4-inch jack`}
      title={`${label} 1/4" TS Jack`}
      className={`absolute top-[312px] ${
        isLeft ? '-left-[15px]' : '-right-[15px]'
      } z-10 flex h-11 w-[16px] items-center`}
    >
      <div
        className={`relative flex h-10 w-full items-center ${
          isLeft ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div className="h-[38px] w-[3px] bg-gradient-to-b from-zinc-200 via-zinc-400 to-zinc-700 shadow-sm" />
        <div className="h-[34px] w-[7px] rounded-[1px] border-y border-white/30 bg-gradient-to-b from-zinc-100 via-zinc-400 to-zinc-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]" />
        <div
          className={`h-[24px] w-[6px] bg-gradient-to-b from-zinc-200 via-zinc-500 to-zinc-800 ${
            isLeft ? 'rounded-l-[2px]' : 'rounded-r-[2px]'
          }`}
        />
      </div>
    </div>
  );
};

interface ChuginnFlutedKnobProps {
  label: string;
  value: number;
  defaultValue: number;
  formattedValue: string;
  leftPx: number;
  topPx: number;
  size?: number;
  onChange: (next: number) => void;
}

const ChuginnFlutedKnob: React.FC<ChuginnFlutedKnobProps> = ({
  label,
  value,
  defaultValue,
  formattedValue,
  leftPx,
  topPx,
  size = 66,
  onChange,
}) => {
  const uid = useId().replace(/:/g, '');
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const angleDeg = -135 + clamp01(value) * 270;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      startYRef.current = e.clientY;
      startValRef.current = value;
    },
    [value]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      e.stopPropagation();
      const dy = startYRef.current - e.clientY;
      const sensitivity = e.shiftKey ? 340 : 145;
      onChange(clamp01(startValRef.current + dy / sensitivity));
    },
    [dragging, onChange]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setDragging(false);
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.04 : -0.04;
      onChange(clamp01(value + delta));
    },
    [onChange, value]
  );

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`Chuginn ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={formattedValue}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onWheel={handleWheel}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          onChange(clamp01(value + 0.04));
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          onChange(clamp01(value - 0.04));
        }
      }}
      style={{
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${size}px`,
        height: `${size}px`,
        transform: 'translate(-50%, -50%)',
        touchAction: 'none',
      }}
      className="absolute z-20 flex cursor-ns-resize items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
    >
      {(dragging || hovered) && (
        <div className="pointer-events-none absolute -top-8 left-1/2 z-40 -translate-x-1/2 rounded border border-zinc-500/80 bg-zinc-950/95 px-2 py-0.5 font-mono text-[10.5px] font-bold text-zinc-100 whitespace-nowrap shadow-lg tabular-nums">
          {label}: {formattedValue}
        </div>
      )}

      {/* Matte-Black 6-Fluted Davies Knob matching the Chuginn artwork */}
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full overflow-visible drop-shadow-[0_6px_10px_rgba(0,0,0,0.92)]"
      >
        <defs>
          <radialGradient id={`chug-knob-base-${uid}`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#3c3f46" />
            <stop offset="50%" stopColor="#181a1f" />
            <stop offset="100%" stopColor="#07080a" />
          </radialGradient>
          <radialGradient id={`chug-knob-cap-${uid}`} cx="36%" cy="28%" r="68%">
            <stop offset="0%" stopColor="#464a54" />
            <stop offset="55%" stopColor="#1c1f25" />
            <stop offset="100%" stopColor="#090a0d" />
          </radialGradient>
        </defs>

        <circle cx="50" cy="52" r="46" fill="rgba(0,0,0,0.72)" />

        <g transform={`rotate(${angleDeg} 50 50)`}>
          <circle
            cx="50"
            cy="50"
            r="44.5"
            fill={`url(#chug-knob-base-${uid})`}
            stroke="#050608"
            strokeWidth="2.4"
          />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 50 50)`}>
              <ellipse
                cx="50"
                cy="12.5"
                rx="11.5"
                ry="7.5"
                fill="rgba(0,0,0,0.42)"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="0.9"
              />
            </g>
          ))}
          <circle
            cx="50"
            cy="50"
            r="32"
            fill={`url(#chug-knob-cap-${uid})`}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1.2"
          />
          <rect
            x="47.2"
            y="10.5"
            width="5.6"
            height="27"
            rx="2.6"
            fill="#f8fafc"
            stroke="rgba(0,0,0,0.6)"
            strokeWidth="0.8"
          />
        </g>
      </svg>
    </div>
  );
};

export interface BossMt2PedalProps {
  params: BossMt2Params;
  audioRunning: boolean;
  onChangeParams: (next: Partial<BossMt2Params>) => void;
  onDetentClick?: () => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

export const BossMt2Pedal: React.FC<BossMt2PedalProps> = ({
  params,
  audioRunning,
  onChangeParams,
  onDetentClick,
  scale = 1,
  selected = false,
  expandedView = false,
  onRequestExpand,
}) => {
  const [stompPressed, setStompPressed] = useState(false);

  const ledLit = !params.bypassed;
  const scaledW = Math.round(BOSS_CHASSIS_W * scale);
  const scaledH = Math.round(BOSS_CHASSIS_H * scale);

  return (
    <div
      style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
      className="relative shrink-0 select-none"
    >
      <div
        style={{
          width: `${BOSS_CHASSIS_W}px`,
          height: `${BOSS_CHASSIS_H}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        className="relative"
      >
        {/* Top 9V DC Barrel Collar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-[4px] left-1/2 z-10 h-[6px] w-[26px] -translate-x-1/2 rounded-t-[3px] border-x border-t border-zinc-400/35 bg-gradient-to-r from-zinc-800 via-zinc-400 to-zinc-900"
        />

        <ChromeJackBushing side="left" label="Output" />
        <ChromeJackBushing side="right" label="Input" />

        {/* Matte-Black Die-Cast Chuginn Enclosure with Full-Bleed Celtic Raven & Moon Artwork */}
        <div
          style={{
            background: '#141517',
            borderColor: '#2d3138',
            boxShadow: selected
              ? '0 0 0 3px #f87171, 0 24px 40px rgba(0,0,0,0.9), inset 0 2px 3px rgba(255,255,255,0.18), inset 0 -4px 8px rgba(0,0,0,0.85)'
              : '0 22px 34px rgba(0,0,0,0.86), inset 0 2px 3px rgba(255,255,255,0.14), inset 0 -4px 8px rgba(0,0,0,0.82)',
            forcedColorAdjust: 'none',
          }}
          className="relative h-full w-full overflow-hidden rounded-[20px] border-[2.5px]"
        >
          {/* Tightly Cropped User Chuginn Raven & Full Moon Faceplate (zero white outer border) */}
          <img
            src={CHUGINN_GRAPHIC_URL}
            alt="Chuginn matte-black Celtic raven and full moon distortion pedal"
            referrerPolicy="no-referrer"
            draggable={false}
            style={{
              width: '121.69%',
              height: '110.88%',
              left: '-10.85%',
              top: '-5.49%',
              maxWidth: 'none',
            }}
            className="hd-stage-image pointer-events-none absolute select-none"
          />

          {/* Subtle Matte Cover over Baked-In "CLIP" Wordmark so Top-Center Hosts Clean Jewel LED */}
          <div
            aria-hidden="true"
            style={{
              left: '160px',
              top: '30px',
              width: '68px',
              height: '24px',
              transform: 'translate(-50%, -50%)',
              background: 'linear-gradient(180deg, #1b1c1e 0%, #151618 100%)',
            }}
            className="pointer-events-none absolute z-10 rounded-[4px]"
          />

          {/* Close-Up Expand Button */}
          {!expandedView && onRequestExpand && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestExpand();
              }}
              title="Expand Chuginn close-up"
              aria-label="Expand Chuginn"
              className="absolute top-[11px] right-[11px] z-30 flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[6px] border border-zinc-400/35 bg-black/80 text-zinc-200 shadow-md transition-all hover:scale-105 hover:border-red-400/80 hover:bg-zinc-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              <Maximize2 className="h-[14px] w-[14px]" />
            </button>
          )}

          {/* Left Interactive Knob: VOLUME (params.level) aligned directly over artwork knob */}
          <ChuginnFlutedKnob
            label="VOLUME"
            value={params.level}
            defaultValue={0.54}
            formattedValue={`${Math.round(params.level * 100)}%`}
            leftPx={69}
            topPx={82}
            size={68}
            onChange={(v) => onChangeParams({ level: v })}
          />

          {/* Center Big Faceted Red Amp-Style Crystal Jewel ON/OFF Bubble (covers static toggle cleanly) */}
          <div
            style={{
              left: '160px',
              top: '82px',
              transform: 'translate(-50%, -50%)',
            }}
            className="pointer-events-none absolute z-20 flex flex-col items-center"
          >
            <CrystalJewelLed
              lit={ledLit}
              audioRunning={audioRunning}
              color="red"
              size={50}
              ariaLabel={ledLit ? 'Chuginn Active' : 'Chuginn Bypassed'}
            />
          </div>

          {/* Right Interactive Knob: GAIN (params.dist) aligned directly over artwork knob */}
          <ChuginnFlutedKnob
            label="GAIN"
            value={params.dist}
            defaultValue={0.72}
            formattedValue={`${Math.round(params.dist * 100)}%`}
            leftPx={250}
            topPx={82}
            size={68}
            onChange={(v) => onChangeParams({ dist: v })}
          />

          {/* Bottom Interactive Machined Chrome 3PDT True-Bypass Stomp Footswitch aligned over artwork */}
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
            aria-pressed={!params.bypassed}
            aria-label={`${params.bypassed ? 'Engage' : 'Bypass'} Chuginn`}
            title={
              params.bypassed
                ? 'Click to engage Chuginn'
                : 'Click to bypass Chuginn'
            }
            style={{
              left: '160px',
              top: '447px',
              transform: 'translate(-50%, -50%)',
            }}
            className="group absolute z-20 flex h-[74px] w-[74px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <div
              className="flex h-[70px] w-[70px] items-center justify-center rounded-full border border-zinc-300/45 shadow-[0_8px_18px_rgba(0,0,0,0.95),inset_0_1px_2px_rgba(255,255,255,0.65)]"
              style={{
                background:
                  'radial-gradient(circle at 32% 28%, #e4e4e7 0%, #a1a1aa 44%, #3f3f46 82%, #18181b 100%)',
              }}
            >
              <div
                className="flex h-[52px] w-[52px] items-center justify-center border border-zinc-200/55 shadow-[0_3px_8px_rgba(0,0,0,0.85),inset_0_1px_2px_rgba(255,255,255,0.8)]"
                style={{
                  clipPath:
                    'polygon(25% 4%, 75% 4%, 98% 50%, 75% 96%, 25% 96%, 2% 50%)',
                  background:
                    'linear-gradient(145deg, #f4f4f5 0%, #a1a1aa 46%, #52525b 78%, #27272a 100%)',
                }}
              >
                <div
                  className={`flex h-[32px] w-[32px] items-center justify-center rounded-full border border-zinc-900/90 bg-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)] transition-transform duration-75 ${
                    stompPressed ? 'scale-92' : 'group-hover:scale-[1.03]'
                  }`}
                >
                  <div
                    className="h-[24px] w-[24px] rounded-full border border-white/65 shadow-[0_2px_4px_rgba(0,0,0,0.85),inset_0_2px_3px_rgba(255,255,255,0.9)]"
                    style={{
                      background:
                        'radial-gradient(circle at 34% 28%, #ffffff 0%, #d4d4d8 44%, #71717a 82%, #3f3f46 100%)',
                    }}
                  />
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
