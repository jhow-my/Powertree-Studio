import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CableScheduleEntry,
  CableDefinitionEntry,
  CableCategoryType,
  BreakerType,
  ConductorMaterial,
} from '../types/electrical';
import {
  DEFAULT_CABLE_SCHEDULE,
  DEFAULT_CABLE_DEFINITIONS,
  DEFAULT_COPPER_CABLE_DEFINITIONS,
  DEFAULT_ALUMINIUM_CABLE_DEFINITIONS,
  DEFAULT_COPPER_CABLE_SCHEDULE,
  DEFAULT_ALUMINIUM_CABLE_SCHEDULE,
  sortCableDefinitions,
  sortBreakerSchedule,
  getCableMaterial,
  getBreakerMaterial,
} from '../utils/electricalCalculations';
import {
  exportSizingReferenceToExcel,
  parseExcelToSizingReference,
} from '../utils/excelProjectHandler';
import {
  X,
  Cable,
  Shield,
  Plus,
  Trash2,
  RotateCcw,
  Check,
  Search,
  Info,
  CheckCircle2,
  ArrowRight,
  AlertTriangle,
  ExternalLink,
  Download,
  Upload,
} from 'lucide-react';
import { NumericInput } from './NumericInput';

interface CableScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'CABLE' | 'BREAKER';
  initialSearchQuery?: string;
  initialSubTab?: CableCategoryType;
  onSwitchSchedule?: (target: 'CABLE' | 'BREAKER', searchQuery?: string, subTab?: CableCategoryType) => void;
  currentSchedule?: CableScheduleEntry[];
  currentCableDefinitions?: CableDefinitionEntry[];
  onApplySchedule: (
    newSchedule: CableScheduleEntry[],
    newCableDefinitions?: CableDefinitionEntry[]
  ) => void;
}

export const CableScheduleModal: React.FC<CableScheduleModalProps> = ({
  isOpen,
  onClose,
  mode,
  initialSearchQuery = '',
  initialSubTab,
  onSwitchSchedule,
  currentSchedule,
  currentCableDefinitions,
  onApplySchedule,
}) => {
  // Standalone window mode strictly follows the opened schedule type
  const mainView: 'CABLE' | 'BREAKER' = mode;

  // Conductor Material Selector: 'COPPER' (Cu) vs 'ALUMINIUM' (Al)
  const [activeMaterial, setActiveMaterial] = useState<ConductorMaterial>('COPPER');

  // Cable Schedule Sub-Tabs: 1-Phase cable, 3-Phase cable, Busduct
  const [cableTab, setCableTab] = useState<CableCategoryType>('3P');

  // Breaker Schedule Sub-Tabs: 1-Phase, 3-Phase
  const [breakerTab, setBreakerTab] = useState<'1P' | '3P'>('3P');

  // Search query & feedback state
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const excelFileInputRef = useRef<HTMLInputElement | null>(null);

  // Local editable state for Cables (always maintained in ascending order of Iz capacity)
  const [cableDefinitions, setCableDefinitions] = useState<CableDefinitionEntry[]>(() => {
    return sortCableDefinitions(
      currentCableDefinitions && currentCableDefinitions.length > 0
        ? JSON.parse(JSON.stringify(currentCableDefinitions))
        : JSON.parse(JSON.stringify(DEFAULT_CABLE_DEFINITIONS))
    );
  });

  // Local editable state for Breakers (always maintained in ascending order of Rating In)
  const [breakerSchedule, setBreakerSchedule] = useState<CableScheduleEntry[]>(() => {
    return sortBreakerSchedule(
      currentSchedule && currentSchedule.length > 0
        ? JSON.parse(JSON.stringify(currentSchedule))
        : JSON.parse(JSON.stringify(DEFAULT_CABLE_SCHEDULE))
    );
  });

  // Synchronize on modal open or prop change with ascending sorting applied
  useEffect(() => {
    if (isOpen) {
      setCableDefinitions(
        sortCableDefinitions(
          currentCableDefinitions && currentCableDefinitions.length > 0
            ? JSON.parse(JSON.stringify(currentCableDefinitions))
            : JSON.parse(JSON.stringify(DEFAULT_CABLE_DEFINITIONS))
        )
      );
      setBreakerSchedule(
        sortBreakerSchedule(
          currentSchedule && currentSchedule.length > 0
            ? JSON.parse(JSON.stringify(currentSchedule))
            : JSON.parse(JSON.stringify(DEFAULT_CABLE_SCHEDULE))
        )
      );
      setSearchQuery(initialSearchQuery || '');
      if (initialSubTab) {
        if (mode === 'CABLE') {
          setCableTab(initialSubTab);
        } else {
          setBreakerTab(initialSubTab === '1P' ? '1P' : '3P');
        }
      }
    }
  }, [isOpen, currentSchedule, currentCableDefinitions, initialSearchQuery, initialSubTab, mode]);

  // Map of cable name -> count of breakers referencing it
  const cableUsageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of breakerSchedule) {
      const key = b.cableSize.trim().toLowerCase();
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [breakerSchedule]);

  // Filtered Cables for Cable Schedule View (filtered by tab AND activeMaterial, auto-sorted by Iz capacity ascending)
  const filteredCables = useMemo(() => {
    const list = cableDefinitions.filter((item) => {
      if (item.category !== cableTab) return false;
      if (getCableMaterial(item) !== activeMaterial) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.cableSize.toLowerCase().includes(q) ||
          item.maxAmps.toString().includes(q) ||
          item.mvPerAmpMeter.toString().includes(q) ||
          (item.cpcSize || '').toLowerCase().includes(q) ||
          (item.installationMethod || '').toLowerCase().includes(q) ||
          (item.notes || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortCableDefinitions(list);
  }, [cableDefinitions, cableTab, activeMaterial, searchQuery]);

  // Filtered Breakers for Breaker Schedule View (filtered by tab AND activeMaterial, auto-sorted by breaker rating In ascending)
  const filteredBreakers = useMemo(() => {
    const list = breakerSchedule.filter((item) => {
      if (item.phaseSystem !== breakerTab) return false;
      if (getBreakerMaterial(item) !== activeMaterial) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.breakerRating.toString().includes(q) ||
          item.breakerType.toLowerCase().includes(q) ||
          item.cableSize.toLowerCase().includes(q) ||
          item.maxAmps.toString().includes(q) ||
          (item.notes || '').toLowerCase().includes(q) ||
          (item.cpcSize || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortBreakerSchedule(list);
  }, [breakerSchedule, breakerTab, activeMaterial, searchQuery]);

  // Overall coordination audit for current material
  const coordinationSummary = useMemo(() => {
    let compliantCount = 0;
    let warningCount = 0;
    const materialBreakers = breakerSchedule.filter((b) => getBreakerMaterial(b) === activeMaterial);
    for (const b of materialBreakers) {
      if (b.breakerRating <= b.maxAmps) {
        compliantCount++;
      } else {
        warningCount++;
      }
    }
    return { compliantCount, warningCount, total: materialBreakers.length };
  }, [breakerSchedule, activeMaterial]);

  if (!isOpen) return null;

  // --- Cable Schedule Actions ---
  const handleUpdateCable = (id: string, patch: Partial<CableDefinitionEntry>) => {
    setCableDefinitions((prev) => {
      const oldItem = prev.find((c) => c.id === id);
      const updated = prev.map((item) => (item.id === id ? { ...item, ...patch } : item));

      // If cable size or rating/mV changed, auto-update all breakers referencing this cable
      if (oldItem && patch.cableSize && patch.cableSize !== oldItem.cableSize) {
        const oldName = oldItem.cableSize.trim().toLowerCase();
        const newName = patch.cableSize;
        setBreakerSchedule((prevBreakers) =>
          prevBreakers.map((b) =>
            b.cableSize.trim().toLowerCase() === oldName
              ? {
                  ...b,
                  cableSize: newName,
                  maxAmps: patch.maxAmps !== undefined ? patch.maxAmps : b.maxAmps,
                  mvPerAmpMeter:
                    patch.mvPerAmpMeter !== undefined ? patch.mvPerAmpMeter : b.mvPerAmpMeter,
                  cpcSize: patch.cpcSize !== undefined ? patch.cpcSize : b.cpcSize,
                }
              : b
          )
        );
      } else if (oldItem) {
        const currentName = oldItem.cableSize.trim().toLowerCase();
        setBreakerSchedule((prevBreakers) =>
          prevBreakers.map((b) =>
            b.cableSize.trim().toLowerCase() === currentName
              ? {
                  ...b,
                  maxAmps: patch.maxAmps !== undefined ? patch.maxAmps : b.maxAmps,
                  mvPerAmpMeter:
                    patch.mvPerAmpMeter !== undefined ? patch.mvPerAmpMeter : b.mvPerAmpMeter,
                  cpcSize: patch.cpcSize !== undefined ? patch.cpcSize : b.cpcSize,
                  installationMethod:
                    patch.installationMethod !== undefined
                      ? patch.installationMethod
                      : b.installationMethod,
                }
              : b
          )
        );
      }

      return sortCableDefinitions(updated);
    });
  };

  const handleAddCable = () => {
    let newEntry: CableDefinitionEntry;
    if (activeMaterial === 'ALUMINIUM') {
      if (cableTab === '1P') {
        newEntry = {
          id: `cdef-al-custom-${Date.now()}`,
          category: '1P',
          material: 'ALUMINIUM',
          cableSize: `2x1C 50.0mm² Al/XLPE/PVC +E (Custom)`,
          maxAmps: 153,
          mvPerAmpMeter: 1.60,
          cpcSize: '25.0mm² Cu',
          installationMethod: 'Perforated Cable Tray Method E',
          notes: 'Custom 1-Phase Aluminium cable specification',
        };
      } else if (cableTab === '3P') {
        newEntry = {
          id: `cdef-al-custom-${Date.now()}`,
          category: '3P',
          material: 'ALUMINIUM',
          cableSize: `4x1C 70.0mm² Al/XLPE/PVC +E (Custom ${Date.now().toString().slice(-4)})`,
          maxAmps: 196,
          mvPerAmpMeter: 1.04,
          cpcSize: '35.0mm² Cu',
          installationMethod: 'Perforated Cable Tray Method E',
          notes: 'Custom 3-Phase Aluminium cable specification',
        };
      } else {
        newEntry = {
          id: `cdef-bus-al-custom-${Date.now()}`,
          category: 'BUSDUCT',
          material: 'ALUMINIUM',
          cableSize: `Aluminium Busduct 1600A (Custom)`,
          maxAmps: 1600,
          mvPerAmpMeter: 0.088,
          cpcSize: 'Integral Aluminium Ground Bus',
          installationMethod: 'Sandwich Busway',
          notes: 'Custom Aluminium Busduct feeder system',
        };
      }
    } else {
      if (cableTab === '1P') {
        newEntry = {
          id: `cdef-custom-${Date.now()}`,
          category: '1P',
          material: 'COPPER',
          cableSize: `2x1C 95.0mm² Cu/XLPE +E (Custom)`,
          maxAmps: 269,
          mvPerAmpMeter: 0.5,
          cpcSize: '50.0mm² Cu',
          installationMethod: 'Perforated Cable Tray Method E',
          notes: 'Custom 1-Phase Copper cable specification',
        };
      } else if (cableTab === '3P') {
        newEntry = {
          id: `cdef-custom-${Date.now()}`,
          category: '3P',
          material: 'COPPER',
          cableSize: `4x1C 35.0mm² Cu/PVC +E (Custom ${Date.now().toString().slice(-4)})`,
          maxAmps: 110,
          mvPerAmpMeter: 1.10,
          cpcSize: '16.0mm² Cu',
          installationMethod: 'Perforated Cable Tray Method E',
          notes: 'Custom 3-Phase Copper cable specification',
        };
      } else {
        newEntry = {
          id: `cdef-bus-custom-${Date.now()}`,
          category: 'BUSDUCT',
          material: 'COPPER',
          cableSize: `Copper Busduct 1500A (Custom)`,
          maxAmps: 1500,
          mvPerAmpMeter: 0.045,
          cpcSize: 'Integral Copper Ground Bus',
          installationMethod: 'Sandwich Busway',
          notes: 'Custom Copper Busduct feeder system',
        };
      }
    }
    setCableDefinitions((prev) => sortCableDefinitions([...prev, newEntry]));
  };

  const handleDeleteCable = (id: string, name: string) => {
    const usage = cableUsageMap.get(name.trim().toLowerCase()) || 0;
    if (usage > 0) {
      if (
        !window.confirm(
          `Notice: "${name}" is currently referenced by ${usage} protective breaker(s) in the Breaker Schedule. Are you sure you want to delete this cable specification?`
        )
      ) {
        return;
      }
    }
    setCableDefinitions((prev) => prev.filter((c) => c.id !== id));
  };

  const handleResetCableDefaults = () => {
    if (
      window.confirm(
        `Reset Cable Schedule for ${activeMaterial === 'ALUMINIUM' ? 'Aluminium' : 'Copper'} back to standard IEC 60364 / BS 7671 conductor ratings and mV/A/m voltage drop factors?`
      )
    ) {
      const defaultForActive = activeMaterial === 'ALUMINIUM'
        ? DEFAULT_ALUMINIUM_CABLE_DEFINITIONS
        : DEFAULT_COPPER_CABLE_DEFINITIONS;
      setCableDefinitions((prev) =>
        sortCableDefinitions([
          ...prev.filter((c) => getCableMaterial(c) !== activeMaterial),
          ...JSON.parse(JSON.stringify(defaultForActive)),
        ])
      );
    }
  };

  // --- Breaker Schedule Actions ---
  const handleUpdateBreaker = (id: string, patch: Partial<CableScheduleEntry>) => {
    setBreakerSchedule((prev) =>
      sortBreakerSchedule(prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
    );
  };

  // Reference cable selection from Cable Schedule dropdown
  const handleSelectCableForBreaker = (breakerId: string, chosenCableSize: string) => {
    // Find matching cable definition in our cableDefinitions state
    const matched = cableDefinitions.find(
      (c) => c.cableSize.trim().toLowerCase() === chosenCableSize.trim().toLowerCase()
    );

    if (matched) {
      handleUpdateBreaker(breakerId, {
        cableSize: matched.cableSize,
        material: getCableMaterial(matched),
        maxAmps: matched.maxAmps,
        mvPerAmpMeter: matched.mvPerAmpMeter,
        cpcSize: matched.cpcSize,
        installationMethod: matched.installationMethod,
        notes: matched.notes ? `Ref: ${matched.notes}` : undefined,
      });
    } else {
      handleUpdateBreaker(breakerId, {
        cableSize: chosenCableSize,
      });
    }
  };

  const handleAddBreaker = () => {
    const is3P = breakerTab === '3P';
    const fallbackCable = cableDefinitions.find(
      (c) => c.category === (is3P ? '3P' : '1P') && getCableMaterial(c) === activeMaterial
    ) || (activeMaterial === 'ALUMINIUM'
      ? (is3P ? DEFAULT_ALUMINIUM_CABLE_DEFINITIONS[2] : DEFAULT_ALUMINIUM_CABLE_DEFINITIONS[0])
      : (is3P ? DEFAULT_COPPER_CABLE_DEFINITIONS[5] : DEFAULT_COPPER_CABLE_DEFINITIONS[3]));

    const newEntry: CableScheduleEntry = {
      id: `cs-${activeMaterial === 'ALUMINIUM' ? 'al-' : ''}custom-${Date.now()}`,
      phaseSystem: is3P ? '3P' : '1P',
      material: activeMaterial,
      breakerRating: activeMaterial === 'ALUMINIUM' ? (is3P ? 160 : 63) : (is3P ? 160 : 32),
      breakerType: is3P ? 'MCCB' : 'MCB',
      poles: is3P ? 3 : 1,
      cableSize: fallbackCable?.cableSize || (activeMaterial === 'ALUMINIUM'
        ? (is3P ? '4x1C 70.0mm² Al/XLPE/PVC +E' : '2x1C 50.0mm² Al/XLPE/PVC +E')
        : (is3P ? '4x1C 70.0mm² Cu/XLPE/PVC +E' : '2x1C 6.0mm² Cu/PVC +E')),
      maxAmps: fallbackCable?.maxAmps || (activeMaterial === 'ALUMINIUM' ? (is3P ? 179 : 118) : (is3P ? 222 : 36)),
      mvPerAmpMeter: fallbackCable?.mvPerAmpMeter || (activeMaterial === 'ALUMINIUM' ? (is3P ? 1.04 : 1.6) : (is3P ? 0.65 : 6.4)),
      cpcSize: fallbackCable?.cpcSize || (is3P ? '35.0mm² Cu' : '6.0mm² Cu'),
      installationMethod:
        fallbackCable?.installationMethod || 'Perforated Cable Tray Method E',
      notes: `Custom ${activeMaterial === 'ALUMINIUM' ? 'Aluminium' : 'Copper'} protective device rule`,
    };
    setBreakerSchedule((prev) => sortBreakerSchedule([...prev, newEntry]));
  };

  const handleDeleteBreaker = (id: string) => {
    if (breakerSchedule.length <= 1) return;
    setBreakerSchedule((prev) => prev.filter((b) => b.id !== id));
  };

  const handleResetBreakerDefaults = () => {
    if (
      window.confirm(
        `Reset Breaker Schedule for ${activeMaterial === 'ALUMINIUM' ? 'Aluminium' : 'Copper'} back to standard IEC 60364 / BS 7671 baseline protective ratings?`
      )
    ) {
      const defaultForActive = activeMaterial === 'ALUMINIUM'
        ? DEFAULT_ALUMINIUM_CABLE_SCHEDULE
        : DEFAULT_COPPER_CABLE_SCHEDULE;
      setBreakerSchedule((prev) =>
        sortBreakerSchedule([
          ...prev.filter((b) => getBreakerMaterial(b) !== activeMaterial),
          ...JSON.parse(JSON.stringify(defaultForActive)),
        ])
      );
    }
  };

  // --- Excel Import & Export for Sizing Reference ---
  const handleExportExcel = () => {
    try {
      exportSizingReferenceToExcel(cableDefinitions, breakerSchedule, 'Sizing_Reference');
      setSaveSuccessMessage(
        'Sizing Reference exported to Excel (.xlsx) with separate Cable Schedule & Breaker Schedule sheets!'
      );
      setTimeout(() => setSaveSuccessMessage(null), 3500);
    } catch (err: any) {
      alert(`Export failed: ${err.message || 'Unknown error'}`);
    }
  };

  const handleImportExcelClick = () => {
    if (excelFileInputRef.current) {
      excelFileInputRef.current.value = '';
      excelFileInputRef.current.click();
    }
  };

  const handleExcelFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const arrayBuffer = event.target?.result as ArrayBuffer;
        if (!arrayBuffer) throw new Error('File buffer is empty.');

        const { cableDefinitions: importedDefs, breakerSchedule: importedBreakers, summary } =
          parseExcelToSizingReference(arrayBuffer);

        setCableDefinitions(sortCableDefinitions(importedDefs));
        setBreakerSchedule(sortBreakerSchedule(importedBreakers));
        setSaveSuccessMessage(summary);
        setTimeout(() => setSaveSuccessMessage(null), 5000);
      } catch (err: any) {
        alert(`Import Error: ${err.message || 'Failed to parse Sizing Reference Excel file.'}`);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // --- Save & Apply Globally ---
  const handleSaveAndApply = () => {
    const sortedBreakers = sortBreakerSchedule(breakerSchedule);
    const sortedCables = sortCableDefinitions(cableDefinitions);
    onApplySchedule(sortedBreakers, sortedCables);
    setSaveSuccessMessage(
      'Sizing Reference updated: Cable Schedule & Breaker Schedules applied globally across all DBs!'
    );
    setTimeout(() => {
      setSaveSuccessMessage(null);
      onClose();
    }, 1100);
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3"
      onClick={onClose}
    >
      <div
        className="relative bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden text-slate-900 dark:text-[#f0f4f8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ======================================================== */}
        {/* 1. MODAL HEADER: Standalone Cable or Breaker Schedule */}
        {/* ======================================================== */}
        <div className="px-4 sm:px-5 py-3 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 border flex items-center justify-center shrink-0 ${
                mainView === 'CABLE'
                  ? 'bg-amber-50 dark:bg-[#1a1303] border-amber-400 dark:border-[#ffb800]/50 text-amber-700 dark:text-[#ffb800]'
                  : 'bg-sky-50 dark:bg-[#03142e] border-sky-400 dark:border-[#38bdf8]/50 text-sky-700 dark:text-[#38bdf8]'
              }`}
            >
              {mainView === 'CABLE' ? <Cable className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-display font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  {mainView === 'CABLE' ? 'Cable Schedule' : 'Breaker Schedule'}
                </h3>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 font-bold border ${
                    mainView === 'CABLE'
                      ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                      : 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/50'
                  }`}
                >
                  IEC 60364 / BS 7671 Standard Sizing
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-white/55 line-clamp-1">
                {mainView === 'CABLE'
                  ? 'Standard conductor ratings (Iz) and mV/A/m voltage drop factors. Updates sync automatically with referenced breakers.'
                  : 'Standard protective device ratings (In) coordinated against Cable Schedule conductors.'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-white/55 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 border border-transparent hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ======================================================== */}
        {/* 2. FILTERS & TOOLBAR: CU/AL + Sub-Tabs + Search/Actions */}
        {/* ======================================================== */}
        <div className="px-4 sm:px-5 py-2 bg-white dark:bg-[#0f1623] border-b border-slate-200 dark:border-white/20 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Compact Material Toggle: CU / AL */}
            <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
              <button
                onClick={() => {
                  setActiveMaterial('COPPER');
                  setSearchQuery('');
                }}
                className={`px-2 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  activeMaterial === 'COPPER'
                    ? 'bg-[#ffb800] text-black'
                    : 'text-slate-600 dark:text-white/65 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Switch to Copper (CU) conductors"
              >
                <span className={`w-1.5 h-1.5 ${activeMaterial === 'COPPER' ? 'bg-black' : 'bg-amber-600 dark:bg-[#ffb800]'}`} />
                <span>CU</span>
              </button>

              <button
                onClick={() => {
                  setActiveMaterial('ALUMINIUM');
                  setSearchQuery('');
                }}
                className={`px-2 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  activeMaterial === 'ALUMINIUM'
                    ? 'bg-[#38bdf8] text-black'
                    : 'text-slate-600 dark:text-white/65 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Switch to Aluminium (AL) conductors"
              >
                <span className={`w-1.5 h-1.5 ${activeMaterial === 'ALUMINIUM' ? 'bg-black' : 'bg-sky-600 dark:bg-[#38bdf8]'}`} />
                <span>AL</span>
              </button>
            </div>

            {/* Sub-Tabs */}
            {mainView === 'CABLE' ? (
              /* Cable Schedule Subdivided into 3 Tabs: 1-Phase cable, 3-Phase cable, Busduct */
              <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
                <button
                  onClick={() => setCableTab('1P')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    cableTab === '1P'
                      ? 'bg-[#38bdf8] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 ${cableTab === '1P' ? 'bg-black' : 'bg-sky-600 dark:bg-[#38bdf8]'}`} />
                  <span>1-Phase cable ({cableDefinitions.filter((c) => c.category === '1P' && getCableMaterial(c) === activeMaterial).length})</span>
                </button>
                <button
                  onClick={() => setCableTab('3P')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    cableTab === '3P'
                      ? 'bg-[#ffb800] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 ${cableTab === '3P' ? 'bg-black' : 'bg-amber-600 dark:bg-[#ffb800]'}`} />
                  <span>3-Phase cable ({cableDefinitions.filter((c) => c.category === '3P' && getCableMaterial(c) === activeMaterial).length})</span>
                </button>
                <button
                  onClick={() => setCableTab('BUSDUCT')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    cableTab === 'BUSDUCT'
                      ? 'bg-[#818cf8] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 ${cableTab === 'BUSDUCT' ? 'bg-black' : 'bg-indigo-600 dark:bg-[#818cf8]'}`} />
                  <span>Busduct ({cableDefinitions.filter((c) => c.category === 'BUSDUCT' && getCableMaterial(c) === activeMaterial).length})</span>
                </button>
              </div>
            ) : (
              /* Breaker Schedule Subdivided into 2 Tabs: 1-Phase, 3-Phase */
              <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
                <button
                  onClick={() => setBreakerTab('1P')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    breakerTab === '1P'
                      ? 'bg-[#38bdf8] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 ${breakerTab === '1P' ? 'bg-black' : 'bg-sky-600 dark:bg-[#38bdf8]'}`} />
                  <span>1-Phase ({breakerSchedule.filter((b) => b.phaseSystem === '1P' && getBreakerMaterial(b) === activeMaterial).length})</span>
                </button>
                <button
                  onClick={() => setBreakerTab('3P')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    breakerTab === '3P'
                      ? 'bg-[#ffb800] text-black'
                      : 'text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 ${breakerTab === '3P' ? 'bg-black' : 'bg-amber-600 dark:bg-[#ffb800]'}`} />
                  <span>3-Phase ({breakerSchedule.filter((b) => b.phaseSystem === '3P' && getBreakerMaterial(b) === activeMaterial).length})</span>
                </button>
              </div>
            )}
          </div>

          {/* Search Input & Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white/40 absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  mainView === 'CABLE'
                    ? 'Search cable or mV/A/m...'
                    : 'Search breaker or cable...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-7 pr-6 py-1 text-xs bg-white dark:bg-black border border-slate-300 dark:border-white/28 text-slate-900 dark:text-[#f0f4f8] placeholder:text-slate-400 dark:placeholder:text-white/35 focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] w-44 sm:w-48 font-mono"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 dark:text-white/45 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {mainView === 'CABLE' ? (
              <>
                <button
                  onClick={handleAddCable}
                  className="px-2.5 py-1 text-xs font-mono font-bold uppercase text-black bg-[#ffb800] hover:bg-amber-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>

                <button
                  onClick={handleResetCableDefaults}
                  className="px-2.5 py-1 text-xs font-mono font-semibold text-slate-700 dark:text-white/70 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-300 dark:border-white/28 transition-colors flex items-center gap-1 cursor-pointer"
                  title="Reset cable schedule to standard defaults"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-white/55" />
                  <span>Reset</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handleAddBreaker}
                  className="px-2.5 py-1 text-xs font-mono font-bold uppercase text-black bg-[#38bdf8] hover:bg-sky-300 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>

                <button
                  onClick={handleResetBreakerDefaults}
                  className="px-2.5 py-1 text-xs font-mono font-semibold text-slate-700 dark:text-white/70 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-black hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-300 dark:border-white/28 transition-colors flex items-center gap-1 cursor-pointer"
                  title="Reset breaker schedule to standard defaults"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-white/55" />
                  <span>Reset</span>
                </button>
              </>
            )}

            {/* Excel Export & Import for Sizing Reference */}
            <div className="h-4 w-px bg-slate-300 dark:bg-white/20 mx-0.5 hidden sm:block" />
            <button
              onClick={handleExportExcel}
              className="px-2.5 py-1 text-xs font-mono font-semibold text-emerald-700 dark:text-[#34d399] bg-emerald-50 dark:bg-[#032616] hover:bg-emerald-100 dark:hover:bg-[#34d399]/20 border border-emerald-400 dark:border-[#34d399]/50 transition-colors flex items-center gap-1 cursor-pointer"
              title="Export Sizing Reference (Cable Schedule & Breaker Schedule) to Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>

            <button
              onClick={handleImportExcelClick}
              className="px-2.5 py-1 text-xs font-mono font-semibold text-sky-700 dark:text-[#38bdf8] bg-sky-50 dark:bg-[#03142e] hover:bg-sky-100 dark:hover:bg-[#38bdf8]/20 border border-sky-400 dark:border-[#38bdf8]/50 transition-colors flex items-center gap-1 cursor-pointer"
              title="Import Cable Schedule & Breaker Schedule from Excel (.xlsx)"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
            <input
              ref={excelFileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleExcelFileChange}
              className="hidden"
            />
          </div>
        </div>

        {/* ======================================================== */}
        {/* 3. TABLE CONTENT AREA */}
        {/* ======================================================== */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-2.5 bg-slate-50 dark:bg-[#070a0f]">
          {mainView === 'CABLE' ? (
            /* -------------------------------------------------------- */
            /* VIEW A: CABLE SCHEDULE TABLE */
            /* -------------------------------------------------------- */
            <div className="flex-1 min-h-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 overflow-auto overscroll-contain">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-100 dark:bg-[#080c14] text-slate-700 dark:text-white/70 font-mono uppercase tracking-wider border-b border-slate-300 dark:border-white/28 text-[10px]">
                    <th className="py-1.5 px-2 w-10 text-center">#</th>
                    <th className="py-1.5 px-2 w-12 text-center">Mat</th>
                    <th className="py-1.5 px-2 w-14 text-center">Type</th>
                    <th className="py-1.5 px-2.5 min-w-[200px]">Cable Size / Conductor Spec</th>
                    <th className="py-1.5 px-2.5 w-24 text-right">I<sub>z</sub> Capacity</th>
                    <th className="py-1.5 px-2.5 w-28 text-right font-bold text-amber-700 dark:text-[#ffb800]">Voltage Drop</th>
                    <th className="py-1.5 px-2.5 min-w-[160px]">Installation / Ref Method</th>
                    <th className="py-1.5 px-2 min-w-[95px] text-center">Breakers</th>
                    <th className="py-1.5 px-2 w-12 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/12 font-mono text-[11px]">
                  {filteredCables.map((cable, index) => {
                    const usage = cableUsageMap.get(cable.cableSize.trim().toLowerCase()) || 0;
                    const mat = getCableMaterial(cable);
                    const typeBadgeColors =
                      cable.category === '3P'
                        ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                        : cable.category === '1P'
                        ? 'bg-sky-50 dark:bg-[#03142e] text-blue-700 dark:text-[#60a5fa] border-blue-400 dark:border-[#60a5fa]/50'
                        : 'bg-indigo-50 dark:bg-[#171538] text-indigo-700 dark:text-[#a5b4fc] border-indigo-400 dark:border-[#818cf8]/50';

                    return (
                      <tr
                        key={cable.id}
                        className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-all duration-150 group"
                      >
                        {/* Index */}
                        <td className="py-0.5 px-2 text-center text-slate-400 dark:text-white/50 font-mono font-medium tabular-nums">
                          {index + 1}
                        </td>

                        {/* Material Badge */}
                        <td className="py-0.5 px-1.5 text-center">
                          <span
                            className={`inline-block px-1.5 py-[1px] leading-tight text-[10px] font-bold border font-mono ${
                              mat === 'ALUMINIUM'
                                ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/50'
                                : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                            }`}
                          >
                            {mat === 'ALUMINIUM' ? 'Al' : 'Cu'}
                          </span>
                        </td>

                        {/* Type Badge */}
                        <td className="py-0.5 px-2 text-center">
                          <span
                            className={`inline-block px-1.5 py-[1px] leading-tight text-[10px] font-bold border font-mono ${typeBadgeColors}`}
                          >
                            {cable.category}
                          </span>
                        </td>

                        {/* Cable Size (Editable String) */}
                        <td className="py-0.5 px-2 font-sans">
                          <input
                            type="text"
                            value={cable.cableSize}
                            onChange={(e) =>
                              handleUpdateCable(cable.id, { cableSize: e.target.value })
                            }
                            className="w-full bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1.5 py-0 text-xs leading-tight text-slate-900 dark:text-white font-semibold focus:outline-none transition-colors"
                            placeholder="e.g. 4C 25.0mm² Cu/XLPE"
                          />
                        </td>

                        {/* Iz Capacity (Editable Number) */}
                        <td className="py-0.5 px-2 text-right">
                          <div className="flex items-center justify-end">
                            <NumericInput
                              step={1}
                              min={1}
                              max={10000}
                              allowDecimals={false}
                              fallbackValue={20}
                              value={cable.maxAmps}
                              onChange={(val) =>
                                handleUpdateCable(cable.id, {
                                  maxAmps: val,
                                })
                              }
                              className="w-14 text-right bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1 py-0 text-xs leading-tight font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none transition-colors"
                              aria-label={`Current Capacity Iz for ${cable.cableSize}`}
                            />
                            <span className="text-slate-500 dark:text-white/50 text-[11px] ml-1 font-mono leading-tight">A</span>
                          </div>
                        </td>

                        {/* Voltage Drop (mV/A/m Voltage Drop Factor - Editable Float) */}
                        <td className="py-0.5 px-2 text-right">
                          <div className="flex items-center justify-end">
                            <NumericInput
                              step={0.001}
                              min={0.001}
                              max={100}
                              allowDecimals={true}
                              fallbackValue={1.0}
                              value={cable.mvPerAmpMeter}
                              onChange={(val) =>
                                handleUpdateCable(cable.id, {
                                  mvPerAmpMeter: val,
                                })
                              }
                              className="w-16 text-right bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1 py-0 text-xs leading-tight font-bold text-amber-700 dark:text-[#ffb800] tabular-nums focus:outline-none transition-colors"
                              aria-label={`Voltage drop factor for ${cable.cableSize}`}
                            />
                            <span className="text-amber-700/80 dark:text-[#ffb800]/75 text-[10px] ml-1 font-mono whitespace-nowrap leading-tight">
                              mV/A/m
                            </span>
                          </div>
                        </td>

                        {/* Installation Method */}
                        <td className="py-0.5 px-2 font-sans">
                          <input
                            type="text"
                            value={cable.installationMethod || ''}
                            onChange={(e) =>
                              handleUpdateCable(cable.id, {
                                installationMethod: e.target.value,
                              })
                            }
                            className="w-full bg-transparent hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-black border-b border-transparent focus:border-amber-600 dark:focus:border-[#ffb800] px-1.5 py-0 text-xs leading-tight text-slate-700 dark:text-white/75 focus:outline-none transition-colors"
                            placeholder="e.g. Perforated Tray Method E"
                          />
                        </td>

                        {/* Referenced By Badge */}
                        <td className="py-0.5 px-1.5 text-center">
                          <button
                            onClick={() => {
                              if (onSwitchSchedule) {
                                onSwitchSchedule('BREAKER', cable.cableSize, cable.category === '1P' ? '1P' : '3P');
                              }
                            }}
                            className={`inline-flex items-center justify-center gap-1 px-2 py-[1px] leading-tight text-[10px] font-mono whitespace-nowrap transition-colors border tabular-nums ${
                              onSwitchSchedule ? 'cursor-pointer' : 'cursor-default'
                            } ${
                              usage > 0
                                ? 'bg-emerald-50 dark:bg-[#032616] text-emerald-700 dark:text-[#34d399] hover:bg-emerald-100 dark:hover:bg-[#34d399]/20 border-emerald-400 dark:border-[#34d399]/50 font-semibold'
                                : 'bg-slate-100 dark:bg-black text-slate-500 dark:text-white/45 hover:text-slate-900 dark:hover:text-white/75 border-slate-300 dark:border-white/20'
                            }`}
                            title={onSwitchSchedule ? `Referenced by ${usage} protective breaker(s). Click to open Breaker Schedule.` : `Referenced by ${usage} protective breaker(s).`}
                          >
                            <span className="whitespace-nowrap">{usage} Breaker{usage === 1 ? '' : 's'}</span>
                            <ArrowRight className="w-2.5 h-2.5 shrink-0" />
                          </button>
                        </td>

                        {/* Action */}
                        <td className="py-0.5 px-2 text-center">
                          <button
                            onClick={() => handleDeleteCable(cable.id, cable.cableSize)}
                            disabled={filteredCables.length <= 1}
                            className={`p-0.5 transition-colors ${
                              filteredCables.length <= 1
                                ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                                : 'text-slate-400 dark:text-white/45 hover:text-rose-600 dark:hover:text-[#fb7185] transition-colors cursor-pointer'
                            }`}
                            title="Delete cable specification"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* -------------------------------------------------------- */
            /* VIEW B: BREAKER SCHEDULE TABLE */
            /* -------------------------------------------------------- */
            <div className="flex-1 min-h-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/20 overflow-auto overscroll-contain shadow-xs dark:shadow-none">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-100 dark:bg-[#080c14] text-slate-700 dark:text-white/65 font-mono uppercase tracking-wider border-b border-slate-300 dark:border-white/20 text-[10px]">
                    <th className="py-1.5 px-2 w-10 text-center">#</th>
                    <th className="py-1.5 px-2 w-12 text-center">Mat</th>
                    <th className="py-1.5 px-2 w-14 text-center">System</th>
                    <th className="py-1.5 px-2.5 w-24 text-right">Rating (I<sub>n</sub>)</th>
                    <th className="py-1.5 px-2 w-20 text-center">Type</th>
                    <th className="py-1.5 px-2 w-16 text-center">Poles</th>
                    <th className="py-1.5 px-2.5 min-w-[240px]">Referenced Cable</th>
                    <th className="py-1.5 px-2.5 min-w-[160px] text-center">I<sub>z</sub> Conductor</th>
                    <th className="py-1.5 px-2.5 w-20 text-right font-bold text-amber-700 dark:text-[#ffb800]">mV/A/m</th>
                    <th className="py-1.5 px-2 w-12 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/12 font-mono text-[11px]">
                  {filteredBreakers.map((breaker, index) => {
                    const isOverloaded = breaker.breakerRating > breaker.maxAmps;
                    const ratioText =
                      breaker.maxAmps > 0
                        ? ` (${(breaker.breakerRating / breaker.maxAmps).toFixed(2)})`
                        : '';
                    const mat = getBreakerMaterial(breaker);
                    const systemBadgeColors =
                      breaker.phaseSystem === '3P'
                        ? 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                        : 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#60a5fa] border-sky-400 dark:border-[#60a5fa]/50';

                    return (
                      <tr
                        key={breaker.id}
                        className={`hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors group ${
                          isOverloaded ? 'bg-rose-50/70 dark:bg-[#2a0812]/50' : ''
                        }`}
                      >
                        {/* Index */}
                        <td className="py-0.5 px-2 text-center text-slate-400 dark:text-white/45 font-mono font-medium">
                          {index + 1}
                        </td>

                        {/* Material Badge */}
                        <td className="py-0.5 px-1.5 text-center">
                          <span
                            className={`inline-block px-1.5 py-[1px] leading-tight text-[10px] font-bold border font-mono ${
                              mat === 'ALUMINIUM'
                                ? 'bg-sky-50 dark:bg-[#03142e] text-sky-700 dark:text-[#38bdf8] border-sky-400 dark:border-[#38bdf8]/50'
                                : 'bg-amber-50 dark:bg-[#1a1303] text-amber-800 dark:text-[#ffb800] border-amber-400 dark:border-[#ffb800]/50'
                            }`}
                          >
                            {mat === 'ALUMINIUM' ? 'Al' : 'Cu'}
                          </span>
                        </td>

                        {/* System Badge */}
                        <td className="py-0.5 px-2 text-center">
                          <span
                            className={`inline-block px-1.5 py-[1px] leading-tight text-[10px] font-bold border font-mono ${systemBadgeColors}`}
                          >
                            {breaker.phaseSystem}
                          </span>
                        </td>

                        {/* Breaker Rating In */}
                        <td className="py-0.5 px-2 text-right">
                          <div className="flex items-center justify-end">
                            <NumericInput
                              step={1}
                              min={1}
                              max={10000}
                              allowDecimals={false}
                              fallbackValue={32}
                              value={breaker.breakerRating}
                              onChange={(val) =>
                                handleUpdateBreaker(breaker.id, {
                                  breakerRating: val,
                                })
                              }
                              className={`w-14 text-right bg-slate-50 dark:bg-black/50 hover:bg-white dark:hover:bg-black focus:bg-white dark:focus:bg-black border-b border-slate-300 dark:border-white/15 focus:border-amber-600 dark:focus:border-[#ffb800] px-1 py-0 text-xs leading-tight font-bold tabular-nums focus:outline-none transition-colors ${
                                isOverloaded ? 'text-rose-700 dark:text-[#fb7185]' : 'text-slate-900 dark:text-[#f0f4f8]'
                              }`}
                              aria-label={`Breaker Rating for ${breaker.breakerRating}A`}
                            />
                            <span className="text-slate-500 dark:text-white/55 font-semibold text-[11px] ml-1 font-mono leading-tight">A</span>
                          </div>
                        </td>

                        {/* Breaker Type */}
                        <td className="py-0.5 px-2 text-center">
                          <select
                            value={breaker.breakerType}
                            onChange={(e) =>
                              handleUpdateBreaker(breaker.id, {
                                breakerType: e.target.value as BreakerType,
                              })
                            }
                            className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight border border-slate-300 dark:border-white/20 hover:border-slate-400 dark:hover:border-white/40 py-0 px-1.5 focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] cursor-pointer font-mono font-medium"
                          >
                            <option value="MCB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">MCB</option>
                            <option value="MCCB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">MCCB</option>
                            <option value="ACB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">ACB</option>
                          </select>
                        </td>

                        {/* Poles */}
                        <td className="py-0.5 px-2 text-center">
                          <select
                            value={breaker.poles}
                            onChange={(e) =>
                              handleUpdateBreaker(breaker.id, {
                                poles: parseInt(e.target.value) as 1 | 2 | 3 | 4,
                              })
                            }
                            className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8] text-xs leading-tight border border-slate-300 dark:border-white/20 hover:border-slate-400 dark:hover:border-white/40 py-0 px-1.5 focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] cursor-pointer font-mono text-center font-medium"
                          >
                            <option value="1" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">1P</option>
                            <option value="2" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">2P</option>
                            <option value="3" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">3P</option>
                            <option value="4" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">4P</option>
                          </select>
                        </td>

                        {/* Referenced Cable from Cable Schedule (Dropdown Selector) */}
                        <td className="py-0.5 px-2">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={breaker.cableSize}
                              onChange={(e) =>
                                handleSelectCableForBreaker(breaker.id, e.target.value)
                              }
                              className="w-full bg-white dark:bg-black/70 hover:bg-slate-50 dark:hover:bg-black focus:bg-white dark:focus:bg-black border border-slate-300 dark:border-white/20 focus:border-amber-600 dark:focus:border-[#ffb800] px-1.5 py-0 text-xs leading-tight font-semibold text-slate-900 dark:text-[#f0f4f8] focus:outline-none cursor-pointer truncate transition-colors"
                            >
                              {breaker.phaseSystem === '1P' ? (
                                <>
                                  <optgroup label={`— ${mat === 'ALUMINIUM' ? 'Aluminium' : 'Copper'} 1-Phase Cables —`} className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">
                                    {sortCableDefinitions(
                                      cableDefinitions.filter(
                                        (c) => c.category === '1P' && getCableMaterial(c) === mat
                                      )
                                    ).map((c) => (
                                      <option key={c.id} value={c.cableSize} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                                        {c.cableSize} (Iz: {c.maxAmps}A | {c.mvPerAmpMeter} mV/A/m)
                                      </option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="— Alternate Material Cables —" className="bg-white dark:bg-black text-slate-500 dark:text-white/60">
                                    {sortCableDefinitions(
                                      cableDefinitions.filter(
                                        (c) => c.category === '1P' && getCableMaterial(c) !== mat
                                      )
                                    ).map((c) => (
                                      <option key={c.id} value={c.cableSize} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                                        {c.cableSize} (Iz: {c.maxAmps}A | {c.mvPerAmpMeter} mV/A/m)
                                      </option>
                                    ))}
                                  </optgroup>
                                </>
                              ) : (
                                <>
                                  <optgroup label={`— ${mat === 'ALUMINIUM' ? 'Aluminium' : 'Copper'} 3-Phase Cables —`} className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">
                                    {sortCableDefinitions(
                                      cableDefinitions.filter(
                                        (c) => c.category === '3P' && getCableMaterial(c) === mat
                                      )
                                    ).map((c) => (
                                      <option key={c.id} value={c.cableSize} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                                        {c.cableSize} (Iz: {c.maxAmps}A | {c.mvPerAmpMeter} mV/A/m)
                                      </option>
                                    ))}
                                  </optgroup>
                                  <optgroup label={`— ${mat === 'ALUMINIUM' ? 'Aluminium' : 'Copper'} Busduct Systems —`} className="bg-white dark:bg-black text-indigo-700 dark:text-[#a5b4fc]">
                                    {sortCableDefinitions(
                                      cableDefinitions.filter(
                                        (c) => c.category === 'BUSDUCT' && getCableMaterial(c) === mat
                                      )
                                    ).map((c) => (
                                      <option key={c.id} value={c.cableSize} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                                        {c.cableSize} (Iz: {c.maxAmps}A | {c.mvPerAmpMeter} mV/A/m)
                                      </option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="— Alternate Material Conductors —" className="bg-white dark:bg-black text-slate-500 dark:text-white/60">
                                    {sortCableDefinitions(
                                      cableDefinitions.filter((c) => getCableMaterial(c) !== mat)
                                    ).map((c) => (
                                      <option key={c.id} value={c.cableSize} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                                        {c.cableSize} (Iz: {c.maxAmps}A | {c.mvPerAmpMeter} mV/A/m)
                                      </option>
                                    ))}
                                  </optgroup>
                                </>
                              )}
                              {!cableDefinitions.some(
                                (c) =>
                                  c.cableSize.trim().toLowerCase() ===
                                  breaker.cableSize.trim().toLowerCase()
                              ) && (
                                <option value={breaker.cableSize} className="bg-white dark:bg-black text-amber-700 dark:text-[#ffb800]">
                                  {breaker.cableSize} (Custom / Unregistered)
                                </option>
                              )}
                            </select>

                            {onSwitchSchedule && (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetSubTab: CableCategoryType = breaker.cableSize.toLowerCase().includes('busduct')
                                    ? 'BUSDUCT'
                                    : breaker.phaseSystem === '1P'
                                    ? '1P'
                                    : '3P';
                                  onSwitchSchedule('CABLE', breaker.cableSize, targetSubTab);
                                }}
                                className="p-0.5 text-slate-400 dark:text-white/45 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-slate-200 dark:hover:bg-white/10 shrink-0 cursor-pointer transition-colors"
                                title="Open this conductor in Cable Schedule"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Iz Capacity & Coordination Status (rating on left, checker on right) */}
                        <td className="py-0.5 px-2">
                          <div className="flex items-center justify-between gap-2 leading-tight">
                            <span
                              className={`font-bold text-left shrink-0 tabular-nums ${
                                isOverloaded ? 'text-rose-700 dark:text-[#fb7185]' : 'text-slate-900 dark:text-[#f0f4f8]'
                              }`}
                            >
                              {breaker.maxAmps} A
                            </span>
                            {isOverloaded ? (
                              <span className="text-[9px] leading-tight text-rose-700 dark:text-[#fb7185] bg-rose-50 dark:bg-[#2a0812] border border-rose-400 dark:border-[#fb7185]/50 px-1 py-[1px] font-mono font-bold flex items-center gap-0.5 whitespace-nowrap text-right shrink-0 tabular-nums">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>I<sub>n</sub> &gt; I<sub>z</sub>!{ratioText}</span>
                              </span>
                            ) : (
                              <span className="text-[9px] leading-tight text-emerald-700 dark:text-[#34d399] bg-emerald-50 dark:bg-[#032616] border border-emerald-400 dark:border-[#34d399]/50 px-1 py-[1px] font-mono font-bold whitespace-nowrap text-right shrink-0 tabular-nums">
                                ✓ I<sub>n</sub> ≤ I<sub>z</sub>{ratioText}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* mV/A/m Voltage Drop Factor */}
                        <td className="py-0.5 px-2 text-right font-bold text-amber-700 dark:text-[#ffb800] tabular-nums">
                          {breaker.mvPerAmpMeter !== undefined
                            ? breaker.mvPerAmpMeter
                            : '--'}
                        </td>

                        {/* Action */}
                        <td className="py-0.5 px-2 text-center">
                          <button
                            onClick={() => handleDeleteBreaker(breaker.id)}
                            disabled={breakerSchedule.length <= 1}
                            className={`p-0.5 transition-colors ${
                              breakerSchedule.length <= 1
                                ? 'text-slate-300 dark:text-white/20 cursor-not-allowed'
                                : 'text-slate-400 dark:text-white/45 hover:text-rose-600 dark:hover:text-[#fb7185] transition-colors cursor-pointer'
                            }`}
                            title="Delete breaker rule"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* 4. FOOTER BAR */}
        {/* ======================================================== */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-100 dark:bg-black border-t border-slate-300 dark:border-white/28 flex items-center justify-between flex-wrap gap-2 shrink-0">
          <div className="flex items-center gap-3">
            {saveSuccessMessage ? (
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-[#34d399] bg-emerald-50 dark:bg-[#032616] border border-emerald-400 dark:border-[#34d399]/50 px-3 py-1 font-mono animate-fadeIn">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-[#34d399]" />
                <span className="font-bold">{saveSuccessMessage}</span>
              </div>
            ) : (
              <div className="text-xs text-slate-600 dark:text-white/55 font-mono hidden sm:flex items-center gap-2">
                {mainView === 'CABLE' ? (
                  <span>Library: {cableDefinitions.length} Conductors</span>
                ) : (
                  <span>Library: {breakerSchedule.length} Breakers Configured</span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider font-bold text-slate-700 dark:text-white/80 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-[#0f1623] hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-300 dark:border-white/28 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveAndApply}
              className="px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider font-bold text-black bg-[#ffb800] hover:bg-amber-300 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4 text-black" />
              <span>Save and Apply Changes</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
