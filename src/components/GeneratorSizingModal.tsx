import React from 'react';
import {
  X,
  Flame,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  Info,
  Layers,
  ChevronRight,
  Zap,
} from 'lucide-react';
import {
  MainSwitchBoard,
  CableBusductBoard,
  SubDistributionBoard,
  DistributionBoard,
  MsbDirectLoad,
  VoltageSystem,
  GeneratorSizingScope,
} from '../types/electrical';
import {
  STANDARD_GENERATOR_KVA,
  getStepGeneratorSize,
  getGeneratorScopeLabel,
} from '../utils/electricalCalculations';

interface GeneratorSizingModalProps {
  isOpen: boolean;
  onClose: () => void;
  msb: MainSwitchBoard;
  onUpdateMsb: (updated: MainSwitchBoard) => void;
  cableBusducts?: CableBusductBoard[];
  subDbs?: SubDistributionBoard[];
  dbs?: DistributionBoard[];
  directLoads?: MsbDirectLoad[];
  voltageSystem: VoltageSystem;
}

export const GeneratorSizingModal: React.FC<GeneratorSizingModalProps> = ({
  isOpen,
  onClose,
  msb,
  onUpdateMsb,
  cableBusducts = [],
  subDbs = [],
  dbs = [],
  directLoads = [],
  voltageSystem,
}) => {
  if (!isOpen) return null;

  const gen = msb.generatorSizing;
  const rawScope = msb.generatorSizingScope || 'FIRE_LIFT_SAFETY_AND_ESSENTIAL';
  const scope: GeneratorSizingScope =
    rawScope === 'ESSENTIAL_LOADS_ONLY' ? 'FIRE_LIFT_SAFETY_AND_ESSENTIAL' : rawScope;

  const fireLiftKVA = gen?.fireLiftSafetyDemandKVA ?? 0;
  const fireLiftKW = gen?.fireLiftSafetyDemandKW ?? 0;
  const essentialOnlyKVA = gen?.essentialOnlyDemandKVA ?? 0;
  const essentialOnlyKW = gen?.essentialOnlyDemandKW ?? 0;
  const combinedEssentialKVA = gen?.essentialDemandKVA ?? (fireLiftKVA + essentialOnlyKVA);
  const combinedEssentialKW = gen?.essentialDemandKW ?? (fireLiftKW + essentialOnlyKW);
  const totalPlantKVA = gen?.totalPlantDemandKVA ?? 0;
  const totalPlantKW = gen?.totalPlantDemandKW ?? 0;

  let basisKVA = combinedEssentialKVA;
  let basisKW = combinedEssentialKW;
  let scopeShortName = 'Fire Lift-Safety + Essential';

  if (scope === 'FIRE_LIFT_SAFETY_ONLY') {
    basisKVA = fireLiftKVA;
    basisKW = fireLiftKW;
    scopeShortName = 'Fire Lift-Safety Load ONLY';
  } else if (scope === 'ESSENTIAL_ONLY') {
    basisKVA = essentialOnlyKVA;
    basisKW = essentialOnlyKW;
    scopeShortName = 'Essential Load ONLY';
  } else if (scope === 'FULL_PLANT') {
    basisKVA = totalPlantKVA;
    basisKW = totalPlantKW;
    scopeShortName = '100% Full Plant Standby';
  }

  const requiredPrimeKVA = basisKVA * 1.25;
  const primeKVA = gen?.recommendedPrimeKVA ?? 0;
  const standbyKVA = gen?.recommendedStandbyKVA ?? Math.round(primeKVA * 1.1);
  const loadingPct = gen?.loadingPercent ?? (primeKVA > 0 ? (basisKVA / primeKVA) * 100 : 0);
  const flcAmps =
    gen?.fullLoadCurrentAmps ??
    (primeKVA > 0 ? (primeKVA * 1000) / (Math.sqrt(3) * voltageSystem.Vll) : 0);

  // Contributing feeders categorized (avoid double-counting CB-fed Sub-DBs)
  const assignedCableBusducts = cableBusducts.filter((cb) => (cb.msbId || 'msb-main') === msb.id);
  const assignedCbIds = new Set(assignedCableBusducts.map((cb) => cb.id));
  const assignedSubDbs = subDbs.filter(
    (sb) =>
      (sb.msbId || 'msb-main') === msb.id &&
      (!sb.cableBusductId || !assignedCbIds.has(sb.cableBusductId))
  );
  const assignedDirectDbs = dbs.filter(
    (db) =>
      db.subDbId === msb.id ||
      db.subDbId === msb.code ||
      db.subDbId === 'MSB' ||
      db.subDbId === 'msb'
  );
  const assignedMajorLoads = directLoads.filter(
    (l) => (l.msbId || 'msb-main') === msb.id
  );

  const isLoadActiveInScope = (type: 'FIRE_LIFT_SAFETY' | 'ESSENTIAL' | 'NORMAL') => {
    if (scope === 'FULL_PLANT') return true;
    if (scope === 'FIRE_LIFT_SAFETY_ONLY') return type === 'FIRE_LIFT_SAFETY';
    if (scope === 'ESSENTIAL_ONLY') return type === 'ESSENTIAL';
    // Scope A: FIRE_LIFT_SAFETY_AND_ESSENTIAL
    return type === 'FIRE_LIFT_SAFETY' || type === 'ESSENTIAL';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#0f1623] max-w-4xl w-full border border-slate-300 dark:border-white/28 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-rose-50 dark:bg-[#2a0812] border border-rose-400 dark:border-[#fb7185]/60 text-rose-700 dark:text-[#fb7185] flex items-center justify-center">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  Emergency Diesel Generator Sizing & Formula Engineering
                </h3>
                <span className="font-mono text-xs bg-amber-50 dark:bg-[#1a1303] border border-amber-400 dark:border-[#ffb800]/50 px-2 py-0.5 text-amber-800 dark:text-[#ffb800] font-bold">
                  {msb.code}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-white/55">
                Standards: ISO 8528 / IEC 60034 / NFPA 110 Multi-Scope Generator Engineering
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 border border-transparent hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer"
            title="Close dialog"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Key Metric Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 dark:bg-[#070a0f] p-3 border border-slate-200 dark:border-white/20">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-white/55 mb-1 truncate" title={scopeShortName}>
                Basis Demand ({scopeShortName.split(':')[0]})
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {basisKVA.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-white/50">kVA</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-white/55 font-mono tabular-nums">
                {basisKW.toFixed(1)} kW
              </div>
            </div>

            <div className="bg-amber-50 dark:bg-[#1a1303] p-3 border border-amber-400 dark:border-[#ffb800]/50">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-800 dark:text-[#ffb800] mb-1">
                Motor Inrush Headroom
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                +25% <span className="text-xs font-normal text-amber-700 dark:text-[#ffb800]">(1.25×)</span>
              </div>
              <div className="text-[11px] text-amber-700 dark:text-[#ffb800]/80 font-mono tabular-nums">
                Req: {requiredPrimeKVA.toFixed(1)} kVA
              </div>
            </div>

            <div className="bg-rose-50 dark:bg-[#2a0812] p-3 border border-rose-400 dark:border-[#fb7185]/60">
              <div className="text-[10px] font-mono uppercase tracking-wider text-rose-700 dark:text-[#fb7185] mb-1">
                Recommended Rating
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {primeKVA > 0 ? `${primeKVA} ` : '0 '}
                <span className="text-xs font-normal text-rose-700 dark:text-[#fb7185]">kVA Prime</span>
              </div>
              <div className="text-[11px] text-rose-700 dark:text-[#fb7185]/80 font-mono tabular-nums">
                {primeKVA > 0 ? `Standby: ${standbyKVA} kVA (110%)` : 'Standby: 0 kVA (Not Required)'}
              </div>
            </div>

            <div className="bg-emerald-50 dark:bg-[#032616] p-3 border border-emerald-400 dark:border-[#34d399]/50">
              <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-[#34d399] mb-1">
                Operating Load & FLC
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {primeKVA > 0 ? `${loadingPct.toFixed(1)}%` : '0.0%'}
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-[#34d399]/80 font-mono tabular-nums">
                FLC: {flcAmps.toFixed(1)} A @ {voltageSystem.Vll}V
              </div>
            </div>
          </div>

          {/* Quick Scope & Adjustment Toolbar with 4 scopes */}
          <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-rose-600 dark:text-[#fb7185]" />
                Select Generator Sizing Scope:
              </span>
              <div className="flex items-center gap-2">
                <span className="text-slate-500 dark:text-white/55 text-[11px] font-mono uppercase">Manual Size Stepping:</span>
                <div className="flex items-center gap-1.5 bg-white dark:bg-black px-2 py-0.5 border border-slate-300 dark:border-white/28">
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepGeneratorSize(primeKVA, 'DOWN');
                      if (next) onUpdateMsb({ ...msb, manualGeneratorKVA: next });
                    }}
                    disabled={!getStepGeneratorSize(primeKVA, 'DOWN')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/20 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-900 dark:text-white disabled:opacity-30 text-xs font-bold cursor-pointer"
                    title="Step down generator rating"
                  >
                    -
                  </button>
                  <span className="font-mono font-bold text-amber-700 dark:text-[#ffb800] px-1 text-xs tabular-nums">
                    {primeKVA} kVA
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = getStepGeneratorSize(primeKVA, 'UP');
                      if (next) onUpdateMsb({ ...msb, manualGeneratorKVA: next });
                    }}
                    disabled={!getStepGeneratorSize(primeKVA, 'UP')}
                    className="w-5 h-5 flex items-center justify-center border border-slate-300 dark:border-white/20 hover:bg-rose-50 dark:hover:bg-[#2a0812] hover:text-rose-700 dark:hover:text-[#fb7185] hover:border-rose-400 dark:hover:border-[#fb7185]/50 text-slate-900 dark:text-white disabled:opacity-30 text-xs font-bold cursor-pointer"
                    title="Step up generator rating"
                  >
                    +
                  </button>
                </div>

                {msb.manualGeneratorKVA !== undefined && (
                  <button
                    type="button"
                    onClick={() => onUpdateMsb({ ...msb, manualGeneratorKVA: undefined })}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-bold text-amber-800 dark:text-[#ffb800] bg-amber-50 dark:bg-[#1a1303] hover:bg-amber-100 dark:hover:bg-[#ffb800]/20 border border-amber-400 dark:border-[#ffb800]/50 transition-colors cursor-pointer"
                    title="Reset to auto-calculated standard rating"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* 4 Scope Selector Tabs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateMsb({ ...msb, generatorSizingScope: 'FIRE_LIFT_SAFETY_AND_ESSENTIAL' })
                }
                className={`p-2.5 border text-left transition-all cursor-pointer ${
                  scope === 'FIRE_LIFT_SAFETY_AND_ESSENTIAL'
                    ? 'bg-rose-50 dark:bg-[#2a0812] text-slate-900 dark:text-white border-rose-500 dark:border-[#fb7185]'
                    : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/[0.04] text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/20'
                }`}
              >
                <div className="font-bold text-xs flex items-center justify-between gap-1">
                  <span>Fire Lift-Safety + Essential</span>
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 border tabular-nums shrink-0 ${
                    scope === 'FIRE_LIFT_SAFETY_AND_ESSENTIAL' ? 'bg-rose-600 dark:bg-[#fb7185] text-white dark:text-black border-rose-600 dark:border-[#fb7185] font-bold' : 'bg-slate-100 dark:bg-[#0f1623] text-slate-700 dark:text-white/75 border-slate-300 dark:border-white/20'
                  }`}>
                    {combinedEssentialKVA.toFixed(1)} kVA
                  </span>
                </div>
                <div className="text-[10px] mt-1 text-slate-600 dark:text-white/60 leading-tight">
                  Life safety, fire pumps, lifts & emergency power.
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateMsb({ ...msb, generatorSizingScope: 'FIRE_LIFT_SAFETY_ONLY' })
                }
                className={`p-2.5 border text-left transition-all cursor-pointer ${
                  scope === 'FIRE_LIFT_SAFETY_ONLY'
                    ? 'bg-rose-50 dark:bg-[#2a0812] text-slate-900 dark:text-white border-rose-500 dark:border-[#fb7185]'
                    : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/[0.04] text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/20'
                }`}
              >
                <div className="font-bold text-xs flex items-center justify-between gap-1">
                  <span>Fire Lift-Safety Load ONLY</span>
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 border tabular-nums shrink-0 ${
                    scope === 'FIRE_LIFT_SAFETY_ONLY' ? 'bg-rose-600 dark:bg-[#fb7185] text-white dark:text-black border-rose-600 dark:border-[#fb7185] font-bold' : 'bg-slate-100 dark:bg-[#0f1623] text-slate-700 dark:text-white/75 border-slate-300 dark:border-white/20'
                  }`}>
                    {fireLiftKVA.toFixed(1)} kVA
                  </span>
                </div>
                <div className="text-[10px] mt-1 text-slate-600 dark:text-white/60 leading-tight">
                  Strictly designated fire pumps, smoke extract & fire lifts.
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateMsb({ ...msb, generatorSizingScope: 'ESSENTIAL_ONLY' })
                }
                className={`p-2.5 border text-left transition-all cursor-pointer ${
                  scope === 'ESSENTIAL_ONLY'
                    ? 'bg-rose-50 dark:bg-[#2a0812] text-slate-900 dark:text-white border-rose-500 dark:border-[#fb7185]'
                    : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/[0.04] text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/20'
                }`}
              >
                <div className="font-bold text-xs flex items-center justify-between gap-1">
                  <span>Essential Load ONLY</span>
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 border tabular-nums shrink-0 ${
                    scope === 'ESSENTIAL_ONLY' ? 'bg-rose-600 dark:bg-[#fb7185] text-white dark:text-black border-rose-600 dark:border-[#fb7185] font-bold' : 'bg-slate-100 dark:bg-[#0f1623] text-slate-700 dark:text-white/75 border-slate-300 dark:border-white/20'
                  }`}>
                    {essentialOnlyKVA.toFixed(1)} kVA
                  </span>
                </div>
                <div className="text-[10px] mt-1 text-slate-600 dark:text-white/60 leading-tight">
                  Critical business loads, server rooms & emergency lighting.
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateMsb({ ...msb, generatorSizingScope: 'FULL_PLANT' })
                }
                className={`p-2.5 border text-left transition-all cursor-pointer ${
                  scope === 'FULL_PLANT'
                    ? 'bg-rose-50 dark:bg-[#2a0812] text-slate-900 dark:text-white border-rose-500 dark:border-[#fb7185]'
                    : 'bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/[0.04] text-slate-900 dark:text-[#f0f4f8] border-slate-300 dark:border-white/20'
                }`}
              >
                <div className="font-bold text-xs flex items-center justify-between gap-1">
                  <span>100% Full Plant Standby</span>
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 border tabular-nums shrink-0 ${
                    scope === 'FULL_PLANT' ? 'bg-rose-600 dark:bg-[#fb7185] text-white dark:text-black border-rose-600 dark:border-[#fb7185] font-bold' : 'bg-slate-100 dark:bg-[#0f1623] text-slate-700 dark:text-white/75 border-slate-300 dark:border-white/20'
                  }`}>
                    {totalPlantKVA.toFixed(1)} kVA
                  </span>
                </div>
                <div className="text-[10px] mt-1 text-slate-600 dark:text-white/60 leading-tight">
                  Full building backup including regular distribution boards.
                </div>
              </button>
            </div>
          </div>

          {/* Mathematical Formula Step-by-Step Breakdown */}
          <div className="space-y-3">
            <h4 className="font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white text-xs flex items-center gap-2">
              <Layers className="w-4 h-4 text-rose-600 dark:text-[#fb7185]" />
              Generator Sizing Calculation Formula & Step Breakdown
            </h4>

            {/* Step 1 */}
            <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                  Step 1: Determine Demand Basis (S_basis) across Scopes
                </span>
                <span className="font-mono text-[11px] bg-white dark:bg-black text-amber-700 dark:text-[#ffb800] border border-slate-300 dark:border-white/20 px-2 py-0.5 font-semibold">
                  Active: {getGeneratorScopeLabel(scope)}
                </span>
              </div>
              <div className="bg-white dark:bg-black p-2.5 border border-slate-200 dark:border-white/15 font-mono text-slate-900 dark:text-[#f0f4f8] text-[11px] space-y-1.5 tabular-nums">
                <div className={scope === 'FIRE_LIFT_SAFETY_AND_ESSENTIAL' ? 'text-rose-700 dark:text-[#fb7185] font-bold' : 'text-slate-500 dark:text-white/55'}>
                  • Fire Lift-Safety + Essential: <code className="text-amber-700 dark:text-[#ffb800]">S_basis = Σ(Fire Lift-Safety) + Σ(Essential) = {combinedEssentialKVA.toFixed(2)} kVA</code>
                </div>
                <div className={scope === 'FIRE_LIFT_SAFETY_ONLY' ? 'text-rose-700 dark:text-[#fb7185] font-bold' : 'text-slate-500 dark:text-white/55'}>
                  • Fire Lift-Safety Load ONLY: <code className="text-amber-700 dark:text-[#ffb800]">S_basis = Σ(Fire Lift-Safety Loads) = {fireLiftKVA.toFixed(2)} kVA</code>
                </div>
                <div className={scope === 'ESSENTIAL_ONLY' ? 'text-rose-700 dark:text-[#fb7185] font-bold' : 'text-slate-500 dark:text-white/55'}>
                  • Essential Load ONLY: <code className="text-amber-700 dark:text-[#ffb800]">S_basis = Σ(Essential Standby Loads) = {essentialOnlyKVA.toFixed(2)} kVA</code>
                </div>
                <div className={scope === 'FULL_PLANT' ? 'text-rose-700 dark:text-[#fb7185] font-bold' : 'text-slate-500 dark:text-white/55'}>
                  • 100% Full Plant Standby: <code className="text-amber-700 dark:text-[#ffb800]">S_basis = Plant Maximum Demand = {totalPlantKVA.toFixed(2)} kVA</code>
                </div>
              </div>
              <div className="text-slate-700 dark:text-white/75 font-medium text-xs tabular-nums">
                Active Calculation Basis: <span className="font-mono font-bold text-rose-700 dark:text-[#fb7185]">{basisKVA.toFixed(2)} kVA</span> ({basisKW.toFixed(2)} kW)
                {basisKVA === 0 && (
                  <span className="text-slate-500 dark:text-white/50 font-normal text-[11px] block mt-0.5">
                    (No designated loads under this scope. All connected sub-boards/feeders are classified as Normal.)
                  </span>
                )}
              </div>
            </div>

            {/* Step 2 */}
            <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                  Step 2: Motor Starting Inrush & Headroom Margin (+25% / 1.25×)
                </span>
                <span className="font-mono text-[11px] bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border border-amber-400 dark:border-[#ffb800]/40 px-2 py-0.5 font-semibold">
                  ISO 8528 / NFPA 110 Headroom
                </span>
              </div>
              <p className="text-slate-600 dark:text-white/65 text-xs">
                A 25% safety margin is applied to the basis demand to accommodate motor direct-on-line (DOL)
                and star-delta starting inrush currents, alternator transient reactance ($X''d$), and step-load
                voltage dip limitations (maximum 15–20% instantaneous dip).
              </p>
              <div className="bg-white dark:bg-black p-2.5 border border-slate-200 dark:border-white/15 font-mono text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums">
                <code>S_required = S_basis × 1.25 = {basisKVA.toFixed(2)} × 1.25 = </code>
                <span className="font-bold text-amber-700 dark:text-[#ffb800]">{requiredPrimeKVA.toFixed(2)} kVA</span>
              </div>
            </div>

            {/* Step 3 */}
            <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                  Step 3: Commercial Prime Rating Selection from Standard kVA Ratings
                </span>
                <span className="font-mono text-[11px] bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border border-rose-400 dark:border-[#fb7185]/40 px-2 py-0.5 font-semibold">
                  Standard Generator Sizes
                </span>
              </div>
              <p className="text-slate-600 dark:text-white/65 text-xs">
                The generator is selected as the next available standard prime commercial rating matching or exceeding{' '}
                <code className="bg-white dark:bg-black px-1 py-0.5 text-amber-700 dark:text-[#ffb800] border border-slate-200 dark:border-white/15 font-mono">S_required</code>:
              </p>
              <div className="bg-white dark:bg-black p-2.5 border border-slate-200 dark:border-white/15 font-mono text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums">
                <code>Recommended Prime Rating = min&#123; r ∈ STANDARD_RATINGS | r ≥ S_required &#125;</code>
                <div className="mt-1 font-bold text-rose-700 dark:text-[#fb7185]">
                  {primeKVA > 0
                    ? `Selected Prime Rating = ${primeKVA} kVA`
                    : 'Selected Prime Rating = 0 kVA (Standby Generator Not Required)'}
                  {msb.manualGeneratorKVA !== undefined && ' (Manually Adjusted)'}
                </div>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-white/55">
                Standard Commercial Series (kVA):{' '}
                <span className="font-mono">
                  {STANDARD_GENERATOR_KVA.map((val) => (
                    <span
                      key={val}
                      className={`inline-block px-1 py-0.5 mx-0.5 text-[10px] border ${
                        val === primeKVA
                          ? 'bg-rose-600 dark:bg-[#fb7185] text-white dark:text-black border-rose-600 dark:border-[#fb7185] font-bold'
                          : 'bg-white dark:bg-black text-slate-600 dark:text-white/60 border-slate-200 dark:border-white/15'
                      }`}
                    >
                      {val}
                    </span>
                  ))}
                </span>
              </div>
            </div>

            {/* Step 4 & 5 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3.5 space-y-1.5">
                <span className="font-mono font-bold text-slate-900 dark:text-white text-xs block">
                  Step 4: Standby Rating Derivation (ESP)
                </span>
                <p className="text-slate-600 dark:text-white/65 text-[11px]">
                  Emergency Standby Power (ESP) per ISO 8528 allows 10% overload above Prime Power rating for
                  emergency utility interruption service:
                </p>
                <div className="bg-white dark:bg-black p-2 border border-slate-200 dark:border-white/15 font-mono text-slate-900 dark:text-[#f0f4f8] text-[11px] tabular-nums">
                  <code>S_standby = round(S_prime × 1.10) = </code>
                  <span className="font-bold text-slate-900 dark:text-white">{standbyKVA} kVA</span>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/20 p-3.5 space-y-1.5">
                <span className="font-mono font-bold text-slate-900 dark:text-white text-xs block">
                  Step 5: Full Load Current (I_FLC) & Operating Loading
                </span>
                <p className="text-slate-600 dark:text-white/65 text-[11px]">
                  Calculates 3-phase line current at line-to-line voltage ({voltageSystem.Vll}V) and steady-state load percentage:
                </p>
                <div className="bg-white dark:bg-black p-2 border border-slate-200 dark:border-white/15 font-mono text-slate-900 dark:text-[#f0f4f8] text-[11px] space-y-0.5 tabular-nums">
                  <div>
                    <code>I_FLC = (kVA × 1000) / (√3 × {voltageSystem.Vll}V) = </code>
                    <span className="font-bold text-emerald-700 dark:text-[#34d399]">{flcAmps.toFixed(1)} A</span>
                  </div>
                  <div>
                    <code>Loading = ({basisKVA.toFixed(1)} / {primeKVA}) × 100% = </code>
                    <span className="font-bold text-emerald-700 dark:text-[#34d399]">{loadingPct.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Connected Feeders Status Under Current Scope */}
          <div className="border border-slate-200 dark:border-white/20 p-3.5 space-y-2 bg-slate-50 dark:bg-[#070a0f]">
            <div className="flex items-center justify-between">
              <span className="font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-[#34d399]" />
                Downstream Feeders Classification for Generator
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-white/55">
                Filtered & highlighted for {scopeShortName}
              </span>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-white/12 border border-slate-300 dark:border-white/20 bg-white dark:bg-black max-h-56 overflow-y-auto">
              {assignedCableBusducts.map((cb) => {
                const gensetType = cb.essentialGenset || 'NORMAL';
                const active = isLoadActiveInScope(gensetType);
                return (
                  <div
                    key={cb.id}
                    className={`p-2 flex items-center justify-between text-xs transition-colors ${
                      active ? 'bg-rose-50/80 dark:bg-[#2a0812]/60' : 'opacity-45'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{cb.code}</span>
                      <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold bg-indigo-50 dark:bg-[#171538] text-indigo-700 dark:text-[#a5b4fc] border border-indigo-400 dark:border-[#818cf8]/40">
                        Branch-Cable
                      </span>
                      <span className={`px-1.5 py-0.2 text-[10px] font-mono font-bold border ${
                        gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/50'
                          : gensetType === 'ESSENTIAL'
                          ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                          : 'bg-slate-100 dark:bg-[#0f1623] text-slate-600 dark:text-white/60 border-slate-300 dark:border-white/20'
                      }`}>
                        {gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'Fire & Lift Safety'
                          : gensetType === 'ESSENTIAL'
                          ? 'Essential'
                          : 'Normal'}
                      </span>
                      {active && (
                        <span className="text-[10px] text-emerald-700 dark:text-[#34d399] font-mono font-semibold">
                          ✓ Included in {scope.split('_')[0]}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-slate-900 dark:text-[#f0f4f8] tabular-nums">
                      {cb.maximumDemandKVA.toFixed(1)} kVA / {cb.maximumDemandKW.toFixed(1)} kW
                    </div>
                  </div>
                );
              })}

              {assignedSubDbs.map((sb) => {
                const gensetType = sb.essentialGenset || 'NORMAL';
                const active = isLoadActiveInScope(gensetType);
                return (
                  <div
                    key={sb.id}
                    className={`p-2 flex items-center justify-between text-xs transition-colors ${
                      active ? 'bg-rose-50/80 dark:bg-[#2a0812]/60' : 'opacity-45'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{sb.code}</span>
                      <span className={`px-1.5 py-0.2 text-[10px] font-mono font-bold border ${
                        gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/50'
                          : gensetType === 'ESSENTIAL'
                          ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                          : 'bg-slate-100 dark:bg-[#0f1623] text-slate-600 dark:text-white/60 border-slate-300 dark:border-white/20'
                      }`}>
                        {gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'Fire & Lift Safety'
                          : gensetType === 'ESSENTIAL'
                          ? 'Essential'
                          : 'Normal'}
                      </span>
                      {active && (
                        <span className="text-[10px] text-emerald-700 dark:text-[#34d399] font-mono font-semibold">
                          ✓ Included in {scope.split('_')[0]}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-slate-900 dark:text-[#f0f4f8] tabular-nums">
                      {sb.maximumDemandKVA.toFixed(1)} kVA / {sb.maximumDemandKW.toFixed(1)} kW
                    </div>
                  </div>
                );
              })}

              {assignedDirectDbs.map((db) => {
                const gensetType = db.essentialGenset || 'NORMAL';
                const active = isLoadActiveInScope(gensetType);
                return (
                  <div
                    key={db.id}
                    className={`p-2 flex items-center justify-between text-xs transition-colors ${
                      active ? 'bg-rose-50/80 dark:bg-[#2a0812]/60' : 'opacity-45'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{db.code}</span>
                      <span className={`px-1.5 py-0.2 text-[10px] font-mono font-bold border ${
                        gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/50'
                          : gensetType === 'ESSENTIAL'
                          ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                          : 'bg-slate-100 dark:bg-[#0f1623] text-slate-600 dark:text-white/60 border-slate-300 dark:border-white/20'
                      }`}>
                        {gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'Fire & Lift Safety'
                          : gensetType === 'ESSENTIAL'
                          ? 'Essential'
                          : 'Normal'}
                      </span>
                      {active && (
                        <span className="text-[10px] text-emerald-700 dark:text-[#34d399] font-mono font-semibold">
                          ✓ Included in {scope.split('_')[0]}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-slate-900 dark:text-[#f0f4f8] tabular-nums">
                      {db.maximumDemandKVA.toFixed(1)} kVA / {db.maximumDemandKW.toFixed(1)} kW
                    </div>
                  </div>
                );
              })}

              {assignedMajorLoads.map((l) => {
                const gensetType: 'FIRE_LIFT_SAFETY' | 'ESSENTIAL' | 'NORMAL' = !l.isEssential
                  ? 'NORMAL'
                  : l.equipmentType === 'FIRE_PUMP' || l.equipmentType === 'ELEVATOR'
                  ? 'FIRE_LIFT_SAFETY'
                  : 'ESSENTIAL';
                const active = isLoadActiveInScope(gensetType);
                return (
                  <div
                    key={l.id}
                    className={`p-2 flex items-center justify-between text-xs transition-colors ${
                      active ? 'bg-rose-50/80 dark:bg-[#2a0812]/60' : 'opacity-45'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{l.name || l.code}</span>
                      <span className={`px-1.5 py-0.2 text-[10px] font-mono font-bold border ${
                        gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'bg-rose-50 dark:bg-[#2a0812] text-rose-700 dark:text-[#fb7185] border-rose-400 dark:border-[#fb7185]/50'
                          : gensetType === 'ESSENTIAL'
                          ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                          : 'bg-slate-100 dark:bg-[#0f1623] text-slate-600 dark:text-white/60 border-slate-300 dark:border-white/20'
                      }`}>
                        {gensetType === 'FIRE_LIFT_SAFETY'
                          ? 'Fire & Lift Safety Major Load'
                          : gensetType === 'ESSENTIAL'
                          ? 'Essential Major Load'
                          : 'Normal Major Load'}
                      </span>
                      {active && (
                        <span className="text-[10px] text-emerald-700 dark:text-[#34d399] font-mono font-semibold">
                          ✓ Included
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-slate-900 dark:text-[#f0f4f8] tabular-nums">
                      {l.maximumDemandKVA.toFixed(1)} kVA / {l.maximumDemandKW.toFixed(1)} kW
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-slate-100 dark:bg-black border-t border-slate-300 dark:border-white/28 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-white/55 font-mono flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 dark:text-white/40" />
            <span>To tag Sub-DBs or DBs with Genset categories, click the Genset column in their respective tables.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer"
          >
            Close Sizing Sheet
          </button>
        </div>
      </div>
    </div>
  );
};
