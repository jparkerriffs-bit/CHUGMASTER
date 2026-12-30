import React, { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { BOSS_CHASSIS_H, BOSS_CHASSIS_W, BossKnob } from '../shared/BossChassis';
import { CrystalJewelLed } from '../shared/CrystalJewelLed';
import type { BossReverbParams } from './types';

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
        <div className="h-[38px] w-[3px] bg-gradient-to-b from-slate-200 via-slate-400 to-slate-700 shadow-sm" />
        <div className="h-[34px] w-[7px] rounded-[1px] border-y border-white/35 bg-gradient-to-b from-slate-100 via-slate-400 to-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]" />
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
    className={`pointer-events-none absolute z-20 flex h-[12px] w-[12px] items-center justify-center rounded-full border border-black/80 ${posClass}`}
    style={{
      background:
        'radial-gradient(circle at 32% 28%, #e2e8f0 0%, #94a3b8 46%, #334155 86%, #0f172a 100%)',
      boxShadow: '0 1px 2px rgba(0,0,0,0.85), inset 0 1px 1px rgba(255,255,255,0.5)',
    }}
  >
    <div className="h-[1.5px] w-[6.5px] rotate-45 rounded-full bg-slate-950/90" />
  </div>
);

export interface BossReverbPedalProps {
  params: BossReverbParams;
  audioRunning: boolean;
  onChangeParams: (next: Partial<BossReverbParams>) => void;
  onDetentClick?: () => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

export const BossReverbPedal: React.FC<BossReverbPedalProps> = ({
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

  const decaySec = (0.7 + Math.pow(params.time, 1.35) * 6.8).toFixed(1);
  const knobCapBg =
    'radial-gradient(circle at 35% 28%, #475569 0%, #1e293b 58%, #090d16 100%)';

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
          className="pointer-events-none absolute -top-[4px] left-1/2 z-10 h-[6px] w-[26px] -translate-x-1/2 rounded-t-[3px] border-x border-t border-slate-400/40 bg-gradient-to-r from-slate-800 via-slate-400 to-slate-900"
        />

        <ChromeJackBushing side="left" label="Output" />
        <ChromeJackBushing side="right" label="Input" />

        {/* Custom Boutique Anodized Titanium-Slate Studio Reverb Enclosure */}
        <div
          style={{
            background:
              'linear-gradient(165deg, #273247 0%, #171f2e 48%, #0d1320 100%)',
            borderColor: '#475569',
            boxShadow: selected
              ? '0 0 0 3px #94a3b8, 0 24px 40px rgba(0,0,0,0.88), inset 0 2px 3px rgba(226,232,240,0.24), inset 0 -5px 10px rgba(0,0,0,0.82)'
              : '0 22px 34px rgba(0,0,0,0.84), inset 0 2px 3px rgba(226,232,240,0.18), inset 0 -5px 10px rgba(0,0,0,0.78)',
            forcedColorAdjust: 'none',
          }}
          className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[20px] border-[2.5px] px-5 pt-6 pb-6"
        >
          {/* Subtle atmospheric hall wave rings silkscreen */}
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
              stroke="#94a3b8"
              strokeOpacity="0.22"
              strokeWidth="1.5"
            />
            <g fill="none" stroke="#67e8f9">
              <ellipse cx="160" cy="264" rx="118" ry="44" strokeOpacity="0.10" strokeWidth="1.2" />
              <ellipse cx="160" cy="264" rx="90" ry="33" strokeOpacity="0.16" strokeWidth="1.5" />
              <ellipse cx="160" cy="264" rx="62" ry="22" strokeOpacity="0.22" strokeWidth="1.8" />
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
              title="Expand Reverb close-up"
              aria-label="Expand Reverb"
              className="absolute top-[13px] right-[26px] z-30 flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[6px] border border-slate-400/30 bg-[#090d16]/85 text-slate-200 shadow-md transition-all hover:scale-105 hover:border-cyan-300/75 hover:bg-[#162033] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Maximize2 className="h-[15px] w-[15px]" />
            </button>
          )}

          {/* Top 2-Knob Control Deck: LEVEL · Status LED · TIME */}
          <div className="relative z-10 mt-3 flex items-start justify-between px-3">
            <BossKnob
              label="LEVEL"
              value={params.level}
              defaultValue={0.38}
              formattedValue={`${Math.round(params.level * 100)}%`}
              capBg={knobCapBg}
              pointerColor="#a5f3fc"
              labelColor="#e2e8f0"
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
                ariaLabel={ledLit ? 'Reverb Active' : 'Reverb Bypassed'}
              />
              <span className="mt-1.5 font-mono text-[8.5px] font-bold tracking-[0.18em] text-slate-200/85 uppercase">
                {ledLit ? 'ON' : 'OFF'}
              </span>
            </div>

            <BossKnob
              label="TIME"
              value={params.time}
              defaultValue={0.48}
              formattedValue={`${decaySec} s`}
              capBg={knobCapBg}
              pointerColor="#a5f3fc"
              labelColor="#e2e8f0"
              size={66}
              onChange={(v) => onChangeParams({ time: v })}
            />
          </div>

          {/* Center Title Plate & Side Jack Silkscreen */}
          <div className="relative z-10 flex flex-col items-center">
            <div className="mb-3 flex w-full items-center justify-between px-1">
              <span className="font-mono text-[8.5px] font-bold tracking-[0.1em] text-slate-300/65 uppercase">
                ◄ OUT
              </span>
              <span className="font-mono text-[10px] font-bold tracking-[0.18em] text-cyan-300/85 tabular-nums">
                {decaySec} SEC
              </span>
              <span className="font-mono text-[8.5px] font-bold tracking-[0.1em] text-slate-300/65 uppercase">
                IN ◄
              </span>
            </div>

            <div className="rounded-[10px] border border-cyan-300/35 bg-[#090e18]/90 px-8 py-2.5 text-center shadow-[0_8px_18px_rgba(0,0,0,0.65)]">
              <div
                style={{
                  background:
                    'linear-gradient(180deg, #ffffff 0%, #e2e8f0 55%, #94a3b8 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
                className="font-sans text-[28px] font-black tracking-[0.2em] uppercase leading-none"
              >
                REVERB
              </div>
              <div className="mt-1 font-mono text-[9px] font-bold tracking-[0.28em] text-cyan-300/80 uppercase">
                STUDIO HALL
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
              aria-label={`${params.bypassed ? 'Engage' : 'Bypass'} Reverb`}
              title={
                params.bypassed ? 'Click to engage Reverb' : 'Click to bypass Reverb'
              }
              className="group relative flex h-[78px] w-[78px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <div
                className="flex h-[74px] w-[74px] items-center justify-center rounded-full border border-slate-300/50 shadow-[0_8px_18px_rgba(0,0,0,0.9),inset_0_1px_2px_rgba(255,255,255,0.65)]"
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #f8fafc 0%, #94a3b8 44%, #334155 82%, #0f172a 100%)',
                }}
              >
                <div
                  className="flex h-[56px] w-[56px] items-center justify-center border border-slate-200/60 shadow-[0_3px_8px_rgba(0,0,0,0.8),inset_0_1px_2px_rgba(255,255,255,0.8)]"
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
                      className="h-[26px] w-[26px] rounded-full border border-white/65 shadow-[0_2px_4px_rgba(0,0,0,0.85),inset_0_2px_3px_rgba(255,255,255,0.88)]"
                      style={{
                        background:
                          'radial-gradient(circle at 34% 28%, #ffffff 0%, #cbd5e1 44%, #64748b 82%, #334155 100%)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </button>

            <span className="mt-2 font-mono text-[9.5px] font-bold tracking-[0.24em] text-slate-300/85 uppercase">
              {params.bypassed ? 'BYPASSED' : 'ACTIVE'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
