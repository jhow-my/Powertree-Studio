import React, { useState, useMemo, useEffect } from 'react';
import {
  DistributionBoard,
  Circuit,
  CircuitCategory,
  PhaseType,
  VoltageSystem,
  SubDistributionBoard,
  CableBusductBoard,
  MainSwitchBoard,
  CircuitPreset,
  CableScheduleEntry,
} from '../types/electrical';
import {
  CATEGORY_DEFAULTS,
  DEFAULT_CIRCUIT_PRESETS,
  autoBalanceDBPhases,
  getDuplicateCircuitName,
  getStepCableSize,
  getStepBreakerSize,
  getDbVoltageDropValidation,
  normalizeUtilizationDecimal,
} from '../utils/electricalCalculations';
import { inferBoardFloorLevel, buildBuildingFloorScale } from '../utils/floorLevelUtils';
import { PresetGroupsModal } from './PresetGroupsModal';
import { NumericInput } from './NumericInput';
import {
  Plus,
  Trash2,
  Copy,
  Scale,
  ShieldCheck,
  Cable,
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  Plug,
  Fan,
  Utensils,
  Cog,
  Server,
  HelpCircle,
  Sliders,
  GripVertical,
  Zap,
  ArrowLeftRight,
  Lock,
} from 'lucide-react';

interface DbViewProps {
  dbs: DistributionBoard[];
  subDbs: SubDistributionBoard[];
  cableBusducts?: CableBusductBoard[];
  selectedDbId: string;
  onUpdateDb: (updated: DistributionBoard) => void;
  onAddDb: () => void;
  voltageSystem: VoltageSystem;
  msb?: MainSwitchBoard;
  msbs?: MainSwitchBoard[];
  onNavigateToCableBusduct?: (cbId: string) => void;
  onNavigateToSubDb?: (subDbId: string) => void;
  onNavigateToMsb?: (msbId?: string) => void;
  circuitPresets?: CircuitPreset[];
  onUpdateCircuitPresets?: (newPresets: CircuitPreset[]) => void;
  allDbs?: DistributionBoard[];
  cableSchedule?: CableScheduleEntry[];
  floorLevels?: string[];
}

const CATEGORY_ICONS: Record<CircuitCategory, React.ReactNode> = {
  LIGHTING: <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
  RECEPTACLE: <Plug className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
  HVAC: <Fan className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />,
  POWER_APPLIANCE: <Utensils className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />,
  MOTOR_PUMP: <Cog className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />,
  IT_CRITICAL: <Server className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />,
  SPARE: <HelpCircle className="w-3.5 h-3.5 text-slate-500 dark:text-white/45" />,
  CUSTOM: <HelpCircle className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />,
};

// Standardized NumericInput alias for backward compatibility
const DecimalInput = NumericInput;

export const DbView: React.FC<DbViewProps> = ({
  dbs,
  subDbs,
  cableBusducts = [],
  selectedDbId,
  onUpdateDb,
  onAddDb,
  voltageSystem,
  msb,
  msbs = [],
  circuitPresets,
  onUpdateCircuitPresets,
  allDbs,
  cableSchedule,
  floorLevels,
}) => {
  const currentDb = dbs.find((d) => d.id === selectedDbId) || dbs[0];
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [localPresets, setLocalPresets] = useState<CircuitPreset[]>(() =>
    circuitPresets && circuitPresets.length > 0 ? circuitPresets : DEFAULT_CIRCUIT_PRESETS
  );

  useEffect(() => {
    if (circuitPresets && circuitPresets.length > 0) {
      setLocalPresets(circuitPresets);
    }
  }, [circuitPresets]);

  const activePresets = circuitPresets || localPresets;

  // Circuit usage counts across all DBs
  const circuitUsageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const boards = allDbs && allDbs.length > 0 ? allDbs : dbs;
    boards.forEach((board) => {
      board.circuits.forEach((c) => {
        if (c.presetId) {
          counts[c.presetId] = (counts[c.presetId] || 0) + 1;
        }
      });
    });
    return counts;
  }, [allDbs, dbs]);

  // Synchronize changes to presets across circuits
  const handleUpdatePresets = (newPresets: CircuitPreset[]) => {
    if (onUpdateCircuitPresets) {
      onUpdateCircuitPresets(newPresets);
    } else {
      setLocalPresets(newPresets);
      const updatedCircuits = currentDb.circuits.map((c) => {
        if (c.presetId) {
          const matched = newPresets.find((p) => p.id === c.presetId);
          if (matched) {
            return {
              ...c,
              unitWatts: matched.unitWatts,
              powerFactor: matched.powerFactor,
              diversityFactor: matched.diversityFactor,
              category: matched.category || c.category,
            };
          }
          return { ...c, presetId: undefined };
        }
        return c;
      });
      onUpdateDb({ ...currentDb, circuits: updatedCircuits });
    }
  };

  const isDirectMsb =
    currentDb?.subDbId?.toUpperCase() === 'MSB' ||
    Boolean(
      msb &&
        (currentDb?.subDbId === msb.id ||
          currentDb?.subDbId?.toLowerCase() === msb.code?.toLowerCase())
    ) ||
    Boolean(
      msbs.some(
        (m) =>
          m.id === currentDb?.subDbId ||
          m.code?.toLowerCase() === currentDb?.subDbId?.toLowerCase()
      )
    );

  const [balanceMessage, setBalanceMessage] = useState<string | null>(null);
  const [autoBalanceCount, setAutoBalanceCount] = useState<number>(0);

  // Drag and Drop state for manual Circuit Schedule reordering (strictly initiated via Drag Handle)
  const [draggedCircuitIndex, setDraggedCircuitIndex] = useState<number | null>(null);
  const [dragOverCircuitIndex, setDragOverCircuitIndex] = useState<number | null>(null);
  const [canDragCircuitIndex, setCanDragCircuitIndex] = useState<number | null>(null);

  // Column sorting state for Circuit Schedule ("Circuit Description")
  const [circuitSortDirection, setCircuitSortDirection] = useState<'none' | 'asc' | 'desc'>('none');

  const toggleCircuitSort = () => {
    setCircuitSortDirection((prev) => {
      if (prev === 'none') return 'asc';
      if (prev === 'asc') return 'desc';
      return 'none';
    });
  };

  // Sorted circuits list (natural alphanumeric sorting A-Z and Z-A, or default original order)
  const sortedCircuits = useMemo(() => {
    if (circuitSortDirection === 'none') {
      return currentDb.circuits;
    }
    return [...currentDb.circuits].sort((a, b) => {
      const cmp = (a.name || '').localeCompare(b.name || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return circuitSortDirection === 'asc' ? cmp : -cmp;
    });
  }, [currentDb.circuits, circuitSortDirection]);

  const handleCircuitDragStart = (e: React.DragEvent, index: number) => {
    // Disable manual drag-reordering while an active column sort is applied
    if (circuitSortDirection !== 'none') {
      e.preventDefault();
      return;
    }
    // Only allow drag-and-drop if initiated from the drag handle
    if (canDragCircuitIndex !== index) {
      e.preventDefault();
      return;
    }
    const targetTag = (e.target as HTMLElement).tagName;
    if (['INPUT', 'SELECT', 'BUTTON', 'OPTION', 'TEXTAREA'].includes(targetTag)) {
      e.preventDefault();
      return;
    }
    setDraggedCircuitIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleCircuitDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedCircuitIndex !== null && draggedCircuitIndex !== index) {
      setDragOverCircuitIndex(index);
    }
  };

  const handleCircuitDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedCircuitIndex !== null && draggedCircuitIndex !== targetIndex) {
      const reordered = [...currentDb.circuits];
      const [moved] = reordered.splice(draggedCircuitIndex, 1);
      reordered.splice(targetIndex, 0, moved);
      onUpdateDb({
        ...currentDb,
        circuits: reordered,
      });
    }
    setDraggedCircuitIndex(null);
    setDragOverCircuitIndex(null);
    setCanDragCircuitIndex(null);
  };

  const handleCircuitDragEnd = () => {
    setDraggedCircuitIndex(null);
    setDragOverCircuitIndex(null);
    setCanDragCircuitIndex(null);
  };

  const currentDbFloor = currentDb ? inferBoardFloorLevel(currentDb) : 'G';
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
    if (currentDb && !base.includes(currentDbFloor)) {
      return [...base, currentDbFloor];
    }
    return base;
  }, [floorLevels, subDbs, dbs, currentDb, currentDbFloor]);

  if (!currentDb) {
    return (
      <div className="p-8 text-center text-slate-600 dark:text-white/60 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28">
        <p className="font-mono text-sm">No Distribution Board created yet.</p>
        <button
          onClick={onAddDb}
          className="mt-3 px-4 py-2 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase text-xs cursor-pointer transition-colors"
        >
          Create First DB
        </button>
      </div>
    );
  }

  // Handle adding circuit
  const handleAddCircuit = () => {
    const defaultCat: CircuitCategory = 'LIGHTING';
    const def = CATEGORY_DEFAULTS[defaultCat];
    const newCircuit: Circuit = {
      id: `c-${Date.now()}`,
      name: `New Circuit ${currentDb.circuits.length + 1}`,
      category: defaultCat,
      phase: 'R',
      quantity: 1,
      unitWatts: 1000,
      powerFactor: def.defaultPowerFactor,
      diversityFactor: def.defaultDiversity,
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      maximumDemandKW: 0,
      maximumDemandKVA: 0,
      currentIb: 0,
      recommendedBreaker: {} as any,
      recommendedCable: '',
    };
    onUpdateDb({
      ...currentDb,
      circuits: [...currentDb.circuits, newCircuit],
    });
  };

  // Handle circuit change (supports circuitId or index)
  const handleCircuitChange = (target: string | number, patch: Partial<Circuit>) => {
    const targetIndex =
      typeof target === 'number'
        ? target
        : currentDb.circuits.findIndex((c) => c.id === target);
    if (targetIndex === -1) return;
    const updated = [...currentDb.circuits];
    const old = updated[targetIndex];
    const revised = { ...old, ...patch };

    // If custom category changed without preset, update defaults for DF and PF
    if (patch.category && patch.category !== old.category && !patch.presetId && !old.presetId) {
      const def = CATEGORY_DEFAULTS[patch.category];
      if (def) {
        revised.powerFactor = def.defaultPowerFactor;
        revised.diversityFactor = def.defaultDiversity;
      }
    }

    updated[targetIndex] = revised;
    onUpdateDb({
      ...currentDb,
      circuits: updated,
    });
  };

  // Handle delete circuit (supports circuitId or index)
  const handleDeleteCircuit = (target: string | number) => {
    const updated =
      typeof target === 'number'
        ? currentDb.circuits.filter((_, i) => i !== target)
        : currentDb.circuits.filter((c) => c.id !== target);
    onUpdateDb({
      ...currentDb,
      circuits: updated,
    });
  };

  // Handle duplicate circuit
  const handleDuplicateCircuit = (circuit: Circuit) => {
    const dup: Circuit = {
      ...circuit,
      id: `c-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: getDuplicateCircuitName(circuit.name),
    };
    onUpdateDb({
      ...currentDb,
      circuits: [...currentDb.circuits, dup],
    });
  };

  // Handle toggling between 3-phase and 1-phase DB incomer
  const handleToggleThreePhase = (is3P: boolean) => {
    let updatedCircuits = currentDb.circuits;
    const assignedPhase = currentDb.phase || 'R';
    if (!is3P) {
      // If switching to 1-phase DB, convert any 3P circuits to the assigned 1P phase
      updatedCircuits = updatedCircuits.map((c) =>
        c.phase === '3P' ? { ...c, phase: assignedPhase as PhaseType } : { ...c, phase: assignedPhase as PhaseType }
      );
    }
    onUpdateDb({
      ...currentDb,
      isThreePhase: is3P,
      phase: is3P ? undefined : assignedPhase,
      circuits: updatedCircuits,
    });
  };

  // Handle selecting supply phase for 1-phase DB
  const handleSelect1Phase = (newPhase: 'R' | 'Y' | 'B') => {
    const updatedCircuits = currentDb.circuits.map((c) => ({
      ...c,
      phase: newPhase as PhaseType,
    }));
    onUpdateDb({
      ...currentDb,
      phase: newPhase,
      circuits: updatedCircuits,
    });
  };

  // Run Phase Auto-Balancer with rotational priority sequence:
  // Click 1: Y (Highest) > B (2nd Highest) > R (Lowest)
  // Click 2: B (Highest) > R (2nd Highest) > Y (Lowest)
  // Click 3: R (Highest) > Y (2nd Highest) > B (Lowest)
  // Click 4: Resets back to Click 1
  const handleAutoBalance = () => {
    if (!currentDb.isThreePhase) return;
    const nextCount = autoBalanceCount + 1;
    setAutoBalanceCount(nextCount);

    const cycle = ((nextCount - 1) % 3) + 1;
    let priority: ('R' | 'Y' | 'B')[];
    let priorityLabel: string;
    if (cycle === 1) {
      priority = ['Y', 'B', 'R'];
      priorityLabel = 'Y (Highest) → B (2nd) → R (Lowest)';
    } else if (cycle === 2) {
      priority = ['B', 'R', 'Y'];
      priorityLabel = 'B (Highest) → R (2nd) → Y (Lowest)';
    } else {
      priority = ['R', 'Y', 'B'];
      priorityLabel = 'R (Highest) → Y (2nd) → B (Lowest)';
    }

    const balanced = autoBalanceDBPhases(currentDb, voltageSystem, priority);
    onUpdateDb(balanced);
    setBalanceMessage(`Auto-Balanced (Step ${cycle}/3: ${priorityLabel})`);
    setTimeout(() => setBalanceMessage(null), 5000);
  };

  // Phase max for bar calculation & sizing reference
  const pR = currentDb.phaseBalance?.phaseR?.currentAmps || 0;
  const pY = currentDb.phaseBalance?.phaseY?.currentAmps || 0;
  const pB = currentDb.phaseBalance?.phaseB?.currentAmps || 0;
  const maxPhaseAmps = Math.max(1, pR, pY, pB);
  const maxPhaseLabel = pR >= pY && pR >= pB ? 'R' : pY >= pB ? 'Y' : 'B';

  // Dynamic Color Logic:
  // 1. For 1-Phase (230V): Adapts to active phase selection string (R, Y, or B)
  const active1PPhase: 'R' | 'Y' | 'B' = (currentDb.phase as 'R' | 'Y' | 'B') || 'R';
  const singlePhaseIncomerBarColor =
    active1PPhase === 'R'
      ? 'bg-red-500'
      : active1PPhase === 'Y'
      ? 'bg-yellow-500'
      : 'bg-blue-500';

  // 2. For 3-Phase (400V): Dynamically changes color to match highest current phase Max(I_R, I_Y, I_B)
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

  return (
    <>
      <div className="flex flex-col gap-2.5 lg:flex-1 lg:min-h-0">
        {/* TOP ROW: 3-Column Board Parameters & Load Summary Strip */}
        <section
          aria-label="DB parameters and load summary"
          className="w-full shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 p-2 grid grid-cols-1 lg:grid-cols-3 gap-2.5 items-stretch shadow-xs dark:shadow-none"
        >
          {/* Card 1 - Metadata & Board Settings */}
          <div className="min-w-0 flex flex-col justify-between gap-1.5 py-0.5">
            <div>
              <div className="flex items-center justify-between gap-2 flex-nowrap">
                <input
                  type="text"
                  value={currentDb.code}
                  onChange={(e) => onUpdateDb({ ...currentDb, code: e.target.value })}
                  className="font-display font-bold text-base sm:text-[17px] text-amber-700 dark:text-[#ffb800] bg-transparent border-b border-dashed border-slate-300 dark:border-white/28 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none min-w-0 flex-1 py-0 leading-tight tracking-tight"
                  title="Board Name"
                />
                <div className="shrink-0 flex items-center gap-1 flex-nowrap">
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggleThreePhase(!currentDb.isThreePhase)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleToggleThreePhase(!currentDb.isThreePhase);
                      }
                    }}
                    className={`px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border inline-flex items-center gap-1 cursor-pointer select-none transition-colors whitespace-nowrap leading-none ${
                      currentDb.isThreePhase
                        ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/50 hover:bg-amber-100 dark:hover:bg-[#ffb800]/20'
                        : (currentDb.phase || 'R') === 'R'
                        ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-300 dark:border-[#fb7185]/50 hover:bg-rose-100 dark:hover:bg-[#fb7185]/20'
                        : currentDb.phase === 'Y'
                        ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/50 hover:bg-amber-100 dark:hover:bg-[#ffb800]/20'
                        : 'bg-blue-50 dark:bg-[#03142e] text-blue-700 dark:text-[#60a5fa] border-blue-300 dark:border-[#60a5fa]/50 hover:bg-blue-100 dark:hover:bg-[#60a5fa]/20'
                    }`}
                    title="Click to toggle between 3-Phase and 1-Phase supply"
                  >
                    <span>
                      {currentDb.isThreePhase
                        ? '3-Phase'
                        : '1-Phase'}
                    </span>
                    <ArrowLeftRight className="w-2.5 h-2.5 opacity-75" />
                  </span>
                  {!currentDb.isThreePhase && (
                    <button
                      type="button"
                      onClick={() => {
                        const cur = currentDb.phase || 'R';
                        const next = cur === 'R' ? 'Y' : cur === 'Y' ? 'B' : 'R';
                        handleSelect1Phase(next);
                      }}
                      className={`px-1.5 py-0.5 text-[11px] font-mono font-bold border cursor-pointer select-none transition-colors inline-flex items-center justify-center min-w-[24px] leading-none ${
                        (currentDb.phase || 'R') === 'R'
                          ? 'bg-rose-50 dark:bg-[#2a0812] hover:bg-rose-500 text-rose-700 dark:text-[#fb7185] hover:text-white dark:hover:text-black border-rose-400 dark:border-[#fb7185]'
                          : currentDb.phase === 'Y'
                          ? 'bg-[#ffb800] hover:bg-amber-300 text-black border-amber-600 dark:border-[#ffb800] font-extrabold'
                          : 'bg-blue-50 dark:bg-[#03142e] hover:bg-sky-500 text-blue-700 dark:text-[#60a5fa] hover:text-white dark:hover:text-black border-blue-400 dark:border-[#60a5fa]'
                      }`}
                      title={`Current supply phase: ${currentDb.phase || 'R'}. Click to toggle phase (R -> Y -> B)`}
                      aria-label={`Toggle supply phase (currently ${currentDb.phase || 'R'})`}
                    >
                      <span>{currentDb.phase || 'R'}</span>
                    </button>
                  )}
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
                  value={currentDbFloor}
                  onChange={(e) => onUpdateDb({ ...currentDb, floorLevel: e.target.value })}
                  className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none font-medium cursor-pointer"
                  aria-label="DB Floor Level"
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
                  Board Diversity (DF):
                </label>
                <div className="flex items-center gap-1 min-w-0">
                  <NumericInput
                    step={0.05}
                    min={0.1}
                    max={1.0}
                    fallbackValue={1.0}
                    value={currentDb.boardDiversityFactor ?? 1}
                    onChange={(val) =>
                      onUpdateDb({
                        ...currentDb,
                        boardDiversityFactor: val,
                      })
                    }
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    aria-label="Board Diversity Factor"
                  />
                  <span className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0">
                    ({((currentDb.boardDiversityFactor ?? 1) * 100).toFixed(0)}%)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Utilization:
                </label>
                {(() => {
                  const dbUtilVal = normalizeUtilizationDecimal(
                    currentDb.utilizationPercent,
                    currentDb.safetyMarginPercent,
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
                        value={dbUtilVal}
                        onChange={(val) => {
                          onUpdateDb({
                            ...currentDb,
                            utilizationPercent: val,
                            safetyMarginPercent: val,
                          });
                        }}
                        className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                        aria-label="DB Utilization"
                      />
                      <span
                        className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0"
                        title="Protective breaker sizing: Required Breaker Capacity ≥ Ib / Utilization"
                      >
                        ({Math.round(dbUtilVal * 100)}%)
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
                  value={currentDb.subDbId}
                  onChange={(e) => onUpdateDb({ ...currentDb, subDbId: e.target.value })}
                  className="w-full min-w-0 bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none font-mono font-medium cursor-pointer"
                  aria-label="DB Fed From"
                >
                  <optgroup label="Direct Main Switchboards (MSB)" className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">
                    {(msbs.length > 0 ? msbs : msb ? [msb] : []).map((m, mIdx) => (
                      <option key={`db-fed-msb-${m.id || m.code}-${mIdx}`} value={m.id} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                        Direct from {m.code}
                      </option>
                    ))}
                    {msbs.length === 0 && !msb && (
                      <option value="MSB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Direct from Main Switchboard (MSB)</option>
                    )}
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
                  <optgroup label="Sub-Distribution Boards (Sub-DB)" className="bg-white dark:bg-black text-sky-700 dark:text-[#38bdf8]">
                    {subDbs.map((sb) => (
                      <option key={sb.id} value={sb.id} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                        {sb.code}
                      </option>
                    ))}
                  </optgroup>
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
                    fallbackValue={25}
                    value={currentDb.cableLengthMeters ?? 25}
                    onChange={(val) => {
                      onUpdateDb({
                        ...currentDb,
                        cableLengthMeters: val,
                      });
                    }}
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-0.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    title="Route length of incomer cable from upstream board to this DB (meters)"
                    aria-label="Cable length in meters"
                  />
                  <span className="text-slate-600 dark:text-white/60 font-mono text-[11px] whitespace-nowrap shrink-0">
                    m
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2 - Sizing & Incomer Recommendation */}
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
                    if ((currentDb.incomerConductorMaterial || 'COPPER') !== nextMat) {
                      onUpdateDb({
                        ...currentDb,
                        incomerConductorMaterial: nextMat,
                        manualIncomerCable: undefined,
                        manualIncomerBreakerRating: undefined,
                      });
                    }
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
                    (currentDb.incomerConductorMaterial || 'COPPER') === 'COPPER'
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
                    if (currentDb.incomerConductorMaterial !== nextMat) {
                      onUpdateDb({
                        ...currentDb,
                        incomerConductorMaterial: nextMat,
                        manualIncomerCable: undefined,
                        manualIncomerBreakerRating: undefined,
                      });
                    }
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
                    currentDb.incomerConductorMaterial === 'ALUMINIUM'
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
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] font-mono truncate" title={currentDb.incomerBreaker?.description}>
                    {currentDb.incomerBreaker?.description || 'Pending calculation'}
                  </span>
                  <span
                    className={`px-1 py-0.5 text-[9.5px] font-bold font-mono border shrink-0 leading-none ${
                      currentDb.incomerConductorMaterial === 'ALUMINIUM'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-300 dark:border-[#38bdf8]/40'
                        : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/40'
                    }`}
                  >
                    {currentDb.incomerConductorMaterial === 'ALUMINIUM' ? 'Al' : 'Cu'}
                  </span>
                  {currentDb.manualIncomerBreakerRating !== undefined && (
                    <button
                      type="button"
                      onClick={() => onUpdateDb({ ...currentDb, manualIncomerBreakerRating: undefined })}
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
                      const cur = currentDb.incomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'DOWN', currentDb.isThreePhase, cableSchedule, currentDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateDb({ ...currentDb, manualIncomerBreakerRating: next.breakerRating });
                    }}
                    disabled={!getStepBreakerSize(currentDb.incomerBreaker?.rating || 0, 'DOWN', currentDb.isThreePhase, cableSchedule, currentDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 active:bg-slate-200 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down breaker size to smaller rating in Breaker Schedule"
                    aria-label="Step down breaker size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentDb.incomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'UP', currentDb.isThreePhase, cableSchedule, currentDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateDb({ ...currentDb, manualIncomerBreakerRating: next.breakerRating });
                    }}
                    disabled={!getStepBreakerSize(currentDb.incomerBreaker?.rating || 0, 'UP', currentDb.isThreePhase, cableSchedule, currentDb.incomerConductorMaterial || 'COPPER')}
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
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] font-mono truncate" title={currentDb.incomerCable}>
                    {currentDb.incomerCable || 'Pending calculation'}
                  </span>
                  <span
                    className={`px-1 py-0.5 text-[9.5px] font-bold font-mono border shrink-0 leading-none ${
                      currentDb.incomerConductorMaterial === 'ALUMINIUM'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-300 dark:border-[#38bdf8]/40'
                        : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/40'
                    }`}
                  >
                    {currentDb.incomerConductorMaterial === 'ALUMINIUM' ? 'Al' : 'Cu'}
                  </span>
                  {currentDb.manualIncomerCable && (
                    <button
                      type="button"
                      onClick={() => onUpdateDb({ ...currentDb, manualIncomerCable: undefined })}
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
                      const next = getStepCableSize(currentDb.incomerCable, 'DOWN', currentDb.isThreePhase, currentDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateDb({ ...currentDb, manualIncomerCable: next });
                    }}
                    disabled={!getStepCableSize(currentDb.incomerCable, 'DOWN', currentDb.isThreePhase, currentDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 active:bg-slate-200 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down cable size to smaller standard rating"
                    aria-label="Step down cable size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepCableSize(currentDb.incomerCable, 'UP', currentDb.isThreePhase, currentDb.incomerConductorMaterial || 'COPPER');
                      if (next) onUpdateDb({ ...currentDb, manualIncomerCable: next });
                    }}
                    disabled={!getStepCableSize(currentDb.incomerCable, 'UP', currentDb.isThreePhase, currentDb.incomerConductorMaterial || 'COPPER')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-[#ffb800] hover:border-[#ffb800] hover:text-black active:bg-amber-300 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black disabled:hover:text-slate-900 dark:disabled:hover:text-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step up cable size to next standard rating (mitigate voltage drop)"
                    aria-label="Step up cable size"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Voltage Drop Information & Cable Route Length Input (BS 7671 / IEC 60364) */}
              {(() => {
                const isDbBreakerBasis = (currentDb.voltageDropBasis || 'BREAKER') === 'BREAKER';
                const dbBreakerAmps = currentDb.incomerBreaker?.rating || currentDb.incomerCurrentAmps;
                const dbActiveCurrent = isDbBreakerBasis ? dbBreakerAmps : currentDb.incomerCurrentAmps;

                // Upstream Hierarchy Validation
                const parentCbDirect = !isDirectMsb
                  ? cableBusducts.find(
                      (c) =>
                        c.id === currentDb.subDbId ||
                        c.code?.toLowerCase() === currentDb.subDbId?.toLowerCase()
                    )
                  : undefined;
                const parentSubDb = !isDirectMsb && !parentCbDirect
                  ? subDbs.find(
                      (s) =>
                        s.id === currentDb.subDbId ||
                        s.code?.toLowerCase() === currentDb.subDbId?.toLowerCase()
                    )
                  : undefined;
                const parentCbViaSub = parentSubDb?.cableBusductId
                  ? cableBusducts.find((c) => c.id === parentSubDb.cableBusductId)
                  : undefined;
                const effectiveParentCb = parentCbDirect || parentCbViaSub;
                const upstreamBoardCode = parentSubDb?.code || parentCbDirect?.code;

                const validation = getDbVoltageDropValidation(currentDb, parentSubDb, effectiveParentCb);
                const { isFedFromSubDb, parentVdPercent, allowableLimit, dbVdPercent, cumulativeVdPercent, status } = validation;

                const handleToggleBasis = () => {
                  const nextBasis = isDbBreakerBasis ? 'DESIGN' : 'BREAKER';
                  onUpdateDb({
                    ...currentDb,
                    voltageDropBasis: nextBasis,
                  });
                };

                return (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1">
                    <div className="flex items-center justify-between gap-1.5 min-h-[20px] leading-tight">
                      <div className="flex items-center gap-1.5 text-slate-800 dark:text-[#f0f4f8]/80 min-w-0">
                        <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffb800] shrink-0" />
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-white/75 whitespace-nowrap">
                          Voltage Drop
                        </span>
                        <span
                          className="text-[9.5px] font-mono px-1 py-0.5 font-semibold bg-white dark:bg-black text-amber-700 dark:text-[#ffb800] border border-slate-300 dark:border-white/28 cursor-pointer hover:border-amber-600 dark:hover:border-[#ffb800] leading-none shrink-0"
                          onClick={handleToggleBasis}
                          title={`Calculation basis: ${isDbBreakerBasis ? 'Breaker Rating (I)' : 'Base Design Current (Ib)'}. Click to toggle.`}
                        >
                          via {isDbBreakerBasis ? 'I' : 'Ib'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                            status === 'EXCEEDED'
                              ? 'text-rose-700 dark:text-[#fb7185]'
                              : status === 'ACCEPTABLE'
                              ? 'text-amber-700 dark:text-[#ffb800]'
                              : 'text-emerald-700 dark:text-[#34d399]'
                          }`}
                        >
                          {dbVdPercent.toFixed(2)}% drop
                        </span>

                        {status === 'OPTIMAL' ? (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border border-emerald-400 dark:border-[#34d399]/50 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={
                              isFedFromSubDb && upstreamBoardCode
                                ? `Within allowable limit of ≤ ${allowableLimit.toFixed(2)}% (4.00% max MSB minus ${parentVdPercent.toFixed(2)}% upstream via ${upstreamBoardCode}). Total cumulative drop from MSB: ${cumulativeVdPercent.toFixed(2)}% (≤ 2.5% optimal).`
                                : `Fed directly from MSB. Within recommended 2.5% feeder drop limit (IEC 60364-5-52 / BS 7671).`
                            }
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-[#34d399]" />
                            <span>≤ {isFedFromSubDb ? `${allowableLimit.toFixed(2)}%` : '4%'} OK</span>
                          </span>
                        ) : status === 'ACCEPTABLE' ? (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={
                              isFedFromSubDb && upstreamBoardCode
                                ? `Passes allowable limit of ≤ ${allowableLimit.toFixed(2)}% (4.00% max MSB minus ${parentVdPercent.toFixed(2)}% upstream via ${upstreamBoardCode}). Total cumulative drop from MSB: ${cumulativeVdPercent.toFixed(2)}% (≤ 4.0% acceptable).`
                                : `Fed directly from MSB. Acceptable within 4.0% sub-main limit (BS 7671).`
                            }
                          >
                            <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-[#ffb800]" />
                            <span>≤ {isFedFromSubDb ? `${allowableLimit.toFixed(2)}%` : '4%'} Pass</span>
                          </span>
                        ) : (
                          <span
                            className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border border-rose-400 dark:border-[#fb7185]/60 inline-flex items-center gap-1 leading-none whitespace-nowrap"
                            title={
                              isFedFromSubDb && upstreamBoardCode
                                ? `Voltage drop exceeds dynamic allowable limit of ${allowableLimit.toFixed(2)}% (4.00% max MSB minus ${parentVdPercent.toFixed(2)}% upstream via ${upstreamBoardCode})! Total cumulative drop to DB: ${cumulativeVdPercent.toFixed(2)}% exceeds 4.00%. Upsize cable using (+) button or shorten run.`
                                : `Fed directly from MSB. Voltage drop exceeds 4.0% limit! Upsize cable using (+) button or shorten run.`
                            }
                          >
                            <AlertTriangle className="w-3 h-3 text-rose-600 dark:text-[#fb7185]" />
                            <span>&gt; {isFedFromSubDb ? `${allowableLimit.toFixed(2)}%` : '4%'} High</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={handleToggleBasis}
                      className="text-[10px] font-mono text-slate-600 dark:text-white/60 leading-tight tabular-nums cursor-pointer hover:text-amber-700 dark:hover:text-[#ffb800] transition-colors select-none truncate"
                      title={`Voltage drop factor per BS 7671 Table 4E4B (Copper) / Table 4J4B (Aluminium). Material: ${(currentDb.incomerConductorMaterial || 'COPPER') === 'ALUMINIUM' ? 'Aluminium (Al)' : 'Copper (Cu)'}. Click to toggle calculation basis between Breaker Rating (I: ${dbBreakerAmps}A) and Design Current (Ib: ${currentDb.incomerCurrentAmps.toFixed(1)}A).`}
                    >
                      {(currentDb.voltageDropMvPerAmpMeter !== undefined && Math.round(currentDb.voltageDropMvPerAmpMeter * 100) !== currentDb.voltageDropMvPerAmpMeter * 100) ? currentDb.voltageDropMvPerAmpMeter.toFixed(3) : (currentDb.voltageDropMvPerAmpMeter ?? 0).toFixed(2)} mV/A/m × {dbActiveCurrent.toFixed(1)}A × {currentDb.cableLengthMeters ?? 25}m = <strong className="text-slate-900 dark:text-[#f0f4f8] font-semibold">{(currentDb.voltageDropV ?? 0).toFixed(2)} V</strong>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Card 3 - Phase Balance & Incomer Loading Gauge */}
          {currentDb.isThreePhase ? (
            <div className="min-w-0 bg-slate-50 dark:bg-[#070a0f] p-2 border border-slate-200 dark:border-white/20 flex flex-col justify-between gap-1.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 flex-nowrap">
                  <div className="flex items-center gap-1 min-w-0">
                    <Scale className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffb800] shrink-0" />
                    <span className="text-[11px] xl:text-xs font-mono font-bold uppercase tracking-tight xl:tracking-wide text-slate-900 dark:text-[#f0f4f8] whitespace-nowrap truncate">Phase Balance (R-Y-B)</span>
                  </div>
                  <button
                    onClick={handleAutoBalance}
                    className="shrink-0 whitespace-nowrap text-[10px] font-mono font-bold uppercase tracking-tight xl:tracking-wide text-black bg-[#ffb800] hover:bg-amber-300 px-2 py-0.5 transition-colors cursor-pointer leading-tight"
                  >
                    Auto-Balance
                  </button>
                </div>

                {/* Live Bar Graphs for R, Y, B */}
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
                      <span className="font-bold text-slate-900 dark:text-white text-[11px]">{currentDb.connectedLoadKW.toFixed(2)} kW</span>
                      <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                      <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentDb.connectedLoadKVA.toFixed(2)} kVA</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                    <span className="min-w-0">Maximum Demand:</span>
                    <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                      <span className="font-bold text-amber-700 dark:text-[#ffb800] text-[11px]">{currentDb.maximumDemandKW.toFixed(2)} kW</span>
                      <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                      <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentDb.maximumDemandKVA.toFixed(2)} kVA</span>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between text-slate-600 dark:text-white/65 gap-1 min-h-[16px]">
                    <span className="shrink-0">Design Current:</span>
                    <div className="tabular-nums text-right min-w-0 flex flex-wrap justify-end items-baseline gap-x-0.5">
                      <span className="font-bold text-slate-900 dark:text-white text-[11px] whitespace-nowrap">{currentDb.incomerCurrentAmps.toFixed(1)} A</span>
                      <span className="text-slate-600 dark:text-white/60 text-[10px] font-normal whitespace-nowrap">
                        Max ({maxPhaseLabel})
                      </span>
                      {currentDb.incomerBreaker?.rating ? (
                        <span className="whitespace-nowrap">
                          <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                          <span className="text-slate-700 dark:text-[#f0f4f8]/85 font-medium text-[10px]">
                            {((currentDb.incomerCurrentAmps / currentDb.incomerBreaker.rating) * 100).toFixed(0)}% of In ({currentDb.incomerBreaker.rating}A)
                          </span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Single Phase (1-Phase 2-Wire) Incomer Loading Status */
            <div className="min-w-0 bg-slate-50 dark:bg-[#070a0f] p-2 border border-slate-200 dark:border-white/20 flex flex-col justify-between gap-1.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5 flex-nowrap">
                  <div className="flex items-center gap-1 min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 dark:text-[#38bdf8] shrink-0" />
                    <span className="text-[11px] xl:text-xs font-mono font-bold uppercase tracking-tight xl:tracking-wide text-slate-900 dark:text-[#f0f4f8] whitespace-nowrap truncate">1-Phase Incoming Loading</span>
                  </div>
                </div>

                <div className="space-y-0.5 text-[10.5px] font-mono leading-tight">
                  <div className="flex items-center justify-between text-slate-600 dark:text-white/65 min-h-[16px]">
                    <span>Assigned Sub-DB Phase:</span>
                    <span
                      className={`font-bold font-mono px-1.5 py-0.5 text-[10.5px] border leading-none ${
                        (currentDb.phase || 'R') === 'R'
                          ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-300 dark:border-[#fb7185]/50'
                          : currentDb.phase === 'Y'
                          ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-300 dark:border-[#ffb800]/50'
                          : 'bg-blue-50 dark:bg-[#03142e] text-blue-700 dark:text-[#60a5fa] border-blue-300 dark:border-[#60a5fa]/50'
                      }`}
                    >
                      Phase {currentDb.phase || 'R'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600 dark:text-white/65 min-h-[16px]">
                    <span>Supply Voltage:</span>
                    <span className="font-bold text-[11px] text-slate-900 dark:text-white">{voltageSystem.Vln} V (L-N)</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600 dark:text-white/65 min-h-[16px]">
                    <span>Phase Line Current (IL):</span>
                    <span className="font-bold text-[11px] text-slate-900 dark:text-white">{currentDb.incomerCurrentAmps.toFixed(1)} A</span>
                  </div>
                </div>
              </div>

              {/* Relocated Incomer Load & Metrics Section at lowest position of 1-Phase Incoming Loading card */}
              <div className="pt-1.5 border-t border-slate-200 dark:border-white/15">
                <div className="space-y-0.5 text-[10.5px] font-mono leading-tight tracking-tight">
                  <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                    <span className="min-w-0">Connected Load:</span>
                    <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                      <span className="font-bold text-slate-900 dark:text-white text-[11px]">{currentDb.connectedLoadKW.toFixed(2)} kW</span>
                      <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                      <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentDb.connectedLoadKVA.toFixed(2)} kVA</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                    <span className="min-w-0">Maximum Demand:</span>
                    <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                      <span className="font-bold text-amber-700 dark:text-[#ffb800] text-[11px]">{currentDb.maximumDemandKW.toFixed(2)} kW</span>
                      <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                      <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">{currentDb.maximumDemandKVA.toFixed(2)} kVA</span>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between text-slate-600 dark:text-white/65 gap-1 min-h-[16px]">
                    <span className="shrink-0">Design Current:</span>
                    <div className="tabular-nums text-right min-w-0 flex flex-wrap justify-end items-baseline gap-x-0.5">
                      <span className="font-bold text-slate-900 dark:text-white text-[11px] whitespace-nowrap">{currentDb.incomerCurrentAmps.toFixed(1)} A</span>
                      {currentDb.incomerBreaker?.rating ? (
                        <span className="whitespace-nowrap">
                          <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                          <span className="text-slate-700 dark:text-[#f0f4f8]/85 font-medium text-[10px]">
                            {((currentDb.incomerCurrentAmps / currentDb.incomerBreaker.rating) * 100).toFixed(0)}% of In ({currentDb.incomerBreaker.rating}A)
                          </span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
          {balanceMessage && (
            <div className="lg:col-span-3 p-2.5 bg-emerald-50 dark:bg-[#032616] border border-emerald-400 dark:border-[#34d399]/50 text-xs text-emerald-700 dark:text-[#34d399] font-mono">
              {balanceMessage}
            </div>
          )}
        </section>

        {/* BOTTOM ROW: Full-Width Circuit Schedule Table */}
        <div className="flex-1 min-w-0 w-full lg:min-h-0 lg:flex lg:flex-col">
          <div className="bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 overflow-hidden lg:flex-1 lg:min-h-0 lg:flex lg:flex-col shadow-xs dark:shadow-none">
        <div className="shrink-0 h-[36px] px-4 sm:px-5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-[#f0f4f8] leading-none whitespace-nowrap">
              Circuit Schedule
            </h3>
            {circuitSortDirection !== 'none' && (
              <button
                type="button"
                onClick={() => setCircuitSortDirection('none')}
                className="px-1.5 h-[20px] text-[10px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] hover:bg-amber-100 dark:hover:bg-[#ffb800]/20 text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/50 transition-colors cursor-pointer inline-flex items-center gap-1 leading-none whitespace-nowrap"
                title="Click to reset to default order"
              >
                <span>Sorted: {circuitSortDirection === 'asc' ? 'A–Z' : 'Z–A'}</span>
                <span className="font-bold text-amber-800 dark:text-[#ffb800]">✕</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Preset Groups Configuration Button */}
            <button
              type="button"
              onClick={() => setIsPresetModalOpen(true)}
              className="px-2 h-[24px] border border-slate-300 dark:border-white/28 bg-white dark:bg-[#070a0f] hover:bg-slate-200 dark:hover:bg-white/10 text-slate-900 dark:text-[#f0f4f8] text-[11px] font-mono font-semibold flex items-center gap-1.5 leading-none transition-colors cursor-pointer whitespace-nowrap"
              title="Configure and manage circuit preset groups (Type A, Type B, etc.)"
            >
              <Sliders className="w-3 h-3 text-amber-600 dark:text-[#ffb800]" />
              <span>Preset Groups</span>
              <span className="px-1 h-[15px] inline-flex items-center text-[9.5px] font-mono bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/40 font-bold tabular-nums leading-none">
                {activePresets.length}
              </span>
            </button>

            <button
              onClick={handleAddCircuit}
              className="px-2 h-[24px] bg-[#ffb800] hover:bg-amber-300 text-black text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 leading-none transition-colors cursor-pointer whitespace-nowrap"
              title="Add a new branch circuit"
            >
              <Plus className="w-3 h-3" />
              <span>Add Circuit</span>
            </button>
          </div>
        </div>

        {/* FULL DATA GRID TABLE VIEW */}
        <div className="overflow-auto overscroll-contain lg:flex-1 lg:min-h-0 bg-slate-50 dark:bg-[#070a0f]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100 dark:bg-[#080c14] text-slate-600 dark:text-white/70 font-mono uppercase tracking-wider border-b border-slate-300 dark:border-white/28 text-[10px]">
                  <th className="py-1.5 px-2 w-8 text-center text-slate-400 dark:text-white/40 select-none whitespace-nowrap" title="Drag handle to reorder rows">
                    <GripVertical className="w-3.5 h-3.5 mx-auto text-slate-400 dark:text-white/40" />
                  </th>
                  <th className="py-1.5 px-2.5 w-10 text-center whitespace-nowrap">#</th>
                  <th
                    onClick={toggleCircuitSort}
                    className="py-1.5 px-2.5 min-w-[180px] whitespace-nowrap cursor-pointer select-none hover:bg-slate-200/70 dark:hover:bg-white/5 transition-colors group/col"
                    title={
                      circuitSortDirection === 'asc'
                        ? 'Sorted A–Z (Ascending). Click to sort Z–A.'
                        : circuitSortDirection === 'desc'
                        ? 'Sorted Z–A (Descending). Click to reset to default order.'
                        : 'Click to sort alphabetically by Circuit Description (A–Z)'
                    }
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={circuitSortDirection !== 'none' ? 'text-amber-700 dark:text-[#ffb800] font-bold' : ''}>
                        Circuit Description
                      </span>
                      {circuitSortDirection === 'asc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs" aria-label="Sorted A to Z">
                          ▲ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/40 px-1">A–Z</span>
                        </span>
                      ) : circuitSortDirection === 'desc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs" aria-label="Sorted Z to A">
                          ▼ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-300 dark:border-[#ffb800]/40 px-1">Z–A</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-white/40 text-[10px] opacity-40 group-hover/col:opacity-100 transition-opacity">
                          ▲▼
                        </span>
                      )}
                    </div>
                  </th>
                  <th className="py-1.5 px-2.5 min-w-[130px] whitespace-nowrap">Group / Category</th>
                  <th className="py-1.5 px-2.5 w-16 text-center whitespace-nowrap">Phase</th>
                  <th className="py-1.5 px-2.5 w-16 text-right whitespace-nowrap">Qty</th>
                  <th className="py-1.5 px-2.5 w-20 text-right whitespace-nowrap">Load (W)</th>
                  <th className="py-1.5 px-2.5 w-16 text-right whitespace-nowrap">PF</th>
                  <th className="py-1.5 px-2.5 w-16 text-right whitespace-nowrap">DF</th>
                  <th className="py-1.5 px-2.5 w-20 text-right whitespace-nowrap">CL (kW)</th>
                  <th className="py-1.5 px-2.5 w-20 text-right font-bold text-amber-700 dark:text-[#ffb800] whitespace-nowrap">MD (kW)</th>
                  <th className="py-1.5 px-2.5 w-16 text-right whitespace-nowrap">I (A)</th>
                  <th className="py-1.5 px-2.5 w-16 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/12 font-mono text-[11px] bg-white dark:bg-transparent">
                {sortedCircuits.map((circuit, index) => {
                  const isPresetLocked = Boolean(circuit.presetId);
                  const currentPreset = circuit.presetId
                    ? activePresets.find((p) => p.id === circuit.presetId)
                    : null;
                  const lockTooltip = isPresetLocked
                    ? `Locked by preset "${currentPreset?.name || 'Preset'}". Modify values in Preset Groups modal.`
                    : undefined;

                  const phaseBadgeColors = !currentDb.isThreePhase
                    ? 'bg-blue-50 dark:bg-[#03142e] text-blue-700 dark:text-[#60a5fa] border-blue-400 dark:border-[#60a5fa]/50'
                    : {
                        R: 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/50',
                        Y: 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50',
                        B: 'bg-blue-50 dark:bg-[#03142e] text-blue-700 dark:text-[#60a5fa] border-blue-400 dark:border-[#60a5fa]/50',
                        '3P': 'bg-slate-100 dark:bg-black text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/28 font-bold',
                      }[circuit.phase] || 'bg-slate-100 dark:bg-black text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/28';

                  return (
                    <tr
                      key={circuit.id}
                      draggable={circuitSortDirection === 'none' && canDragCircuitIndex === index}
                      onDragStart={(e) => handleCircuitDragStart(e, index)}
                      onDragOver={(e) => handleCircuitDragOver(e, index)}
                      onDrop={(e) => handleCircuitDrop(e, index)}
                      onDragEnd={handleCircuitDragEnd}
                      className={`h-[30px] transition-all duration-150 group ${
                        draggedCircuitIndex === index
                          ? 'opacity-35 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800] scale-[0.99]'
                          : dragOverCircuitIndex === index
                          ? 'bg-amber-100/70 dark:bg-[#ffb800]/15 border-y-2 border-amber-500 dark:border-[#ffb800]'
                          : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      {/* Drag Handle (Only this handle initiates row reordering) */}
                      <td
                        className="py-0.5 px-1 text-center text-slate-400 dark:text-white/40 select-none align-middle"
                        title={
                          circuitSortDirection !== 'none'
                            ? 'Manual reordering is disabled while sorted. Reset sort to reorder.'
                            : 'Click and drag handle to reorder circuit'
                        }
                      >
                        <span
                          onMouseDown={() => {
                            if (circuitSortDirection === 'none') setCanDragCircuitIndex(index);
                          }}
                          onMouseUp={() => setCanDragCircuitIndex(null)}
                          onTouchStart={() => {
                            if (circuitSortDirection === 'none') setCanDragCircuitIndex(index);
                          }}
                          onTouchEnd={() => setCanDragCircuitIndex(null)}
                          className={`inline-flex items-center justify-center w-5 h-5 transition-colors align-middle ${
                            circuitSortDirection !== 'none'
                              ? 'cursor-not-allowed opacity-30 text-slate-300 dark:text-white/20'
                              : 'hover:bg-slate-200 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white cursor-grab active:cursor-grabbing text-slate-400 dark:text-white/40 group-hover:text-slate-700 dark:group-hover:text-white/70'
                          }`}
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                      </td>

                      {/* Index */}
                      <td className="py-0.5 px-2.5 text-center text-slate-500 dark:text-white/50 font-mono font-medium tabular-nums align-middle leading-none">
                        {index + 1}
                      </td>

                      {/* Circuit Name */}
                      <td className="py-0.5 px-2.5 font-sans align-middle">
                        <input
                          type="text"
                          value={circuit.name}
                          onChange={(e) => handleCircuitChange(circuit.id, { name: e.target.value })}
                          className="block w-full h-[20px] bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1.5 py-0 text-[11px] leading-[20px] text-slate-900 dark:text-[#f0f4f8] focus:outline-none"
                        />
                      </td>

                      {/* Group / Category */}
                      <td className="py-0.5 px-2.5 font-sans align-middle">
                        <div className="flex items-center gap-1.5 h-[20px]">
                          {isPresetLocked ? (
                            <span
                              title={`Preset: ${currentPreset?.name || 'Preset'}`}
                              className="inline-flex items-center"
                            >
                              <Sliders className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffb800] shrink-0" />
                            </span>
                          ) : (
                            CATEGORY_ICONS[circuit.category]
                          )}
                          <select
                            value={
                              circuit.presetId
                                ? `preset:${circuit.presetId}`
                                : `custom:${circuit.category}`
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val.startsWith('preset:')) {
                                const pid = val.replace('preset:', '');
                                const preset = activePresets.find((p) => p.id === pid);
                                if (preset) {
                                  handleCircuitChange(circuit.id, {
                                    presetId: preset.id,
                                    category: preset.category || 'CUSTOM',
                                    quantity: preset.quantity,
                                    unitWatts: preset.unitWatts,
                                    powerFactor: preset.powerFactor,
                                    diversityFactor: preset.diversityFactor,
                                  });
                                }
                              } else {
                                const cat = val.replace('custom:', '') as CircuitCategory;
                                const def = CATEGORY_DEFAULTS[cat];
                                handleCircuitChange(circuit.id, {
                                  presetId: undefined,
                                  category: cat,
                                  powerFactor: def ? def.defaultPowerFactor : circuit.powerFactor,
                                  diversityFactor: def ? def.defaultDiversity : circuit.diversityFactor,
                                });
                              }
                            }}
                            className="h-[20px] bg-slate-50 dark:bg-[#070a0f] text-slate-900 dark:text-[#f0f4f8] text-[11px] leading-[18px] border border-transparent hover:border-slate-300 dark:hover:border-white/20 focus:border-amber-600 dark:focus:border-[#ffb800] py-0 px-1 focus:outline-none cursor-pointer font-medium"
                          >
                            <optgroup label="-Custom-" className="bg-white dark:bg-black text-slate-500 dark:text-white/60">
                              <option value="custom:LIGHTING" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Lighting Circuits</option>
                              <option value="custom:RECEPTACLE" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Small Power / Receptacles</option>
                              <option value="custom:HVAC" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">HVAC & Mechanical</option>
                              <option value="custom:POWER_APPLIANCE" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Appliances & Cooking</option>
                              <option value="custom:MOTOR_PUMP" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Motors & Pumps</option>
                              <option value="custom:IT_CRITICAL" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">IT & Critical Racks</option>
                              <option value="custom:SPARE" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Spare / Provision</option>
                              <option value="custom:CUSTOM" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">Custom Load</option>
                            </optgroup>
                            <optgroup label="-Preset-" className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">
                              {activePresets.map((p) => (
                                <option key={p.id} value={`preset:${p.id}`} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                                  {p.name}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </div>
                      </td>

                      {/* Phase Allocation */}
                      <td className="py-0.5 px-2.5 text-center align-middle">
                        <select
                          value={circuit.phase}
                          onChange={(e) =>
                            handleCircuitChange(circuit.id, { phase: e.target.value as PhaseType })
                          }
                          className={`inline-block align-middle h-[20px] text-[10.5px] leading-[18px] font-bold px-1.5 py-0 border ${phaseBadgeColors} focus:outline-none cursor-pointer`}
                        >
                          {currentDb.isThreePhase ? (
                            <>
                              <option value="R" className="bg-white dark:bg-black text-rose-700 dark:text-[#fb7185]">Phase R</option>
                              <option value="Y" className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">Phase Y</option>
                              <option value="B" className="bg-white dark:bg-black text-blue-700 dark:text-[#60a5fa]">Phase B</option>
                              <option value="3P" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">3-Phase</option>
                            </>
                          ) : (
                            <option value="R" className="bg-white dark:bg-black text-blue-700 dark:text-[#60a5fa]">1-Phase (L-N)</option>
                          )}
                        </select>
                      </td>

                      {/* Quantity: 1. Qty */}
                      <td className="py-0.5 px-2.5 text-right align-middle">
                        <NumericInput
                          min={0}
                          step={1}
                          allowDecimals={false}
                          fallbackValue={1}
                          value={circuit.quantity}
                          onChange={(val) => {
                            handleCircuitChange(circuit.id, {
                              quantity: val,
                            });
                          }}
                          className="inline-block align-middle w-12 h-[20px] text-right px-1 py-0 text-[11px] leading-[20px] tabular-nums bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8] focus:outline-none"
                          aria-label={`Quantity for ${circuit.name}`}
                        />
                      </td>

                      {/* Unit Watts: 2. Unit(W) */}
                      <td className="py-0.5 px-2.5 text-right align-middle">
                        <NumericInput
                          step={10}
                          min={0}
                          allowDecimals={true}
                          disabled={isPresetLocked}
                          title={lockTooltip}
                          fallbackValue={1000}
                          value={circuit.unitWatts}
                          onChange={(val) =>
                            handleCircuitChange(circuit.id, {
                              unitWatts: val,
                            })
                          }
                          className={`inline-block align-middle w-16 h-[20px] text-right px-1 py-0 text-[11px] leading-[20px] tabular-nums focus:outline-none ${
                            isPresetLocked
                              ? 'bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-white/40 cursor-not-allowed select-none border border-slate-200 dark:border-white/15'
                              : 'bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8]'
                          }`}
                          aria-label={`Unit Load (W) for ${circuit.name}`}
                        />
                      </td>

                      {/* Power Factor: 3. PF */}
                      <td className="py-0.5 px-2.5 text-right align-middle">
                        <DecimalInput
                          min={0}
                          max={1.0}
                          step={0.01}
                          disabled={isPresetLocked}
                          title={lockTooltip}
                          value={circuit.powerFactor}
                          onChange={(val) =>
                            handleCircuitChange(circuit.id, { powerFactor: val })
                          }
                          className={`inline-block align-middle w-12 h-[20px] text-right px-1 py-0 text-[11px] leading-[20px] tabular-nums focus:outline-none ${
                            isPresetLocked
                              ? 'bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-white/40 cursor-not-allowed select-none border border-slate-200 dark:border-white/15'
                              : 'bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8]'
                          }`}
                          aria-label={`Power Factor for ${circuit.name}`}
                        />
                      </td>

                      {/* Diversity Factor: 4. DF */}
                      <td className="py-0.5 px-2.5 text-right align-middle">
                        <DecimalInput
                          min={0}
                          max={1.0}
                          step={0.05}
                          disabled={isPresetLocked}
                          title={lockTooltip}
                          value={circuit.diversityFactor}
                          onChange={(val) =>
                            handleCircuitChange(circuit.id, { diversityFactor: val })
                          }
                          className={`inline-block align-middle w-12 h-[20px] text-right px-1 py-0 text-[11px] leading-[20px] font-semibold tabular-nums focus:outline-none ${
                            isPresetLocked
                              ? 'bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-white/40 cursor-not-allowed select-none border border-slate-200 dark:border-white/15'
                              : 'bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8]'
                          }`}
                          aria-label={`Diversity Factor for ${circuit.name}`}
                        />
                      </td>

                      {/* Connected Load kW: 5. CL(kw) after DF */}
                      <td className="py-0.5 px-2.5 text-right text-slate-600 dark:text-white/70 tabular-nums align-middle leading-none">
                        {circuit.connectedLoadKW.toFixed(2)}
                      </td>

                      {/* Maximum Demand kW: MD(kW) */}
                      <td className="py-0.5 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums align-middle leading-none">
                        {circuit.maximumDemandKW.toFixed(2)}
                      </td>

                      {/* Current Ib: 6. Ib (A) */}
                      <td className="py-0.5 px-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums align-middle leading-none">
                        {circuit.currentIb.toFixed(1)}
                      </td>

                      {/* Actions */}
                      <td className="py-0.5 px-2.5 text-center align-middle">
                        <div className="flex items-center justify-center gap-1 h-[20px]">
                          <button
                            onClick={() => handleDuplicateCircuit(circuit)}
                            className="w-5 h-5 inline-flex items-center justify-center text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                            title="Duplicate Circuit"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteCircuit(circuit.id)}
                            className="w-5 h-5 inline-flex items-center justify-center text-slate-500 dark:text-white/55 hover:text-rose-700 dark:hover:text-[#fb7185] transition-colors cursor-pointer"
                            title="Delete Circuit"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      </div>

      {/* Preset Groups Configuration Modal */}
      <PresetGroupsModal
        isOpen={isPresetModalOpen}
        onClose={() => setIsPresetModalOpen(false)}
        presets={activePresets}
        onUpdatePresets={handleUpdatePresets}
        circuitUsageCounts={circuitUsageCounts}
      />
    </>
  );
};
