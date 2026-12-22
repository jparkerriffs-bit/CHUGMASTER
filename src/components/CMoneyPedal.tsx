import React, { useState } from 'react';
import type { CMoneyParams, TunerSnapshot } from '../audio/types';

interface CMoneyPedalProps {
  params: CMoneyParams;
  tuner: TunerSnapshot;
  audioRunning: boolean;
  onChangeParams: (next: Partial<CMoneyParams>) => void;
  scale?: number;
}

const SideJack: React.FC<{
  side: 'left' | 'right';
  connected: boolean;
  label: string;
}> = ({ side, connected, label }) => {
  const isLeft = side === 'left';
  return (
    <div
      aria-label={`${label} 1/4-inch jack`}
      title={`${label} 1/4" TS Jack`}
      className={`absolute top-[236px] ${
        isLeft ? '-left-[17px]' : '-right-[17px]'
      } z-10 flex h-11 w-[18px] items-center`}
    >
      <div
        className={`relative flex h-10 w-full items-center ${
          isLeft ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div className="h-9 w-[3px] bg-gradient-to-b from-zinc-400 via-zinc-200 to-zinc-600" />
        <div className="h-8 w-[7px] rounded-[1px] border-y border-zinc-400/40 bg-gradient-to-b from-zinc-200 via-zinc-400 to-zinc-700 shadow-sm" />
        <div
          className={`h-6 w-[7px] bg-gradient-to-b from-zinc-300 via-zinc-500 to-zinc-800 ${
            isLeft ? 'rounded-l-[2px]' : 'rounded-r-[2px]'
          }`}
        />
        {connected && (
          <div
            className={`absolute top-1/2 h-4 w-3 -translate-y-1/2 bg-gradient-to-b from-zinc-600 via-zinc-800 to-black ring-1 ring-white/15 ${
              isLeft ? '-left-3 rounded-l-sm' : '-right-3 rounded-r-sm'
            }`}
          />
        )}
      </div>
    </div>
  );
};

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
      <div
        style={{
          width: `${BASE_PEDAL_WIDTH}px`,
          height: `${BASE_PEDAL_HEIGHT}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {/* Die-Cast Matte Slate-Black Digital Tuner Enclosure */}
        <div
          className="ehx-crinkle-surface relative flex h-[528px] w-[320px] flex-col justify-between rounded-[20px] p-[12px]"
          style={{
            boxShadow:
              '0 32px 64px -14px rgba(0, 0, 0, 0.94), 0 14px 24px -6px rgba(0, 0, 0, 0.88), inset 0 1px 1px rgba(255, 255, 255, 0.16), inset 0 -2px 4px rgba(0, 0, 0, 0.85)',
            border: '1px solid rgba(255, 255, 255, 0.09)',
          }}
        >
          {/* Side 1/4" Jacks */}
          <SideJack side="left" connected={audioRunning} label="OUTPUT" />
          <SideJack side="right" connected={audioRunning} label="INPUT" />

          {/* Graphic Faceplate Frame */}
          <div className="relative h-full w-full overflow-hidden rounded-[12px] border border-white/20 bg-[#14161c] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
            {/* Uploaded Pedal Graphic */}
            <img
              src="/assets/aistudio/image_d0d6193d_071a9356.jpg"
              alt="Tuner pedal graphic reading Don't Be Outta Tune Man"
              referrerPolicy="no-referrer"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
            />

            {/* TOP GLOSSY OLED TUNER DISPLAY WINDOW aligned to the graphic's black cutout */}
            <div
              style={{
                left: '13.8%',
                top: '7.2%',
                width: '74.8%',
                height: '45.8%',
              }}
              className={`absolute z-10 flex flex-col justify-between overflow-hidden rounded-[7px] px-2.5 py-2 shadow-[inset_0_4px_14px_rgba(0,0,0,0.95)] transition-colors duration-150 ${
                tunerActive ? 'bg-[#04060a]' : 'bg-[#020305]'
              }`}
              aria-live="polite"
            >
              {/* Subtle glass reflection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/[0.045] to-transparent"
              />

              {tunerActive ? (
                <>
                  {/* Top Display Telemetry Strip: THRU/MUTE & A4 Calibration */}
                  <div className="relative z-10 flex items-center justify-between font-mono text-[10px] font-semibold tracking-[0.06em]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeParams({ muted: !params.muted });
                      }}
                      title="Click to toggle optional Silent Tuning Mute / Audio Thru"
                      className={`cursor-pointer rounded px-1 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                        params.muted
                          ? 'text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.65)] hover:bg-rose-500/10'
                          : 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)] hover:bg-emerald-500/10'
                      }`}
                    >
                      {params.muted ? '● MUTE' : '● THRU'}
                    </button>

                    <button
                      type="button"
                      onClick={cycleReferencePitch}
                      title="Click to cycle A4 calibration (440 / 432 / 442 Hz)"
                      className="cursor-pointer rounded border border-zinc-700/80 bg-zinc-900/90 px-1.5 py-0.5 text-[9.5px] text-zinc-300 transition-colors hover:border-cyan-400/60 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
                    >
                      A4={params.referenceHz}Hz
                    </button>
                  </div>

                  {/* 21-Segment Chromatic Strobe / Cent LED Meter */}
                  <div className="relative z-10 mt-0.5 flex items-center justify-between gap-1">
                    {/* Flat Arrow */}
                    <span
                      className={`font-mono text-[13px] font-bold transition-all duration-75 ${
                        isLocked
                          ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                          : isFlat
                            ? 'text-rose-400 drop-shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                            : 'text-zinc-800'
                      }`}
                    >
                      ▸
                    </span>

                    <div className="flex flex-1 items-center justify-between gap-[2px]">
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

                        let bg = '#151821';
                        let glow = 'none';

                        if (isCenter) {
                          bg = isLocked ? '#34d399' : hasSignal ? '#1f4d3a' : '#182420';
                          glow = isLocked
                            ? '0 0 10px rgba(52, 211, 153, 0.95)'
                            : 'none';
                        } else if (isLit) {
                          if (Math.abs(idx) <= 2) {
                            bg = isLocked ? '#34d399' : '#facc15';
                            glow = isLocked
                              ? '0 0 8px rgba(52, 211, 153, 0.85)'
                              : '0 0 8px rgba(250, 204, 21, 0.8)';
                          } else {
                            bg = '#ef4444';
                            glow = '0 0 8px rgba(239, 68, 68, 0.85)';
                          }
                        }

                        return (
                          <div
                            key={idx}
                            className={`rounded-[1.5px] transition-all duration-75 ${
                              isCenter
                                ? 'h-[22px] w-[6px]'
                                : Math.abs(idx) === 5 || Math.abs(idx) === 10
                                  ? 'h-[16px] w-[4.5px]'
                                  : 'h-[13px] w-[4px]'
                            }`}
                            style={{ backgroundColor: bg, boxShadow: glow }}
                          />
                        );
                      })}
                    </div>

                    {/* Sharp Arrow */}
                    <span
                      className={`font-mono text-[13px] font-bold transition-all duration-75 ${
                        isLocked
                          ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                          : isSharp
                            ? 'text-rose-400 drop-shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                            : 'text-zinc-800'
                      }`}
                    >
                      ◂
                    </span>
                  </div>

                  {/* Giant High-Contrast Note + Sharp + Octave Readout */}
                  <div className="relative z-10 flex items-center justify-center py-0.5">
                    {hasSignal ? (
                      <div className="relative flex items-baseline justify-center">
                        <span
                          className={`font-mono text-[82px] leading-none font-bold tracking-tight transition-colors duration-75 ${
                            isLocked
                              ? 'text-emerald-400 drop-shadow-[0_0_20px_rgba(52,211,153,0.75)]'
                              : 'text-cyan-100 drop-shadow-[0_0_16px_rgba(34,211,238,0.45)]'
                          }`}
                        >
                          {baseNote}
                        </span>
                        {hasSharpAccidental && (
                          <span
                            className={`-ml-1 self-start pt-1.5 font-mono text-[32px] leading-none font-bold ${
                              isLocked ? 'text-emerald-300' : 'text-cyan-300'
                            }`}
                          >
                            ♯
                          </span>
                        )}
                        {tuner.octave !== null && (
                          <span className="ml-1 font-mono text-[28px] leading-none font-semibold text-zinc-400">
                            {tuner.octave}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-2">
                        <span className="font-mono text-[58px] leading-none font-bold tracking-widest text-zinc-700/80">
                          --
                        </span>
                        <span className="mt-1 font-mono text-[9.5px] tracking-[0.2em] text-zinc-500 uppercase">
                          {audioRunning ? 'Listening' : 'Engine Off'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Bottom Display Frequency & Cents Row */}
                  <div className="relative z-10 flex items-center justify-between border-t border-zinc-800/80 pt-1.5 font-mono text-[11px] font-medium">
                    <span className="text-zinc-400">
                      {hasSignal && tuner.frequencyHz !== null
                        ? `${tuner.frequencyHz.toFixed(1)} Hz`
                        : '---.- Hz'}
                    </span>
                    <span
                      className={
                        isLocked
                          ? 'font-bold text-emerald-400'
                          : hasSignal
                            ? 'text-zinc-200'
                            : 'text-zinc-600'
                      }
                    >
                      {hasSignal
                        ? isLocked
                          ? 'IN TUNE'
                          : `${tuner.cents > 0 ? '+' : ''}${tuner.cents} ¢`
                        : '0 ¢'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="relative z-10 flex flex-1 flex-col items-center justify-center">
                  <span className="font-mono text-[11px] font-semibold tracking-[0.24em] text-zinc-700 uppercase">
                    Tuner Off
                  </span>
                  <span className="mt-1 font-mono text-[9.5px] tracking-[0.14em] text-zinc-800 uppercase">
                    True Bypass · Thru
                  </span>
                </div>
              )}
            </div>

            {/* BOTTOM HARDWARE CONTROLS: STATUS JEWEL LED + 3PDT FOOTSWITCH */}
            {/* Dual-State Mute/Thru Jewel LED */}
            <div
              className="absolute bottom-[17px] left-[86px] z-20 h-[16px] w-[16px] rounded-full border border-zinc-500/50 p-[2px]"
              style={{
                background: 'linear-gradient(145deg, #27272a, #09090b)',
                boxShadow: '0 2px 5px rgba(0,0,0,0.9)',
              }}
            >
              <div
                role="status"
                aria-label={
                  params.bypassed
                    ? 'Tuner Off (Bypass Thru)'
                    : params.muted
                      ? 'Output Muted for Silent Tuning'
                      : 'Tuner Active (Signal Thru)'
                }
                className="h-full w-full rounded-full transition-all duration-100"
                style={{
                  background:
                    !audioRunning || params.bypassed
                      ? 'radial-gradient(circle at 35% 30%, #3f3f46 0%, #18181b 75%)'
                      : params.muted
                        ? 'radial-gradient(circle at 35% 30%, #fda4af 0%, #ef4444 45%, #991b1b 100%)'
                        : 'radial-gradient(circle at 35% 30%, #a5f3fc 0%, #06b6d4 45%, #0e7490 100%)',
                  boxShadow:
                    !audioRunning || params.bypassed
                      ? 'none'
                      : params.muted
                        ? '0 0 12px 3px rgba(239, 68, 68, 0.8), 0 0 22px 5px rgba(220, 38, 38, 0.35)'
                        : '0 0 12px 3px rgba(34, 211, 238, 0.75), 0 0 22px 5px rgba(6, 182, 212, 0.35)',
                }}
              />
            </div>

            {/* Heavy-duty Chrome Latching 3PDT Footswitch */}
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
              className="group absolute bottom-[6px] left-1/2 z-20 flex h-[40px] w-[40px] -translate-x-1/2 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#141417]"
            >
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  boxShadow: '0 6px 12px rgba(0,0,0,0.9), 0 2px 4px rgba(0,0,0,0.85)',
                }}
              />
              <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
                <defs>
                  <linearGradient id="cmoney-chrome-hex" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#f4f4f5" />
                    <stop offset="28%" stopColor="#a1a1aa" />
                    <stop offset="55%" stopColor="#e4e4e7" />
                    <stop offset="85%" stopColor="#52525b" />
                    <stop offset="100%" stopColor="#d4d4d8" />
                  </linearGradient>
                </defs>
                <circle cx="32" cy="32" r="29" fill="#71717a" stroke="#18181b" strokeWidth="1.5" />
                <polygon
                  points="32,5 55.4,18.5 55.4,45.5 32,59 8.6,45.5 8.6,18.5"
                  fill="url(#cmoney-chrome-hex)"
                  stroke="#27272a"
                  strokeWidth="1.5"
                />
                <circle cx="32" cy="32" r="19" fill="#27272a" stroke="#a1a1aa" strokeWidth="1.2" />
                <circle cx="32" cy="32" r="16.5" fill="#52525b" />
              </svg>

              <div
                className="absolute h-[21px] w-[21px] rounded-full border border-zinc-300/70 transition-transform duration-75"
                style={{
                  background:
                    'radial-gradient(circle at 35% 30%, #ffffff 0%, #d4d4d8 45%, #84848e 85%, #52525b 100%)',
                  boxShadow: switchPressed
                    ? '0 1px 2px rgba(0,0,0,0.9), inset 0 1px 2px rgba(255,255,255,0.6)'
                    : '0 3px 6px rgba(0,0,0,0.85), inset 0 1px 2px rgba(255,255,255,0.85)',
                  transform: switchPressed ? 'translateY(1.5px) scale(0.95)' : 'translateY(0) scale(1)',
                }}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
