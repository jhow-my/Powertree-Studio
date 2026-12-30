import React, { useState, useMemo } from 'react';
import {
  SubDistributionBoard,
  CableBusductBoard,
  DistributionBoard,
  VoltageSystem,
  CableScheduleEntry,
} from '../types/electrical';
import {
  getStepCableSize,
  getStepBreakerSize,
  getDbVoltageDropValidation,
  getSubDbVoltageDropValidation,
  normalizeUtilizationDecimal,
} from '../utils/electricalCalculations';
import { inferBoardFloorLevel, buildBuildingFloorScale } from '../utils/floorLevelUtils';
import { NumericInput } from './NumericInput';
import {
  Trash2,
  Copy,
  ShieldCheck,
  Cable,
  ArrowRight,
  Scale,
  CheckCircle2,
  AlertTriangle,
  GripVertical,
  Zap,
  ArrowLeftRight,
} from 'lucide-react';

interface SubDbViewProps {
  subDbs: SubDistributionBoard[];
  cableBusducts?: CableBusductBoard[];
  dbs: DistributionBoard[];
  selectedSubDbId: string;
  onUpdateSubDb: (updated: SubDistributionBoard) => void;
  onAddSubDb: () => void;
  onNavigateToDb: (dbId: string) => void;
  onNavigateToCableBusduct?: (cbId: string) => void;
  onNavigateToMsb?: (msbId?: string) => void;
  onAutoBalanceSubDb?: (subDbId: string, priorityOrder?: ('R' | 'Y' | 'B')[], cycleIndex?: number) => void;
  voltageSystem: VoltageSystem;
  onUpdateDb?: (updated: DistributionBoard) => void;
  onDuplicateDb?: (db: DistributionBoard) => void;
  onDeleteDb?: (dbId: string) => void;
  onReorderDbs?: (reorderedDbs: DistributionBoard[]) => void;
  msbs?: import('../types/electrical').MainSwitchBoard[];
  cableSchedule?: CableScheduleEntry[];
  floorLevels?: string[];
  onConvertToCableBusduct?: (subDbId: string) => void;
}

export const SubDbView: React.FC<SubDbViewProps> = ({
  subDbs,
  cableBusducts = [],
  dbs,
  selectedSubDbId,
  onUpdateSubDb,
  onAddSubDb,
  onNavigateToDb,
  onAutoBalanceSubDb,
  voltageSystem: _voltageSystem,
  onUpdateDb,
  onDuplicateDb,
  onDeleteDb,
  onReorderDbs,
  msbs = [],
  cableSchedule,
  floorLevels,
  onConvertToCableBusduct,
}) => {
  const currentSubDb = subDbs.find((s) => s.id === selectedSubDbId) || subDbs[0];
  const [balanceMessage, setBalanceMessage] = useState<string | null>(null);
  const [autoBalanceCount, setAutoBalanceCount] = useState<number>(0);

  // Drag and Drop state for Feeder Schedule reordering (strictly initiated via Drag Handle)
  const [draggedDbIndex, setDraggedDbIndex] = useState<number | null>(null);
  const [dragOverDbIndex, setDragOverDbIndex] = useState<number | null>(null);
  const [canDragDbIndex, setCanDragDbIndex] = useState<number | null>(null);

  const handleDbDragStart = (e: React.DragEvent, index: number) => {
    if (feederSortDirection !== 'none') {
      e.preventDefault();
      return;
    }
    if (canDragDbIndex !== index) {
      e.preventDefault();
      return;
    }
    const targetTag = (e.target as HTMLElement).tagName;
    if (['INPUT', 'SELECT', 'BUTTON', 'OPTION', 'TEXTAREA'].includes(targetTag)) {
      e.preventDefault();
      return;
    }
    setDraggedDbIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDbDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedDbIndex !== null && draggedDbIndex !== index) {
      setDragOverDbIndex(index);
    }
  };

  const handleDbDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedDbIndex !== null && draggedDbIndex !== targetIndex && onReorderDbs) {
      const currentLinked = [...linkedDbs];
      const [moved] = currentLinked.splice(draggedDbIndex, 1);
      currentLinked.splice(targetIndex, 0, moved);

      // Re-map into global dbs array preserving positions of other DBs
      let linkedIdx = 0;
      const newDbs = dbs.map((db) => {
        if (db.subDbId === currentSubDb.id) {
          const item = currentLinked[linkedIdx];
          linkedIdx++;
          return item;
        }
        return db;
      });
      onReorderDbs(newDbs);
    }
    setDraggedDbIndex(null);
    setDragOverDbIndex(null);
    setCanDragDbIndex(null);
  };

  const handleDbDragEnd = () => {
    setDraggedDbIndex(null);
    setDragOverDbIndex(null);
    setCanDragDbIndex(null);
  };

  // Linked DBs for this Sub-DB, maintaining user's custom sequence in dbs
  const linkedDbs = useMemo(() => {
    if (!currentSubDb) return [];
    return dbs.filter((db) => db.subDbId === currentSubDb.id);
  }, [dbs, currentSubDb]);

  // Column sorting state for Feeder Schedule ("Board Code")
  const [feederSortDirection, setFeederSortDirection] = useState<'none' | 'asc' | 'desc'>('none');

  const toggleFeederSort = () => {
    setFeederSortDirection((prev) => {
      if (prev === 'none') return 'asc';
      if (prev === 'asc') return 'desc';
      return 'none';
    });
  };

  // Sorted Linked DBs list (natural alphanumeric sorting A-Z and Z-A, or default original order)
  const sortedLinkedDbs = useMemo(() => {
    if (feederSortDirection === 'none') {
      return linkedDbs;
    }
    return [...linkedDbs].sort((a, b) => {
      const cmp = (a.code || '').localeCompare(b.code || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return feederSortDirection === 'asc' ? cmp : -cmp;
    });
  }, [linkedDbs, feederSortDirection]);

  const unlinkedDbs = useMemo(() => {
    if (!currentSubDb) return [];
    return dbs.filter((db) => db.subDbId !== currentSubDb.id);
  }, [dbs, currentSubDb]);

  const currentSubDbFloor = currentSubDb ? inferBoardFloorLevel(currentSubDb) : 'G';
  const levelOptions = useMemo(() => {
    const base =
      floorLevels && floorLevels.length > 0
        ? floorLevels
        : buildBuildingFloorScale(
            [
              ...subDbs.map((s) => inferBoardFloorLevel(s)),
              ...dbs.map((d) => inferBoardFloorLevel(d)),
            ],
            true
          );
    if (currentSubDb && !base.includes(currentSubDbFloor)) {
      return [...base, currentSubDbFloor];
    }
    return base;
  }, [floorLevels, subDbs, dbs, currentSubDb, currentSubDbFloor]);

  if (!currentSubDb) {
    return (
      <div className="p-8 text-center text-slate-600 dark:text-white/60 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none">
        <p className="font-mono text-sm">No Sub-Distribution Board created yet.</p>
        <button
          onClick={onAddSubDb}
          className="mt-3 px-4 py-2 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase text-xs cursor-pointer transition-colors"
        >
          Create First Sub-DB
        </button>
      </div>
    );
  }

  // Phase currents from aggregate phase balance tracking
  const pR = currentSubDb.phaseBalance?.phaseR?.currentAmps || 0;
  const pY = currentSubDb.phaseBalance?.phaseY?.currentAmps || 0;
  const pB = currentSubDb.phaseBalance?.phaseB?.currentAmps || 0;
  const maxPhaseAmps = Math.max(1, pR, pY, pB);
  const maxPhaseLabel = pR >= pY && pR >= pB ? 'R' : pY >= pB ? 'Y' : 'B';

  // Dynamic Color Logic: matches highest current (amperage) phase Max(I_R, I_Y, I_B)
  const maxPhaseCurrent = Math.max(pR, pY, pB);
  let highestAmperagePhase: 'R' | 'Y' | 'B' = 'R';
  let threePhaseIncomerBarColor = 'bg-red-500';

  if (pR === maxPhaseCurrent) {
    highestAmperagePhase = 'R';
    threePhaseIncomerBarColor = 'bg-red-500';
  } else if (pY === maxPhaseCurrent) {
    highestAmperagePhase = 'Y';
    threePhaseIncomerBarColor = 'bg-yellow-500';
  } else {
    highestAmperagePhase = 'B';
    threePhaseIncomerBarColor = 'bg-blue-500';
  }

  const handleAutoBalance = () => {
    const nextCount = autoBalanceCount + 1;
    setAutoBalanceCount(nextCount);

    const cycle = ((nextCount - 1) % 3) + 1;
    const cycleIndex = (nextCount - 1) % 3;

    if (onAutoBalanceSubDb) {
      onAutoBalanceSubDb(currentSubDb.id, undefined, cycleIndex);
    }
    setBalanceMessage(
      `Auto-Balanced (Bottom-Up Pattern ${cycle}/3): Downstream DBs balanced locally first, then staggered across Sub-DB phases.`
    );
    setTimeout(() => setBalanceMessage(null), 5000);
  };

  return (
    <div className="flex flex-col gap-2.5 lg:flex-1 lg:min-h-0">
      {/* TOP ROW: 3-Column Board Parameters & Load Summary Strip */}
      <section
        aria-label="Sub-DB parameters and load summary"
        className="w-full shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 p-2 grid grid-cols-1 lg:grid-cols-3 gap-2.5 items-stretch shadow-xs dark:shadow-none"
      >
        {/* Card 1 - Input Panel */}
        <div className="min-w-0 flex flex-col justify-between gap-1.5 py-0.5">
            <div>
              <div className="flex items-center justify-between gap-2 flex-nowrap">
                <input
                  type="text"
                  value={currentSubDb.code}
                  onChange={(e) => onUpdateSubDb({ ...currentSubDb, code: e.target.value })}
                  className="font-display font-bold text-base sm:text-[17px] text-amber-700 dark:text-[#ffb800] bg-transparent border-b border-dashed border-slate-300 dark:border-white/28 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none min-w-0 flex-1 py-0 leading-tight tracking-tight"
                  title="Sub-DB Name"
                />
                <div className="shrink-0 flex items-center gap-1 flex-nowrap">
                  {onConvertToCableBusduct && (
                    <button
                      type="button"
                      onClick={() => onConvertToCableBusduct(currentSubDb.id)}
                      className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-colors inline-flex items-center gap-1 bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/50 hover:bg-sky-100 dark:hover:bg-[#38bdf8]/20 whitespace-nowrap leading-none"
                      title="Click to convert this Sub-DB to a Level 1.5 Branch-Cable"
                    >
                      <span>Sub-DB</span>
                      <ArrowLeftRight className="w-2.5 h-2.5 opacity-75" />
                    </button>
                  )}
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border inline-flex items-center bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/50 whitespace-nowrap leading-none">
                    <span>3-Phase</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Parameters Rows: Label (Col 1) | Control (Col 2) */}
            <div className="space-y-1 text-xs">
              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] font-medium leading-tight">
                  Level:
                </label>
                <select
                  value={currentSubDbFloor}
                  onChange={(e) => onUpdateSubDb({ ...currentSubDb, floorLevel: e.target.value })}
                  className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none font-medium cursor-pointer"
                  aria-label="Sub-DB Floor Level"
                >
                  {levelOptions.map((flr) => (
                    <option key={flr} value={flr} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                      {flr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Group Diversity (DF):
                </label>
                <div className="flex items-center gap-1 min-w-0">
                  <NumericInput
                    step={0.05}
                    min={0.1}
                    max={1.0}
                    fallbackValue={0.9}
                    value={currentSubDb.groupDiversityFactor ?? 0.9}
                    onChange={(val) => {
                      onUpdateSubDb({
                        ...currentSubDb,
                        groupDiversityFactor: val,
                      });
                    }}
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    aria-label="Sub-DB Group Diversity Factor"
                  />
                  <span className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0">
                    ({(((currentSubDb.groupDiversityFactor ?? 0.9)) * 100).toFixed(0)}%)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Utilization:
                </label>
                {(() => {
                  const subUtilVal = normalizeUtilizationDecimal(
                    currentSubDb.utilizationPercent,
                    currentSubDb.safetyMarginPercent,
                    0.8
                  );
                  return (
                    <div className="flex items-center gap-1 min-w-0">
                      <NumericInput
                        step={0.05}
                        min={0.1}
                        max={1.0}
                        fallbackValue={0.8}
                        allowDecimals={true}
                        value={subUtilVal}
                        onChange={(val) => {
                          onUpdateSubDb({
                            ...currentSubDb,
                            utilizationPercent: val,
                            safetyMarginPercent: val,
                          });
                        }}
                        className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                        aria-label="Sub-DB Utilization"
                      />
                      <span
                        className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0"
                        title="Protective breaker sizing: Required Breaker Capacity ≥ I_SB / Utilization"
                      >
                        ({Math.round(subUtilVal * 100)}%)
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] font-medium leading-tight">
                  Fed From:
                </label>
                {(() => {
                  const parentCb = currentSubDb.cableBusductId
                    ? cableBusducts.find(
                        (cb) =>
                          cb.id === currentSubDb.cableBusductId ||
                          cb.code?.toLowerCase() === currentSubDb.cableBusductId?.toLowerCase()
                      )
                    : undefined;
                  const fedFromValue = parentCb
                    ? parentCb.id
                    : (currentSubDb.msbId || (msbs?.[0]?.id || 'msb-main'));

                  return (
                    <select
                      value={fedFromValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        const chosenCb = cableBusducts.find((cb) => cb.id === val);
                        if (chosenCb) {
                          onUpdateSubDb({
                            ...currentSubDb,
                            cableBusductId: chosenCb.id,
                            msbId: chosenCb.msbId || currentSubDb.msbId,
                            upstreamSourceType: 'CABLE_BUSDUCT',
                          });
                        } else {
                          onUpdateSubDb({
                            ...currentSubDb,
                            cableBusductId: undefined,
                            msbId: val,
                            upstreamSourceType: 'MSB',
                          });
                        }
                      }}
                      className="w-full min-w-0 bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none font-mono font-medium cursor-pointer"
                      aria-label="Sub-DB Fed From"
                    >
                      <optgroup label="Main Switchboards (MSB)" className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">
                        {(msbs.length > 0 ? msbs : [{ id: 'msb-main', code: 'MSB-01', name: 'Main Switchboard' }]).map((m, mIdx) => (
                          <option key={`subdb-fed-msb-${m.id || m.code}-${mIdx}`} value={m.id} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                            Direct from {m.code}
                          </option>
                        ))}
                      </optgroup>
                      {cableBusducts.length > 0 && (
                        <optgroup label="Branch-Cable (Level 1.5)" className="bg-white dark:bg-black text-indigo-700 dark:text-[#a5b4fc]">
                          {cableBusducts.map((cb) => (
                            <option key={cb.id} value={cb.id} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                              {cb.code}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  );
                })()}
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] font-medium leading-tight">
                  Cable Length:
                </label>
                <div className="flex items-center gap-1 min-w-0">
                  <NumericInput
                    min={1}
                    max={2000}
                    step={1}
                    allowDecimals={false}
                    fallbackValue={35}
                    value={currentSubDb.cableLengthMeters ?? 35}
                    onChange={(val) => {
                      onUpdateSubDb({
                        ...currentSubDb,
                        cableLengthMeters: val,
                      });
                    }}
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    title="Route length of incoming sub-main cable from MSB to this Sub-DB (meters)"
                    aria-label="Cable length in meters"
                  />
                  <span className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap shrink-0">
                    m
                  </span>
                </div>
              </div>
            </div>
          </div>

        {/* Card 2 - Calculated Incomer */}
        <div className="min-w-0 bg-slate-50 dark:bg-[#070a0f] p-2 border border-slate-200 dark:border-white/20 flex flex-col justify-between gap-1.5">
            <div className="text-xs pb-1 border-b border-slate-200 dark:border-white/15 flex items-center justify-between">
              <span className="font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-[#f0f4f8]">
                Calculated Incomer
              </span>
              {/* Incomer Conductor Material Switcher: Copper (Cu) vs Aluminium (Al) */}
              <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
                <button
                  type="button"
                  onClick={() => {
                    const nextMat = 'COPPER';
                    if ((currentSubDb.incomerConductorMaterial || 'COPPER') !== nextMat) {
                      onUpdateSubDb({
                        ...currentSubDb,
                        incomerConductorMaterial: nextMat,
                        manualIncomerCable: undefined,
                        manualIncomerBreakerRating: undefined,
                      });
                    }
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
                    (currentSubDb.incomerConductorMaterial || 'COPPER') === 'COPPER'
                      ? 'bg-[#ffb800] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Switch incomer feeder conductor to Copper (Cu)"
                >
                  Cu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextMat = 'ALUMINIUM';
                    if (currentSubDb.incomerConductorMaterial !== nextMat) {
                      onUpdateSubDb({
                        ...currentSubDb,
                        incomerConductorMaterial: nextMat,
                        manualIncomerCable: undefined,
                        manualIncomerBreakerRating: undefined,
                      });
                    }
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
                    currentSubDb.incomerConductorMaterial === 'ALUMINIUM'
                      ? 'bg-[#38bdf8] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Switch incomer feeder conductor to Aluminium (Al)"
                >
                  Al
                </button>
              </div>
            </div>

            {/* Breaker & Cable Recommendations without subtitles */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-1.5 min-h-[24px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#34d399] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] font-mono truncate" title={currentSubDb.incomerBreaker?.description}>
                    {currentSubDb.incomerBreaker?.description || 'Pending calculation'}
                  </span>
                  <span
                    className={`px-1 py-0.5 text-[9.5px] font-bold font-mono border shrink-0 leading-none ${
                      currentSubDb.incomerConductorMaterial === 'ALUMINIUM'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/40'
                        : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/40'
                    }`}
                  >
                    {currentSubDb.incomerConductorMaterial === 'ALUMINIUM' ? 'Al' : 'Cu'}
                  </span>
                  {currentSubDb.manualIncomerBreakerRating !== undefined && (
                    <button
                      type="button"
                      onClick={() => onUpdateSubDb({ ...currentSubDb, manualIncomerBreakerRating: undefined })}
                      className="px-1 py-0.5 text-[9.5px] font-mono font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Breaker rating has been manually adjusted. Click to reset to auto-calculated sizing."
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Manual Breaker Size Adjustment Controls (-) and (+) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentSubDb.incomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'DOWN', true, cableSchedule, currentSubDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateSubDb({ ...currentSubDb, manualIncomerBreakerRating: next.breakerRating });
                    }}
                    disabled={!getStepBreakerSize(currentSubDb.incomerBreaker?.rating || 0, 'DOWN', true, cableSchedule, currentSubDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-200 dark:hover:bg-white/10 active:bg-slate-300 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down breaker size to smaller rating in Breaker Schedule"
                    aria-label="Step down breaker size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentSubDb.incomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'UP', true, cableSchedule, currentSubDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateSubDb({ ...currentSubDb, manualIncomerBreakerRating: next.breakerRating });
                    }}
                    disabled={!getStepBreakerSize(currentSubDb.incomerBreaker?.rating || 0, 'UP', true, cableSchedule, currentSubDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-[#ffb800] hover:border-[#ffb800] hover:text-black active:bg-amber-300 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black disabled:hover:text-slate-900 dark:disabled:hover:text-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step up breaker size to next rating in Breaker Schedule"
                    aria-label="Step up breaker size"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 min-h-[24px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Cable className="w-3.5 h-3.5 text-sky-600 dark:text-[#38bdf8] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] font-mono truncate" title={currentSubDb.incomerCable}>
                    {currentSubDb.incomerCable || 'Pending calculation'}
                  </span>
                  <span
                    className={`px-1 py-0.5 text-[9.5px] font-bold font-mono border shrink-0 leading-none ${
                      currentSubDb.incomerConductorMaterial === 'ALUMINIUM'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/40'
                        : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/40'
                    }`}
                  >
                    {currentSubDb.incomerConductorMaterial === 'ALUMINIUM' ? 'Al' : 'Cu'}
                  </span>
                  {currentSubDb.manualIncomerCable && (
                    <button
                      type="button"
                      onClick={() => onUpdateSubDb({ ...currentSubDb, manualIncomerCable: undefined })}
                      className="px-1 py-0.5 text-[9.5px] font-mono font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Cable size has been manually adjusted. Click to reset to auto-calculated size."
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Manual Cable Size Adjustment Controls (-) and (+) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepCableSize(currentSubDb.incomerCable, 'DOWN', true, currentSubDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateSubDb({ ...currentSubDb, manualIncomerCable: next });
                    }}
                    disabled={!getStepCableSize(currentSubDb.incomerCable, 'DOWN', true, currentSubDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-200 dark:hover:bg-white/10 active:bg-slate-300 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down cable size to smaller standard rating"
                    aria-label="Step down cable size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepCableSize(currentSubDb.incomerCable, 'UP', true, currentSubDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateSubDb({ ...currentSubDb, manualIncomerCable: next });
                    }}
                    disabled={!getStepCableSize(currentSubDb.incomerCable, 'UP', true, currentSubDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-[#ffb800] hover:border-[#ffb800] hover:text-black active:bg-amber-300 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black disabled:hover:text-slate-900 dark:disabled:hover:text-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step up cable size to next standard rating (mitigate voltage drop)"
                    aria-label="Step up cable size"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Voltage Drop Information (BS 7671 / IEC 60364) */}
              {(() => {
                const isSbBreakerBasis = (currentSubDb.voltageDropBasis || 'BREAKER') === 'BREAKER';
                const sbBreakerAmps = currentSubDb.incomerBreaker?.rating || currentSubDb.incomerCurrentAmps;
                const sbActiveCurrent = isSbBreakerBasis ? sbBreakerAmps : currentSubDb.incomerCurrentAmps;
                const parentCb = currentSubDb.cableBusductId
                  ? cableBusducts.find((c) => c.id === currentSubDb.cableBusductId)
                  : undefined;
                const sbVdCheck = getSubDbVoltageDropValidation(currentSubDb, parentCb);

                const handleToggleBasis = () => {
                  const nextBasis = isSbBreakerBasis ? 'DESIGN' : 'BREAKER';
                  onUpdateSubDb({
                    ...currentSubDb,
                    voltageDropBasis: nextBasis,
                  });
                };

                return (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1">
                    <div className="flex items-center justify-between gap-1.5 min-h-[20px] leading-tight">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-[#f0f4f8]/80 min-w-0">
                        <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffb800] shrink-0" />
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-white/75 whitespace-nowrap">
                          Voltage Drop
                        </span>
                        <span
                          className="text-[9.5px] font-mono px-1 py-0.5 font-semibold bg-white dark:bg-black text-amber-800 dark:text-[#ffb800] border border-slate-300 dark:border-white/28 cursor-pointer hover:border-amber-600 dark:hover:border-[#ffb800] leading-none shrink-0"
                          onClick={handleToggleBasis}
                          title={`Calculation basis: ${isSbBreakerBasis ? 'Breaker Rating (I)' : 'Base Design Current (Ib)'}. Click to toggle.`}
                        >
                          via {isSbBreakerBasis ? 'I' : 'Ib'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                            sbVdCheck.status === 'EXCEEDED'
                              ? 'text-rose-700 dark:text-[#fb7185]'
                              : sbVdCheck.status === 'ACCEPTABLE'
                              ? 'text-amber-700 dark:text-[#ffb800]'
                              : 'text-emerald-700 dark:text-[#34d399]'
                          }`}
                        >
                          {(currentSubDb.voltageDropPercent ?? 0).toFixed(2)}% drop
                        </span>

                        {sbVdCheck.status === 'OPTIMAL' ? (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border border-emerald-400 dark:border-[#34d399]/50 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={
                              parentCb
                                ? `Fed from ${parentCb.code} (${(parentCb.voltageDropPercent ?? 0).toFixed(2)}%). Cumulative ΔV: ${sbVdCheck.cumulativeVdPercent.toFixed(2)}%. Remaining budget for DBs: ${Math.max(0, 4.0 - sbVdCheck.cumulativeVdPercent).toFixed(2)}%.`
                                : `Fed directly from MSB. Remaining budget for downstream DBs: ${Math.max(0, 4.0 - (currentSubDb.voltageDropPercent ?? 0)).toFixed(2)}%.`
                            }
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-700 dark:text-[#34d399]" />
                            <span>{sbVdCheck.indicatorLabel}</span>
                          </span>
                        ) : sbVdCheck.status === 'ACCEPTABLE' ? (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={
                              parentCb
                                ? `Fed from ${parentCb.code} (${(parentCb.voltageDropPercent ?? 0).toFixed(2)}%). Cumulative ΔV: ${sbVdCheck.cumulativeVdPercent.toFixed(2)}%. Remaining budget for DBs: ${Math.max(0, 4.0 - sbVdCheck.cumulativeVdPercent).toFixed(2)}%.`
                                : `Fed directly from MSB. Remaining budget for downstream DBs: ${Math.max(0, 4.0 - (currentSubDb.voltageDropPercent ?? 0)).toFixed(2)}%.`
                            }
                          >
                            <AlertTriangle className="w-3 h-3 text-amber-700 dark:text-[#ffb800]" />
                            <span>{sbVdCheck.indicatorLabel}</span>
                          </span>
                        ) : (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border border-rose-400 dark:border-[#fb7185]/60 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={`Voltage drop exceeds ${sbVdCheck.allowableLimit.toFixed(2)}% allowable limit! Upsize cable using (+) button or shorten run.`}
                          >
                            <AlertTriangle className="w-3 h-3 text-rose-700 dark:text-[#fb7185]" />
                            <span>{sbVdCheck.indicatorLabel}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={handleToggleBasis}
                      className="text-[10px] font-mono text-slate-600 dark:text-white/60 leading-tight tabular-nums cursor-pointer hover:text-amber-700 dark:hover:text-[#ffb800] transition-colors select-none truncate"
                      title={`Voltage drop factor per BS 7671 Table 4E4B (Copper) / Table 4J4B (Aluminium). Material: ${(currentSubDb.incomerConductorMaterial || 'COPPER') === 'ALUMINIUM' ? 'Aluminium (Al)' : 'Copper (Cu)'}. Click to toggle calculation basis between Breaker Rating (I: ${sbBreakerAmps}A) and Design Current (Ib: ${currentSubDb.incomerCurrentAmps.toFixed(1)}A).`}
                    >
                      {(currentSubDb.voltageDropMvPerAmpMeter !== undefined && Math.round(currentSubDb.voltageDropMvPerAmpMeter * 100) !== currentSubDb.voltageDropMvPerAmpMeter * 100) ? currentSubDb.voltageDropMvPerAmpMeter.toFixed(3) : (currentSubDb.voltageDropMvPerAmpMeter ?? 0).toFixed(2)} mV/A/m × {sbActiveCurrent.toFixed(1)}A × {currentSubDb.cableLengthMeters ?? 35}m = <strong className="text-slate-900 dark:text-[#f0f4f8] font-semibold">{(currentSubDb.voltageDropV ?? 0).toFixed(2)} V</strong>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

        {/* Card 3 - Phase Balance System */}
        <div className="min-w-0 bg-slate-50 dark:bg-[#070a0f] p-2 border border-slate-200 dark:border-white/20 flex flex-col justify-between gap-1.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1.5 flex-nowrap">
                <div className="flex items-center gap-1 min-w-0">
                  <Scale className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffb800] shrink-0" />
                  <span className="text-[11px] xl:text-xs font-mono font-bold uppercase tracking-tight xl:tracking-wide text-slate-900 dark:text-[#f0f4f8] whitespace-nowrap truncate">Phase Balance (R-Y-B)</span>
                </div>
                <button
                  type="button"
                  onClick={handleAutoBalance}
                  className="shrink-0 whitespace-nowrap text-[10px] font-mono font-bold uppercase tracking-tight xl:tracking-wide text-black bg-[#ffb800] hover:bg-amber-300 px-2 py-0.5 transition-colors cursor-pointer flex items-center gap-1 leading-tight"
                  title="Dynamically balance circuits across all downstream Final DBs to optimize Sub-DB symmetry"
                >
                  Auto-Balance
                </button>
              </div>

              {/* Live Graphical Bar Graphs for R, Y, B */}
              <div className="space-y-0.5 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-3.5 text-rose-700 dark:text-[#fb7185] font-bold text-center text-[11px]">R</span>
                  <div className="flex-1 bg-slate-200 dark:bg-white/10 h-2 overflow-hidden">
                    <div
                      className="bg-rose-500 h-full transition-all duration-300"
                      style={{ width: `${(pR / maxPhaseAmps) * 100}%` }}
                    />
                  </div>
                  <span className="w-16 text-right text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums font-medium whitespace-nowrap">
                    {pR.toFixed(1)} A
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-3.5 text-amber-700 dark:text-[#ffb800] font-bold text-center text-[11px]">Y</span>
                  <div className="flex-1 bg-slate-200 dark:bg-white/10 h-2 overflow-hidden">
                    <div
                      className="bg-amber-500 dark:bg-[#ffb800] h-full transition-all duration-300"
                      style={{ width: `${(pY / maxPhaseAmps) * 100}%` }}
                    />
                  </div>
                  <span className="w-16 text-right text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums font-medium whitespace-nowrap">
                    {pY.toFixed(1)} A
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-3.5 text-blue-700 dark:text-[#60a5fa] font-bold text-center text-[11px]">B</span>
                  <div className="flex-1 bg-slate-200 dark:bg-white/10 h-2 overflow-hidden">
                    <div
                      className="bg-sky-500 h-full transition-all duration-300"
                      style={{ width: `${(pB / maxPhaseAmps) * 100}%` }}
                    />
                  </div>
                  <span className="w-16 text-right text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums font-medium whitespace-nowrap">
                    {pB.toFixed(1)} A
                  </span>
                </div>
              </div>
            </div>

            {/* Incomer Load & Metrics Section at lowest position of Phase Balance card */}
            <div className="pt-1.5 border-t border-slate-200 dark:border-white/15">
              <div className="space-y-0.5 text-[10.5px] font-mono leading-tight tracking-tight">
                <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                  <span className="min-w-0">Connected Load:</span>
                  <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                    <span className="font-bold text-slate-900 dark:text-white text-[11px]">{currentSubDb.connectedLoadKW.toFixed(2)} kW</span>
                    <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                    <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentSubDb.connectedLoadKVA.toFixed(2)} kVA</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                  <span className="min-w-0">Maximum Demand:</span>
                  <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                    <span className="font-bold text-amber-700 dark:text-[#ffb800] text-[11px]">{currentSubDb.maximumDemandKW.toFixed(2)} kW</span>
                    <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                    <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentSubDb.maximumDemandKVA.toFixed(2)} kVA</span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between text-slate-600 dark:text-white/65 gap-1 min-h-[16px]">
                  <span className="shrink-0">Design Current:</span>
                  <div className="tabular-nums text-right min-w-0 flex flex-wrap justify-end items-baseline gap-x-0.5">
                    <span className="font-bold text-slate-900 dark:text-white text-[11px] whitespace-nowrap">{currentSubDb.incomerCurrentAmps.toFixed(1)} A</span>
                    <span className="text-slate-500 dark:text-white/60 text-[10px] font-normal whitespace-nowrap">
                      Max ({maxPhaseLabel})
                    </span>
                    {currentSubDb.incomerBreaker?.rating ? (
                      <span className="whitespace-nowrap">
                        <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                        <span className="text-slate-800 dark:text-[#f0f4f8]/85 font-medium text-[10px]">
                          {((currentSubDb.incomerCurrentAmps / currentSubDb.incomerBreaker.rating) * 100).toFixed(0)}% of In ({currentSubDb.incomerBreaker.rating}A)
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        {balanceMessage && (
          <div className="lg:col-span-3 p-2.5 bg-emerald-50 dark:bg-[#032616] border border-emerald-400 dark:border-[#34d399]/50 text-xs text-emerald-700 dark:text-[#34d399] font-mono flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-[#34d399] shrink-0" />
            <span>{balanceMessage}</span>
          </div>
        )}
      </section>

      {/* BOTTOM ROW: Full-Width Linked DBs Feeder Schedule & Responsive Cards */}
      <div className="flex-1 min-w-0 w-full lg:min-h-0 lg:flex lg:flex-col">
        <div className="bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 overflow-hidden lg:flex-1 lg:min-h-0 lg:flex lg:flex-col shadow-xs dark:shadow-none">
        <div className="shrink-0 h-[36px] px-4 sm:px-5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-[#f0f4f8] leading-none whitespace-nowrap">
              Feeder Schedule
            </h3>
            {feederSortDirection !== 'none' && (
              <button
                type="button"
                onClick={() => setFeederSortDirection('none')}
                className="px-1.5 h-[20px] text-[10px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] hover:bg-amber-100 dark:hover:bg-[#ffb800]/20 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/50 transition-colors cursor-pointer inline-flex items-center gap-1 leading-none whitespace-nowrap"
                title="Click to reset to default order"
              >
                <span>Sorted: {feederSortDirection === 'asc' ? 'A–Z' : 'Z–A'}</span>
                <span className="font-bold text-amber-800 dark:text-[#ffb800]">✕</span>
              </button>
            )}
          </div>

          <span className="text-xs text-slate-600 dark:text-white/55 font-mono">
            {linkedDbs.length} DB{linkedDbs.length === 1 ? '' : 's'} Connected
          </span>
        </div>

        {linkedDbs.length === 0 ? (
          <div className="p-8 text-center text-slate-600 dark:text-white/55 text-xs bg-slate-50 dark:bg-[#070a0f] lg:flex-1">
            No Distribution Boards currently connected to this Sub-DB.
            {unlinkedDbs.length > 0 && (
              <p className="mt-2 text-slate-500 dark:text-white/40">
                You can assign DBs from the Level 1 tab or change their feeder Sub-DB.
              </p>
            )}
          </div>
        ) : (
          /* TABLE VIEW WITH HORIZONTAL & VERTICAL SCROLL */
          <div className="overflow-auto overscroll-contain lg:flex-1 lg:min-h-0 bg-slate-50 dark:bg-[#070a0f]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100 dark:bg-[#080c14] text-slate-600 dark:text-white/70 font-mono uppercase tracking-wider border-b border-slate-300 dark:border-white/28 text-[10px]">
                  <th className="py-1.5 px-2 w-8 text-center text-slate-400 dark:text-white/40 select-none" title="Drag handle to reorder rows">
                    <GripVertical className="w-3.5 h-3.5 mx-auto text-slate-400 dark:text-white/40" />
                  </th>
                  <th className="py-1.5 px-2.5 w-10 text-center">#</th>
                  <th
                    onClick={toggleFeederSort}
                    className="py-1.5 px-2.5 min-w-[145px] whitespace-nowrap cursor-pointer select-none hover:bg-slate-200/70 dark:hover:bg-white/5 transition-colors group/col"
                    title={
                      feederSortDirection === 'asc'
                        ? 'Sorted A–Z (Ascending). Click to sort Z–A.'
                        : feederSortDirection === 'desc'
                        ? 'Sorted Z–A (Descending). Click to reset to default order.'
                        : 'Click to sort alphabetically by Board Name (A–Z)'
                    }
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={feederSortDirection !== 'none' ? 'text-amber-700 dark:text-[#ffb800] font-bold' : ''}>
                        Board Name
                      </span>
                      {feederSortDirection === 'asc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs" aria-label="Sorted A to Z">
                          ▲ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/50 px-1">A–Z</span>
                        </span>
                      ) : feederSortDirection === 'desc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs" aria-label="Sorted Z to A">
                          ▼ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/50 px-1">Z–A</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-white/35 text-[10px] opacity-40 group-hover/col:opacity-100 transition-opacity">
                          ▲▼
                        </span>
                      )}
                    </div>
                  </th>
                  <th className="py-1.5 px-2.5 w-24 text-right">CL (kW)</th>
                  <th className="py-1.5 px-2.5 w-24 text-right font-bold text-amber-700 dark:text-[#ffb800]">
                    MD (kW)
                  </th>
                  <th className="py-1.5 px-2.5 w-24 text-right">MD (kVA)</th>
                  <th className="py-1.5 px-2.5 w-20 text-right">I (A)</th>
                  <th className="py-1.5 px-2.5 min-w-[130px] whitespace-nowrap">Feeder Breaker</th>
                  <th className="py-1.5 px-2.5 min-w-[175px] whitespace-nowrap">Feeder Cable</th>
                  <th className="py-1.5 px-2.5 min-w-[175px] whitespace-nowrap">Voltage Drop</th>
                  <th className="py-1.5 px-2.5 w-24 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/12 font-mono text-[11px] bg-white dark:bg-transparent">
                {sortedLinkedDbs.map((db, idx) => (
                  <tr
                    key={db.id}
                    draggable={feederSortDirection === 'none' && canDragDbIndex === idx}
                    onDragStart={(e) => handleDbDragStart(e, idx)}
                    onDragOver={(e) => handleDbDragOver(e, idx)}
                    onDragLeave={() => {
                      if (dragOverDbIndex === idx) setDragOverDbIndex(null);
                    }}
                    onDrop={(e) => handleDbDrop(e, idx)}
                    onDragEnd={handleDbDragEnd}
                    className={`transition-all duration-150 group ${
                      draggedDbIndex === idx
                        ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800]'
                        : dragOverDbIndex === idx
                        ? 'bg-amber-100/70 dark:bg-[#ffb800]/20 border-y-2 border-amber-500 dark:border-[#ffb800]'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {/* Drag Handle (Only this handle initiates row reordering) */}
                    <td
                      className="py-1 px-1 text-center text-slate-400 dark:text-white/35 select-none"
                      title={
                        feederSortDirection !== 'none'
                          ? 'Manual reordering is disabled while sorted. Reset sort to reorder.'
                          : 'Click and drag handle to reorder feeder'
                      }
                    >
                      <span
                        onMouseDown={() => {
                          if (feederSortDirection === 'none') setCanDragDbIndex(idx);
                        }}
                        onMouseUp={() => setCanDragDbIndex(null)}
                        onTouchStart={() => {
                          if (feederSortDirection === 'none') setCanDragDbIndex(idx);
                        }}
                        onTouchEnd={() => setCanDragDbIndex(null)}
                        className={`inline-flex p-0.5 transition-colors ${
                          feederSortDirection !== 'none'
                            ? 'cursor-not-allowed opacity-30 text-slate-300 dark:text-white/20'
                            : 'hover:bg-slate-200 dark:hover:bg-white/10 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-grab active:cursor-grabbing text-slate-400 dark:text-white/35 group-hover:text-slate-700 dark:group-hover:text-white/65'
                        }`}
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                    </td>
                    <td className="py-1 px-2.5 text-center text-slate-500 dark:text-white/40 font-mono">{idx + 1}</td>

                    {/* Inline Editable Board Name */}
                    <td className="py-1 px-2.5 font-bold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={db.code}
                          onChange={(e) => onUpdateDb?.({ ...db, code: e.target.value })}
                          className="w-24 font-mono font-bold bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1.5 py-0.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                          title="Click to edit Board Name"
                        />
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-mono font-bold border shrink-0 ${
                            db.isThreePhase
                              ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                              : (db.phase || 'R') === 'R'
                              ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/50'
                              : db.phase === 'Y'
                              ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                              : 'bg-blue-50 dark:bg-[#03142e] text-blue-700 dark:text-[#60a5fa] border-blue-400 dark:border-[#60a5fa]/50'
                          }`}
                        >
                          {db.isThreePhase ? '3P' : `1P (${db.phase || 'R'})`}
                        </span>
                      </div>
                    </td>

                    <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                      {db.connectedLoadKW.toFixed(2)}
                    </td>
                    <td className="py-1 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums">
                      {db.maximumDemandKW.toFixed(2)}
                    </td>
                    <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                      {db.maximumDemandKVA.toFixed(2)}
                    </td>
                    <td className="py-1 px-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                      {db.incomerCurrentAmps.toFixed(1)}
                    </td>
                    <td className="py-1 px-2.5">
                      <span className="text-slate-800 dark:text-[#f0f4f8]/90 font-semibold block truncate max-w-[150px]" title={db.incomerBreaker?.description || 'N/A'}>
                        {db.incomerBreaker?.description || 'N/A'}
                      </span>
                    </td>

                    {/* Feeder Cable & Voltage Drop Accounting for Sub-DB / Cable-Busduct Upstream Hierarchy */}
                    <td className="py-1 px-2.5 min-w-[175px] max-w-[260px]">
                      <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate" title={db.incomerCable}>
                        {db.incomerCable || 'N/A'}
                      </span>
                    </td>
                    <td className="py-1 px-2.5 whitespace-nowrap min-w-[175px]">
                      {(() => {
                        const parentCb = currentSubDb.cableBusductId
                          ? cableBusducts.find((c) => c.id === currentSubDb.cableBusductId)
                          : undefined;
                        const validation = getDbVoltageDropValidation(db, currentSubDb, parentCb);
                        return (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-white/55 tabular-nums">
                              {db.cableLengthMeters ?? 25}m · ΔV: {(db.voltageDropPercent ?? 0).toFixed(2)}%
                            </span>
                            <span
                              className={`px-1.5 py-0.2 text-[9px] font-semibold inline-flex items-center gap-0.5 border shrink-0 ${
                                validation.status === 'OPTIMAL'
                                  ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                                  : validation.status === 'ACCEPTABLE'
                                  ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                                  : 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60 font-bold'
                              }`}
                              title={`Upstream Sub-DB (${currentSubDb.code}): ${(currentSubDb.voltageDropPercent ?? 0).toFixed(2)}% + Final DB (${db.code}): ${(db.voltageDropPercent ?? 0).toFixed(2)}% = Total ${validation.cumulativeVdPercent.toFixed(2)}% / 4.00% max. Dynamic allowable: ≤ ${validation.allowableLimit.toFixed(2)}%.`}
                            >
                              {validation.status === 'OPTIMAL' ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                              ) : (
                                <AlertTriangle className={`w-2.5 h-2.5 shrink-0 ${validation.status === 'ACCEPTABLE' ? 'text-amber-700 dark:text-[#ffb800]' : 'text-rose-700 dark:text-[#fb7185]'}`} />
                              )}
                              <span>{validation.indicatorLabel}</span>
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Action Column: [ ➔ ] [ ❐ Duplicate ] [ 🗑️ Delete ] */}
                    <td className="py-1 px-2.5 text-center font-sans">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => onNavigateToDb(db.id)}
                          className="p-1 text-slate-500 dark:text-white/60 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-amber-50 dark:hover:bg-[#1a1303] transition-colors cursor-pointer"
                          title="Open DB in Level 1"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDuplicateDb?.(db)}
                          className="p-1 text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                          title="Duplicate DB"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteDb?.(db.id)}
                          disabled={dbs.length <= 1}
                          className={`p-1 transition-colors ${
                            dbs.length <= 1
                              ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                              : 'text-slate-500 dark:text-white/60 hover:text-rose-700 dark:hover:text-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812] cursor-pointer'
                          }`}
                          title={dbs.length <= 1 ? 'Cannot delete the only DB' : 'Delete DB'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
