import React, { useCallback, useRef, useState } from 'react';
import type { Mxr109Params } from '../audio/types';

interface Mxr109PedalProps {
  params: Mxr109Params;
  audioRunning: boolean;
  onChangeParams: (next: Partial<Mxr109Params>) => void;
  onDetentClick?: () => void;
  scale?: number;
}

type BandKey = 'band100' | 'band200' | 'band400' | 'band800' | 'band1k6' | 'band3k2';

const BANDS: ReadonlyArray<{ key: BandKey; label: string; freqText: string }> = [
  { key: 'band100', label: '100', freqText: '100 Hz' },
  { key: 'band200', label: '200', freqText: '200 Hz' },
  { key: 'band400', label: '400', freqText: '400 Hz' },
  { key: 'band800', label: '800', freqText: '800 Hz' },
  { key: 'band1k6', label: '1.6K', freqText: '1.6 kHz' },
  { key: 'band3k2', label: '3.2K', freqText: '3.2 kHz' },
];

const DETENT_POINTS = [-9, 0, 9] as const;
const NOTCH_MARKS: ReadonlyArray<{ db: number; label: string; isDetent: boolean }> = [
  { db: 18, label: '+18', isDetent: false },
  { db: 9, label: '+9', isDetent: true },
  { db: 0, label: '0', isDetent: true },
  { db: -9, label: '-9', isDetent: true },
  { db: -18, label: '-18', isDetent: false },
];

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
      className={`absolute top-[220px] ${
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

interface EqSliderProps {
  label: string;
  freqText: string;
  valueDb: number;
  readoutScale: number;
  onChange: (db: number) => void;
  onDetentClick?: () => void;
}

const clampStepDb = (db: number): number => {
  const clamped = Math.max(-18, Math.min(18, db));
  return Math.round(clamped * 2) / 2;
};

const snapWithDetents = (rawDb: number): number => {
  const clamped = Math.max(-18, Math.min(18, rawDb));
  for (const detent of DETENT_POINTS) {
    if (Math.abs(clamped - detent) <= 1.35) {
      return detent;
    }
  }
  return clampStepDb(clamped);
};

const isDetentValue = (db: number): boolean =>
  DETENT_POINTS.some((detent) => Math.abs(db - detent) < 0.01);

const dbToTopPercent = (db: number): number => {
  const norm = (db + 18) / 36;
  return 92 - norm * 84;
};

const EqSlider: React.FC<EqSliderProps> = ({
  label,
  freqText,
  valueDb,
  readoutScale,
  onChange,
  onDetentClick,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [clickFlashDb, setClickFlashDb] = useState<number | null>(null);
  const lastCommittedDbRef = useRef(valueDb);
  lastCommittedDbRef.current = valueDb;

  const commitDb = useCallback(
    (nextDb: number) => {
      const prevDb = lastCommittedDbRef.current;
      if (nextDb !== prevDb && isDetentValue(nextDb)) {
        onDetentClick?.();
        setClickFlashDb(nextDb);
        window.setTimeout(() => {
          setClickFlashDb((cur) => (cur === nextDb ? null : cur));
        }, 220);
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
      const topPad = rect.height * 0.08;
      const usable = Math.max(1, rect.height * 0.84);
      const ratio = 1 - (clientY - (rect.top + topPad)) / usable;
      const rawDb = (Math.max(0, Math.min(1, ratio)) - 0.5) * 36;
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
    const step = e.deltaY < 0 ? 1.5 : -1.5;
    const rawNext = clampStepDb(valueDb + step);
    // Ensure wheel passes cleanly onto -9 / 0 / +9 detents
    for (const detent of DETENT_POINTS) {
      if ((valueDb < detent && rawNext >= detent) || (valueDb > detent && rawNext <= detent)) {
        commitDb(detent);
        return;
      }
    }
    commitDb(rawNext);
  };

  const topPercent = dbToTopPercent(valueDb);
  const parkedOnDetent = isDetentValue(valueDb);

  return (
    <div className="relative flex flex-col items-center">
      <span className="mb-1 font-sans text-[13px] font-bold tracking-tight text-white">
        {label}
      </span>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`${freqText} gain`}
        aria-valuemin={-18}
        aria-valuemax={18}
        aria-valuenow={valueDb}
        title={`${freqText}: ${valueDb > 0 ? '+' : ''}${valueDb.toFixed(1)} dB (clicks at -9, 0, +9 dB · double-click for 0 dB)`}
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
            const stepNext = clampStepDb(valueDb + 1.5);
            for (const detent of DETENT_POINTS) {
              if (valueDb < detent && stepNext >= detent) {
                commitDb(detent);
                return;
              }
            }
            commitDb(stepNext);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const stepNext = clampStepDb(valueDb - 1.5);
            for (const detent of DETENT_POINTS) {
              if (valueDb > detent && stepNext <= detent) {
                commitDb(detent);
                return;
              }
            }
            commitDb(stepNext);
          } else if (e.key === '0' || e.key === 'Home') {
            e.preventDefault();
            commitDb(0);
          }
        }}
        className="relative flex h-[212px] w-[42px] cursor-ns-resize touch-none items-center justify-center rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        {/* Per-band side notches at +18, +9, 0, -9, -18 so each band clearly shows where it is clicked */}
        {NOTCH_MARKS.map((mark) => {
          const isClicked = Math.abs(valueDb - mark.db) < 0.01;
          const isFlashing = clickFlashDb === mark.db;
          const notchTop = dbToTopPercent(mark.db);

          return (
            <React.Fragment key={mark.db}>
              {/* Left notch tick */}
              <div
                aria-hidden="true"
                style={{ top: `${notchTop}%`, transform: 'translateY(-50%)' }}
                className={`pointer-events-none absolute left-[2px] rounded-full transition-all duration-100 ${
                  mark.isDetent
                    ? isClicked
                      ? `h-[3px] w-[9px] bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.95)] ${
                          isFlashing ? 'scale-125' : ''
                        }`
                      : 'h-[2.5px] w-[7px] bg-white/85'
                    : isClicked
                      ? 'h-[2px] w-[6px] bg-sky-200'
                      : 'h-[1.5px] w-[5px] bg-white/45'
                }`}
              />
              {/* Right notch tick */}
              <div
                aria-hidden="true"
                style={{ top: `${notchTop}%`, transform: 'translateY(-50%)' }}
                className={`pointer-events-none absolute right-[2px] rounded-full transition-all duration-100 ${
                  mark.isDetent
                    ? isClicked
                      ? `h-[3px] w-[9px] bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.95)] ${
                          isFlashing ? 'scale-125' : ''
                        }`
                      : 'h-[2.5px] w-[7px] bg-white/85'
                    : isClicked
                      ? 'h-[2px] w-[6px] bg-sky-200'
                      : 'h-[1.5px] w-[5px] bg-white/45'
                }`}
              />
              {/* Subtle etched detent notch groove across the track for -9, 0, +9 */}
              {mark.isDetent && (
                <div
                  aria-hidden="true"
                  style={{ top: `${notchTop}%`, transform: 'translate(-50%, -50%)' }}
                  className={`pointer-events-none absolute left-1/2 h-[2px] w-[18px] rounded-full transition-colors ${
                    isClicked ? 'bg-amber-300/75' : 'bg-white/20'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* Recessed black fader slot */}
        <div
          aria-hidden="true"
          className="relative z-10 h-[196px] w-[14px] rounded-[3px] border border-black/85 bg-[#0b0e14] shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)]"
        >
          {/* Inner metallic track rail */}
          <div className="mx-auto mt-2 h-[180px] w-[3px] rounded-full bg-zinc-700/80" />
        </div>

        {/* Cream-white slider cap with precision hairline aligned to notch */}
        <div
          aria-hidden="true"
          style={{ top: `${topPercent}%`, transform: 'translate(-50%, -50%)' }}
          className={`pointer-events-none absolute left-1/2 z-20 flex h-[20px] w-[22px] items-center justify-center rounded-[5px] border bg-gradient-to-b from-[#faf8f0] via-[#eae6d8] to-[#cbc5b4] shadow-[0_3px_5px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.95)] ${
            parkedOnDetent ? 'border-amber-300 ring-1 ring-amber-300/70' : 'border-zinc-400/80'
          }`}
        >
          <div
            className={`h-[2.5px] w-[16px] rounded-full transition-colors ${
              parkedOnDetent ? 'bg-amber-600' : 'bg-zinc-600/85'
            }`}
          />
        </div>
      </div>

      {/* Live drag tooltip */}
      {dragging && (
        <div
          style={{
            transform: `translate(-50%, -100%) scale(${readoutScale})`,
            transformOrigin: 'bottom center',
          }}
          className="pointer-events-none absolute -top-2 left-1/2 z-30 rounded bg-zinc-950/95 px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap text-sky-200 shadow-lg ring-1 ring-white/25"
        >
          {freqText}: {valueDb > 0 ? '+' : ''}
          {valueDb.toFixed(1)} dB{parkedOnDetent ? ' · CLICK' : ''}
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
}) => {
  const [stompPressed, setStompPressed] = useState(false);
  const isActive = !params.bypassed;
  const invScale = 1 / scale;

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
        {/* Classic Cobalt-Blue Die-Cast Enclosure with DeathMoney-Style Stepped Treadle */}
        <div
          className="relative flex h-[528px] w-[320px] flex-col justify-between rounded-[18px] p-[12px]"
          style={{
            background:
              'radial-gradient(120% 90% at 30% 15%, #2a6ec0 0%, #1d579d 48%, #153f75 100%)',
            boxShadow:
              '0 32px 64px -14px rgba(0, 0, 0, 0.94), 0 14px 24px -6px rgba(0, 0, 0, 0.88), inset 0 2px 2px rgba(255, 255, 255, 0.35), inset 0 -3px 6px rgba(5, 16, 34, 0.75)',
            border: '1px solid rgba(147, 197, 253, 0.35)',
          }}
        >
          {/* Side 1/4" Jacks */}
          <SideJack side="left" connected={audioRunning} label="OUT" />
          <SideJack side="right" connected={audioRunning} label="IN" />

          {/* TOP CONTROL BAY (CHECK LED + 6-BAND SLIDERS WITH PER-BAND NOTCHES) */}
          <div className="relative flex h-[314px] flex-col justify-between rounded-t-[10px] rounded-b-[4px] border-[2px] border-white/80 bg-[#184b8a]/90 px-2.5 pt-3 pb-3 shadow-[inset_0_4px_12px_rgba(0,0,0,0.45)]">
            {/* OUT / IN subtle silkscreen indicators */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-2 left-1.5 font-sans text-[9px] font-extrabold tracking-[0.14em] text-white/70"
            >
              OUT
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-1.5 bottom-2 font-sans text-[9px] font-extrabold tracking-[0.14em] text-white/70"
            >
              IN
            </span>

            {/* CHECK LED (Matches DeathMoney CHECK LED) */}
            <div className="relative flex flex-col items-center">
              {isActive && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-3 h-14 w-24 rounded-full blur-xl"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255, 80, 80, 0.72) 0%, rgba(239, 68, 68, 0.28) 55%, transparent 100%)',
                  }}
                />
              )}
              <div
                className="relative z-10 h-[24px] w-[24px] rounded-full border p-[2.5px] transition-colors"
                style={{
                  background: '#07080a',
                  borderColor: isActive ? 'rgba(254, 202, 202, 0.9)' : 'rgb(63, 63, 70)',
                }}
              >
                <div
                  aria-label={isActive ? '6-Band EQ Check LED On' : '6-Band EQ Check LED Off'}
                  className="h-full w-full rounded-full transition-all duration-100"
                  style={{
                    background: isActive
                      ? 'radial-gradient(circle at 38% 35%, #ffffff 0%, #ff9b9b 28%, #ef4444 62%, #b91c1c 100%)'
                      : 'radial-gradient(circle at 35% 30%, #2b1111 0%, #120606 80%)',
                    boxShadow: isActive
                      ? '0 0 18px 6px rgba(255, 68, 68, 0.95), 0 0 38px 14px rgba(239, 68, 68, 0.65), 0 0 58px 20px rgba(249, 115, 22, 0.35)'
                      : 'none',
                  }}
                />
              </div>
              <span
                className={`relative z-10 mt-1 text-[10px] font-bold tracking-[0.14em] transition-colors ${
                  isActive ? 'text-white drop-shadow-[0_0_6px_rgba(248,113,113,0.9)]' : 'text-white/55'
                }`}
              >
                CHECK
              </span>
            </div>

            {/* 6-Band Graphic EQ Fader Section */}
            <div className="relative mt-1 flex flex-col">
              {/* Center scale labels (+18 / +9 / 0 / -9 / -18) aligned to slider travel */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[21px] left-1/2 z-0 h-[212px] -translate-x-1/2"
              >
                {NOTCH_MARKS.map((mark) => (
                  <span
                    key={mark.db}
                    style={{ top: `${dbToTopPercent(mark.db)}%`, transform: 'translate(-50%, -50%)' }}
                    className={`absolute left-1/2 rounded bg-[#184b8a] px-1 font-sans text-[9px] leading-none font-extrabold ${
                      mark.isDetent ? 'text-amber-200' : 'text-white/75'
                    }`}
                  >
                    {mark.label}
                  </span>
                ))}
              </div>

              {/* 6 Vertical Faders */}
              <div className="relative z-10 grid grid-cols-6 gap-0.5">
                {BANDS.map((band) => (
                  <EqSlider
                    key={band.key}
                    label={band.label}
                    freqText={band.freqText}
                    valueDb={params[band.key]}
                    readoutScale={invScale}
                    onChange={(db) => onChangeParams({ [band.key]: db })}
                    onDetentClick={onDetentClick}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* LOWER STEPPED RUBBERIZED TREADLE FOOTSWITCH PLATE (Matches DeathMoney On/Off) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeParams({ bypassed: !params.bypassed });
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              setStompPressed(true);
            }}
            onPointerUp={() => setStompPressed(false)}
            onPointerLeave={() => setStompPressed(false)}
            aria-pressed={isActive}
            aria-label={isActive ? 'Bypass 6-Band EQ pedal' : 'Engage 6-Band EQ pedal'}
            title="Click to toggle 6-Band EQ (True Bypass)"
            className="group relative mt-2.5 flex flex-1 cursor-pointer flex-col items-center justify-between overflow-hidden rounded-t-[6px] rounded-b-[11px] border border-zinc-700/70 bg-[#18191d] px-4 py-4 transition-transform duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            style={{
              boxShadow: stompPressed
                ? 'inset 0 4px 10px rgba(0,0,0,0.9), 0 1px 2px rgba(0,0,0,0.9)'
                : '0 8px 18px rgba(0,0,0,0.85), inset 0 1px 1px rgba(255,255,255,0.12)',
              transform: stompPressed ? 'translateY(2px) scale(0.99)' : 'translateY(0)',
            }}
          >
            {/* Molded horizontal rubber grip grooves */}
            <div className="flex w-full flex-col gap-1.5 opacity-60" aria-hidden="true">
              <div className="h-[2px] w-full rounded-full bg-black/80 shadow-[0_1px_0_rgba(255,255,255,0.06)]" />
              <div className="h-[2px] w-full rounded-full bg-black/80 shadow-[0_1px_0_rgba(255,255,255,0.06)]" />
            </div>

            {/* Clean unbranded center pad (name intentionally removed for later) */}
            <div className="my-2 h-8 w-full" aria-hidden="true" />

            {/* Bottom Treadle Grip + Thumbscrew Accent */}
            <div className="flex w-full flex-col items-center gap-2">
              <div className="flex w-full flex-col gap-1.5 opacity-60" aria-hidden="true">
                <div className="h-[2px] w-full rounded-full bg-black/80 shadow-[0_1px_0_rgba(255,255,255,0.06)]" />
                <div className="h-[2px] w-full rounded-full bg-black/80 shadow-[0_1px_0_rgba(255,255,255,0.06)]" />
              </div>
              <div
                aria-hidden="true"
                className="h-3.5 w-3.5 rounded-full border border-zinc-400/50 bg-gradient-to-b from-zinc-300 via-zinc-500 to-zinc-800 shadow"
              />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
