import React, { useCallback, useRef, useState } from 'react';

interface AmpKnobProps {
  id: string;
  label: string;
  value: number; // 0 to 10
  defaultValue?: number;
  onChange: (next: number) => void;
  size?: number;
  theme?: 'light' | 'dark';
}

export const AmpKnob: React.FC<AmpKnobProps> = ({
  id,
  label,
  value,
  defaultValue = 5,
  onChange,
  size = 40,
  theme = 'light',
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const dragStartY = useRef<number>(0);
  const dragStartVal = useRef<number>(value);

  const clamped = Math.max(0, Math.min(10, value));
  const angleDeg = -135 + (clamped / 10) * 270;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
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
      const sensitivity = e.shiftKey ? 32 : 16; // pixels per 1.0 unit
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

  const dialTicks = [-135, -108, -81, -54, -27, 0, 27, 54, 81, 108, 135];

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Live value HUD while adjusting */}
      {(isDragging || isFocused) && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute -top-7 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded bg-zinc-950/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100 shadow-lg ring-1 ring-white/20"
        >
          {clamped.toFixed(1)}
        </div>
      )}

      <div
        id={id}
        role="slider"
        tabIndex={0}
        aria-label={`${label} (${clamped.toFixed(1)} of 10)`}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={clamped}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={{ width: size, height: size }}
        className="relative cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        title={`${label}: ${clamped.toFixed(1)} / 10 (Drag, scroll, or double-click to reset)`}
      >
        {/* 0-10 Calibration Ticks Printed on Faceplate */}
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)] overflow-visible"
          aria-hidden="true"
        >
          {dialTicks.map((deg, idx) => (
            <line
              key={deg}
              x1="50"
              y1="2"
              x2="50"
              y2={idx % 2 === 0 ? '8' : '6'}
              stroke={theme === 'dark' ? '#71717a' : '#27272a'}
              strokeWidth={idx % 5 === 0 ? '2.2' : '1.4'}
              strokeLinecap="round"
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
        </svg>

        {/* Cast shadow onto faceplate */}
        <div
          className="pointer-events-none absolute inset-1 rounded-full"
          style={{
            boxShadow:
              theme === 'dark'
                ? '0 5px 10px rgba(0,0,0,0.85), 0 1px 3px rgba(0,0,0,0.75)'
                : '0 4px 8px rgba(0,0,0,0.45), 0 1px 3px rgba(0,0,0,0.35)',
          }}
        />

        {/* Rotating Black Amp Knob */}
        <div
          className="relative h-full w-full transition-transform duration-75 ease-out"
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={`${id}-body`} x1="15%" y1="10%" x2="85%" y2="90%">
                <stop offset="0%" stopColor="#3f3f46" />
                <stop offset="45%" stopColor="#18181b" />
                <stop offset="100%" stopColor="#09090b" />
              </linearGradient>
            </defs>
            {/* Skirt base */}
            <circle
              cx="50"
              cy="54"
              r="34"
              fill="#141418"
              stroke={theme === 'dark' ? '#3f3f46' : '#09090b'}
              strokeWidth="1.5"
            />
            {/* Pointer body */}
            <path
              d="M44 10 L56 10 L68 58 C69 72 61 84 50 84 C39 84 31 72 32 58 Z"
              fill={`url(#${id}-body)`}
              stroke="#09090b"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Top indicator line */}
            <rect x="48.2" y="13" width="3.6" height="28" rx="1.4" fill="#f4f4f5" />
            {/* Center cap screw */}
            <circle cx="50" cy="56" r="10" fill="#27272a" stroke="#52525b" strokeWidth="1" />
          </svg>
        </div>
      </div>

      <span
        className={`mt-1.5 text-[9.5px] font-bold tracking-[0.1em] uppercase ${
          theme === 'dark' ? 'text-zinc-200' : 'text-zinc-900'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
