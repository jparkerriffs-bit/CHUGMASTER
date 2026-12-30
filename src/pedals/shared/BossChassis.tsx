import React, { useCallback, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';

export const BOSS_CHASSIS_W = 320;
export const BOSS_CHASSIS_H = 528;

export interface BossPalette {
  bodyGradient: string;
  bodyBorder: string;
  deckBg: string;
  deckBorder: string;
  accentColor: string;
  titleColor: string;
  subtitleColor: string;
  labelColor: string;
  jackTextColor: string;
  knobCapBg: string;
  knobPointerColor: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  selectedGlow: string;
}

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

export interface BossKnobProps {
  label: string;
  value: number; // 0..1
  defaultValue: number;
  formattedValue: string;
  capBg: string;
  pointerColor: string;
  labelColor: string;
  size?: number;
  onChange: (next: number) => void;
}

export const BossKnob: React.FC<BossKnobProps> = ({
  label,
  value,
  defaultValue,
  formattedValue,
  capBg,
  pointerColor,
  labelColor,
  size = 54,
  onChange,
}) => {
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
    <div className="relative flex flex-col items-center select-none">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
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
        className="relative flex cursor-ns-resize items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <svg
          aria-hidden="true"
          width={size + 14}
          height={size + 14}
          viewBox={`0 0 ${size + 14} ${size + 14}`}
          className="pointer-events-none absolute -inset-[7px]"
        >
          {Array.from({ length: 11 }, (_, idx) => {
            const deg = -135 + idx * 27;
            const rad = ((deg - 90) * Math.PI) / 180;
            const c = (size + 14) / 2;
            const r1 = size / 2 + 2;
            const r2 = size / 2 + (idx === 0 || idx === 5 || idx === 10 ? 6 : 4);
            return (
              <line
                key={idx}
                x1={c + Math.cos(rad) * r1}
                y1={c + Math.sin(rad) * r1}
                x2={c + Math.cos(rad) * r2}
                y2={c + Math.sin(rad) * r2}
                stroke={labelColor}
                strokeOpacity={idx === 0 || idx === 5 || idx === 10 ? 0.72 : 0.35}
                strokeWidth={idx === 5 ? 1.6 : 1.1}
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        <div
          style={{
            width: `${size}px`,
            height: `${size}px`,
            transform: `rotate(${angleDeg}deg)`,
            background:
              'repeating-conic-gradient(from 0deg, #1b1d22 0deg 16deg, #0b0c0f 16deg 36deg)',
            boxShadow:
              '0 6px 10px rgba(0,0,0,0.75), inset 0 1px 1px rgba(255,255,255,0.22), inset 0 -2px 3px rgba(0,0,0,0.85)',
          }}
          className="relative flex items-center justify-center rounded-full border border-zinc-800"
        >
          <div
            style={{
              width: `${Math.round(size * 0.72)}px`,
              height: `${Math.round(size * 0.72)}px`,
              background: capBg,
              boxShadow:
                'inset 0 1px 2px rgba(255,255,255,0.45), inset 0 -1px 2px rgba(0,0,0,0.65)',
            }}
            className="relative flex items-start justify-center rounded-full border border-black/55"
          >
            <div
              style={{ backgroundColor: pointerColor }}
              className="mt-[3px] h-[44%] w-[3.2px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.8)]"
            />
          </div>
        </div>
      </div>

      {(dragging || hovered) && (
        <div className="pointer-events-none absolute -top-7 left-1/2 z-40 -translate-x-1/2 rounded border border-zinc-600/80 bg-zinc-950/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-100 whitespace-nowrap shadow-lg tabular-nums">
          {formattedValue}
        </div>
      )}

      <span
        style={{ color: labelColor }}
        className="mt-1.5 font-sans text-[10.5px] font-extrabold tracking-[0.06em] uppercase leading-none"
      >
        {label}
      </span>
    </div>
  );
};

export interface BossDualConcentricKnobProps {
  outerLabel: string;
  innerLabel: string;
  outerValue: number;
  innerValue: number;
  outerDefault: number;
  innerDefault: number;
  outerFormatted: string;
  innerFormatted: string;
  labelColor: string;
  accentColor: string;
  onChangeOuter: (next: number) => void;
  onChangeInner: (next: number) => void;
}

export const BossDualConcentricKnob: React.FC<BossDualConcentricKnobProps> = ({
  outerLabel,
  innerLabel,
  outerValue,
  innerValue,
  outerDefault,
  innerDefault,
  outerFormatted,
  innerFormatted,
  labelColor,
  accentColor,
  onChangeOuter,
  onChangeInner,
}) => {
  const [activeRing, setActiveRing] = useState<'outer' | 'inner' | null>(null);
  const [hoverRing, setHoverRing] = useState<'outer' | 'inner' | null>(null);
  const startYRef = useRef(0);
  const startValRef = useRef(0.5);

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const outerAngle = -135 + clamp01(outerValue) * 270;
  const innerAngle = -135 + clamp01(innerValue) * 270;

  const beginDrag = (ring: 'outer' | 'inner', e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveRing(ring);
    startYRef.current = e.clientY;
    startValRef.current = ring === 'outer' ? outerValue : innerValue;
  };

  const moveDrag = (ring: 'outer' | 'inner', e: React.PointerEvent<HTMLDivElement>) => {
    if (activeRing !== ring) return;
    e.stopPropagation();
    const dy = startYRef.current - e.clientY;
    const next = clamp01(startValRef.current + dy / (e.shiftKey ? 320 : 140));
    if (ring === 'outer') onChangeOuter(next);
    else onChangeInner(next);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setActiveRing(null);
  };

  const shownRing = activeRing ?? hoverRing;

  return (
    <div className="relative flex flex-col items-center select-none">
      <div className="relative flex h-[66px] w-[66px] items-center justify-center">
        <div
          role="slider"
          tabIndex={0}
          aria-label={outerLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(outerValue * 100)}
          aria-valuetext={outerFormatted}
          title={`${outerLabel} (Outer Ring): ${outerFormatted} — Drag or double-click to center`}
          onPointerDown={(e) => beginDrag('outer', e)}
          onPointerMove={(e) => moveDrag('outer', e)}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerEnter={() => setHoverRing('outer')}
          onPointerLeave={() => setHoverRing(null)}
          onWheel={(e) => {
            e.stopPropagation();
            onChangeOuter(clamp01(outerValue + (e.deltaY < 0 ? 0.04 : -0.04)));
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onChangeOuter(outerDefault);
          }}
          style={{
            transform: `rotate(${outerAngle}deg)`,
            touchAction: 'none',
            background:
              'repeating-conic-gradient(from 0deg, #272930 0deg 14deg, #0d0e12 14deg 30deg)',
            boxShadow:
              '0 7px 12px rgba(0,0,0,0.85), inset 0 1px 1.5px rgba(255,255,255,0.22), inset 0 -2px 4px rgba(0,0,0,0.9)',
          }}
          className="absolute inset-0 flex cursor-ns-resize items-start justify-center rounded-full border border-zinc-700/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
        >
          <div
            style={{ backgroundColor: accentColor }}
            className="mt-[2px] h-[9px] w-[3.6px] rounded-full shadow-[0_0_4px_rgba(249,115,22,0.75)]"
          />
        </div>

        <div
          role="slider"
          tabIndex={0}
          aria-label={innerLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(innerValue * 100)}
          aria-valuetext={innerFormatted}
          title={`${innerLabel} (Inner Knob): ${innerFormatted} — Drag or double-click to center`}
          onPointerDown={(e) => beginDrag('inner', e)}
          onPointerMove={(e) => moveDrag('inner', e)}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerEnter={(e) => {
            e.stopPropagation();
            setHoverRing('inner');
          }}
          onPointerLeave={(e) => {
            e.stopPropagation();
            setHoverRing(null);
          }}
          onWheel={(e) => {
            e.stopPropagation();
            onChangeInner(clamp01(innerValue + (e.deltaY < 0 ? 0.04 : -0.04)));
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onChangeInner(innerDefault);
          }}
          style={{
            transform: `rotate(${innerAngle}deg)`,
            touchAction: 'none',
            background:
              'radial-gradient(circle at 38% 30%, #3a3d46 0%, #17181d 60%, #090a0d 100%)',
            boxShadow:
              '0 4px 8px rgba(0,0,0,0.92), 0 0 0 2px #090a0d, inset 0 1px 2px rgba(255,255,255,0.28)',
          }}
          className="relative z-10 flex h-[38px] w-[38px] cursor-ns-resize items-start justify-center rounded-full border border-zinc-600/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <div className="mt-[3px] h-[14px] w-[3px] rounded-full bg-white shadow-[0_0_3px_rgba(255,255,255,0.7)]" />
        </div>
      </div>

      {shownRing && (
        <div className="pointer-events-none absolute -top-7 left-1/2 z-40 -translate-x-1/2 rounded border border-orange-500/60 bg-zinc-950/95 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-orange-200 whitespace-nowrap shadow-lg tabular-nums">
          {shownRing === 'inner'
            ? `${innerLabel}: ${innerFormatted}`
            : `${outerLabel}: ${outerFormatted}`}
        </div>
      )}

      <div className="mt-1.5 flex flex-col items-center leading-tight">
        <span className="font-sans text-[9.5px] font-extrabold tracking-[0.06em] text-white uppercase">
          {innerLabel}
        </span>
        <span
          style={{ color: labelColor }}
          className="font-sans text-[8.5px] font-extrabold tracking-[0.06em] uppercase"
        >
          {outerLabel}
        </span>
      </div>
    </div>
  );
};

export interface BossModeKnobProps<T extends string> {
  label: string;
  options: ReadonlyArray<{ value: T; shortLabel: string }>;
  current: T;
  capBg: string;
  pointerColor: string;
  labelColor: string;
  activeColor: string;
  onChange: (next: T) => void;
  onDetentClick?: () => void;
}

export function BossModeKnob<T extends string>({
  label,
  options,
  current,
  capBg,
  pointerColor,
  labelColor,
  activeColor,
  onChange,
  onDetentClick,
}: BossModeKnobProps<T>) {
  const idx = Math.max(0, options.findIndex((o) => o.value === current));
  const angles = [-105, -35, 35, 105];
  const angleDeg = angles[idx] ?? 0;

  const cycleNext = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    const nextIdx = (idx + 1) % options.length;
    onDetentClick?.();
    onChange(options[nextIdx].value);
  };

  return (
    <div className="relative flex flex-col items-center select-none">
      <div className="mb-1 flex items-center gap-1">
        {options.map((opt) => {
          const active = opt.value === current;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (!active) {
                  onDetentClick?.();
                  onChange(opt.value);
                }
              }}
              style={{
                color: active ? activeColor : labelColor,
                opacity: active ? 1 : 0.52,
              }}
              className="cursor-pointer font-mono text-[8px] font-extrabold tracking-tight uppercase transition-opacity hover:opacity-100"
            >
              {opt.shortLabel}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        aria-label={`${label}: ${options[idx]?.shortLabel ?? current}`}
        onClick={cycleNext}
        onWheel={(e) => {
          e.stopPropagation();
          const step = e.deltaY < 0 ? 1 : -1;
          const nextIdx = Math.max(0, Math.min(options.length - 1, idx + step));
          if (nextIdx !== idx) {
            onDetentClick?.();
            onChange(options[nextIdx].value);
          }
        }}
        style={{
          width: '48px',
          height: '48px',
          transform: `rotate(${angleDeg}deg)`,
          background:
            'repeating-conic-gradient(from 0deg, #1b1d22 0deg 16deg, #0b0c0f 16deg 36deg)',
          boxShadow:
            '0 6px 10px rgba(0,0,0,0.75), inset 0 1px 1px rgba(255,255,255,0.22), inset 0 -2px 3px rgba(0,0,0,0.85)',
        }}
        className="relative flex cursor-pointer items-center justify-center rounded-full border border-zinc-800 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        <div
          style={{
            width: '34px',
            height: '34px',
            background: capBg,
            boxShadow:
              'inset 0 1px 2px rgba(255,255,255,0.45), inset 0 -1px 2px rgba(0,0,0,0.65)',
          }}
          className="relative flex items-start justify-center rounded-full border border-black/55"
        >
          <div
            style={{ backgroundColor: pointerColor }}
            className="mt-[3px] h-[44%] w-[3.2px] rounded-full shadow-[0_0_2px_rgba(0,0,0,0.8)]"
          />
        </div>
      </button>

      <span
        style={{ color: labelColor }}
        className="mt-1.5 font-sans text-[10.5px] font-extrabold tracking-[0.06em] uppercase leading-none"
      >
        {label}
      </span>
    </div>
  );
}

export interface BossChassisProps {
  modelCode?: string;
  modelName: string;
  badgeLabel?: string;
  palette: BossPalette;
  bypassed: boolean;
  audioRunning: boolean;
  scale?: number;
  selected?: boolean;
  expandedView?: boolean;
  onToggleBypass: () => void;
  onRequestExpand?: () => void;
  children: React.ReactNode;
}

export const BossCompactChassis: React.FC<BossChassisProps> = ({
  modelCode,
  modelName,
  badgeLabel = 'STOMP',
  palette,
  bypassed,
  audioRunning,
  scale = 1,
  selected = false,
  expandedView = false,
  onToggleBypass,
  onRequestExpand,
  children,
}) => {
  const ledLit = !bypassed;
  const scaledW = Math.round(BOSS_CHASSIS_W * scale);
  const scaledH = Math.round(BOSS_CHASSIS_H * scale);
  const displayName = modelCode ? `${modelCode} ${modelName}` : modelName;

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
        <ChromeJackBushing side="left" label="Output" />
        <ChromeJackBushing side="right" label="Input" />

        <div
          style={{
            background: palette.bodyGradient,
            borderColor: palette.bodyBorder,
            boxShadow: selected
              ? `0 0 0 3px ${palette.selectedGlow}, 0 22px 34px rgba(0,0,0,0.82), inset 0 2px 3px rgba(255,255,255,0.28), inset 0 -4px 8px rgba(0,0,0,0.65)`
              : '0 20px 30px rgba(0,0,0,0.78), inset 0 2px 3px rgba(255,255,255,0.25), inset 0 -4px 8px rgba(0,0,0,0.62)',
            forcedColorAdjust: 'none',
          }}
          className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[18px] border-[3px] p-[11px]"
        >
          <div
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(140deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.02) 34%, transparent 62%)',
            }}
            className="pointer-events-none absolute inset-0"
          />

          {!expandedView && onRequestExpand && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestExpand();
              }}
              title={`Expand ${displayName} close-up`}
              aria-label={`Expand ${displayName}`}
              className="absolute top-[13px] right-[13px] z-30 flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[6px] border border-white/25 bg-black/65 text-zinc-200 shadow-md transition-all hover:scale-105 hover:border-white/70 hover:bg-black/90 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Maximize2 className="h-[15px] w-[15px]" />
            </button>
          )}

          <div
            style={{
              background: palette.deckBg,
              borderColor: palette.deckBorder,
              boxShadow:
                'inset 0 4px 10px rgba(0,0,0,0.65), 0 1px 0 rgba(255,255,255,0.22)',
            }}
            className="relative z-10 flex h-[238px] w-full flex-col items-center rounded-[12px] border-[2px] px-3 pt-2.5 pb-2"
          >
            <div className="flex flex-col items-center">
              <div className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-zinc-900 bg-zinc-950 shadow-[inset_0_1px_3px_rgba(0,0,0,0.95)]">
                <div
                  style={
                    ledLit
                      ? {
                          background:
                            'radial-gradient(circle at 35% 32%, #ffd4d4 0%, #ff2b2b 45%, #a10707 100%)',
                          boxShadow: audioRunning
                            ? '0 0 12px 3px rgba(255,35,35,0.92), 0 0 22px 6px rgba(255,20,20,0.45)'
                            : '0 0 8px 2px rgba(255,35,35,0.75)',
                        }
                      : {
                          background:
                            'radial-gradient(circle at 35% 32%, #592626 0%, #2a0a0a 65%, #120404 100%)',
                        }
                  }
                  className="h-[11px] w-[11px] rounded-full transition-all duration-100"
                />
              </div>
              <span
                style={{ color: palette.labelColor }}
                className="mt-0.5 font-sans text-[8.5px] font-extrabold tracking-[0.14em] uppercase"
              >
                CHECK
              </span>
            </div>

            <div className="mt-1 flex w-full flex-1 flex-col justify-center">{children}</div>
          </div>

          <div className="relative z-10 flex items-center justify-between px-1.5 py-1">
            <span
              style={{ color: palette.jackTextColor }}
              className="font-sans text-[9px] font-extrabold tracking-[0.06em] uppercase"
            >
              ◄ OUTPUT
            </span>

            <div className="flex flex-col items-center leading-none">
              <div className="flex items-baseline gap-1.5">
                <span
                  style={{ color: palette.titleColor }}
                  className="font-sans text-[19px] font-black tracking-tight"
                >
                  {modelName}
                </span>
                {modelCode && (
                  <span
                    style={{ color: palette.subtitleColor }}
                    className="font-mono text-[13px] font-black tracking-tight"
                  >
                    {modelCode}
                  </span>
                )}
              </div>
            </div>

            <span
              style={{ color: palette.jackTextColor }}
              className="font-sans text-[9px] font-extrabold tracking-[0.06em] uppercase"
            >
              INPUT ◄
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBypass();
            }}
            aria-pressed={!bypassed}
            aria-label={`${bypassed ? 'Engage' : 'Bypass'} ${displayName}`}
            title={
              bypassed
                ? `Click to engage ${displayName}`
                : `Click to bypass ${displayName}`
            }
            style={{
              boxShadow:
                '0 4px 8px rgba(0,0,0,0.6), inset 0 2px 3px rgba(255,255,255,0.28), inset 0 -3px 6px rgba(0,0,0,0.55)',
            }}
            className="group relative z-10 flex h-[222px] w-full cursor-pointer flex-col items-center justify-between rounded-[14px] border-2 border-black/45 bg-black/22 p-[8px] transition-transform duration-75 active:translate-y-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <div
              style={{
                background:
                  'linear-gradient(180deg, #24262c 0%, #16181c 48%, #101115 100%)',
                boxShadow:
                  'inset 0 2px 4px rgba(255,255,255,0.12), inset 0 -4px 8px rgba(0,0,0,0.85)',
              }}
              className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden rounded-[10px] border border-zinc-900 px-3 py-3"
            >
              <div className="flex w-full flex-col gap-[5px] opacity-85">
                {Array.from({ length: 5 }, (_, i) => (
                  <div
                    key={`top-rib-${i}`}
                    className="h-[3.5px] w-full rounded-full bg-gradient-to-b from-zinc-700/70 to-black/95"
                  />
                ))}
              </div>

              <div
                style={{
                  background: palette.badgeBg,
                  borderColor: palette.badgeBorder,
                  boxShadow:
                    '0 2px 6px rgba(0,0,0,0.85), inset 0 1px 1px rgba(255,255,255,0.2)',
                }}
                className={`flex flex-col items-center justify-center rounded-[6px] border py-2 ${
                  badgeLabel.length > 5 ? 'px-4' : 'px-6'
                }`}
              >
                <span
                  style={{ color: palette.badgeText }}
                  className={`font-sans font-black leading-none whitespace-nowrap ${
                    badgeLabel.length > 5
                      ? 'text-[22px] tracking-[0.08em]'
                      : 'text-[28px] tracking-[0.12em]'
                  }`}
                >
                  {badgeLabel}
                </span>
                <span
                  style={{ color: palette.accentColor }}
                  className="mt-1 font-mono text-[8.5px] font-bold tracking-[0.22em] uppercase"
                >
                  {bypassed ? 'BYPASSED' : 'ACTIVE'}
                </span>
              </div>

              <div className="flex w-full flex-col gap-[5px] opacity-85">
                {Array.from({ length: 4 }, (_, i) => (
                  <div
                    key={`bot-rib-${i}`}
                    className="h-[3.5px] w-full rounded-full bg-gradient-to-b from-zinc-700/70 to-black/95"
                  />
                ))}
              </div>

              <div
                aria-hidden="true"
                className="mt-1 flex h-[20px] w-[20px] items-center justify-center rounded-full border border-zinc-600 bg-gradient-to-b from-zinc-400 via-zinc-700 to-zinc-950 shadow-[0_2px_4px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.5)]"
              >
                <div className="h-[11px] w-[11px] rounded-full border border-zinc-800 bg-zinc-900" />
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
