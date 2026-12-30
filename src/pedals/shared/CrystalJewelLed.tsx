import React from 'react';

export type JewelLedColor = 'red' | 'green' | 'cyan' | 'blue' | 'amber';

interface JewelColorSpec {
  litBgRunning: string;
  litBgIdle: string;
  litShadowRunning: string;
  litShadowIdle: string;
  bezelGlow: string;
  offBg: string;
  offBorder: string;
  offStroke: string;
}

const JEWEL_SPECS: Record<JewelLedColor, JewelColorSpec> = {
  red: {
    litBgRunning:
      'radial-gradient(circle at 46% 42%, #ffffff 0%, #ffe4d6 16%, #ff4b3e 44%, #dc1414 74%, #6b0404 100%)',
    litBgIdle:
      'radial-gradient(circle at 46% 42%, #fff5f0 0%, #ff9b8a 22%, #ef2323 52%, #b91c1c 80%, #550404 100%)',
    litShadowRunning:
      '0 0 18px 7px rgba(255, 48, 38, 0.96), 0 0 38px 14px rgba(239, 28, 28, 0.65)',
    litShadowIdle:
      '0 0 14px 5px rgba(239, 44, 44, 0.88), 0 0 28px 9px rgba(220, 38, 38, 0.5)',
    bezelGlow: 'rgba(255, 52, 42, 0.58)',
    offBg:
      'radial-gradient(circle at 38% 34%, #5c1919 0%, #2d0909 58%, #100303 100%)',
    offBorder: 'rgba(148, 48, 48, 0.48)',
    offStroke: 'rgba(252, 165, 165, 0.16)',
  },
  green: {
    litBgRunning:
      'radial-gradient(circle at 44% 40%, #ffffff 0%, #ecfccb 18%, #65ff26 48%, #16a34a 78%, #064e23 100%)',
    litBgIdle:
      'radial-gradient(circle at 44% 40%, #f7fee7 0%, #bef264 22%, #4ade80 54%, #15803d 82%, #052e16 100%)',
    litShadowRunning:
      '0 0 16px 6px rgba(101, 255, 38, 0.94), 0 0 34px 12px rgba(34, 197, 94, 0.62)',
    litShadowIdle:
      '0 0 12px 4px rgba(74, 222, 128, 0.85), 0 0 26px 8px rgba(34, 197, 94, 0.45)',
    bezelGlow: 'rgba(74, 222, 128, 0.54)',
    offBg:
      'radial-gradient(circle at 38% 34%, #1f4726 0%, #0d2412 58%, #040d06 100%)',
    offBorder: 'rgba(56, 120, 68, 0.42)',
    offStroke: 'rgba(134, 239, 172, 0.14)',
  },
  cyan: {
    litBgRunning:
      'radial-gradient(circle at 44% 40%, #ffffff 0%, #cffafe 18%, #22d3ee 48%, #0891b2 78%, #083344 100%)',
    litBgIdle:
      'radial-gradient(circle at 44% 40%, #ecfeff 0%, #a5f3fc 22%, #06b6d4 54%, #0e7490 82%, #082f49 100%)',
    litShadowRunning:
      '0 0 16px 6px rgba(34, 211, 238, 0.95), 0 0 34px 12px rgba(6, 182, 212, 0.6)',
    litShadowIdle:
      '0 0 12px 4px rgba(34, 211, 238, 0.84), 0 0 24px 8px rgba(6, 182, 212, 0.44)',
    bezelGlow: 'rgba(34, 211, 238, 0.52)',
    offBg:
      'radial-gradient(circle at 38% 34%, #164e63 0%, #082f49 58%, #03111a 100%)',
    offBorder: 'rgba(56, 189, 248, 0.36)',
    offStroke: 'rgba(165, 243, 252, 0.14)',
  },
  blue: {
    litBgRunning:
      'radial-gradient(circle at 44% 40%, #ffffff 0%, #dbeafe 18%, #3b82f6 48%, #1d4ed8 78%, #172554 100%)',
    litBgIdle:
      'radial-gradient(circle at 44% 40%, #eff6ff 0%, #93c5fd 22%, #2563eb 54%, #1e40af 82%, #0f172a 100%)',
    litShadowRunning:
      '0 0 16px 6px rgba(59, 130, 246, 0.95), 0 0 34px 12px rgba(37, 99, 235, 0.6)',
    litShadowIdle:
      '0 0 12px 4px rgba(59, 130, 246, 0.84), 0 0 24px 8px rgba(37, 99, 235, 0.44)',
    bezelGlow: 'rgba(59, 130, 246, 0.54)',
    offBg:
      'radial-gradient(circle at 38% 34%, #1e3a5f 0%, #0f1d36 58%, #050a14 100%)',
    offBorder: 'rgba(96, 165, 250, 0.36)',
    offStroke: 'rgba(191, 219, 254, 0.14)',
  },
  amber: {
    litBgRunning:
      'radial-gradient(circle at 44% 40%, #ffffff 0%, #fef3c7 18%, #fbbf24 48%, #d97706 78%, #78350f 100%)',
    litBgIdle:
      'radial-gradient(circle at 44% 40%, #fffbeb 0%, #fde68a 22%, #f59e0b 54%, #b45309 82%, #451a03 100%)',
    litShadowRunning:
      '0 0 16px 6px rgba(251, 191, 36, 0.95), 0 0 34px 12px rgba(217, 119, 6, 0.6)',
    litShadowIdle:
      '0 0 12px 4px rgba(245, 158, 11, 0.85), 0 0 24px 8px rgba(217, 119, 6, 0.44)',
    bezelGlow: 'rgba(251, 191, 36, 0.54)',
    offBg:
      'radial-gradient(circle at 38% 34%, #57360c 0%, #2c1905 58%, #110902 100%)',
    offBorder: 'rgba(217, 119, 6, 0.38)',
    offStroke: 'rgba(253, 230, 138, 0.14)',
  },
};

export interface CrystalJewelLedProps {
  lit: boolean;
  audioRunning?: boolean;
  color?: JewelLedColor;
  size?: number;
  boost?: number; // 0..1 optional reactive bloom boost (e.g. envelope)
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * High-visibility faceted amp-style crystal jewel pilot bubble LED
 * matching Ph. DooM & vintage tube amp jewel indicators so pedal ON/OFF state
 * is unmistakable even at compact full-board zoom.
 */
export const CrystalJewelLed: React.FC<CrystalJewelLedProps> = ({
  lit,
  audioRunning = true,
  color = 'red',
  size = 48,
  boost = 0,
  ariaLabel,
  className = '',
  style,
}) => {
  const spec = JEWEL_SPECS[color];
  const pad = Math.max(4, Math.round(size * 0.11));
  const clampedBoost = Math.max(0, Math.min(1, boost));

  return (
    <div
      role={ariaLabel ? 'status' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={`relative flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        padding: `${pad}px`,
        background:
          'radial-gradient(circle at 34% 28%, #6b7280 0%, #2b303a 48%, #0a0b0f 100%)',
        boxShadow: lit
          ? `0 3px 9px rgba(0,0,0,0.92), 0 0 ${Math.round(22 + clampedBoost * 14)}px ${Math.round(6 + clampedBoost * 4)}px ${spec.bezelGlow}, inset 0 1.5px 2px rgba(255,255,255,0.42)`
          : '0 3px 8px rgba(0,0,0,0.88), inset 0 1px 1.5px rgba(255,255,255,0.24)',
        forcedColorAdjust: 'none',
        ...style,
      }}
    >
      {/* Knurled chrome collar notches */}
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {Array.from({ length: 16 }, (_, idx) => (
          <line
            key={idx}
            x1="50"
            y1="2.5"
            x2="50"
            y2="8.5"
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="2.4"
            strokeLinecap="round"
            transform={`rotate(${idx * 22.5} 50 50)`}
          />
        ))}
      </svg>

      {/* Faceted crystal jewel dome */}
      <div
        className="relative h-full w-full overflow-hidden rounded-full transition-all duration-100"
        style={
          lit
            ? {
                background: audioRunning ? spec.litBgRunning : spec.litBgIdle,
                boxShadow: audioRunning ? spec.litShadowRunning : spec.litShadowIdle,
                filter:
                  clampedBoost > 0.05
                    ? `brightness(${(1 + clampedBoost * 0.25).toFixed(2)})`
                    : undefined,
                forcedColorAdjust: 'none',
              }
            : {
                background: spec.offBg,
                boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.92)',
                border: `1px solid ${spec.offBorder}`,
                forcedColorAdjust: 'none',
              }
        }
      >
        {/* Diamond-cut internal prism facets */}
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none h-full w-full"
        >
          <polygon
            points="50,6 79,22 94,50 79,78 50,94 21,78 6,50 21,22"
            fill="none"
            stroke={lit ? 'rgba(255,255,255,0.48)' : spec.offStroke}
            strokeWidth="2.4"
          />
          <polygon
            points="50,22 70,34 70,66 50,78 30,66 30,34"
            fill={lit ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.04)'}
            stroke={lit ? 'rgba(255,255,255,0.6)' : spec.offStroke}
            strokeWidth="1.9"
          />
          <line
            x1="50"
            y1="6"
            x2="50"
            y2="22"
            stroke={lit ? 'rgba(255,255,255,0.46)' : spec.offStroke}
            strokeWidth="1.7"
          />
          <line
            x1="79"
            y1="22"
            x2="70"
            y2="34"
            stroke={lit ? 'rgba(255,255,255,0.4)' : spec.offStroke}
            strokeWidth="1.7"
          />
          <line
            x1="94"
            y1="50"
            x2="70"
            y2="66"
            stroke={lit ? 'rgba(255,255,255,0.32)' : spec.offStroke}
            strokeWidth="1.7"
          />
          <line
            x1="50"
            y1="94"
            x2="50"
            y2="78"
            stroke={lit ? 'rgba(255,255,255,0.28)' : spec.offStroke}
            strokeWidth="1.7"
          />
          <line
            x1="21"
            y1="78"
            x2="30"
            y2="66"
            stroke={lit ? 'rgba(255,255,255,0.32)' : spec.offStroke}
            strokeWidth="1.7"
          />
          <line
            x1="21"
            y1="22"
            x2="30"
            y2="34"
            stroke={lit ? 'rgba(255,255,255,0.5)' : spec.offStroke}
            strokeWidth="1.7"
          />
          {/* Bright off-center crystal specular hotspot */}
          <ellipse
            cx="42"
            cy="38"
            rx={lit ? '15' : '9'}
            ry={lit ? '10' : '6'}
            transform="rotate(-24 42 38)"
            fill={lit ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.12)'}
          />
          {/* Secondary crisp glass glint */}
          <circle
            cx="63"
            cy="64"
            r={lit ? '5.5' : '3'}
            fill={lit ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.06)'}
          />
        </svg>
      </div>
    </div>
  );
};
