import React, { useCallback, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { CrystalJewelLed } from '../shared/CrystalJewelLed';
import type { BossChorusParams } from './types';

/** 2-slot wide die-cast enclosure (identical board footprint to Vitamin D & Ph. DooM) */
export const ELECTRIC_MISTRESS_BASE_W = 620;
export const ELECTRIC_MISTRESS_BASE_H = 528;

const ChromeJackBushing: React.FC<{
  side: 'left' | 'right';
  topPx: number;
  label: string;
}> = ({ side, topPx, label }) => {
  const isLeft = side === 'left';
  return (
    <div
      aria-label={`${label} 1/4-inch jack`}
      title={`${label} 1/4" TS Jack`}
      style={{ top: `${topPx}px` }}
      className={`absolute ${
        isLeft ? '-left-[15px]' : '-right-[15px]'
      } z-10 flex h-11 w-[16px] items-center`}
    >
      <div
        className={`relative flex h-10 w-full items-center ${
          isLeft ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div className="h-[38px] w-[3px] bg-gradient-to-b from-zinc-100 via-zinc-400 to-zinc-700 shadow-sm" />
        <div className="h-[34px] w-[7px] rounded-[1px] border-y border-white/40 bg-gradient-to-b from-white via-zinc-300 to-zinc-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]" />
        <div
          className={`h-[24px] w-[6px] bg-gradient-to-b from-zinc-200 via-zinc-500 to-zinc-800 ${
            isLeft ? 'rounded-l-[2px]' : 'rounded-r-[2px]'
          }`}
        />
      </div>
    </div>
  );
};

interface MistressPointerKnobProps {
  label: string;
  leftPct: number;
  topPct: number;
  value: number;
  defaultValue: number;
  formattedValue: string;
  pointerColor: string;
  onChange: (next: number) => void;
}

const MistressPointerKnob: React.FC<MistressPointerKnobProps> = ({
  label,
  leftPct,
  topPct,
  value,
  defaultValue,
  formattedValue,
  pointerColor,
  onChange,
}) => {
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const startYRef = useRef(0);
  const startValRef = useRef(value);

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const angleDeg = -135 + clamp01(value) * 270;
  const size = 90;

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
      const sensitivity = e.shiftKey ? 340 : 150;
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
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        transform: 'translate(-50%, -50%)',
      }}
      className="absolute z-20 flex flex-col items-center select-none"
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={`MistresS ${label}`}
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
        style={{ width: `${size}px`, height: `${size}px`, touchAction: 'none' }}
        className="relative flex cursor-ns-resize items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {/* Dark fluted boutique knob skirt + luminous pointer bar */}
        <div
          style={{
            width: `${size}px`,
            height: `${size}px`,
            transform: `rotate(${angleDeg}deg)`,
            background:
              'repeating-conic-gradient(from 0deg, #272b33 0deg 14deg, #0b0d11 14deg 30deg)',
            boxShadow:
              '0 10px 18px rgba(0,0,0,0.82), 0 2px 4px rgba(0,0,0,0.85), inset 0 1.5px 2px rgba(255,255,255,0.25), inset 0 -3px 5px rgba(0,0,0,0.92)',
          }}
          className="relative flex items-center justify-center rounded-full border border-zinc-800"
        >
          {/* Inner stepped satin cap */}
          <div
            style={{
              width: `${Math.round(size * 0.72)}px`,
              height: `${Math.round(size * 0.72)}px`,
              background:
                'radial-gradient(circle at 36% 28%, #343944 0%, #151820 62%, #080a0e 100%)',
              boxShadow:
                'inset 0 1.5px 2px rgba(255,255,255,0.25), inset 0 -2px 4px rgba(0,0,0,0.88)',
            }}
            className="relative flex items-start justify-center rounded-full border border-zinc-700/75"
          >
            {/* High-contrast pointer stripe */}
            <div
              style={{
                backgroundColor: pointerColor,
                boxShadow: `0 0 6px ${pointerColor}`,
              }}
              className="mt-[3px] h-[46%] w-[4.5px] rounded-full"
            />
          </div>
        </div>
      </div>

      {/* Live readout tooltip on hover / drag */}
      {(dragging || hovered) && (
        <div className="pointer-events-none absolute -top-8 left-1/2 z-40 -translate-x-1/2 rounded border border-cyan-400/70 bg-zinc-950/95 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-100 whitespace-nowrap shadow-lg tabular-nums">
          {label}: {formattedValue}
        </div>
      )}
    </div>
  );
};

export interface BossChorusPedalProps {
  params: BossChorusParams;
  audioRunning: boolean;
  onChangeParams: (next: Partial<BossChorusParams>) => void;
  onDetentClick?: () => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

export const BossChorusPedal: React.FC<BossChorusPedalProps> = ({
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
  const inFilterMatrix = params.rate < 0.04;
  const scaledW = Math.round(ELECTRIC_MISTRESS_BASE_W * scale);
  const scaledH = Math.round(ELECTRIC_MISTRESS_BASE_H * scale);

  const rateHz = inFilterMatrix
    ? 0
    : 0.08 * Math.pow(7.5 / 0.08, (params.rate - 0.04) / 0.96);
  const rateText = inFilterMatrix
    ? 'FILTER MATRIX'
    : `${rateHz.toFixed(rateHz < 1 ? 2 : 1)} Hz`;

  return (
    <div
      style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
      className="relative shrink-0 select-none"
    >
      <div
        style={{
          width: `${ELECTRIC_MISTRESS_BASE_W}px`,
          height: `${ELECTRIC_MISTRESS_BASE_H}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        className="relative"
      >
        {/* Top 9V DC Power Jack Collar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-[4px] left-1/2 z-10 h-[6px] w-[30px] -translate-x-1/2 rounded-t-[3px] border-x border-t border-zinc-400/60 bg-gradient-to-r from-zinc-800 via-zinc-300 to-zinc-900"
        />

        {/* Dual Stereo Outputs (Left) & Mono Input (Right) */}
        <ChromeJackBushing side="left" topPx={176} label="Main Output" />
        <ChromeJackBushing side="left" topPx={292} label="Stereo Output" />
        <ChromeJackBushing side="right" topPx={228} label="Input" />

        {/* Dark Charcoal Die-Cast MistresS Enclosure with Custom Pirate Pin-Up Graphic */}
        <div
          style={{
            backgroundColor: '#16191f',
            borderColor: '#2e3542',
            boxShadow: selected
              ? '0 0 0 3px #22d3ee, 0 26px 42px rgba(0,0,0,0.88), inset 0 2px 4px rgba(255,255,255,0.22)'
              : '0 22px 34px rgba(0,0,0,0.86), inset 0 2px 4px rgba(255,255,255,0.16)',
            forcedColorAdjust: 'none',
          }}
          className="relative h-full w-full overflow-hidden rounded-[22px] border-[3px]"
        >
          {/* Full-bleed MistresS Pirate Pin-Up Faceplate Artwork */}
          <img
            src="/assets/aistudio/image_ac4f8328.png"
            alt="MistresS Stereo Flanger Chorus"
            draggable={false}
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
            style={{ filter: 'contrast(1.12) saturate(1.16)' }}
          />

          {/* Clean dark-charcoal cover erasing manufacturer wordmark */}
          <div
            aria-hidden="true"
            style={{
              left: '39.4%',
              top: '46.8%',
              width: '21.6%',
              height: '5.2%',
              backgroundColor: '#181b20',
            }}
            className="pointer-events-none absolute z-10 rounded-[4px]"
          />

          {/* Sleek Neon-Bordered MistresS Nameplate covering original model text */}
          <div
            aria-hidden="true"
            style={{
              left: '20.5%',
              top: '51.5%',
              width: '59.0%',
              height: '9.2%',
              background:
                'linear-gradient(180deg, #141820 0%, #0b0e14 52%, #141820 100%)',
              border: '2px solid #22d3ee',
              boxShadow:
                '0 0 14px rgba(34,211,238,0.45), inset 0 0 0 1.5px rgba(244,114,182,0.42)',
            }}
            className="pointer-events-none absolute z-10 flex items-center justify-center rounded-[10px]"
          >
            <span
              style={{
                background:
                  'linear-gradient(180deg, #ffffff 0%, #e0faff 55%, #67e8f9 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter:
                  'drop-shadow(1px 1px 0 rgba(6,182,212,0.85)) drop-shadow(2px 2px 3px rgba(236,72,153,0.65))',
              }}
              className="font-serif text-[34px] font-black italic tracking-[0.04em] leading-none"
            >
              MistresS
            </span>
          </div>

          {/* Close-Up Expand Button */}
          {!expandedView && onRequestExpand && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestExpand();
              }}
              title="Expand MistresS close-up"
              aria-label="Expand MistresS"
              className="absolute top-[16px] right-[24px] z-30 flex h-[32px] w-[32px] cursor-pointer items-center justify-center rounded-[6px] border border-cyan-500/45 bg-[#0b151e]/88 text-cyan-200 shadow-md transition-all hover:scale-105 hover:border-cyan-300 hover:bg-[#0f2433] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Maximize2 className="h-[15px] w-[15px]" />
            </button>
          )}

          {/* 3 Interactive Pointer Knobs aligned dead-center onto the graphic's dial rings */}
          <MistressPointerKnob
            label="RATE"
            leftPct={20.8}
            topPct={23.2}
            value={params.rate}
            defaultValue={0.34}
            formattedValue={rateText}
            pointerColor="#67e8f9"
            onChange={(v) => onChangeParams({ rate: v })}
          />
          <MistressPointerKnob
            label="FLANGER DEPTH"
            leftPct={50.0}
            topPct={23.2}
            value={params.flangerDepth}
            defaultValue={0.58}
            formattedValue={`${Math.round(params.flangerDepth * 100)}%`}
            pointerColor="#f8fafc"
            onChange={(v) => onChangeParams({ flangerDepth: v })}
          />
          <MistressPointerKnob
            label="CHORUS DEPTH"
            leftPct={79.0}
            topPct={23.2}
            value={params.chorusDepth}
            defaultValue={0.52}
            formattedValue={`${Math.round(params.chorusDepth * 100)}%`}
            pointerColor="#f472b6"
            onChange={(v) => onChangeParams({ chorusDepth: v })}
          />

          {/* Interactive Filter Matrix quick-toggle badge seated cleanly on the left matrix callout */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeParams({ rate: inFilterMatrix ? 0.34 : 0.0 });
            }}
            style={{ left: '15.2%', top: '34.4%', transform: 'translate(-50%, -50%)' }}
            title="Toggle Filter Matrix mode (freezes flanger sweep into a manual metallic comb filter)"
            className={`absolute z-20 cursor-pointer rounded px-2 py-0.5 font-mono text-[9.5px] font-black tracking-[0.1em] uppercase transition-all ${
              inFilterMatrix
                ? 'border border-pink-400 bg-pink-600 text-white shadow-[0_0_12px_rgba(236,72,153,0.85)]'
                : 'border border-cyan-400/55 bg-[#0c131b]/95 text-cyan-300 hover:border-pink-400 hover:text-pink-200'
            }`}
          >
            FILTER MATRIX
          </button>

          {/* Red STATUS Faceted Crystal Jewel aligned over graphic STATUS circle */}
          <div
            style={{ left: '32.3%', top: '70.0%', transform: 'translate(-50%, -50%)' }}
            className="pointer-events-none absolute z-20"
          >
            <CrystalJewelLed
              lit={ledLit}
              audioRunning={audioRunning}
              color="red"
              size={44}
              ariaLabel={ledLit ? 'MistresS Active' : 'MistresS Bypassed'}
            />
          </div>

          {/* Cyan MATRIX Faceted Crystal Jewel aligned over graphic MATRIX circle */}
          <div
            style={{ left: '67.6%', top: '70.0%', transform: 'translate(-50%, -50%)' }}
            className="pointer-events-none absolute z-20"
          >
            <CrystalJewelLed
              lit={ledLit && inFilterMatrix}
              audioRunning={audioRunning}
              color="cyan"
              size={38}
              ariaLabel={ledLit && inFilterMatrix ? 'Filter Matrix Active' : 'Filter Matrix Off'}
            />
          </div>

          {/* Heavy Machined Chrome 3PDT Footswitch aligned over graphic BYPASS ring */}
          <div
            style={{ left: '50.0%', top: '80.0%', transform: 'translate(-50%, -50%)' }}
            className="absolute z-20"
          >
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
              aria-label={`${params.bypassed ? 'Engage' : 'Bypass'} MistresS`}
              title={
                params.bypassed
                  ? 'Click to engage MistresS'
                  : 'Click to bypass MistresS'
              }
              className="group relative flex h-[86px] w-[86px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {/* Chrome dress washer */}
              <div
                className="flex h-[82px] w-[82px] items-center justify-center rounded-full border border-zinc-600/80 shadow-[0_8px_18px_rgba(0,0,0,0.78),inset_0_2px_3px_rgba(255,255,255,0.85)]"
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #ffffff 0%, #cbd5e1 44%, #64748b 82%, #1e293b 100%)',
                }}
              >
                {/* Chrome hex nut */}
                <div
                  className="flex h-[60px] w-[60px] items-center justify-center border border-white/70 shadow-[0_3px_8px_rgba(0,0,0,0.65),inset_0_1.5px_2px_rgba(255,255,255,0.9)]"
                  style={{
                    clipPath:
                      'polygon(25% 4%, 75% 4%, 98% 50%, 75% 96%, 25% 96%, 2% 50%)',
                    background:
                      'linear-gradient(145deg, #f8fafc 0%, #94a3b8 46%, #475569 78%, #1e293b 100%)',
                  }}
                >
                  {/* Plunger well + machined chrome stomp cap */}
                  <div
                    className={`flex h-[36px] w-[36px] items-center justify-center rounded-full border border-zinc-900 bg-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)] transition-transform duration-75 ${
                      stompPressed ? 'scale-92' : 'group-hover:scale-[1.03]'
                    }`}
                  >
                    <div
                      className="h-[28px] w-[28px] rounded-full border border-white/80 shadow-[0_2px_5px_rgba(0,0,0,0.8),inset_0_2px_3px_rgba(255,255,255,0.95)]"
                      style={{
                        background:
                          'radial-gradient(circle at 34% 28%, #ffffff 0%, #e2e8f0 42%, #94a3b8 80%, #475569 100%)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
