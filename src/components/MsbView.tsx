import React, { useState, useMemo } from 'react';
import {
  MainSwitchBoard,
  CableBusductBoard,
  SubDistributionBoard,
  DistributionBoard,
  MsbDirectLoad,
  VoltageSystem,
  EssentialGensetType,
  CableScheduleEntry,
  GeneratorSizingScope,
} from '../types/electrical';
import {
  ShieldCheck,
  Zap,
  Flame,
  BatteryCharging,
  Trash2,
  Cpu,
  ArrowRight,
  Copy,
  Scale,
  CheckCircle2,
  AlertTriangle,
  GripVertical,
  Calculator,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FileText,
  GitFork,
} from 'lucide-react';
import {
  calculateMsbPhaseBalance,
  autoConfigureCapacitorSteps,
  getStepTransformerSize,
  getStepBreakerSize,
  calculateBusbarSizing,
  getGeneratorScopeLabel,
  normalizeUtilizationDecimal,
} from '../utils/electricalCalculations';
import { CapacitorBankModal } from './CapacitorBankModal';
import { BusbarSizingModal } from './BusbarSizingModal';
import { GeneratorSizingModal } from './GeneratorSizingModal';
import { NumericInput } from './NumericInput';

interface MsbViewProps {
  msb?: MainSwitchBoard;
  msbs: MainSwitchBoard[];
  selectedMsbId: string;
  onAddMsb: () => void;
  onUpdateMsb: (updated: MainSwitchBoard) => void;
  cableBusducts?: CableBusductBoard[];
  subDbs: SubDistributionBoard[];
  dbs?: DistributionBoard[];
  directLoads?: MsbDirectLoad[];
  onUpdateDirectLoads?: (loads: MsbDirectLoad[]) => void;
  onNavigateToCableBusduct?: (cbId: string) => void;
  onNavigateToSubDb: (subDbId: string) => void;
  onNavigateToDb?: (dbId: string) => void;
  onDuplicateCableBusduct?: (cb: CableBusductBoard) => void;
  onDeleteCableBusduct?: (cbId: string) => void;
  onUpdateCableBusduct?: (updated: CableBusductBoard) => void;
  onReorderCableBusducts?: (reordered: CableBusductBoard[]) => void;
  onDuplicateSubDb?: (subDb: SubDistributionBoard) => void;
  onDeleteSubDb?: (subDbId: string) => void;
  onDuplicateDb?: (db: DistributionBoard) => void;
  onDeleteDb?: (dbId: string) => void;
  onUpdateSubDb?: (updated: SubDistributionBoard) => void;
  onUpdateDb?: (updated: DistributionBoard) => void;
  onReorderSubDbs?: (reorderedSubDbs: SubDistributionBoard[]) => void;
  onReorderDbs?: (reorderedDbs: DistributionBoard[]) => void;
  onAutoBalanceMsb?: (priorityOrder?: ('R' | 'Y' | 'B')[], cycleIndex?: number) => void;
  voltageSystem: VoltageSystem;
  cableSchedule?: CableScheduleEntry[];
}

export const MsbView: React.FC<MsbViewProps> = ({
  msbs,
  selectedMsbId,
  onAddMsb,
  onUpdateMsb,
  cableBusducts = [],
  subDbs,
  dbs = [],
  directLoads = [],
  onUpdateDirectLoads: _onUpdateDirectLoads,
  onNavigateToCableBusduct,
  onNavigateToSubDb,
  onNavigateToDb,
  onDuplicateCableBusduct,
  onDeleteCableBusduct,
  onUpdateCableBusduct,
  onReorderCableBusducts,
  onDuplicateSubDb,
  onDeleteSubDb,
  onDuplicateDb,
  onDeleteDb,
  onUpdateSubDb,
  onUpdateDb,
  onReorderSubDbs,
  onReorderDbs,
  onAutoBalanceMsb,
  voltageSystem,
  cableSchedule,
}) => {
  const currentMsb = useMemo(() => {
    return msbs.find((m) => m.id === selectedMsbId) || msbs[0];
  }, [msbs, selectedMsbId]);

  const [balanceMessage, setBalanceMessage] = useState<string | null>(null);
  const [autoBalanceCount, setAutoBalanceCount] = useState<number>(0);

  // Capacitor Bank state and handlers
  const [isCapacitorModalOpen, setIsCapacitorModalOpen] = useState(false);

  // Busbar Sizing Calculator modal state
  const [isBusbarModalOpen, setIsBusbarModalOpen] = useState(false);

  // Generator Sizing Formula & Workings modal state
  const [isGeneratorModalOpen, setIsGeneratorModalOpen] = useState(false);

  // Live Busbar Sizing calculation
  const activeBusbarSizing = useMemo(() => {
    if (currentMsb?.busbarSizing) return currentMsb.busbarSizing;
    if (!currentMsb) return undefined;
    return calculateBusbarSizing({
      material: currentMsb.busbarMaterial,
      currentDensityJ: currentMsb.busbarCurrentDensity,
      designCurrentId: currentMsb.busbarDesignCurrentId,
      breakerRating: currentMsb.mainIncomerBreaker?.rating,
      totalPlantCurrentAmps: currentMsb.totalPlantCurrentAmps,
      shortCircuitCurrentIcwKA: currentMsb.busbarIcwKA,
      faultDurationSec: currentMsb.busbarFaultDuration,
      materialConstantK: currentMsb.busbarMaterialConstantK,
      selectedWidth: currentMsb.busbarSelectedWidth,
      selectedThickness: currentMsb.busbarSelectedThickness,
      selectedRuns: currentMsb.busbarSelectedRuns,
      manualOverride: currentMsb.busbarManualOverride,
    });
  }, [currentMsb]);

  const handleAutoConfigureCapacitor = () => {
    if (!currentMsb) return;
    const stepsCount = currentMsb.capacitorStepsCount ?? 12;
    const requiredQ = currentMsb.capacitorBankSizing?.requiredKVArRated || 0;
    const autoAllocations = autoConfigureCapacitorSteps(requiredQ, stepsCount);
    onUpdateMsb({
      ...currentMsb,
      customCapacitorSteps: autoAllocations,
    });
  };

  const handleUpdateStepQty = (sizeKVAr: number, newQty: number) => {
    if (!currentMsb) return;
    const qty = Math.max(0, Math.min(32, newQty));
    const currentSteps = currentMsb.capacitorBankSizing?.steps || [];
    const updated = currentSteps.map((s) =>
      s.sizeKVAr === sizeKVAr ? { sizeKVAr: s.sizeKVAr, quantity: qty } : { sizeKVAr: s.sizeKVAr, quantity: s.quantity }
    );
    onUpdateMsb({
      ...currentMsb,
      customCapacitorSteps: updated,
    });
  };

  // Column sorting state for Feeder Schedule ("Feeder Code")
  const [feederSortDirection, setFeederSortDirection] = useState<'none' | 'asc' | 'desc'>('none');

  const toggleFeederSort = () => {
    setFeederSortDirection((prev) => {
      if (prev === 'none') return 'asc';
      if (prev === 'asc') return 'desc';
      return 'none';
    });
  };

  // Drag and Drop state for Cable/Busduct feeders reordering
  const [draggedCbIndex, setDraggedCbIndex] = useState<number | null>(null);
  const [dragOverCbIndex, setDragOverCbIndex] = useState<number | null>(null);
  const [canDragCbIndex, setCanDragCbIndex] = useState<number | null>(null);

  const handleCbDragStart = (e: React.DragEvent, index: number) => {
    if (feederSortDirection !== 'none' || canDragCbIndex !== index) {
      e.preventDefault();
      return;
    }
    const targetTag = (e.target as HTMLElement).tagName;
    if (['INPUT', 'SELECT', 'BUTTON', 'OPTION', 'TEXTAREA'].includes(targetTag)) {
      e.preventDefault();
      return;
    }
    setDraggedCbIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleCbDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedCbIndex !== null && draggedCbIndex !== index) {
      setDragOverCbIndex(index);
    }
  };

  const handleCbDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedCbIndex !== null && draggedCbIndex !== targetIndex && onReorderCableBusducts) {
      const currentLinked = [...linkedCableBusducts];
      const [moved] = currentLinked.splice(draggedCbIndex, 1);
      currentLinked.splice(targetIndex, 0, moved);

      let linkedIdx = 0;
      const newCbs = cableBusducts.map((cb) => {
        const isLinked = cb.msbId === currentMsb.id || (!cb.msbId && currentMsb.id === msbs[0]?.id);
        if (isLinked) {
          const item = currentLinked[linkedIdx];
          linkedIdx++;
          return item;
        }
        return cb;
      });
      onReorderCableBusducts(newCbs);
    }
    setDraggedCbIndex(null);
    setDragOverCbIndex(null);
    setCanDragCbIndex(null);
  };

  const handleCbDragEnd = () => {
    setDraggedCbIndex(null);
    setDragOverCbIndex(null);
    setCanDragCbIndex(null);
  };

  const handleToggleCbEssential = (cb: CableBusductBoard) => {
    const cur = cb.essentialGenset || 'NORMAL';
    const next: EssentialGensetType =
      cur === 'NORMAL' ? 'ESSENTIAL' : cur === 'ESSENTIAL' ? 'FIRE_LIFT_SAFETY' : 'NORMAL';
    onUpdateCableBusduct?.({
      ...cb,
      essentialGenset: next,
    });
  };

  // Drag and Drop state for Sub-DB feeders reordering (strictly initiated via Drag Handle)
  const [draggedSubDbIndex, setDraggedSubDbIndex] = useState<number | null>(null);
  const [dragOverSubDbIndex, setDragOverSubDbIndex] = useState<number | null>(null);
  const [canDragSubDbIndex, setCanDragSubDbIndex] = useState<number | null>(null);

  // Drag and Drop state for Direct DB feeders reordering (strictly initiated via Drag Handle)
  const [draggedDirectDbIndex, setDraggedDirectDbIndex] = useState<number | null>(null);
  const [dragOverDirectDbIndex, setDragOverDirectDbIndex] = useState<number | null>(null);
  const [canDragDirectDbIndex, setCanDragDirectDbIndex] = useState<number | null>(null);

  const handleSubDbDragStart = (e: React.DragEvent, index: number) => {
    if (feederSortDirection !== 'none') {
      e.preventDefault();
      return;
    }
    if (canDragSubDbIndex !== index) {
      e.preventDefault();
      return;
    }
    const targetTag = (e.target as HTMLElement).tagName;
    if (['INPUT', 'SELECT', 'BUTTON', 'OPTION', 'TEXTAREA'].includes(targetTag)) {
      e.preventDefault();
      return;
    }
    setDraggedSubDbIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleSubDbDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedSubDbIndex !== null && draggedSubDbIndex !== index) {
      setDragOverSubDbIndex(index);
    }
  };

  const handleSubDbDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedSubDbIndex !== null && draggedSubDbIndex !== targetIndex && onReorderSubDbs) {
      const currentLinked = [...linkedSubDbs];
      const [moved] = currentLinked.splice(draggedSubDbIndex, 1);
      currentLinked.splice(targetIndex, 0, moved);

      let linkedIdx = 0;
      const newSubDbs = subDbs.map((sb) => {
        const isDirectSub =
          (sb.msbId === currentMsb.id || (!sb.msbId && currentMsb.id === msbs[0]?.id)) &&
          (!sb.cableBusductId || !linkedCbIds.has(sb.cableBusductId));
        if (isDirectSub) {
          const item = currentLinked[linkedIdx];
          linkedIdx++;
          return item;
        }
        return sb;
      });
      onReorderSubDbs(newSubDbs);
    }
    setDraggedSubDbIndex(null);
    setDragOverSubDbIndex(null);
    setCanDragSubDbIndex(null);
  };

  const handleSubDbDragEnd = () => {
    setDraggedSubDbIndex(null);
    setDragOverSubDbIndex(null);
    setCanDragSubDbIndex(null);
  };

  const handleToggleSubDbEssential = (sb: SubDistributionBoard) => {
    const cur = sb.essentialGenset || 'NORMAL';
    const next: EssentialGensetType =
      cur === 'NORMAL' ? 'ESSENTIAL' : cur === 'ESSENTIAL' ? 'FIRE_LIFT_SAFETY' : 'NORMAL';
    onUpdateSubDb?.({
      ...sb,
      essentialGenset: next,
    });
  };

  const handleToggleDbEssential = (db: DistributionBoard) => {
    const cur = db.essentialGenset || 'NORMAL';
    const next: EssentialGensetType =
      cur === 'NORMAL' ? 'ESSENTIAL' : cur === 'ESSENTIAL' ? 'FIRE_LIFT_SAFETY' : 'NORMAL';
    onUpdateDb?.({
      ...db,
      essentialGenset: next,
    });
  };

  const handleDirectDbDragStart = (e: React.DragEvent, index: number) => {
    if (feederSortDirection !== 'none') {
      e.preventDefault();
      return;
    }
    if (canDragDirectDbIndex !== index) {
      e.preventDefault();
      return;
    }
    const targetTag = (e.target as HTMLElement).tagName;
    if (['INPUT', 'SELECT', 'BUTTON', 'OPTION', 'TEXTAREA'].includes(targetTag)) {
      e.preventDefault();
      return;
    }
    setDraggedDirectDbIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDirectDbDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedDirectDbIndex !== null && draggedDirectDbIndex !== index) {
      setDragOverDirectDbIndex(index);
    }
  };

  const handleDirectDbDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedDirectDbIndex !== null && draggedDirectDbIndex !== targetIndex && onReorderDbs) {
      const currentDirect = [...directDbs];
      const [moved] = currentDirect.splice(draggedDirectDbIndex, 1);
      currentDirect.splice(targetIndex, 0, moved);

      let directIdx = 0;
      const newDbs = dbs.map((db) => {
        const isDirect =
          db.subDbId === currentMsb.id ||
          db.subDbId === currentMsb.code ||
          (currentMsb.id === msbs[0]?.id && (db.subDbId === 'MSB' || db.subDbId === 'msb'));
        if (isDirect) {
          const item = currentDirect[directIdx];
          directIdx++;
          return item;
        }
        return db;
      });
      onReorderDbs(newDbs);
    }
    setDraggedDirectDbIndex(null);
    setDragOverDirectDbIndex(null);
    setCanDragDirectDbIndex(null);
  };

  const handleDirectDbDragEnd = () => {
    setDraggedDirectDbIndex(null);
    setDragOverDirectDbIndex(null);
    setCanDragDirectDbIndex(null);
  };

  // Cable/Busducts assigned directly to the currently selected MSB
  const linkedCableBusducts = useMemo(() => {
    if (!currentMsb) return [];
    return cableBusducts.filter(
      (cb) => cb.msbId === currentMsb.id || (!cb.msbId && currentMsb.id === msbs[0]?.id)
    );
  }, [cableBusducts, currentMsb, msbs]);

  const linkedCbIds = useMemo(() => new Set(linkedCableBusducts.map((cb) => cb.id)), [linkedCableBusducts]);

  // Direct Sub-DBs assigned directly to the currently selected MSB (excluding those fed via a Cable/Busduct)
  const linkedSubDbs = useMemo(() => {
    if (!currentMsb) return [];
    return subDbs.filter(
      (sb) =>
        (sb.msbId === currentMsb.id || (!sb.msbId && currentMsb.id === msbs[0]?.id)) &&
        (!sb.cableBusductId || !linkedCbIds.has(sb.cableBusductId))
    );
  }, [subDbs, currentMsb, msbs, linkedCbIds]);

  // Sub-DBs currently assigned to other MSBs (for quick linking)
  const unlinkedSubDbs = useMemo(() => {
    if (!currentMsb) return [];
    return subDbs.filter(
      (sb) => sb.msbId !== currentMsb.id && (sb.msbId || currentMsb.id !== msbs[0]?.id)
    );
  }, [subDbs, currentMsb, msbs]);

  // Direct DBs fed directly from this MSB
  const directDbs = useMemo(() => {
    if (!currentMsb) return [];
    return dbs.filter(
      (db) =>
        db.subDbId === currentMsb.id ||
        db.subDbId === currentMsb.code ||
        (currentMsb.id === msbs[0]?.id && (db.subDbId === 'MSB' || db.subDbId === 'msb'))
    );
  }, [dbs, currentMsb, msbs]);

  // Combined and sorted feeders (Cable/Busducts, Direct Sub-DBs, and Direct DBs) for Feeder Schedule
  interface MsbFeederRow {
    type: 'cableBusduct' | 'subDb' | 'db';
    code: string;
    cb?: CableBusductBoard;
    subDb?: SubDistributionBoard;
    db?: DistributionBoard;
    originalIndex: number;
  }

  const sortedFeeders = useMemo<MsbFeederRow[]>(() => {
    const list: MsbFeederRow[] = [
      ...linkedCableBusducts.map((cb, idx) => ({
        type: 'cableBusduct' as const,
        code: cb.code || '',
        cb,
        originalIndex: idx,
      })),
      ...linkedSubDbs.map((sb, idx) => ({
        type: 'subDb' as const,
        code: sb.code || '',
        subDb: sb,
        originalIndex: idx,
      })),
      ...directDbs.map((db, idx) => ({
        type: 'db' as const,
        code: db.code || '',
        db: db,
        originalIndex: idx,
      })),
    ];

    if (feederSortDirection === 'none') {
      return list;
    }

    return [...list].sort((a, b) => {
      const cmp = (a.code || '').localeCompare(b.code || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return feederSortDirection === 'asc' ? cmp : -cmp;
    });
  }, [linkedCableBusducts, linkedSubDbs, directDbs, feederSortDirection]);

  // Overall Phase Balance for current MSB
  const msbPhaseBalance = useMemo(() => {
    if (currentMsb?.phaseBalance) return currentMsb.phaseBalance;
    if (!currentMsb) return undefined;
    return calculateMsbPhaseBalance(
      linkedSubDbs,
      directDbs,
      directLoads,
      voltageSystem,
      currentMsb.overallBuildingDiversityFactor,
      linkedCableBusducts
    );
  }, [
    currentMsb,
    linkedCableBusducts,
    linkedSubDbs,
    directDbs,
    directLoads,
    voltageSystem,
  ]);

  // Essential and Fire Life-Safety calculations for the selected MSB
  const totalFireSafetyKW = useMemo(() => {
    const cbVal = linkedCableBusducts
      .filter((cb) => cb.essentialGenset === 'FIRE_LIFT_SAFETY')
      .reduce((sum, cb) => sum + cb.maximumDemandKW, 0);
    const subDbsVal = linkedSubDbs
      .filter((sb) => sb.essentialGenset === 'FIRE_LIFT_SAFETY')
      .reduce((sum, sb) => sum + sb.maximumDemandKW, 0);
    const directDbsVal = directDbs
      .filter((db) => db.essentialGenset === 'FIRE_LIFT_SAFETY')
      .reduce((sum, db) => sum + db.maximumDemandKW, 0);
    const majorVal = directLoads
      .filter(
        (l) =>
          l.equipmentType === 'FIRE_PUMP' ||
          (l.isEssential &&
            (l.code?.toLowerCase().includes('fire') ||
              l.name?.toLowerCase().includes('fire')))
      )
      .reduce((sum, l) => sum + l.maximumDemandKW, 0);
    return cbVal + subDbsVal + directDbsVal + majorVal;
  }, [linkedCableBusducts, linkedSubDbs, directDbs, directLoads]);

  const totalFireSafetyKVA = useMemo(() => {
    const cbVal = linkedCableBusducts
      .filter((cb) => cb.essentialGenset === 'FIRE_LIFT_SAFETY')
      .reduce((sum, cb) => sum + cb.maximumDemandKVA, 0);
    const subDbsVal = linkedSubDbs
      .filter((sb) => sb.essentialGenset === 'FIRE_LIFT_SAFETY')
      .reduce((sum, sb) => sum + sb.maximumDemandKVA, 0);
    const directDbsVal = directDbs
      .filter((db) => db.essentialGenset === 'FIRE_LIFT_SAFETY')
      .reduce((sum, db) => sum + db.maximumDemandKVA, 0);
    const majorVal = directLoads
      .filter(
        (l) =>
          l.equipmentType === 'FIRE_PUMP' ||
          (l.isEssential &&
            (l.code?.toLowerCase().includes('fire') ||
              l.name?.toLowerCase().includes('fire')))
      )
      .reduce((sum, l) => sum + l.maximumDemandKVA, 0);
    return cbVal + subDbsVal + directDbsVal + majorVal;
  }, [linkedCableBusducts, linkedSubDbs, directDbs, directLoads]);

  const totalEssentialKW = useMemo(() => {
    const cbVal = linkedCableBusducts
      .filter((cb) => cb.essentialGenset === 'ESSENTIAL')
      .reduce((sum, cb) => sum + cb.maximumDemandKW, 0);
    const subDbsVal = linkedSubDbs
      .filter((sb) => sb.essentialGenset === 'ESSENTIAL')
      .reduce((sum, sb) => sum + sb.maximumDemandKW, 0);
    const directDbsVal = directDbs
      .filter((db) => db.essentialGenset === 'ESSENTIAL')
      .reduce((sum, db) => sum + db.maximumDemandKW, 0);
    const majorVal = directLoads
      .filter(
        (l) =>
          l.isEssential &&
          l.equipmentType !== 'FIRE_PUMP' &&
          !l.code?.toLowerCase().includes('fire') &&
          !l.name?.toLowerCase().includes('fire')
      )
      .reduce((sum, l) => sum + l.maximumDemandKW, 0);
    return cbVal + subDbsVal + directDbsVal + majorVal;
  }, [linkedCableBusducts, linkedSubDbs, directDbs, directLoads]);

  const totalEssentialKVA = useMemo(() => {
    const cbVal = linkedCableBusducts
      .filter((cb) => cb.essentialGenset === 'ESSENTIAL')
      .reduce((sum, cb) => sum + cb.maximumDemandKVA, 0);
    const subDbsVal = linkedSubDbs
      .filter((sb) => sb.essentialGenset === 'ESSENTIAL')
      .reduce((sum, sb) => sum + sb.maximumDemandKVA, 0);
    const directDbsVal = directDbs
      .filter((db) => db.essentialGenset === 'ESSENTIAL')
      .reduce((sum, db) => sum + db.maximumDemandKVA, 0);
    const majorVal = directLoads
      .filter(
        (l) =>
          l.isEssential &&
          l.equipmentType !== 'FIRE_PUMP' &&
          !l.code?.toLowerCase().includes('fire') &&
          !l.name?.toLowerCase().includes('fire')
      )
      .reduce((sum, l) => sum + l.maximumDemandKVA, 0);
    return cbVal + subDbsVal + directDbsVal + majorVal;
  }, [linkedCableBusducts, linkedSubDbs, directDbs, directLoads]);

  if (!currentMsb) {
    return (
      <div className="p-8 text-center text-slate-600 dark:text-white/60 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none">
        <p className="font-mono text-sm">No Main Low Voltage Switchboard created yet.</p>
        <button
          onClick={onAddMsb}
          className="mt-3 px-4 py-2 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase text-xs cursor-pointer transition-colors"
        >
          Create First MSB
        </button>
      </div>
    );
  }

  // Phase currents from aggregate phase balance tracking
  const pR = msbPhaseBalance?.phaseR?.currentAmps || 0;
  const pY = msbPhaseBalance?.phaseY?.currentAmps || 0;
  const pB = msbPhaseBalance?.phaseB?.currentAmps || 0;
  const maxPhaseAmps = Math.max(1, pR, pY, pB);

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

  const msbDesignCurrent = currentMsb.incomerCurrentAmps ?? Math.max(currentMsb.totalPlantCurrentAmps || 0, maxPhaseCurrent);
  const msbIncomerBreakerRating = currentMsb.mainIncomerBreaker?.rating;

  const handleAutoBalance = () => {
    const nextCount = autoBalanceCount + 1;
    setAutoBalanceCount(nextCount);

    const cycle = ((nextCount - 1) % 3) + 1;
    const cycleIndex = (nextCount - 1) % 3;

    if (onAutoBalanceMsb) {
      onAutoBalanceMsb(undefined, cycleIndex);
    }
    setBalanceMessage(
      `Auto-Balanced (Bottom-Up Hierarchy Pattern ${cycle}/3): DBs balanced locally first, Sub-DBs coordinated, and MSB feeders balanced without compromising DB health.`
    );
    setTimeout(() => setBalanceMessage(null), 5000);
  };

  return (
    <>
      <div className="flex flex-col gap-2.5 lg:flex-1 lg:min-h-0">
        {/* TOP ROW: 3-Column Board Parameters & Load Summary Strip */}
        <section
          aria-label="MSB parameters and load summary"
          className="w-full shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none p-2.5 grid grid-cols-1 lg:grid-cols-3 gap-2.5 items-stretch"
        >
          {/* Card 1 - MSB Info & Sizing Parameters */}
          <div className="min-w-0 p-2 flex flex-col gap-2">
            <div className="pb-1 border-b border-slate-200 dark:border-white/15">
              <div className="flex items-center justify-between gap-2 flex-nowrap">
                <input
                  type="text"
                  value={currentMsb.code}
                  onChange={(e) => onUpdateMsb({ ...currentMsb, code: e.target.value })}
                  className="font-display font-bold text-base sm:text-[17px] text-amber-700 dark:text-[#ffb800] bg-transparent border-b border-dashed border-slate-300 dark:border-white/28 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none min-w-0 flex-1 py-0 leading-tight tracking-tight"
                  title="MSB Name"
                />
                <span className="shrink-0 px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border inline-flex items-center bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50 whitespace-nowrap leading-none">
                  <span>3-Phase</span>
                </span>
              </div>
            </div>

            {/* Sizing Parameters Rows: Label (Col 1) | Control (Col 2) */}
            <div className="flex-1 flex flex-col justify-between gap-1.5 text-xs">
              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Overall Diversity:
                </label>
                <div className="flex items-center gap-1 min-w-0">
                  <NumericInput
                    step={0.01}
                    min={0.1}
                    max={1.0}
                    fallbackValue={0.8}
                    value={currentMsb.overallBuildingDiversityFactor ?? 0.8}
                    onChange={(val) => {
                      onUpdateMsb({
                        ...currentMsb,
                        overallBuildingDiversityFactor: val,
                      });
                    }}
                    className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    aria-label="Overall Building Diversity Factor"
                  />
                  <span className="text-slate-500 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0">
                    ({(((currentMsb.overallBuildingDiversityFactor ?? 0.8)) * 100).toFixed(0)}%)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Target Power Factor:
                </label>
                <NumericInput
                  step={0.01}
                  min={0.5}
                  max={1.0}
                  fallbackValue={0.99}
                  value={currentMsb.targetPowerFactor ?? 0.99}
                  onChange={(val) => {
                    onUpdateMsb({
                      ...currentMsb,
                      targetPowerFactor: val,
                    });
                  }}
                  className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  aria-label="Target Power Factor"
                />
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  TX Utilization:
                </label>
                {(() => {
                  const txUtilVal = normalizeUtilizationDecimal(
                    currentMsb.txUtilizationPercent ?? currentMsb.utilizationPercent,
                    currentMsb.safetyMarginPercent,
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
                        value={txUtilVal}
                        onChange={(val) => {
                          onUpdateMsb({
                            ...currentMsb,
                            txUtilizationPercent: val,
                            utilizationPercent: val,
                            safetyMarginPercent: val,
                          });
                        }}
                        className="w-full min-w-0 font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-2 py-1.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                        aria-label="Transformer Utilization"
                      />
                      <span
                        className="text-slate-500 dark:text-white/60 font-mono text-[11px] whitespace-nowrap w-10 text-right shrink-0"
                        title="Transformer & Main Incomer sizing: Required Capacity ≥ Demand / TX Utilization"
                      >
                        ({Math.round(txUtilVal * 100)}%)
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_134px] xl:grid-cols-[minmax(0,1fr)_148px] items-center gap-2">
                <label className="text-slate-600 dark:text-white/60 font-mono uppercase tracking-wide text-[10.5px] leading-tight">
                  Emergency Generator:
                </label>
                <select
                  value={
                    currentMsb.generatorSizingScope === 'ESSENTIAL_LOADS_ONLY'
                      ? 'FIRE_LIFT_SAFETY_AND_ESSENTIAL'
                      : currentMsb.generatorSizingScope || 'FIRE_LIFT_SAFETY_AND_ESSENTIAL'
                  }
                  onChange={(e) =>
                    onUpdateMsb({
                      ...currentMsb,
                      generatorSizingScope: e.target.value as GeneratorSizingScope,
                    })
                  }
                  className="w-full min-w-0 bg-white dark:bg-black border border-slate-300 dark:border-white/28 hover:border-slate-400 dark:hover:border-white/50 focus:border-amber-600 dark:focus:border-[#ffb800] px-2 py-1.5 text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight font-mono font-semibold outline-none transition-colors cursor-pointer"
                >
                  <option value="FIRE_LIFT_SAFETY_AND_ESSENTIAL" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                    Fire Lift-Safety + Essential
                  </option>
                  <option value="FIRE_LIFT_SAFETY_ONLY" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                    Fire Lift-Safety Load ONLY
                  </option>
                  <option value="ESSENTIAL_ONLY" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                    Essential Load ONLY
                  </option>
                  <option value="FULL_PLANT" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                    100% Full Plant Standby
                  </option>
                </select>
              </div>
            </div>
          </div>

          {/* Card 2 - Calculated Incomer & Loads */}
          <div className="min-w-0 bg-slate-50 dark:bg-[#070a0f] p-2 border border-slate-200 dark:border-white/20 flex flex-col gap-1.5">
            <div className="text-xs pb-1 border-b border-slate-200 dark:border-white/15">
              <span className="font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-[#f0f4f8]">
                Calculated Incomer &amp; Loads
              </span>
            </div>

            {/* Incomer, Busbar & Sizing Equipment Specifications */}
            <div className="flex-1 flex flex-col justify-between gap-1 text-xs font-mono">
              {/* Breaker */}
              <div className="flex items-center justify-between gap-1.5 min-h-[22px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] truncate" title={currentMsb.mainIncomerBreaker?.description}>
                    {currentMsb.mainIncomerBreaker?.description || 'Main Incomer Pending'}
                  </span>
                  {(currentMsb.manualMainIncomerBreakerRating !== undefined || currentMsb.manualIncomerBreakerRating !== undefined) && (
                    <button
                      type="button"
                      onClick={() => onUpdateMsb({
                        ...currentMsb,
                        manualMainIncomerBreakerRating: undefined,
                        manualIncomerBreakerRating: undefined,
                      })}
                      className="px-1 py-0.5 text-[9.5px] font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Main breaker rating has been manually adjusted. Click to reset to auto-calculated sizing."
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Manual Main Incomer Breaker Size Adjustment Controls (-) and (+) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentMsb.mainIncomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'DOWN', true, cableSchedule);
                      if (next) onUpdateMsb({
                        ...currentMsb,
                        manualMainIncomerBreakerRating: next.breakerRating,
                        manualIncomerBreakerRating: next.breakerRating,
                      });
                    }}
                    disabled={!getStepBreakerSize(currentMsb.mainIncomerBreaker?.rating || 0, 'DOWN', true, cableSchedule)}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 active:bg-slate-200 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down main breaker size to smaller rating in Breaker Schedule"
                    aria-label="Step down main breaker size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentMsb.mainIncomerBreaker?.rating || 0;
                      const next = getStepBreakerSize(cur, 'UP', true, cableSchedule);
                      if (next) onUpdateMsb({
                        ...currentMsb,
                        manualMainIncomerBreakerRating: next.breakerRating,
                        manualIncomerBreakerRating: next.breakerRating,
                      });
                    }}
                    disabled={!getStepBreakerSize(currentMsb.mainIncomerBreaker?.rating || 0, 'UP', true, cableSchedule)}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-[#ffb800] hover:border-[#ffb800] hover:text-black active:bg-amber-300 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black disabled:hover:text-slate-900 dark:disabled:hover:text-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step up main breaker size to next rating in Breaker Schedule"
                    aria-label="Step up main breaker size"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Busbar */}
              <div className="flex items-center justify-between gap-1.5 min-h-[22px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <GitFork className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
                  <span
                    className="font-semibold text-slate-900 dark:text-[#f0f4f8] truncate"
                    title={`Busbar: ${activeBusbarSizing?.formattedDescription || '1200 mm2 (2 x 100 x 6mm)'}`}
                  >
                    Busbar: {activeBusbarSizing?.formattedDescription || '1200 mm2 (2 x 100 x 6mm)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBusbarModalOpen(true)}
                  className="p-1 text-slate-500 dark:text-white/60 hover:text-amber-700 dark:hover:text-[#ffb800] bg-white dark:bg-black border border-slate-300 dark:border-white/28 hover:border-amber-600 dark:hover:border-[#ffb800] transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
                  title="Open Busbar Sizing & Thermal Withstand Calculator"
                  aria-label="Open Busbar Sizing Calculator"
                >
                  <Calculator className="w-3 h-3" />
                </button>
              </div>

              {/* Transformer */}
              <div className="flex items-center justify-between gap-1.5 min-h-[22px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Zap className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] truncate">
                    Transformer: {currentMsb.transformerSizing?.recommendedKVA ?? 0} kVA{' '}
                    <span className="text-emerald-700 dark:text-[#34d399] font-medium">
                      ({(currentMsb.transformerSizing?.loadingPercent ?? 0).toFixed(1)}%)
                    </span>
                  </span>
                  {currentMsb.manualTransformerKVA !== undefined && (
                    <button
                      type="button"
                      onClick={() => onUpdateMsb({ ...currentMsb, manualTransformerKVA: undefined })}
                      className="px-1 py-0.5 text-[9.5px] font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Transformer size has been manually adjusted. Click to reset to auto-calculated size."
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Manual Transformer Size Adjustment Controls (-) and (+) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentMsb.transformerSizing?.recommendedKVA ?? 0;
                      const next = getStepTransformerSize(cur, 'DOWN');
                      if (next) onUpdateMsb({ ...currentMsb, manualTransformerKVA: next });
                    }}
                    disabled={!getStepTransformerSize(currentMsb.transformerSizing?.recommendedKVA ?? 0, 'DOWN')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 active:bg-slate-200 dark:active:bg-white/20 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step down transformer size to smaller standard rating"
                    aria-label="Step down transformer size"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = currentMsb.transformerSizing?.recommendedKVA ?? 0;
                      const next = getStepTransformerSize(cur, 'UP');
                      if (next) onUpdateMsb({ ...currentMsb, manualTransformerKVA: next });
                    }}
                    disabled={!getStepTransformerSize(currentMsb.transformerSizing?.recommendedKVA ?? 0, 'UP')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:bg-[#ffb800] hover:border-[#ffb800] hover:text-black active:bg-amber-300 disabled:opacity-30 disabled:hover:bg-white dark:disabled:hover:bg-black disabled:hover:text-slate-900 dark:disabled:hover:text-[#f0f4f8] text-slate-900 dark:text-[#f0f4f8] text-xs font-bold leading-none transition-colors cursor-pointer disabled:cursor-not-allowed select-none"
                    title="Step up transformer size to next standard rating"
                    aria-label="Step up transformer size"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Generator */}
              <div className="flex items-center justify-between gap-1.5 min-h-[22px] leading-tight">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Flame className="w-3.5 h-3.5 text-rose-700 dark:text-[#fb7185] shrink-0" />
                  <span
                    className="font-semibold text-slate-900 dark:text-[#f0f4f8] truncate"
                    title={`Generator Sizing Formula (${getGeneratorScopeLabel(currentMsb.generatorSizingScope)}): Basis Demand (${(
                      currentMsb.generatorSizingScope === 'FIRE_LIFT_SAFETY_ONLY'
                        ? currentMsb.generatorSizing?.fireLiftSafetyDemandKVA ?? 0
                        : currentMsb.generatorSizingScope === 'ESSENTIAL_ONLY'
                        ? currentMsb.generatorSizing?.essentialOnlyDemandKVA ?? 0
                        : currentMsb.generatorSizingScope === 'FULL_PLANT'
                        ? currentMsb.generatorSizing?.totalPlantDemandKVA ?? 0
                        : currentMsb.generatorSizing?.essentialDemandKVA ?? 0
                    ).toFixed(1)} kVA) × 1.25 motor inrush headroom = ${(
                      (currentMsb.generatorSizingScope === 'FIRE_LIFT_SAFETY_ONLY'
                        ? currentMsb.generatorSizing?.fireLiftSafetyDemandKVA ?? 0
                        : currentMsb.generatorSizingScope === 'ESSENTIAL_ONLY'
                        ? currentMsb.generatorSizing?.essentialOnlyDemandKVA ?? 0
                        : currentMsb.generatorSizingScope === 'FULL_PLANT'
                        ? currentMsb.generatorSizing?.totalPlantDemandKVA ?? 0
                        : currentMsb.generatorSizing?.essentialDemandKVA ?? 0) * 1.25
                    ).toFixed(1)} kVA required.`}
                  >
                    Generator:{' '}
                    {(currentMsb.generatorSizing?.recommendedPrimeKVA ?? 0) > 0
                      ? `${currentMsb.generatorSizing?.recommendedPrimeKVA} kVA Prime`
                      : '0 kVA (None Required)'}{' '}
                    <span className="text-emerald-700 dark:text-[#34d399] font-medium">
                      ({(currentMsb.generatorSizing?.loadingPercent ?? 0).toFixed(1)}%)
                    </span>
                  </span>
                  {currentMsb.manualGeneratorKVA !== undefined && (
                    <button
                      type="button"
                      onClick={() => onUpdateMsb({ ...currentMsb, manualGeneratorKVA: undefined })}
                      className="px-1 py-0.5 text-[9.5px] font-bold uppercase bg-amber-50 dark:bg-[#1a1303] hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black border border-amber-400 dark:border-[#ffb800]/60 shrink-0 cursor-pointer transition-colors leading-none"
                      title="Generator size has been manually adjusted. Click to reset to auto-calculated size."
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Sizing Sheet Trigger */}
                <button
                  type="button"
                  onClick={() => setIsGeneratorModalOpen(true)}
                  className="p-1 text-slate-500 dark:text-white/60 hover:text-rose-700 dark:hover:text-[#fb7185] bg-white dark:bg-black border border-slate-300 dark:border-white/28 hover:border-rose-500 dark:hover:border-[#fb7185] transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
                  title="Open Generator Sizing Formula & Workings Sheet"
                  aria-label="Open Generator Sizing Calculator"
                >
                  <Calculator className="w-3 h-3" />
                </button>
              </div>

              {/* Capacity Bank */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-1.5 min-h-[22px] leading-tight">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <BatteryCharging className="w-3.5 h-3.5 text-sky-700 dark:text-[#38bdf8] shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-[#f0f4f8] truncate" title={`Cap. Bank: ${currentMsb.capacitorBankSizing?.recommendedBankKVAr ?? 0} kVAr@${currentMsb.vRated ?? 525}V (${Math.round(currentMsb.capacitorBankSizing?.totalConfiguredKVArSupply ?? 0)} kVAr@${currentMsb.vSupply ?? 420}V)`}>
                      Cap. Bank: {currentMsb.capacitorBankSizing?.recommendedBankKVAr ?? 0} kVAr@{currentMsb.vRated ?? 525}V{' '}
                      <span className="text-emerald-700 dark:text-[#34d399] font-medium">
                        ({Math.round(currentMsb.capacitorBankSizing?.totalConfiguredKVArSupply ?? 0)} kVAr@{currentMsb.vSupply ?? 420}V)
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCapacitorModalOpen(true)}
                    className="p-1 text-slate-500 dark:text-white/60 hover:text-sky-700 dark:hover:text-[#38bdf8] bg-white dark:bg-black border border-slate-300 dark:border-white/28 hover:border-sky-500 dark:hover:border-[#38bdf8] transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
                    title="Open Detailed Step Schedule & CI Medini Formula Sheet"
                    aria-label="Open Capacity Bank Workings"
                  >
                    <Calculator className="w-3 h-3" />
                  </button>
                </div>
                <div className="pl-5 text-[11px] text-slate-500 dark:text-white/55 font-medium leading-tight">
                  {currentMsb.capacitorBankSizing?.recommendedSteps || '0 steps configured'}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3 - Overall R-Y-B Phase Balance */}
          <div className="min-w-0 bg-slate-50 dark:bg-[#070a0f] p-2 border border-slate-200 dark:border-white/20 flex flex-col justify-between gap-1.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1.5 flex-nowrap">
                <div className="flex items-center gap-1 min-w-0">
                  <Scale className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
                  <span className="text-[11px] xl:text-xs font-mono font-bold uppercase tracking-tight xl:tracking-wide text-slate-900 dark:text-[#f0f4f8] whitespace-nowrap truncate">
                    Phase Balance (R-Y-B)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAutoBalance}
                  className="shrink-0 whitespace-nowrap text-[10px] font-mono font-bold uppercase tracking-tight xl:tracking-wide text-black bg-[#ffb800] hover:bg-amber-300 px-2 py-0.5 transition-colors cursor-pointer flex items-center gap-1 leading-tight"
                  title="Dynamically balance circuits across downstream Sub-DBs and Final DBs for this MSB"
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

            {/* Relocated Load Metrics from Center Card */}
            <div className="pt-1.5 border-t border-slate-200 dark:border-white/15 space-y-0.5 text-[10.5px] font-mono leading-tight tracking-tight">
              <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                <span className="min-w-0">Total MD (Diversified):</span>
                <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                  <span className="font-bold text-amber-700 dark:text-[#ffb800] text-[11px]">
                    {currentMsb.totalPlantMaximumDemandKW.toFixed(1)} kW
                  </span>
                  <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                  <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">
                    {currentMsb.totalPlantMaximumDemandKVA.toFixed(1)} kVA
                  </span>
                </div>
              </div>

              <div className="flex items-baseline justify-between text-slate-600 dark:text-white/65 gap-1 min-h-[16px]">
                <span className="shrink-0">Design Current:</span>
                <div className="tabular-nums text-right min-w-0 flex flex-wrap justify-end items-baseline gap-x-0.5">
                  <span className="font-bold text-slate-900 dark:text-white text-[11px] whitespace-nowrap">{msbDesignCurrent.toFixed(1)} A</span>
                  <span className="text-slate-500 dark:text-white/60 text-[10px] font-normal whitespace-nowrap">
                    Max ({highestAmperagePhase})
                  </span>
                  {msbIncomerBreakerRating ? (
                    <span className="whitespace-nowrap">
                      <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                      <span className="text-slate-700 dark:text-[#f0f4f8]/85 font-medium text-[10px]">
                        {((msbDesignCurrent / msbIncomerBreakerRating) * 100).toFixed(0)}% of In ({msbIncomerBreakerRating}A)
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                <span className="min-w-0">Total Essential Load:</span>
                <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                  <span className="font-bold text-emerald-700 dark:text-[#34d399] text-[11px]">
                    {totalEssentialKW.toFixed(1)} kW
                  </span>
                  <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                  <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">
                    {totalEssentialKVA.toFixed(1)} kVA
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                <span className="min-w-0">Total Fire Life-Safety Load:</span>
                <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                  <span className="font-bold text-rose-700 dark:text-[#fb7185] text-[11px]">
                    {totalFireSafetyKW.toFixed(1)} kW
                  </span>
                  <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                  <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">
                    {totalFireSafetyKVA.toFixed(1)} kVA
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 text-slate-600 dark:text-white/65 min-h-[16px]">
                <span className="min-w-0">Total Connected Load:</span>
                <div className="tabular-nums text-right shrink-0 whitespace-nowrap">
                  <span className="font-bold text-slate-900 dark:text-white text-[11px]">
                    {currentMsb.connectedLoadKW.toFixed(1)} kW
                  </span>
                  <span className="text-slate-300 dark:text-white/30 mx-0.5">/</span>
                  <span className="text-slate-600 dark:text-white/65 font-medium text-[10.5px]">
                    {currentMsb.connectedLoadKVA.toFixed(1)} kVA
                  </span>
                </div>
              </div>
            </div>
          </div>

          {balanceMessage && (
            <div className="lg:col-span-3 p-2.5 bg-emerald-50 dark:bg-[#032616] border border-emerald-400 dark:border-[#34d399]/50 text-xs text-emerald-800 dark:text-[#34d399] font-mono flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-[#34d399] shrink-0 mt-0.5" />
              <span>{balanceMessage}</span>
            </div>
          )}
        </section>

        {/* BOTTOM ROW: Full-Width Feeder Schedule */}
        <div className="flex-1 min-w-0 w-full lg:min-h-0 lg:flex lg:flex-col">
          <div className="bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none overflow-hidden lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
        <div className="shrink-0 h-[36px] px-4 sm:px-5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-[#f0f4f8] leading-none whitespace-nowrap">
              Feeder Schedule
            </h3>
            {feederSortDirection !== 'none' && (
              <button
                type="button"
                onClick={() => setFeederSortDirection('none')}
                className="px-1.5 h-[20px] text-[10px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] hover:bg-amber-100 dark:hover:bg-[#ffb800]/20 text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 transition-colors cursor-pointer inline-flex items-center gap-1 leading-none whitespace-nowrap"
                title="Click to reset to default order"
              >
                <span>Sorted: {feederSortDirection === 'asc' ? 'A–Z' : 'Z–A'}</span>
                <span className="font-bold text-amber-700 dark:text-[#ffb800]">✕</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Quick-Link Unassigned Sub-DB dropdown */}
            {unlinkedSubDbs.length > 0 && onUpdateSubDb && (
              <div className="flex items-center gap-1.5 bg-white dark:bg-[#070a0f] border border-slate-300 dark:border-white/28 px-2 text-xs h-[24px]">
                <span className="text-slate-600 dark:text-white/60 font-mono text-[11px] leading-none">Link Sub-DB:</span>
                <select
                  onChange={(e) => {
                    const sbToLink = subDbs.find((s) => s.id === e.target.value);
                    if (sbToLink && onUpdateSubDb) {
                      onUpdateSubDb({ ...sbToLink, msbId: currentMsb.id, cableBusductId: undefined, upstreamSourceType: 'MSB' });
                    }
                    e.target.value = '';
                  }}
                  defaultValue=""
                  className="h-[18px] bg-white dark:bg-black border border-slate-300 dark:border-white/28 px-1.5 py-0 text-[11px] leading-[16px] text-slate-900 dark:text-[#f0f4f8] font-mono font-medium focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none cursor-pointer"
                >
                  <option value="" disabled className="bg-white dark:bg-black text-slate-400 dark:text-white/50">+ Assign to {currentMsb.code}...</option>
                  {unlinkedSubDbs.map((sb) => (
                    <option key={sb.id} value={sb.id} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                      {sb.code}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <span className="text-xs text-slate-600 dark:text-white/60 font-mono">
              {linkedCableBusducts.length > 0 ? `${linkedCableBusducts.length} Branch-Cable · ` : ''}{linkedSubDbs.length} Sub-Boards{directDbs.length > 0 ? ` · ${directDbs.length} Direct DBs` : ''} Connected
            </span>
          </div>
        </div>

        {linkedCableBusducts.length === 0 && linkedSubDbs.length === 0 && directDbs.length === 0 ? (
          <div className="p-8 text-center text-slate-500 dark:text-white/55 text-xs bg-slate-50 dark:bg-[#070a0f] lg:flex-1">
            <p className="font-mono font-medium text-slate-700 dark:text-[#f0f4f8]/80">No feeders currently connected to {currentMsb.code}.</p>
            {unlinkedSubDbs.length > 0 && (
              <p className="mt-1 text-slate-500 dark:text-white/50">
                Use the &ldquo;Link Sub-DB&rdquo; selector above or change the supply source on the Sub-DBs page.
              </p>
            )}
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
                          ▲ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 px-1">A–Z</span>
                        </span>
                      ) : feederSortDirection === 'desc' ? (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#ffb800] font-bold text-xs" aria-label="Sorted Z to A">
                          ▼ <span className="text-[9px] font-mono font-bold bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/50 px-1">Z–A</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-white/35 text-[10px] opacity-40 group-hover/col:opacity-100 transition-opacity">
                          ▲▼
                        </span>
                      )}
                    </div>
                  </th>
                  <th className="py-1.5 px-2.5 text-right">TCL (kW)</th>
                  <th className="py-1.5 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800]">
                    MD (kW)
                  </th>
                  <th className="py-1.5 px-2.5 text-right">MD (kVA)</th>
                  <th className="py-1.5 px-2.5 text-right">I (A)</th>
                  <th className="py-1.5 px-2.5 min-w-[130px] whitespace-nowrap">Incomer Breaker</th>
                  <th className="py-1.5 px-2.5 min-w-[175px] whitespace-nowrap">Feeder Cable</th>
                  <th className="py-1.5 px-2.5 min-w-[175px] whitespace-nowrap">Voltage Drop</th>
                  <th className="py-1.5 px-2.5 w-24 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/12 font-mono text-[11px]">
                {sortedFeeders.map((entry, idx) => {
                  if (entry.type === 'cableBusduct' && entry.cb) {
                    const cb = entry.cb;
                    return (
                      <tr
                        key={cb.id}
                        draggable={feederSortDirection === 'none' && canDragCbIndex === entry.originalIndex}
                        onDragStart={(e) => handleCbDragStart(e, entry.originalIndex)}
                        onDragOver={(e) => handleCbDragOver(e, entry.originalIndex)}
                        onDragLeave={() => {
                          if (dragOverCbIndex === entry.originalIndex) setDragOverCbIndex(null);
                        }}
                        onDrop={(e) => handleCbDrop(e, entry.originalIndex)}
                        onDragEnd={handleCbDragEnd}
                        className={`transition-all duration-150 group ${
                          draggedCbIndex === entry.originalIndex
                            ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800]'
                            : dragOverCbIndex === entry.originalIndex
                            ? 'bg-amber-100/70 dark:bg-[#ffb800]/20 border-y-2 border-amber-500 dark:border-[#ffb800]'
                            : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.04] bg-indigo-50/40 dark:bg-[#0a1322]'
                        }`}
                      >
                        <td className="py-1 px-1 text-center text-slate-400 dark:text-white/35 select-none">
                          <span
                            onMouseDown={() => {
                              if (feederSortDirection === 'none') setCanDragCbIndex(entry.originalIndex);
                            }}
                            onMouseUp={() => setCanDragCbIndex(null)}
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
                        <td className="py-1 px-2.5 font-bold text-slate-900 dark:text-white min-w-[145px]">
                          <div className="flex items-center justify-between gap-2 w-full">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono whitespace-nowrap" title={cb.code}>{cb.code}</span>
                              <span className="px-1 py-0.2 text-[9px] font-mono font-bold bg-indigo-50 dark:bg-[#171538] text-indigo-700 dark:text-[#a5b4fc] border border-indigo-400 dark:border-[#818cf8]/50 shrink-0">
                                BC
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleCbEssential(cb)}
                              className={`w-6 h-5 inline-flex items-center justify-center text-[10px] font-mono font-bold border shrink-0 cursor-pointer select-none transition-colors ${
                                cb.essentialGenset === 'FIRE_LIFT_SAFETY'
                                  ? 'bg-rose-50 dark:bg-[#2a0812] hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60'
                                  : cb.essentialGenset === 'ESSENTIAL'
                                  ? 'bg-emerald-50 dark:bg-[#032616] hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/60'
                                  : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-[#f0f4f8]/80 border-slate-300 dark:border-white/28'
                              }`}
                              title={`Supply: ${
                                cb.essentialGenset === 'FIRE_LIFT_SAFETY'
                                  ? 'Fire life-safety (F)'
                                  : cb.essentialGenset === 'ESSENTIAL'
                                  ? 'Essential (E)'
                                  : 'Normal (N)'
                              }. Click to toggle (Normal → Essential → Fire)`}
                            >
                              {cb.essentialGenset === 'FIRE_LIFT_SAFETY'
                                ? 'F'
                                : cb.essentialGenset === 'ESSENTIAL'
                                ? 'E'
                                : 'N'}
                            </button>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {cb.connectedLoadKW.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums">
                          {cb.maximumDemandKW.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {cb.maximumDemandKVA.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                          {cb.incomerCurrentAmps.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate max-w-[150px]" title={cb.incomerBreaker?.description || 'N/A'}>
                            {cb.incomerBreaker?.description || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 min-w-[175px] max-w-[260px]">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate" title={cb.incomerCable}>
                            {cb.incomerCable || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 whitespace-nowrap min-w-[175px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-white/55 tabular-nums">
                              {cb.cableLengthMeters ?? 35}m · ΔV: {(cb.voltageDropPercent ?? 0).toFixed(2)}%
                            </span>
                            <span
                              className={`px-1.5 py-0.2 text-[9px] font-semibold inline-flex items-center gap-0.5 border shrink-0 ${
                                (cb.voltageDropPercent ?? 0) <= 3.5
                                  ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                                  : (cb.voltageDropPercent ?? 0) <= 4.0
                                  ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                                  : 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60 font-bold'
                              }`}
                              title={`Fed directly from MSB (${currentMsb.code}). Allowable drop limit: ≤ 4.00%. Remaining for downstream Sub-DBs/DBs: ${Math.max(0, 4.0 - (cb.voltageDropPercent ?? 0)).toFixed(2)}%.`}
                            >
                              {(cb.voltageDropPercent ?? 0) <= 3.5 ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                              ) : (cb.voltageDropPercent ?? 0) <= 4.0 ? (
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
                              ) : (
                                <AlertTriangle className="w-2.5 h-2.5 text-rose-700 dark:text-[#fb7185] shrink-0" />
                              )}
                              <span>
                                {(cb.voltageDropPercent ?? 0) <= 3.5
                                  ? '≤ 4% OK'
                                  : (cb.voltageDropPercent ?? 0) <= 4.0
                                  ? '≤ 4% Pass'
                                  : '> 4% High'}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onNavigateToCableBusduct?.(cb.id)}
                              className="p-1 text-slate-500 dark:text-white/60 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-amber-50 dark:hover:bg-[#1a1303] transition-colors cursor-pointer"
                              title="Open Branch-Cable in Level 1.5"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateCableBusduct?.(cb)}
                              className="p-1 text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Duplicate Branch-Cable"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCableBusduct?.(cb.id)}
                              className="p-1 transition-colors cursor-pointer text-slate-500 dark:text-white/60 hover:text-rose-700 dark:hover:text-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812]"
                              title="Delete Branch-Cable"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  if (entry.type === 'subDb' && entry.subDb) {
                    const sb = entry.subDb;
                    return (
                      <tr
                        key={sb.id}
                        draggable={feederSortDirection === 'none' && canDragSubDbIndex === entry.originalIndex}
                        onDragStart={(e) => handleSubDbDragStart(e, entry.originalIndex)}
                        onDragOver={(e) => handleSubDbDragOver(e, entry.originalIndex)}
                        onDragLeave={() => {
                          if (dragOverSubDbIndex === entry.originalIndex) setDragOverSubDbIndex(null);
                        }}
                        onDrop={(e) => handleSubDbDrop(e, entry.originalIndex)}
                        onDragEnd={handleSubDbDragEnd}
                        className={`transition-all duration-150 group ${
                          draggedSubDbIndex === entry.originalIndex
                            ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800]'
                            : dragOverSubDbIndex === entry.originalIndex
                            ? 'bg-amber-100/70 dark:bg-[#ffb800]/20 border-y-2 border-amber-500 dark:border-[#ffb800]'
                            : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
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
                              if (feederSortDirection === 'none') setCanDragSubDbIndex(entry.originalIndex);
                            }}
                            onMouseUp={() => setCanDragSubDbIndex(null)}
                            onTouchStart={() => {
                              if (feederSortDirection === 'none') setCanDragSubDbIndex(entry.originalIndex);
                            }}
                            onTouchEnd={() => setCanDragSubDbIndex(null)}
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
                        <td className="py-1 px-2.5 font-bold text-slate-900 dark:text-white min-w-[145px]">
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="font-mono whitespace-nowrap" title={sb.code}>{sb.code}</span>
                            <button
                              type="button"
                              onClick={() => handleToggleSubDbEssential(sb)}
                              className={`w-6 h-5 inline-flex items-center justify-center text-[10px] font-mono font-bold border shrink-0 cursor-pointer select-none transition-colors ${
                                sb.essentialGenset === 'FIRE_LIFT_SAFETY'
                                  ? 'bg-rose-50 dark:bg-[#2a0812] hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60'
                                  : sb.essentialGenset === 'ESSENTIAL'
                                  ? 'bg-emerald-50 dark:bg-[#032616] hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/60'
                                  : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-[#f0f4f8]/80 border-slate-300 dark:border-white/28'
                              }`}
                              title={`Supply: ${
                                sb.essentialGenset === 'FIRE_LIFT_SAFETY'
                                  ? 'Fire life-safety (F)'
                                  : sb.essentialGenset === 'ESSENTIAL'
                                  ? 'Essential (E)'
                                  : 'Normal (N)'
                              }. Click to toggle (Normal → Essential → Fire)`}
                              aria-label={`Toggle supply for ${sb.code}`}
                            >
                              {sb.essentialGenset === 'FIRE_LIFT_SAFETY'
                                ? 'F'
                                : sb.essentialGenset === 'ESSENTIAL'
                                ? 'E'
                                : 'N'}
                            </button>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {sb.connectedLoadKW.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums">
                          {sb.maximumDemandKW.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {sb.maximumDemandKVA.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                          {sb.incomerCurrentAmps.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate max-w-[150px]" title={sb.incomerBreaker?.description || 'N/A'}>
                            {sb.incomerBreaker?.description || 'N/A'}
                          </span>
                        </td>
                        {/* Sub-DB Cable & Voltage Drop (Fed directly from MSB: Allowable <= 4.0%) */}
                        <td className="py-1 px-2.5 min-w-[175px] max-w-[260px]">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate" title={sb.incomerCable}>
                            {sb.incomerCable || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 whitespace-nowrap min-w-[175px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-white/55 tabular-nums">
                              {sb.cableLengthMeters ?? 35}m · ΔV: {(sb.voltageDropPercent ?? 0).toFixed(2)}%
                            </span>
                            <span
                              className={`px-1.5 py-0.2 text-[9px] font-semibold inline-flex items-center gap-0.5 border shrink-0 ${
                                (sb.voltageDropPercent ?? 0) <= 3.5
                                  ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                                  : (sb.voltageDropPercent ?? 0) <= 4.0
                                  ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                                  : 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60 font-bold'
                              }`}
                              title={`Fed directly from MSB (${currentMsb.code}). Allowable drop limit: ≤ 4.00%. Remaining for DBs: ${Math.max(0, 4.0 - (sb.voltageDropPercent ?? 0)).toFixed(2)}%.`}
                            >
                              {(sb.voltageDropPercent ?? 0) <= 3.5 ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                              ) : (sb.voltageDropPercent ?? 0) <= 4.0 ? (
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
                              ) : (
                                <AlertTriangle className="w-2.5 h-2.5 text-rose-700 dark:text-[#fb7185] shrink-0" />
                              )}
                              <span>
                                {(sb.voltageDropPercent ?? 0) <= 3.5
                                  ? '≤ 4% OK'
                                  : (sb.voltageDropPercent ?? 0) <= 4.0
                                  ? '≤ 4% Pass'
                                  : '> 4% High'}
                              </span>
                            </span>
                          </div>
                        </td>

                        <td className="py-1 px-2.5 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => onNavigateToSubDb(sb.id)}
                              className="p-1 text-slate-500 dark:text-white/60 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-amber-50 dark:hover:bg-[#1a1303] transition-colors cursor-pointer"
                              title="Open Sub-DB in Level 2"
                              aria-label={`Open Sub-DB ${sb.code}`}
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDuplicateSubDb?.(sb)}
                              className="p-1 text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Duplicate Sub-DB"
                              aria-label={`Duplicate Sub-DB ${sb.code}`}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteSubDb?.(sb.id)}
                              disabled={subDbs.length <= 1}
                              className={`p-1 transition-colors cursor-pointer ${
                                subDbs.length <= 1
                                  ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                                  : 'text-slate-500 dark:text-white/60 hover:text-rose-700 dark:hover:text-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812]'
                              }`}
                              title={subDbs.length <= 1 ? 'Cannot delete the only Sub-DB' : 'Delete Sub-DB'}
                              aria-label={`Delete Sub-DB ${sb.code}`}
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
                    return (
                      <tr
                        key={db.id}
                        draggable={feederSortDirection === 'none' && canDragDirectDbIndex === entry.originalIndex}
                        onDragStart={(e) => handleDirectDbDragStart(e, entry.originalIndex)}
                        onDragOver={(e) => handleDirectDbDragOver(e, entry.originalIndex)}
                        onDragLeave={() => {
                          if (dragOverDirectDbIndex === entry.originalIndex) setDragOverDirectDbIndex(null);
                        }}
                        onDrop={(e) => handleDirectDbDrop(e, entry.originalIndex)}
                        onDragEnd={handleDirectDbDragEnd}
                        className={`transition-all duration-150 group ${
                          draggedDirectDbIndex === entry.originalIndex
                            ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-2 border-dashed border-amber-500 dark:border-[#ffb800]'
                            : dragOverDirectDbIndex === entry.originalIndex
                            ? 'bg-amber-100/70 dark:bg-[#ffb800]/20 border-y-2 border-amber-500 dark:border-[#ffb800]'
                            : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.04] bg-amber-50/40 dark:bg-[#140f04]/40'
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
                              if (feederSortDirection === 'none') setCanDragDirectDbIndex(entry.originalIndex);
                            }}
                            onMouseUp={() => setCanDragDirectDbIndex(null)}
                            onTouchStart={() => {
                              if (feederSortDirection === 'none') setCanDragDirectDbIndex(entry.originalIndex);
                            }}
                            onTouchEnd={() => setCanDragDirectDbIndex(null)}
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
                        <td className="py-1 px-2.5 font-bold text-slate-900 dark:text-white min-w-[145px]">
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="font-mono whitespace-nowrap" title={db.code}>{db.code}</span>
                            <button
                              type="button"
                              onClick={() => handleToggleDbEssential(db)}
                              className={`w-6 h-5 inline-flex items-center justify-center text-[10px] font-mono font-bold border shrink-0 cursor-pointer select-none transition-colors ${
                                db.essentialGenset === 'FIRE_LIFT_SAFETY'
                                  ? 'bg-rose-50 dark:bg-[#2a0812] hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60'
                                  : db.essentialGenset === 'ESSENTIAL'
                                  ? 'bg-emerald-50 dark:bg-[#032616] hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/60'
                                  : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-[#f0f4f8]/80 border-slate-300 dark:border-white/28'
                              }`}
                              title={`Supply: ${
                                db.essentialGenset === 'FIRE_LIFT_SAFETY'
                                  ? 'Fire life-safety (F)'
                                  : db.essentialGenset === 'ESSENTIAL'
                                  ? 'Essential (E)'
                                  : 'Normal (N)'
                              }. Click to toggle (Normal → Essential → Fire)`}
                              aria-label={`Toggle supply for ${db.code}`}
                            >
                              {db.essentialGenset === 'FIRE_LIFT_SAFETY'
                                ? 'F'
                                : db.essentialGenset === 'ESSENTIAL'
                                ? 'E'
                                : 'N'}
                            </button>
                          </div>
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {db.connectedLoadKW.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums">
                          {db.maximumDemandKW.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 dark:text-[#f0f4f8]/75 tabular-nums">
                          {db.maximumDemandKVA.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                          {db.incomerCurrentAmps.toFixed(1)}
                        </td>
                        <td className="py-1 px-2.5">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate max-w-[150px]" title={db.incomerBreaker?.description || 'N/A'}>
                            {db.incomerBreaker?.description || 'N/A'}
                          </span>
                        </td>
                        {/* Direct DB Cable & Voltage Drop (Fed directly from MSB: Allowable <= 4.0%) */}
                        <td className="py-1 px-2.5 min-w-[175px] max-w-[260px]">
                          <span className="font-semibold text-slate-800 dark:text-[#f0f4f8]/90 block truncate" title={db.incomerCable}>
                            {db.incomerCable || 'N/A'}
                          </span>
                        </td>
                        <td className="py-1 px-2.5 whitespace-nowrap min-w-[175px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-white/55 tabular-nums">
                              {db.cableLengthMeters ?? 25}m · ΔV: {(db.voltageDropPercent ?? 0).toFixed(2)}%
                            </span>
                            <span
                              className={`px-1.5 py-0.2 text-[9px] font-semibold inline-flex items-center gap-0.5 border shrink-0 ${
                                (db.voltageDropPercent ?? 0) <= 3.5
                                  ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] border-emerald-400 dark:border-[#34d399]/50'
                                  : (db.voltageDropPercent ?? 0) <= 4.0
                                  ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                                  : 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/60 font-bold'
                              }`}
                              title={`Fed directly from MSB (${currentMsb.code}). Allowable drop limit: ≤ 4.00%`}
                            >
                              {(db.voltageDropPercent ?? 0) <= 3.5 ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-700 dark:text-[#34d399] shrink-0" />
                              ) : (db.voltageDropPercent ?? 0) <= 4.0 ? (
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
                              ) : (
                                <AlertTriangle className="w-2.5 h-2.5 text-rose-700 dark:text-[#fb7185] shrink-0" />
                              )}
                              <span>
                                {(db.voltageDropPercent ?? 0) <= 3.5
                                  ? '≤ 4% OK'
                                  : (db.voltageDropPercent ?? 0) <= 4.0
                                  ? '≤ 4% Pass'
                                  : '> 4% High'}
                              </span>
                            </span>
                          </div>
                        </td>

                        {/* Action Column: [ ➔ Open ] [ ❐ Duplicate ] [ 🗑 Delete ] */}
                        <td className="py-1 px-2.5 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => onNavigateToDb?.(db.id)}
                              className="p-1 text-slate-500 dark:text-white/60 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-amber-50 dark:hover:bg-[#1a1303] transition-colors cursor-pointer"
                              title="Open DB in Level 1"
                              aria-label={`Open DB ${db.code}`}
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDuplicateDb?.(db)}
                              className="p-1 text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              title="Duplicate DB"
                              aria-label={`Duplicate DB ${db.code}`}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteDb?.(db.id)}
                              disabled={dbs.length <= 1}
                              className={`p-1 transition-colors cursor-pointer ${
                                dbs.length <= 1
                                  ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                                  : 'text-slate-500 dark:text-white/60 hover:text-rose-700 dark:hover:text-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812]'
                              }`}
                              title={dbs.length <= 1 ? 'Cannot delete the only DB' : 'Delete DB'}
                              aria-label={`Delete DB ${db.code}`}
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

      {/* Capacitor Bank Detailed Schedule & CI Medini Calculation Modal */}
      <CapacitorBankModal
        isOpen={isCapacitorModalOpen}
        onClose={() => setIsCapacitorModalOpen(false)}
        msb={currentMsb}
        onUpdateMsb={onUpdateMsb}
      />

      {/* Busbar Sizing & Thermal Withstand Calculation Modal */}
      <BusbarSizingModal
        isOpen={isBusbarModalOpen}
        onClose={() => setIsBusbarModalOpen(false)}
        msb={currentMsb}
        onUpdateMsb={onUpdateMsb}
        voltageSystem={voltageSystem}
      />

      {/* Generator Sizing Formula & Workings Modal */}
      <GeneratorSizingModal
        isOpen={isGeneratorModalOpen}
        onClose={() => setIsGeneratorModalOpen(false)}
        msb={currentMsb}
        onUpdateMsb={onUpdateMsb}
        cableBusducts={cableBusducts}
        subDbs={subDbs}
        dbs={dbs}
        directLoads={directLoads}
        voltageSystem={voltageSystem}
      />
    </>
  );
};
