import React from 'react';
import { Cpu, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import {
  WINDOWED_RESOLUTION_SPECS,
  type DetectedGpuInfo,
  type DisplaySettings,
  type GraphicsProfile,
  type HdSharpness,
  type ResolvedGraphicsMode,
  type WindowMode,
  type WindowedResolution,
} from '../graphics/displaySettings';

interface DisplaySubmenuPanelProps {
  windowMode: WindowMode;
  nativeFullscreenActive: boolean;
  settings: DisplaySettings;
  resolvedGraphicsMode: ResolvedGraphicsMode;
  gpuInfo: DetectedGpuInfo;
  onSetWindowMode: (mode: WindowMode) => void;
  onChangeSettings: (next: Partial<DisplaySettings>) => void;
}

/** Display & Graphics submenu panel rendered inside File > Display */
export const DisplaySubmenuPanel: React.FC<DisplaySubmenuPanelProps> = ({
  windowMode,
  nativeFullscreenActive,
  settings,
  resolvedGraphicsMode,
  gpuInfo,
  onSetWindowMode,
  onChangeSettings,
}) => {
  const gpuTierLabel =
    gpuInfo.tier === 'integrated'
      ? 'Integrated GPU'
      : gpuInfo.tier === 'dedicated'
        ? 'Dedicated GPU'
        : gpuInfo.tier === 'software'
          ? '2D / Software'
          : 'Standard GPU';

  const handleSelectResolution = (res: WindowedResolution) => {
    onChangeSettings({ windowedResolution: res });
    if (windowMode === 'fullscreen') {
      onSetWindowMode('windowed');
    }
  };

  const handleSelectProfile = (profile: GraphicsProfile) => {
    onChangeSettings({ graphicsProfile: profile });
  };

  const handleSelectSharpness = (hdSharpness: HdSharpness) => {
    onChangeSettings({ hdSharpness });
  };

  return (
    <div
      role="menu"
      aria-label="Display and Graphics settings"
      className="w-[316px] rounded-[4px] border-2 border-[#12101a] bg-[#181622] p-3.5 shadow-[inset_2px_2px_0_rgba(255,255,255,0.12),inset_-2px_-2px_0_rgba(0,0,0,0.6),0_20px_50px_rgba(0,0,0,0.92)]"
    >
      {/* Display Mode: Windowed vs Full Screen */}
      <div>
        <div className="flex items-center justify-between">
          <span className="font-snes text-[10px] text-[#d6d2e8]">Display Mode</span>
          <span className="font-mono text-[10px] text-zinc-400">Alt+Enter</span>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1 rounded-[3px] bg-[#100e17] p-1 ring-1 ring-[#353147]">
          <button
            type="button"
            onClick={() => onSetWindowMode('windowed')}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
              windowMode === 'windowed'
                ? 'bg-[#5a4a9f] text-white shadow-[inset_1px_1px_0_rgba(255,255,255,0.28)]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>Windowed</span>
          </button>
          <button
            type="button"
            onClick={() => onSetWindowMode('fullscreen')}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
              windowMode === 'fullscreen'
                ? 'bg-[#5a4a9f] text-white shadow-[inset_1px_1px_0_rgba(255,255,255,0.28)]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Full Screen</span>
          </button>
        </div>
        {windowMode === 'fullscreen' && (
          <p className="mt-1.5 text-[11px] text-zinc-400">
            {nativeFullscreenActive
              ? 'Native OS Full Screen HD active. Press Esc or Windowed to exit.'
              : 'Edge-to-edge Full Screen HD active. Press Esc or Windowed to exit.'}
          </p>
        )}
      </div>

      <div className="my-3 border-t border-[#2c293d]" />

      {/* Windowed HD Resolution */}
      <div>
        <div className="flex items-center justify-between">
          <span className="font-snes text-[10px] text-[#d6d2e8]">Windowed HD</span>
          <span className="font-mono text-[10px] text-zinc-400">Auto</span>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1 rounded-[3px] bg-[#100e17] p-1 ring-1 ring-[#353147]">
          {WINDOWED_RESOLUTION_SPECS.map((spec) => {
            const isSelected = windowMode === 'windowed';
            return (
              <button
                key={spec.id}
                type="button"
                title={spec.label}
                onClick={() => handleSelectResolution(spec.id)}
                className={`cursor-pointer rounded-[2px] px-2 py-1.5 text-center font-mono text-[10.5px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                  isSelected
                    ? 'bg-[#5a4a9f] text-white shadow-[inset_1px_1px_0_rgba(255,255,255,0.28)]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {spec.shortLabel}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-zinc-400">
          Fills your browser window automatically at crisp native HD scale.
        </p>
      </div>

      <div className="my-3 border-t border-[#2c293d]" />

      {/* Integrated Graphics / GPU Rendering Pipeline */}
      <div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-snes text-[10px] text-[#d6d2e8]">
            <Cpu className="h-3.5 w-3.5 text-[#9b8fd6]" />
            <span>Graphics</span>
          </span>
          <span className="font-mono text-[10px] text-emerald-300">
            {resolvedGraphicsMode === 'integrated-hd' ? 'Integrated HD' : 'Ultra HD'}
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-[3px] bg-[#100e17] p-1 ring-1 ring-[#353147]">
          {(
            [
              ['auto', 'Auto'],
              ['integrated-hd', 'Integrated'],
              ['ultra-hd', 'Ultra HD'],
            ] as Array<[GraphicsProfile, string]>
          ).map(([profileId, label]) => (
            <button
              key={profileId}
              type="button"
              onClick={() => handleSelectProfile(profileId)}
              className={`cursor-pointer rounded-[2px] px-2 py-1.5 text-center text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                settings.graphicsProfile === profileId
                  ? 'bg-[#5a4a9f] text-white shadow-[inset_1px_1px_0_rgba(255,255,255,0.28)]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
          {resolvedGraphicsMode === 'integrated-hd'
            ? 'Low-overhead HD pipeline for integrated GPUs (Intel UHD/Iris, AMD Vega, Apple) — skips heavy blur passes for smooth audio.'
            : 'Full Ultra HD visual pipeline with soft SVG shadows, backdrop glass blur, and tube filament blend lighting.'}
        </p>
      </div>

      <div className="my-3 border-t border-[#2c293d]" />

      {/* HD Image Clarity */}
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 font-snes text-[10px] text-[#d6d2e8]">
          <Sparkles className="h-3.5 w-3.5 text-[#e6b82e]" />
          <span>Clarity</span>
        </span>
        <div className="inline-flex items-center gap-1 rounded-[3px] bg-[#100e17] p-0.5 ring-1 ring-[#353147]">
          {(
            [
              ['native', 'Standard'],
              ['crisp', 'Crisp HD+'],
            ] as Array<[HdSharpness, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => handleSelectSharpness(val)}
              className={`cursor-pointer rounded-[2px] px-2.5 py-1 text-[10.5px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                settings.hdSharpness === val
                  ? 'bg-[#5a4a9f] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Real Detected Graphics Adapter Metadata */}
      <div className="mt-3 border-t border-[#2c293d] pt-2.5 text-[10.5px] text-zinc-400">
        <div className="truncate font-medium text-zinc-300" title={gpuInfo.renderer}>
          {gpuInfo.shortName}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-zinc-500">
          <span>{gpuTierLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{gpuInfo.devicePixelRatio}× DPR</span>
        </div>
      </div>
    </div>
  );
};
