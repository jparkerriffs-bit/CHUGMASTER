import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { AudioPipelineEngine } from '../audio/AudioPipelineEngine';

interface InputSignalMeterProps {
  engine: AudioPipelineEngine;
  audioRunning: boolean;
  monitorEnabled: boolean;
  onToggleMonitor: () => void;
  integratedGpuMode?: boolean;
}

const SEGMENT_THRESHOLDS_DB = [-48, -40, -33, -27, -22, -18, -14, -10, -7, -4, -2, -0.5] as const;

export const InputSignalMeter: React.FC<InputSignalMeterProps> = ({
  engine,
  audioRunning,
  monitorEnabled,
  onToggleMonitor,
  integratedGpuMode = false,
}) => {
  const [levelDb, setLevelDb] = useState(-90);
  const [peakHoldDb, setPeakHoldDb] = useState(-90);
  const [clipped, setClipped] = useState(false);

  const workletDbRef = useRef(-90);
  const workletTimeRef = useRef(0);
  const smoothDbRef = useRef(-90);
  const peakHoldRef = useRef(-90);
  const peakHoldUntilRef = useRef(0);
  const clipUntilRef = useRef(0);
  const lastDisplayedRef = useRef({ level: -90, peak: -90, clipped: false });
  const igpuRef = useRef(integratedGpuMode);
  igpuRef.current = integratedGpuMode;

  useEffect(() => {
    const unsubscribe = engine.subscribeTelemetry((snapshot) => {
      const rawDb = Number.isFinite(snapshot.prePeakDb) ? snapshot.prePeakDb : -90;
      workletDbRef.current = rawDb;
      workletTimeRef.current = performance.now();
    });

    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastPaintTime = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.004, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      // Combine live AnalyserNode peak (instant, works even when worklet telemetry lags)
      // with fresh worklet prePeakDb (within last 140 ms) so meter & dB ALWAYS auto-update live.
      const analyserDb = engine.getLiveInputPeakDb();
      const freshWorkletDb = now - workletTimeRef.current <= 140 ? workletDbRef.current : -90;
      const livePeakDb = Math.max(analyserDb, freshWorkletDb);
      const isActive = audioRunning || livePeakDb > -88;
      const rawDb = isActive ? livePeakDb : -90;

      // Instant attack, smooth studio PPM release (~42 dB/sec)
      if (rawDb > smoothDbRef.current) {
        smoothDbRef.current = rawDb;
      } else {
        smoothDbRef.current = Math.max(rawDb, smoothDbRef.current - dtSec * 44);
      }

      // Automatic peak hold (650 ms hold then smooth auto-decay — zero clicking needed)
      if (rawDb >= peakHoldRef.current) {
        peakHoldRef.current = rawDb;
        peakHoldUntilRef.current = now + 650;
      } else if (now > peakHoldUntilRef.current) {
        peakHoldRef.current = Math.max(smoothDbRef.current, peakHoldRef.current - dtSec * 36);
      }

      // Automatic clip badge (-0.5 dBFS holds briefly then clears automatically)
      if (rawDb >= -0.5) {
        clipUntilRef.current = now + 1350;
      }
      const isClippedNow = isActive && now < clipUntilRef.current;

      const minIntervalMs = igpuRef.current ? 50 : 25;
      if (now - lastPaintTime >= minIntervalMs) {
        lastPaintTime = now;
        const nextLevel = smoothDbRef.current <= -62 ? -90 : Math.round(smoothDbRef.current * 2) / 2;
        const nextPeak = peakHoldRef.current <= -62 ? -90 : Math.round(peakHoldRef.current * 2) / 2;
        const prev = lastDisplayedRef.current;
        if (
          prev.level !== nextLevel ||
          prev.peak !== nextPeak ||
          prev.clipped !== isClippedNow
        ) {
          lastDisplayedRef.current = {
            level: nextLevel,
            peak: nextPeak,
            clipped: isClippedNow,
          };
          setLevelDb(nextLevel);
          setPeakHoldDb(nextPeak);
          setClipped(isClippedNow);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      unsubscribe();
    };
  }, [engine, audioRunning]);

  const hasSignal = audioRunning || levelDb > -60 || peakHoldDb > -60;
  const displayDb = hasSignal ? levelDb : -90;
  const displayPeak = hasSignal ? peakHoldDb : -90;
  const isSilent = !hasSignal || displayDb <= -60;

  let peakSegmentIdx = -1;
  if (hasSignal && displayPeak > -52) {
    for (let i = SEGMENT_THRESHOLDS_DB.length - 1; i >= 0; i--) {
      if (displayPeak >= SEGMENT_THRESHOLDS_DB[i]) {
        peakSegmentIdx = i;
        break;
      }
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      {/* Live Auto-Updating Input Signal LED Bar Meter (SVG with forcedColorAdjust: none so LEDs stay vivid in High Contrast mode) */}
      <div
        role="meter"
        aria-label="Live Guitar Input Signal Level"
        aria-valuemin={-60}
        aria-valuemax={0}
        aria-valuenow={isSilent ? -60 : Math.round(displayDb)}
        aria-valuetext={clipped ? 'Clipping' : isSilent ? 'Silent' : `${displayDb.toFixed(0)} dB`}
        title="Live Guitar Input Signal Meter (updates automatically)"
        className="flex flex-col items-stretch justify-center px-0.5 py-0.5 select-none"
        style={{ forcedColorAdjust: 'none' }}
      >
        <div className="flex items-center justify-between gap-1.5 leading-none">
          <span className="font-snes text-[8px] text-[#9b8fd6]">In Sig</span>
          <span
            className="font-mono text-[9px] font-semibold tabular-nums"
            style={{
              color: clipped
                ? '#fb7185'
                : !isSilent && displayDb >= -6
                  ? '#fcd34d'
                  : !isSilent
                    ? '#6ee7b7'
                    : '#9ca3af',
            }}
          >
            {clipped ? 'CLIP' : isSilent ? '-∞ dB' : `${displayDb >= 0 ? '+' : ''}${displayDb.toFixed(0)} dB`}
          </span>
        </div>

        {/* 12-Segment Hardware LED Meter Bar (Inline SVG guarantees full color fidelity even under Forced Colors) */}
        <svg
          width="76"
          height="13"
          viewBox="0 0 76 13"
          aria-hidden="true"
          className="mt-1 block shrink-0"
          style={{ forcedColorAdjust: 'none' }}
        >
          <rect
            x="0.5"
            y="0.5"
            width="75"
            height="12"
            rx="2"
            fill="#0a0912"
            stroke="#342f4d"
            strokeWidth="1"
          />
          {SEGMENT_THRESHOLDS_DB.map((thresh, idx) => {
            const isLit = hasSignal && displayDb >= thresh;
            const isPeakPip = !isLit && idx === peakSegmentIdx;
            const isRed = idx >= 11;
            const isAmber = idx >= 9 && idx < 11;
            const isLime = idx >= 6 && idx < 9;

            const unlitFill = isRed
              ? '#311520'
              : isAmber
                ? '#2f2514'
                : isLime
                  ? '#212b17'
                  : '#192924';

            let fill = unlitFill;
            let stroke = '#3c3757';
            let opacity = 1;

            if (isLit || isPeakPip) {
              opacity = isPeakPip ? 0.9 : 1;
              if (isRed) {
                fill = '#f43f5e';
                stroke = '#fda4af';
              } else if (isAmber) {
                fill = '#fbbf24';
                stroke = '#fde68a';
              } else if (isLime) {
                fill = '#a3e635';
                stroke = '#d9f99d';
              } else {
                fill = '#34d399';
                stroke = '#a7f3d0';
              }
            }

            const segX = 3 + idx * 5.9;
            return (
              <g key={thresh}>
                {(isLit || isPeakPip) && (
                  <rect
                    x={segX - 0.6}
                    y={1.8}
                    width={5.6}
                    height={9.4}
                    rx={1.2}
                    fill={fill}
                    opacity={0.28}
                  />
                )}
                <rect
                  x={segX}
                  y={2.4}
                  width={4.4}
                  height={8.2}
                  rx={0.9}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isLit || isPeakPip ? 0.45 : 0.35}
                  opacity={opacity}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Output / Input Monitor Mute Switch */}
      <button
        type="button"
        onClick={onToggleMonitor}
        aria-pressed={monitorEnabled}
        title={monitorEnabled ? 'Input/Output Monitoring Active (click to mute speakers)' : 'Monitoring Muted (click to unmute speakers)'}
        className={`${
          monitorEnabled ? 'snes-btn-active text-white' : 'snes-btn text-zinc-400'
        } inline-flex cursor-pointer items-center gap-1 rounded-[2px] px-1.5 py-1 font-snes text-[8px] font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]`}
      >
        {monitorEnabled ? (
          <Volume2 className="h-3 w-3 text-emerald-300" />
        ) : (
          <VolumeX className="h-3 w-3 text-rose-400" />
        )}
        <span>{monitorEnabled ? 'Mon' : 'Mute'}</span>
      </button>
    </div>
  );
};
