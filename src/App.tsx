/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Info, Sun, Moon } from 'lucide-react';
import {
  ElectricalProject,
  DistributionBoard,
  SubDistributionBoard,
  CableBusductBoard,
  MainSwitchBoard,
  MsbDirectLoad,
  VoltageSystem,
} from './types/electrical';
import {
  recalculateAll,
  autoBalanceSubDBDownstreamDBs,
  autoBalanceCableBusductDownstream,
  autoBalanceMsbDownstream,
  getDuplicateFeederName,
} from './utils/electricalCalculations';
import {
  createCommercialOfficeProject,
  createResidentialTowerProject,
  createBuildingManagementProject,
  createBlankProject,
} from './utils/sampleProjects';
import {
  inferBoardFloorLevel,
  normalizeFloorLabel,
  getFloorSortRank,
  buildBuildingFloorScale,
} from './utils/floorLevelUtils';
import { Header } from './components/Header';
import { BoardSidebar, SidebarSelectionTarget } from './components/BoardSidebar';
import { DbView } from './components/DbView';
import { SubDbView } from './components/SubDbView';
import { CableBusductView } from './components/CableBusductView';
import { MsbView } from './components/MsbView';
import { SchematicHierarchyView } from './components/SchematicHierarchyView';
import { FormulaExplainerModal } from './components/FormulaExplainerModal';
import { ReportModal } from './components/ReportModal';
import { CableScheduleModal } from './components/CableScheduleModal';
import { TemplateSelectorModal } from './components/TemplateSelectorModal';
import { EngineeringDisclaimerModal } from './components/EngineeringDisclaimerModal';
import { CableScheduleEntry, CableDefinitionEntry, CableCategoryType, CircuitPreset } from './types/electrical';
import { DEFAULT_VOLTAGE_SYSTEM, DEFAULT_CABLE_SCHEDULE, DEFAULT_CABLE_DEFINITIONS, DEFAULT_CIRCUIT_PRESETS } from './utils/electricalCalculations';

const DISCLAIMER_ACK_STORAGE_KEY = 'elc_engineering_disclaimer_acknowledged_v1';
const THEME_STORAGE_KEY = 'elc_theme_v1';

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota/privacy errors
    }
  }, [theme]);

  const [project, setProject] = useState<ElectricalProject>(() =>
    createBlankProject()
  );

  const [activeTab, setActiveTab] = useState<'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB' | 'SCH'>('DB');
  const [lastLvTab, setLastLvTab] = useState<'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB'>('DB');
  const [selectedDbId, setSelectedDbId] = useState<string>(
    () => project.dbs[0]?.id || 'db-1'
  );
  const [selectedSubDbId, setSelectedSubDbId] = useState<string>(() => project.subDbs[0]?.id || 'sb-1');
  const [selectedCableBusductId, setSelectedCableBusductId] = useState<string>(
    () => project.cableBusducts?.[0]?.id || ''
  );
  const [selectedMsbId, setSelectedMsbId] = useState<string>(
    () => project.msbs?.[0]?.id || project.msb?.id || 'msb-main'
  );
  const [schFocusTarget, setSchFocusTarget] = useState<{
    kind: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB';
    id: string;
    token: number;
  } | null>(null);

  // Preset & modification tracking: Custom activates when user modifies any preset
  const [activePresetId, setActivePresetId] = useState<string>('preset-blank');
  const [isModified, setIsModified] = useState<boolean>(false);

  // Modals state
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isCableScheduleModalOpen, setIsCableScheduleModalOpen] = useState(false);
  const [isBreakerScheduleModalOpen, setIsBreakerScheduleModalOpen] = useState(false);
  const [cableScheduleInitialSearch, setCableScheduleInitialSearch] = useState('');
  const [cableScheduleInitialSubTab, setCableScheduleInitialSubTab] = useState<CableCategoryType | undefined>(undefined);
  const [breakerScheduleInitialSearch, setBreakerScheduleInitialSearch] = useState('');
  const [breakerScheduleInitialSubTab, setBreakerScheduleInitialSubTab] = useState<CableCategoryType | undefined>(undefined);
  const [isDisclaimerModalOpen, setIsDisclaimerModalOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISCLAIMER_ACK_STORAGE_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  const handleCloseDisclaimerModal = () => {
    try {
      localStorage.setItem(DISCLAIMER_ACK_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage quota/privacy errors
    }
    setIsDisclaimerModalOpen(false);
  };

  const projectFloorLevels = useMemo(() => {
    const used: string[] = [...(project.customFloors || [])];
    (project.cableBusducts || []).forEach((cb) => used.push(inferBoardFloorLevel(cb)));
    project.subDbs.forEach((sb) => used.push(inferBoardFloorLevel(sb)));
    project.dbs.forEach((db) => used.push(inferBoardFloorLevel(db)));
    (project.msbDirectLoads || []).forEach((l) => used.push(inferBoardFloorLevel(l)));
    return buildBuildingFloorScale(used, true, {
      removedFloors: project.removedFloors,
      customFloorRanks: project.customFloorRanks,
    });
  }, [
    project.customFloors,
    project.removedFloors,
    project.customFloorRanks,
    project.cableBusducts,
    project.subDbs,
    project.dbs,
    project.msbDirectLoads,
  ]);

  const handleAddFloorLevel = (
    floorLabel: string,
    placement?: { mode: 'AUTO' } | { mode: 'ABOVE' | 'BELOW'; targetFloor: string }
  ) => {
    const norm = normalizeFloorLabel(floorLabel);
    if (!norm) return;

    setIsModified(true);
    setProject((prev) => {
      const prevCustom = prev.customFloors || [];
      const prevRemoved = prev.removedFloors || [];
      const prevRanks = { ...(prev.customFloorRanks || {}) };

      if (placement && placement.mode !== 'AUTO') {
        const targetIdx = projectFloorLevels.indexOf(placement.targetFloor);
        const targetRank = getFloorSortRank(placement.targetFloor, prevRanks);
        if (placement.mode === 'ABOVE') {
          const aboveFloor = targetIdx > 0 ? projectFloorLevels[targetIdx - 1] : undefined;
          const aboveRank = aboveFloor ? getFloorSortRank(aboveFloor, prevRanks) : undefined;
          prevRanks[norm] =
            aboveRank !== undefined ? (targetRank + aboveRank) / 2 : targetRank + 1;
        } else {
          const belowFloor =
            targetIdx >= 0 && targetIdx < projectFloorLevels.length - 1
              ? projectFloorLevels[targetIdx + 1]
              : undefined;
          const belowRank = belowFloor ? getFloorSortRank(belowFloor, prevRanks) : undefined;
          prevRanks[norm] =
            belowRank !== undefined ? (targetRank + belowRank) / 2 : targetRank - 1;
        }
      } else {
        delete prevRanks[norm];
      }

      const nextCustom = prevCustom.includes(norm) ? prevCustom : [...prevCustom, norm];
      const nextRemoved = prevRemoved.filter((f) => normalizeFloorLabel(f) !== norm);

      return {
        ...prev,
        customFloors: nextCustom,
        removedFloors: nextRemoved,
        customFloorRanks: prevRanks,
        lastModified: new Date().toISOString(),
      };
    });
  };

  const handleRemoveFloorLevel = (floorToRemove: string, reassignToFloor?: string) => {
    const norm = normalizeFloorLabel(floorToRemove);
    const remaining = projectFloorLevels.filter((f) => f !== norm);
    if (remaining.length === 0) return;

    const requestedFallback = reassignToFloor ? normalizeFloorLabel(reassignToFloor) : undefined;
    const removedIdx = projectFloorLevels.indexOf(norm);
    const neighborFallback =
      removedIdx >= 0
        ? projectFloorLevels[removedIdx + 1] || projectFloorLevels[removedIdx - 1]
        : undefined;
    const fallbackFloor =
      requestedFallback && remaining.includes(requestedFallback)
        ? requestedFallback
        : remaining.includes('G')
        ? 'G'
        : neighborFallback && remaining.includes(neighborFallback)
        ? neighborFallback
        : remaining[remaining.length - 1];

    let boardsChanged = false;
    const nextDbs = project.dbs.map((db) => {
      if (inferBoardFloorLevel(db) === norm) {
        boardsChanged = true;
        return { ...db, floorLevel: fallbackFloor };
      }
      return db;
    });
    const nextSubDbs = project.subDbs.map((sb) => {
      if (inferBoardFloorLevel(sb) === norm) {
        boardsChanged = true;
        return { ...sb, floorLevel: fallbackFloor };
      }
      return sb;
    });
    const nextCbs = (project.cableBusducts || []).map((cb) => {
      if (inferBoardFloorLevel(cb) === norm) {
        boardsChanged = true;
        return { ...cb, floorLevel: fallbackFloor };
      }
      return cb;
    });
    const nextDirectLoads = (project.msbDirectLoads || []).map((l) => {
      if (inferBoardFloorLevel(l) === norm) {
        boardsChanged = true;
        return { ...l, floorLevel: fallbackFloor };
      }
      return l;
    });

    setIsModified(true);

    if (boardsChanged) {
      const calculated = recalculateAll(
        nextDbs,
        nextSubDbs,
        project.msb,
        nextDirectLoads,
        project.voltageSystem,
        project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
        project.msbs || [project.msb],
        project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
        nextCbs
      );
      const activeMsb =
        calculated.msbs?.find((m) => m.id === selectedMsbId) ||
        calculated.msbs?.[0] ||
        calculated.msb;

      setProject((prev) => {
        const prevCustom = prev.customFloors || [];
        const prevRemoved = prev.removedFloors || [];
        const prevRanks = { ...(prev.customFloorRanks || {}) };
        delete prevRanks[norm];
        return {
          ...prev,
          dbs: calculated.dbs,
          subDbs: calculated.subDbs,
          cableBusducts: calculated.cableBusducts,
          msb: activeMsb,
          msbs: calculated.msbs,
          msbDirectLoads: calculated.directLoads,
          customFloors: prevCustom.filter((f) => normalizeFloorLabel(f) !== norm),
          removedFloors: prevRemoved.includes(norm) ? prevRemoved : [...prevRemoved, norm],
          customFloorRanks: prevRanks,
          lastModified: new Date().toISOString(),
        };
      });
    } else {
      setProject((prev) => {
        const prevCustom = prev.customFloors || [];
        const prevRemoved = prev.removedFloors || [];
        const prevRanks = { ...(prev.customFloorRanks || {}) };
        delete prevRanks[norm];
        return {
          ...prev,
          customFloors: prevCustom.filter((f) => normalizeFloorLabel(f) !== norm),
          removedFloors: prevRemoved.includes(norm) ? prevRemoved : [...prevRemoved, norm],
          customFloorRanks: prevRanks,
          lastModified: new Date().toISOString(),
        };
      });
    }
  };

  // Master update helper that runs recalculateAll with active or customized Sizing Reference & multiple MSBs
  const applyCalculations = (
    dbs: DistributionBoard[],
    subDbs: SubDistributionBoard[],
    msb: MainSwitchBoard,
    directLoads: MsbDirectLoad[],
    voltage: VoltageSystem = DEFAULT_VOLTAGE_SYSTEM,
    schedule: CableScheduleEntry[] = project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
    msbs: MainSwitchBoard[] = project.msbs || [msb],
    overrideSelectedMsbId?: string,
    cableDefs: CableDefinitionEntry[] = project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
    circuitPresets: CircuitPreset[] = project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
    cableBusducts: CableBusductBoard[] = project.cableBusducts || []
  ) => {
    setIsModified(true);
    const activeId = overrideSelectedMsbId ?? selectedMsbId;
    const lockedVoltage = DEFAULT_VOLTAGE_SYSTEM;
    void voltage;
    const calculated = recalculateAll(
      dbs,
      subDbs,
      msb,
      directLoads,
      lockedVoltage,
      schedule,
      msbs,
      cableDefs,
      cableBusducts
    );
    const activeMsb =
      calculated.msbs?.find((m) => m.id === activeId) ||
      calculated.msbs?.[0] ||
      calculated.msb;

    setProject((prev) => ({
      ...prev,
      voltageSystem: lockedVoltage,
      cableSchedule: schedule,
      cableDefinitions: cableDefs,
      circuitPresets: circuitPresets || prev.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      dbs: calculated.dbs,
      subDbs: calculated.subDbs,
      cableBusducts: calculated.cableBusducts,
      msb: activeMsb,
      msbs: calculated.msbs,
      msbDirectLoads: calculated.directLoads,
      lastModified: new Date().toISOString(),
    }));
  };

  // Update Sizing Reference (Breakers & Cables) Globally
  const handleUpdateCableSchedule = (
    newSchedule: CableScheduleEntry[],
    newCableDefinitions?: CableDefinitionEntry[]
  ) => {
    const activeDefs = newCableDefinitions || project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS;
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      newSchedule,
      project.msbs || [project.msb],
      undefined,
      activeDefs
    );
  };

  // Switch Project Template
  const handleSelectPreset = (preset: 'commercial' | 'residential' | 'blank' | 'management') => {
    let newProj: ElectricalProject;
    let presetId = 'preset-blank';
    if (preset === 'commercial') {
      newProj = createCommercialOfficeProject();
      presetId = 'preset-commercial';
    } else if (preset === 'residential') {
      newProj = createResidentialTowerProject();
      presetId = 'preset-residential';
    } else if (preset === 'management') {
      newProj = createBuildingManagementProject();
      presetId = 'preset-building-management';
    } else {
      newProj = createBlankProject();
      presetId = 'preset-blank';
    }
    setProject(newProj);
    setActivePresetId(presetId);
    setIsModified(false);
    setSelectedDbId(newProj.dbs[0]?.id || '');
    setSelectedSubDbId(newProj.subDbs[0]?.id || '');
    setSelectedCableBusductId(newProj.cableBusducts?.[0]?.id || '');
    setSelectedMsbId(newProj.msbs?.[0]?.id || newProj.msb?.id || 'msb-main');
  };

  // Update Circuit Presets Globally and synchronize to all linked circuits
  const handleUpdateCircuitPresets = (newPresets: CircuitPreset[]) => {
    // Propagate changes to all circuits using these presets across all DBs
    const updatedDbs = project.dbs.map((db) => {
      let changed = false;
      const updatedCircuits = db.circuits.map((c) => {
        if (c.presetId) {
          const matched = newPresets.find((p) => p.id === c.presetId);
          if (matched) {
            changed = true;
            return {
              ...c,
              unitWatts: matched.unitWatts,
              powerFactor: matched.powerFactor,
              diversityFactor: matched.diversityFactor,
              category: matched.category || c.category,
            };
          } else {
            // Preset was deleted, unlink circuit to make it custom
            changed = true;
            return {
              ...c,
              presetId: undefined,
            };
          }
        }
        return c;
      });
      return changed ? { ...db, circuits: updatedCircuits } : db;
    });

    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      newPresets
    );
  };

  // Import Project from CSV or External File or Preset Template
  const handleImportProject = (importedProject: ElectricalProject, presetId?: string) => {
    const sanitizedDbs = (importedProject.dbs || []).map((db) => ({
      ...db,
      name: db.name !== undefined && db.name !== null ? String(db.name).trim() : '',
      circuits: (db.circuits || []).map((c) => ({
        ...c,
        quantity:
          typeof c.quantity === 'number' && !isNaN(c.quantity)
            ? Math.max(0, Math.round(c.quantity))
            : c.quantity !== undefined && c.quantity !== null && String(c.quantity).trim() !== '' && !isNaN(Number(c.quantity))
            ? Math.max(0, Math.round(Number(c.quantity)))
            : 1,
      })),
    }));
    const sanitizedSubDbs = (importedProject.subDbs || []).map((sb) => ({
      ...sb,
      name: sb.name !== undefined && sb.name !== null ? String(sb.name).trim() : '',
    }));
    const sanitizedCableBusducts = (importedProject.cableBusducts || []).map((cb) => ({
      ...cb,
      name: cb.name !== undefined && cb.name !== null ? String(cb.name).trim() : '',
    }));
    const rawMsbs = (importedProject.msbs && importedProject.msbs.length > 0
      ? importedProject.msbs
      : importedProject.msb
      ? [importedProject.msb]
      : []
    ).map((m) => ({
      ...m,
      name: m.name !== undefined && m.name !== null ? String(m.name).trim() : '',
    }));
    const rawPrimaryMsb = rawMsbs[0] || {
      ...importedProject.msb,
      name: importedProject.msb?.name !== undefined && importedProject.msb?.name !== null ? String(importedProject.msb.name).trim() : '',
    };

    const sanitizedDirectLoads = (importedProject.msbDirectLoads || []).map((l) => ({
      ...l,
      quantity:
        typeof l.quantity === 'number' && !isNaN(l.quantity)
          ? Math.max(0, Math.round(l.quantity))
          : l.quantity !== undefined && l.quantity !== null && String(l.quantity).trim() !== '' && !isNaN(Number(l.quantity))
          ? Math.max(0, Math.round(Number(l.quantity)))
          : 1,
    }));

    const activeCableSchedule = project.cableSchedule || DEFAULT_CABLE_SCHEDULE;
    const activeCableDefinitions = project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS;

    const calculated = recalculateAll(
      sanitizedDbs,
      sanitizedSubDbs,
      rawPrimaryMsb,
      sanitizedDirectLoads,
      DEFAULT_VOLTAGE_SYSTEM,
      activeCableSchedule,
      rawMsbs,
      activeCableDefinitions,
      sanitizedCableBusducts
    );

    const activeMsb = calculated.msbs?.[0] || calculated.msb;
    const finalProject: ElectricalProject = {
      ...importedProject,
      voltageSystem: DEFAULT_VOLTAGE_SYSTEM,
      cableSchedule: activeCableSchedule,
      cableDefinitions: activeCableDefinitions,
      circuitPresets: importedProject.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      dbs: calculated.dbs,
      subDbs: calculated.subDbs,
      cableBusducts: calculated.cableBusducts,
      msb: activeMsb,
      msbs: calculated.msbs,
      msbDirectLoads: calculated.directLoads,
      lastModified: new Date().toISOString(),
    };

    setProject(finalProject);
    if (presetId && presetId !== 'custom') {
      setActivePresetId(presetId);
      setIsModified(false);
    } else {
      setActivePresetId('custom');
      setIsModified(true);
    }
    setSelectedMsbId(activeMsb.id);
    const firstCb = calculated.cableBusducts.find((c) => c.msbId === activeMsb.id) || calculated.cableBusducts[0];
    setSelectedCableBusductId(firstCb?.id || '');
    const firstSubDb = calculated.subDbs.find((s) => s.msbId === activeMsb.id) || calculated.subDbs[0];
    setSelectedSubDbId(firstSubDb?.id || '');
    const firstDbForSub = calculated.dbs.find((d) => d.subDbId === firstSubDb?.id || d.subDbId === firstCb?.id || d.subDbId === activeMsb.id) || calculated.dbs[0];
    setSelectedDbId(firstDbForSub?.id || calculated.dbs[0]?.id || '');
  };

  // Switch between standalone Cable Schedule and Breaker Schedule windows
  const handleSwitchScheduleModal = (
    target: 'CABLE' | 'BREAKER',
    searchQuery = '',
    subTab?: CableCategoryType
  ) => {
    if (target === 'CABLE') {
      setIsBreakerScheduleModalOpen(false);
      setCableScheduleInitialSearch(searchQuery);
      setCableScheduleInitialSubTab(subTab);
      setIsCableScheduleModalOpen(true);
    } else {
      setIsCableScheduleModalOpen(false);
      setBreakerScheduleInitialSearch(searchQuery);
      setBreakerScheduleInitialSubTab(subTab);
      setIsBreakerScheduleModalOpen(true);
    }
  };

  // Update Project Info (Name, Engineer, etc.)
  const handleUpdateProject = (updatedProject: ElectricalProject) => {
    setProject({
      ...updatedProject,
      voltageSystem: DEFAULT_VOLTAGE_SYSTEM,
    });
    setIsModified(true);
  };

  // Update a DB
  const handleUpdateDb = (updatedDb: DistributionBoard) => {
    const updatedDbs = project.dbs.map((d) => (d.id === updatedDb.id ? updatedDb : d));
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  // Add DB
  // Add DB
  const handleAddDb = () => {
    const newId = `db-${Date.now()}`;
    const existingDbCodes = new Set(project.dbs.map((d) => d.code.toUpperCase()));
    let newCode = `DB-${project.dbs.length + 1}`;
    while (existingDbCodes.has(newCode.toUpperCase())) {
      newCode = getDuplicateFeederName(newCode);
    }
    const defaultFloor = projectFloorLevels.includes('G')
      ? 'G'
      : projectFloorLevels[projectFloorLevels.length - 1] || 'G';
    const newDb: DistributionBoard = {
      id: newId,
      code: newCode,
      name: '', // Left empty for user to write
      location: 'Electrical Riser',
      floorLevel: defaultFloor,
      subDbId: selectedSubDbId || project.subDbs[0]?.id || 'sb-1',
      isThreePhase: true,
      boardDiversityFactor: 1,
      utilizationPercent: 0.7,
      safetyMarginPercent: 0.7,
      circuits: [
        {
          id: `c-init-${Date.now()}`,
          name: 'General Lighting Circuit 1',
          category: 'LIGHTING',
          phase: 'R',
          quantity: 12,
          unitWatts: 45,
          powerFactor: 0.95,
          diversityFactor: 0.85,
          connectedLoadKW: 0,
          connectedLoadKVA: 0,
          maximumDemandKW: 0,
          maximumDemandKVA: 0,
          currentIb: 0,
          recommendedBreaker: {} as any,
          recommendedCable: '',
        },
      ],
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      maximumDemandKW: 0,
      maximumDemandKVA: 0,
      incomerCurrentAmps: 0,
      phaseBalance: {} as any,
      incomerBreaker: {} as any,
      incomerCable: '',
    };
    const updatedDbs = [...project.dbs, newDb];
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
    setSelectedDbId(newId);
  };

  // Delete DB
  const handleDeleteDb = (id: string) => {
    if (project.dbs.length <= 1) return;
    const deletedIdx = project.dbs.findIndex((d) => d.id === id);
    const updatedDbs = project.dbs.filter((d) => d.id !== id);
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
    if (selectedDbId === id) {
      const nextIdx =
        deletedIdx >= 0 ? Math.min(deletedIdx, updatedDbs.length - 1) : 0;
      setSelectedDbId(updatedDbs[nextIdx]?.id || '');
    }
  };

  // Duplicate DB
  const handleDuplicateDb = (db: DistributionBoard) => {
    const newId = `db-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const existingDbCodes = new Set(project.dbs.map((d) => d.code.toUpperCase()));
    let newDbCode = getDuplicateFeederName(db.code);
    while (existingDbCodes.has(newDbCode.toUpperCase())) {
      newDbCode = getDuplicateFeederName(newDbCode);
    }
    const newDb: DistributionBoard = {
      ...db,
      id: newId,
      code: newDbCode,
      name: db.name, // Keep exact same description as original
      circuits: db.circuits.map((c, idx) => ({
        ...c,
        id: `c-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      })),
    };
    const dbIndex = project.dbs.findIndex((d) => d.id === db.id);
    const updatedDbs =
      dbIndex >= 0
        ? [
            ...project.dbs.slice(0, dbIndex + 1),
            newDb,
            ...project.dbs.slice(dbIndex + 1),
          ]
        : [...project.dbs, newDb];

    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
    setSelectedDbId(newId);
  };

  // Reorder DBs globally
  const handleReorderDbs = (reorderedDbs: DistributionBoard[]) => {
    applyCalculations(
      reorderedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  // Reorder Sub-DBs globally
  const handleReorderSubDbs = (reorderedSubDbs: SubDistributionBoard[]) => {
    applyCalculations(
      project.dbs,
      reorderedSubDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  // Update a Sub-DB
  const handleUpdateSubDb = (updatedSubDb: SubDistributionBoard) => {
    const updatedSubDbs = project.subDbs.map((s) =>
      s.id === updatedSubDb.id ? updatedSubDb : s
    );
    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  // Add Sub-DB
  const handleAddSubDb = () => {
    const newId = `sb-${Date.now()}`;
    const existingSubDbCodes = new Set(project.subDbs.map((s) => s.code.toUpperCase()));
    let newCode = `SB-${String(project.subDbs.length + 1).padStart(2, '0')}`;
    while (existingSubDbCodes.has(newCode.toUpperCase())) {
      newCode = getDuplicateFeederName(newCode);
    }
    const defaultFloor = projectFloorLevels.includes('G')
      ? 'G'
      : projectFloorLevels[projectFloorLevels.length - 1] || 'G';
    const newSubDb: SubDistributionBoard = {
      id: newId,
      code: newCode,
      name: '', // Left empty for user to write
      location: 'Sub-Switchroom',
      floorLevel: defaultFloor,
      msbId: selectedMsbId || project.msb.id,
      groupDiversityFactor: 0.9,
      utilizationPercent: 0.8,
      safetyMarginPercent: 0.8,
      connectedDbIds: [],
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      maximumDemandKW: 0,
      maximumDemandKVA: 0,
      incomerCurrentAmps: 0,
      incomerBreaker: {} as any,
      incomerCable: '',
    };
    const updatedSubDbs = [...project.subDbs, newSubDb];
    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads
    );
    setSelectedSubDbId(newId);
  };

  // Duplicate Sub-DB with all content and connected DBs / sub-feeders
  const handleDuplicateSubDb = (subDb: SubDistributionBoard) => {
    const newSubDbId = `sb-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    // Generate unique Sub-DB code
    const existingSubDbCodes = new Set(project.subDbs.map((s) => s.code.toUpperCase()));
    let newSubDbCode = getDuplicateFeederName(subDb.code);
    while (existingSubDbCodes.has(newSubDbCode.toUpperCase())) {
      newSubDbCode = getDuplicateFeederName(newSubDbCode);
    }
    const newSubDbName = subDb.name; // Keep exact same description as original

    // Find all Final DBs connected directly to this Sub-DB
    const connectedDbs = project.dbs.filter((db) => db.subDbId === subDb.id);

    // Track DB codes to prevent any collision across existing and cloned DBs
    const existingDbCodes = new Set(project.dbs.map((d) => d.code.toUpperCase()));

    // Deep clone each connected DB, re-pointing subDbId to newSubDbId and cloning all circuits
    const clonedDbs: DistributionBoard[] = connectedDbs.map((db, idx) => {
      const newDbId = `db-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`;

      let newDbCode = getDuplicateFeederName(db.code);
      while (existingDbCodes.has(newDbCode.toUpperCase())) {
        newDbCode = getDuplicateFeederName(newDbCode);
      }
      existingDbCodes.add(newDbCode.toUpperCase());

      const newDbName = db.name; // Keep exact same description as original

      const clonedCircuits = db.circuits.map((c, cIdx) => ({
        ...c,
        id: `c-${Date.now()}-${idx}-${cIdx}-${Math.random().toString(36).substring(2, 6)}`,
      }));

      return {
        ...db,
        id: newDbId,
        code: newDbCode,
        name: newDbName,
        subDbId: newSubDbId,
        circuits: clonedCircuits,
      };
    });

    const newSubDb: SubDistributionBoard = {
      ...subDb,
      id: newSubDbId,
      code: newSubDbCode,
      name: newSubDbName,
      connectedDbIds: clonedDbs.map((d) => d.id),
    };

    // Insert new Sub-DB immediately following the original Sub-DB
    const subDbIndex = project.subDbs.findIndex((s) => s.id === subDb.id);
    const updatedSubDbs =
      subDbIndex >= 0
        ? [
            ...project.subDbs.slice(0, subDbIndex + 1),
            newSubDb,
            ...project.subDbs.slice(subDbIndex + 1),
          ]
        : [...project.subDbs, newSubDb];

    // Insert cloned DBs immediately following the last connected DB of this Sub-DB (or at end)
    const lastDbIndex = project.dbs.reduce(
      (maxIdx, d, idx) => (d.subDbId === subDb.id ? idx : maxIdx),
      -1
    );
    const updatedDbs =
      lastDbIndex >= 0
        ? [
            ...project.dbs.slice(0, lastDbIndex + 1),
            ...clonedDbs,
            ...project.dbs.slice(lastDbIndex + 1),
          ]
        : [...project.dbs, ...clonedDbs];

    applyCalculations(
      updatedDbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb]
    );

    setSelectedSubDbId(newSubDbId);
    if (clonedDbs.length > 0) {
      setSelectedDbId(clonedDbs[0].id);
    }
  };

  // Delete Sub-DB
  const handleDeleteSubDb = (id: string) => {
    if (project.subDbs.length <= 1) return;
    const deletedIdx = project.subDbs.findIndex((s) => s.id === id);
    const remaining = project.subDbs.filter((s) => s.id !== id);
    const nextIdx =
      deletedIdx >= 0 ? Math.min(deletedIdx, remaining.length - 1) : 0;
    const fallbackSubDbId = remaining[nextIdx].id;
    // Reassign orphaned DBs to fallback Sub-DB
    const updatedDbs = project.dbs.map((db) =>
      db.subDbId === id ? { ...db, subDbId: fallbackSubDbId } : db
    );
    applyCalculations(
      updatedDbs,
      remaining,
      project.msb,
      project.msbDirectLoads
    );
    if (selectedSubDbId === id) {
      setSelectedSubDbId(fallbackSubDbId);
    }
  };

  // Reorder Cable/Busducts globally
  const handleReorderCableBusducts = (reorderedCbs: CableBusductBoard[]) => {
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      reorderedCbs
    );
  };

  // Update a Cable/Busduct
  const handleUpdateCableBusduct = (updatedCb: CableBusductBoard) => {
    const currentCbs = project.cableBusducts || [];
    const updatedCbs = currentCbs.map((c) => (c.id === updatedCb.id ? updatedCb : c));
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );
  };

  // Add Cable/Busduct
  const handleAddCableBusduct = () => {
    const currentCbs = project.cableBusducts || [];
    const newId = `cb-${Date.now()}`;
    const existingCodes = new Set(currentCbs.map((c) => c.code.toUpperCase()));
    let newCode = `BC-${String(currentCbs.length + 1).padStart(2, '0')}`;
    while (existingCodes.has(newCode.toUpperCase())) {
      newCode = getDuplicateFeederName(newCode);
    }
    const defaultFloor = projectFloorLevels.includes('G')
      ? 'G'
      : projectFloorLevels[projectFloorLevels.length - 1] || 'G';
    const newCb: CableBusductBoard = {
      id: newId,
      code: newCode,
      name: '',
      location: 'Main Electrical Riser',
      floorLevel: defaultFloor,
      msbId: selectedMsbId || project.msb.id,
      upstreamSourceType: 'MSB',
      groupDiversityFactor: 0.9,
      utilizationPercent: 0.8,
      safetyMarginPercent: 0.8,
      connectedSubDbIds: [],
      connectedDbIds: [],
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      maximumDemandKW: 0,
      maximumDemandKVA: 0,
      incomerCurrentAmps: 0,
      incomerBreaker: {} as any,
      incomerCable: '',
    };
    const updatedCbs = [...currentCbs, newCb];
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );
    setSelectedCableBusductId(newId);
  };

  // Duplicate Cable/Busduct along with its fed Sub-DBs and DBs
  const handleDuplicateCableBusduct = (cb: CableBusductBoard) => {
    const currentCbs = project.cableBusducts || [];
    const newCbId = `cb-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    const existingCbCodes = new Set(currentCbs.map((c) => c.code.toUpperCase()));
    let newCbCode = getDuplicateFeederName(cb.code);
    while (existingCbCodes.has(newCbCode.toUpperCase())) {
      newCbCode = getDuplicateFeederName(newCbCode);
    }

    const childSubDbs = project.subDbs.filter((s) => s.cableBusductId === cb.id);
    const directChildDbs = project.dbs.filter((d) => d.subDbId === cb.id);

    const existingSubCodes = new Set(project.subDbs.map((s) => s.code.toUpperCase()));
    const existingDbCodes = new Set(project.dbs.map((d) => d.code.toUpperCase()));

    const clonedSubDbs: SubDistributionBoard[] = [];
    const clonedDbs: DistributionBoard[] = [];

    childSubDbs.forEach((sb, sIdx) => {
      const newSubId = `sb-${Date.now()}-${sIdx}-${Math.random().toString(36).substring(2, 7)}`;
      let newSubCode = getDuplicateFeederName(sb.code);
      while (existingSubCodes.has(newSubCode.toUpperCase())) {
        newSubCode = getDuplicateFeederName(newSubCode);
      }
      existingSubCodes.add(newSubCode.toUpperCase());

      const sbDbs = project.dbs.filter((d) => d.subDbId === sb.id);
      const sbClonedDbIds: string[] = [];
      sbDbs.forEach((db, dIdx) => {
        const newDbId = `db-${Date.now()}-${sIdx}-${dIdx}-${Math.random().toString(36).substring(2, 7)}`;
        let newDbCode = getDuplicateFeederName(db.code);
        while (existingDbCodes.has(newDbCode.toUpperCase())) {
          newDbCode = getDuplicateFeederName(newDbCode);
        }
        existingDbCodes.add(newDbCode.toUpperCase());
        sbClonedDbIds.push(newDbId);
        clonedDbs.push({
          ...db,
          id: newDbId,
          code: newDbCode,
          subDbId: newSubId,
          circuits: db.circuits.map((c, cIdx) => ({
            ...c,
            id: `c-${Date.now()}-${sIdx}-${dIdx}-${cIdx}-${Math.random().toString(36).substring(2, 6)}`,
          })),
        });
      });

      clonedSubDbs.push({
        ...sb,
        id: newSubId,
        code: newSubCode,
        cableBusductId: newCbId,
        upstreamSourceType: 'CABLE_BUSDUCT',
        connectedDbIds: sbClonedDbIds,
      });
    });

    const clonedDirectDbIds: string[] = [];
    directChildDbs.forEach((db, dIdx) => {
      const newDbId = `db-${Date.now()}-dir-${dIdx}-${Math.random().toString(36).substring(2, 7)}`;
      let newDbCode = getDuplicateFeederName(db.code);
      while (existingDbCodes.has(newDbCode.toUpperCase())) {
        newDbCode = getDuplicateFeederName(newDbCode);
      }
      existingDbCodes.add(newDbCode.toUpperCase());
      clonedDirectDbIds.push(newDbId);
      clonedDbs.push({
        ...db,
        id: newDbId,
        code: newDbCode,
        subDbId: newCbId,
        circuits: db.circuits.map((c, cIdx) => ({
          ...c,
          id: `c-${Date.now()}-dir-${dIdx}-${cIdx}-${Math.random().toString(36).substring(2, 6)}`,
        })),
      });
    });

    const newCb: CableBusductBoard = {
      ...cb,
      id: newCbId,
      code: newCbCode,
      connectedSubDbIds: clonedSubDbs.map((s) => s.id),
      connectedDbIds: clonedDirectDbIds,
    };

    const cbIdx = currentCbs.findIndex((c) => c.id === cb.id);
    const updatedCbs =
      cbIdx >= 0
        ? [...currentCbs.slice(0, cbIdx + 1), newCb, ...currentCbs.slice(cbIdx + 1)]
        : [...currentCbs, newCb];

    const updatedSubDbs = [...project.subDbs, ...clonedSubDbs];
    const updatedDbs = [...project.dbs, ...clonedDbs];

    applyCalculations(
      updatedDbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );

    setSelectedCableBusductId(newCbId);
  };

  // Delete Cable/Busduct (reassign child Sub-DBs and DBs to parent MSB)
  const handleDeleteCableBusduct = (id: string) => {
    const currentCbs = project.cableBusducts || [];
    const deletedIdx = currentCbs.findIndex((c) => c.id === id);
    const targetCb = currentCbs.find((c) => c.id === id);
    const remainingCbs = currentCbs.filter((c) => c.id !== id);
    const fallbackMsbId = targetCb?.msbId || selectedMsbId || project.msb.id;

    const updatedSubDbs = project.subDbs.map((sb) =>
      sb.cableBusductId === id
        ? {
            ...sb,
            cableBusductId: undefined,
            msbId: fallbackMsbId,
            upstreamSourceType: 'MSB' as const,
          }
        : sb
    );

    const updatedDbs = project.dbs.map((db) =>
      db.subDbId === id ? { ...db, subDbId: fallbackMsbId } : db
    );

    applyCalculations(
      updatedDbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      remainingCbs
    );

    if (selectedCableBusductId === id) {
      const nextIdx =
        deletedIdx >= 0 ? Math.min(deletedIdx, remainingCbs.length - 1) : 0;
      setSelectedCableBusductId(remainingCbs[nextIdx]?.id || '');
    }
  };

  // Convert Sub-DB (Level 2) -> Cable/Busduct (Level 1.5), preserving code, description, parameters, upstream MSB, and downstream DBs
  const handleConvertSubDbToCableBusduct = (subDbId: string) => {
    const targetSubDb = project.subDbs.find((s) => s.id === subDbId);
    if (!targetSubDb) return;

    const currentCbs = project.cableBusducts || [];
    const parentCb = targetSubDb.cableBusductId
      ? currentCbs.find(
          (c) =>
            c.id === targetSubDb.cableBusductId ||
            c.code?.toLowerCase() === targetSubDb.cableBusductId?.toLowerCase()
        )
      : undefined;
    const resolvedMsbId = parentCb?.msbId || targetSubDb.msbId || selectedMsbId || project.msb.id;

    const newCbId = `cb-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const remainingSubDbs = project.subDbs.filter((s) => s.id !== subDbId);
    const remainingSubIds = new Set(remainingSubDbs.map((s) => s.id));
    const existingCbIds = new Set(currentCbs.map((c) => c.id));

    const updatedDbs = project.dbs.map((db) =>
      db.subDbId === targetSubDb.id ||
      (!remainingSubIds.has(db.subDbId) &&
        !existingCbIds.has(db.subDbId) &&
        targetSubDb.code &&
        db.subDbId?.toLowerCase() === targetSubDb.code.toLowerCase())
        ? { ...db, subDbId: newCbId }
        : db
    );

    const connectedDbIds = updatedDbs
      .filter((d) => d.subDbId === newCbId)
      .map((d) => d.id);

    const convertedCb: CableBusductBoard = {
      id: newCbId,
      code: targetSubDb.code,
      name: targetSubDb.name,
      location: targetSubDb.location,
      floorLevel: targetSubDb.floorLevel,
      msbId: resolvedMsbId,
      incomerConductorMaterial: targetSubDb.incomerConductorMaterial,
      groupDiversityFactor: targetSubDb.groupDiversityFactor,
      utilizationPercent: targetSubDb.utilizationPercent,
      safetyMarginPercent: targetSubDb.safetyMarginPercent,
      essentialGenset: targetSubDb.essentialGenset,
      cableLengthMeters: targetSubDb.cableLengthMeters,
      manualIncomerCable: targetSubDb.manualIncomerCable,
      manualIncomerBreakerRating: targetSubDb.manualIncomerBreakerRating,
      voltageDropBasis: targetSubDb.voltageDropBasis,
      upstreamSourceType: 'MSB',
      connectedSubDbIds: [],
      connectedDbIds,
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      maximumDemandKW: 0,
      maximumDemandKVA: 0,
      incomerCurrentAmps: 0,
      incomerBreaker: {} as any,
      incomerCable: '',
    };

    const updatedCbs = [...currentCbs, convertedCb];

    applyCalculations(
      updatedDbs,
      remainingSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );

    setSelectedCableBusductId(newCbId);
    if (selectedSubDbId === subDbId) {
      setSelectedSubDbId(remainingSubDbs[0]?.id || '');
    }
    setActiveTab('CABLE_BUSDUCT');
  };

  // Convert Cable/Busduct (Level 1.5) -> Sub-DB (Level 2), safely detaching any child Sub-DBs to the upstream MSB while keeping connected DBs
  const handleConvertCableBusductToSubDb = (cbId: string) => {
    const currentCbs = project.cableBusducts || [];
    const targetCb = currentCbs.find((c) => c.id === cbId);
    if (!targetCb) return;

    const newSubDbId = `sb-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const remainingCbs = currentCbs.filter((c) => c.id !== cbId);
    const remainingCbIds = new Set(remainingCbs.map((c) => c.id));
    const resolvedMsbId = targetCb.msbId || selectedMsbId || project.msb.id;

    const reassignedSubDbs = project.subDbs.map((sb) =>
      sb.cableBusductId === targetCb.id ||
      (!remainingCbIds.has(sb.cableBusductId || '') &&
        targetCb.code &&
        sb.cableBusductId?.toLowerCase() === targetCb.code.toLowerCase())
        ? {
            ...sb,
            cableBusductId: undefined,
            msbId: resolvedMsbId,
            upstreamSourceType: 'MSB' as const,
          }
        : sb
    );

    const existingSubIds = new Set(reassignedSubDbs.map((s) => s.id));
    const updatedDbs = project.dbs.map((db) =>
      !existingSubIds.has(db.subDbId) &&
      !remainingCbIds.has(db.subDbId) &&
      (db.subDbId === targetCb.id ||
        (targetCb.code && db.subDbId?.toLowerCase() === targetCb.code.toLowerCase()))
        ? { ...db, subDbId: newSubDbId }
        : db
    );

    const connectedDbIds = updatedDbs
      .filter((d) => d.subDbId === newSubDbId)
      .map((d) => d.id);

    const convertedSubDb: SubDistributionBoard = {
      id: newSubDbId,
      code: targetCb.code,
      name: targetCb.name,
      location: targetCb.location,
      floorLevel: targetCb.floorLevel,
      msbId: resolvedMsbId,
      cableBusductId: undefined,
      upstreamSourceType: 'MSB',
      incomerConductorMaterial: targetCb.incomerConductorMaterial,
      groupDiversityFactor: targetCb.groupDiversityFactor,
      utilizationPercent: targetCb.utilizationPercent,
      safetyMarginPercent: targetCb.safetyMarginPercent,
      essentialGenset: targetCb.essentialGenset,
      cableLengthMeters: targetCb.cableLengthMeters,
      manualIncomerCable: targetCb.manualIncomerCable,
      manualIncomerBreakerRating: targetCb.manualIncomerBreakerRating,
      voltageDropBasis: targetCb.voltageDropBasis,
      connectedDbIds,
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      maximumDemandKW: 0,
      maximumDemandKVA: 0,
      incomerCurrentAmps: 0,
      incomerBreaker: {} as any,
      incomerCable: '',
    };

    const updatedSubDbs = [...reassignedSubDbs, convertedSubDb];

    applyCalculations(
      updatedDbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      remainingCbs
    );

    setSelectedSubDbId(newSubDbId);
    if (selectedCableBusductId === cbId) {
      setSelectedCableBusductId(remainingCbs[0]?.id || '');
    }
    setActiveTab('SUBDB');
  };

  // Run Auto-Balance at Cable/Busduct level across downstream Sub-DBs and DBs
  const handleAutoBalanceCableBusduct = (
    cbId: string,
    priorityOrder?: ('R' | 'Y' | 'B')[],
    cycleIndex?: number
  ) => {
    const updatedDbs = autoBalanceCableBusductDownstream(
      cbId,
      project.dbs,
      project.subDbs,
      project.voltageSystem,
      priorityOrder,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      cycleIndex
    );
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  // Run Auto-Balance at Sub-DB level across downstream DBs
  const handleAutoBalanceSubDb = (
    subDbId: string,
    priorityOrder?: ('R' | 'Y' | 'B')[],
    cycleIndex?: number
  ) => {
    const updatedDbs = autoBalanceSubDBDownstreamDBs(
      subDbId,
      project.dbs,
      project.voltageSystem,
      priorityOrder,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      cycleIndex
    );
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  // Run Auto-Balance at MSB level across all downstream Cable/Busducts, Sub-DBs and DBs
  const handleAutoBalanceMsb = (
    priorityOrder?: ('R' | 'Y' | 'B')[],
    cycleIndex?: number
  ) => {
    const currentMsb =
      project.msbs?.find((m) => m.id === selectedMsbId) ||
      project.msb;
    const updatedDbs = autoBalanceMsbDownstream(
      project.dbs,
      project.subDbs,
      project.voltageSystem,
      priorityOrder,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      selectedMsbId,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      cycleIndex,
      project.msbDirectLoads || [],
      currentMsb?.overallBuildingDiversityFactor || 1.0,
      project.cableBusducts || []
    );
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb]
    );
  };

  // Update MSB
  const handleUpdateMsb = (updatedMsb: MainSwitchBoard) => {
    const currentMsbs = project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
    const updatedMsbs = currentMsbs.map((m) => (m.id === updatedMsb.id ? updatedMsb : m));
    applyCalculations(
      project.dbs,
      project.subDbs,
      updatedMsb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      updatedMsbs,
      updatedMsb.id
    );
  };

  // Add MSB
  const handleAddMsb = () => {
    const currentMsbs = project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
    const newId = `msb-${Date.now()}`;
    const existingMsbCodes = new Set(currentMsbs.map((m) => m.code.toUpperCase()));
    let newCode = `MSB-${String(currentMsbs.length + 1).padStart(2, '0')}`;
    while (existingMsbCodes.has(newCode.toUpperCase())) {
      newCode = getDuplicateFeederName(newCode);
    }
    const newMsb: MainSwitchBoard = {
      id: newId,
      code: newCode,
      name: '', // Left empty for user to write
      location: 'Main Substation / LV Switchroom',
      overallBuildingDiversityFactor: 0.80,
      targetPowerFactor: 0.99,
      txUtilizationPercent: 0.75,
      utilizationPercent: 0.75,
      safetyMarginPercent: 0.75,
      generatorSizingScope: 'FIRE_LIFT_SAFETY_AND_ESSENTIAL',
      vRated: 525,
      vSupply: 420,
      capacitorStepsCount: 12,
      initialPowerFactor: 0.80,
      connectedLoadKW: 0,
      connectedLoadKVA: 0,
      summedSubDbDemandKW: 0,
      summedSubDbDemandKVA: 0,
      summedMajorLoadsDemandKW: 0,
      summedMajorLoadsDemandKVA: 0,
      essentialLoadsDemandKW: 0,
      essentialLoadsDemandKVA: 0,
      totalPlantMaximumDemandKW: 0,
      totalPlantMaximumDemandKVA: 0,
      totalPlantCurrentAmps: 0,
      mainIncomerBreaker: {} as any,
      transformerSizing: {} as any,
      generatorSizing: {} as any,
      capacitorBankSizing: {} as any,
    };
    const updatedMsbs = [...currentMsbs, newMsb];
    setSelectedMsbId(newId);
    applyCalculations(
      project.dbs,
      project.subDbs,
      newMsb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      updatedMsbs,
      newId
    );
  };

  // Duplicate MSB
  const handleDuplicateMsb = (sourceMsb: MainSwitchBoard) => {
    const currentMsbs = project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
    const newId = `msb-${Date.now()}`;
    const existingMsbCodes = new Set(currentMsbs.map((m) => m.code.toUpperCase()));
    let newCode = getDuplicateFeederName(sourceMsb.code);
    while (existingMsbCodes.has(newCode.toUpperCase())) {
      newCode = getDuplicateFeederName(newCode);
    }
    const duplicated: MainSwitchBoard = {
      ...sourceMsb,
      id: newId,
      code: newCode,
      name: sourceMsb.name, // Keep exact same description as original
    };
    const updatedMsbs = [...currentMsbs, duplicated];
    setSelectedMsbId(newId);
    applyCalculations(
      project.dbs,
      project.subDbs,
      duplicated,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      updatedMsbs,
      newId
    );
  };

  // Delete MSB
  const handleDeleteMsb = (id: string, preferredNextMsbId?: string) => {
    const currentMsbs = project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
    if (currentMsbs.length <= 1) return;
    const deletedIdx = currentMsbs.findIndex((m) => m.id === id);
    const remaining = currentMsbs.filter((m) => m.id !== id);
    const nextIdx =
      deletedIdx >= 0 ? Math.min(deletedIdx, remaining.length - 1) : 0;
    const fallbackMsbId =
      preferredNextMsbId && remaining.some((m) => m.id === preferredNextMsbId)
        ? preferredNextMsbId
        : remaining[nextIdx].id;
    // Reassign orphaned Cable/Busducts to fallback MSB
    const updatedCbs = (project.cableBusducts || []).map((cb) =>
      cb.msbId === id ? { ...cb, msbId: fallbackMsbId } : cb
    );
    // Reassign orphaned Sub-DBs to fallback MSB
    const updatedSubDbs = project.subDbs.map((sb) =>
      sb.msbId === id ? { ...sb, msbId: fallbackMsbId } : sb
    );
    // Reassign orphaned direct DBs to fallback MSB
    const updatedDbs = project.dbs.map((db) =>
      db.subDbId === id ? { ...db, subDbId: fallbackMsbId } : db
    );
    const targetId = selectedMsbId === id ? fallbackMsbId : selectedMsbId;
    setSelectedMsbId(targetId);
    applyCalculations(
      updatedDbs,
      updatedSubDbs,
      remaining[0],
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      remaining,
      targetId,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );
  };

  // Update MSB Direct Loads
  const handleUpdateDirectLoads = (loads: MsbDirectLoad[]) => {
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      loads
    );
  };

  // Interactive SCH Drag-and-Drop hierarchy handlers
  const handleReassignDbFromSch = (dbId: string, newSubDbId: string, newFloorLevel: string) => {
    const updatedDbs = project.dbs.map((db) =>
      db.id === dbId ? { ...db, subDbId: newSubDbId, floorLevel: newFloorLevel } : db
    );
    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  const handleUpdateSubDbFloorFromSch = (subDbId: string, newFloorLevel: string) => {
    const updatedSubDbs = project.subDbs.map((sb) =>
      sb.id === subDbId ? { ...sb, floorLevel: newFloorLevel } : sb
    );
    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  const handleUpdateCableBusductFloorFromSch = (cbId: string, newFloorLevel: string) => {
    const updatedCbs = (project.cableBusducts || []).map((cb) =>
      cb.id === cbId ? { ...cb, floorLevel: newFloorLevel } : cb
    );
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );
  };

  const handleReassignSubDbMsbFromSch = (subDbId: string, newMsbId: string) => {
    const updatedSubDbs = project.subDbs.map((sb) =>
      sb.id === subDbId
        ? {
            ...sb,
            msbId: newMsbId,
            cableBusductId: undefined,
            upstreamSourceType: 'MSB' as const,
          }
        : sb
    );
    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      newMsbId
    );
  };

  const handleReassignSubDbParentFromSch = (
    subDbId: string,
    newParentId: string,
    targetType: 'MSB' | 'CABLE_BUSDUCT',
    newFloorLevel?: string
  ) => {
    const cbs = project.cableBusducts || [];
    const updatedSubDbs = project.subDbs.map((sb) => {
      if (sb.id !== subDbId) return sb;
      if (targetType === 'CABLE_BUSDUCT') {
        const parentCb = cbs.find((c) => c.id === newParentId);
        return {
          ...sb,
          cableBusductId: newParentId,
          msbId: parentCb?.msbId || sb.msbId,
          upstreamSourceType: 'CABLE_BUSDUCT' as const,
          floorLevel: newFloorLevel ?? sb.floorLevel,
        };
      }
      return {
        ...sb,
        cableBusductId: undefined,
        msbId: newParentId,
        upstreamSourceType: 'MSB' as const,
        floorLevel: newFloorLevel ?? sb.floorLevel,
      };
    });
    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads
    );
  };

  const handleReassignCableBusductMsbFromSch = (cbId: string, newMsbId: string) => {
    const updatedCbs = (project.cableBusducts || []).map((cb) =>
      cb.id === cbId ? { ...cb, msbId: newMsbId } : cb
    );
    applyCalculations(
      project.dbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      newMsbId,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );
  };

  // Sidebar drag-and-drop re-parenting handlers
  const handleReparentDbFromSidebar = (dbId: string, targetParentId: string) => {
    const cbs = project.cableBusducts || [];
    const targetCb = cbs.find((c) => c.id === targetParentId);
    const targetSubDb = project.subDbs.find((s) => s.id === targetParentId);
    if (!targetCb && !targetSubDb) return;

    const updatedDbs = project.dbs.map((db) =>
      db.id === dbId ? { ...db, subDbId: targetParentId } : db
    );

    if (dbId === selectedDbId) {
      if (targetCb) {
        setSelectedMsbId(targetCb.msbId);
        setSelectedCableBusductId(targetCb.id);
      } else if (targetSubDb) {
        const parentCb = targetSubDb.cableBusductId
          ? cbs.find((c) => c.id === targetSubDb.cableBusductId)
          : undefined;
        setSelectedMsbId(parentCb?.msbId || targetSubDb.msbId);
        setSelectedCableBusductId(parentCb?.id || '');
        setSelectedSubDbId(targetSubDb.id);
      }
    }

    applyCalculations(
      updatedDbs,
      project.subDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      undefined,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      cbs
    );
  };

  const handleReparentSubDbFromSidebar = (subDbId: string, targetMsbId: string) => {
    const msbs = project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
    if (!msbs.some((m) => m.id === targetMsbId)) return;

    const updatedSubDbs = project.subDbs.map((sb) =>
      sb.id === subDbId
        ? {
            ...sb,
            msbId: targetMsbId,
            cableBusductId: undefined,
            upstreamSourceType: 'MSB' as const,
          }
        : sb
    );

    if (subDbId === selectedSubDbId) {
      setSelectedMsbId(targetMsbId);
      setSelectedCableBusductId('');
    }

    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      targetMsbId,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      project.cableBusducts || []
    );
  };

  const handleReparentCableBusductFromSidebar = (cbId: string, targetMsbId: string) => {
    const msbs = project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
    if (!msbs.some((m) => m.id === targetMsbId)) return;

    const updatedCbs = (project.cableBusducts || []).map((cb) =>
      cb.id === cbId ? { ...cb, msbId: targetMsbId } : cb
    );
    // Keep child Sub-DBs' msbId aligned with their parent BC
    const updatedSubDbs = project.subDbs.map((sb) =>
      sb.cableBusductId === cbId ? { ...sb, msbId: targetMsbId } : sb
    );

    if (cbId === selectedCableBusductId) {
      setSelectedMsbId(targetMsbId);
    }

    applyCalculations(
      project.dbs,
      updatedSubDbs,
      project.msb,
      project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      targetMsbId,
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      project.circuitPresets || DEFAULT_CIRCUIT_PRESETS,
      updatedCbs
    );
  };

  const handleRestoreHierarchySnapshot = (
    snapshotDbs: DistributionBoard[],
    snapshotSubDbs: SubDistributionBoard[],
    snapshotCableBusducts?: CableBusductBoard[],
    snapshotMeta?: {
      directLoads?: MsbDirectLoad[];
      customFloors?: string[];
      removedFloors?: string[];
      customFloorRanks?: Record<string, number>;
    }
  ) => {
    setIsModified(true);
    const calculated = recalculateAll(
      snapshotDbs,
      snapshotSubDbs,
      project.msb,
      snapshotMeta?.directLoads ?? project.msbDirectLoads,
      project.voltageSystem,
      project.cableSchedule || DEFAULT_CABLE_SCHEDULE,
      project.msbs || [project.msb],
      project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS,
      snapshotCableBusducts ?? project.cableBusducts ?? []
    );
    const activeMsb =
      calculated.msbs?.find((m) => m.id === selectedMsbId) ||
      calculated.msbs?.[0] ||
      calculated.msb;

    setProject((prev) => ({
      ...prev,
      dbs: calculated.dbs,
      subDbs: calculated.subDbs,
      cableBusducts: calculated.cableBusducts,
      msb: activeMsb,
      msbs: calculated.msbs,
      msbDirectLoads: calculated.directLoads,
      customFloors: snapshotMeta?.customFloors ?? prev.customFloors,
      removedFloors: snapshotMeta?.removedFloors ?? prev.removedFloors,
      customFloorRanks: snapshotMeta?.customFloorRanks ?? prev.customFloorRanks,
      lastModified: new Date().toISOString(),
    }));
  };

  // Quick navigation handlers between views
  const handleNavigateToDb = (dbId: string) => {
    setSelectedDbId(dbId);
    setLastLvTab('DB');
    setActiveTab('DB');
  };

  const handleNavigateToSubDb = (subDbId: string) => {
    setSelectedSubDbId(subDbId);
    setLastLvTab('SUBDB');
    setActiveTab('SUBDB');
  };

  const handleNavigateToCableBusduct = (cbId: string) => {
    setSelectedCableBusductId(cbId);
    setLastLvTab('CABLE_BUSDUCT');
    setActiveTab('CABLE_BUSDUCT');
  };

  const handleNavigateToMsb = (msbId?: string) => {
    if (msbId) {
      setSelectedMsbId(msbId);
    }
    setLastLvTab('MSB');
    setActiveTab('MSB');
  };

  const handleTabChange = (
    nextTab: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB' | 'SCH'
  ) => {
    if (nextTab === 'SCH' && activeTab !== 'SCH') {
      const token = Date.now();
      const msbs =
        project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];
      const fallbackMsbId = msbs[0]?.id || project.msb.id;
      const cbs = project.cableBusducts || [];

      if (activeTab === 'DB' && activeDb) {
        let parentMsbId: string | undefined;
        const matchedMsb = msbs.find(
          (m) => m.id === activeDb.subDbId || m.code === activeDb.subDbId
        );
        const matchedSub = project.subDbs.find(
          (s) => s.id === activeDb.subDbId || s.code === activeDb.subDbId
        );
        const matchedCb = cbs.find(
          (c) => c.id === activeDb.subDbId || c.code === activeDb.subDbId
        );

        if (matchedMsb) {
          parentMsbId = matchedMsb.id;
        } else if (matchedCb) {
          parentMsbId = matchedCb.msbId;
        } else if (matchedSub) {
          if (matchedSub.cableBusductId) {
            const parentCb = cbs.find(
              (c) =>
                c.id === matchedSub.cableBusductId ||
                c.code === matchedSub.cableBusductId
            );
            parentMsbId = parentCb?.msbId || matchedSub.msbId;
          } else {
            parentMsbId = matchedSub.msbId;
          }
        }
        setSelectedMsbId(parentMsbId || fallbackMsbId);
        setSchFocusTarget({ kind: 'DB', id: activeDb.id, token });
      } else if (activeTab === 'SUBDB' && activeSubDb) {
        let parentMsbId = activeSubDb.msbId;
        if (activeSubDb.cableBusductId) {
          const parentCb = cbs.find((c) => c.id === activeSubDb.cableBusductId);
          parentMsbId = parentCb?.msbId || parentMsbId;
        }
        setSelectedMsbId(parentMsbId || fallbackMsbId);
        setSchFocusTarget({ kind: 'SUBDB', id: activeSubDb.id, token });
      } else if (activeTab === 'CABLE_BUSDUCT' && activeCableBusduct) {
        setSelectedMsbId(activeCableBusduct.msbId || fallbackMsbId);
        setSchFocusTarget({
          kind: 'CABLE_BUSDUCT',
          id: activeCableBusduct.id,
          token,
        });
      } else if (activeTab === 'MSB' && activeMsb) {
        setSchFocusTarget({ kind: 'MSB', id: activeMsb.id, token });
      } else {
        setSchFocusTarget(null);
      }
    } else if (nextTab !== 'SCH') {
      setSchFocusTarget(null);
    }
    if (
      nextTab === 'MSB' ||
      nextTab === 'CABLE_BUSDUCT' ||
      nextTab === 'SUBDB' ||
      nextTab === 'DB'
    ) {
      setLastLvTab(nextTab);
    }
    setActiveTab(nextTab);
  };

  const msbList =
    project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb];

  const cableBusductList = project.cableBusducts || [];

  const activeMsb =
    msbList.find((m) => m.id === selectedMsbId) ||
    msbList[0] ||
    project.msb;

  const activeCableBusduct =
    cableBusductList.find((c) => c.id === selectedCableBusductId) || cableBusductList[0];

  const activeSubDb =
    project.subDbs.find((s) => s.id === selectedSubDbId) || project.subDbs[0];

  const activeDb =
    project.dbs.find((d) => d.id === selectedDbId) || project.dbs[0];

  const activeEntityLabel =
    activeTab === 'MSB'
      ? 'MSB'
      : activeTab === 'CABLE_BUSDUCT'
      ? 'Branch-Cable'
      : activeTab === 'SUBDB'
      ? 'Sub-DB'
      : 'DB';

  const activeEntityCode =
    activeTab === 'MSB'
      ? activeMsb?.code || ''
      : activeTab === 'CABLE_BUSDUCT'
      ? activeCableBusduct?.code || ''
      : activeTab === 'SUBDB'
      ? activeSubDb?.code || ''
      : activeDb?.code || '';

  const canDeleteActive =
    activeTab === 'MSB'
      ? msbList.length > 1
      : activeTab === 'CABLE_BUSDUCT'
      ? cableBusductList.length > 0
      : activeTab === 'SUBDB'
      ? project.subDbs.length > 1
      : project.dbs.length > 1;

  const handleAddActiveEntity = () => {
    if (activeTab === 'MSB') handleAddMsb();
    else if (activeTab === 'CABLE_BUSDUCT') handleAddCableBusduct();
    else if (activeTab === 'SUBDB') handleAddSubDb();
    else handleAddDb();
  };

  const handleDuplicateActiveEntity = () => {
    if (activeTab === 'MSB' && activeMsb) handleDuplicateMsb(activeMsb);
    else if (activeTab === 'CABLE_BUSDUCT' && activeCableBusduct)
      handleDuplicateCableBusduct(activeCableBusduct);
    else if (activeTab === 'SUBDB' && activeSubDb) handleDuplicateSubDb(activeSubDb);
    else if (activeTab === 'DB' && activeDb) handleDuplicateDb(activeDb);
  };

  const handleDeleteActiveEntity = (nextSelection?: SidebarSelectionTarget) => {
    if (activeTab === 'MSB' && activeMsb) {
      handleDeleteMsb(
        activeMsb.id,
        nextSelection?.kind === 'MSB' ? nextSelection.id : undefined
      );
    } else if (activeTab === 'CABLE_BUSDUCT' && activeCableBusduct) {
      handleDeleteCableBusduct(activeCableBusduct.id);
    } else if (activeTab === 'SUBDB' && activeSubDb) {
      handleDeleteSubDb(activeSubDb.id);
    } else if (activeTab === 'DB' && activeDb) {
      handleDeleteDb(activeDb.id);
    } else {
      return;
    }

    if (nextSelection) {
      if (nextSelection.kind === 'MSB') {
        setSelectedMsbId(nextSelection.id);
        setLastLvTab('MSB');
        setActiveTab('MSB');
      } else if (nextSelection.kind === 'CABLE_BUSDUCT') {
        if (nextSelection.parentMsbId) setSelectedMsbId(nextSelection.parentMsbId);
        setSelectedCableBusductId(nextSelection.id);
        setLastLvTab('CABLE_BUSDUCT');
        setActiveTab('CABLE_BUSDUCT');
      } else if (nextSelection.kind === 'SUBDB') {
        if (nextSelection.parentMsbId) setSelectedMsbId(nextSelection.parentMsbId);
        if (nextSelection.parentCbId) setSelectedCableBusductId(nextSelection.parentCbId);
        setSelectedSubDbId(nextSelection.id);
        setLastLvTab('SUBDB');
        setActiveTab('SUBDB');
      } else if (nextSelection.kind === 'DB') {
        if (nextSelection.parentMsbId) setSelectedMsbId(nextSelection.parentMsbId);
        if (nextSelection.parentCbId) setSelectedCableBusductId(nextSelection.parentCbId);
        if (nextSelection.parentSubDbId) setSelectedSubDbId(nextSelection.parentSubDbId);
        setSelectedDbId(nextSelection.id);
        setLastLvTab('DB');
        setActiveTab('DB');
      }
    }
  };

  return (
    <div className="h-screen overflow-hidden flex flex-col text-slate-900 dark:text-[#f0f4f8] print:h-auto print:min-h-screen print:overflow-visible">
      {/* Top Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        onSelectLvDistribution={() => handleTabChange(lastLvTab)}
        onOpenTemplateModal={() => setIsTemplateModalOpen(true)}
        onOpenFormulaModal={() => setIsFormulaModalOpen(true)}
        onOpenReportModal={() => setIsReportModalOpen(true)}
        onOpenCableScheduleModal={() => {
          setCableScheduleInitialSearch('');
          setCableScheduleInitialSubTab(undefined);
          setIsCableScheduleModalOpen(true);
        }}
        onOpenBreakerScheduleModal={() => {
          setBreakerScheduleInitialSearch('');
          setBreakerScheduleInitialSubTab(undefined);
          setIsBreakerScheduleModalOpen(true);
        }}
        onSelectPreset={handleSelectPreset}
      />

      {/* Main Content Area - Full-Width Desktop Workspace */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden w-full px-3 sm:px-4 lg:px-5 pt-2 sm:pt-2.5 pb-2.5 sm:pb-3 print:overflow-visible">
        {/* Tab View Render */}
        {(activeTab === 'MSB' ||
          activeTab === 'CABLE_BUSDUCT' ||
          activeTab === 'SUBDB' ||
          activeTab === 'DB') && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row-reverse gap-3 lg:items-stretch overflow-y-auto lg:overflow-hidden">
            <div className="lg:flex-1 lg:min-w-0 lg:min-h-0 lg:flex lg:flex-col w-full">
              {activeTab === 'MSB' && (
                <MsbView
                  msb={activeMsb}
                  msbs={msbList}
                  selectedMsbId={selectedMsbId}
                  onAddMsb={handleAddMsb}
                  cableBusducts={cableBusductList}
                  subDbs={project.subDbs}
                  dbs={project.dbs}
                  directLoads={project.msbDirectLoads}
                  onUpdateMsb={handleUpdateMsb}
                  onUpdateDirectLoads={handleUpdateDirectLoads}
                  onNavigateToCableBusduct={handleNavigateToCableBusduct}
                  onNavigateToSubDb={handleNavigateToSubDb}
                  onNavigateToDb={handleNavigateToDb}
                  onDuplicateCableBusduct={handleDuplicateCableBusduct}
                  onDeleteCableBusduct={handleDeleteCableBusduct}
                  onUpdateCableBusduct={handleUpdateCableBusduct}
                  onReorderCableBusducts={handleReorderCableBusducts}
                  onDuplicateSubDb={handleDuplicateSubDb}
                  onDeleteSubDb={handleDeleteSubDb}
                  onDuplicateDb={handleDuplicateDb}
                  onDeleteDb={handleDeleteDb}
                  onUpdateSubDb={handleUpdateSubDb}
                  onUpdateDb={handleUpdateDb}
                  onReorderSubDbs={handleReorderSubDbs}
                  onReorderDbs={handleReorderDbs}
                  onAutoBalanceMsb={handleAutoBalanceMsb}
                  voltageSystem={project.voltageSystem}
                  cableSchedule={project.cableSchedule || DEFAULT_CABLE_SCHEDULE}
                />
              )}

              {activeTab === 'CABLE_BUSDUCT' && (
                <CableBusductView
                  cableBusducts={cableBusductList}
                  subDbs={project.subDbs}
                  dbs={project.dbs}
                  msbs={msbList}
                  selectedCableBusductId={selectedCableBusductId}
                  onUpdateCableBusduct={handleUpdateCableBusduct}
                  onAddCableBusduct={handleAddCableBusduct}
                  onNavigateToSubDb={handleNavigateToSubDb}
                  onNavigateToDb={handleNavigateToDb}
                  onNavigateToMsb={handleNavigateToMsb}
                  onAutoBalanceCableBusduct={handleAutoBalanceCableBusduct}
                  voltageSystem={project.voltageSystem}
                  onUpdateSubDb={handleUpdateSubDb}
                  onDuplicateSubDb={handleDuplicateSubDb}
                  onDeleteSubDb={handleDeleteSubDb}
                  onReorderSubDbs={handleReorderSubDbs}
                  onUpdateDb={handleUpdateDb}
                  onDuplicateDb={handleDuplicateDb}
                  onDeleteDb={handleDeleteDb}
                  onReorderDbs={handleReorderDbs}
                  cableSchedule={project.cableSchedule || DEFAULT_CABLE_SCHEDULE}
                  floorLevels={projectFloorLevels}
                  onConvertToSubDb={handleConvertCableBusductToSubDb}
                />
              )}

              {activeTab === 'SUBDB' && (
                <SubDbView
                  subDbs={project.subDbs}
                  dbs={project.dbs}
                  msbs={msbList}
                  cableBusducts={cableBusductList}
                  selectedSubDbId={selectedSubDbId}
                  onUpdateSubDb={handleUpdateSubDb}
                  onAddSubDb={handleAddSubDb}
                  onNavigateToDb={handleNavigateToDb}
                  onNavigateToMsb={handleNavigateToMsb}
                  onNavigateToCableBusduct={handleNavigateToCableBusduct}
                  onAutoBalanceSubDb={handleAutoBalanceSubDb}
                  voltageSystem={project.voltageSystem}
                  onUpdateDb={handleUpdateDb}
                  onDuplicateDb={handleDuplicateDb}
                  onDeleteDb={handleDeleteDb}
                  onReorderDbs={handleReorderDbs}
                  cableSchedule={project.cableSchedule || DEFAULT_CABLE_SCHEDULE}
                  floorLevels={projectFloorLevels}
                  onConvertToCableBusduct={handleConvertSubDbToCableBusduct}
                />
              )}

              {activeTab === 'DB' && (
                <DbView
                  dbs={project.dbs}
                  subDbs={project.subDbs}
                  cableBusducts={cableBusductList}
                  msb={activeMsb}
                  msbs={msbList}
                  selectedDbId={selectedDbId}
                  onUpdateDb={handleUpdateDb}
                  onAddDb={handleAddDb}
                  voltageSystem={project.voltageSystem}
                  onNavigateToSubDb={handleNavigateToSubDb}
                  onNavigateToCableBusduct={handleNavigateToCableBusduct}
                  onNavigateToMsb={handleNavigateToMsb}
                  circuitPresets={project.circuitPresets || DEFAULT_CIRCUIT_PRESETS}
                  onUpdateCircuitPresets={handleUpdateCircuitPresets}
                  allDbs={project.dbs}
                  cableSchedule={project.cableSchedule || DEFAULT_CABLE_SCHEDULE}
                  floorLevels={projectFloorLevels}
                />
              )}
            </div>

            <BoardSidebar
              activeTab={activeTab}
              msbs={msbList}
              cableBusducts={cableBusductList}
              subDbs={project.subDbs}
              dbs={project.dbs}
              selectedMsbId={activeMsb.id}
              selectedCableBusductId={activeCableBusduct?.id || ''}
              selectedSubDbId={activeSubDb?.id || ''}
              selectedDbId={activeDb?.id || ''}
              onSelectMsb={(id) => {
                setSelectedMsbId(id);
                setLastLvTab('MSB');
                setActiveTab('MSB');
              }}
              onSelectCableBusduct={(id, parentMsbId) => {
                if (parentMsbId) setSelectedMsbId(parentMsbId);
                setSelectedCableBusductId(id);
                setLastLvTab('CABLE_BUSDUCT');
                setActiveTab('CABLE_BUSDUCT');
              }}
              onSelectSubDb={(id, parentMsbId, parentCbId) => {
                if (parentMsbId) setSelectedMsbId(parentMsbId);
                if (parentCbId) setSelectedCableBusductId(parentCbId);
                setSelectedSubDbId(id);
                setLastLvTab('SUBDB');
                setActiveTab('SUBDB');
              }}
              onSelectDb={(id, parentSubDbId, parentMsbId, parentCbId) => {
                if (parentMsbId) setSelectedMsbId(parentMsbId);
                if (parentCbId) setSelectedCableBusductId(parentCbId);
                if (parentSubDbId) setSelectedSubDbId(parentSubDbId);
                setSelectedDbId(id);
                setLastLvTab('DB');
                setActiveTab('DB');
              }}
              onAddActive={handleAddActiveEntity}
              onDuplicateActive={handleDuplicateActiveEntity}
              onDeleteActive={handleDeleteActiveEntity}
              onReparentDb={handleReparentDbFromSidebar}
              onReparentSubDb={handleReparentSubDbFromSidebar}
              onReparentCableBusduct={handleReparentCableBusductFromSidebar}
              canDeleteActive={canDeleteActive}
              activeEntityLabel={activeEntityLabel}
              activeEntityCode={activeEntityCode}
              projectName={project.name}
              projectJobNo={project.jobNo || ''}
              projectDate={project.date || project.dateCreated || new Date().toISOString().split('T')[0]}
              onUpdateProjectMetadata={(patch) => {
                setProject((prev) => ({
                  ...prev,
                  ...patch,
                  lastModified: new Date().toISOString(),
                }));
                setIsModified(true);
              }}
            />
          </div>
        )}

        {activeTab === 'SCH' && (
          <SchematicHierarchyView
            msb={activeMsb}
            msbs={project.msbs && project.msbs.length > 0 ? project.msbs : [project.msb]}
            selectedMsbId={selectedMsbId}
            onSelectMsbId={setSelectedMsbId}
            cableBusducts={cableBusductList}
            subDbs={project.subDbs}
            dbs={project.dbs}
            directLoads={project.msbDirectLoads}
            voltageSystem={project.voltageSystem}
            onReassignDb={handleReassignDbFromSch}
            onUpdateSubDbFloor={handleUpdateSubDbFloorFromSch}
            onUpdateCableBusductFloor={handleUpdateCableBusductFloorFromSch}
            onReassignSubDbMsb={handleReassignSubDbMsbFromSch}
            onReassignSubDbParent={handleReassignSubDbParentFromSch}
            onReassignCableBusductMsb={handleReassignCableBusductMsbFromSch}
            onReorderSubDbs={handleReorderSubDbs}
            onReorderCableBusducts={handleReorderCableBusducts}
            onRestoreSnapshot={handleRestoreHierarchySnapshot}
            onNavigateToDb={handleNavigateToDb}
            onNavigateToSubDb={handleNavigateToSubDb}
            onNavigateToCableBusduct={handleNavigateToCableBusduct}
            onNavigateToMsb={handleNavigateToMsb}
            allFloorLevels={projectFloorLevels}
            customFloors={project.customFloors || []}
            removedFloors={project.removedFloors || []}
            customFloorRanks={project.customFloorRanks || {}}
            onAddFloorLevel={handleAddFloorLevel}
            onRemoveFloorLevel={handleRemoveFloorLevel}
            focusTarget={schFocusTarget}
          />
        )}
      </main>

      {/* Technical Footer */}
      <footer className="shrink-0 bg-white dark:bg-[#0f1623] border-t-2 border-slate-300 dark:border-white/28 py-2 text-[11px] text-slate-600 dark:text-[#f0f4f8]/70 font-mono mt-auto no-print">
        <div className="w-full px-3 sm:px-4 lg:px-5 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
            <button
              type="button"
              onClick={() => setIsDisclaimerModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-amber-700 dark:text-[#ffb800] hover:text-amber-900 dark:hover:text-amber-300 underline decoration-amber-600/45 dark:decoration-[#ffb800]/45 hover:decoration-amber-800 dark:hover:decoration-amber-300 underline-offset-2 transition-colors cursor-pointer whitespace-nowrap font-semibold"
              title="Open Engineering Notice & Disclaimer"
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Disclaimer &amp; Terms</span>
            </button>
            <span aria-hidden="true" className="text-slate-300 dark:text-white/30">|</span>
            <span>IEC 60364 / BS 7671</span>
            <span aria-hidden="true"> · </span>
            <span>{project.voltageSystem.label}</span>
          </div>

          {/* Far-right Theme Switcher (Dark / Light) */}
          <div
            role="group"
            aria-label="Theme mode switcher"
            className="ml-auto inline-flex items-center bg-slate-100 dark:bg-black border border-slate-300 dark:border-white/28 p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              title="Switch to Dark View"
              className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-[#ffb800] text-black'
                  : 'text-slate-600 hover:text-slate-900 dark:text-white/60 dark:hover:text-white'
              }`}
            >
              <Moon className="w-3 h-3" />
              <span>Dark</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              title="Switch to Light View"
              className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-[#ffb800] text-black'
                  : 'text-slate-600 hover:text-slate-900 dark:text-white/60 dark:hover:text-white'
              }`}
            >
              <Sun className="w-3 h-3" />
              <span>Light</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <TemplateSelectorModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        currentProject={project}
        activePresetId={activePresetId}
        isModified={isModified}
        onApplyTemplate={handleImportProject}
      />

      <FormulaExplainerModal
        isOpen={isFormulaModalOpen}
        onClose={() => setIsFormulaModalOpen(false)}
      />

      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        project={project}
        initialMsbId={selectedMsbId}
        onImportProject={handleImportProject}
        onUpdateProject={handleUpdateProject}
      />

      <CableScheduleModal
        mode="CABLE"
        isOpen={isCableScheduleModalOpen}
        onClose={() => setIsCableScheduleModalOpen(false)}
        initialSearchQuery={cableScheduleInitialSearch}
        initialSubTab={cableScheduleInitialSubTab}
        onSwitchSchedule={handleSwitchScheduleModal}
        currentSchedule={project.cableSchedule || DEFAULT_CABLE_SCHEDULE}
        currentCableDefinitions={project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS}
        onApplySchedule={handleUpdateCableSchedule}
      />

      <CableScheduleModal
        mode="BREAKER"
        isOpen={isBreakerScheduleModalOpen}
        onClose={() => setIsBreakerScheduleModalOpen(false)}
        initialSearchQuery={breakerScheduleInitialSearch}
        initialSubTab={breakerScheduleInitialSubTab}
        onSwitchSchedule={handleSwitchScheduleModal}
        currentSchedule={project.cableSchedule || DEFAULT_CABLE_SCHEDULE}
        currentCableDefinitions={project.cableDefinitions || DEFAULT_CABLE_DEFINITIONS}
        onApplySchedule={handleUpdateCableSchedule}
      />

      <EngineeringDisclaimerModal
        isOpen={isDisclaimerModalOpen}
        onClose={handleCloseDisclaimerModal}
      />
    </div>
  );
}
