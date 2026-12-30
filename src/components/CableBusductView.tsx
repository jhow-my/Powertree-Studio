import React, { useState, useMemo } from 'react';
import {
  CableBusductBoard,
  SubDistributionBoard,
  DistributionBoard,
  VoltageSystem,
  CableScheduleEntry,
  MainSwitchBoard,
} from '../types/electrical';
import {
  getStepCableSize,
  getStepBreakerSize,
  getSubDbVoltageDropValidation,
  getDbVoltageDropValidation,
  getCableBusductVoltageDropValidation,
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

interface CableBusductViewProps {
  cableBusducts: CableBusductBoard[];
  subDbs: SubDistributionBoard[];
  dbs: DistributionBoard[];
  selectedCableBusductId: string;
  onUpdateCableBusduct: (updated: CableBusductBoard) => void;
  onAddCableBusduct: () => void;
  onNavigateToSubDb: (subDbId: string) => void;
  onNavigateToDb: (dbId: string) => void;
  onNavigateToMsb?: (msbId?: string) => void;
  onAutoBalanceCableBusduct?: (cbId: string, priorityOrder?: ('R' | 'Y' | 'B')[], cycleIndex?: number) => void;
  voltageSystem: VoltageSystem;
  onUpdateSubDb?: (updated: SubDistributionBoard) => void;
  onDuplicateSubDb?: (subDb: SubDistributionBoard) => void;
  onDeleteSubDb?: (subDbId: string) => void;
  onReorderSubDbs?: (reorderedSubDbs: SubDistributionBoard[]) => void;
  onUpdateDb?: (updated: DistributionBoard) => void;
  onDuplicateDb?: (db: DistributionBoard) => void;
  onDeleteDb?: (dbId: string) => void;
  onReorderDbs?: (reorderedDbs: DistributionBoard[]) => void;
  msbs?: MainSwitchBoard[];
  cableSchedule?: CableScheduleEntry[];
  floorLevels?: string[];
  onConvertToSubDb?: (cbId: string) => void;
}

export const CableBusductView: React.FC<CableBusductViewProps> = ({
  cableBusducts,
  subDbs,
  dbs,
  selectedCableBusductId,
  onUpdateCableBusduct,
  onAddCableBusduct,
  onNavigateToSubDb,
  onNavigateToDb,
  onAutoBalanceCableBusduct,
  voltageSystem: _voltageSystem,
  onUpdateSubDb,
  onDuplicateSubDb,
  onDeleteSubDb,
  onReorderSubDbs,
  onUpdateDb,
  onDuplicateDb,
  onDeleteDb,
  onReorderDbs,
  msbs = [],
  cableSchedule,
  floorLevels,
  onConvertToSubDb,
}) => {
  const currentCb = cableBusducts.find((c) => c.id === selectedCableBusductId) || cableBusducts[0];
  const [balanceMessage, setBalanceMessage] = useState<string | null>(null);
  const [autoBalanceCount, setAutoBalanceCount] = useState<number>(0);
  const [confirmConvertCbId, setConfirmConvertCbId] = useState<string | null>(null);

  // Drag and Drop state for downstream Sub-DBs & DBs
  const [draggedSubIndex, setDraggedSubIndex] = useState<number | null>(null);
  const [dragOverSubIndex, setDragOverSubIndex] = useState<number | null>(null);
  const [canDragSubIndex, setCanDragSubIndex] = useState<number | null>(null);

  const [draggedDbIndex, setDraggedDbIndex] = useState<number | null>(null);
  const [dragOverDbIndex, setDragOverDbIndex] = useState<number | null>(null);
  const [canDragDbIndex, setCanDragDbIndex] = useState<number | null>(null);

  // Column sorting state for Feeder Schedule
  const [feederSortDirection, setFeederSortDirection] = useState<'none' | 'asc' | 'desc'>('none');

  const toggleFeederSort = () => {
    setFeederSortDirection((prev) => {
      if (prev === 'none') return 'asc';
      if (prev === 'asc') return 'desc';
      return 'none';
    });
  };

  // Downstream Sub-DBs fed from this Cable/Busduct
  const linkedSubDbs = useMemo(() => {
    if (!currentCb) return [];
    return subDbs.filter(
      (sb) =>
        sb.cableBusductId === currentCb.id ||
        (currentCb.code && sb.cableBusductId?.toLowerCase() === currentCb.code.toLowerCase())
    );
  }, [subDbs, currentCb]);

  const linkedSubDbIds = useMemo(() => new Set(linkedSubDbs.map((s) => s.id)), [linkedSubDbs]);

  // Downstream Direct DBs fed directly from this Cable/Busduct
  const linkedDbs = useMemo(() => {
    if (!currentCb) return [];
    return dbs.filter(
      (db) =>
        !linkedSubDbIds.has(db.subDbId) &&
        (db.subDbId === currentCb.id ||
          (currentCb.code && db.subDbId?.toLowerCase() === currentCb.code.toLowerCase()))
    );
  }, [dbs, currentCb, linkedSubDbIds]);

  interface CbFeederRow {
    type: 'subDb' | 'db';
    code: string;
    subDb?: SubDistributionBoard;
    db?: DistributionBoard;
    originalIndex: number;
  }

  const sortedFeeders = useMemo<CbFeederRow[]>(() => {
    const list: CbFeederRow[] = [
      ...linkedSubDbs.map((sb, idx) => ({
        type: 'subDb' as const,
        code: sb.code || '',
        subDb: sb,
        originalIndex: idx,
      })),
      ...linkedDbs.map((db, idx) => ({
        type: 'db' as const,
        code: db.code || '',
        db,
        originalIndex: idx,
      })),
    ];

    if (feederSortDirection === 'none') return list;
    return [...list].sort((a, b) => {
      const cmp = (a.code || '').localeCompare(b.code || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return feederSortDirection === 'asc' ? cmp : -cmp;
    });
  }, [linkedSubDbs, linkedDbs, feederSortDirection]);

  const currentCbFloor = currentCb ? inferBoardFloorLevel(currentCb) : 'G';
  const levelOptions = useMemo(() => {
    const base =
      floorLevels && floorLevels.length > 0
        ? floorLevels
        : buildBuildingFloorScale(
            [
              ...cableBusducts.map((c) => inferBoardFloorLevel(c)),
              ...subDbs.map((s) => inferBoardFloorLevel(s)),
              ...dbs.map((d) => inferBoardFloorLevel(d)),
            ],
            true
          );
    if (currentCb && !base.includes(currentCbFloor)) {
      return [...base, currentCbFloor];
    }
    return base;
  }, [floorLevels, cableBusducts, subDbs, dbs, currentCb, currentCbFloor]);

  // Sub-DB drag handlers
  const handleSubDragStart = (e: React.DragEvent, index: number) => {
    if (feederSortDirection !== 'none' || canDragSubIndex !== index) {
      e.preventDefault();
      return;
    }
    const targetTag = (e.target as HTMLElement).tagName;
    if (['INPUT', 'SELECT', 'BUTTON', 'OPTION', 'TEXTAREA'].includes(targetTag)) {
      e.preventDefault();
      return;
    }
    setDraggedSubIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleSubDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedSubIndex !== null && draggedSubIndex !== index) {
      setDragOverSubIndex(index);
    }
  };

  const handleSubDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedSubIndex !== null && draggedSubIndex !== targetIndex && onReorderSubDbs && currentCb) {
      const currentLinked = [...linkedSubDbs];
      const [moved] = currentLinked.splice(draggedSubIndex, 1);
      currentLinked.splice(targetIndex, 0, moved);

      let linkedIdx = 0;
      const newSubDbs = subDbs.map((sb) => {
        if (sb.cableBusductId === currentCb.id) {
          const item = currentLinked[linkedIdx];
          linkedIdx++;
          return item;
        }
        return sb;
      });
      onReorderSubDbs(newSubDbs);
    }
    setDraggedSubIndex(null);
    setDragOverSubIndex(null);
    setCanDragSubIndex(null);
  };

  const handleSubDragEnd = () => {
    setDraggedSubIndex(null);
    setDragOverSubIndex(null);
    setCanDragSubIndex(null);
  };

  // Direct DB drag handlers
  const handleDbDragStart = (e: React.DragEvent, index: number) => {
    if (feederSortDirection !== 'none' || canDragDbIndex !== index) {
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
    if (draggedDbIndex !== null && draggedDbIndex !== targetIndex && onReorderDbs && currentCb) {
      const currentLinked = [...linkedDbs];
      const [moved] = currentLinked.splice(draggedDbIndex, 1);
      currentLinked.splice(targetIndex, 0, moved);

      let linkedIdx = 0;
      const newDbs = dbs.map((db) => {
        if (db.subDbId === currentCb.id) {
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

  if (!currentCb) {
    return (
      <div className="p-8 text-center text-slate-600 dark:text-white/60 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none">
        <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#f0f4f8]">No Branch-Cable created yet.</p>
        <p className="text-xs text-slate-500 dark:text-white/55 mt-1">
          Create a Level 1.5 Branch-Cable feeder to distribute power from MSB to downstream Sub-DBs and DBs.
        </p>
        <button
          type="button"
          onClick={onAddCableBusduct}
          className="mt-3 px-4 py-2 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase text-xs cursor-pointer transition-colors"
        >
          Create First Branch-Cable
        </button>
      </div>
    );
  }

  const pR = currentCb.phaseBalance?.phaseR?.currentAmps || 0;
  const pY = currentCb.phaseBalance?.phaseY?.currentAmps || 0;
  const pB = currentCb.phaseBalance?.phaseB?.currentAmps || 0;
  const maxPhaseAmps = Math.max(1, pR, pY, pB);
  const maxPhaseLabel = pR >= pY && pR >= pB ? 'R' : pY >= pB ? 'Y' : 'B';

  const handleAutoBalance = () => {
    const nextCount = autoBalanceCount + 1;
    setAutoBalanceCount(nextCount);

    const cycle = ((nextCount - 1) % 3) + 1;
    const cycleIndex = (nextCount - 1) % 3;

    if (onAutoBalanceCableBusduct) {
      onAutoBalanceCableBusduct(currentCb.id, undefined, cycleIndex);
    }
    setBalanceMessage(
      `Auto-Balanced (Bottom-Up Pattern ${cycle}/3): Downstream DBs and Sub-DBs balanced first, then coordinated across Branch-Cable phases.`
    );
    setTimeout(() => setBalanceMessage(null), 5000);
  };

  const cbVdValidation = getCableBusductVoltageDropValidation(currentCb);

  return (
    <div className="flex flex-col gap-2.5 lg:flex-1 lg:min-h-0">
      {/* TOP ROW: 3-Column Board Parameters & Load Summary Strip */}
      <section
        aria-label="Branch-Cable parameters and load summary"
        className="w-full shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 p-2 grid grid-cols-1 lg:grid-cols-3 gap-2.5 items-stretch shadow-xs dark:shadow-none"
      >
        {/* Card 1 - Input Panel */}
        <div className="min-w-0 flex flex-col justify-between gap-1.5 py-0.5">
            <div>
              <div className="flex items-center justify-between gap-2 flex-nowrap">
                <input
                  type="text"
                  value={currentCb.code}
                  onChange={(e) => onUpdateCableBusduct({ ...currentCb, code: e.target.value })}
                  className="font-display font-bold text-base sm:text-[17px] text-amber-700 dark:text-[#ffb800] bg-transparent border-b border-dashed border-slate-300 dark:border-white/28 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none min-w-0 flex-1 py-0 leading-tight tracking-tight"
                  title="Branch-Cable Name"
                />
                <div className="shrink-0 flex items-center gap-1 flex-nowrap">
                  {onConvertToSubDb && (
                    <button
                      type="button"
                      onClick={() => {
                        if (linkedSubDbs.length > 0) {
                          setConfirmConvertCbId(currentCb.id);
                        } else {
                          onConvertToSubDb(currentCb.id);
                        }
                      }}
                      className="px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-colors inline-flex items-center gap-1 bg-indigo-50 dark:bg-[#171538] text-indigo-700 dark:text-[#a5b4fc] border-indigo-400 dark:border-[#818cf8]/50 hover:bg-indigo-100 dark:hover:bg-[#818cf8]/20 whitespace-nowrap leading-none"
                      title="Click to convert this Branch-Cable (BC) into a Level 2 Sub-DB"
                    >
                      <span>BC</span>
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
                  value={currentCbFloor}
                  onChange={(e) => onUpdateCableBusduct({ ...currentCb, floorLevel: e.target.value })}
                  className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none font-medium cursor-pointer"
                  aria-label="Branch-Cable Floor Level"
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
                    value={currentCb.groupDiversityFactor ?? 0.9}
                    onChange={(val) => {
                      onUpdateCableBusduct({
                        ...currentCb,
                        groupDiversityFactor: val,
                      });
                    }}
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    aria-label="Branch-Cable Group Diversity Factor"
                  />
                  <span className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0">
                    ({(((currentCb.groupDiversityFactor ?? 0.9)) * 100).toFixed(0)}%)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Utilization:
                </label>
                {(() => {
                  const cbUtilVal = normalizeUtilizationDecimal(
                    currentCb.utilizationPercent,
                    currentCb.safetyMarginPercent,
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
                        value={cbUtilVal}
                        onChange={(val) => {
                          onUpdateCableBusduct({
                            ...currentCb,
                            utilizationPercent: val,
                            safetyMarginPercent: val,
                          });
                        }}
                        className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                        aria-label="Branch-Cable Utilization"
                      />
                      <span
                        className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0"
                        title="Protective breaker sizing: Required Breaker Capacity ≥ I_CB / Utilization"
                      >
                        ({Math.round(cbUtilVal * 100)}%)
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] font-medium leading-tight">
                  Fed From:
                </label>
                <select
                  value={currentCb.msbId || (msbs?.[0]?.id || 'msb-main')}
                  onChange={(e) => onUpdateCableBusduct({ ...currentCb, msbId: e.target.value })}
                  className="w-full min-w-0 bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none font-mono font-medium cursor-pointer"
                  aria-label="Branch-Cable Fed From"
                >
                  {(msbs.length > 0 ? msbs : [{ id: 'msb-main', code: 'MSB-01', name: 'Main Switchboard' }]).map((m, mIdx) => (
                    <option key={`cb-fed-msb-${m.id || m.code}-${mIdx}`} value={m.id} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                      {m.code}
                    </option>
                  ))}
                </select>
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
                    value={currentCb.cableLengthMeters ?? 35}
                    onChange={(val) => {
                      onUpdateCableBusduct({
                        ...currentCb,
                        cableLengthMeters: val,
                      });
                    }}
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    title="Route length of Branch-Cable from MSB (meters)"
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
                    if ((currentCb.incomerConductorMaterial || 'COPPER') !== nextMat) {
                      onUpdateCableBusduct({
                        ...currentCb,
                        incomerConductorMaterial: nextMat,
                        manualIncomerCable: undefined,
                        manualIncomerBreakerRating: undefined,
                      });
                    }
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
                    (currentCb.incomerConductorMaterial || 'COPPER') === 'COPPER'
                      ? 'bg-[#ffb800] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Switch incomer conductor to Copper (Cu)"
                >
                  Cu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextMat = 'ALUMINIUM';
                    if (currentCb.incomerConductorMaterial !== nextMat) {
                      onUpdateCableBusduct({
                        ...currentCb,
                        incomerConductorMaterial: nextMat,
                        manualIncomerCable: undefined,
                        manualIncomerBreakerRating: undefined,
                      });
                    }
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
                    currentCb.incomerConductorMaterial === 'ALUMINIUM'
                      ? 'bg-[#38bdf8] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Switch incomer conductor to Aluminium (Al)"
                >
                  Al
                </button>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-1.5 min-h-[24px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#34d399] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] font-mono truncate" title={currentCb.incomerBreaker?.description}>
                    {currentCb.incomerBreaker?.description || 'Pending calculation'}
                  </span>
                  <span
                    className={`px-1 py-0.5 text-[9.5px] font-bold font-mono border shrink-0 leading-none ${
                      currentCb.incomerConductorMaterial === 'ALUMINIUM'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/40'
                        : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/40'
                    }`}
                  >
                    {currentCb.incomerConductorMaterial === 'ALUMINIUM' ? 'Al' : 'Cu'}
                  </span>
                  {currentCb.manualIncomerBreakerRating !== undefined && (
                    <button
                      type="button"
                      onClick={() => onUpdateCableBusduct({ ...currentCb, manualIncomerBreakerRating: undefined })}
                      className="px-1 py-0.5 text-[9.5px] font-mono font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Breaker rating has been manually adjusted. Click to reset to auto-calculated sizing."
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentCb.incomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'DOWN', true, cableSchedule, currentCb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateCableBusduct({ ...currentCb, manualIncomerBreakerRating: next.breakerRating });
                    }}
                    disabled={!getStepBreakerSize(currentCb.incomerBreaker?.rating || 0, 'DOWN', true, cableSchedule, currentCb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-200 dark:hover:bg-white/10 active:bg-slate-300 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down breaker size to smaller rating in Breaker Schedule"
                    aria-label="Step down breaker size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentCb.incomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'UP', true, cableSchedule, currentCb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateCableBusduct({ ...currentCb, manualIncomerBreakerRating: next.breakerRating });
                    }}
                    disabled={!getStepBreakerSize(currentCb.incomerBreaker?.rating || 0, 'UP', true, cableSchedule, currentCb.incomerConductorMaterial || 'COPPER')}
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
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] font-mono truncate" title={currentCb.incomerCable}>
                    {currentCb.incomerCable || 'Pending calculation'}
                  </span>
                  <span
                    className={`px-1 py-0.5 text-[9.5px] font-bold font-mono border shrink-0 leading-none ${
                      currentCb.incomerConductorMaterial === 'ALUMINIUM'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/40'
                        : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/40'
                    }`}
                  >
                    {currentCb.incomerConductorMaterial === 'ALUMINIUM' ? 'Al' : 'Cu'}
                  </span>
                  {currentCb.manualIncomerCable && (
                    <button
                      type="button"
                      onClick={() => onUpdateCableBusduct({ ...currentCb, manualIncomerCable: undefined })}
                      className="px-1 py-0.5 text-[9.5px] font-mono font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Branch-Cable size has been manually adjusted. Click to reset to auto-calculated size."
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepCableSize(currentCb.incomerCable, 'DOWN', true, currentCb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateCableBusduct({ ...currentCb, manualIncomerCable: next });
                    }}
                    disabled={!getStepCableSize(currentCb.incomerCable, 'DOWN', true, currentCb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-200 dark:hover:bg-white/10 active:bg-slate-300 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down branch-cable size to smaller standard rating"
                    aria-label="Step down cable size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepCableSize(currentCb.incomerCable, 'UP', true, currentCb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateCableBusduct({ ...currentCb, manualIncomerCable: next });
                    }}
                    disabled={!getStepCableSize(currentCb.incomerCable, 'UP', true, currentCb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-[#ffb800] hover:border-[#ffb800] hover:text-black active:bg-amber-300 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black disabled:hover:text-slate-900 dark:disabled:hover:text-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step up branch-cable size to next standard rating (mitigate voltage drop)"
                    aria-label="Step up cable size"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Voltage Drop Information */}
              {(() => {
                const isCbBreakerBasis = (currentCb.voltageDropBasis || 'BREAKER') === 'BREAKER';
                const cbBreakerAmps = currentCb.incomerBreaker?.rating || currentCb.incomerCurrentAmps;
                const cbActiveCurrent = isCbBreakerBasis ? cbBreakerAmps : currentCb.incomerCurrentAmps;

                const handleToggleBasis = () => {
                  const nextBasis = isCbBreakerBasis ? 'DESIGN' : 'BREAKER';
                  onUpdateCableBusduct({
                    ...currentCb,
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
                          title={`Calculation basis: ${isCbBreakerBasis ? 'Breaker Rating (I)' : 'Base Design Current (Ib)'}. Click to toggle.`}
                        >
                          via {isCbBreakerBasis ? 'I' : 'Ib'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                            cbVdValidation.status === 'EXCEEDED'
                              ? 'text-rose-700 dark:text-[#fb7185]'
                              : cbVdValidation.status === 'ACCEPTABLE'
                              ? 'text-amber-700 dark:text-[#ffb800]'
                              : 'text-emerald-700 dark:text-[#34d399]'
                          }`}
                        >
                          {(currentCb.voltageDropPercent ?? 0).toFixed(2)}% drop
                        </span>

                        {cbVdValidation.status === 'OPTIMAL' ? (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border border-emerald-400 dark:border-[#34d399]/50 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={`Fed directly from MSB. Remaining budget for downstream Sub-DBs/DBs: ${Math.max(0, 4.0 - (currentCb.voltageDropPercent ?? 0)).toFixed(2)}%.`}
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-700 dark:text-[#34d399]" />
                            <span>{cbVdValidation.indicatorLabel}</span>
                          </span>
                        ) : cbVdValidation.status === 'ACCEPTABLE' ? (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={`Fed directly from MSB. Remaining budget for downstream Sub-DBs/DBs: ${Math.max(0, 4.0 - (currentCb.voltageDropPercent ?? 0)).toFixed(2)}%.`}
                          >
                            <AlertTriangle className="w-3 h-3 text-amber-700 dark:text-[#ffb800]" />
                            <span>{cbVdValidation.indicatorLabel}</span>
                          </span>
                        ) : (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border border-rose-400 dark:border-[#fb7185]/60 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title="Voltage drop exceeds 4.0% sub-main limit! Upsize conductor/busduct using (+) button or shorten run."
                          >
                            <AlertTriangle className="w-3 h-3 text-rose-700 dark:text-[#fb7185]" />
                            <span>{cbVdValidation.indicatorLabel}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={handleToggleBasis}
                      className="text-[10px] font-mono text-slate-600 dark:text-white/60 leading-tight tabular-nums cursor-pointer hover:text-amber-700 dark:hover:text-[#ffb800] transition-colors select-none truncate"
                      title={`Material: ${(currentCb.incomerConductorMaterial || 'COPPER') === 'ALUMINIUM' ? 'Aluminium (Al)' : 'Copper (Cu)'}. Click to toggle calculation basis between Breaker Rating (I: ${cbBreakerAmps}A) and Design Current (Ib: ${currentCb.incomerCurrentAmps.toFixed(1)}A).`}
                    >
                      {(currentCb.voltageDropMvPerAmpMeter !== undefined && Math.round(currentCb.voltageDropMvPerAmpMeter * 100) !== currentCb.voltageDropMvPerAmpMeter * 100) ? currentCb.voltageDropMvPerAmpMeter.toFixed(3) : (currentCb.voltageDropMvPerAmpMeter ?? 0).toFixed(2)} mV/A/m × {cbActiveCurrent.toFixed(1)}A × {currentCb.cableLengthMeters ?? 35}m = <strong className="text-slate-900 dark:text-[#f0f4f8] font-semibold">{(currentCb.voltageDropV ?? 0).toFixed(2)} V</strong>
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
                  title="Dynamically balance circuits across all downstream Sub-DBs and Final DBs to optimize Branch-Cable symmetry"
                >
                  Auto-Balance
                </button>
              </div>

              <div className="space-y-0.5 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <span className="w-3.5 text-rose-700 dark:text-[#fb7185] font-bold text-center text-[11px]">R</span>
                  <div className="flex-1 bg-slate-200 dark:bg-white/10 h-2 overflow-hidden">
                    <div className="bg-rose-500 h-full transition-all duration-300" style={{ width: `${(pR / maxPhaseAmps) * 100}%` }} />
                  </div>
                  <span className="w-16 text-right text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums font-medium whitespace-nowrap">{pR.toFixed(1)} A</span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-3.5 text-amber-700 dark:text-[#ffb800] font-bold text-center text-[11px]">Y</span>
                  <div className="flex-1 bg-slate-200 dark:bg-white/10 h-2 overflow-hidden">
                    <div className="bg-amber-500 dark:bg-[#ffb800] h-full transition-all duration-300" style={{ width: `${(pY / maxPhaseAmps) * 100}%` }} />
                  </div>
                  <span className="w-16 text-right text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums font-medium whitespace-nowrap">{pY.toFixed(1)} A</span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-3.5 text-blue-700 dark:text-[#60a5fa] font-bold text-center text-[11px]">B</span>
                  <div className="flex-1 bg-slate-200 dark:bg-white/10 h-2 overflow-hidden">
                    <div className="bg-sky-500 h-full transition-all duration-300" style={{ width: `${(pB / maxPhaseAmps) * 100}%` }} />
                  </div>
                  <span className="w-16 text-right text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums font-medium whitespace-nowrap">{pB.toFixed(1)} A</span>
                </div>
              </div>
            </div>

            <div className="pt-1.5 border-t border-slate-200 dark:border-white/15">
              <div className="space-y-0.5 text-[10.5px] font-mono leading-tight tracking-tight">
                <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                  <span className="min-w-0">Connected Load:</span>
                  <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                    <span className="font-bold text-slate-900 dark:text-white text-[11px]">{currentCb.connectedLoadKW.toFixed(2)} kW</span>
                    <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                    <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentCb.connectedLoadKVA.toFixed(2)} kVA</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                  <span className="min-w-0">Maximum Demand:</span>
                  <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                    <span className="font-bold text-amber-700 dark:text-[#ffb800] text-[11px]">{currentCb.maximumDemandKW.toFixed(2)} kW</span>
                    <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                    <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentCb.maximumDemandKVA.toFixed(2)} kVA</span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between text-slate-600 dark:text-white/65 gap-1 min-h-[16px]">
                  <span className="shrink-0">Design Current:</span>
                  <div className="tabular-nums text-right min-w-0 flex flex-wrap justify-end items-baseline gap-x-0.5">
                    <span className="font-bold text-slate-900 dark:text-white text-[11px] whitespace-nowrap">{currentCb.incomerCurrentAmps.toFixed(1)} A</span>
                    <span className="text-slate-500 dark:text-white/60 text-[10px] font-normal whitespace-nowrap">
                      Max ({maxPhaseLabel})
                    </span>
                    {currentCb.incomerBreaker?.rating ? (
                      <span className="whitespace-nowrap">
                        <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                        <span className="text-slate-800 dark:text-[#f0f4f8]/85 font-medium text-[10px]">
                          {((currentCb.incomerCurrentAmps / currentCb.incomerBreaker.rating) * 100).toFixed(0)}% of In ({currentCb.incomerBreaker.rating}A)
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

      {/* BOTTOM ROW: Full-Width Downstream Sub-DBs & DBs Feeder Schedule */}
      <div className="flex-1 min-w-0 w-full flex flex-col gap-2.5 lg:min-h-0">
        {confirmConvertCbId === currentCb.id && linkedSubDbs.length > 0 && (
          <div className="shrink-0 bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-slate-800 dark:text-[#f0f4f8]">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-[#ffb800] shrink-0 mt-0.5" />
              <div>
                <span className="font-mono font-bold text-amber-800 dark:text-[#ffb800]">
                  {linkedSubDbs.length} downstream Sub-DB{linkedSubDbs.length === 1 ? '' : 's'} currently fed from {currentCb.code}:
                </span>{' '}
                <span className="font-mono text-[11px] text-slate-900 dark:text-white font-semibold">
                  {linkedSubDbs.map((s) => s.code).join(', ')}
                </span>
                . Sub-DBs cannot feed other Sub-DBs, so converting {currentCb.code} will reassign{' '}
                {linkedSubDbs.length === 1 ? 'that Sub-DB' : 'those Sub-DBs'} directly to the upstream MSB while keeping{' '}
                {linkedDbs.length} direct DB{linkedDbs.length === 1 ? '' : 's'} attached.
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setConfirmConvertCbId(null)}
                className="px-2.5 py-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-white/75 hover:text-slate-900 dark:hover:text-white font-mono text-xs cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmConvertCbId(null);
                  onConvertToSubDb?.(currentCb.id);
                }}
                className="px-2.5 py-1 border border-[#ffb800] bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase text-[11px] cursor-pointer transition-colors"
              >
                Detach Sub-DBs to MSB &amp; Convert
              </button>
            </div>
          </div>
        )}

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

          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs text-slate-600 dark:text-white/55 font-mono">
              {linkedSubDbs.length} Sub-DBs{linkedDbs.length > 0 ? ` · ${linkedDbs.length} Direct DBs` : ''} Connected
            </span>
          </div>
        </div>

        {sortedFeeders.length === 0 ? (
          <div className="p-8 text-center text-slate-600 dark:text-white/55 text-xs bg-slate-50 dark:bg-[#070a0f] lg:flex-1">
            No Sub-DBs or Distribution Boards currently connected to this Branch-Cable.
            <p className="mt-2 text-slate-500 dark:text-white/40">
              Select this Branch-Cable in &ldquo;Fed From&rdquo; on any Sub-DB (Level 2) or DB (Level 3) page to connect it here.
            </p>
          </div>
        ) : (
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
                    title="Click to sort alphabetically by Board Name"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={feederSortDirection !== 'none' ? 'text-amber-700 dark:text-[#ffb800] font-bold' : ''}>
                        Board Name
                      </span>
                      {feederSortDirection === 'asc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs">
                          ▲ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 px-1">A–Z</span>
                        </span>
                      ) : feederSortDirection === 'desc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs">
                          ▼ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 px-1">Z–A</span>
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
              <tbody className="divide-y divide-slate-200 dark:divide-white/12 font-mono text-[11px]">
                {sortedFeeders.map((entry, idx) => {
                  if (entry.type === 'subDb' && entry.subDb) {
                    const sb = entry.subDb;
                    const validation = getSubDbVoltageDropValidation(sb, currentCb);
                    return (
                      <tr
                        key={sb.id}
                        draggable={feederSortDirection === 'none' && canDragSubIndex === entry.originalIndex}
                        onDragStart={(e) => handleSubDragStart(e, entry.originalIndex)}
                        onDragOver={(e) => handleSubDragOver(e, entry.originalIndex)}
                        onDragLeave={() => {
                          if (dragOverSubIndex === entry.originalIndex) setDragOverSubIndex(null);
                        }}
                        onDrop={(e) => handleSubDrop(e, entry.originalIndex)}
                        onDragEnd={handleSubDragEnd}
                        className={`transition-all duration-150 group ${
                          draggedSubIndex === entry.originalIndex
                            ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800]'
                            : dragOverSubIndex === entry.originalIndex
                            ? 'bg-amber-100/70 dark:bg-[#ffb800]/20 border-y-2 border-amber-500 dark:border-[#ffb800]'
                            : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="py-1 px-1 text-center text-slate-400 dark:text-white/35 select-none">
                          <span
                            onMouseDown={() => {
                              if (feederSortDirection === 'none') setCanDragSubIndex(entry.originalIndex);
                            }}
                            onMouseUp={() => setCanDragSubIndex(null)}
                            className={`inline-flex p-0.5 transition-colors ${
                              feederSortDirection !== 'none'
                                ? 'cursor-not-allowed opacity-30 text-slate-300 dark:text-white/20'
                                : 'hover:bg-slate-200 dark:hover:bg-white/10 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-grab active:cursor-grabbing text-slate-400 dark:text-white/35 group-hover:text-slate-600 dark:group-hover:text-white/65'
                            }`}
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        </td>
                        <td className="py-1 px-2.5 text-center text-slate-400 dark:text-white/40 font-mono">{idx + 1}</td>
                        <td className="py-1 px-2.5 font-bold text-slate-900 dark:text-white">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={sb.code}
                              onChange={(e) => onUpdateSubDb?.({ ...sb, code: e.target.value })}
                              className="w-24 font-mono font-bold bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1.5 py-0.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                              title="Click to edit Sub-DB Name"
                            />
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold border shrink-0 bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/50">
                              SUB-DB
                            </span>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {sb.connectedLoadKW.toFixed(2)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums">
                          {sb.maximumDemandKW.toFixed(2)}
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {sb.maximumDemandKVA.toFixed(2)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                          {sb.incomerCurrentAmps.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5">
                          <span className="text-slate-800 dark:text-[#f0f4f8]/90 font-semibold block truncate max-w-[150px]" title={sb.incomerBreaker?.description || 'N/A'}>
                            {sb.incomerBreaker?.description || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 min-w-[175px] max-w-[260px]">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate" title={sb.incomerCable}>
                            {sb.incomerCable || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 whitespace-nowrap min-w-[175px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-white/50 tabular-nums">
                              {sb.cableLengthMeters ?? 35}m · ΔV: {(sb.voltageDropPercent ?? 0).toFixed(2)}%
                            </span>
                            <span
                              className={`px-1.5 py-0.2 text-[9px] font-semibold inline-flex items-center gap-0.5 border shrink-0 ${
                                validation.status === 'OPTIMAL'
                                  ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                                  : validation.status === 'ACCEPTABLE'
                                  ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                                  : 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60 font-bold'
                              }`}
                              title={`Upstream Branch-Cable (${currentCb.code}): ${(currentCb.voltageDropPercent ?? 0).toFixed(2)}% + Sub-DB (${sb.code}): ${(sb.voltageDropPercent ?? 0).toFixed(2)}% = Total ${validation.cumulativeVdPercent.toFixed(2)}% / 4.00% max. Dynamic allowable: ≤ ${validation.allowableLimit.toFixed(2)}%.`}
                            >
                              {validation.status === 'OPTIMAL' ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                              ) : (
                                <AlertTriangle className={`w-2.5 h-2.5 shrink-0 ${validation.status === 'ACCEPTABLE' ? 'text-amber-700 dark:text-[#ffb800]' : 'text-rose-700 dark:text-[#fb7185]'}`} />
                              )}
                              <span>{validation.indicatorLabel}</span>
                            </span>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onNavigateToSubDb(sb.id)}
                              className="p-1 text-slate-500 dark:text-white/55 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-amber-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Open Sub-DB in Level 2"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateSubDb?.(sb)}
                              className="p-1 text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Duplicate Sub-DB"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSubDb?.(sb.id)}
                              disabled={subDbs.length <= 1}
                              className={`p-1 transition-colors ${
                                subDbs.length <= 1
                                  ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                                  : 'text-slate-500 dark:text-white/55 hover:text-rose-700 dark:hover:text-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812] cursor-pointer'
                              }`}
                              title={subDbs.length <= 1 ? 'Cannot delete the only Sub-DB' : 'Delete Sub-DB'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  if (entry.type === 'db' && entry.db) {
                    const db = entry.db;
                    const validation = getDbVoltageDropValidation(db, undefined, currentCb);
                    return (
                      <tr
                        key={db.id}
                        draggable={feederSortDirection === 'none' && canDragDbIndex === entry.originalIndex}
                        onDragStart={(e) => handleDbDragStart(e, entry.originalIndex)}
                        onDragOver={(e) => handleDbDragOver(e, entry.originalIndex)}
                        onDragLeave={() => {
                          if (dragOverDbIndex === entry.originalIndex) setDragOverDbIndex(null);
                        }}
                        onDrop={(e) => handleDbDrop(e, entry.originalIndex)}
                        onDragEnd={handleDbDragEnd}
                        className={`transition-all duration-150 group ${
                          draggedDbIndex === entry.originalIndex
                            ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800]'
                            : dragOverDbIndex === entry.originalIndex
                            ? 'bg-amber-100/70 dark:bg-[#ffb800]/20 border-y-2 border-amber-500 dark:border-[#ffb800]'
                            : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="py-1 px-1 text-center text-slate-400 dark:text-white/35 select-none">
                          <span
                            onMouseDown={() => {
                              if (feederSortDirection === 'none') setCanDragDbIndex(entry.originalIndex);
                            }}
                            onMouseUp={() => setCanDragDbIndex(null)}
                            className={`inline-flex p-0.5 transition-colors ${
                              feederSortDirection !== 'none'
                                ? 'cursor-not-allowed opacity-30 text-slate-300 dark:text-white/20'
                                : 'hover:bg-slate-200 dark:hover:bg-white/10 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-grab active:cursor-grabbing text-slate-400 dark:text-white/35 group-hover:text-slate-600 dark:group-hover:text-white/65'
                            }`}
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        </td>
                        <td className="py-1 px-2.5 text-center text-slate-400 dark:text-white/40 font-mono">{idx + 1}</td>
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
                        <td className="py-1 px-2.5 min-w-[175px] max-w-[260px]">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate" title={db.incomerCable}>
                            {db.incomerCable || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 whitespace-nowrap min-w-[175px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-white/50 tabular-nums">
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
                              title={`Upstream Branch-Cable (${currentCb.code}): ${(currentCb.voltageDropPercent ?? 0).toFixed(2)}% + Final DB (${db.code}): ${(db.voltageDropPercent ?? 0).toFixed(2)}% = Total ${validation.cumulativeVdPercent.toFixed(2)}% / 4.00% max. Dynamic allowable: ≤ ${validation.allowableLimit.toFixed(2)}%.`}
                            >
                              {validation.status === 'OPTIMAL' ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                              ) : (
                                <AlertTriangle className={`w-2.5 h-2.5 shrink-0 ${validation.status === 'ACCEPTABLE' ? 'text-amber-700 dark:text-[#ffb800]' : 'text-rose-700 dark:text-[#fb7185]'}`} />
                              )}
                              <span>{validation.indicatorLabel}</span>
                            </span>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onNavigateToDb(db.id)}
                              className="p-1 text-slate-500 dark:text-white/55 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-amber-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Open DB in Level 3"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateDb?.(db)}
                              className="p-1 text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Duplicate DB"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteDb?.(db.id)}
                              disabled={dbs.length <= 1}
                              className={`p-1 transition-colors ${
                                dbs.length <= 1
                                  ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                                  : 'text-slate-500 dark:text-white/55 hover:text-rose-700 dark:hover:text-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812] cursor-pointer'
                              }`}
                              title={dbs.length <= 1 ? 'Cannot delete the only DB' : 'Delete DB'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                  return null;
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
