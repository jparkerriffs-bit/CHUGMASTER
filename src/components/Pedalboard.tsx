import React, { useState } from 'react';
import type {
  CMoneyParams,
  Mxr109Params,
  PedalId,
  TunerSnapshot,
} from '../audio/types';
import { CMoneyPedal } from './CMoneyPedal';
import { Mxr109Pedal } from './Mxr109Pedal';

export interface BoardSlot {
  row: 0 | 1;
  col: number;
}

export type { PedalId };

interface PedalboardProps {
  cmoneyParams: CMoneyParams;
  mxr109Params: Mxr109Params;
  tunerSnapshot: TunerSnapshot;
  audioRunning: boolean;
  cmoneySlot: BoardSlot;
  mxr109Slot: BoardSlot;
  onMovePedal: (pedal: PedalId, slot: BoardSlot) => void;
  onTogglePedalPlacement: (pedal: PedalId) => void;
  onChangeCMoneyParams: (next: Partial<CMoneyParams>) => void;
  onChangeMxr109Params: (next: Partial<Mxr109Params>) => void;
  onEqDetentClick?: () => void;
}

const COLS = 6;

const RailCrossBrace: React.FC<{ leftPercent: string }> = ({ leftPercent }) => (
  <div
    aria-hidden="true"
    style={{ left: leftPercent }}
    className="pointer-events-none absolute -top-[3px] -bottom-[3px] z-0 w-9 -translate-x-1/2 rounded-[2px] border border-zinc-700/60 bg-gradient-to-r from-[#1c1d21] via-[#26282e] to-[#17181c] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_4px_10px_rgba(0,0,0,0.75)]"
  >
    <div className="mx-auto mt-1 h-[calc(100%-8px)] w-6 border-x border-black/40" />
  </div>
);

const VelcroRail: React.FC = () => (
  <div
    aria-hidden="true"
    className="pedalboard-velcro-rail relative z-[1] h-[104px] w-full rounded-[2px] border-y border-zinc-700/60 shadow-[0_8px_16px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.06)]"
  >
    <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-b from-zinc-600/35 to-transparent" />
    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-t from-black/70 to-transparent" />
  </div>
);

const SideEndRail: React.FC<{ side: 'left' | 'right' }> = ({ side }) => {
  const screwOffsets = ['top-[58px]', 'top-[215px]', 'top-[385px]', 'top-[540px]'];

  return (
    <div
      aria-hidden="true"
      className={`pedalboard-aluminum-rail relative z-10 w-[26px] shrink-0 border-y border-zinc-300/60 shadow-[0_14px_30px_rgba(0,0,0,0.7)] ${
        side === 'left'
          ? 'rounded-l-[6px] border-l border-white/40'
          : 'rounded-r-[6px] border-r border-zinc-500/50'
      }`}
    >
      <div
        className={`absolute inset-y-1 w-[4px] bg-black/30 ${
          side === 'left' ? 'right-0' : 'left-0'
        }`}
      />

      {screwOffsets.map((pos, idx) => (
        <div
          key={idx}
          className={`absolute left-1/2 flex h-3 w-3 -translate-x-1/2 items-center justify-center rounded-full bg-zinc-400 shadow-[inset_0_1px_2px_rgba(0,0,0,0.75)] ring-1 ring-white/50 ${pos}`}
        >
          <div className="h-1.5 w-1.5 rounded-full bg-zinc-700" />
        </div>
      ))}
    </div>
  );
};

const PlacementToggle: React.FC<{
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
          ? `Move ${pedalName} After Amp (FX Loop)`
          : `Move ${pedalName} In Front of Amp`
      }
      className={`absolute -bottom-[21px] left-1/2 z-20 -translate-x-1/2 cursor-pointer rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider uppercase whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
        isFront
          ? 'border-emerald-500/45 bg-emerald-950/85 text-emerald-300 hover:border-emerald-400 hover:bg-emerald-900/90'
          : 'border-amber-500/45 bg-amber-950/85 text-amber-300 hover:border-amber-400 hover:bg-amber-900/90'
      }`}
    >
      {isFront ? 'Front of Amp ▾' : '▴ After Amp'}
    </button>
  );
};

export const Pedalboard: React.FC<PedalboardProps> = ({
  cmoneyParams,
  mxr109Params,
  tunerSnapshot,
  audioRunning,
  cmoneySlot,
  mxr109Slot,
  onMovePedal,
  onTogglePedalPlacement,
  onChangeCMoneyParams,
  onChangeMxr109Params,
  onEqDetentClick,
}) => {
  const [selectedPedal, setSelectedPedal] = useState<PedalId>('cmoney');

  const isSameSlot = (a: BoardSlot, b: BoardSlot) => a.row === b.row && a.col === b.col;

  const selectedLabel = selectedPedal === 'cmoney' ? 'CMONEY' : '6-BAND EQ';

  const renderRow = (row: 0 | 1) => {
    const isFront = row === 0;
    return (
      <div className="flex w-full flex-col">
        {/* Signal Chain Row Header */}
        <div className="mb-1.5 flex items-center justify-between px-4 font-mono text-[10px] tracking-wider uppercase">
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                isFront ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className={isFront ? 'font-bold text-emerald-300' : 'font-bold text-amber-300'}>
              {isFront ? 'In Front of Amp (Pre-Amp)' : 'After Amp (Post / FX Loop)'}
            </span>
          </div>
          <span className="text-zinc-500">
            {isFront ? 'Guitar → Left-to-Right → Amp In' : 'Amp Out → Left-to-Right → Cabinet'}
          </span>
        </div>

        <div className="relative flex w-full flex-col">
          <div className="relative flex flex-col gap-[30px]">
            <RailCrossBrace leftPercent="31%" />
            <RailCrossBrace leftPercent="69%" />
            <VelcroRail />
            <VelcroRail />
          </div>

          <div className="absolute inset-0 z-10 grid grid-cols-6 items-center gap-3 px-4">
            {(() => {
              const cells: React.ReactNode[] = [];
              for (let col = 0; col < COLS; col++) {
                const slot: BoardSlot = { row, col };

                if (isSameSlot(cmoneySlot, slot)) {
                  cells.push(
                    <div
                      key={col}
                      onPointerDown={() => setSelectedPedal('cmoney')}
                      className="relative flex items-center justify-center"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-1 top-2 bottom-0 rounded-[14px] bg-black/65 blur-md"
                      />
                      <CMoneyPedal
                        params={cmoneyParams}
                        tuner={tunerSnapshot}
                        audioRunning={audioRunning}
                        onChangeParams={onChangeCMoneyParams}
                        scale={0.45}
                      />
                      <PlacementToggle
                        row={row}
                        pedalName="CMoney"
                        onToggle={() => onTogglePedalPlacement('cmoney')}
                      />
                    </div>
                  );
                  continue;
                }

                if (isSameSlot(mxr109Slot, slot)) {
                  cells.push(
                    <div
                      key={col}
                      onPointerDown={() => setSelectedPedal('mxr109')}
                      className="relative flex items-center justify-center"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-1 top-2 bottom-0 rounded-[14px] bg-black/65 blur-md"
                      />
                      <Mxr109Pedal
                        params={mxr109Params}
                        audioRunning={audioRunning}
                        onChangeParams={onChangeMxr109Params}
                        onDetentClick={onEqDetentClick}
                        scale={0.45}
                      />
                      <PlacementToggle
                        row={row}
                        pedalName="6-Band EQ"
                        onToggle={() => onTogglePedalPlacement('mxr109')}
                      />
                    </div>
                  );
                  continue;
                }

                cells.push(
                  <button
                    key={col}
                    type="button"
                    onClick={() => onMovePedal(selectedPedal, slot)}
                    aria-label={`Move ${selectedLabel} to ${isFront ? 'In Front of Amp' : 'After Amp'}, slot ${col + 1}`}
                    className="group relative flex h-[238px] cursor-pointer items-center justify-center rounded-lg border border-transparent transition-colors hover:border-white/15 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    <span className="pointer-events-none font-mono text-[10px] font-medium tracking-wider text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100">
                      MOVE {selectedLabel}
                    </span>
                  </button>
                );
              }
              return cells;
            })()}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full overflow-x-auto py-2">
      <div className="mx-auto flex min-w-[960px] max-w-[1060px] flex-col items-center">
        <div
          className="relative flex w-full items-stretch rounded-[8px] p-1"
          style={{
            boxShadow:
              '0 36px 70px -15px rgba(0, 0, 0, 0.92), 0 12px 24px -8px rgba(0, 0, 0, 0.8)',
          }}
        >
          <SideEndRail side="left" />

          <div className="relative flex flex-1 flex-col gap-[38px] bg-[#08090c] pt-3 pb-7 shadow-[inset_0_0_28px_rgba(0,0,0,0.95)]">
            {renderRow(0)}
            {renderRow(1)}
          </div>

          <SideEndRail side="right" />
        </div>
      </div>
    </div>
  );
};
