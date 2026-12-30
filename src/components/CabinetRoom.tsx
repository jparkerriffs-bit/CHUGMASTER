import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CAB_SPEAKER_BY_ID, CAB_X_PATTERN_SPEAKERS } from '../audio/cabXPattern';
import type {
  Amp4140Params,
  LewittLct240Params,
  ShureSm57Params,
} from '../audio/types';
import paddedIsoStudioRoom from '../assets/images/padded_iso_studio_room_1798403248726.jpg';
import cabinetOnlyFront from '../assets/images/cabinet_only_front.png';
import ampHeadOnlyFront from '../assets/images/amp_head_only_front.png';

interface CabinetRoomProps {
  ampParams: Amp4140Params;
  sm57Params: ShureSm57Params;
  lct440Params: ShureSm57Params;
  roomMicParams: LewittLct240Params;
  audioRunning: boolean;
  onChangeAmp: (next: Amp4140Params) => void;
  onChangeSm57: (next: Partial<ShureSm57Params>) => void;
  onChangeLct440: (next: Partial<ShureSm57Params>) => void;
  onChangeRoomMic: (next: Partial<LewittLct240Params>) => void;
  integratedGpuMode?: boolean;
  fluidMode?: boolean;
}

type ActiveMicTab = 'sm57' | 'lct440' | 'lct240';

interface StageBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Unified 16:9 studio stage coordinate space — every stand, boom clutch, mic body,
// floor mark, and baffle speaker shares these exact 1000 x 560 units so zero drift is possible.
const STAGE_W = 1000;
const STAGE_H = 560;
const STAGE_ASPECT = STAGE_W / STAGE_H;

// Perspective room geometry after closer-up framing of padded_iso_studio_room_1798403248726.jpg
const FLOOR_BACK_Y = 442;
const FLOOR_FRONT_Y = STAGE_H;
const FLOOR_BACK_HALF_W = 185;
const FLOOR_FRONT_HALF_W = 330;

// 4x12 Grim Reaper cabinet planted on studio floor inside the dark padded back wall
const CAB = {
  x: 358,
  y: 158,
  w: 284,
  h: 288,
  casterBottomY: 458,
};

// Matching Expanded-Mesh Tube Amplifier Head sitting squarely on top of the 4x12 cabinet
// (Cropped cleanly from amp_head_clean_ch1_cutout.png: 1314 x 440 at origin 34, 48)
const HEAD = {
  x: 360,
  y: 66,
  w: 280,
  h: 94,
};

// Map percentage coordinates from AmpHead4140 (1376 x 768 source) directly onto HEAD in SVG space
const headPctToX = (pctX: number) => HEAD.x + (((pctX / 100) * 1376 - 34) / 1314) * HEAD.w;
const headPctToY = (pctY: number) => HEAD.y + (((pctY / 100) * 768 - 48) / 440) * HEAD.h;

const HEAD_TUBE_GLOW_XS = [21.5, 36.2, 46.5, 57.5, 76.8] as const;
const HEAD_SHEEN_KNOB_XS = [24.63, 31.91, 39.27, 46.64] as const;
const HEAD_FIRE_KNOB_XS = [54.01, 61.51, 68.89, 76.3, 83.52] as const;
const HEAD_SHEEN_KEYS = ['low', 'mid', 'high', 'volume'] as const;
const HEAD_FIRE_KEYS = ['gain', 'low', 'mid', 'high', 'volume'] as const;

// Exact inner white-piping 4x12 baffle bounds inside cabinet_only_front.png (520 x 540)
const BAFFLE = {
  x: CAB.x + CAB.w * 0.048,
  y: CAB.y + CAB.h * 0.052,
  w: CAB.w * 0.904,
  h: CAB.h * 0.904,
};

// Dedicated 12" speaker cone constraint for each close mic (normalized baffle units)
// Visual speaker circle radius is 0.205 of baffle width; clamping capsule center within 0.182
// keeps the entire mic head cleanly inside its speaker's 12" cone diameter.
const SPEAKER_CONE_VISUAL_R = 0.205;
const SPEAKER_MIC_MAX_R = 0.182;

const SM57_SPEAKER = CAB_SPEAKER_BY_ID.tl; // Top-Left Celestion Vintage 30 (0.26, 0.26)
const LCT440_SPEAKER = CAB_SPEAKER_BY_ID.tr; // Top-Right Randall Jaguar CFH (0.74, 0.26)

// Movable LCT 240 PRO floor travel range (2.0 ft near cab -> 10.0 ft foreground with full tripod visible)
const ROOM_FLOOR_MIN_Y = 466;
const ROOM_FLOOR_MAX_Y = 538;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Lock a close mic strictly inside its assigned 12" speaker circle and compute exact normalized radial axis (0=cap .. 1=edge) */
function clampInsideSpeakerCircle(
  posX: number,
  posY: number,
  centerX: number,
  centerY: number
): { posX: number; posY: number; axis: number } {
  const dx = posX - centerX;
  const dy = posY - centerY;
  const dist = Math.hypot(dx, dy);
  let nx = posX;
  let ny = posY;
  let clampedDist = dist;
  if (dist > SPEAKER_MIC_MAX_R && dist > 1e-6) {
    const scale = SPEAKER_MIC_MAX_R / dist;
    nx = centerX + dx * scale;
    ny = centerY + dy * scale;
    clampedDist = SPEAKER_MIC_MAX_R;
  }
  return {
    posX: Math.round(nx * 1000) / 1000,
    posY: Math.round(ny * 1000) / 1000,
    axis: Math.round(clamp(clampedDist / SPEAKER_MIC_MAX_R, 0, 1) * 100) / 100,
  };
}

function formatInchesFromNorm(dist: number): string {
  const inches = 0.5 + clamp(dist, 0, 1) * 5.5;
  return `${inches.toFixed(1)}"`;
}

function formatHeightLabel(posY: number): string {
  if (posY <= 0.24) return 'Overhead';
  if (posY <= 0.44) return 'Cab Top';
  if (posY <= 0.66) return 'Mid Baffle';
  return 'Low Floor';
}

function distFtToNorm(distanceFt: number): number {
  return clamp((distanceFt - 2) / 22, 0, 1);
}

function normToDistFt(t: number): number {
  return Math.round((2 + clamp(t, 0, 1) * 22) * 10) / 10;
}

/** Exact half-width of the dark studio floor between the left/right padded walls at a given stage Y */
function floorHalfWidthAtY(y: number): number {
  const t = clamp((y - FLOOR_BACK_Y) / (FLOOR_FRONT_Y - FLOOR_BACK_Y), 0, 1);
  return FLOOR_BACK_HALF_W + t * (FLOOR_FRONT_HALF_W - FLOOR_BACK_HALF_W);
}

/** Map distanceFt (2..24 ft) to perspective floor Y */
function distFtToFloorY(distanceFt: number): number {
  const t = distFtToNorm(distanceFt);
  const zT = Math.pow(t, 0.88);
  return ROOM_FLOOR_MIN_Y + zT * (ROOM_FLOOR_MAX_Y - ROOM_FLOOR_MIN_Y);
}

/** Inverse map from floor Y back to distanceFt (2..24 ft) */
function floorYToDistFt(floorY: number): number {
  const zT = clamp((floorY - ROOM_FLOOR_MIN_Y) / (ROOM_FLOOR_MAX_Y - ROOM_FLOOR_MIN_Y), 0, 1);
  const t = Math.pow(zT, 1 / 0.88);
  return normToDistFt(t);
}

/** Draw a crisp, non-clipping SVG mic tag centered at (cx, cy) */
const SvgMicTag: React.FC<{
  cx: number;
  cy: number;
  label: string;
  accent: string;
  selected: boolean;
  enabled: boolean;
}> = ({ cx, cy, label, accent, selected, enabled }) => {
  const width = Math.max(76, label.length * 6.4 + 16);
  const safeX = clamp(cx, width * 0.5 + 10, STAGE_W - width * 0.5 - 10);
  const safeY = clamp(cy, 18, STAGE_H - 18);
  return (
    <g
      transform={`translate(${safeX}, ${safeY})`}
      className="pointer-events-none"
      opacity={enabled ? 1 : 0.55}
    >
      <rect
        x={-width / 2}
        y={-10.5}
        width={width}
        height={19}
        rx={4}
        fill="rgba(7, 9, 14, 0.9)"
        stroke={selected ? accent : 'rgba(113, 113, 122, 0.65)'}
        strokeWidth={selected ? 1.25 : 0.85}
      />
      <text
        x={0}
        y={2.5}
        textAnchor="middle"
        fill={selected ? accent : '#e4e4e7'}
        fontSize="10"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fontWeight="700"
        letterSpacing="0.45"
      >
        {label}
      </text>
    </g>
  );
};

/** Custom crisp dark-studio horizontal fader (avoids ugly default browser range styling) */
const EngineerFader: React.FC<{
  label: string;
  valueText: string;
  value: number; // 0..1
  accentHex: string;
  onChange: (nextNorm: number) => void;
}> = ({ label, valueText, value, accentHex, onChange }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const pct = clamp(value, 0, 1) * 100;

  const updateFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    onChange(clamp((clientX - rect.left) / rect.width, 0, 1));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateFromClientX(e.clientX);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-zinc-300">{label}</span>
        <span className="font-mono tabular-nums text-zinc-200">{valueText}</span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(clamp(value + 0.04, 0, 1));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(clamp(value - 0.04, 0, 1));
          }
        }}
        className="relative flex h-5 cursor-ew-resize touch-none items-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400"
        style={{ forcedColorAdjust: 'none' }}
      >
        <svg
          viewBox="0 0 200 18"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none h-4 w-full overflow-visible"
          style={{ forcedColorAdjust: 'none' }}
        >
          <rect x="0" y="6.5" width="200" height="5" rx="2.5" fill="#232631" stroke="#3b4052" strokeWidth="0.8" />
          <rect x="0" y="6.5" width={Math.max(0, Math.min(200, pct * 2))} height="5" rx="2.5" fill={accentHex} />
          <circle cx={Math.max(7, Math.min(193, pct * 2))} cy="9" r="6.8" fill={accentHex} opacity="0.28" />
          <circle
            cx={Math.max(7, Math.min(193, pct * 2))}
            cy="9"
            r="5.2"
            fill="#0a0c12"
            stroke="#e4e4e7"
            strokeWidth="1.6"
          />
          <circle cx={Math.max(7, Math.min(193, pct * 2))} cy="9" r="2" fill={accentHex} />
        </svg>
      </div>
    </div>
  );
};

export const CabinetRoom: React.FC<CabinetRoomProps> = ({
  ampParams,
  sm57Params,
  lct440Params,
  roomMicParams,
  onChangeAmp,
  onChangeSm57,
  onChangeLct440,
  onChangeRoomMic,
}) => {
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const stageSvgRef = useRef<SVGSVGElement>(null);

  const [stageBox, setStageBox] = useState<StageBox | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveMicTab>('sm57');
  const [draggingMic, setDraggingMic] = useState<ActiveMicTab | null>(null);

  // Lateral position (-1 left aisle .. +1 right aisle) for the movable LCT 240 PRO tripod on the floor.
  // Defaults cleanly in the right foreground lane so the Grim Reaper cab + close mics stay completely clear.
  const [roomLateral, setRoomLateral] = useState<number>(0.54);
  const roomDragModeRef = useRef<'floor' | 'height'>('floor');
  const roomDragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // Fit the full-bleed 16:9 padded studio room stage across the entire viewport with zero sidebar
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;

    const updateBox = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;

      const availW = Math.max(280, cw);
      const availH = Math.max(180, ch);

      let width: number;
      let height: number;
      if (availW / availH > STAGE_ASPECT) {
        height = availH;
        width = height * STAGE_ASPECT;
      } else {
        width = availW;
        height = width / STAGE_ASPECT;
      }

      setStageBox({
        left: (cw - width) * 0.5,
        top: (ch - height) * 0.5,
        width,
        height,
      });
    };

    updateBox();
    const observer = new ResizeObserver(updateBox);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** Convert client pointer (px) into exact unified 1000 x 560 SVG stage coordinates */
  const clientToStage = useCallback((clientX: number, clientY: number) => {
    const rect = stageSvgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * STAGE_W,
      y: ((clientY - rect.top) / rect.height) * STAGE_H,
    };
  }, []);

  // Drag SM57 strictly inside the TL Celestion V30 speaker cone, or LCT 440 strictly inside the TR Randall Jaguar speaker cone
  const updateCloseMicFromPointer = useCallback(
    (micId: 'sm57' | 'lct440', clientX: number, clientY: number) => {
      const pt = clientToStage(clientX, clientY);
      if (!pt) return;

      const rawX = (pt.x - BAFFLE.x) / BAFFLE.w;
      const rawY = (pt.y - BAFFLE.y) / BAFFLE.h;
      const targetSpeaker = micId === 'sm57' ? SM57_SPEAKER : LCT440_SPEAKER;
      const clamped = clampInsideSpeakerCircle(rawX, rawY, targetSpeaker.x, targetSpeaker.y);

      const patch: Partial<ShureSm57Params> = {
        posX: clamped.posX,
        posY: clamped.posY,
        axis: clamped.axis,
      };
      if (micId === 'sm57') {
        onChangeSm57(patch);
      } else {
        onChangeLct440(patch);
      }
    },
    [clientToStage, onChangeLct440, onChangeSm57]
  );

  // Drag LCT 240 PRO:
  // - Capsule/boom ('height'): telescope stand height up past the top of the 4x12 cab <-> low floor (+ lateral)
  // - Tripod base/pole ('floor'): slide across 3D perspective floor from 2 ft to 10 ft (+ lateral)
  const updateRoomMicFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const pt = clientToStage(clientX, clientY);
      if (!pt) return;

      if (roomDragModeRef.current === 'height') {
        const curFloorY = distFtToFloorY(roomMicParams.distanceFt);
        const curDepthZ = clamp(
          (curFloorY - ROOM_FLOOR_MIN_Y) / (ROOM_FLOOR_MAX_Y - ROOM_FLOOR_MIN_Y),
          0,
          1
        );
        const curScale = 0.8 + curDepthZ * 0.34;
        const lowHeadY = curFloorY - 96 * curScale;
        const highHeadY = 82 - curDepthZ * 12;
        const targetHeadY = clamp(pt.y + roomDragOffsetRef.current.dy, highHeadY, lowHeadY);
        const heightNorm = clamp(
          (lowHeadY - targetHeadY) / Math.max(1, lowHeadY - highHeadY),
          0,
          1
        );
        const nextPosY = clamp(0.85 - heightNorm * 0.7, 0.15, 0.85);

        const targetPoleX = pt.x + roomDragOffsetRef.current.dx;
        const halfW = floorHalfWidthAtY(curFloorY) * 0.72;
        const nextLateral = clamp((targetPoleX - 500) / Math.max(40, halfW), -0.92, 0.92);

        setRoomLateral(nextLateral);
        onChangeRoomMic({
          posY: Math.round(nextPosY * 1000) / 1000,
        });
        return;
      }

      const targetFloorX = pt.x + roomDragOffsetRef.current.dx;
      const targetFloorY = clamp(
        pt.y + roomDragOffsetRef.current.dy,
        ROOM_FLOOR_MIN_Y,
        ROOM_FLOOR_MAX_Y
      );

      const distanceFt = floorYToDistFt(targetFloorY);
      const halfW = floorHalfWidthAtY(targetFloorY) * 0.72;
      const nextLateral = clamp((targetFloorX - 500) / Math.max(40, halfW), -0.92, 0.92);

      setRoomLateral(nextLateral);
      onChangeRoomMic({
        distanceFt,
        posX: Math.round(distFtToNorm(distanceFt) * 1000) / 1000,
      });
    },
    [clientToStage, onChangeRoomMic, roomMicParams.distanceFt]
  );

  // Global pointer listeners while dragging any of the 3 microphones
  useEffect(() => {
    if (!draggingMic) return;

    const handleMove = (e: PointerEvent) => {
      if (draggingMic === 'lct240') {
        updateRoomMicFromPointer(e.clientX, e.clientY);
      } else {
        updateCloseMicFromPointer(draggingMic, e.clientX, e.clientY);
      }
    };

    const handleUp = () => {
      setDraggingMic(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingMic, updateCloseMicFromPointer, updateRoomMicFromPointer]);

  // =========================================================================
  // EXACT UNIFIED 1000 x 560 KINEMATICS FOR ALL 3 MICROPHONES & BOOM STANDS
  // =========================================================================

  // 1) SHURE SM57 (Always locked strictly within TL Celestion Vintage 30 12" cone)
  const sm57Clamped = clampInsideSpeakerCircle(
    sm57Params.posX,
    sm57Params.posY,
    SM57_SPEAKER.x,
    SM57_SPEAKER.y
  );
  const sm57X = BAFFLE.x + sm57Clamped.posX * BAFFLE.w;
  const sm57Y = BAFFLE.y + sm57Clamped.posY * BAFFLE.h;
  const sm57Scale = 0.96 + clamp(sm57Params.distance, 0, 1) * 0.18;
  const sm57AngleDeg = 28;
  const sm57Rad = (sm57AngleDeg * Math.PI) / 180;
  const sm57ClipX = sm57X - Math.sin(sm57Rad) * 28 * sm57Scale;
  const sm57ClipY = sm57Y + Math.cos(sm57Rad) * 28 * sm57Scale;
  const sm57XlrX = sm57X - Math.sin(sm57Rad) * 46 * sm57Scale;
  const sm57XlrY = sm57Y + Math.cos(sm57Rad) * 46 * sm57Scale;
  // Short studio cab boom stand planted solidly on left studio floor
  const sm57PoleX = 286;
  const sm57FloorY = 462;
  const sm57ClutchY = clamp(sm57ClipY + 42, 260, 410);
  const sm57BoomDx = sm57ClipX - sm57PoleX;
  const sm57BoomDy = sm57ClipY - sm57ClutchY;
  const sm57CounterX = sm57PoleX - sm57BoomDx * 0.28;
  const sm57CounterY = sm57ClutchY - sm57BoomDy * 0.28;

  // 2) LEWITT LCT 440 PURE (Always locked strictly within TR Randall Jaguar 12" cone)
  const lct440Clamped = clampInsideSpeakerCircle(
    lct440Params.posX,
    lct440Params.posY,
    LCT440_SPEAKER.x,
    LCT440_SPEAKER.y
  );
  const lct440X = BAFFLE.x + lct440Clamped.posX * BAFFLE.w;
  const lct440Y = BAFFLE.y + lct440Clamped.posY * BAFFLE.h;
  const lct440Scale = 0.96 + clamp(lct440Params.distance, 0, 1) * 0.18;
  const lct440MountX = lct440X + 12.5 * lct440Scale;
  const lct440MountY = lct440Y + 25 * lct440Scale;
  const lct440XlrX = lct440X;
  const lct440XlrY = lct440Y + 41 * lct440Scale;
  // Studio cab boom stand planted symmetrically on right studio floor
  const lct440PoleX = 714;
  const lct440FloorY = 462;
  const lct440ClutchY = clamp(lct440MountY + 42, 260, 410);
  const lct440BoomDx = lct440MountX - lct440PoleX;
  const lct440BoomDy = lct440MountY - lct440ClutchY;
  const lct440CounterX = lct440PoleX - lct440BoomDx * 0.28;
  const lct440CounterY = lct440ClutchY - lct440BoomDy * 0.28;

  // 3) LEWITT LCT 240 PRO (Movable 3D Perspective Studio Room Boom Stand)
  const roomPosY = clamp(roomMicParams.posY ?? 0.52, 0.15, 0.85);
  const roomFloorY = distFtToFloorY(roomMicParams.distanceFt);
  const roomDepthZ = clamp(
    (roomFloorY - ROOM_FLOOR_MIN_Y) / (ROOM_FLOOR_MAX_Y - ROOM_FLOOR_MIN_Y),
    0,
    1
  );
  const roomScale = 0.8 + roomDepthZ * 0.34;
  const roomUsableHalfW = floorHalfWidthAtY(roomFloorY) * 0.72;
  const roomPoleX = 500 + clamp(roomLateral, -0.92, 0.92) * roomUsableHalfW;
  // Telescoping stand height extends smoothly from Low Floor up past the top of the 4x12 cab alongside the amp head
  const roomHeightNorm = clamp((0.85 - roomPosY) / 0.7, 0, 1);
  const roomLowHeadY = roomFloorY - 96 * roomScale;
  const roomHighHeadY = 82 - roomDepthZ * 12;
  const roomHeadY = roomLowHeadY - roomHeightNorm * (roomLowHeadY - roomHighHeadY);
  const roomBoomDir = roomLateral >= 0 ? -1 : 1;
  const roomMountX = roomPoleX + roomBoomDir * 34 * roomScale;
  const roomMountY = roomHeadY + 25 * roomScale;
  const roomClutchY = Math.min(roomFloorY - 40 * roomScale, roomMountY + 12 * roomScale);
  const roomHeadX = roomMountX + roomBoomDir * 5 * roomScale;
  const roomCounterX = roomPoleX - roomBoomDir * 24 * roomScale;
  const roomCounterY = roomClutchY + 8.5 * roomScale;
  const roomXlrX = roomHeadX;
  const roomXlrY = roomHeadY + 41 * roomScale;

  // Pointer start handlers
  const handleStartCloseDrag =
    (micId: 'sm57' | 'lct440') => (e: React.PointerEvent<SVGGElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setActiveTab(micId);
      setDraggingMic(micId);
      updateCloseMicFromPointer(micId, e.clientX, e.clientY);
    };

  const handleStartRoomFloorDrag = (e: React.PointerEvent<SVGGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveTab('lct240');
    roomDragModeRef.current = 'floor';
    const pt = clientToStage(e.clientX, e.clientY);
    if (pt) {
      roomDragOffsetRef.current = {
        dx: roomPoleX - pt.x,
        dy: roomFloorY - pt.y,
      };
    } else {
      roomDragOffsetRef.current = { dx: 0, dy: 0 };
    }
    setDraggingMic('lct240');
  };

  const handleStartRoomHeightDrag = (e: React.PointerEvent<SVGGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveTab('lct240');
    roomDragModeRef.current = 'height';
    const pt = clientToStage(e.clientX, e.clientY);
    if (pt) {
      roomDragOffsetRef.current = {
        dx: roomPoleX - pt.x,
        dy: roomHeadY - pt.y,
      };
    } else {
      roomDragOffsetRef.current = { dx: 0, dy: 0 };
    }
    setDraggingMic('lct240');
  };

  // Floor perspective gaffer-tape distance marks (2, 4, 6, 8, 10 ft)
  const floorDistanceMarks = [2, 4, 6, 8, 10].map((ft) => {
    const y = distFtToFloorY(ft);
    const halfW = floorHalfWidthAtY(y) * 0.86;
    return { ft, y, x1: 500 - halfW, x2: 500 + halfW };
  });

  // Active mic state for the minimal bottom-left engineer dock
  const activeAccent =
    activeTab === 'sm57' ? '#34d399' : activeTab === 'lct440' ? '#f59e0b' : '#38bdf8';
  const activeEnabled =
    activeTab === 'sm57'
      ? sm57Params.enabled
      : activeTab === 'lct440'
        ? lct440Params.enabled
        : roomMicParams.enabled;

  const toggleActiveMicEnabled = () => {
    if (activeTab === 'sm57') onChangeSm57({ enabled: !sm57Params.enabled });
    else if (activeTab === 'lct440') onChangeLct440({ enabled: !lct440Params.enabled });
    else onChangeRoomMic({ enabled: !roomMicParams.enabled });
  };

  const ampFireActive = ampParams.powerOn && ampParams.activeChannel === 2;

  return (
    <div
      ref={stageContainerRef}
      className="relative flex h-full min-h-0 w-full flex-1 overflow-hidden bg-[#050608] select-none"
    >
      {/* 1. Seamless Edge-to-Edge Dark Matte-Black Padded Acoustic Studio Room Backdrop (matches Amplifier Head & Pedals) */}
      <img
        src={paddedIsoStudioRoom}
        alt="Dark black padded acoustic isolation studio room looking down toward the amplifier head and 4x12 speaker cabinet"
        draggable={false}
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{
          transform: 'scale(2.35)',
          transformOrigin: '49.45% 49.0%',
          filter: 'brightness(0.88) contrast(1.06)',
        }}
      />

      {/* 2. Seamless Overhead Track Spotlight & Edge Vignette Integration across Entire Viewport */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 46% 62% at 50% 34%, rgba(255,248,236,0.065) 0%, transparent 62%), radial-gradient(ellipse 84% 84% at 50% 50%, transparent 52%, rgba(4, 5, 8, 0.76) 100%)',
        }}
      />

      {/* 3. Unified 1000 x 560 Perspective Studio Stage Overlay (Zero Letterbox Frame) */}
      <div
        className="absolute overflow-visible"
        style={
          stageBox
            ? {
                left: `${stageBox.left}px`,
                top: `${stageBox.top}px`,
                width: `${stageBox.width}px`,
                height: `${stageBox.height}px`,
              }
            : { inset: 0 }
        }
      >
        {/* Unified 1000 x 560 Studio Scene SVG (Floor Marks + Amp Head + 4x12 Cab + All 3 Pixel-Locked Mic Rigs) */}
        <svg
          ref={stageSvgRef}
          viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 h-full w-full overflow-visible"
          style={{ forcedColorAdjust: 'none' }}
        >
          <defs>
            <radialGradient id="cab-floor-ao" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(0,0,0,0.92)" />
              <stop offset="55%" stopColor="rgba(0,0,0,0.58)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0)" />
            </radialGradient>
            <radialGradient id="tripod-floor-ao" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(0,0,0,0.82)" />
              <stop offset="60%" stopColor="rgba(0,0,0,0.36)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0)" />
            </radialGradient>

            <linearGradient id="stand-steel" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0f1218" />
              <stop offset="38%" stopColor="#3c4352" />
              <stop offset="68%" stopColor="#1b2029" />
              <stop offset="100%" stopColor="#0a0c10" />
            </linearGradient>
            <linearGradient id="cab-top-rim" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
            <radialGradient id="sm57-head-metal" cx="40%" cy="35%" r="62%">
              <stop offset="0%" stopColor="#5a6376" />
              <stop offset="52%" stopColor="#232833" />
              <stop offset="100%" stopColor="#0c0e13" />
            </radialGradient>
            <radialGradient id="lct440-gold-capsule" cx="40%" cy="36%" r="58%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="52%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#78350f" />
            </radialGradient>
            <pattern id="condenser-mesh" width="3" height="3" patternUnits="userSpaceOnUse">
              <path
                d="M 0 1.5 L 3 1.5 M 1.5 0 L 1.5 3"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="0.55"
              />
            </pattern>

            <filter id="mic-shadow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000000" floodOpacity="0.82" />
            </filter>
            <filter id="glow-emerald" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="4.5" floodColor="#34d399" floodOpacity="0.65" />
            </filter>
            <filter id="glow-amber" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="4.5" floodColor="#f59e0b" floodOpacity="0.65" />
            </filter>
            <radialGradient id="amp-tube-sheen" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(253, 186, 116, 0.72)" />
              <stop offset="50%" stopColor="rgba(245, 158, 11, 0.28)" />
              <stop offset="100%" stopColor="rgba(245, 158, 11, 0)" />
            </radialGradient>
            <radialGradient id="amp-tube-fire" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(251, 146, 60, 0.8)" />
              <stop offset="48%" stopColor="rgba(239, 68, 68, 0.34)" />
              <stop offset="100%" stopColor="rgba(239, 68, 68, 0)" />
            </radialGradient>
            <filter id="glow-sky" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#38bdf8" floodOpacity="0.68" />
            </filter>
          </defs>

          {/* --- LAYER A: PERSPECTIVE STUDIO FLOOR DISTANCE TAPE (2 ft -> 10 ft) --- */}
          <g
            aria-hidden="true"
            className="pointer-events-none"
            opacity={activeTab === 'lct240' || draggingMic === 'lct240' ? 0.8 : 0.2}
            style={{ transition: 'opacity 180ms ease' }}
          >
            <line
              x1={500}
              y1={CAB.casterBottomY + 8}
              x2={500}
              y2={STAGE_H}
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="1"
              strokeDasharray="4 6"
            />
            {floorDistanceMarks.map(({ ft, y, x1, x2 }) => (
              <g key={ft}>
                <line
                  x1={x1}
                  y1={y}
                  x2={x2}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.24)"
                  strokeWidth="0.9"
                  strokeDasharray="3 5"
                />
                <rect
                  x={x2 - 36}
                  y={y - 7.5}
                  width={32}
                  height={13.5}
                  rx={2.5}
                  fill="rgba(7, 9, 14, 0.78)"
                  stroke="rgba(100, 116, 139, 0.35)"
                  strokeWidth="0.6"
                />
                <text
                  x={x2 - 20}
                  y={y + 2}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="8.5"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fontWeight="600"
                >
                  {ft} ft
                </text>
              </g>
            ))}
          </g>

          {/* --- LAYER B: STANDALONE 4x12 GRIM REAPER CABINET (CLOSER-UP CENTER) --- */}
          <g>
            {/* Grounded floor ambient-occlusion shadow under cabinet */}
            <ellipse
              cx={500}
              cy={CAB.casterBottomY + 3}
              rx={196}
              ry={20}
              fill="url(#cab-floor-ao)"
            />
            {/* Back-wall separation shadow behind 4x12 enclosure */}
            <rect
              x={CAB.x - 11}
              y={CAB.y - 7}
              width={CAB.w + 22}
              height={CAB.h + 15}
              rx={6}
              fill="rgba(0,0,0,0.68)"
              filter="url(#mic-shadow)"
            />

            {/* Heavy-duty black rubber studio casters under 4x12 cab */}
            {[CAB.x + 34, CAB.x + CAB.w - 34].map((cx) => (
              <g key={cx}>
                <rect
                  x={cx - 11}
                  y={CAB.y + CAB.h - 2}
                  width={22}
                  height={5.5}
                  rx={1}
                  fill="#181b22"
                  stroke="#363c4a"
                  strokeWidth="0.7"
                />
                <rect
                  x={cx - 8}
                  y={CAB.y + CAB.h + 2}
                  width={16}
                  height={12}
                  rx={4.5}
                  fill="#0c0e13"
                  stroke="#2b303c"
                  strokeWidth="0.85"
                />
                <circle cx={cx} cy={CAB.y + CAB.h + 8.5} r={2.2} fill="#4b5365" />
              </g>
            ))}

            {/* 3D top-plane bevel catching overhead spotlight */}
            <polygon
              points={`${CAB.x + 10},${CAB.y - 8} ${CAB.x + CAB.w - 10},${CAB.y - 8} ${CAB.x + CAB.w},${CAB.y + 1} ${CAB.x},${CAB.y + 1}`}
              fill="#14171f"
              stroke="#2b313f"
              strokeWidth="0.85"
            />

            {/* Dead-straight front-facing 4x12 Grim Reaper cabinet */}
            <image
              href={cabinetOnlyFront}
              x={CAB.x}
              y={CAB.y}
              width={CAB.w}
              height={CAB.h}
              preserveAspectRatio="none"
            />

            {/* Overhead studio spotlight rim graze */}
            <rect
              x={CAB.x}
              y={CAB.y}
              width={CAB.w}
              height={20}
              fill="url(#cab-top-rim)"
              className="pointer-events-none"
            />
            <rect
              x={CAB.x}
              y={CAB.y}
              width={CAB.w}
              height={CAB.h}
              rx={2}
              fill="none"
              stroke="rgba(0,0,0,0.75)"
              strokeWidth="2"
              className="pointer-events-none"
            />

            {/* --- MATCHING AMPLIFIER HEAD RESTING ON TOP OF THE 4x12 CABINET --- */}
            <g>
              {/* Soft back-wall separation & contact shadow on top of the 4x12 cab */}
              <rect
                x={HEAD.x - 9}
                y={HEAD.y - 6}
                width={HEAD.w + 18}
                height={HEAD.h + 4}
                rx={5}
                fill="rgba(0,0,0,0.68)"
                filter="url(#mic-shadow)"
              />
              <ellipse
                cx={500}
                cy={CAB.y + 1}
                rx={HEAD.w * 0.49}
                ry={5}
                fill="rgba(0,0,0,0.85)"
              />

              {/* 3D top tolex bevel of amplifier head catching overhead spotlight */}
              <polygon
                points={`${HEAD.x + 8},${HEAD.y - 6} ${HEAD.x + HEAD.w - 8},${HEAD.y - 6} ${HEAD.x + HEAD.w},${HEAD.y + 1} ${HEAD.x},${HEAD.y + 1}`}
                fill="#161922"
                stroke="#2c3240"
                strokeWidth="0.8"
              />

              {/* Dead-straight front-facing matching Amplifier Head */}
              <image
                href={ampHeadOnlyFront}
                x={HEAD.x}
                y={HEAD.y}
                width={HEAD.w}
                height={HEAD.h}
                preserveAspectRatio="none"
                style={{
                  filter: ampParams.powerOn ? 'brightness(1) contrast(1.03)' : 'brightness(0.74) saturate(0.85)',
                }}
              />

              {/* Live warm tube filament glow inside expanded metal grille when powered on */}
              {ampParams.powerOn && (
                <g className="pointer-events-none">
                  {HEAD_TUBE_GLOW_XS.map((xPct) => (
                    <ellipse
                      key={xPct}
                      cx={headPctToX(xPct)}
                      cy={headPctToY(24.2)}
                      rx={18}
                      ry={12}
                      fill={ampFireActive ? 'url(#amp-tube-fire)' : 'url(#amp-tube-sheen)'}
                    />
                  ))}
                </g>
              )}

              {/* Interactive Green POWER Rocker Switch synced to ampParams.powerOn */}
              <g
                role="button"
                tabIndex={0}
                aria-label={ampParams.powerOn ? 'Turn amplifier power off' : 'Turn amplifier power on'}
                onClick={() => onChangeAmp({ ...ampParams, powerOn: !ampParams.powerOn })}
                style={{ cursor: 'pointer' }}
              >
                {(() => {
                  const pwX = headPctToX(9.45);
                  const pwY = headPctToY(44.14);
                  const pwW = (0.0446 * 1376 / 1314) * HEAD.w;
                  const pwH = (0.111 * 768 / 440) * HEAD.h;
                  return (
                    <>
                      {ampParams.powerOn && (
                        <rect
                          x={pwX - pwW * 0.65}
                          y={pwY - pwH * 0.6}
                          width={pwW * 1.3}
                          height={pwH * 1.2}
                          rx={2}
                          fill="#22c55e"
                          opacity={0.28}
                        />
                      )}
                      <rect
                        x={pwX - pwW * 0.5}
                        y={pwY - pwH * 0.5}
                        width={pwW}
                        height={pwH}
                        rx={1.2}
                        fill="#0e1015"
                        stroke="#2e3340"
                        strokeWidth={0.7}
                      />
                      <rect
                        x={pwX - pwW * 0.36}
                        y={pwY - pwH * 0.38}
                        width={pwW * 0.72}
                        height={pwH * 0.76}
                        rx={0.9}
                        fill={ampParams.powerOn ? '#34995a' : '#163824'}
                        stroke={ampParams.powerOn ? '#6ee7b7' : '#1f4d31'}
                        strokeWidth={0.5}
                      />
                      <rect
                        x={pwX - 0.6}
                        y={pwY - pwH * 0.25}
                        width={1.2}
                        height={pwH * 0.22}
                        rx={0.4}
                        fill={ampParams.powerOn ? '#f0fdf4' : '#52705d'}
                      />
                    </>
                  );
                })()}
              </g>

              {/* Live Pilot Jewel LED beside POWER (Green = SHEEN Ch1, Red = FIRE Ch2) */}
              {(() => {
                const ledX = headPctToX(16.6);
                const ledY = headPctToY(39.2);
                return (
                  <g className="pointer-events-none">
                    {ampParams.powerOn && (
                      <circle
                        cx={ledX}
                        cy={ledY}
                        r={4.2}
                        fill={ampFireActive ? '#ef4444' : '#22c55e'}
                        opacity={0.42}
                      />
                    )}
                    <circle
                      cx={ledX}
                      cy={ledY}
                      r={1.7}
                      fill={!ampParams.powerOn ? '#2a0f12' : ampFireActive ? '#f87171' : '#4ade80'}
                      stroke="#111319"
                      strokeWidth={0.5}
                    />
                  </g>
                );
              })()}

              {/* Interactive Matte-Black CH Toggle Switch beside POWER synced to ampParams.activeChannel */}
              <g
                role="button"
                tabIndex={0}
                aria-label="Toggle amplifier channel between SHEEN and FIRE"
                onClick={() =>
                  onChangeAmp({
                    ...ampParams,
                    activeChannel: ampParams.activeChannel === 1 ? 2 : 1,
                  })
                }
                style={{ cursor: 'pointer' }}
              >
                {(() => {
                  const chX = headPctToX(16.6);
                  const chY = headPctToY(46.12);
                  return (
                    <>
                      <circle cx={chX} cy={chY} r={5.5} fill="transparent" />
                      <circle cx={chX} cy={chY} r={2.4} fill="#14161c" stroke="#3f4452" strokeWidth={0.65} />
                      <line
                        x1={chX}
                        y1={chY}
                        x2={chX}
                        y2={ampParams.activeChannel === 1 ? chY - 3.8 : chY + 3.8}
                        stroke="#1c1f27"
                        strokeWidth={2.0}
                        strokeLinecap="round"
                      />
                      <line
                        x1={chX}
                        y1={chY}
                        x2={chX}
                        y2={ampParams.activeChannel === 1 ? chY - 3.8 : chY + 3.8}
                        stroke="#4b5263"
                        strokeWidth={0.65}
                        strokeLinecap="round"
                      />
                    </>
                  );
                })()}
              </g>

              {/* Live Rotary Knobs (SHEEN 4 + FIRE 5 + MASTER) rotated to exact ampParams */}
              <g className="pointer-events-none">
                {[
                  ...HEAD_SHEEN_KNOB_XS.map((xPct, idx) => ({
                    id: `s-${idx}`,
                    x: headPctToX(xPct),
                    y: headPctToY(46.12),
                    val: ampParams.channels[1][HEAD_SHEEN_KEYS[idx]],
                  })),
                  ...HEAD_FIRE_KNOB_XS.map((xPct, idx) => ({
                    id: `f-${idx}`,
                    x: headPctToX(xPct),
                    y: headPctToY(46.12),
                    val: ampParams.channels[2][HEAD_FIRE_KEYS[idx]],
                  })),
                  {
                    id: 'master',
                    x: headPctToX(91.45),
                    y: headPctToY(46.05),
                    val: ampParams.masterVolume,
                  },
                ].map((k) => {
                  const deg = -135 + (clamp(k.val, 0, 10) / 10) * 270;
                  return (
                    <g key={k.id} transform={`translate(${k.x}, ${k.y}) rotate(${deg})`}>
                      <circle cx={0} cy={0} r={4.1} fill="#14171e" stroke="#3f4656" strokeWidth={0.7} />
                      <circle cx={0} cy={0} r={2.6} fill="#1f232d" />
                      <line x1={0} y1={-1.1} x2={0} y2={-3.6} stroke="#f4f4f5" strokeWidth={0.95} strokeLinecap="round" />
                    </g>
                  );
                })}
              </g>

              {/* Overhead rim graze across top edge of amp head */}
              <rect
                x={HEAD.x}
                y={HEAD.y}
                width={HEAD.w}
                height={10}
                fill="url(#cab-top-rim)"
                className="pointer-events-none"
              />
            </g>

            {/* 12" Speaker Cone Diameter Guides (highlights the active mic's exact circular cone boundary on drag) */}
            <g className="pointer-events-none">
              {CAB_X_PATTERN_SPEAKERS.map((spk) => {
                const sx = BAFFLE.x + spk.x * BAFFLE.w;
                const sy = BAFFLE.y + spk.y * BAFFLE.h;
                const r = BAFFLE.w * SPEAKER_CONE_VISUAL_R;
                const isSm57Cone = spk.id === 'tl';
                const isLct440Cone = spk.id === 'tr';
                const isDraggingThis =
                  (draggingMic === 'sm57' && isSm57Cone) ||
                  (draggingMic === 'lct440' && isLct440Cone);
                const isSelectedThis =
                  (activeTab === 'sm57' && isSm57Cone) ||
                  (activeTab === 'lct440' && isLct440Cone);

                if (!isSm57Cone && !isLct440Cone) {
                  // Subtle lower-row reference cones only faint while dragging
                  return (
                    <circle
                      key={spk.id}
                      cx={sx}
                      cy={sy}
                      r={r}
                      fill="none"
                      stroke="rgba(161, 161, 170, 0.2)"
                      strokeWidth="0.85"
                      strokeDasharray="3 4"
                      opacity={draggingMic === 'sm57' || draggingMic === 'lct440' ? 0.35 : 0}
                      style={{ transition: 'opacity 180ms ease' }}
                    />
                  );
                }

                const col = isSm57Cone ? '#34d399' : '#f59e0b';
                const coneOpacity = isDraggingThis ? 0.95 : isSelectedThis ? 0.42 : 0.16;
                return (
                  <g
                    key={spk.id}
                    opacity={coneOpacity}
                    style={{ transition: 'opacity 160ms ease' }}
                  >
                    {/* Outer 12" speaker cone boundary */}
                    <circle
                      cx={sx}
                      cy={sy}
                      r={r}
                      fill={isSm57Cone ? 'rgba(52,211,153,0.07)' : 'rgba(245,158,11,0.07)'}
                      stroke={col}
                      strokeWidth={isDraggingThis ? 1.5 : 1.1}
                      strokeDasharray="4 3"
                    />
                    {/* Dust-cap center bullseye */}
                    <circle
                      cx={sx}
                      cy={sy}
                      r={r * 0.27}
                      fill="none"
                      stroke={col}
                      strokeWidth="0.9"
                      opacity="0.7"
                    />
                    <circle cx={sx} cy={sy} r={1.8} fill={col} opacity="0.75" />
                    <text
                      x={sx}
                      y={sy + r - 7}
                      textAnchor="middle"
                      fill={col}
                      fontSize="9"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fontWeight="700"
                    >
                      {spk.shortLabel} · {spk.shortModel}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>

          {/* --- LAYER C: CLOSE MIC 1 — SHURE SM57 (LOCKED TO TL CELESTION V30 CONE) --- */}
          <g opacity={sm57Params.enabled ? 1 : 0.42}>
            <ellipse cx={sm57PoleX} cy={sm57FloorY + 3} rx={36} ry={9} fill="url(#tripod-floor-ao)" />

            {/* Draped XLR cable */}
            <path
              d={`M ${sm57XlrX} ${sm57XlrY} C ${sm57XlrX - 20} ${sm57XlrY + 38}, ${sm57PoleX - 10} ${sm57FloorY - 30}, ${sm57PoleX - 16} ${sm57FloorY + 4} Q ${sm57PoleX - 42} ${sm57FloorY + 12}, ${sm57PoleX - 88} ${sm57FloorY + 28}`}
              fill="none"
              stroke="#07090d"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d={`M ${sm57XlrX} ${sm57XlrY} C ${sm57XlrX - 20} ${sm57XlrY + 38}, ${sm57PoleX - 10} ${sm57FloorY - 30}, ${sm57PoleX - 16} ${sm57FloorY + 4} Q ${sm57PoleX - 42} ${sm57FloorY + 12}, ${sm57PoleX - 88} ${sm57FloorY + 28}`}
              fill="none"
              stroke="rgba(148,163,184,0.16)"
              strokeWidth="0.7"
              strokeLinecap="round"
            />

            {/* Tripod legs */}
            <line x1={sm57PoleX} y1={sm57FloorY - 19} x2={sm57PoleX - 30} y2={sm57FloorY + 4} stroke="#1d222c" strokeWidth="3.8" strokeLinecap="round" />
            <line x1={sm57PoleX} y1={sm57FloorY - 19} x2={sm57PoleX + 28} y2={sm57FloorY + 3} stroke="#282f3d" strokeWidth="3.8" strokeLinecap="round" />
            <line x1={sm57PoleX} y1={sm57FloorY - 19} x2={sm57PoleX - 4} y2={sm57FloorY - 5} stroke="#11141c" strokeWidth="3.2" strokeLinecap="round" />
            <rect x={sm57PoleX - 4.8} y={sm57FloorY - 24} width={9.6} height={9.6} rx={2} fill="#141821" stroke="#475063" strokeWidth="0.9" />

            {/* Vertical solid metallic stand column */}
            <rect
              x={sm57PoleX - 2.6}
              y={sm57ClutchY}
              width={5.2}
              height={Math.max(8, sm57FloorY - 21 - sm57ClutchY)}
              rx={2}
              fill="url(#stand-steel)"
              stroke="#0a0c12"
              strokeWidth="0.65"
            />

            {/* Boom arm terminating PIXEL-EXACTLY into SM57 clip */}
            <line x1={sm57CounterX} y1={sm57CounterY} x2={sm57ClipX} y2={sm57ClipY} stroke="rgba(0,0,0,0.65)" strokeWidth="5.4" strokeLinecap="round" />
            <line x1={sm57CounterX} y1={sm57CounterY} x2={sm57ClipX} y2={sm57ClipY} stroke="#3c4456" strokeWidth="3.3" strokeLinecap="round" />
            <circle cx={sm57CounterX} cy={sm57CounterY} r={4.4} fill="#12151e" stroke="#525b70" strokeWidth="1" />
            <circle cx={sm57PoleX} cy={sm57ClutchY} r={5.6} fill="#151923" stroke="#64748b" strokeWidth="1.1" />
            <circle cx={sm57PoleX} cy={sm57ClutchY} r={2.1} fill="#94a3b8" />

            {/* Interactive Draggable Shure SM57 */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Drag Shure SM57 microphone inside the Celestion Vintage 30 speaker cone"
              onPointerDown={handleStartCloseDrag('sm57')}
              style={{ cursor: draggingMic === 'sm57' ? 'grabbing' : 'grab' }}
              filter={activeTab === 'sm57' || draggingMic === 'sm57' ? 'url(#glow-emerald)' : 'url(#mic-shadow)'}
            >
              <circle cx={sm57X} cy={sm57Y + 12} r={30} fill="transparent" />
              <g transform={`translate(${sm57X}, ${sm57Y}) rotate(${sm57AngleDeg}) scale(${sm57Scale})`}>
                {(activeTab === 'sm57' || draggingMic === 'sm57') && (
                  <circle cx={0} cy={0} r={14} fill="none" stroke="#34d399" strokeWidth="1.25" strokeDasharray="3.2 2.4" />
                )}
                <path d="M -5.4 10 L 5.4 10 L 3.8 44 L -3.8 44 Z" fill="url(#stand-steel)" stroke="#090b10" strokeWidth="0.9" />
                <rect x={-5.4} y={9.5} width={10.8} height={3} rx={0.6} fill="#34d399" />
                <rect x={-7.5} y={23.5} width={15} height={9} rx={2.2} fill="#151922" stroke="#586175" strokeWidth="1" />
                <circle cx={0} cy={28} r={2.3} fill="#0e1118" stroke="#64748b" strokeWidth="0.8" />
                <rect x={-3.2} y={44} width={6.4} height={6} rx={1.2} fill="#0e1118" stroke="#3c4456" strokeWidth="0.8" />
                <circle
                  cx={0}
                  cy={0}
                  r={9.6}
                  fill="url(#sm57-head-metal)"
                  stroke={activeTab === 'sm57' ? '#34d399' : '#64748b'}
                  strokeWidth={activeTab === 'sm57' ? 1.5 : 1.05}
                />
                <circle cx={0} cy={0} r={6.4} fill="#131720" stroke="#3e4659" strokeWidth="0.8" />
                <circle cx={0} cy={0} r={3.8} fill="none" stroke="#64748b" strokeWidth="0.7" strokeDasharray="1.8 1.3" />
                <circle cx={0} cy={0} r={1.8} fill={sm57Params.enabled ? '#34d399' : '#52525b'} />
              </g>
            </g>

            <SvgMicTag
              cx={sm57X - 14}
              cy={sm57Y - 26}
              label="SM57 · V30"
              accent="#34d399"
              selected={activeTab === 'sm57' || draggingMic === 'sm57'}
              enabled={sm57Params.enabled}
            />
          </g>

          {/* --- LAYER D: CLOSE MIC 2 — LEWITT LCT 440 PURE (LOCKED TO TR RANDALL JAGUAR CONE) --- */}
          <g opacity={lct440Params.enabled ? 1 : 0.42}>
            <ellipse cx={lct440PoleX} cy={lct440FloorY + 3} rx={36} ry={9} fill="url(#tripod-floor-ao)" />

            {/* Draped XLR cable */}
            <path
              d={`M ${lct440XlrX} ${lct440XlrY} C ${lct440XlrX + 18} ${lct440XlrY + 38}, ${lct440PoleX + 8} ${lct440FloorY - 28}, ${lct440PoleX + 16} ${lct440FloorY + 4} Q ${lct440PoleX + 44} ${lct440FloorY + 12}, ${lct440PoleX + 88} ${lct440FloorY + 28}`}
              fill="none"
              stroke="#07090d"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d={`M ${lct440XlrX} ${lct440XlrY} C ${lct440XlrX + 18} ${lct440XlrY + 38}, ${lct440PoleX + 8} ${lct440FloorY - 28}, ${lct440PoleX + 16} ${lct440FloorY + 4} Q ${lct440PoleX + 44} ${lct440FloorY + 12}, ${lct440PoleX + 88} ${lct440FloorY + 28}`}
              fill="none"
              stroke="rgba(148,163,184,0.16)"
              strokeWidth="0.7"
              strokeLinecap="round"
            />

            {/* Tripod legs */}
            <line x1={lct440PoleX} y1={lct440FloorY - 19} x2={lct440PoleX - 28} y2={lct440FloorY + 3} stroke="#282f3d" strokeWidth="3.8" strokeLinecap="round" />
            <line x1={lct440PoleX} y1={lct440FloorY - 19} x2={lct440PoleX + 30} y2={lct440FloorY + 4} stroke="#1d222c" strokeWidth="3.8" strokeLinecap="round" />
            <line x1={lct440PoleX} y1={lct440FloorY - 19} x2={lct440PoleX + 4} y2={lct440FloorY - 5} stroke="#11141c" strokeWidth="3.2" strokeLinecap="round" />
            <rect x={lct440PoleX - 4.8} y={lct440FloorY - 24} width={9.6} height={9.6} rx={2} fill="#141821" stroke="#475063" strokeWidth="0.9" />

            {/* Vertical solid metallic stand column */}
            <rect
              x={lct440PoleX - 2.6}
              y={lct440ClutchY}
              width={5.2}
              height={Math.max(8, lct440FloorY - 21 - lct440ClutchY)}
              rx={2}
              fill="url(#stand-steel)"
              stroke="#0a0c12"
              strokeWidth="0.65"
            />

            {/* Boom arm terminating PIXEL-EXACTLY into LCT 440 shockmount */}
            <line x1={lct440CounterX} y1={lct440CounterY} x2={lct440MountX} y2={lct440MountY} stroke="rgba(0,0,0,0.65)" strokeWidth="5.4" strokeLinecap="round" />
            <line x1={lct440CounterX} y1={lct440CounterY} x2={lct440MountX} y2={lct440MountY} stroke="#3c4456" strokeWidth="3.3" strokeLinecap="round" />
            <circle cx={lct440CounterX} cy={lct440CounterY} r={4.4} fill="#12151e" stroke="#525b70" strokeWidth="1" />
            <circle cx={lct440PoleX} cy={lct440ClutchY} r={5.6} fill="#151923" stroke="#64748b" strokeWidth="1.1" />
            <circle cx={lct440PoleX} cy={lct440ClutchY} r={2.1} fill="#94a3b8" />

            {/* Interactive Draggable Lewitt LCT 440 PURE */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Drag Lewitt LCT 440 PURE microphone inside the Randall Jaguar speaker cone"
              onPointerDown={handleStartCloseDrag('lct440')}
              style={{ cursor: draggingMic === 'lct440' ? 'grabbing' : 'grab' }}
              filter={activeTab === 'lct440' || draggingMic === 'lct440' ? 'url(#glow-amber)' : 'url(#mic-shadow)'}
            >
              <circle cx={lct440X} cy={lct440Y + 12} r={32} fill="transparent" />
              <g transform={`translate(${lct440X}, ${lct440Y}) scale(${lct440Scale})`}>
                {(activeTab === 'lct440' || draggingMic === 'lct440') && (
                  <rect x={-16} y={-15.5} width={32} height={56} rx={7} fill="none" stroke="#f59e0b" strokeWidth="1.25" strokeDasharray="3.2 2.4" />
                )}
                <ellipse cx={0} cy={25} rx={15} ry={5.4} fill="none" stroke="#2c3342" strokeWidth="2.3" />
                <line x1={-13} y1={24} x2={-8} y2={19} stroke="#57627a" strokeWidth="1" />
                <line x1={13} y1={24} x2={8} y2={19} stroke="#57627a" strokeWidth="1" />
                <circle cx={12.5} cy={25} r={3.2} fill="#181d27" stroke="#64748b" strokeWidth="0.95" />
                <rect
                  x={-10}
                  y={10.5}
                  width={20}
                  height={25}
                  rx={3}
                  fill="url(#stand-steel)"
                  stroke={activeTab === 'lct440' ? '#f59e0b' : '#454e62'}
                  strokeWidth={activeTab === 'lct440' ? 1.25 : 0.9}
                />
                <rect x={-3} y={16.5} width={6} height={1.8} rx={0.9} fill={lct440Params.enabled ? '#f59e0b' : '#3f3f46'} />
                <text x={0} y={27} textAnchor="middle" fill="#a1a1aa" fontSize="4.2" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontWeight="700">
                  LCT 440
                </text>
                <rect
                  x={-10.5}
                  y={-12}
                  width={21}
                  height={23.5}
                  rx={4}
                  fill="#131720"
                  stroke={activeTab === 'lct440' ? '#f59e0b' : '#5b667d'}
                  strokeWidth={activeTab === 'lct440' ? 1.4 : 1.05}
                />
                <circle cx={0} cy={0} r={6.8} fill="url(#lct440-gold-capsule)" opacity="0.92" />
                <circle cx={0} cy={0} r={1.8} fill="#451a03" opacity="0.82" />
                <rect x={-9.5} y={-11} width={19} height={21.5} rx={3.4} fill="url(#condenser-mesh)" />
                <rect x={-3.5} y={35.5} width={7} height={7} rx={1.2} fill="#0e1118" stroke="#3c4456" strokeWidth="0.75" />
              </g>
            </g>

            <SvgMicTag
              cx={lct440X + 14}
              cy={lct440Y - 28}
              label="LCT 440 · JAG"
              accent="#f59e0b"
              selected={activeTab === 'lct440' || draggingMic === 'lct440'}
              enabled={lct440Params.enabled}
            />
          </g>

          {/* --- LAYER E: ROOM MIC 3 — MOVABLE LEWITT LCT 240 PRO (3D FOREGROUND TUNNEL STAND) --- */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Drag Lewitt LCT 240 PRO tripod base for 2-10 ft distance, or drag capsule up and down for height"
            onPointerDown={handleStartRoomFloorDrag}
            style={{ cursor: draggingMic === 'lct240' ? 'grabbing' : 'grab' }}
            opacity={roomMicParams.enabled ? 1 : 0.42}
          >
            {(activeTab === 'lct240' || draggingMic === 'lct240') && roomMicParams.enabled && (
              <polygon
                points={`${roomHeadX},${roomHeadY} ${CAB.x + 14},${CAB.y + 20} ${CAB.x + CAB.w - 14},${CAB.y + 20} ${CAB.x + CAB.w - 14},${CAB.y + CAB.h - 16} ${CAB.x + 14},${CAB.y + CAB.h - 16}`}
                fill="rgba(56, 189, 248, 0.05)"
                stroke="rgba(56, 189, 248, 0.24)"
                strokeWidth="0.9"
                strokeDasharray="4 4"
                className="pointer-events-none"
              />
            )}

            <ellipse
              cx={roomPoleX}
              cy={roomFloorY + 4 * roomScale}
              rx={48 * roomScale}
              ry={11 * roomScale}
              fill="url(#tripod-floor-ao)"
            />

            {/* Draped studio XLR cable */}
            <path
              d={`M ${roomXlrX} ${roomXlrY} Q ${roomXlrX - roomBoomDir * 14 * roomScale} ${roomClutchY + 42 * roomScale}, ${roomPoleX + roomBoomDir * 3 * roomScale} ${roomFloorY - 22 * roomScale} Q ${roomPoleX - 24 * roomScale} ${roomFloorY + 10 * roomScale}, ${roomPoleX + 34 * roomScale} ${roomFloorY + 14 * roomScale}`}
              fill="none"
              stroke="#06080c"
              strokeWidth={2.5 * roomScale}
              strokeLinecap="round"
            />
            <path
              d={`M ${roomXlrX} ${roomXlrY} Q ${roomXlrX - roomBoomDir * 14 * roomScale} ${roomClutchY + 42 * roomScale}, ${roomPoleX + roomBoomDir * 3 * roomScale} ${roomFloorY - 22 * roomScale} Q ${roomPoleX - 24 * roomScale} ${roomFloorY + 10 * roomScale}, ${roomPoleX + 34 * roomScale} ${roomFloorY + 14 * roomScale}`}
              fill="none"
              stroke="rgba(148,163,184,0.16)"
              strokeWidth={0.75 * roomScale}
              strokeLinecap="round"
            />

            {/* Heavy studio tripod legs */}
            <line x1={roomPoleX} y1={roomFloorY - 24 * roomScale} x2={roomPoleX - 38 * roomScale} y2={roomFloorY + 5 * roomScale} stroke="#1c212c" strokeWidth={4.2 * roomScale} strokeLinecap="round" />
            <line x1={roomPoleX} y1={roomFloorY - 24 * roomScale} x2={roomPoleX + 38 * roomScale} y2={roomFloorY + 5 * roomScale} stroke="#2b3242" strokeWidth={4.2 * roomScale} strokeLinecap="round" />
            <line x1={roomPoleX} y1={roomFloorY - 24 * roomScale} x2={roomPoleX + 5 * roomScale} y2={roomFloorY - 7 * roomScale} stroke="#11141c" strokeWidth={3.4 * roomScale} strokeLinecap="round" />
            <rect
              x={roomPoleX - 5.5 * roomScale}
              y={roomFloorY - 30 * roomScale}
              width={11 * roomScale}
              height={11 * roomScale}
              rx={2.2 * roomScale}
              fill="#141822"
              stroke="#4b556b"
              strokeWidth={0.9 * roomScale}
            />

            {/* Main telescoping vertical stand column */}
            <rect
              x={roomPoleX - 2.7 * roomScale}
              y={roomClutchY}
              width={5.4 * roomScale}
              height={Math.max(12, roomFloorY - 26 * roomScale - roomClutchY)}
              rx={2.2 * roomScale}
              fill="url(#stand-steel)"
              stroke="#0a0c12"
              strokeWidth={0.7 * roomScale}
            />
            <rect
              x={roomPoleX - 4.8 * roomScale}
              y={(roomFloorY - 26 * roomScale + roomClutchY) * 0.52}
              width={9.6 * roomScale}
              height={7 * roomScale}
              rx={1.5 * roomScale}
              fill="#10131b"
              stroke="#525d73"
              strokeWidth={0.85 * roomScale}
            />

            {/* Boom arm & counterweight */}
            <line x1={roomCounterX} y1={roomCounterY} x2={roomMountX} y2={roomMountY} stroke="rgba(0,0,0,0.68)" strokeWidth={5.6 * roomScale} strokeLinecap="round" />
            <line x1={roomCounterX} y1={roomCounterY} x2={roomMountX} y2={roomMountY} stroke="#3d4557" strokeWidth={3.5 * roomScale} strokeLinecap="round" />
            <circle cx={roomCounterX} cy={roomCounterY} r={5.2 * roomScale} fill="#121620" stroke="#5b667d" strokeWidth={1.05 * roomScale} />
            <circle cx={roomPoleX} cy={roomClutchY} r={6.2 * roomScale} fill="#161b26" stroke="#64748b" strokeWidth={1.15 * roomScale} />
            <circle cx={roomPoleX} cy={roomClutchY} r={2.2 * roomScale} fill="#94a3b8" />

            {/* Shockmount stem */}
            <line x1={roomMountX} y1={roomMountY} x2={roomHeadX} y2={roomHeadY + 25 * roomScale} stroke="#2e3545" strokeWidth={3.4 * roomScale} strokeLinecap="round" />
            <circle cx={roomMountX} cy={roomMountY} r={3.8 * roomScale} fill="#171c26" stroke="#64748b" strokeWidth={0.95 * roomScale} />

            {/* Lewitt LCT 240 PRO Condenser Body (drag capsule up/down for height up past cab top!) */}
            <g
              onPointerDown={handleStartRoomHeightDrag}
              style={{ cursor: draggingMic === 'lct240' ? 'grabbing' : 'ns-resize' }}
              filter={activeTab === 'lct240' || draggingMic === 'lct240' ? 'url(#glow-sky)' : 'url(#mic-shadow)'}
            >
              <circle cx={roomHeadX} cy={roomHeadY + 10 * roomScale} r={34 * roomScale} fill="transparent" />
              <g transform={`translate(${roomHeadX}, ${roomHeadY}) scale(${roomScale})`}>
                {(activeTab === 'lct240' || draggingMic === 'lct240') && (
                  <rect x={-17} y={-15.5} width={34} height={57} rx={8} fill="none" stroke="#38bdf8" strokeWidth="1.3" strokeDasharray="3.4 2.4" />
                )}
                <ellipse cx={0} cy={25} rx={15} ry={5.5} fill="none" stroke="#2c3445" strokeWidth="2.4" />
                <line x1={-13} y1={24} x2={-8} y2={18.5} stroke="#5a657d" strokeWidth="1" />
                <line x1={13} y1={24} x2={8} y2={18.5} stroke="#5a657d" strokeWidth="1" />
                <rect
                  x={-10}
                  y={10.5}
                  width={20}
                  height={25.5}
                  rx={3}
                  fill="url(#stand-steel)"
                  stroke={activeTab === 'lct240' ? '#38bdf8' : '#454e62'}
                  strokeWidth={activeTab === 'lct240' ? 1.3 : 0.95}
                />
                <circle cx={0} cy={17} r={1.9} fill={roomMicParams.enabled ? '#38bdf8' : '#3f3f46'} />
                <text x={0} y={27.5} textAnchor="middle" fill="#cbd5e1" fontSize="4.2" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontWeight="700">
                  LCT 240
                </text>
                <rect
                  x={-10.5}
                  y={-11.5}
                  width={21}
                  height={23}
                  rx={4.2}
                  fill="#131822"
                  stroke={activeTab === 'lct240' ? '#38bdf8' : '#5c667d'}
                  strokeWidth={activeTab === 'lct240' ? 1.45 : 1.05}
                />
                <circle cx={0} cy={0} r={5.8} fill="#1e293b" stroke="#475569" strokeWidth="0.7" />
                <circle cx={0} cy={0} r={2.8} fill="#38bdf8" opacity={roomMicParams.enabled ? 0.42 : 0.12} />
                <rect x={-9.5} y={-10.5} width={19} height={21} rx={3.5} fill="url(#condenser-mesh)" />
                <rect x={-3.5} y={36} width={7} height={7} rx={1.2} fill="#0e1118" stroke="#3c4456" strokeWidth="0.75" />
              </g>
            </g>

            {/* Invisible generous hit target on tripod base for moving 2–10 ft on floor */}
            <circle cx={roomPoleX} cy={roomFloorY - 16 * roomScale} r={38 * roomScale} fill="transparent" />

            <SvgMicTag
              cx={roomHeadX}
              cy={roomHeadY - 26 * roomScale}
              label={`LCT 240 · ${roomMicParams.distanceFt.toFixed(1)} ft`}
              accent="#38bdf8"
              selected={activeTab === 'lct240' || draggingMic === 'lct240'}
              enabled={roomMicParams.enabled}
            />
          </g>
        </svg>
      </div>

      {/* MINIMAL BOTTOM-LEFT STUDIO ENGINEER CONTROL DOCK (Mic Level + Grille Distance ONLY) */}
      <div className="absolute bottom-3 left-3 z-20 w-[268px] rounded-lg border border-zinc-800/90 bg-[#090b10]/88 p-3 shadow-[0_14px_38px_rgba(0,0,0,0.85)] backdrop-blur-md">
        {/* 3-Mic Selector + Active Power Toggle */}
        <div className="mb-2.5 flex items-center justify-between gap-1.5">
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-md bg-zinc-950/90 p-0.5 ring-1 ring-zinc-800/80">
            {(
              [
                {
                  id: 'sm57',
                  label: 'SM57',
                  activeCls: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50',
                },
                {
                  id: 'lct440',
                  label: 'LCT 440',
                  activeCls: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50',
                },
                {
                  id: 'lct240',
                  label: 'LCT 240',
                  activeCls: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50',
                },
              ] as const
            ).map((tab) => {
              const isSel = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`cursor-pointer rounded px-1.5 py-1 font-mono text-[10px] font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 ${
                    isSel ? tab.activeCls : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={toggleActiveMicEnabled}
            className={`cursor-pointer rounded border px-2 py-1 font-mono text-[10px] font-semibold whitespace-nowrap transition-colors ${
              activeEnabled
                ? 'border-zinc-700 bg-zinc-900/90 text-zinc-100 hover:border-zinc-500'
                : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {activeEnabled ? 'On' : 'Off'}
          </button>
        </div>

        {/* Minimal Controls: Mic Level + Grille Distance (visual positioning handles everything else) */}
        <div className="space-y-2.5">
          {activeTab === 'sm57' && (
            <>
              <EngineerFader
                label="Mic Level"
                valueText={`${Math.round(sm57Params.level * 100)}%`}
                value={sm57Params.level}
                accentHex={activeAccent}
                onChange={(v) => onChangeSm57({ level: Math.round(v * 100) / 100 })}
              />
              <EngineerFader
                label="Grille Distance"
                valueText={formatInchesFromNorm(sm57Params.distance)}
                value={sm57Params.distance}
                accentHex={activeAccent}
                onChange={(v) => onChangeSm57({ distance: Math.round(v * 100) / 100 })}
              />
              <div className="flex items-center justify-between gap-1.5 pt-0.5 font-mono text-[10px] text-zinc-400">
                <span>Cab 2 Pan</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { label: 'L', val: -1 },
                      { label: 'C', val: 0 },
                      { label: 'R', val: 1 },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onChangeSm57({ pan: p.val })}
                      className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${
                        Math.abs((sm57Params.pan ?? 0) - p.val) < 0.05
                          ? 'border-emerald-400/70 bg-emerald-950/70 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'lct440' && (
            <>
              <EngineerFader
                label="Mic Level"
                valueText={`${Math.round(lct440Params.level * 100)}%`}
                value={lct440Params.level}
                accentHex={activeAccent}
                onChange={(v) => onChangeLct440({ level: Math.round(v * 100) / 100 })}
              />
              <EngineerFader
                label="Grille Distance"
                valueText={formatInchesFromNorm(lct440Params.distance)}
                value={lct440Params.distance}
                accentHex={activeAccent}
                onChange={(v) => onChangeLct440({ distance: Math.round(v * 100) / 100 })}
              />
              <div className="flex items-center justify-between gap-1.5 pt-0.5 font-mono text-[10px] text-zinc-400">
                <span>Cab 1 Pan</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { label: 'L', val: -1 },
                      { label: 'C', val: 0 },
                      { label: 'R', val: 1 },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onChangeLct440({ pan: p.val })}
                      className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${
                        Math.abs((lct440Params.pan ?? 0) - p.val) < 0.05
                          ? 'border-amber-400/70 bg-amber-950/70 text-amber-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'lct240' && (
            <>
              <EngineerFader
                label="Mic Level"
                valueText={`${Math.round(roomMicParams.mix * 100)}%`}
                value={roomMicParams.mix}
                accentHex={activeAccent}
                onChange={(v) => onChangeRoomMic({ mix: Math.round(v * 100) / 100 })}
              />
              <EngineerFader
                label="Room Distance"
                valueText={`${roomMicParams.distanceFt.toFixed(1)} ft`}
                value={distFtToNorm(roomMicParams.distanceFt)}
                accentHex={activeAccent}
                onChange={(v) => {
                  const distanceFt = normToDistFt(v);
                  onChangeRoomMic({ distanceFt, posX: Math.round(v * 1000) / 1000 });
                }}
              />
              <div className="flex items-center justify-between pt-0.5 font-mono text-[10px] text-zinc-400">
                <span>Room Height</span>
                <span className="tabular-nums text-sky-300">
                  {formatHeightLabel(roomPosY)}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
