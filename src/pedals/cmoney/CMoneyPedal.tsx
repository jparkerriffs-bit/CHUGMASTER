import React, { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { CrystalJewelLed } from '../shared/CrystalJewelLed';
import type { CMoneyParams, TunerSnapshot } from './types';

interface CMoneyPedalProps {
  params: CMoneyParams;
  tuner: TunerSnapshot;
  audioRunning: boolean;
  onChangeParams: (next: Partial<CMoneyParams>) => void;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onRequestExpand?: () => void;
}

const ChromeJackBushing: React.FC<{
  side: 'left' | 'right';
  label: string;
}> = ({ side, label }) => {
  const isLeft = side === 'left';
  return (
    <div
      aria-label={`${label} 1/4-inch jack`}
      title={`${label} 1/4" TS Jack`}
      className={`absolute top-[236px] ${
        isLeft ? '-left-[15px]' : '-right-[15px]'
      } z-10 flex h-11 w-[16px] items-center`}
    >
      <div
        className={`relative flex h-10 w-full items-center ${
          isLeft ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {/* Brushed stainless flat washer flush against chassis wall */}
        <div className="h-[38px] w-[3px] bg-gradient-to-b from-zinc-200 via-zinc-400 to-zinc-700 shadow-sm" />
        {/* Machined chrome hex nut */}
        <div className="h-[34px] w-[7px] rounded-[1px] border-y border-white/30 bg-gradient-to-b from-zinc-100 via-zinc-400 to-zinc-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]" />
        {/* Threaded sleeve collar */}
        <div
          className={`h-[24px] w-[6px] bg-gradient-to-b from-zinc-200 via-zinc-500 to-zinc-800 ${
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
    className={`pointer-events-none absolute z-20 flex h-[13px] w-[13px] items-center justify-center rounded-full border border-black/75 ${posClass}`}
    style={{
      background:
        'radial-gradient(circle at 32% 28%, #e4e4e7 0%, #8e929c 45%, #3f424a 85%, #1e2026 100%)',
      boxShadow: '0 1px 2px rgba(0,0,0,0.85), inset 0 1px 1px rgba(255,255,255,0.55)',
    }}
  >
    <div className="h-[1.5px] w-[7px] rotate-45 rounded-full bg-zinc-900/85" />
  </div>
);

const BASE_PEDAL_WIDTH = 320;
const BASE_PEDAL_HEIGHT = 528;
const LED_INDICES = Array.from({ length: 21 }, (_, idx) => idx - 10);
const REFERENCE_PRESETS = [440, 432, 442] as const;

export const CMoneyPedal: React.FC<CMoneyPedalProps> = ({
  params,
  tuner,
  audioRunning,
  onChangeParams,
  scale = 0.45,
  selected = false,
  expandedView = false,
  onRequestExpand,
}) => {
  const [switchPressed, setSwitchPressed] = useState(false);

  const tunerActive = !params.bypassed;
  const hasSignal = tunerActive && audioRunning && tuner.signalActive;
  const clampedCents = Math.max(-50, Math.min(50, tuner.cents));
  const activeBarIndex = hasSignal ? Math.round(clampedCents / 5) : null;
  const isFlat = hasSignal && !tuner.inTune && tuner.cents < -3;
  const isSharp = hasSignal && !tuner.inTune && tuner.cents > 3;
  const isLocked = hasSignal && tuner.inTune;

  const baseNote = tuner.noteName.replace('#', '');
  const hasSharpAccidental = tuner.noteName.includes('#');

  const cycleReferencePitch = (e: React.MouseEvent) => {
    e.stopPropagation();
    const curIdx = REFERENCE_PRESETS.indexOf(
      params.referenceHz as (typeof REFERENCE_PRESETS)[number]
    );
    const nextHz = REFERENCE_PRESETS[(curIdx + 1) % REFERENCE_PRESETS.length];
    onChangeParams({ referenceHz: nextHz });
  };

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
          title="Open CMoney Tuner Full-Size Close-Up"
          aria-label="Open CMoney Tuner close-up view"
          className="absolute top-1.5 right-1.5 z-30 flex h-5 w-5 cursor-pointer items-center justify-center rounded border border-emerald-400/45 bg-[#070b12]/88 text-emerald-300 opacity-75 shadow-md transition-all hover:scale-105 hover:border-emerald-300 hover:bg-emerald-950/90 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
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
        {/* Machined Anodized Gunmetal Die-Cast Studio Tuner Enclosure */}
        <div
          className="pedal-anodized-gunmetal relative flex h-[528px] w-[320px] flex-col justify-between rounded-[22px] p-[13px] transition-shadow duration-150"
          style={{
            boxShadow: selected
              ? '0 26px 48px -10px rgba(0, 0, 0, 0.92), 0 10px 18px -4px rgba(0, 0, 0, 0.85), inset 0 2px 2px rgba(255, 255, 255, 0.44), inset 2px 0 3px rgba(255, 255, 255, 0.2), inset -3px -5px 8px rgba(0, 0, 0, 0.88), 0 0 0 2px rgba(52, 211, 153, 0.55)'
              : '0 26px 48px -10px rgba(0, 0, 0, 0.92), 0 10px 18px -4px rgba(0, 0, 0, 0.85), inset 0 2px 2px rgba(255, 255, 255, 0.4), inset 2px 0 3px rgba(255, 255, 255, 0.18), inset -3px -5px 8px rgba(0, 0, 0, 0.88)',
            border: '1.5px solid rgba(228, 228, 231, 0.24)',
          }}
        >
          {/* Top 9V DC Barrel Collar */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-[4px] left-1/2 h-[6px] w-[26px] -translate-x-1/2 rounded-t-[3px] border-x border-t border-zinc-400/35 bg-gradient-to-r from-zinc-700 via-zinc-400 to-zinc-800"
          />

          {/* Side Machined Chrome 1/4" Jacks */}
          <ChromeJackBushing side="left" label="OUTPUT" />
          <ChromeJackBushing side="right" label="INPUT" />

          {/* Recessed Faceplate Frame with 4-Corner Hardware Screws */}
          <div
            className="relative h-full w-full overflow-hidden rounded-[13px] border border-white/25 bg-[#12141a]"
            style={{
              boxShadow:
                'inset 0 2px 5px rgba(0, 0, 0, 0.78), 0 1px 0 rgba(255, 255, 255, 0.18)',
            }}
          >
            {/* Studio Overhead Directional Specular Glaze across Faceplate */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10"
              style={{
                background:
                  'linear-gradient(138deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.03) 32%, transparent 56%, rgba(0, 0, 0, 0.28) 100%)',
              }}
            />

            {/* Corner Machined Screws */}
            <CornerScrew posClass="top-[8px] left-[8px]" />
            <CornerScrew posClass="top-[8px] right-[8px]" />
            <CornerScrew posClass="bottom-[8px] left-[8px]" />
            <CornerScrew posClass="bottom-[8px] right-[8px]" />

            {/* Custom Tuner Faceplate Graphic */}
            <img
              src="/assets/aistudio/image_d0d6193d_071a9356.jpg"
              alt="Tuner pedal graphic reading Don't Be Outta Tune Man"
              referrerPolicy="no-referrer"
              draggable={false}
              className="hd-stage-image pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
            />

            {/* CLASSIC GAME BOY DMG-01 DOT-MATRIX LCD TUNER DISPLAY WINDOW */}
            <div
              style={{
                left: '13.4%',
                top: '6.8%',
                width: '75.4%',
                height: '46.4%',
                background:
                  'linear-gradient(180deg, #646a78 0%, #525764 55%, #414652 100%)',
                boxShadow:
                  'inset 0 2px 3px rgba(255,255,255,0.22), inset 0 -3px 6px rgba(0,0,0,0.75), 0 0 0 2px rgba(16,18,24,0.95), 0 3px 8px rgba(0,0,0,0.65)',
                forcedColorAdjust: 'none',
              }}
              className="absolute z-10 flex flex-col overflow-hidden rounded-tl-[8px] rounded-tr-[8px] rounded-bl-[8px] rounded-br-[22px] p-[8px] pt-[6px]"
              aria-live="polite"
            >
              {/* Game Boy Top Bezel Header Strip (Magenta + Navy stripes + DONT BE OUTTA TUNE MAN) */}
              <div className="mb-[5px] flex items-center gap-1.5 px-0.5">
                <div className="flex flex-1 flex-col gap-[2px]">
                  <div className="h-[2px] w-full bg-[#7c2258]" />
                  <div className="h-[2px] w-full bg-[#222f6e]" />
                </div>
                <span className="font-mono text-[6.5px] font-black tracking-[0.06em] text-zinc-200/95 uppercase whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]">
                  DONT BE OUTTA TUNE MAN
                </span>
                <div className="flex w-[14px] flex-col gap-[2px]">
                  <div className="h-[2px] w-full bg-[#7c2258]" />
                  <div className="h-[2px] w-full bg-[#222f6e]" />
                </div>
              </div>

              {/* Inner Bezel Body: Left BATTERY LED + Recessed Olive-Green Dot-Matrix LCD */}
              <div className="flex min-h-0 flex-1 items-stretch gap-[7px]">
                {/* Iconic Left-Side Game Boy BATTERY Red LED Column */}
                <div className="flex w-[22px] shrink-0 flex-col items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="h-[8px] w-[8px] rounded-full border border-black/70 transition-all duration-150"
                    style={
                      tunerActive
                        ? {
                            background:
                              'radial-gradient(circle at 35% 32%, #ffd4d4 0%, #ff2e2e 50%, #991b1b 100%)',
                            boxShadow:
                              '0 0 8px 2px rgba(255,46,46,0.9), 0 0 14px 4px rgba(239,68,68,0.45)',
                          }
                        : {
                            background:
                              'radial-gradient(circle at 35% 32%, #522020 0%, #260a0a 75%)',
                          }
                    }
                  />
                  <span className="mt-1 font-mono text-[5.5px] font-extrabold tracking-[0.04em] text-zinc-200/85 uppercase">
                    BATT
                  </span>
                </div>

                {/* Actual Olive-Green Dot-Matrix Game Boy LCD Glass Screen */}
                <div
                  style={{
                    background: tunerActive
                      ? 'linear-gradient(155deg, #a7c61e 0%, #9bbc0f 42%, #8bac0f 100%)'
                      : 'linear-gradient(155deg, #5c6e26 0%, #4d5d20 55%, #3d4b18 100%)',
                    boxShadow:
                      'inset 3px 4px 8px rgba(15, 56, 15, 0.42), inset -1px -1px 3px rgba(15, 56, 15, 0.25), 0 0 0 2px #262a33',
                    forcedColorAdjust: 'none',
                  }}
                  className="relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[3px] px-2 py-1.5 transition-all duration-150"
                >
                  {/* Authentic Game Boy Pixel Dot-Matrix Grid Texture */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20"
                    style={{
                      backgroundImage:
                        'linear-gradient(rgba(15,56,15,0.11) 1px, transparent 1px), linear-gradient(90deg, rgba(15,56,15,0.11) 1px, transparent 1px)',
                      backgroundSize: '3px 3px',
                    }}
                  />

                  {/* Subtle Angled Glass Reflection Glare */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20"
                    style={{
                      background:
                        'linear-gradient(128deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 34%, transparent 36%, transparent 100%)',
                    }}
                  />

                  {tunerActive ? (
                    <>
                      {/* Top LCD Pixel Status Bar: MUTE/THRU & A4 Calibration */}
                      <div className="relative z-10 flex items-center justify-between border-b border-[#0f380f]/30 pb-1 font-mono text-[9px] font-black tracking-[0.04em]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChangeParams({ muted: !params.muted });
                          }}
                          title="Click to toggle optional Silent Tuning Mute / Audio Thru"
                          className={`cursor-pointer rounded-[2px] px-1 py-0.5 leading-none transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#0f380f] ${
                            params.muted
                              ? 'bg-[#0f380f] text-[#9bbc0f]'
                              : 'border border-[#0f380f]/50 text-[#0f380f] hover:bg-[#0f380f]/15'
                          }`}
                        >
                          {params.muted ? '■ MUTE' : '▪ THRU'}
                        </button>

                        <button
                          type="button"
                          onClick={cycleReferencePitch}
                          title="Click to cycle A4 calibration (440 / 432 / 442 Hz)"
                          className="cursor-pointer rounded-[2px] border border-[#0f380f]/55 bg-[#8bac0f]/60 px-1 py-0.5 text-[8.5px] leading-none font-black text-[#0f380f] transition-colors hover:bg-[#0f380f] hover:text-[#9bbc0f] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#0f380f]"
                        >
                          A4={params.referenceHz}
                        </button>
                      </div>

                      {/* 21-Segment Game Boy Pixel Block Cent Meter */}
                      <div className="relative z-10 mt-1 flex items-center justify-between gap-0.5">
                        <span
                          className={`font-mono text-[11px] leading-none font-black transition-opacity duration-75 ${
                            isLocked || isFlat ? 'text-[#0f380f] opacity-100' : 'text-[#0f380f]/20'
                          }`}
                        >
                          ▸
                        </span>

                        <div className="flex flex-1 items-center justify-between gap-[1.5px]">
                          {LED_INDICES.map((idx) => {
                            const isCenter = idx === 0;
                            const isLit =
                              activeBarIndex !== null &&
                              (idx === activeBarIndex ||
                                (isLocked && Math.abs(idx) <= 1) ||
                                (!isLocked &&
                                  activeBarIndex !== 0 &&
                                  Math.sign(idx) === Math.sign(activeBarIndex) &&
                                  Math.abs(idx) <= Math.abs(activeBarIndex) &&
                                  Math.abs(activeBarIndex) - Math.abs(idx) <= 1));

                            const bg = isLit
                              ? '#0f380f'
                              : isCenter
                                ? '#306230'
                                : 'rgba(15, 56, 15, 0.16)';

                            return (
                              <div
                                key={idx}
                                className={`transition-colors duration-75 ${
                                  isCenter
                                    ? 'h-[19px] w-[5px]'
                                    : Math.abs(idx) === 5 || Math.abs(idx) === 10
                                      ? 'h-[14px] w-[4px]'
                                      : 'h-[11px] w-[3.5px]'
                                }`}
                                style={{ backgroundColor: bg }}
                              />
                            );
                          })}
                        </div>

                        <span
                          className={`font-mono text-[11px] leading-none font-black transition-opacity duration-75 ${
                            isLocked || isSharp ? 'text-[#0f380f] opacity-100' : 'text-[#0f380f]/20'
                          }`}
                        >
                          ◂
                        </span>
                      </div>

                      {/* Chunky Game Boy Pixel Note + Sharp + Octave Readout */}
                      <div className="relative z-10 flex items-center justify-center py-0.5">
                        {hasSignal ? (
                          <div className="relative flex items-baseline justify-center">
                            <span
                              style={{
                                textShadow: '2px 2px 0 rgba(15, 56, 15, 0.22)',
                              }}
                              className="font-mono text-[68px] leading-none font-black tracking-tight text-[#0f380f]"
                            >
                              {baseNote}
                            </span>
                            {hasSharpAccidental && (
                              <span className="-ml-1 self-start pt-1 font-mono text-[26px] leading-none font-black text-[#0f380f]">
                                ♯
                              </span>
                            )}
                            {tuner.octave !== null && (
                              <span className="ml-1 font-mono text-[22px] leading-none font-black text-[#306230]">
                                {tuner.octave}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center py-1">
                            <span
                              style={{
                                textShadow: '2px 2px 0 rgba(15, 56, 15, 0.16)',
                              }}
                              className="font-mono text-[48px] leading-none font-black tracking-widest text-[#306230]"
                            >
                              --
                            </span>
                            <span className="mt-0.5 font-mono text-[8.5px] font-black tracking-[0.14em] text-[#0f380f]/80 uppercase">
                              {audioRunning ? 'PLAY A NOTE' : 'ENGINE OFF'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Bottom LCD Frequency & Pixel Status Row */}
                      <div className="relative z-10 flex items-center justify-between border-t border-[#0f380f]/35 pt-1 font-mono text-[9.5px] font-black text-[#0f380f]">
                        <span>
                          {hasSignal && tuner.frequencyHz !== null
                            ? `${tuner.frequencyHz.toFixed(1)}Hz`
                            : '---.-Hz'}
                        </span>
                        <span
                          className={
                            isLocked
                              ? 'rounded-[2px] bg-[#0f380f] px-1.5 py-0.5 text-[8.5px] leading-none text-[#9bbc0f]'
                              : hasSignal
                                ? 'text-[#0f380f]'
                                : 'text-[#306230]'
                          }
                        >
                          {hasSignal
                            ? isLocked
                              ? 'IN TUNE'
                              : `${tuner.cents > 0 ? '+' : ''}${tuner.cents}¢`
                            : '0¢'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center">
                      <span className="font-mono text-[11px] font-black tracking-[0.16em] text-[#0f380f]/75 uppercase">
                        POWER OFF
                      </span>
                      <span className="mt-1 font-mono text-[8px] font-bold tracking-[0.1em] text-[#0f380f]/55 uppercase">
                        TRUE BYPASS · THRU
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Big Faceted Red Amp-Style Crystal Jewel ON/OFF Bubble */}
            <div className="pointer-events-none absolute bottom-[8px] left-[52px] z-20">
              <CrystalJewelLed
                lit={tunerActive}
                audioRunning={audioRunning}
                color="red"
                size={42}
                ariaLabel={
                  params.bypassed
                    ? 'Tuner Off (Bypass Thru)'
                    : params.muted
                      ? 'Output Muted for Silent Tuning'
                      : 'Tuner Active (Signal Thru)'
                }
              />
            </div>

            {/* Photorealistic Heavy-Duty Machined Stainless Steel 3PDT Footswitch */}
            <button
              type="button"
              onClick={() => onChangeParams({ bypassed: !params.bypassed })}
              onPointerDown={() => setSwitchPressed(true)}
              onPointerUp={() => setSwitchPressed(false)}
              onPointerLeave={() => setSwitchPressed(false)}
              aria-pressed={!params.bypassed}
              aria-label={
                params.bypassed
                  ? 'Turn on tuner'
                  : 'Turn off tuner (keep audio playing through)'
              }
              title="Click to turn tuner On / Off (keeps audio playing through)"
              className="group absolute bottom-[5px] left-1/2 z-20 flex h-[48px] w-[48px] -translate-x-1/2 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#141417]"
            >
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  boxShadow:
                    '3px 7px 14px rgba(0,0,0,0.92), 1px 3px 5px rgba(0,0,0,0.88)',
                }}
              />
              <svg viewBox="0 0 72 72" className="h-full w-full" aria-hidden="true">
                <defs>
                  <linearGradient id="cmoney-washer-steel" x1="15%" y1="10%" x2="85%" y2="90%">
                    <stop offset="0%" stopColor="#fafafa" />
                    <stop offset="30%" stopColor="#a1a1aa" />
                    <stop offset="58%" stopColor="#e4e4e7" />
                    <stop offset="85%" stopColor="#52525b" />
                    <stop offset="100%" stopColor="#d4d4d8" />
                  </linearGradient>
                  <linearGradient id="cmoney-hex-nut" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="28%" stopColor="#b4b8c2" />
                    <stop offset="55%" stopColor="#f4f4f6" />
                    <stop offset="84%" stopColor="#565a63" />
                    <stop offset="100%" stopColor="#c7cbd4" />
                  </linearGradient>
                </defs>
                {/* Wide brushed stainless flat dress washer */}
                <circle
                  cx="36"
                  cy="36"
                  r="33.5"
                  fill="url(#cmoney-washer-steel)"
                  stroke="#18181b"
                  strokeWidth="1.4"
                />
                <circle
                  cx="36"
                  cy="36"
                  r="30.5"
                  fill="none"
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="0.9"
                />
                {/* Machined chrome hex nut */}
                <polygon
                  points="36,7 61,21.5 61,50.5 36,65 11,50.5 11,21.5"
                  fill="url(#cmoney-hex-nut)"
                  stroke="#27272a"
                  strokeWidth="1.6"
                />
                {/* Threaded bushing recess */}
                <circle cx="36" cy="36" r="20.5" fill="#27272a" stroke="#d4d4d8" strokeWidth="1.2" />
                <circle cx="36" cy="36" r="17.5" fill="#52525b" />
              </svg>

              {/* High-specular domed stainless stomp actuator plunger */}
              <div
                className="absolute h-[26px] w-[26px] rounded-full border border-white/60 transition-transform duration-75"
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #ffffff 0%, #e4e4e7 32%, #9ca0aa 68%, #52525b 100%)',
                  boxShadow: switchPressed
                    ? '0 1px 2px rgba(0,0,0,0.92), inset 0 1px 2px rgba(255,255,255,0.75)'
                    : '2px 5px 8px rgba(0,0,0,0.88), inset 0 2px 3px rgba(255,255,255,0.92)',
                  transform: switchPressed ? 'translateY(1.8px) scale(0.94)' : 'translateY(0) scale(1)',
                }}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
