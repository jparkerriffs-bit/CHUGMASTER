import React, { useCallback, useRef, useState } from 'react';

export interface PedalKnobProps {
  id: string;
  label: string;
  /** Normalized position from 0 (full CCW, -135deg) to 1 (full CW, +135deg) */
  normalized: number;
  defaultNormalized: number;
  formattedValue: string;
  onChangeNormalized: (next: number) => void;
  size?: number;
  /** Inverse scale factor for tooltip legibility inside scaled pedal containers */
  readoutScale?: number;
  /** Where the live value tooltip renders relative to the knob */
  readoutPlacement?: 'top' | 'bottom';
}

export const PedalKnob: React.FC<PedalKnobProps> = ({
  id,
  label,
  normalized,
  defaultNormalized,
  formattedValue,
  onChangeNormalized,
  size = 72,
  readoutScale = 1,
  readoutPlacement = 'top',
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const dragStartY = useRef<number>(0);
  const dragStartNorm = useRef<number>(normalized);

  const clamped = Math.max(0, Math.min(1, normalized));
  const angleDeg = -135 + clamped * 270;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      dragStartY.current = e.clientY;
      dragStartNorm.current = clamped;
    },
    [clamped]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDragging) return;
      const sensitivity = e.shiftKey ? 360 : 150;
      const deltaY = dragStartY.current - e.clientY;
      const next = Math.max(0, Math.min(1, dragStartNorm.current + deltaY / sensitivity));
      onChangeNormalized(next);
    },
    [isDragging, onChangeNormalized]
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
      const step = e.shiftKey ? 0.008 : 0.03;
      const dir = e.deltaY < 0 ? 1 : -1;
      onChangeNormalized(Math.max(0, Math.min(1, clamped + dir * step)));
    },
    [clamped, onChangeNormalized]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 0.01 : 0.04;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault();
        onChangeNormalized(Math.max(0, Math.min(1, clamped + step)));
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault();
        onChangeNormalized(Math.max(0, Math.min(1, clamped - step)));
      } else if (e.key === 'Home') {
        e.preventDefault();
        onChangeNormalized(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onChangeNormalized(1);
      }
    },
    [clamped, onChangeNormalized]
  );

  // Scalloped EHX outer fluted ring (10 smooth lobes)
  const fluteAngles = Array.from({ length: 10 }, (_, idx) => idx * 36);

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Live calibrated readout HUD while dragging or focused */}
      {(isDragging || isFocused) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            transform: `translateX(-50%) scale(${readoutScale})`,
            transformOrigin: readoutPlacement === 'bottom' ? 'top center' : 'bottom center',
          }}
          className={`pointer-events-none absolute left-1/2 z-50 whitespace-nowrap rounded bg-zinc-950/95 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-400 shadow-lg ring-1 ring-white/15 ${
            readoutPlacement === 'bottom' ? 'top-full mt-2' : '-top-9'
          }`}
        >
          {formattedValue}
        </div>
      )}

      <div
        id={id}
        role="slider"
        tabIndex={0}
        aria-label={`${label} knob (${formattedValue})`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        aria-valuetext={formattedValue}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChangeNormalized(defaultNormalized)}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={{ width: size, height: size }}
        className="group relative cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#141417]"
        title={`${label}: ${formattedValue} (Drag vertically, scroll, or double-click to reset)`}
      >
        {/* Cast shadow onto the crinkle chassis */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            boxShadow:
              '0 10px 18px rgba(0, 0, 0, 0.88), 0 4px 6px rgba(0, 0, 0, 0.7), 0 -1px 2px rgba(255, 255, 255, 0.08)',
          }}
        />

        {/* Rotating knob body */}
        <div
          className="relative h-full w-full rounded-full transition-transform duration-75 ease-out"
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          {/* Fluted / scalloped outer skirt matching EHX matte black knobs */}
          <svg
            viewBox="0 0 100 100"
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id={`${id}-skirt`} cx="38%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#35363c" />
                <stop offset="55%" stopColor="#1b1c20" />
                <stop offset="100%" stopColor="#09090b" />
              </radialGradient>
              <radialGradient id={`${id}-cap`} cx="35%" cy="28%" r="72%">
                <stop offset="0%" stopColor="#2e2f35" />
                <stop offset="45%" stopColor="#1a1a1e" />
                <stop offset="100%" stopColor="#0e0e11" />
              </radialGradient>
            </defs>

            {/* Outer base ring */}
            <circle cx="50" cy="50" r="47.5" fill={`url(#${id}-skirt)`} stroke="#070709" strokeWidth="1.5" />

            {/* Subtle machined flutes */}
            {fluteAngles.map((deg) => (
              <rect
                key={deg}
                x="47.5"
                y="2"
                width="5"
                height="9"
                rx="2"
                fill="#0b0b0e"
                opacity="0.65"
                transform={`rotate(${deg} 50 50)`}
              />
            ))}

            {/* Chamfered inner rim */}
            <circle
              cx="50"
              cy="50"
              r="39"
              fill={`url(#${id}-cap)`}
              stroke="rgba(255,255,255,0.11)"
              strokeWidth="0.9"
            />

            {/* Top matte cap dish */}
            <circle
              cx="50"
              cy="50"
              r="35.5"
              fill={`url(#${id}-cap)`}
              stroke="rgba(0,0,0,0.65)"
              strokeWidth="0.8"
            />

            {/* Crisp white EHX pointer line */}
            <rect
              x="48.5"
              y="13.5"
              width="3"
              height="19.5"
              rx="1.2"
              fill="#f4f4f5"
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
