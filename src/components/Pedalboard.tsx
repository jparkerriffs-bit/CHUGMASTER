import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Pedalboard3D } from './pedalboard3d/Pedalboard3D';
import type { CameraPresetId } from './pedalboard3d/types';
export type { CameraPresetId };
import type {
  Amp4140Params,
  BossChorusParams,
  BossDelayParams,
  BossMt2Params,
  BossReverbParams,
  CMoneyParams,
  LewittLct240Params,
  Mxr109Params,
  PedalId,
  PhDoomParams,
  PhDoomTelemetry,
  ShureSm57Params,
  SlimeDParams,
  TunerSnapshot,
  VitaminDParams,
} from '../audio/types';
import {
  BossChorusPedal,
  BossDelayPedal,
  BossMt2Pedal,
  BossReverbPedal,
} from './BossPedal';
import { CMoneyPedal } from './CMoneyPedal';
import { Mxr109Pedal } from './Mxr109Pedal';
import { PH_DOOM_ASPECT, PhDoomPedal } from './PhDoomPedal';
import { VitaminDPedal } from './VitaminDPedal';
import {
  PedalboardOverCables,
  PedalboardUnderCables,
  type PlacedPedalGeometry,
} from './PedalboardCables';

export interface BoardSlot {
  row: 0 | 1;
  col: number;
}

export type { PedalId };

export const PEDALBOARD_COLS = 8;

interface PedalboardProps {
  cmoneyParams: CMoneyParams;
  mxr109Params: Mxr109Params;
  phDoomParams: PhDoomParams;
  phDoomTelemetry: PhDoomTelemetry;
  vitaminDParams: VitaminDParams;
  vitaminDEnv: number;
  vitaminDOverload: number;
  bossMt2Params: BossMt2Params;
  bossChorusParams: BossChorusParams;
  bossDelayParams: BossDelayParams;
  bossReverbParams: BossReverbParams;
  tunerSnapshot: TunerSnapshot;
  audioRunning: boolean;
  cmoneySlot: BoardSlot;
  mxr109Slot: BoardSlot;
  phDoomSlot: BoardSlot;
  vitaminDSlot: BoardSlot;
  bossMt2Slot: BoardSlot;
  bossChorusSlot: BoardSlot;
  bossDelaySlot: BoardSlot;
  bossReverbSlot: BoardSlot;
  onMovePedal: (pedal: PedalId, slot: BoardSlot) => void;
  onTogglePedalPlacement: (pedal: PedalId) => void;
  onChangeCMoneyParams: (next: Partial<CMoneyParams>) => void;
  onChangeMxr109Params: (next: Partial<Mxr109Params>) => void;
  onChangePhDoomParams: (next: Partial<PhDoomParams>) => void;
  onChangeVitaminDParams: (next: Partial<VitaminDParams>) => void;
  onChangeBossMt2Params: (next: Partial<BossMt2Params>) => void;
  onChangeBossChorusParams: (next: Partial<BossChorusParams>) => void;
  onChangeBossDelayParams: (next: Partial<BossDelayParams>) => void;
  onChangeBossReverbParams: (next: Partial<BossReverbParams>) => void;
  onTogglePhDoomMode: () => void;
  ampParams: Amp4140Params;
  slimeDParams: SlimeDParams;
  sm57Params: ShureSm57Params;
  lct440Params: ShureSm57Params;
  roomMicParams: LewittLct240Params;
  onChangeAmp: (next: Amp4140Params) => void;
  onChangeSlimeD: (next: Partial<SlimeDParams>) => void;
  onChangeSm57: (next: Partial<ShureSm57Params>) => void;
  onChangeLct440: (next: Partial<ShureSm57Params>) => void;
  onChangeRoomMic: (next: Partial<LewittLct240Params>) => void;
  onEqDetentClick?: () => void;
  hdExpanded?: boolean;
  fluidMode?: boolean;
  viewMode?: '3d' | '2d';
  cameraPreset?: CameraPresetId;
  cameraPresetTrigger?: number;
  onCameraPresetChange?: (preset: CameraPresetId) => void;
}

const COLS = PEDALBOARD_COLS;
const PEDAL_BASE_W = 320;
const PEDAL_BASE_H = 528;
const VITAMIND_BASE_W = 620;
const VITAMIND_BASE_H = 528;

// Exact measured pixel geometry of /assets/aistudio/image_56cc31f9.png (1152x864)
// Tight board bounding box with 4px anti-aliased edge margin: x=102..1048 (947px), y=206..658 (453px)
const BOARD_IMG_WIDTH_PCT = (1152 / 947) * 100; // 121.6473%
const BOARD_IMG_HEIGHT_PCT = (864 / 453) * 100; // 190.7285%
const BOARD_IMG_LEFT_PCT = -(102 / 947) * 100; // -10.7709%
const BOARD_IMG_TOP_PCT = -(206 / 453) * 100; // -45.4746%

// Inner usable rail span inside the graffiti aluminum frame (measured from alpha channel)
const INNER_LEFT_FRAC = 0.068;
const INNER_RIGHT_FRAC = 0.932;

// Exact vertical centers of Row 0 (across Rail 1 & Rail 2) and Row 1 (across Rail 3 & Rail 4)
const ROW_CENTER_Y_FRAC: Record<0 | 1, number> = {
  0: 0.228,
  1: 0.772,
};

const PEDAL_DISPLAY_NAMES: Record<PedalId, string> = {
  cmoney: 'CMONEY',
  mxr109: 'DIMED',
  phdoom: 'PH. DOOM',
  vitamind: 'VITAMIN D',
  bossmt2: 'CHUGINN',
  bosschorus: 'MISTRESS',
  bossdelay: 'DIGITAL DELAY',
  bossreverb: 'REVERB',
};

const PlacementSwitchTab: React.FC<{
  row: 0 | 1;
  pedalName: string;
  onToggle: () => void;
}> = ({ row, pedalName, onToggle }) => {
  const isFront = row === 0;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      title={
        isFront
          ? `Move ${pedalName} to After Amp (FX Loop)`
          : `Move ${pedalName} to In Front of Amp`
      }
      className={`absolute left-1/2 z-30 -translate-x-1/2 cursor-pointer rounded-[3px] border px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase whitespace-nowrap shadow-[0_4px_10px_rgba(0,0,0,0.85)] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
        isFront
          ? '-bottom-[23px] border-emerald-400/40 bg-[#0d1413]/92 text-emerald-300 hover:border-emerald-300 hover:bg-emerald-950/95'
          : '-top-[23px] border-amber-400/40 bg-[#17120c]/92 text-amber-300 hover:border-amber-300 hover:bg-amber-950/95'
      }`}
    >
      {isFront ? 'Pre-Amp ▾' : '▴ FX Loop'}
    </button>
  );
};

export const Pedalboard: React.FC<PedalboardProps> = ({
  cmoneyParams,
  mxr109Params,
  phDoomParams,
  phDoomTelemetry,
  vitaminDParams,
  vitaminDEnv,
  vitaminDOverload,
  bossMt2Params,
  bossChorusParams,
  bossDelayParams,
  bossReverbParams,
  tunerSnapshot,
  audioRunning,
  cmoneySlot,
  mxr109Slot,
  phDoomSlot,
  vitaminDSlot,
  bossMt2Slot,
  bossChorusSlot,
  bossDelaySlot,
  bossReverbSlot,
  onMovePedal,
  onTogglePedalPlacement,
  onChangeCMoneyParams,
  onChangeMxr109Params,
  onChangePhDoomParams,
  onChangeVitaminDParams,
  onChangeBossMt2Params,
  onChangeBossChorusParams,
  onChangeBossDelayParams,
  onChangeBossReverbParams,
  onTogglePhDoomMode,
  ampParams,
  slimeDParams,
  sm57Params,
  lct440Params,
  roomMicParams,
  onChangeAmp,
  onChangeSlimeD,
  onChangeSm57,
  onChangeLct440,
  onChangeRoomMic,
  onEqDetentClick,
  hdExpanded = false,
  fluidMode = true,
  viewMode = '3d',
  cameraPreset = 'studio',
  cameraPresetTrigger = 0,
  onCameraPresetChange,
}) => {
  const [selectedPedal, setSelectedPedal] = useState<PedalId>('phdoom');
  const [expandedPedal, setExpandedPedal] = useState<PedalId | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 1440, h: 820 });

  useEffect(() => {
    if (!expandedPedal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedPedal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedPedal]);

  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageBox({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Expanded wide touring 8-column graffiti pedalboard housing all 8 stompboxes + open routing slots
  const boardW = fluidMode || hdExpanded ? 1560 : 1360;
  const boardH = Math.round(boardW * 0.435);
  const pedalScale = fluidMode || hdExpanded ? 0.425 : 0.372;
  const pedalW = Math.round(PEDAL_BASE_W * pedalScale);
  const pedalH = Math.round(PEDAL_BASE_H * pedalScale);

  // Dual-slot sizing for Ph. DooM and wide Q-Tron+ Vitamin D: fill 2 consecutive slots cleanly
  const phDoomH = Math.round(pedalH * 1.03);
  const phDoomW = Math.round(phDoomH * PH_DOOM_ASPECT);
  const vitDW = Math.round(VITAMIND_BASE_W * pedalScale);
  const vitDH = Math.round(VITAMIND_BASE_H * pedalScale);

  const stagePadX = fluidMode ? 24 : 34;
  const stagePadTop = fluidMode ? 10 : 18;
  const stagePadBottom = fluidMode ? 32 : 56;

  const totalSceneW = boardW + stagePadX * 2;
  const totalSceneH = boardH + stagePadTop + stagePadBottom + 22;
  const maxFitScale = fluidMode ? 2.4 : 1.55;
  const fitScale = Math.max(
    0.4,
    Math.min(maxFitScale, (stageBox.w - 14) / totalSceneW, (stageBox.h - 10) / totalSceneH)
  );

  const innerLeftX = boardW * INNER_LEFT_FRAC;
  const innerSpanW = boardW * (INNER_RIGHT_FRAC - INNER_LEFT_FRAC);
  const slotW = innerSpanW / COLS;

  const getSlotCenter = (slot: BoardSlot, colSpan = 1) => ({
    cx: innerLeftX + (slot.col + colSpan * 0.5) * slotW,
    cy: boardH * ROW_CENTER_Y_FRAC[slot.row],
  });

  const placedPedals = useMemo<PlacedPedalGeometry[]>(() => {
    const buildGeom = (
      id: PedalId,
      slot: BoardSlot,
      jackOffsetRatioY: number,
      w = pedalW,
      h = pedalH,
      colSpan = 1
    ): PlacedPedalGeometry => {
      const { cx, cy } = getSlotCenter(slot, colSpan);
      const topY = cy - h / 2;
      const jackY = topY + h * jackOffsetRatioY;
      return {
        id,
        row: slot.row,
        col: slot.col,
        colSpan,
        cx,
        cy,
        width: w,
        height: h,
        leftJackX: cx - w / 2 - 4,
        leftJackY: jackY,
        rightJackX: cx + w / 2 + 4,
        rightJackY: jackY,
        topDcX: cx,
        topDcY: topY,
      };
    };

    return [
      buildGeom('cmoney', cmoneySlot, 256 / 528),
      buildGeom('mxr109', mxr109Slot, 240 / 528),
      buildGeom('phdoom', phDoomSlot, 0.54, phDoomW, phDoomH, 2),
      buildGeom('vitamind', vitaminDSlot, 248 / 528, vitDW, vitDH, 2),
      buildGeom('bossmt2', bossMt2Slot, 334 / 528),
      buildGeom('bosschorus', bossChorusSlot, 248 / 528, vitDW, vitDH, 2),
      buildGeom('bossdelay', bossDelaySlot, 248 / 528),
      buildGeom('bossreverb', bossReverbSlot, 248 / 528),
    ];
  }, [
    boardH,
    boardW,
    bossChorusSlot,
    bossDelaySlot,
    bossMt2Slot,
    bossReverbSlot,
    cmoneySlot,
    mxr109Slot,
    pedalH,
    pedalW,
    phDoomH,
    phDoomSlot,
    phDoomW,
    vitDH,
    vitDW,
    vitaminDSlot,
  ]);

  const isSameSlot = (a: BoardSlot, b: BoardSlot) => a.row === b.row && a.col === b.col;

  const isOccupiedByOther = (moving: PedalId, row: 0 | 1, col: number) =>
    (moving !== 'cmoney' && cmoneySlot.row === row && cmoneySlot.col === col) ||
    (moving !== 'mxr109' && mxr109Slot.row === row && mxr109Slot.col === col) ||
    (moving !== 'bossmt2' && bossMt2Slot.row === row && bossMt2Slot.col === col) ||
    (moving !== 'bosschorus' &&
      bossChorusSlot.row === row &&
      (bossChorusSlot.col === col || bossChorusSlot.col + 1 === col)) ||
    (moving !== 'bossdelay' && bossDelaySlot.row === row && bossDelaySlot.col === col) ||
    (moving !== 'bossreverb' && bossReverbSlot.row === row && bossReverbSlot.col === col) ||
    (moving !== 'phdoom' &&
      phDoomSlot.row === row &&
      (phDoomSlot.col === col || phDoomSlot.col + 1 === col)) ||
    (moving !== 'vitamind' &&
      vitaminDSlot.row === row &&
      (vitaminDSlot.col === col || vitaminDSlot.col + 1 === col));

  /** Resolve a valid 2-slot anchor {row, col} when moving a wide 2-slot pedal onto a clicked empty cell */
  const resolveTwoSlotTarget = (
    moving: 'phdoom' | 'vitamind' | 'bosschorus',
    clicked: BoardSlot
  ): BoardSlot | null => {
    const canPlaceAt = (col: number) =>
      col >= 0 &&
      col <= COLS - 2 &&
      !isOccupiedByOther(moving, clicked.row, col) &&
      !isOccupiedByOther(moving, clicked.row, col + 1);
    if (canPlaceAt(clicked.col)) return { row: clicked.row, col: clicked.col };
    if (canPlaceAt(clicked.col - 1)) return { row: clicked.row, col: clicked.col - 1 };
    return null;
  };

  const selectedLabel = PEDAL_DISPLAY_NAMES[selectedPedal];

  const expandedSingleScale = Math.min(
    1.08,
    Math.max(
      0.58,
      Math.min((stageBox.h - 130) / PEDAL_BASE_H, (stageBox.w - 64) / PEDAL_BASE_W)
    )
  );

  return (
    <div
      ref={stageContainerRef}
      className="pedalboard-studio-concrete relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
    >
      {viewMode === '3d' ? (
        <Pedalboard3D
          cmoneyParams={cmoneyParams}
          mxr109Params={mxr109Params}
          phDoomParams={phDoomParams}
          phDoomTelemetry={phDoomTelemetry}
          vitaminDParams={vitaminDParams}
          vitaminDEnv={vitaminDEnv}
          vitaminDOverload={vitaminDOverload}
          bossMt2Params={bossMt2Params}
          bossChorusParams={bossChorusParams}
          bossDelayParams={bossDelayParams}
          bossReverbParams={bossReverbParams}
          tunerSnapshot={tunerSnapshot}
          audioRunning={audioRunning}
          cmoneySlot={cmoneySlot}
          mxr109Slot={mxr109Slot}
          phDoomSlot={phDoomSlot}
          vitaminDSlot={vitaminDSlot}
          bossMt2Slot={bossMt2Slot}
          bossChorusSlot={bossChorusSlot}
          bossDelaySlot={bossDelaySlot}
          bossReverbSlot={bossReverbSlot}
          selectedPedal={selectedPedal}
          onSelectPedal={setSelectedPedal}
          onRequestExpand={setExpandedPedal}
          onMovePedal={onMovePedal}
          onTogglePedalPlacement={onTogglePedalPlacement}
          onChangeCMoneyParams={onChangeCMoneyParams}
          onChangeMxr109Params={onChangeMxr109Params}
          onChangePhDoomParams={onChangePhDoomParams}
          onChangeVitaminDParams={onChangeVitaminDParams}
          onChangeBossMt2Params={onChangeBossMt2Params}
          onChangeBossChorusParams={onChangeBossChorusParams}
          onChangeBossDelayParams={onChangeBossDelayParams}
          onChangeBossReverbParams={onChangeBossReverbParams}
          onTogglePhDoomMode={onTogglePhDoomMode}
          ampParams={ampParams}
          slimeDParams={slimeDParams}
          sm57Params={sm57Params}
          lct440Params={lct440Params}
          roomMicParams={roomMicParams}
          onChangeAmp={onChangeAmp}
          onChangeSlimeD={onChangeSlimeD}
          onChangeSm57={onChangeSm57}
          onChangeLct440={onChangeLct440}
          onChangeRoomMic={onChangeRoomMic}
          onEqDetentClick={onEqDetentClick}
          cameraPreset={cameraPreset}
          cameraPresetTrigger={cameraPresetTrigger}
          onCameraPresetChange={onCameraPresetChange}
        />
      ) : (
        <>
          {/* Studio Floor Rug ("Chuggo" Woven Metal Rug) seated directly beneath the Pedalboard */}
          <img
            src="/assets/aistudio/image_8511fde2_08c360b1.jpg"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center select-none"
          />

          {/* Overhead Studio Softbox Lighting & Grounding Rug Vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                'radial-gradient(ellipse 76% 72% at 50% 49%, rgba(4, 6, 12, 0.14) 0%, rgba(4, 6, 12, 0.34) 64%, rgba(2, 3, 6, 0.72) 100%)',
            }}
          />

      {/* Responsive Full-Viewport Auto-Fitted Pedalboard Scene */}
      <div
        style={{
          width: `${Math.round(totalSceneW * fitScale)}px`,
          height: `${Math.round(totalSceneH * fitScale)}px`,
        }}
        className="relative z-10 shrink-0"
      >
        <div
          style={{
            width: `${totalSceneW}px`,
            height: `${totalSceneH}px`,
            transform: `scale(${fitScale})`,
            transformOrigin: 'top left',
          }}
          className="flex flex-col items-center"
        >
          {/* Top Row Signal Chain Bar */}
          <div
            style={{ width: `${boardW}px` }}
            className="relative z-10 mb-0.5 flex items-center justify-between px-2 font-mono text-[11.5px] tracking-wider [text-shadow:0_1px_4px_rgba(0,0,0,0.95),0_0_10px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center gap-2 text-zinc-100">
              <span className="font-semibold text-emerald-300">Top Row · Pre-Amp</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span className="text-zinc-200">Guitar → Left-to-Right → Amp Input</span>
            </div>
            <div className="flex items-center gap-2 text-zinc-200">
              <span>Click any open rail slot to move</span>
              <span className="font-semibold text-white">{selectedLabel}</span>
            </div>
          </div>

          {/* Unified Studio Pedalboard Stage */}
          <div
            className="relative shrink-0 select-none"
            style={{
              width: `${boardW + stagePadX * 2}px`,
              height: `${boardH + stagePadTop + stagePadBottom}px`,
            }}
          >
            {/* Grounded ambient-occlusion contact shadow */}
            <div
              aria-hidden="true"
              style={{
                left: `${stagePadX + 10}px`,
                top: `${stagePadTop + 14}px`,
                width: `${boardW - 20}px`,
                height: `${boardH - 8}px`,
              }}
              className="gpu-heavy-blur pointer-events-none absolute z-[2] rounded-[16px] bg-black/55 blur-[18px]"
            />

            {/* Subtle 10% Opacity White Under-Chassis LED Strip Glow */}
            <svg
              aria-hidden="true"
              width={boardW + 44}
              height={boardH + 44}
              viewBox={`0 0 ${boardW + 44} ${boardH + 44}`}
              style={{
                left: `${stagePadX - 22}px`,
                top: `${stagePadTop - 22}px`,
                forcedColorAdjust: 'none',
              }}
              className="pointer-events-none absolute z-[3] overflow-visible"
            >
              <defs>
                <filter id="pb-white-led-underglow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="9" />
                </filter>
              </defs>
              <g opacity="0.10" filter="url(#pb-white-led-underglow)">
                <rect
                  x="24"
                  y="24"
                  width={boardW - 4}
                  height={boardH - 4}
                  rx="16"
                  fill="#ffffff"
                  stroke="#ffffff"
                  strokeWidth="12"
                />
              </g>
            </svg>

            {/* LAYER 1 (z-5): Under-rail isolated 9V DC power supply & concealed cross-row cables */}
            <PedalboardUnderCables
              boardW={boardW}
              boardH={boardH}
              stagePadX={stagePadX}
              stagePadTop={stagePadTop}
              stagePadBottom={stagePadBottom}
              pedals={placedPedals}
              audioRunning={audioRunning}
            />

            {/* LAYER 2 (z-10): Custom Wide Neon-Graffiti Eyeball Pedalboard Frame */}
            <div
              style={{
                left: `${stagePadX}px`,
                top: `${stagePadTop}px`,
                width: `${boardW}px`,
                height: `${boardH}px`,
              }}
              className="pointer-events-none absolute z-[10] overflow-hidden"
            >
              <img
                src="/assets/aistudio/image_56cc31f9.png"
                alt="Custom neon graffiti eyeball electric guitar pedalboard"
                referrerPolicy="no-referrer"
                draggable={false}
                style={{
                  width: `${BOARD_IMG_WIDTH_PCT}%`,
                  height: `${BOARD_IMG_HEIGHT_PCT}%`,
                  left: `${BOARD_IMG_LEFT_PCT}%`,
                  top: `${BOARD_IMG_TOP_PCT}%`,
                  filter:
                    'drop-shadow(0 22px 24px rgba(0, 0, 0, 0.82)) drop-shadow(0 6px 10px rgba(0, 0, 0, 0.72))',
                }}
                className="hd-stage-image absolute max-w-none select-none"
              />
            </div>

            {/* LAYER 3 (z-20): Interactive Pedal Chassis & Hover-Only Empty Rail Slots */}
            <div
              style={{
                left: `${stagePadX}px`,
                top: `${stagePadTop}px`,
                width: `${boardW}px`,
                height: `${boardH}px`,
              }}
              className="absolute z-[20]"
            >
              {([0, 1] as const).map((row) =>
                Array.from({ length: COLS }, (_, col) => {
                  const slot: BoardSlot = { row, col };
                  const { cx, cy } = getSlotCenter(slot);

                  if (isSameSlot(cmoneySlot, slot)) {
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('cmoney')}
                        style={{
                          left: `${cx}px`,
                          top: `${cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${pedalW}px`,
                            height: `${pedalH}px`,
                            transform: 'translate(9px, 14px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[10px] bg-black/75 blur-[9px]"
                        />
                        <CMoneyPedal
                          params={cmoneyParams}
                          tuner={tunerSnapshot}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeCMoneyParams}
                          scale={pedalScale}
                          selected={selectedPedal === 'cmoney'}
                          onRequestExpand={() => setExpandedPedal('cmoney')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="CMoney Tuner"
                          onToggle={() => onTogglePedalPlacement('cmoney')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(mxr109Slot, slot)) {
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('mxr109')}
                        style={{
                          left: `${cx}px`,
                          top: `${cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${pedalW}px`,
                            height: `${pedalH}px`,
                            transform: 'translate(9px, 14px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[10px] bg-black/75 blur-[9px]"
                        />
                        <Mxr109Pedal
                          params={mxr109Params}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeMxr109Params}
                          onDetentClick={onEqDetentClick}
                          scale={pedalScale}
                          selected={selectedPedal === 'mxr109'}
                          onRequestExpand={() => setExpandedPedal('mxr109')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="DimeD"
                          onToggle={() => onTogglePedalPlacement('mxr109')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(phDoomSlot, slot)) {
                    const phCenter = getSlotCenter(phDoomSlot, 2);
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('phdoom')}
                        style={{
                          left: `${phCenter.cx}px`,
                          top: `${phCenter.cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${phDoomW}px`,
                            height: `${phDoomH}px`,
                            transform: 'translate(10px, 15px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[14px] bg-black/78 blur-[10px]"
                        />
                        <PhDoomPedal
                          params={phDoomParams}
                          telemetry={phDoomTelemetry}
                          audioRunning={audioRunning}
                          width={phDoomW}
                          selected={selectedPedal === 'phdoom'}
                          onChangeParams={onChangePhDoomParams}
                          onToggleMode={onTogglePhDoomMode}
                          onDetentClick={onEqDetentClick}
                          onRequestExpand={() => setExpandedPedal('phdoom')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="Ph. DooM Harmonizer"
                          onToggle={() => onTogglePedalPlacement('phdoom')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(vitaminDSlot, slot)) {
                    const vitCenter = getSlotCenter(vitaminDSlot, 2);
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('vitamind')}
                        style={{
                          left: `${vitCenter.cx}px`,
                          top: `${vitCenter.cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${vitDW}px`,
                            height: `${vitDH}px`,
                            transform: 'translate(10px, 15px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[14px] bg-black/78 blur-[10px]"
                        />
                        <VitaminDPedal
                          params={vitaminDParams}
                          envelopeLevel={vitaminDEnv}
                          overloadLevel={vitaminDOverload}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeVitaminDParams}
                          onDetentClick={onEqDetentClick}
                          scale={pedalScale}
                          selected={selectedPedal === 'vitamind'}
                          onRequestExpand={() => setExpandedPedal('vitamind')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="Vitamin D Q-Envelope Filter"
                          onToggle={() => onTogglePedalPlacement('vitamind')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(bossMt2Slot, slot)) {
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('bossmt2')}
                        style={{
                          left: `${cx}px`,
                          top: `${cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${pedalW}px`,
                            height: `${pedalH}px`,
                            transform: 'translate(9px, 14px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[12px] bg-black/78 blur-[9px]"
                        />
                        <BossMt2Pedal
                          params={bossMt2Params}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeBossMt2Params}
                          onDetentClick={onEqDetentClick}
                          scale={pedalScale}
                          selected={selectedPedal === 'bossmt2'}
                          onRequestExpand={() => setExpandedPedal('bossmt2')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="Chuginn"
                          onToggle={() => onTogglePedalPlacement('bossmt2')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(bossChorusSlot, slot)) {
                    const mistressCenter = getSlotCenter(bossChorusSlot, 2);
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('bosschorus')}
                        style={{
                          left: `${mistressCenter.cx}px`,
                          top: `${mistressCenter.cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${vitDW}px`,
                            height: `${vitDH}px`,
                            transform: 'translate(10px, 15px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[14px] bg-black/78 blur-[10px]"
                        />
                        <BossChorusPedal
                          params={bossChorusParams}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeBossChorusParams}
                          onDetentClick={onEqDetentClick}
                          scale={pedalScale}
                          selected={selectedPedal === 'bosschorus'}
                          onRequestExpand={() => setExpandedPedal('bosschorus')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="MistresS"
                          onToggle={() => onTogglePedalPlacement('bosschorus')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(bossDelaySlot, slot)) {
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('bossdelay')}
                        style={{
                          left: `${cx}px`,
                          top: `${cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${pedalW}px`,
                            height: `${pedalH}px`,
                            transform: 'translate(9px, 14px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[12px] bg-black/78 blur-[9px]"
                        />
                        <BossDelayPedal
                          params={bossDelayParams}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeBossDelayParams}
                          onDetentClick={onEqDetentClick}
                          scale={pedalScale}
                          selected={selectedPedal === 'bossdelay'}
                          onRequestExpand={() => setExpandedPedal('bossdelay')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="Digital Delay"
                          onToggle={() => onTogglePedalPlacement('bossdelay')}
                        />
                      </div>
                    );
                  }

                  if (isSameSlot(bossReverbSlot, slot)) {
                    return (
                      <div
                        key={`${row}-${col}`}
                        onPointerDown={() => setSelectedPedal('bossreverb')}
                        style={{
                          left: `${cx}px`,
                          top: `${cy}px`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className="absolute flex items-center justify-center"
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${pedalW}px`,
                            height: `${pedalH}px`,
                            transform: 'translate(9px, 14px)',
                          }}
                          className="gpu-heavy-blur pointer-events-none absolute rounded-[12px] bg-black/78 blur-[9px]"
                        />
                        <BossReverbPedal
                          params={bossReverbParams}
                          audioRunning={audioRunning}
                          onChangeParams={onChangeBossReverbParams}
                          onDetentClick={onEqDetentClick}
                          scale={pedalScale}
                          selected={selectedPedal === 'bossreverb'}
                          onRequestExpand={() => setExpandedPedal('bossreverb')}
                        />
                        <PlacementSwitchTab
                          row={row}
                          pedalName="Reverb"
                          onToggle={() => onTogglePedalPlacement('bossreverb')}
                        />
                      </div>
                    );
                  }

                  // Second slot occupied by any 2-slot-wide pedal (Ph. DooM, Vitamin D, or Stereo Electric Mistress)
                  if (
                    (phDoomSlot.row === row && phDoomSlot.col + 1 === col) ||
                    (vitaminDSlot.row === row && vitaminDSlot.col + 1 === col) ||
                    (bossChorusSlot.row === row && bossChorusSlot.col + 1 === col)
                  ) {
                    return null;
                  }

                  const moveTarget =
                    selectedPedal === 'phdoom' ||
                    selectedPedal === 'vitamind' ||
                    selectedPedal === 'bosschorus'
                      ? resolveTwoSlotTarget(selectedPedal, slot)
                      : slot;
                  const canMoveHere = moveTarget !== null;

                  return (
                    <button
                      key={`${row}-${col}`}
                      type="button"
                      disabled={!canMoveHere}
                      onClick={() => {
                        if (moveTarget) onMovePedal(selectedPedal, moveTarget);
                      }}
                      aria-label={
                        canMoveHere
                          ? `Move ${selectedLabel} to ${row === 0 ? 'Pre-Amp Top Row' : 'FX Loop Bottom Row'}, slot ${col + 1}`
                          : `Slot ${col + 1} needs two adjacent open slots for ${selectedLabel}`
                      }
                      style={{
                        left: `${cx}px`,
                        top: `${cy}px`,
                        width: `${pedalW}px`,
                        height: `${pedalH}px`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`group absolute flex items-center justify-center rounded-[10px] border border-transparent transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        canMoveHere
                          ? 'cursor-pointer hover:border-white/30 hover:bg-black/35'
                          : 'cursor-not-allowed opacity-40'
                      }`}
                    >
                      <span className="pointer-events-none rounded bg-black/75 px-2 py-1 font-mono text-[9.5px] font-semibold tracking-wider text-zinc-200 opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100">
                        {canMoveHere ? `PLACE ${selectedLabel}` : 'NEEDS 2 SLOTS'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* LAYER 4 (z-25): Chrome Right-Angle 1/4" TS Plugs, Top 9V DC Plugs, U-Loops & Coiled Guitar Output Cable */}
            <PedalboardOverCables
              boardW={boardW}
              boardH={boardH}
              stagePadX={stagePadX}
              stagePadTop={stagePadTop}
              stagePadBottom={stagePadBottom}
              pedals={placedPedals}
              audioRunning={audioRunning}
            />

            {/* Bottom Row Signal Chain Label */}
            <div
              style={{
                left: `${stagePadX + 8}px`,
                top: `${stagePadTop + boardH + 10}px`,
              }}
              className="pointer-events-none absolute z-[26] flex items-center gap-2 font-mono text-[11.5px] tracking-wider [text-shadow:0_1px_4px_rgba(0,0,0,0.95),0_0_10px_rgba(0,0,0,0.85)]"
            >
              <span className="font-semibold text-amber-300">Bottom Row · FX Loop</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span className="text-zinc-200">Amp Send → Left-to-Right → Cabinet</span>
            </div>
          </div>
        </div>
      </div>
        </>
      )}

      {/* Full-Size Interactive Studio Close-Up Modal for Any Pedal */}
      {expandedPedal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${PEDAL_DISPLAY_NAMES[expandedPedal]} Close-Up`}
          onClick={() => setExpandedPedal(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/88 px-4 py-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-col items-center"
          >
            <div className="mb-3 flex w-full min-w-[300px] items-center justify-between gap-4 px-1">
              <div className="flex items-center gap-2.5 font-mono text-xs tracking-wider text-zinc-300">
                {expandedPedal === 'cmoney' && (
                  <>
                    <span className="font-bold text-emerald-300">CMoney Tuner</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {cmoneyParams.bypassed
                        ? 'Bypassed'
                        : cmoneyParams.muted
                          ? `Active · Silent Mute · A4=${cmoneyParams.referenceHz}Hz`
                          : `Active · Signal Thru · A4=${cmoneyParams.referenceHz}Hz`}
                    </span>
                  </>
                )}
                {expandedPedal === 'mxr109' && (
                  <>
                    <span className="font-bold text-lime-300">DimeD 6-Band EQ</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>{mxr109Params.bypassed ? 'Bypassed' : 'Active'}</span>
                  </>
                )}
                {expandedPedal === 'vitamind' && (
                  <>
                    <span className="font-bold text-amber-300">Vitamin D Q-Envelope Filter</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {vitaminDParams.bypassed
                        ? 'Bypassed'
                        : `${vitaminDParams.band.toUpperCase()} · ${vitaminDParams.response.toUpperCase()} · ${vitaminDParams.range.toUpperCase()} · ${vitaminDParams.direction.toUpperCase()}${vitaminDParams.boost ? ' · BOOST' : ''}`}
                    </span>
                  </>
                )}
                {expandedPedal === 'phdoom' && (
                  <>
                    <span className="font-bold text-cyan-300">Ph. DooM</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {phDoomParams.testRiffMode
                        ? `Built-In ${phDoomParams.keyRoot} ${phDoomParams.keyQuality === 'major' ? 'Major' : phDoomParams.scaleMode === 'harmonic' ? 'Harmonic Minor' : 'Natural Minor'} Riff`
                        : 'Live Guitar / Rig Input'}
                    </span>
                  </>
                )}
                {expandedPedal === 'bossmt2' && (
                  <>
                    <span className="font-bold text-sky-300">Chuginn</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {bossMt2Params.bypassed
                        ? 'Bypassed'
                        : `Active · Gain ${Math.round(bossMt2Params.dist * 100)}% · Volume ${Math.round(bossMt2Params.level * 100)}%`}
                    </span>
                  </>
                )}
                {expandedPedal === 'bosschorus' && (
                  <>
                    <span className="font-bold text-cyan-300">
                      MistresS
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {bossChorusParams.bypassed
                        ? 'Bypassed'
                        : bossChorusParams.rate < 0.04
                          ? 'Active · Filter Matrix'
                          : 'Active · Flanger / Chorus'}
                    </span>
                  </>
                )}
                {expandedPedal === 'bossdelay' && (
                  <>
                    <span className="font-bold text-blue-300">Digital Delay</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {bossDelayParams.bypassed
                        ? 'Bypassed'
                        : `Active · ${Math.round(40 * Math.pow(800 / 40, bossDelayParams.time))} ms`}
                    </span>
                  </>
                )}
                {expandedPedal === 'bossreverb' && (
                  <>
                    <span className="font-bold text-slate-200">Reverb</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>
                      {bossReverbParams.bypassed
                        ? 'Bypassed'
                        : `Active · ${(0.7 + Math.pow(bossReverbParams.time, 1.35) * 6.8).toFixed(1)} s`}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {expandedPedal === 'mxr109' && (
                  <button
                    type="button"
                    onClick={() => {
                      onEqDetentClick?.();
                      onChangeMxr109Params({
                        band100: 0,
                        band200: 0,
                        band400: 0,
                        band800: 0,
                        band1k6: 0,
                        band3k2: 0,
                      });
                    }}
                    className="cursor-pointer rounded border border-lime-500/40 bg-zinc-900/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-lime-200 transition-colors hover:border-lime-400 hover:bg-lime-950/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
                  >
                    Flat 0 dB
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedPedal(null)}
                  aria-label="Close pedal close-up"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-zinc-200 transition-colors hover:border-cyan-400/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Board View</span>
                </button>
              </div>
            </div>

            {expandedPedal === 'cmoney' && (
              <CMoneyPedal
                params={cmoneyParams}
                tuner={tunerSnapshot}
                audioRunning={audioRunning}
                onChangeParams={onChangeCMoneyParams}
                scale={expandedSingleScale}
                expandedView
              />
            )}

            {expandedPedal === 'mxr109' && (
              <Mxr109Pedal
                params={mxr109Params}
                audioRunning={audioRunning}
                onChangeParams={onChangeMxr109Params}
                onDetentClick={onEqDetentClick}
                scale={expandedSingleScale}
                expandedView
              />
            )}

            {expandedPedal === 'vitamind' && (
              <VitaminDPedal
                params={vitaminDParams}
                envelopeLevel={vitaminDEnv}
                overloadLevel={vitaminDOverload}
                audioRunning={audioRunning}
                onChangeParams={onChangeVitaminDParams}
                onDetentClick={onEqDetentClick}
                scale={Math.min(
                  1.04,
                  Math.max(
                    0.52,
                    Math.min(
                      (stageBox.h - 130) / VITAMIND_BASE_H,
                      (stageBox.w - 64) / VITAMIND_BASE_W
                    )
                  )
                )}
                expandedView
              />
            )}

            {expandedPedal === 'phdoom' && (
              <PhDoomPedal
                params={phDoomParams}
                telemetry={phDoomTelemetry}
                audioRunning={audioRunning}
                width={Math.min(
                  620,
                  Math.max(
                    320,
                    Math.round(Math.min(stageBox.w - 48, (stageBox.h - 110) * PH_DOOM_ASPECT))
                  )
                )}
                expandedView
                onChangeParams={onChangePhDoomParams}
                onToggleMode={onTogglePhDoomMode}
                onDetentClick={onEqDetentClick}
              />
            )}

            {expandedPedal === 'bossmt2' && (
              <BossMt2Pedal
                params={bossMt2Params}
                audioRunning={audioRunning}
                onChangeParams={onChangeBossMt2Params}
                onDetentClick={onEqDetentClick}
                scale={expandedSingleScale}
                expandedView
              />
            )}

            {expandedPedal === 'bosschorus' && (
              <BossChorusPedal
                params={bossChorusParams}
                audioRunning={audioRunning}
                onChangeParams={onChangeBossChorusParams}
                onDetentClick={onEqDetentClick}
                scale={Math.min(
                  1.04,
                  Math.max(
                    0.52,
                    Math.min(
                      (stageBox.h - 130) / VITAMIND_BASE_H,
                      (stageBox.w - 64) / VITAMIND_BASE_W
                    )
                  )
                )}
                expandedView
              />
            )}

            {expandedPedal === 'bossdelay' && (
              <BossDelayPedal
                params={bossDelayParams}
                audioRunning={audioRunning}
                onChangeParams={onChangeBossDelayParams}
                onDetentClick={onEqDetentClick}
                scale={expandedSingleScale}
                expandedView
              />
            )}

            {expandedPedal === 'bossreverb' && (
              <BossReverbPedal
                params={bossReverbParams}
                audioRunning={audioRunning}
                onChangeParams={onChangeBossReverbParams}
                onDetentClick={onEqDetentClick}
                scale={expandedSingleScale}
                expandedView
              />
            )}

            <p className="mt-3 font-mono text-[11px] tracking-wide text-zinc-400">
              {expandedPedal === 'cmoney'
                ? 'Click MUTE/THRU or A4 calibration on the OLED · Stomp footswitch to toggle tuner'
                : expandedPedal === 'mxr109'
                  ? 'Drag or scroll any band (±12 dB) · Double-click a slider to zero · Click lower pad to bypass'
                  : expandedPedal === 'vitamind'
                    ? 'Drag GAIN, PEAK, or OUT · Click MODE selector · Flip RESPONSE/RANGE/BOOST toggles · Stomp footswitch'
                    : expandedPedal === 'phdoom'
                      ? 'Choose C–B key · Flip MAJ/MIN, NAT/HARM & +3RD/-6TH toggles · Press MODE (Blue LED) for test riff'
                      : expandedPedal === 'bossmt2'
                        ? 'Dial VOLUME and GAIN · Double-click any knob to reset · Stomp footswitch to engage'
                        : expandedPedal === 'bosschorus'
                          ? 'Dial RATE (turn down or click FILTER MATRIX to freeze comb), FLANGER DEPTH & CHORUS DEPTH · Stomp footswitch'
                          : expandedPedal === 'bossdelay'
                            ? 'Dial LEVEL and TIME (40–800 ms) · Double-click any knob to reset · Stomp footswitch to engage'
                            : 'Dial LEVEL and TIME · Double-click any knob to reset · Stomp footswitch to engage'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
