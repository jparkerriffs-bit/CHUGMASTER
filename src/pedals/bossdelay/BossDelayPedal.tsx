import React, { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { BOSS_CHASSIS_H, BOSS_CHASSIS_W, BossKnob } from '../shared/BossChassis';
import { CrystalJewelLed } from '../shared/CrystalJewelLed';
import type { BossDelayParams } from './types';

const ChromeJackBushing: React.FC<{ side: 'left' | 'right'; label: string }> = ({
  side,
  label,
}) => {
  const isLeft = side === 'left';
  return (
    <div
      aria-label={`${label} 1/4-inch jack`}
      title={`${label} 1/4" TS Jack`}
      className={`absolute top-[226px] ${
        isLeft ? '-left-[15px]' : '-right-[15px]'
      } z-10 flex h-11 w-[16px] items-center`}
    >
      <div
        className={`relative flex h-10 w-full items-center ${
          isLeft ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div className="h-[38px] w-[3px] bg-gradient-to-b from-slate-100 via-slate-400 to-slate-700 shadow-sm" />
        <div className="h-[34px] w-[7px] rounded-[1px] border-y border-white/40 bg-gradient-to-b from-white via-slate-300 to-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]" />
        <div
          className={`h-[24px] w-[6px] bg-gradient-to-b from-slate-200 via-slate-500 to-slate-800 ${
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
    className={`pointer-events-none absolute z-20 flex h-[12px] w-[12px] items-center justify-center rounded-full border border-slate-700/80 ${posClass}`}
    style={{
      background:
        'radial-gradient(circle at 32% 28%, #f8fafc 0%, #cbd5e1 48%, #64748b 85%, #1e293b 100%)',
      boxShadow: '0 1px 2px rgba(0,0,0,0.6), inset 0 1px 1px rgba(255,255,255,0.75)',
    }}
  >
    <div className="h-[1.5px] w-[6.5px] rotate-45 rounded-full bg-slate-900/85" />
  </div>
);

export interface BossDelayPedalProps {
  params: BossDelayParams;
  audioRunning: boolean;
  onChangeParams: (next: Partial<BossDelayParams>) => void;
  onDetentClick?: () => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

export const BossDelayPedal: React.FC<BossDelayPedalProps> = ({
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

  const delayMs = Math.round(40 * Math.pow(800 / 40, params.time));
  const knobCapBg =
    'radial-gradient(circle at 35% 28%, #2563eb 0%, #1d4ed8 56%, #1e3a8a 100%)';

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
          className="pointer-events-none absolute -top-[4px] left-1/2 z-10 h-[6px] w-[26px] -translate-x-1/2 rounded-t-[3px] border-x border-t border-slate-400/50 bg-gradient-to-r from-slate-800 via-slate-300 to-slate-900"
        />

        <ChromeJackBushing side="left" label="Output" />
        <ChromeJackBushing side="right" label="Input" />

        {/* Custom Boutique Glacier-White & Cobalt Digital Delay Enclosure */}
        <div
          style={{
            background:
              'linear-gradient(165deg, #f3f7fc 0%, #dbe5f2 46%, #bfcfe3 88%, #a6bad4 100%)',
            borderColor: '#7c96b8',
            boxShadow: selected
              ? '0 0 0 3px #60a5fa, 0 24px 40px rgba(0,0,0,0.85), inset 0 2px 4px rgba(255,255,255,0.9), inset 0 -5px 10px rgba(15,23,42,0.35)'
              : '0 22px 34px rgba(0,0,0,0.82), inset 0 2px 4px rgba(255,255,255,0.85), inset 0 -5px 10px rgba(15,23,42,0.32)',
            forcedColorAdjust: 'none',
          }}
          className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[20px] border-[2.5px] px-5 pt-6 pb-6"
        >
          {/* Subtle anodized horizontal grain & diagonal echo wave motif */}
          <svg
            aria-hidden="true"
            viewBox="0 0 320 528"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <rect
              x="12"
              y="12"
              width="296"
              height="504"
              rx="14"
              fill="none"
              stroke="#1e3a8a"
              strokeOpacity="0.22"
              strokeWidth="1.5"
            />
            {/* Minimalist decaying echo ripple arcs */}
            <g fill="none" stroke="#1d4ed8" strokeLinecap="round">
              <path d="M 48 242 Q 160 198 272 242" strokeOpacity="0.26" strokeWidth="2.5" />
              <path d="M 68 258 Q 160 224 252 258" strokeOpacity="0.20" strokeWidth="2" />
              <path d="M 92 273 Q 160 248 228 273" strokeOpacity="0.14" strokeWidth="1.6" />
              <path d="M 118 287 Q 160 270 202 287" strokeOpacity="0.09" strokeWidth="1.2" />
            </g>
          </svg>

          <CornerScrew posClass="top-[11px] left-[11px]" />
          <CornerScrew posClass="top-[11px] right-[11px]" />
          <CornerScrew posClass="bottom-[11px] left-[11px]" />
          <CornerScrew posClass="bottom-[11px] right-[11px]" />

          {/* Close-Up Expand Button */}
          {!expandedView && onRequestExpand && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestExpand();
              }}
              title="Expand Digital Delay close-up"
              aria-label="Expand Digital Delay"
              className="absolute top-[13px] right-[26px] z-30 flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[6px] border border-blue-900/35 bg-[#0f172a]/85 text-blue-200 shadow-md transition-all hover:scale-105 hover:border-blue-400 hover:bg-[#1e3a8a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Maximize2 className="h-[15px] w-[15px]" />
            </button>
          )}

          {/* Top 2-Knob Control Deck: LEVEL · Status LED · TIME */}
          <div className="relative z-10 mt-3 flex items-start justify-between px-3">
            <BossKnob
              label="LEVEL"
              value={params.level}
              defaultValue={0.45}
              formattedValue={`${Math.round(params.level * 100)}%`}
              capBg={knobCapBg}
              pointerColor="#ffffff"
              labelColor="#0f2557"
              size={66}
              onChange={(v) => onChangeParams({ level: v })}
            />

            {/* Big Faceted Red Amp-Style Crystal Jewel ON/OFF Bubble */}
            <div className="mt-1 flex flex-col items-center">
              <CrystalJewelLed
                lit={ledLit}
                audioRunning={audioRunning}
                color="red"
                size={48}
                ariaLabel={ledLit ? 'Digital Delay Active' : 'Digital Delay Bypassed'}
              />
              <span className="mt-1.5 font-mono text-[8.5px] font-black tracking-[0.18em] text-[#1e3a8a] uppercase">
                {ledLit ? 'ON' : 'OFF'}
              </span>
            </div>

            <BossKnob
              label="TIME"
              value={params.time}
              defaultValue={0.56}
              formattedValue={`${delayMs} ms`}
              capBg={knobCapBg}
              pointerColor="#ffffff"
              labelColor="#0f2557"
              size={66}
              onChange={(v) => onChangeParams({ time: v })}
            />
          </div>

          {/* Center Title Plate & Side Jack Silkscreen */}
          <div className="relative z-10 flex flex-col items-center">
            <div className="mb-3 flex w-full items-center justify-between px-1">
              <span className="font-mono text-[8.5px] font-extrabold tracking-[0.1em] text-slate-700/80 uppercase">
                ◄ OUT
              </span>
              <span className="font-mono text-[10px] font-black tracking-[0.18em] text-blue-800/85 tabular-nums">
                {delayMs} MS
              </span>
              <span className="font-mono text-[8.5px] font-extrabold tracking-[0.1em] text-slate-700/80 uppercase">
                IN ◄
              </span>
            </div>

            <div className="rounded-[10px] border-2 border-[#1e3a8a]/85 bg-gradient-to-b from-[#172554] to-[#0f172a] px-5 py-2.5 text-center shadow-[0_6px_14px_rgba(15,23,42,0.45)]">
              <div className="font-sans text-[22px] font-black tracking-[0.12em] text-white uppercase leading-none">
                DIGITAL DELAY
              </div>
              <div className="mt-1 font-mono text-[9px] font-bold tracking-[0.26em] text-sky-300/90 uppercase">
                PRECISION ECHO
              </div>
            </div>
          </div>

          {/* Bottom Machined Chrome 3PDT True-Bypass Stomp Footswitch */}
          <div className="relative z-10 flex flex-col items-center pb-1">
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
              aria-label={`${params.bypassed ? 'Engage' : 'Bypass'} Digital Delay`}
              title={
                params.bypassed
                  ? 'Click to engage Digital Delay'
                  : 'Click to bypass Digital Delay'
              }
              className="group relative flex h-[78px] w-[78px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <div
                className="flex h-[74px] w-[74px] items-center justify-center rounded-full border border-slate-500/75 shadow-[0_8px_16px_rgba(15,23,42,0.55),inset_0_2px_3px_rgba(255,255,255,0.85)]"
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #ffffff 0%, #cbd5e1 44%, #64748b 82%, #1e293b 100%)',
                }}
              >
                <div
                  className="flex h-[56px] w-[56px] items-center justify-center border border-white/70 shadow-[0_3px_8px_rgba(0,0,0,0.55),inset_0_1px_2px_rgba(255,255,255,0.85)]"
                  style={{
                    clipPath:
                      'polygon(25% 4%, 75% 4%, 98% 50%, 75% 96%, 25% 96%, 2% 50%)',
                    background:
                      'linear-gradient(145deg, #f8fafc 0%, #94a3b8 46%, #475569 78%, #1e293b 100%)',
                  }}
                >
                  <div
                    className={`flex h-[34px] w-[34px] items-center justify-center rounded-full border border-slate-900/90 bg-slate-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)] transition-transform duration-75 ${
                      stompPressed ? 'scale-92' : 'group-hover:scale-[1.03]'
                    }`}
                  >
                    <div
                      className="h-[26px] w-[26px] rounded-full border border-white/75 shadow-[0_2px_4px_rgba(0,0,0,0.75),inset_0_2px_3px_rgba(255,255,255,0.92)]"
                      style={{
                        background:
                          'radial-gradient(circle at 34% 28%, #ffffff 0%, #e2e8f0 44%, #94a3b8 82%, #475569 100%)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </button>

            <span className="mt-2 font-mono text-[9.5px] font-black tracking-[0.24em] text-[#172554] uppercase">
              {params.bypassed ? 'BYPASSED' : 'ACTIVE'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
