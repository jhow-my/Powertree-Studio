import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  MainSwitchBoard,
  CableBusductBoard,
  SubDistributionBoard,
  DistributionBoard,
  MsbDirectLoad,
  VoltageSystem,
} from '../types/electrical';
import {
  inferBoardFloorLevel,
  normalizeFloorLabel,
  getFloorSortRank,
  buildBuildingFloorScale,
} from '../utils/floorLevelUtils';
import {
  getDbVoltageDropValidation,
  getSubDbVoltageDropValidation,
  getCableBusductVoltageDropValidation,
} from '../utils/electricalCalculations';
import {
  Plus,
  Undo2,
  CheckCircle2,
  AlertTriangle,
  Building2,
  X,
  Layers,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  ChevronsDownUp,
} from 'lucide-react';

interface SchematicHierarchyViewProps {
  msb: MainSwitchBoard;
  msbs: MainSwitchBoard[];
  selectedMsbId: string;
  onSelectMsbId: (id: string) => void;
  cableBusducts?: CableBusductBoard[];
  subDbs: SubDistributionBoard[];
  dbs: DistributionBoard[];
  directLoads: MsbDirectLoad[];
  voltageSystem: VoltageSystem;
  onReassignDb: (dbId: string, newSubDbId: string, newFloorLevel: string) => void;
  onUpdateSubDbFloor: (subDbId: string, newFloorLevel: string) => void;
  onUpdateCableBusductFloor?: (cbId: string, newFloorLevel: string) => void;
  onReassignSubDbMsb: (subDbId: string, newMsbId: string) => void;
  onReassignSubDbParent?: (
    subDbId: string,
    newParentId: string,
    targetType: 'MSB' | 'CABLE_BUSDUCT',
    newFloorLevel?: string
  ) => void;
  onReassignCableBusductMsb?: (cbId: string, newMsbId: string) => void;
  onReorderSubDbs: (reorderedSubDbs: SubDistributionBoard[]) => void;
  onReorderCableBusducts?: (reorderedCbs: CableBusductBoard[]) => void;
  onRestoreSnapshot?: (
    dbs: DistributionBoard[],
    subDbs: SubDistributionBoard[],
    cableBusducts?: CableBusductBoard[],
    meta?: {
      directLoads?: MsbDirectLoad[];
      customFloors?: string[];
      removedFloors?: string[];
      customFloorRanks?: Record<string, number>;
    }
  ) => void;
  onNavigateToDb: (dbId: string) => void;
  onNavigateToSubDb: (subDbId: string) => void;
  onNavigateToCableBusduct?: (cbId: string) => void;
  onNavigateToMsb: (msbId?: string) => void;
  allFloorLevels?: string[];
  customFloors?: string[];
  removedFloors?: string[];
  customFloorRanks?: Record<string, number>;
  onAddFloorLevel?: (
    floorLabel: string,
    placement?: { mode: 'AUTO' } | { mode: 'ABOVE' | 'BELOW'; targetFloor: string }
  ) => void;
  onRemoveFloorLevel?: (floorToRemove: string, reassignToFloor?: string) => void;
  focusTarget?: {
    kind: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB';
    id: string;
    token: number;
  } | null;
}

type SelectedItem =
  | { kind: 'MSB'; id: string }
  | { kind: 'CABLE_BUSDUCT'; id: string }
  | { kind: 'SUBDB'; id: string }
  | { kind: 'DB'; id: string }
  | { kind: 'DIRECT_LOAD'; id: string };

type DragPayload =
  | { kind: 'DB'; dbId: string; code: string; currentParentId: string; currentFloor: string }
  | { kind: 'SUBDB'; subDbId: string; code: string; currentParentId: string; currentParentType: 'MSB' | 'CABLE_BUSDUCT'; currentFloor: string }
  | { kind: 'CABLE_BUSDUCT'; cbId: string; code: string; currentFloor: string };

const MIN_RISER_COL_WIDTH = 148;
const MAX_RISER_COL_WIDTH = 320;
const MIN_DIRECT_COL_WIDTH = 168;
const MAX_DIRECT_COL_WIDTH = 320;

let cachedMeasureCanvas: HTMLCanvasElement | null = null;

function measureMonoTextWidth(text: string, fontSizePx: number, bold = true): number {
  const safeText = text || '';
  if (typeof document !== 'undefined') {
    if (!cachedMeasureCanvas) {
      cachedMeasureCanvas = document.createElement('canvas');
    }
    const ctx = cachedMeasureCanvas.getContext('2d');
    if (ctx) {
      ctx.font = `${bold ? 700 : 500} ${fontSizePx}px 'Space Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      return ctx.measureText(safeText).width;
    }
  }
  return safeText.length * fontSizePx * 0.64;
}

interface RiserColumnLayout {
  colWidth: number;
  isSwitchboard: boolean;
  sbBoxLeft: number;
  sbBoxWidth: number;
  mainLineX: number;
  teeStartX: number;
  teeWidth: number;
  subBusX: number;
  dbContainerPadLeft: number;
}

export const SchematicHierarchyView: React.FC<SchematicHierarchyViewProps> = ({
  msb,
  msbs,
  onSelectMsbId,
  cableBusducts = [],
  subDbs,
  dbs,
  directLoads,
  voltageSystem,
  onReassignDb,
  onUpdateSubDbFloor,
  onUpdateCableBusductFloor,
  onReassignSubDbMsb,
  onReassignSubDbParent,
  onReassignCableBusductMsb,
  onReorderSubDbs,
  onReorderCableBusducts,
  onRestoreSnapshot,
  onNavigateToDb,
  onNavigateToSubDb,
  onNavigateToCableBusduct,
  onNavigateToMsb,
  allFloorLevels,
  customFloors: externalCustomFloors,
  removedFloors: externalRemovedFloors,
  customFloorRanks: externalCustomFloorRanks,
  onAddFloorLevel,
  onRemoveFloorLevel,
  focusTarget,
}) => {
  const msbList = useMemo(() => (msbs && msbs.length > 0 ? msbs : [msb]), [msbs, msb]);
  const isPrimaryMsb = msb.id === msbList[0]?.id;
  const schematicScrollRef = useRef<HTMLDivElement>(null);

  // View state
  const [selected, setSelected] = useState<SelectedItem>(() =>
    focusTarget ? { kind: focusTarget.kind, id: focusTarget.id } : { kind: 'MSB', id: msb.id }
  );
  const [fillFloorGaps, setFillFloorGaps] = useState(true);
  const [expandedSubDbIds, setExpandedSubDbIds] = useState<Set<string>>(() => {
    const init = new Set<string>();
    if (focusTarget?.kind === 'DB') {
      const targetDb = dbs.find((d) => d.id === focusTarget.id);
      if (targetDb) {
        const parentSub = subDbs.find(
          (sb) => sb.id === targetDb.subDbId || sb.code === targetDb.subDbId
        );
        if (parentSub) init.add(parentSub.id);
      }
    }
    return init;
  });
  const [pendingScrollTarget, setPendingScrollTarget] = useState<{
    kind: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB';
    id: string;
    token: number;
  } | null>(() => focusTarget ?? null);
  const [localCustomFloors, setLocalCustomFloors] = useState<string[]>([]);
  const [localRemovedFloors, setLocalRemovedFloors] = useState<string[]>([]);
  const [localCustomFloorRanks, setLocalCustomFloorRanks] = useState<Record<string, number>>({});
  const customFloors = externalCustomFloors ?? localCustomFloors;
  const removedFloors = externalRemovedFloors ?? localRemovedFloors;
  const customFloorRanks = externalCustomFloorRanks ?? localCustomFloorRanks;

  // Add / Remove Floor Level modal state
  const [isAddLevelModalOpen, setIsAddLevelModalOpen] = useState(false);
  const [newFloorInput, setNewFloorInput] = useState('');
  const [placementMode, setPlacementMode] = useState<'AUTO' | 'ABOVE' | 'BELOW'>('AUTO');
  const [placementTarget, setPlacementTarget] = useState<string>('G');
  const [pendingRemoveFloor, setPendingRemoveFloor] = useState<{
    floor: string;
    affectedBoards: { kind: 'BC' | 'SUB' | 'DB' | 'EQ'; code: string; name?: string }[];
    remainingFloors: string[];
  } | null>(null);
  const [reassignTargetFloor, setReassignTargetFloor] = useState<string>('G');

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<
    {
      dbs: DistributionBoard[];
      subDbs: SubDistributionBoard[];
      cableBusducts: CableBusductBoard[];
      directLoads: MsbDirectLoad[];
      customFloors: string[];
      removedFloors: string[];
      customFloorRanks: Record<string, number>;
      label: string;
    }[]
  >([]);

  // Drag-and-drop state
  const [activeDrag, setActiveDrag] = useState<DragPayload | null>(null);
  const [hoverDropKey, setHoverDropKey] = useState<string | null>(null);

  // Scope Cable/Busducts, Direct Sub-DBs, Direct DBs, and Direct Loads to active MSB
  const linkedCableBusducts = useMemo(
    () =>
      cableBusducts.filter(
        (cb) => cb.msbId === msb.id || cb.msbId === msb.code || (!cb.msbId && isPrimaryMsb)
      ),
    [cableBusducts, msb, isPrimaryMsb]
  );

  const linkedCbIds = useMemo(
    () => new Set(linkedCableBusducts.map((c) => c.id)),
    [linkedCableBusducts]
  );

  // All Sub-DBs under this MSB (both direct and via Cable/Busduct)
  const allMsbSubDbs = useMemo(
    () =>
      subDbs.filter(
        (sb) => sb.msbId === msb.id || sb.msbId === msb.code || (!sb.msbId && isPrimaryMsb)
      ),
    [subDbs, msb, isPrimaryMsb]
  );

  // Only Sub-DBs fed directly from MSB (excludes those fed via a Cable/Busduct)
  const linkedSubDbs = useMemo(
    () =>
      allMsbSubDbs.filter(
        (sb) => !sb.cableBusductId || !linkedCbIds.has(sb.cableBusductId)
      ),
    [allMsbSubDbs, linkedCbIds]
  );

  const directDbs = useMemo(
    () =>
      dbs.filter(
        (db) =>
          db.subDbId === msb.id ||
          db.subDbId === msb.code ||
          (isPrimaryMsb && (db.subDbId === 'MSB' || db.subDbId === 'msb' || db.subDbId === 'msb-main'))
      ),
    [dbs, msb, isPrimaryMsb]
  );

  const linkedDirectLoads = useMemo(
    () =>
      directLoads.filter(
        (l) => l.msbId === msb.id || l.msbId === msb.code || (!l.msbId && isPrimaryMsb)
      ),
    [directLoads, msb, isPrimaryMsb]
  );

  // Map Cable/Busduct id -> child Sub-DBs and direct DBs
  const cbSubDbsMap = useMemo(() => {
    const map = new Map<string, SubDistributionBoard[]>();
    linkedCableBusducts.forEach((cb) => map.set(cb.id, []));
    subDbs.forEach((sb) => {
      if (!sb.cableBusductId) return;
      const parent = linkedCableBusducts.find(
        (cb) => cb.id === sb.cableBusductId || cb.code === sb.cableBusductId
      );
      if (parent) {
        map.get(parent.id)!.push(sb);
      }
    });
    return map;
  }, [linkedCableBusducts, subDbs]);

  const cbDirectDbsMap = useMemo(() => {
    const map = new Map<string, DistributionBoard[]>();
    linkedCableBusducts.forEach((cb) => map.set(cb.id, []));
    dbs.forEach((db) => {
      const parent = linkedCableBusducts.find(
        (cb) => cb.id === db.subDbId || cb.code === db.subDbId
      );
      if (parent) {
        map.get(parent.id)!.push(db);
      }
    });
    return map;
  }, [linkedCableBusducts, dbs]);

  // Map Sub-DB id -> downstream DBs (for ALL Sub-DBs under this MSB)
  const subDbChildrenMap = useMemo(() => {
    const map = new Map<string, DistributionBoard[]>();
    allMsbSubDbs.forEach((sb) => map.set(sb.id, []));
    dbs.forEach((db) => {
      const parent = allMsbSubDbs.find((sb) => sb.id === db.subDbId || sb.code === db.subDbId);
      if (parent) {
        map.get(parent.id)!.push(db);
      }
    });
    return map;
  }, [allMsbSubDbs, dbs]);

  // Sync external focusTarget when navigating from an editor page back to SCH
  useEffect(() => {
    if (!focusTarget) return;
    setSelected({ kind: focusTarget.kind, id: focusTarget.id });
    if (focusTarget.kind === 'DB') {
      const targetDb = dbs.find((d) => d.id === focusTarget.id);
      if (targetDb) {
        const parentSub = allMsbSubDbs.find(
          (sb) => sb.id === targetDb.subDbId || sb.code === targetDb.subDbId
        );
        if (parentSub) {
          setExpandedSubDbIds((prev) => {
            if (prev.has(parentSub.id)) return prev;
            const next = new Set(prev);
            next.add(parentSub.id);
            return next;
          });
        }
      }
    }
    setPendingScrollTarget(focusTarget);
  }, [focusTarget?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smoothly scroll & center the focused board/riser in the SCH scroll container
  useEffect(() => {
    if (!pendingScrollTarget) return;
    const container = schematicScrollRef.current;
    if (!container) return;

    if (pendingScrollTarget.kind === 'DB') {
      const targetDb = dbs.find((d) => d.id === pendingScrollTarget.id);
      const parentSub = targetDb
        ? allMsbSubDbs.find(
            (sb) => sb.id === targetDb.subDbId || sb.code === targetDb.subDbId
          )
        : undefined;
      if (parentSub && !expandedSubDbIds.has(parentSub.id)) {
        return;
      }
    }

    const rafId = requestAnimationFrame(() => {
      const scroller = schematicScrollRef.current;
      if (!scroller) return;

      if (pendingScrollTarget.kind === 'MSB') {
        scroller.scrollTo({
          left: 0,
          top: Math.max(0, scroller.scrollHeight - scroller.clientHeight),
          behavior: 'smooth',
        });
      } else {
        const selector = `[data-sch-focus="${pendingScrollTarget.kind}:${pendingScrollTarget.id}"]`;
        const fallbackSelector = `[data-sch-focus-fallback="${pendingScrollTarget.kind}:${pendingScrollTarget.id}"]`;
        const targetEl =
          scroller.querySelector<HTMLElement>(selector) ||
          scroller.querySelector<HTMLElement>(fallbackSelector);

        if (targetEl) {
          const cRect = scroller.getBoundingClientRect();
          const tRect = targetEl.getBoundingClientRect();
          const stickyLeft = 96;
          const stickyTop = 36;

          const targetCenterX = tRect.left - cRect.left + tRect.width / 2;
          const targetCenterY = tRect.top - cRect.top + tRect.height / 2;
          const usableCenterX =
            stickyLeft + Math.max(0, scroller.clientWidth - stickyLeft) / 2;
          const usableCenterY =
            stickyTop + Math.max(0, scroller.clientHeight - stickyTop) / 2;

          scroller.scrollTo({
            left: Math.max(0, scroller.scrollLeft + (targetCenterX - usableCenterX)),
            top: Math.max(0, scroller.scrollTop + (targetCenterY - usableCenterY)),
            behavior: 'smooth',
          });
        }
      }
      setPendingScrollTarget(null);
    });

    return () => cancelAnimationFrame(rafId);
  }, [pendingScrollTarget, expandedSubDbIds, msb.id, dbs, allMsbSubDbs]);

  // Compute canonical floor assignment for every board in this MSB scope
  const floorByCbId = useMemo(() => {
    const map = new Map<string, string>();
    linkedCableBusducts.forEach((cb) => map.set(cb.id, inferBoardFloorLevel(cb)));
    return map;
  }, [linkedCableBusducts]);

  const floorBySubDbId = useMemo(() => {
    const map = new Map<string, string>();
    allMsbSubDbs.forEach((sb) => map.set(sb.id, inferBoardFloorLevel(sb)));
    return map;
  }, [allMsbSubDbs]);

  const floorByDbId = useMemo(() => {
    const map = new Map<string, string>();
    dbs.forEach((db) => map.set(db.id, inferBoardFloorLevel(db)));
    return map;
  }, [dbs]);

  const floorByLoadId = useMemo(() => {
    const map = new Map<string, string>();
    linkedDirectLoads.forEach((l) => map.set(l.id, inferBoardFloorLevel(l)));
    return map;
  }, [linkedDirectLoads]);

  // Ordered building floors (top-to-bottom: e.g. ROOF, L32..L1, G, B1)
  const buildingFloors = useMemo(() => {
    const used: string[] = [...customFloors];
    linkedCableBusducts.forEach((cb) => used.push(floorByCbId.get(cb.id) || 'G'));
    allMsbSubDbs.forEach((sb) => {
      used.push(floorBySubDbId.get(sb.id) || 'G');
      (subDbChildrenMap.get(sb.id) || []).forEach((db) => used.push(floorByDbId.get(db.id) || 'G'));
    });
    linkedCableBusducts.forEach((cb) => {
      (cbDirectDbsMap.get(cb.id) || []).forEach((db) => used.push(floorByDbId.get(db.id) || 'G'));
    });
    directDbs.forEach((db) => used.push(floorByDbId.get(db.id) || 'G'));
    linkedDirectLoads.forEach((l) => used.push(floorByLoadId.get(l.id) || 'G'));
    return buildBuildingFloorScale(used, fillFloorGaps, {
      removedFloors,
      customFloorRanks,
    });
  }, [
    customFloors,
    removedFloors,
    customFloorRanks,
    linkedCableBusducts,
    allMsbSubDbs,
    subDbChildrenMap,
    cbDirectDbsMap,
    directDbs,
    linkedDirectLoads,
    floorByCbId,
    floorBySubDbId,
    floorByDbId,
    floorByLoadId,
    fillFloorGaps,
  ]);

  const dropdownFloorLevels = useMemo(
    () => (allFloorLevels && allFloorLevels.length > 0 ? allFloorLevels : buildingFloors),
    [allFloorLevels, buildingFloors]
  );

  // Smart quick-add floor suggestions based on current building stack
  const floorQuickSuggestions = useMemo(() => {
    let maxL = 0;
    let maxB = 0;
    dropdownFloorLevels.forEach((f) => {
      const lm = f.match(/^L(\d+)$/);
      if (lm) maxL = Math.max(maxL, parseInt(lm[1], 10));
      const bm = f.match(/^B(\d+)$/);
      if (bm) maxB = Math.max(maxB, parseInt(bm[1], 10));
    });
    const candidates = [
      `L${maxL + 1}`,
      'ROOF',
      'MZ',
      'LG',
      `B${maxB + 1}`,
    ];
    return candidates.filter((c) => !dropdownFloorLevels.includes(c));
  }, [dropdownFloorLevels]);

  // Compute vertical spans for Cable/Busduct columns
  const cbSpanMap = useMemo(() => {
    const floorIdxMap = new Map<string, number>();
    buildingFloors.forEach((flr, idx) => floorIdxMap.set(flr, idx));

    const span = new Map<
      string,
      {
        cbRowIdx: number;
        mainMinRowIdx: number;
        mainMaxRowIdx: number;
      }
    >();
    linkedCableBusducts.forEach((cb) => {
      const cbRowIdx = floorIdxMap.get(floorByCbId.get(cb.id) || 'G') ?? buildingFloors.length - 1;
      const childSubRowIndices = (cbSubDbsMap.get(cb.id) || []).flatMap((sb) => {
        const sbIdx = floorIdxMap.get(floorBySubDbId.get(sb.id) || 'G');
        const dbIndices = expandedSubDbIds.has(sb.id)
          ? (subDbChildrenMap.get(sb.id) || [])
              .map((db) => floorIdxMap.get(floorByDbId.get(db.id) || 'G'))
              .filter((idx): idx is number => idx !== undefined)
          : [];
        return [...(sbIdx !== undefined ? [sbIdx] : []), ...dbIndices];
      });
      const directDbRowIndices = (cbDirectDbsMap.get(cb.id) || [])
        .map((db) => floorIdxMap.get(floorByDbId.get(db.id) || 'G'))
        .filter((idx): idx is number => idx !== undefined);

      const allChildRowIndices = [...childSubRowIndices, ...directDbRowIndices];
      const mainMinRowIdx =
        allChildRowIndices.length > 0 ? Math.min(cbRowIdx, ...allChildRowIndices) : cbRowIdx;
      const mainMaxRowIdx = buildingFloors.length - 1;

      span.set(cb.id, {
        cbRowIdx,
        mainMinRowIdx,
        mainMaxRowIdx,
      });
    });
    return span;
  }, [
    buildingFloors,
    linkedCableBusducts,
    cbSubDbsMap,
    cbDirectDbsMap,
    subDbChildrenMap,
    expandedSubDbIds,
    floorByCbId,
    floorBySubDbId,
    floorByDbId,
  ]);

  // Compute dynamic column layout per Cable/Busduct column
  const cbLayoutMap = useMemo(() => {
    const map = new Map<string, { colWidth: number; mainLineX: number; containerPadLeft: number }>();
    linkedCableBusducts.forEach((cb) => {
      const mainLineX = 38;
      const cardLeft = mainLineX + 20;
      const containerPadLeft = cardLeft - 8;

      const childSubs = cbSubDbsMap.get(cb.id) || [];
      const directChildren = cbDirectDbsMap.get(cb.id) || [];
      const nestedDbs = childSubs
        .filter((sb) => expandedSubDbIds.has(sb.id))
        .flatMap((sb) => subDbChildrenMap.get(sb.id) || []);

      const maxLabelW = [
        ...childSubs.map((sb) => {
          const cnt = (subDbChildrenMap.get(sb.id) || []).length;
          const label = cnt > 0 ? `${sb.code} SUB +${cnt} DBs` : `${sb.code} SUB`;
          return measureMonoTextWidth(label, 10, true) + (cnt > 0 ? 14 : 0);
        }),
        ...nestedDbs.map((db) => measureMonoTextWidth(`${db.code}`, 11, true)),
        ...directChildren.map((db) => measureMonoTextWidth(`${db.code}`, 11, true)),
      ].reduce((mx, w) => Math.max(mx, w), 0);

      // Reserve room on the right side of mainLineX for the single-line vertical BC riser label
      const verticalLabelRequiredW = mainLineX + 24;
      const rawWidth = Math.max(
        MIN_RISER_COL_WIDTH + 16,
        cardLeft + 28 + Math.ceil(maxLabelW) + 12,
        verticalLabelRequiredW
      );
      map.set(cb.id, {
        colWidth: Math.min(MAX_RISER_COL_WIDTH, Math.ceil(rawWidth)),
        mainLineX,
        containerPadLeft,
      });
    });
    return map;
  }, [linkedCableBusducts, cbSubDbsMap, cbDirectDbsMap, subDbChildrenMap, expandedSubDbIds]);

  // For each direct Sub-DB column, compute vertical spans (Switchboard layout)
  const riserSpanMap = useMemo(() => {
    const floorIdxMap = new Map<string, number>();
    buildingFloors.forEach((flr, idx) => floorIdxMap.set(flr, idx));

    const span = new Map<
      string,
      {
        isSwitchboard: boolean;
        subDbRowIdx: number;
        mainMinRowIdx: number;
        mainMaxRowIdx: number;
        subBusMinRowIdx: number | null;
        subBusMaxRowIdx: number | null;
      }
    >();
    linkedSubDbs.forEach((sb) => {
      const sbRowIdx = floorIdxMap.get(floorBySubDbId.get(sb.id) || 'G') ?? buildingFloors.length - 1;
      const isSwitchboard = true;
      const isExpanded = expandedSubDbIds.has(sb.id);
      const childRowIndices = isExpanded
        ? (subDbChildrenMap.get(sb.id) || [])
            .map((db) => floorIdxMap.get(floorByDbId.get(db.id) || 'G'))
            .filter((idx): idx is number => idx !== undefined)
        : [];

      const mainMaxRowIdx = buildingFloors.length - 1;
      const subBusMinRowIdx =
        childRowIndices.length > 0 ? Math.min(sbRowIdx, ...childRowIndices) : null;
      const subBusMaxRowIdx =
        childRowIndices.length > 0 ? Math.max(sbRowIdx, ...childRowIndices) : null;

      span.set(sb.id, {
        isSwitchboard,
        subDbRowIdx: sbRowIdx,
        mainMinRowIdx: sbRowIdx,
        mainMaxRowIdx,
        subBusMinRowIdx,
        subBusMaxRowIdx,
      });
    });
    return span;
  }, [buildingFloors, linkedSubDbs, subDbChildrenMap, expandedSubDbIds, floorBySubDbId, floorByDbId]);

  // Compute dynamic auto-fit width and horizontal CAD coordinates per riser column
  const riserLayoutMap = useMemo(() => {
    const map = new Map<string, RiserColumnLayout>();

    linkedSubDbs.forEach((sb) => {
      const isSwitchboard = true;
      const childDbs = subDbChildrenMap.get(sb.id) || [];
      const isExpanded = expandedSubDbIds.has(sb.id) && childDbs.length > 0;

      const sbBoxLeft = 10;
      const sbCodeW = measureMonoTextWidth(sb.code, 10, true);
      const badgeLabel =
        childDbs.length > 0
          ? isExpanded
            ? `${childDbs.length} DB${childDbs.length > 1 ? 's' : ''}`
            : `+${childDbs.length} DB${childDbs.length > 1 ? 's' : ''}`
          : '';
      const badgeW = badgeLabel ? measureMonoTextWidth(badgeLabel, 9, true) + 18 : 0;
      const sbTextW = Math.max(sbCodeW, badgeW);
      const sbBoxWidth = isSwitchboard
        ? Math.max(68, Math.min(164, Math.ceil(sbTextW) + 18))
        : 0;

      const mainLineX = isSwitchboard
        ? sbBoxLeft + Math.round(sbBoxWidth / 2)
        : 44;

      const teeStartX = sbBoxLeft + sbBoxWidth;
      const teeWidth = 17;
      const subBusX = teeStartX + 16;

      const dbCardLeft = isSwitchboard ? subBusX + 12 : mainLineX + 20;
      const dbContainerPadLeft = dbCardLeft - 8; // cell uses px-2 (8px left padding)

      const maxDbTextW = childDbs.reduce(
        (max, db) => Math.max(max, measureMonoTextWidth(db.code, 11, true)),
        0
      );
      const dbRequiredW =
        childDbs.length > 0
          ? dbCardLeft + 20 + Math.ceil(maxDbTextW) + 12
          : dbCardLeft + 48;

      // Shrink collapsed columns to fit just the Sub-DB box; expand dynamically when revealed
      const rawWidth = isExpanded
        ? Math.max(MIN_RISER_COL_WIDTH, dbRequiredW)
        : Math.max(96, sbBoxLeft + sbBoxWidth + 10);
      const colWidth = Math.min(MAX_RISER_COL_WIDTH, Math.ceil(rawWidth));

      map.set(sb.id, {
        colWidth,
        isSwitchboard,
        sbBoxLeft,
        sbBoxWidth,
        mainLineX,
        teeStartX,
        teeWidth,
        subBusX,
        dbContainerPadLeft,
      });
    });

    return map;
  }, [linkedSubDbs, subDbChildrenMap, expandedSubDbIds]);

  // Dynamic auto-fit width for the Direct MSB Feeders column
  const directColWidth = useMemo(() => {
    const headerW = measureMonoTextWidth('DIRECT MSB FEEDERS', 11, true) + 24;
    const maxDirectDbW = directDbs.reduce(
      (max, db) => Math.max(max, measureMonoTextWidth(db.code, 11, true)),
      0
    );
    const maxDirectLoadW = linkedDirectLoads.reduce(
      (max, l) => Math.max(max, measureMonoTextWidth(l.code || l.name, 11, true)),
      0
    );
    const maxNodeTextW = Math.max(maxDirectDbW, maxDirectLoadW);
    // cell px-2 (8px) + pl-7 (28px) = 36px left offset + 20px card padding/border + 12px right gap
    const nodeRequiredW = maxNodeTextW > 0 ? 36 + 20 + Math.ceil(maxNodeTextW) + 12 : 0;

    return Math.min(
      MAX_DIRECT_COL_WIDTH,
      Math.max(MIN_DIRECT_COL_WIDTH, Math.ceil(headerW), Math.ceil(nodeRequiredW))
    );
  }, [directDbs, linkedDirectLoads]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const pushUndoSnapshot = (label: string) => {
    setUndoStack((prev) => [
      ...prev.slice(-9),
      {
        dbs: JSON.parse(JSON.stringify(dbs)),
        subDbs: JSON.parse(JSON.stringify(subDbs)),
        cableBusducts: JSON.parse(JSON.stringify(cableBusducts)),
        directLoads: JSON.parse(JSON.stringify(directLoads)),
        customFloors: [...customFloors],
        removedFloors: [...removedFloors],
        customFloorRanks: { ...customFloorRanks },
        label,
      },
    ]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || !onRestoreSnapshot) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    onRestoreSnapshot(last.dbs, last.subDbs, last.cableBusducts, {
      directLoads: last.directLoads,
      customFloors: last.customFloors,
      removedFloors: last.removedFloors,
      customFloorRanks: last.customFloorRanks,
    });
    showToast(`Undid: ${last.label}`);
  };

  const openAddLevelModal = (defaultPlacement?: { mode: 'AUTO' | 'ABOVE' | 'BELOW'; target?: string }) => {
    setNewFloorInput('');
    setPlacementMode(defaultPlacement?.mode || 'AUTO');
    setPlacementTarget(defaultPlacement?.target || dropdownFloorLevels[0] || 'G');
    setIsAddLevelModalOpen(true);
  };

  const handleSubmitAddLevel = (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeFloorLabel(newFloorInput);
    if (!norm) return;

    const placement =
      placementMode === 'AUTO'
        ? ({ mode: 'AUTO' } as const)
        : ({ mode: placementMode, targetFloor: placementTarget } as const);

    pushUndoSnapshot(`Add level ${norm}`);
    if (onAddFloorLevel) {
      onAddFloorLevel(norm, placement);
    } else {
      if (!localCustomFloors.includes(norm)) {
        setLocalCustomFloors((prev) => [...prev, norm]);
      }
      setLocalRemovedFloors((prev) => prev.filter((f) => f !== norm));
      if (placement.mode !== 'AUTO') {
        const idx = dropdownFloorLevels.indexOf(placement.targetFloor);
        const tRank = getFloorSortRank(placement.targetFloor, localCustomFloorRanks);
        const adj =
          placement.mode === 'ABOVE'
            ? idx > 0
              ? getFloorSortRank(dropdownFloorLevels[idx - 1], localCustomFloorRanks)
              : undefined
            : idx >= 0 && idx < dropdownFloorLevels.length - 1
            ? getFloorSortRank(dropdownFloorLevels[idx + 1], localCustomFloorRanks)
            : undefined;
        const rank =
          adj !== undefined
            ? (tRank + adj) / 2
            : placement.mode === 'ABOVE'
            ? tRank + 1
            : tRank - 1;
        setLocalCustomFloorRanks((prev) => ({ ...prev, [norm]: rank }));
      }
    }

    setNewFloorInput('');
    setIsAddLevelModalOpen(false);
    showToast(`Added floor level ${norm}`);
  };

  const handleRequestRemoveFloor = (floor: string) => {
    const remaining = dropdownFloorLevels.filter((f) => f !== floor);
    if (remaining.length === 0) return;

    const affectedBoards: { kind: 'BC' | 'SUB' | 'DB' | 'EQ'; code: string; name?: string }[] = [];
    cableBusducts.forEach((cb) => {
      if (inferBoardFloorLevel(cb) === floor) {
        affectedBoards.push({ kind: 'BC', code: cb.code });
      }
    });
    subDbs.forEach((sb) => {
      if (inferBoardFloorLevel(sb) === floor) {
        affectedBoards.push({ kind: 'SUB', code: sb.code });
      }
    });
    dbs.forEach((db) => {
      if (inferBoardFloorLevel(db) === floor) {
        affectedBoards.push({ kind: 'DB', code: db.code });
      }
    });
    directLoads.forEach((l) => {
      if (inferBoardFloorLevel(l) === floor) {
        affectedBoards.push({ kind: 'EQ', code: l.code || l.name, name: l.name });
      }
    });

    const removedIdx = dropdownFloorLevels.indexOf(floor);
    const neighbor =
      removedIdx >= 0
        ? dropdownFloorLevels[removedIdx + 1] || dropdownFloorLevels[removedIdx - 1]
        : undefined;
    const defaultTarget = remaining.includes('G')
      ? 'G'
      : neighbor && remaining.includes(neighbor)
      ? neighbor
      : remaining[remaining.length - 1];

    if (affectedBoards.length === 0) {
      pushUndoSnapshot(`Remove level ${floor}`);
      if (onRemoveFloorLevel) {
        onRemoveFloorLevel(floor, defaultTarget);
      } else {
        setLocalCustomFloors((prev) => prev.filter((f) => f !== floor));
        setLocalRemovedFloors((prev) => (prev.includes(floor) ? prev : [...prev, floor]));
      }
      showToast(`Removed floor level ${floor}`);
      return;
    }

    setReassignTargetFloor(defaultTarget);
    setPendingRemoveFloor({
      floor,
      affectedBoards,
      remainingFloors: remaining,
    });
  };

  const handleConfirmRemoveFloor = () => {
    if (!pendingRemoveFloor) return;
    const { floor, affectedBoards } = pendingRemoveFloor;
    pushUndoSnapshot(`Remove level ${floor} (reassigned ${affectedBoards.length} board${affectedBoards.length > 1 ? 's' : ''} → ${reassignTargetFloor})`);
    if (onRemoveFloorLevel) {
      onRemoveFloorLevel(floor, reassignTargetFloor);
    } else {
      setLocalCustomFloors((prev) => prev.filter((f) => f !== floor));
      setLocalRemovedFloors((prev) => (prev.includes(floor) ? prev : [...prev, floor]));
    }
    setPendingRemoveFloor(null);
    showToast(
      `Removed ${floor} · Reassigned ${affectedBoards.length} board${affectedBoards.length > 1 ? 's' : ''} to ${reassignTargetFloor}`
    );
  };

  // Drag handlers
  const handleDragStartDb = (e: React.DragEvent, db: DistributionBoard) => {
    const currentFloor = floorByDbId.get(db.id) || 'G';
    const payload: DragPayload = {
      kind: 'DB',
      dbId: db.id,
      code: db.code,
      currentParentId: db.subDbId,
      currentFloor,
    };
    setActiveDrag(payload);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', db.id);
  };

  const handleDragStartSubDb = (e: React.DragEvent, sb: SubDistributionBoard) => {
    const currentFloor = floorBySubDbId.get(sb.id) || 'G';
    const payload: DragPayload = {
      kind: 'SUBDB',
      subDbId: sb.id,
      code: sb.code,
      currentParentId: sb.cableBusductId || sb.msbId || msb.id,
      currentParentType: sb.cableBusductId ? 'CABLE_BUSDUCT' : 'MSB',
      currentFloor,
    };
    setActiveDrag(payload);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', sb.id);
  };

  const handleDragStartCb = (e: React.DragEvent, cb: CableBusductBoard) => {
    const currentFloor = floorByCbId.get(cb.id) || 'G';
    const payload: DragPayload = {
      kind: 'CABLE_BUSDUCT',
      cbId: cb.id,
      code: cb.code,
      currentFloor,
    };
    setActiveDrag(payload);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', cb.id);
  };

  const handleDragEnd = () => {
    setActiveDrag(null);
    setHoverDropKey(null);
  };

  const handleDropOnCbCell = (e: React.DragEvent, targetCb: CableBusductBoard, targetFloor: string) => {
    e.preventDefault();
    e.stopPropagation();
    const drag = activeDrag;
    setActiveDrag(null);
    setHoverDropKey(null);
    if (!drag) return;

    if (drag.kind === 'DB') {
      if (drag.currentParentId === targetCb.id && drag.currentFloor === targetFloor) return;
      pushUndoSnapshot(`Move ${drag.code} → ${targetCb.code} @ ${targetFloor}`);
      onReassignDb(drag.dbId, targetCb.id, targetFloor);
      setSelected({ kind: 'DB', id: drag.dbId });
      showToast(`Moved ${drag.code} to ${targetCb.code} (${targetFloor}) · Recalculated upstream loads & ΔV`);
    } else if (drag.kind === 'SUBDB') {
      if (drag.currentParentType === 'CABLE_BUSDUCT' && drag.currentParentId === targetCb.id && drag.currentFloor === targetFloor) return;
      pushUndoSnapshot(`Connect ${drag.code} → ${targetCb.code} @ ${targetFloor}`);
      if (onReassignSubDbParent) {
        onReassignSubDbParent(drag.subDbId, targetCb.id, 'CABLE_BUSDUCT', targetFloor);
      } else {
        onUpdateSubDbFloor(drag.subDbId, targetFloor);
      }
      setSelected({ kind: 'SUBDB', id: drag.subDbId });
      showToast(`Connected ${drag.code} under ${targetCb.code} @ ${targetFloor}`);
    } else if (drag.kind === 'CABLE_BUSDUCT') {
      if (drag.cbId === targetCb.id) {
        if (drag.currentFloor === targetFloor) return;
        pushUndoSnapshot(`Move ${drag.code} → ${targetFloor}`);
        onUpdateCableBusductFloor?.(drag.cbId, targetFloor);
        setSelected({ kind: 'CABLE_BUSDUCT', id: drag.cbId });
        showToast(`Moved ${drag.code} origin to level ${targetFloor}`);
      } else if (onReorderCableBusducts) {
        const draggedIdx = cableBusducts.findIndex((c) => c.id === drag.cbId);
        const targetIdx = cableBusducts.findIndex((c) => c.id === targetCb.id);
        if (draggedIdx >= 0 && targetIdx >= 0 && draggedIdx !== targetIdx) {
          pushUndoSnapshot(`Reorder ${drag.code}`);
          const next = [...cableBusducts];
          const [moved] = next.splice(draggedIdx, 1);
          next.splice(targetIdx, 0, moved);
          onReorderCableBusducts(next);
          showToast(`Reordered Branch-Cable ${drag.code}`);
        }
      }
    }
  };

  const handleDropOnSubDbCell = (e: React.DragEvent, targetSubDb: SubDistributionBoard, targetFloor: string) => {
    e.preventDefault();
    e.stopPropagation();
    const drag = activeDrag;
    setActiveDrag(null);
    setHoverDropKey(null);
    if (!drag) return;

    if (drag.kind === 'DB') {
      if (drag.currentParentId === targetSubDb.id && drag.currentFloor === targetFloor) return;
      pushUndoSnapshot(`Move ${drag.code} → ${targetSubDb.code} @ ${targetFloor}`);
      onReassignDb(drag.dbId, targetSubDb.id, targetFloor);
      setExpandedSubDbIds((prev) => new Set(prev).add(targetSubDb.id));
      setSelected({ kind: 'DB', id: drag.dbId });
      showToast(`Moved ${drag.code} to ${targetSubDb.code} (${targetFloor}) · Recalculated upstream loads & ΔV`);
    } else if (drag.kind === 'SUBDB') {
      if (drag.subDbId === targetSubDb.id) {
        if (drag.currentFloor === targetFloor) return;
        pushUndoSnapshot(`Move ${drag.code} → ${targetFloor}`);
        onUpdateSubDbFloor(drag.subDbId, targetFloor);
        setSelected({ kind: 'SUBDB', id: drag.subDbId });
        showToast(`Moved ${drag.code} origin to level ${targetFloor}`);
      } else {
        // Reorder Sub-DB column position horizontally
        const draggedIdx = subDbs.findIndex((s) => s.id === drag.subDbId);
        const targetIdx = subDbs.findIndex((s) => s.id === targetSubDb.id);
        if (draggedIdx >= 0 && targetIdx >= 0 && draggedIdx !== targetIdx) {
          pushUndoSnapshot(`Reorder ${drag.code}`);
          const next = [...subDbs];
          const [moved] = next.splice(draggedIdx, 1);
          next.splice(targetIdx, 0, moved);
          onReorderSubDbs(next);
          showToast(`Reordered riser ${drag.code} alongside ${targetSubDb.code}`);
        }
      }
    }
  };

  const handleDropOnDirectMsbCell = (e: React.DragEvent, targetFloor: string) => {
    e.preventDefault();
    e.stopPropagation();
    const drag = activeDrag;
    setActiveDrag(null);
    setHoverDropKey(null);
    if (!drag) return;

    if (drag.kind === 'DB') {
      const alreadyDirect =
        drag.currentParentId === msb.id ||
        drag.currentParentId === msb.code ||
        (isPrimaryMsb && (drag.currentParentId === 'MSB' || drag.currentParentId === 'msb' || drag.currentParentId === 'msb-main'));

      if (alreadyDirect && drag.currentFloor === targetFloor) return;
      pushUndoSnapshot(`Connect ${drag.code} directly to ${msb.code} @ ${targetFloor}`);
      onReassignDb(drag.dbId, msb.id, targetFloor);
      setSelected({ kind: 'DB', id: drag.dbId });
      showToast(`Connected ${drag.code} directly to ${msb.code} (${targetFloor}) · Recalculated MSB`);
    } else if (drag.kind === 'SUBDB' && drag.currentParentType === 'CABLE_BUSDUCT') {
      pushUndoSnapshot(`Connect ${drag.code} directly to ${msb.code}`);
      onReassignSubDbParent?.(drag.subDbId, msb.id, 'MSB', targetFloor);
      setSelected({ kind: 'SUBDB', id: drag.subDbId });
      showToast(`Connected ${drag.code} directly to ${msb.code} (${targetFloor})`);
    }
  };

  const handleDropOnMsbHeader = (e: React.DragEvent, targetMsb: MainSwitchBoard) => {
    e.preventDefault();
    e.stopPropagation();
    const drag = activeDrag;
    setActiveDrag(null);
    setHoverDropKey(null);
    if (!drag) return;

    if (drag.kind === 'DB') {
      pushUndoSnapshot(`Connect ${drag.code} directly to ${targetMsb.code}`);
      onReassignDb(drag.dbId, targetMsb.id, drag.currentFloor);
      if (targetMsb.id !== msb.id) onSelectMsbId(targetMsb.id);
      setSelected({ kind: 'DB', id: drag.dbId });
      showToast(`Connected ${drag.code} directly to ${targetMsb.code} (${drag.currentFloor})`);
    } else if (drag.kind === 'SUBDB') {
      if (targetMsb.id === msb.id && drag.currentParentType === 'MSB') return;
      pushUndoSnapshot(`Move ${drag.code} → ${targetMsb.code}`);
      if (onReassignSubDbParent) {
        onReassignSubDbParent(drag.subDbId, targetMsb.id, 'MSB');
      } else {
        onReassignSubDbMsb(drag.subDbId, targetMsb.id);
      }
      onSelectMsbId(targetMsb.id);
      setSelected({ kind: 'SUBDB', id: drag.subDbId });
      showToast(`Reassigned ${drag.code} & downstream DBs to ${targetMsb.code}`);
    } else if (drag.kind === 'CABLE_BUSDUCT') {
      if (targetMsb.id === msb.id) return;
      pushUndoSnapshot(`Move ${drag.code} → ${targetMsb.code}`);
      onReassignCableBusductMsb?.(drag.cbId, targetMsb.id);
      onSelectMsbId(targetMsb.id);
      setSelected({ kind: 'CABLE_BUSDUCT', id: drag.cbId });
      showToast(`Reassigned Branch-Cable ${drag.code} to ${targetMsb.code}`);
    }
  };

  // Resolve details for the Top Inspection Bar
  const inspectedInfo = useMemo(() => {
    if (selected.kind === 'DB') {
      const db = dbs.find((d) => d.id === selected.id);
      if (db) {
        const parentSubDb = subDbs.find((s) => s.id === db.subDbId || s.code === db.subDbId);
        const parentCbDirect = !parentSubDb
          ? cableBusducts.find((c) => c.id === db.subDbId || c.code === db.subDbId)
          : undefined;
        const parentCbViaSub =
          parentSubDb?.cableBusductId
            ? cableBusducts.find(
                (c) => c.id === parentSubDb.cableBusductId || c.code === parentSubDb.cableBusductId
              )
            : undefined;
        const vdCheck = getDbVoltageDropValidation(db, parentSubDb, parentCbDirect || parentCbViaSub);
        const floor = floorByDbId.get(db.id) || 'G';
        return {
          kind: 'DB' as const,
          db,
          parentSubDb,
          parentCbDirect,
          code: db.code,
          floor,
          fedFromId: parentSubDb ? parentSubDb.id : parentCbDirect ? parentCbDirect.id : msb.id,
          fedFromLabel: parentSubDb
            ? `${parentSubDb.code} (Sub-DB)`
            : parentCbDirect
            ? `${parentCbDirect.code} (Branch-Cable)`
            : `${msb.code} (Direct MSB)`,
          kw: db.maximumDemandKW,
          kva: db.maximumDemandKVA,
          amps: db.incomerCurrentAmps,
          breaker: db.incomerBreaker?.description || `${db.incomerBreaker?.rating || 63}A ${db.incomerBreaker?.type || 'MCB'}`,
          cable: db.incomerCable || 'N/A',
          lengthM: db.cableLengthMeters ?? 25,
          vdPct: db.voltageDropPercent ?? 0,
          vdExceeded: vdCheck.status === 'EXCEEDED',
          vdLabel: vdCheck.indicatorLabel,
        };
      }
    }
    if (selected.kind === 'SUBDB') {
      const sb = allMsbSubDbs.find((s) => s.id === selected.id);
      if (sb) {
        const parentCb = sb.cableBusductId
          ? cableBusducts.find((c) => c.id === sb.cableBusductId || c.code === sb.cableBusductId)
          : undefined;
        const vdCheck = getSubDbVoltageDropValidation(sb, parentCb);
        const floor = floorBySubDbId.get(sb.id) || 'G';
        return {
          kind: 'SUBDB' as const,
          sb,
          parentCb,
          code: sb.code,
          floor,
          fedFromId: parentCb ? parentCb.id : msb.id,
          fedFromLabel: parentCb ? `${parentCb.code} (Branch-Cable)` : `${msb.code} (MSB Header)`,
          kw: sb.maximumDemandKW,
          kva: sb.maximumDemandKVA,
          amps: sb.incomerCurrentAmps,
          breaker: sb.incomerBreaker?.description || `${sb.incomerBreaker?.rating || 100}A ${sb.incomerBreaker?.type || 'MCCB'}`,
          cable: sb.incomerCable || 'N/A',
          lengthM: sb.cableLengthMeters ?? 35,
          vdPct: sb.voltageDropPercent ?? 0,
          vdExceeded: vdCheck.status === 'EXCEEDED',
          vdLabel: vdCheck.indicatorLabel,
        };
      }
    }
    if (selected.kind === 'CABLE_BUSDUCT') {
      const cb = linkedCableBusducts.find((c) => c.id === selected.id);
      if (cb) {
        const vdCheck = getCableBusductVoltageDropValidation(cb);
        const floor = floorByCbId.get(cb.id) || 'G';
        return {
          kind: 'CABLE_BUSDUCT' as const,
          cb,
          code: cb.code,
          floor,
          fedFromLabel: `${msb.code} (MSB Header)`,
          kw: cb.maximumDemandKW,
          kva: cb.maximumDemandKVA,
          amps: cb.incomerCurrentAmps,
          breaker: cb.incomerBreaker?.description || `${cb.incomerBreaker?.rating || 100}A ${cb.incomerBreaker?.type || 'MCCB'}`,
          cable: cb.incomerCable || 'N/A',
          lengthM: cb.cableLengthMeters ?? 35,
          vdPct: cb.voltageDropPercent ?? 0,
          vdExceeded: vdCheck.status === 'EXCEEDED',
          vdLabel: vdCheck.indicatorLabel,
        };
      }
    }
    if (selected.kind === 'DIRECT_LOAD') {
      const load = linkedDirectLoads.find((l) => l.id === selected.id);
      if (load) {
        return {
          kind: 'DIRECT_LOAD' as const,
          load,
          code: load.code || 'EQ',
          name: load.name,
          floor: floorByLoadId.get(load.id) || 'G',
          fedFromLabel: `${msb.code} (Direct Equipment)`,
          kw: load.maximumDemandKW,
          kva: load.maximumDemandKVA,
          amps: load.currentIb,
          breaker: load.recommendedBreaker?.description || `${load.recommendedBreaker?.rating || 100}A`,
          cable: load.recommendedCable || 'N/A',
          lengthM: 35,
          vdPct: 0,
          vdExceeded: false,
          vdLabel: 'Direct',
        };
      }
    }
    return {
      kind: 'MSB' as const,
      code: msb.code,
      floor: 'SWITCHROOM',
      fedFromLabel: `Transformer ${msb.transformerSizing?.recommendedKVA || 0}kVA / Genset ${msb.generatorSizing?.recommendedPrimeKVA || 0}kVA`,
      kw: msb.totalPlantMaximumDemandKW,
      kva: msb.totalPlantMaximumDemandKVA,
      amps: msb.totalPlantCurrentAmps,
      breaker: msb.mainIncomerBreaker?.description || `${msb.mainIncomerBreaker?.rating || 1600}A ACB`,
      cable: msb.busbarSizing?.formattedDescription || 'Tinned Copper Busbar',
      lengthM: 0,
      vdPct: 0,
      vdExceeded: false,
      vdLabel: `${voltageSystem.Vll}V`,
    };
  }, [
    selected,
    dbs,
    subDbs,
    cableBusducts,
    allMsbSubDbs,
    linkedCableBusducts,
    linkedDirectLoads,
    msb,
    floorByDbId,
    floorBySubDbId,
    floorByCbId,
    floorByLoadId,
    voltageSystem.Vll,
  ]);

  const getRiserAccent = (ess?: string, isBusduct = false, isCableBusductTier = false) => {
    if (ess === 'FIRE_LIFT_SAFETY') {
      return {
        line: 'bg-rose-600 dark:bg-[#fb7185]',
        border: 'border-rose-500 dark:border-[#fb7185]',
        headerBg: 'bg-rose-50 dark:bg-[#2a0812]',
        text: 'text-rose-700 dark:text-[#fb7185]',
        badge: 'FIRE',
        isBusduct,
      };
    }
    if (ess === 'ESSENTIAL') {
      return {
        line: 'bg-emerald-600 dark:bg-[#34d399]',
        border: 'border-emerald-500 dark:border-[#34d399]',
        headerBg: 'bg-emerald-50 dark:bg-[#032616]',
        text: 'text-emerald-700 dark:text-[#34d399]',
        badge: 'ESS',
        isBusduct,
      };
    }
    if (isCableBusductTier) {
      return {
        line: 'bg-indigo-600 dark:bg-[#818cf8]',
        border: 'border-indigo-500 dark:border-[#818cf8]',
        headerBg: 'bg-indigo-50 dark:bg-[#171538]',
        text: 'text-indigo-700 dark:text-[#a5b4fc]',
        badge: 'BC',
        isBusduct,
      };
    }
    return {
      line: 'bg-blue-600 dark:bg-[#60a5fa]',
      border: 'border-blue-500 dark:border-[#60a5fa]',
      headerBg: 'bg-sky-50 dark:bg-[#03142e]',
      text: 'text-blue-700 dark:text-[#60a5fa]',
      badge: 'NORM',
      isBusduct,
    };
  };

  const toggleSubDbExpanded = (subDbId: string) => {
    setExpandedSubDbIds((prev) => {
      const next = new Set(prev);
      if (next.has(subDbId)) next.delete(subDbId);
      else next.add(subDbId);
      return next;
    });
  };

  const expandableSubDbIds = useMemo(
    () =>
      allMsbSubDbs
        .filter((sb) => (subDbChildrenMap.get(sb.id)?.length || 0) > 0)
        .map((sb) => sb.id),
    [allMsbSubDbs, subDbChildrenMap]
  );

  const allSubDbsExpanded =
    expandableSubDbIds.length > 0 &&
    expandableSubDbIds.every((id) => expandedSubDbIds.has(id));

  const handleToggleExpandAll = () => {
    if (allSubDbsExpanded) {
      setExpandedSubDbIds(new Set());
    } else {
      setExpandedSubDbIds(new Set(expandableSubDbIds));
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5">
      {/* 1. CONSOLIDATED TELEMETRY STRIP: SELECTED BOARD, 3-ITEM LEGEND & ACTION BAR */}
      <div className="shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none px-3.5 py-2 flex items-center justify-between flex-wrap gap-x-4 gap-y-2">
        <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 min-w-0">
          {msbList.length > 1 && (
            <select
              value={msb.id}
              onChange={(e) => {
                const nextId = e.target.value;
                onSelectMsbId(nextId);
                setSelected({ kind: 'MSB', id: nextId });
              }}
              aria-label="Select Main Switchboard"
              title="Select which MSB to display"
              className="shrink-0 bg-white dark:bg-black border border-slate-300 dark:border-white/28 hover:border-slate-400 dark:hover:border-white/50 focus:border-amber-600 dark:focus:border-[#ffb800] px-2 py-0.5 text-[11px] font-mono font-bold text-slate-900 dark:text-[#f0f4f8] focus:outline-none cursor-pointer"
            >
              {msbList.map((m) => (
                <option
                  key={m.id}
                  value={m.id}
                  className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]"
                >
                  {m.code}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="px-1.5 py-0.5 bg-amber-50 dark:bg-black border border-amber-500 dark:border-[#ffb800] text-amber-800 dark:text-[#ffb800] text-[10px] font-mono font-bold uppercase tracking-[0.08em]">
              {inspectedInfo.kind === 'DIRECT_LOAD'
                ? 'EQUIP'
                : inspectedInfo.kind === 'CABLE_BUSDUCT'
                ? 'BRANCH-CABLE'
                : inspectedInfo.kind}
            </span>
            <span className="font-mono font-normal text-[15px] text-slate-900 dark:text-white tracking-tight">
              {inspectedInfo.code}
            </span>
          </div>

          <div className="h-4 w-px bg-slate-300 dark:bg-white/20 hidden sm:block shrink-0" />

          <div className="flex items-center gap-3.5 flex-wrap font-mono text-[11px] tabular-nums">
            <div>
              <span className="text-slate-500 dark:text-[#f0f4f8]/60 mr-1">Brk:</span>
              <strong className="text-slate-900 dark:text-[#f0f4f8]">{inspectedInfo.breaker}</strong>
            </div>
            <div className="hidden md:block">
              <span className="text-slate-500 dark:text-[#f0f4f8]/60 mr-1">Cable:</span>
              <strong className="text-slate-900 dark:text-[#f0f4f8]">{inspectedInfo.cable}</strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#f0f4f8]/60 mr-1">MD:</span>
              <strong className="text-amber-700 dark:text-[#ffb800]">{inspectedInfo.kw.toFixed(1)} kW</strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#f0f4f8]/60 mr-1">I:</span>
              <strong className="text-slate-900 dark:text-[#f0f4f8]">{inspectedInfo.amps.toFixed(1)} A</strong>
            </div>
            {inspectedInfo.kind !== 'MSB' && inspectedInfo.kind !== 'DIRECT_LOAD' && (
              <div
                className={`flex items-center gap-1 font-bold ${
                  inspectedInfo.vdExceeded ? 'text-rose-700 dark:text-[#fb7185]' : 'text-emerald-700 dark:text-[#34d399]'
                }`}
              >
                {inspectedInfo.vdExceeded ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>ΔV {inspectedInfo.vdPct.toFixed(2)}%</span>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-slate-300 dark:bg-white/20 hidden lg:block shrink-0" />

          {/* Simplified 3-Item Legend */}
          <div className="flex items-center gap-3.5 flex-wrap text-[11px] font-mono text-slate-700 dark:text-[#f0f4f8]/80">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-3 border border-blue-500 dark:border-[#60a5fa] bg-sky-50 dark:bg-[#03142e] inline-flex items-center justify-center">
                <span className="w-0.5 h-2 bg-blue-600 dark:bg-[#60a5fa] inline-block" />
              </span>
              <span>Normal</span>
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-3 border border-emerald-500 dark:border-[#34d399] bg-emerald-50 dark:bg-[#032616] inline-flex items-center justify-center">
                <span className="w-0.5 h-2 bg-emerald-600 dark:bg-[#34d399] inline-block" />
              </span>
              <span>Essential</span>
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-3 border border-rose-500 dark:border-[#fb7185] bg-rose-50 dark:bg-[#2a0812] inline-flex items-center justify-center">
                <span className="w-0.5 h-2 bg-rose-600 dark:bg-[#fb7185] inline-block" />
              </span>
              <span>Fire</span>
            </span>
          </div>
        </div>

        {/* Far Right: Grid & Expand Controls */}
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {undoStack.length > 0 && onRestoreSnapshot && (
            <button
              type="button"
              onClick={handleUndo}
              className="px-2.5 py-1 border border-amber-500 dark:border-[#ffb800] bg-white dark:bg-black hover:bg-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:text-black font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors"
              title={`Undo: ${undoStack[undoStack.length - 1].label}`}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setFillFloorGaps((v) => !v)}
            className={`px-2.5 py-1 border font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors ${
              fillFloorGaps
                ? 'bg-amber-50 dark:bg-black border-amber-500 dark:border-[#ffb800] text-amber-800 dark:text-[#ffb800] hover:bg-amber-100 dark:hover:bg-[#1a2233]'
                : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-800 dark:text-[#f0f4f8] hover:border-amber-500 dark:hover:border-[#ffb800] hover:text-amber-800 dark:hover:text-[#ffb800]'
            }`}
            title="Toggle continuous intermediate floor rows (show pass-through risers)"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>{fillFloorGaps ? 'Full Building Grid' : 'Active Floors Only'}</span>
          </button>

          {expandableSubDbIds.length > 0 && (
            <button
              type="button"
              onClick={handleToggleExpandAll}
              className={`px-2.5 py-1 border font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors ${
                allSubDbsExpanded
                  ? 'bg-[#ffb800] border-[#ffb800] text-black hover:bg-amber-300'
                  : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-800 dark:text-[#f0f4f8] hover:border-amber-500 dark:hover:border-[#ffb800] hover:text-amber-800 dark:hover:text-[#ffb800]'
              }`}
              title={
                allSubDbsExpanded
                  ? 'Collapse all downstream DB branches under Sub-DBs'
                  : 'Expand all downstream DB branches under Sub-DBs'
              }
            >
              {allSubDbsExpanded ? (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronsUpDown className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800]" />
              )}
              <span>{allSubDbsExpanded ? 'Collapse All DBs' : 'Expand All DBs'}</span>
            </button>
          )}
        </div>
      </div>

      {/* LIVE FEEDBACK TOAST */}
      {toastMsg && (
        <div className="shrink-0 bg-emerald-50 dark:bg-[#032616] border border-emerald-500 dark:border-[#34d399] text-emerald-800 dark:text-[#34d399] px-3 py-2 text-xs font-mono flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-[#34d399] shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-700 dark:text-white/80 hover:text-emerald-950 dark:hover:text-white text-xs font-mono cursor-pointer underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. FULL-WIDTH INTERACTIVE FLOOR-GRID RISER SCHEMATIC */}
      <div className="w-full flex-1 min-h-0 min-w-0 bg-white dark:bg-[#070a0f] border-[1.5px] border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none overflow-hidden flex flex-col">
        <div ref={schematicScrollRef} className="overflow-auto overscroll-contain flex-1 min-h-0">
          <div className="min-w-max min-h-full flex flex-col">
            {/* STICKY TOP AXIS ROW */}
            <div className="sticky top-0 z-30 shrink-0 flex bg-slate-100 dark:bg-[#0f1623] border-b-2 border-slate-800 dark:border-[#f0f4f8]">
              {/* Sticky Top-Left Corner: LEVEL Axis Header with Quick Add Level */}
              <div className="sticky left-0 z-40 w-24 shrink-0 px-2.5 py-1.5 bg-slate-200 dark:bg-black border-r border-slate-300 dark:border-white/28 flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-amber-800 dark:text-[#ffb800] font-mono uppercase tracking-[0.06em] leading-tight">
                  Level
                </span>
                <button
                  type="button"
                  onClick={() => openAddLevelModal()}
                  className="w-5 h-5 bg-[#ffb800] hover:bg-amber-300 text-black flex items-center justify-center shrink-0 transition-colors cursor-pointer font-bold"
                  title="Add new floor level"
                  aria-label="Add new floor level"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </div>

              {/* Cable/Busduct (Level 1.5) Riser Column Top Slots */}
              {linkedCableBusducts.map((cb) => {
                const cbFloor = floorByCbId.get(cb.id) || 'G';
                const isReorderHover = hoverDropKey === `col-hdr-cb-${cb.id}`;
                const isCbSel = selected.kind === 'CABLE_BUSDUCT' && selected.id === cb.id;
                const colWidth = cbLayoutMap.get(cb.id)?.colWidth ?? MIN_RISER_COL_WIDTH + 16;
                return (
                  <div
                    key={`hdr-cb-${cb.id}`}
                    data-sch-focus-fallback={`CABLE_BUSDUCT:${cb.id}`}
                    draggable
                    onDragStart={(e) => handleDragStartCb(e, cb)}
                    onDragEnd={handleDragEnd}
                    onClick={() => setSelected({ kind: 'CABLE_BUSDUCT', id: cb.id })}
                    onDoubleClick={() => onNavigateToCableBusduct?.(cb.id)}
                    onDragOver={(e) => {
                      if (!activeDrag) return;
                      e.preventDefault();
                      setHoverDropKey(`col-hdr-cb-${cb.id}`);
                    }}
                    onDragLeave={() => {
                      if (hoverDropKey === `col-hdr-cb-${cb.id}`) setHoverDropKey(null);
                    }}
                    onDrop={(e) => handleDropOnCbCell(e, cb, cbFloor)}
                    style={{ width: `${colWidth}px` }}
                    className={`shrink-0 h-8 border-r border-slate-200 dark:border-white/12 px-2 flex items-center justify-between cursor-pointer transition-colors ${
                      isReorderHover
                        ? 'bg-amber-100 dark:bg-[#ffb800]/25 ring-2 ring-inset ring-amber-500 dark:ring-[#ffb800]'
                        : isCbSel
                        ? 'bg-amber-100/80 dark:bg-[#ffb800]/15 border-b-2 border-b-amber-500 dark:border-b-[#ffb800] text-slate-900 dark:text-white'
                        : 'bg-indigo-50/80 dark:bg-[#171538]/40 hover:bg-indigo-100/90 dark:hover:bg-[#171538]/75'
                    }`}
                    title={`${cb.code} · ${cb.incomerBreaker?.rating || 0}A — Click to inspect · Double-click to open Branch-Cable`}
                  >
                    <span
                      className={`font-mono font-bold text-[10px] truncate ${
                        isCbSel ? 'text-amber-800 dark:text-[#ffb800]' : 'text-indigo-700 dark:text-[#a5b4fc]'
                      }`}
                    >
                      BC · {cb.code}
                    </span>
                  </div>
                );
              })}

              {/* Clean Sub-DB Riser Column Top Slots */}
              {linkedSubDbs.map((sb) => {
                const sbFloor = floorBySubDbId.get(sb.id) || 'G';
                const isReorderHover = hoverDropKey === `col-hdr-${sb.id}`;
                const isSubSel = selected.kind === 'SUBDB' && selected.id === sb.id;
                const colWidth = riserLayoutMap.get(sb.id)?.colWidth ?? MIN_RISER_COL_WIDTH;
                return (
                  <div
                    key={`hdr-${sb.id}`}
                    onClick={() => setSelected({ kind: 'SUBDB', id: sb.id })}
                    onDoubleClick={() => onNavigateToSubDb(sb.id)}
                    onDragOver={(e) => {
                      if (!activeDrag) return;
                      e.preventDefault();
                      setHoverDropKey(`col-hdr-${sb.id}`);
                    }}
                    onDragLeave={() => {
                      if (hoverDropKey === `col-hdr-${sb.id}`) setHoverDropKey(null);
                    }}
                    onDrop={(e) => handleDropOnSubDbCell(e, sb, sbFloor)}
                    style={{ width: `${colWidth}px` }}
                    className={`shrink-0 h-8 border-r border-slate-200 dark:border-white/12 px-2 flex items-center cursor-pointer transition-colors ${
                      isReorderHover
                        ? 'bg-amber-100 dark:bg-[#ffb800]/25 ring-2 ring-inset ring-amber-500 dark:ring-[#ffb800]'
                        : isSubSel
                        ? 'bg-amber-100/80 dark:bg-[#ffb800]/15 border-b-2 border-b-amber-500 dark:border-b-[#ffb800] text-slate-900 dark:text-white'
                        : 'bg-transparent hover:bg-slate-200/70 dark:hover:bg-white/[0.04]'
                    }`}
                    title={`${sb.code} — Click to inspect · Double-click to open Sub-DB`}
                  >
                    <span
                      className={`font-mono font-bold text-[10px] truncate ${
                        isSubSel ? 'text-amber-800 dark:text-[#ffb800]' : 'text-slate-700 dark:text-[#f0f4f8]/65'
                      }`}
                    >
                      {sb.code}
                    </span>
                  </div>
                );
              })}

              {/* Direct MSB Feeders Column Header */}
              <div
                onDragOver={(e) => {
                  if (!activeDrag || (activeDrag.kind !== 'DB' && activeDrag.kind !== 'SUBDB')) return;
                  e.preventDefault();
                  setHoverDropKey('col-hdr-direct');
                }}
                onDragLeave={() => {
                  if (hoverDropKey === 'col-hdr-direct') setHoverDropKey(null);
                }}
                onDrop={(e) =>
                  handleDropOnDirectMsbCell(
                    e,
                    buildingFloors.includes('G')
                      ? 'G'
                      : buildingFloors[buildingFloors.length - 1] || 'G'
                  )
                }
                style={{ width: `${directColWidth}px` }}
                className={`shrink-0 px-2.5 py-1.5 border-r border-slate-200 dark:border-white/12 flex items-center justify-between transition-colors ${
                  hoverDropKey === 'col-hdr-direct'
                    ? 'bg-amber-100 dark:bg-[#ffb800]/25 ring-2 ring-inset ring-amber-500 dark:ring-[#ffb800]'
                    : 'bg-sky-50 dark:bg-[#081523]/70'
                }`}
              >
                <span className="font-mono font-bold text-[10.5px] text-sky-700 dark:text-[#38bdf8] tracking-[0.04em] truncate">
                  DIRECT MSB FEEDERS
                </span>
              </div>
            </div>

            {/* FLOOR GRID BODY (TOP: ROOF -> L32..L1 -> G -> B1) */}
            <div className="flex-1 flex flex-col divide-y divide-slate-200 dark:divide-white/[0.08]">
              {buildingFloors.map((floor, rowIdx) => {
                const isGround = floor === 'G';
                const isBottomRow = rowIdx === buildingFloors.length - 1;
                const isSecondBottomRow = rowIdx === buildingFloors.length - 2;
                const hasBottomSwitchboard =
                  isBottomRow &&
                  linkedSubDbs.some((sb) => {
                    const span = riserSpanMap.get(sb.id);
                    return span?.isSwitchboard && span.subDbRowIdx === rowIdx;
                  });
                const hasL1SwitchboardBelowTop =
                  isBottomRow &&
                  linkedSubDbs.some((sb) => {
                    const span = riserSpanMap.get(sb.id);
                    return span?.isSwitchboard && span.subDbRowIdx === buildingFloors.length - 2;
                  });
                const rowHeightClass =
                  hasBottomSwitchboard
                    ? 'min-h-[212px]'
                    : buildingFloors.length === 1
                    ? 'min-h-[176px]'
                    : hasL1SwitchboardBelowTop || (isSecondBottomRow && buildingFloors.length === 2)
                    ? 'min-h-[104px]'
                    : buildingFloors.length === 2
                    ? 'min-h-[76px]'
                    : 'min-h-[42px]';

                return (
                  <div
                    key={`floor-${floor}`}
                    className={`group/row flex-auto flex items-stretch ${rowHeightClass} ${
                      isGround
                        ? 'bg-amber-50/70 dark:bg-[#ffb800]/[0.05]'
                        : rowIdx % 2 === 0
                        ? 'bg-slate-50/70 dark:bg-white/[0.015]'
                        : 'bg-white dark:bg-transparent'
                    }`}
                  >
                    {/* Sticky Left Floor Label Axis with Remove Action */}
                    <div
                      className={`sticky left-0 z-20 w-24 shrink-0 px-2.5 py-1 border-r border-slate-300 dark:border-white/28 flex items-center justify-between gap-1 font-mono ${
                        isGround
                          ? 'bg-amber-100/90 dark:bg-[#111a28] border-t-2 border-t-amber-500 dark:border-t-[#ffb800] text-amber-900 dark:text-[#ffb800] font-bold'
                          : 'bg-slate-100 dark:bg-[#080c14] text-slate-700 dark:text-[#f0f4f8]/70'
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-bold truncate" title={floor}>
                          {floor}
                        </span>
                        {(floor === 'ROOF' || isGround) && (
                          <span
                            className={`text-[8.5px] shrink-0 tracking-[0.04em] ${
                              isGround ? 'text-amber-700 dark:text-[#ffb800]/80' : 'text-slate-400 dark:text-white/40'
                            }`}
                          >
                            {floor === 'ROOF' ? 'TOP' : 'GRD'}
                          </span>
                        )}
                      </div>
                      {buildingFloors.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRequestRemoveFloor(floor)}
                          className="w-4 h-4 flex items-center justify-center shrink-0 text-slate-400 dark:text-white/35 opacity-40 group-hover/row:opacity-100 focus:opacity-100 hover:bg-rose-100 dark:hover:bg-[#fb7185]/20 hover:text-rose-700 dark:hover:text-[#fb7185] transition-all cursor-pointer"
                          title={`Remove floor level ${floor}`}
                          aria-label={`Remove floor level ${floor}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                      {/* Cable/Busduct (Level 1.5) Riser Cells on this Floor */}
                      {linkedCableBusducts.map((cb) => {
                        const accent = getRiserAccent(
                          cb.essentialGenset,
                          (cb.incomerCable || '').toLowerCase().includes('busduct') ||
                            (cb.incomerCable || '').toLowerCase().includes('busway'),
                          true
                        );
                        const span = cbSpanMap.get(cb.id);
                        const layout = cbLayoutMap.get(cb.id) || {
                          colWidth: MIN_RISER_COL_WIDTH + 16,
                          mainLineX: 38,
                          containerPadLeft: 50,
                        };
                        const hasMainLine = span
                          ? rowIdx >= span.mainMinRowIdx && rowIdx <= span.mainMaxRowIdx
                          : true;
                        const mainContinuesUp = span ? rowIdx > span.mainMinRowIdx : false;

                        const cellSubs = (cbSubDbsMap.get(cb.id) || []).filter(
                          (sb) => (floorBySubDbId.get(sb.id) || 'G') === floor
                        );
                        const cellNestedDbs = (cbSubDbsMap.get(cb.id) || [])
                          .filter((sb) => expandedSubDbIds.has(sb.id))
                          .flatMap((sb) =>
                            (subDbChildrenMap.get(sb.id) || [])
                              .filter((db) => (floorByDbId.get(db.id) || 'G') === floor)
                              .map((db) => ({ db, parentSubDb: sb }))
                          );
                        const cellDirectDbs = (cbDirectDbsMap.get(cb.id) || []).filter(
                          (db) => (floorByDbId.get(db.id) || 'G') === floor
                        );
                        const totalItemsInCell =
                          cellSubs.length + cellNestedDbs.length + cellDirectDbs.length;

                        const dropKey = `cell-cb-${cb.id}-${floor}`;
                        const isDropHover = hoverDropKey === dropKey;

                        const cbOriginFloor = floorByCbId.get(cb.id) || 'G';
                        return (
                          <div
                            key={dropKey}
                            data-sch-focus={
                              floor === cbOriginFloor ? `CABLE_BUSDUCT:${cb.id}` : undefined
                            }
                            onDragOver={(e) => {
                              if (!activeDrag) return;
                              e.preventDefault();
                              setHoverDropKey(dropKey);
                            }}
                            onDragLeave={() => {
                              if (hoverDropKey === dropKey) setHoverDropKey(null);
                            }}
                            onDrop={(e) => handleDropOnCbCell(e, cb, floor)}
                            style={{ width: `${layout.colWidth}px` }}
                            className={`relative shrink-0 border-r border-slate-200 dark:border-white/[0.12] px-2 py-1 flex items-center transition-colors ${
                              isDropHover
                                ? 'bg-amber-400/25 dark:bg-[#ffb800]/20 ring-2 ring-inset ring-amber-500 dark:ring-[#ffb800]'
                                : selected.kind === 'CABLE_BUSDUCT' && selected.id === cb.id
                                ? 'bg-amber-100/50 dark:bg-[#ffb800]/[0.04]'
                                : ''
                            }`}
                          >
                            {/* Main Cable/Busduct Riser Line */}
                            {hasMainLine && (
                              <div
                                aria-hidden="true"
                                style={{ left: `${layout.mainLineX}px` }}
                                className={`absolute -translate-x-1/2 pointer-events-none flex justify-center ${
                                  mainContinuesUp
                                    ? 'top-0 bottom-0'
                                    : totalItemsInCell > 1
                                    ? 'top-[15px] bottom-0'
                                    : 'top-1/2 bottom-0'
                                }`}
                              >
                                {accent.isBusduct ? (
                                  <div className="flex gap-0.5 h-full">
                                    <div className={`w-[2px] h-full ${accent.line}`} />
                                    <div className={`w-[2px] h-full ${accent.line}`} />
                                  </div>
                                ) : (
                                  <div className={`w-[2.5px] h-full ${accent.line}`} />
                                )}
                              </div>
                            )}

                            {/* Single-Line Vertical Branch-Cable Name on the Right Side of the Vertical Line (90° CCW) */}
                            {isBottomRow &&
                              (() => {
                                const isCbSel =
                                  selected.kind === 'CABLE_BUSDUCT' && selected.id === cb.id;
                                return (
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelected({ kind: 'CABLE_BUSDUCT', id: cb.id });
                                    }}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      onNavigateToCableBusduct?.(cb.id);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSelected({ kind: 'CABLE_BUSDUCT', id: cb.id });
                                      }
                                    }}
                                    style={{ left: `${layout.mainLineX + 4}px` }}
                                    className={`absolute bottom-1.5 flex items-center pointer-events-auto cursor-pointer select-none z-10 px-0.5 py-1 font-mono text-[9px] leading-none border transition-all ${
                                      isCbSel
                                        ? 'bg-amber-50 dark:bg-[#ffb800]/15 border-amber-500 dark:border-[#ffb800] text-amber-800 dark:text-[#ffb800]'
                                        : 'bg-white/95 dark:bg-[#070a0f]/95 border-slate-300 dark:border-white/15 text-slate-700 dark:text-[#f0f4f8]/70 hover:border-slate-500 dark:hover:border-white/40 hover:text-slate-900 dark:hover:text-white'
                                    }`}
                                    title={`${cb.code} — Click to inspect · Double-click to open Branch-Cable`}
                                  >
                                    <span
                                      style={{ writingMode: 'vertical-rl' }}
                                      className={`rotate-180 whitespace-nowrap font-bold ${
                                        isCbSel ? 'text-amber-700 dark:text-[#ffb800]' : 'text-indigo-700 dark:text-[#a5b4fc]'
                                      }`}
                                    >
                                      {cb.code}
                                    </span>
                                  </div>
                                );
                              })()}

                            {/* Tapped Sub-DBs, Nested DBs, and Direct DBs on this Floor */}
                            <div
                              style={{ paddingLeft: `${layout.containerPadLeft}px` }}
                              className="relative z-10 flex-1 min-w-0 flex flex-col gap-1"
                            >
                              {cellSubs.map((sb) => {
                                const isSubSel = selected.kind === 'SUBDB' && selected.id === sb.id;
                                const subVd = getSubDbVoltageDropValidation(sb, cb);
                                const childDbs = subDbChildrenMap.get(sb.id) || [];
                                const isSubExpanded = expandedSubDbIds.has(sb.id);
                                return (
                                  <div
                                    key={sb.id}
                                    data-sch-focus={`SUBDB:${sb.id}`}
                                    draggable
                                    onDragStart={(e) => handleDragStartSubDb(e, sb)}
                                    onDragEnd={handleDragEnd}
                                    onClick={() => {
                                      setSelected({ kind: 'SUBDB', id: sb.id });
                                      if (childDbs.length > 0) {
                                        toggleSubDbExpanded(sb.id);
                                      }
                                    }}
                                    onDoubleClick={() => onNavigateToSubDb(sb.id)}
                                    className={`relative px-2 py-0.5 border-[1.5px] bg-sky-50 dark:bg-[#03142e] text-[10.5px] cursor-pointer transition-all select-none ${
                                      isSubSel
                                        ? 'border-amber-500 dark:border-[#ffb800] ring-2 ring-amber-400/40 dark:ring-[#ffb800]/40'
                                        : subVd.status === 'EXCEEDED'
                                        ? 'border-rose-500 dark:border-[#fb7185]'
                                        : 'border-sky-500 dark:border-[#38bdf8] hover:border-slate-900 dark:hover:border-white'
                                    }`}
                                    title={
                                      childDbs.length > 0
                                        ? `${sb.code} (${childDbs.length} DB${childDbs.length > 1 ? 's' : ''}) · Click to ${isSubExpanded ? 'collapse' : 'expand'} DBs · Double-click to edit`
                                        : `${sb.code} (Sub-DB fed from ${cb.code}) · Drag to move · Double-click to edit`
                                    }
                                  >
                                    <span className="absolute top-1/2 -translate-y-1/2 -left-[20px] w-[20px] h-[1.5px] bg-indigo-500 dark:bg-[#818cf8] pointer-events-none" />
                                    <span className="absolute top-1/2 -translate-y-1/2 -left-[24px] w-[7px] h-[7px] bg-indigo-500 dark:bg-[#818cf8] pointer-events-none" />
                                    <div className="flex items-center justify-between gap-1 font-mono font-bold text-sky-700 dark:text-[#38bdf8]">
                                      <span className="truncate">
                                        {sb.code} <span className="text-[9px] font-normal text-slate-500 dark:text-white/60">SUB</span>
                                      </span>
                                      {childDbs.length > 0 && (
                                        <span
                                          className={`inline-flex items-center gap-0.5 px-1 py-0.25 text-[9px] font-bold shrink-0 border ${
                                            isSubExpanded
                                              ? 'bg-[#ffb800] border-[#ffb800] text-black'
                                              : 'bg-white dark:bg-black/80 border-sky-400 dark:border-[#38bdf8]/50 text-slate-800 dark:text-[#f0f4f8]'
                                          }`}
                                        >
                                          {isSubExpanded ? (
                                            <ChevronDown className="w-2.5 h-2.5" />
                                          ) : (
                                            <ChevronRight className="w-2.5 h-2.5" />
                                          )}
                                          <span>
                                            {isSubExpanded
                                              ? `${childDbs.length} DB${childDbs.length > 1 ? 's' : ''}`
                                              : `+${childDbs.length} DB${childDbs.length > 1 ? 's' : ''}`}
                                          </span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {cellNestedDbs.map(({ db, parentSubDb }) => {
                                const isSel = selected.kind === 'DB' && selected.id === db.id;
                                const vdCheck = getDbVoltageDropValidation(db, parentSubDb, cb);
                                return (
                                  <div
                                    key={db.id}
                                    data-sch-focus={`DB:${db.id}`}
                                    draggable
                                    onDragStart={(e) => handleDragStartDb(e, db)}
                                    onDragEnd={handleDragEnd}
                                    onClick={() => setSelected({ kind: 'DB', id: db.id })}
                                    onDoubleClick={() => onNavigateToDb(db.id)}
                                    className={`relative px-2 py-0.5 border bg-white dark:bg-black text-[10.5px] cursor-grab active:cursor-grabbing transition-all select-none ${
                                      isSel
                                        ? 'border-amber-500 dark:border-[#ffb800] ring-1 ring-amber-500 dark:ring-[#ffb800]'
                                        : vdCheck.status === 'EXCEEDED'
                                        ? 'border-rose-500 dark:border-[#fb7185] hover:border-rose-600 dark:hover:border-rose-300'
                                        : 'border-slate-300 dark:border-white/28 hover:border-sky-500 dark:hover:border-[#38bdf8]'
                                    }`}
                                    title={`${db.code} (via ${parentSubDb.code} ← ${cb.code}) · Double-click to edit`}
                                  >
                                    <span className="absolute top-1/2 -translate-y-1/2 -left-[20px] w-[20px] h-[1.5px] bg-sky-500/70 dark:bg-[#38bdf8]/70 pointer-events-none" />
                                    <span className="absolute top-1/2 -translate-y-1/2 -left-[24px] w-[7px] h-[7px] bg-sky-500 dark:bg-[#38bdf8] pointer-events-none" />
                                    <span className="font-mono font-bold text-slate-900 dark:text-[#f0f4f8] truncate block">
                                      {db.code} <span className="text-[9px] font-normal text-sky-700 dark:text-[#38bdf8]">←{parentSubDb.code}</span>
                                    </span>
                                  </div>
                                );
                              })}

                              {cellDirectDbs.map((db) => {
                                const isSel = selected.kind === 'DB' && selected.id === db.id;
                                const vdCheck = getDbVoltageDropValidation(db, undefined, cb);
                                return (
                                  <div
                                    key={db.id}
                                    data-sch-focus={`DB:${db.id}`}
                                    draggable
                                    onDragStart={(e) => handleDragStartDb(e, db)}
                                    onDragEnd={handleDragEnd}
                                    onClick={() => setSelected({ kind: 'DB', id: db.id })}
                                    onDoubleClick={() => onNavigateToDb(db.id)}
                                    className={`relative px-2 py-0.5 border bg-white dark:bg-black text-[10.5px] cursor-grab active:cursor-grabbing transition-all select-none ${
                                      isSel
                                        ? 'border-amber-500 dark:border-[#ffb800] ring-1 ring-amber-500 dark:ring-[#ffb800]'
                                        : vdCheck.status === 'EXCEEDED'
                                        ? 'border-rose-500 dark:border-[#fb7185] hover:border-rose-600 dark:hover:border-rose-300'
                                        : 'border-slate-300 dark:border-white/28 hover:border-indigo-500 dark:hover:border-[#818cf8]'
                                    }`}
                                    title={`${db.code} (Direct from ${cb.code}) · Double-click to edit`}
                                  >
                                    <span className="absolute top-1/2 -translate-y-1/2 -left-[20px] w-[20px] h-[1.5px] bg-slate-400 dark:bg-white/45 pointer-events-none" />
                                    <span className="absolute top-1/2 -translate-y-1/2 -left-[24px] w-[7px] h-[7px] bg-indigo-500 dark:bg-[#818cf8] pointer-events-none" />
                                    <span className="font-mono font-bold text-slate-900 dark:text-[#f0f4f8] truncate block">
                                      {db.code}
                                    </span>
                                  </div>
                                );
                              })}

                              {isDropHover && (
                                <div className="text-[10px] font-mono font-bold text-amber-700 dark:text-[#ffb800] text-center py-0.5">
                                  Drop → {cb.code} @ {floor}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Sub-DB Riser Cells on this Floor */}
                      {linkedSubDbs.map((sb) => {
                        const accent = getRiserAccent(
                          sb.essentialGenset,
                          (sb.incomerCable || '').toLowerCase().includes('busduct')
                        );
                        const span = riserSpanMap.get(sb.id);
                        const layout = riserLayoutMap.get(sb.id) || {
                          colWidth: MIN_RISER_COL_WIDTH,
                          isSwitchboard: false,
                          sbBoxLeft: 10,
                          sbBoxWidth: 64,
                          mainLineX: 44,
                          teeStartX: 74,
                          teeWidth: 17,
                          subBusX: 90,
                          dbContainerPadLeft: 56,
                        };
                        const isSwitchboard = span?.isSwitchboard ?? false;
                        const isRiserOrigin = floorBySubDbId.get(sb.id) === floor;
                        const allChildDbs = subDbChildrenMap.get(sb.id) || [];
                        const totalChildCount = allChildDbs.length;
                        const isSubExpanded = expandedSubDbIds.has(sb.id) && totalChildCount > 0;

                        // Main feeder line from MSB up to Sub-DB (Switchboard) or highest DB (Cable/Busduct)
                        const hasMainLine = span
                          ? rowIdx >= span.mainMinRowIdx && rowIdx <= span.mainMaxRowIdx
                          : true;
                        const mainContinuesUp = span ? rowIdx > span.mainMinRowIdx : false;

                        // Downstream DBs on this floor (only visible when expanded)
                        const cellDbs = isSubExpanded
                          ? allChildDbs.filter((db) => (floorByDbId.get(db.id) || 'G') === floor)
                          : [];

                        // Vertical sub-bus branch line (only when expanded)
                        const hasSubBus =
                          isSwitchboard &&
                          isSubExpanded &&
                          span?.subBusMinRowIdx !== null &&
                          span?.subBusMaxRowIdx !== null &&
                          span !== undefined &&
                          rowIdx >= span.subBusMinRowIdx! &&
                          rowIdx <= span.subBusMaxRowIdx!;
                        const subBusUp =
                          hasSubBus && span!.subBusMinRowIdx !== null
                            ? rowIdx > span!.subBusMinRowIdx
                            : false;
                        const subBusDown =
                          hasSubBus && span!.subBusMaxRowIdx !== null
                            ? rowIdx < span!.subBusMaxRowIdx
                            : false;

                        const showTopAlignedOrigin = hasBottomSwitchboard && isRiserOrigin;
                        const dropKey = `cell-${sb.id}-${floor}`;
                        const isDropHover = hoverDropKey === dropKey;
                        const isSubSel = selected.kind === 'SUBDB' && selected.id === sb.id;

                        return (
                          <div
                            key={dropKey}
                            onDragOver={(e) => {
                              if (!activeDrag) return;
                              if (activeDrag.kind === 'SUBDB' && activeDrag.subDbId !== sb.id) return;
                              e.preventDefault();
                              setHoverDropKey(dropKey);
                            }}
                            onDragLeave={() => {
                              if (hoverDropKey === dropKey) setHoverDropKey(null);
                            }}
                            onDrop={(e) => handleDropOnSubDbCell(e, sb, floor)}
                            style={{ width: `${layout.colWidth}px` }}
                            className={`relative shrink-0 border-r border-slate-200 dark:border-white/[0.12] px-2 py-1 flex ${
                              showTopAlignedOrigin ? 'items-start pt-1.5' : 'items-center'
                            } transition-colors ${
                              isDropHover
                                ? 'bg-amber-400/25 dark:bg-[#ffb800]/20 ring-2 ring-inset ring-amber-500 dark:ring-[#ffb800]'
                                : isSubSel
                                ? 'bg-amber-100/50 dark:bg-[#ffb800]/[0.04]'
                                : ''
                            }`}
                          >
                            {/* 1. Main Feeder Line */}
                            {hasMainLine && (
                              <div
                                aria-hidden="true"
                                style={{ left: `${layout.mainLineX}px` }}
                                className={`absolute -translate-x-1/2 pointer-events-none flex justify-center ${
                                  mainContinuesUp
                                    ? 'top-0 bottom-0'
                                    : showTopAlignedOrigin
                                    ? 'top-[19px] bottom-0'
                                    : !isSwitchboard && cellDbs.length > 1
                                    ? 'top-[15px] bottom-0'
                                    : 'top-1/2 bottom-0'
                                }`}
                              >
                                {accent.isBusduct ? (
                                  <div className="flex gap-0.5 h-full">
                                    <div className={`w-[2px] h-full ${accent.line}`} />
                                    <div className={`w-[2px] h-full ${accent.line}`} />
                                  </div>
                                ) : (
                                  <div className={`w-[2.5px] h-full ${accent.line}`} />
                                )}
                              </div>
                            )}

                            {/* 2. Sub-DB Rectangular Box — Click to expand/collapse downstream DBs */}
                            {isSwitchboard && isRiserOrigin && (
                              <>
                                <div
                                  data-sch-focus={`SUBDB:${sb.id}`}
                                  draggable
                                  onDragStart={(e) => handleDragStartSubDb(e, sb)}
                                  onDragEnd={handleDragEnd}
                                  onClick={() => {
                                    setSelected({ kind: 'SUBDB', id: sb.id });
                                    if (totalChildCount > 0) {
                                      toggleSubDbExpanded(sb.id);
                                    }
                                  }}
                                  onDoubleClick={() => onNavigateToSubDb(sb.id)}
                                  style={{
                                    left: `${layout.sbBoxLeft}px`,
                                    width: `${layout.sbBoxWidth}px`,
                                  }}
                                  className={`absolute z-10 px-1.5 py-0.5 border-[1.5px] text-center font-mono cursor-pointer transition-all select-none ${
                                    isSubSel
                                      ? `${accent.headerBg} border-amber-500 dark:border-[#ffb800] ring-2 ring-amber-400/40 dark:ring-[#ffb800]/40 font-bold`
                                      : `${accent.headerBg} ${accent.border} hover:brightness-95 dark:hover:brightness-125`
                                  }`}
                                  title={
                                    totalChildCount > 0
                                      ? `${sb.code} (${totalChildCount} DB${totalChildCount > 1 ? 's' : ''}) @ ${floor} — Click to ${isSubExpanded ? 'collapse' : 'expand'} DBs · Drag to relocate · Double-click to edit`
                                      : `${sb.code} (Switchboard) @ ${floor} — Drag to relocate · Double-click to edit`
                                  }
                                >
                                  <span className={`block text-[10px] font-bold leading-tight truncate ${accent.text}`}>
                                    {sb.code}
                                  </span>
                                  {totalChildCount > 0 && (
                                    <span
                                      className={`mt-0.5 inline-flex items-center justify-center gap-0.5 px-1 text-[8.5px] font-bold leading-tight border ${
                                        isSubExpanded
                                          ? 'bg-[#ffb800] border-[#ffb800] text-black'
                                          : 'bg-white dark:bg-black/80 border-slate-400 dark:border-current/40 text-slate-900 dark:text-white'
                                      }`}
                                    >
                                      {isSubExpanded ? (
                                        <ChevronDown className="w-2.5 h-2.5 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-2.5 h-2.5 shrink-0" />
                                      )}
                                      <span>
                                        {isSubExpanded
                                          ? `${totalChildCount} DB${totalChildCount > 1 ? 's' : ''}`
                                          : `+${totalChildCount} DB${totalChildCount > 1 ? 's' : ''}`}
                                      </span>
                                    </span>
                                  )}
                                </div>

                                {/* Horizontal Tee Line from right side of Sub-DB box to vertical sub-bus */}
                                {hasSubBus && (
                                  <div
                                    aria-hidden="true"
                                    style={{
                                      left: `${layout.teeStartX}px`,
                                      width: `${layout.teeWidth}px`,
                                    }}
                                    className={`absolute h-[2px] ${accent.line} pointer-events-none z-[5] ${
                                      showTopAlignedOrigin ? 'top-[19px] -translate-y-1/2' : 'top-1/2 -translate-y-1/2'
                                    }`}
                                  />
                                )}
                              </>
                            )}

                            {/* 4. Vertical Sub-Bus Branch Line (Switchboard mode only) */}
                            {hasSubBus && (subBusUp || subBusDown || cellDbs.length > 1) && (
                              <div
                                aria-hidden="true"
                                style={{
                                  left: `${layout.subBusX}px`,
                                  ...(showTopAlignedOrigin && !subBusDown && cellDbs.length > 1
                                    ? subBusUp
                                      ? { top: 0, height: `${19 + (cellDbs.length - 1) * 26}px` }
                                      : { top: '19px', height: `${(cellDbs.length - 1) * 26}px` }
                                    : {}),
                                }}
                                className={`absolute -translate-x-1/2 w-[2px] ${accent.line} pointer-events-none z-[5] ${
                                  showTopAlignedOrigin && !subBusDown && cellDbs.length > 1
                                    ? ''
                                    : subBusUp && subBusDown
                                    ? 'top-0 bottom-0'
                                    : subBusUp
                                    ? isRiserOrigin
                                      ? showTopAlignedOrigin
                                        ? 'top-0 h-[19px]'
                                        : cellDbs.length > 1
                                        ? 'top-0 bottom-[15px]'
                                        : 'top-0 bottom-1/2'
                                      : cellDbs.length > 1
                                      ? 'top-0 bottom-[15px]'
                                      : 'top-0 bottom-1/2'
                                    : subBusDown
                                    ? isRiserOrigin
                                      ? showTopAlignedOrigin
                                        ? 'top-[19px] bottom-0'
                                        : 'top-1/2 bottom-0'
                                      : cellDbs.length > 1
                                      ? 'top-[15px] bottom-0'
                                      : 'top-1/2 bottom-0'
                                    : 'top-[15px] bottom-[15px]'
                                }`}
                              />
                            )}

                            {/* 5. Final DB Tap-Off Node Cards */}
                            <div
                              style={{ paddingLeft: `${layout.dbContainerPadLeft}px` }}
                              className="relative z-10 flex-1 min-w-0 flex flex-col gap-1"
                            >
                              {cellDbs.map((db) => {
                                const isSel = selected.kind === 'DB' && selected.id === db.id;
                                const vdCheck = getDbVoltageDropValidation(db, sb);

                                return (
                                  <div
                                    key={db.id}
                                    data-sch-focus={`DB:${db.id}`}
                                    draggable
                                    onDragStart={(e) => handleDragStartDb(e, db)}
                                    onDragEnd={handleDragEnd}
                                    onClick={() => setSelected({ kind: 'DB', id: db.id })}
                                    onDoubleClick={() => onNavigateToDb(db.id)}
                                    className={`relative px-2 py-0.5 border bg-white dark:bg-black text-[10.5px] cursor-grab active:cursor-grabbing transition-all select-none ${
                                      isSel
                                        ? 'border-amber-500 dark:border-[#ffb800] ring-1 ring-amber-500 dark:ring-[#ffb800]'
                                        : vdCheck.status === 'EXCEEDED'
                                        ? 'border-rose-500 dark:border-[#fb7185] hover:border-rose-600 dark:hover:border-rose-300'
                                        : 'border-slate-300 dark:border-white/28 hover:border-blue-500 dark:hover:border-[#60a5fa]'
                                    }`}
                                    title={`${db.code} — Drag to reassign riser/floor · Click to inspect · Double-click to edit`}
                                  >
                                    {/* Horizontal Tap-Off Line + Square CAD Node Dot */}
                                    <span
                                      className={`absolute top-1/2 -translate-y-1/2 h-[1.5px] bg-slate-400 dark:bg-white/45 pointer-events-none ${
                                        isSwitchboard ? '-left-[12px] w-[12px]' : '-left-[20px] w-[20px]'
                                      }`}
                                    />
                                    <span
                                      className={`absolute top-1/2 -translate-y-1/2 w-[7px] h-[7px] ${accent.line} pointer-events-none ${
                                        isSwitchboard ? '-left-[16px]' : '-left-[24px]'
                                      }`}
                                    />

                                    <span className="font-mono font-bold text-slate-900 dark:text-[#f0f4f8] truncate block">
                                      {db.code}
                                    </span>
                                  </div>
                                );
                              })}

                              {/* Subtle Drop Zone Prompt when dragging */}
                              {isDropHover && (
                                <div className="text-[10px] font-mono font-bold text-amber-700 dark:text-[#ffb800] text-center py-0.5">
                                  Drop → {sb.code} @ {floor}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Direct MSB Feeders Cell on this Floor */}
                      {(() => {
                        const directDropKey = `cell-direct-${floor}`;
                        const isDirectHover = hoverDropKey === directDropKey;
                        const cellDirectDbs = directDbs.filter(
                          (db) => (floorByDbId.get(db.id) || 'G') === floor
                        );
                        const cellLoads = linkedDirectLoads.filter(
                          (l) => (floorByLoadId.get(l.id) || 'G') === floor
                        );

                        return (
                          <div
                            onDragOver={(e) => {
                              if (activeDrag?.kind !== 'DB') return;
                              e.preventDefault();
                              setHoverDropKey(directDropKey);
                            }}
                            onDragLeave={() => {
                              if (hoverDropKey === directDropKey) setHoverDropKey(null);
                            }}
                            onDrop={(e) => handleDropOnDirectMsbCell(e, floor)}
                            style={{ width: `${directColWidth}px` }}
                            className={`relative shrink-0 border-r border-slate-200 dark:border-white/[0.12] px-2 py-1 flex items-center gap-1.5 transition-colors ${
                              isDirectHover
                                ? 'bg-amber-400/25 dark:bg-[#ffb800]/20 ring-2 ring-inset ring-amber-500 dark:ring-[#ffb800]'
                                : ''
                            }`}
                          >
                            {/* Direct feeder trunk from MSB */}
                            <div
                              aria-hidden="true"
                              className="absolute left-6 top-0 bottom-0 w-[2px] border-l-2 border-dashed border-sky-500/70 dark:border-[#38bdf8]/55 pointer-events-none"
                            />

                            <div className="pl-7 flex-1 min-w-0 flex flex-col gap-1">
                              {cellDirectDbs.map((db) => {
                                const isSel = selected.kind === 'DB' && selected.id === db.id;
                                const vdCheck = getDbVoltageDropValidation(db, undefined);
                                return (
                                  <div
                                    key={db.id}
                                    data-sch-focus={`DB:${db.id}`}
                                    draggable
                                    onDragStart={(e) => handleDragStartDb(e, db)}
                                    onDragEnd={handleDragEnd}
                                    onClick={() => setSelected({ kind: 'DB', id: db.id })}
                                    onDoubleClick={() => onNavigateToDb(db.id)}
                                    className={`relative px-2 py-0.5 border bg-white dark:bg-black text-[10.5px] cursor-grab active:cursor-grabbing select-none ${
                                      isSel
                                        ? 'border-amber-500 dark:border-[#ffb800] ring-1 ring-amber-500 dark:ring-[#ffb800]'
                                        : vdCheck.status === 'EXCEEDED'
                                        ? 'border-rose-500 dark:border-[#fb7185] hover:border-rose-600 dark:hover:border-rose-300'
                                        : 'border-sky-400 dark:border-[#38bdf8]/60 hover:border-sky-600 dark:hover:border-[#38bdf8]'
                                    }`}
                                    title={`${db.code} — Direct MSB feeder · Click to inspect · Double-click to edit`}
                                  >
                                    <span className="absolute -left-[12px] top-1/2 -translate-y-1/2 w-[7px] h-[7px] bg-sky-500 dark:bg-[#38bdf8] pointer-events-none" />
                                    <span className="font-mono font-bold text-slate-900 dark:text-[#f0f4f8] truncate block">
                                      {db.code}
                                    </span>
                                  </div>
                                );
                              })}

                              {cellLoads.map((load) => (
                                <div
                                  key={load.id}
                                  onClick={() => setSelected({ kind: 'DIRECT_LOAD', id: load.id })}
                                  onDoubleClick={() => onNavigateToMsb(msb.id)}
                                  className={`relative px-2 py-0.5 border bg-amber-50 dark:bg-[#1a1303] text-[10.5px] cursor-pointer ${
                                    selected.kind === 'DIRECT_LOAD' && selected.id === load.id
                                      ? 'border-amber-500 dark:border-[#ffb800] ring-1 ring-amber-500 dark:ring-[#ffb800]'
                                      : 'border-amber-400 dark:border-[#ffb800]/60'
                                  }`}
                                >
                                  <span className="absolute -left-[12px] top-1/2 -translate-y-1/2 w-[7px] h-[7px] bg-amber-500 dark:bg-[#ffb800] pointer-events-none" />
                                  <span className="font-mono font-bold text-amber-800 dark:text-[#ffb800] truncate block">
                                    {load.code || load.name}
                                  </span>
                                </div>
                              ))}

                              {isDirectHover && (
                                <div className="text-[10px] font-mono font-bold text-amber-700 dark:text-[#ffb800] text-center py-0.5">
                                  Drop → Direct {msb.code} @ {floor}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* ANCHORED BOTTOM: MSB RECTANGULAR BUSBAR DOCK */}
        <div className="shrink-0 bg-slate-50 dark:bg-[#070a0f]">
          <div className="flex items-stretch bg-slate-50 dark:bg-[#070a0f]">
            {/* Left Elevation Axis spacer */}
            <div className="w-24 shrink-0 bg-slate-100 dark:bg-[#080c14] border-r border-slate-300 dark:border-white/28 border-t border-slate-200 dark:border-white/15" />

            <div
              data-sch-focus={`MSB:${msb.id}`}
              onDragOver={(e) => {
                if (!activeDrag) return;
                e.preventDefault();
                setHoverDropKey('msb-busbar-footer');
              }}
              onDragLeave={() => {
                if (hoverDropKey === 'msb-busbar-footer') setHoverDropKey(null);
              }}
              onDrop={(e) => handleDropOnMsbHeader(e, msb)}
              onClick={() => setSelected({ kind: 'MSB', id: msb.id })}
              onDoubleClick={() => onNavigateToMsb(msb.id)}
              title={`${msb.code} — Click to inspect · Double-click to open MSB editor`}
              className={`flex-1 min-w-0 px-4 py-2.5 border-t-[3px] border-t-amber-500 dark:border-t-[#ffb800] flex items-center justify-between gap-4 font-mono text-xs tabular-nums cursor-pointer transition-colors ${
                hoverDropKey === 'msb-busbar-footer'
                  ? 'bg-amber-200/60 dark:bg-[#ffb800]/20 text-slate-900 dark:text-white'
                  : 'bg-amber-50/80 dark:bg-[#070d17] text-slate-900 dark:text-[#f0f4f8] hover:bg-amber-100/70 dark:hover:bg-[#0d1729]'
              }`}
            >
              <div className="flex items-center gap-3 flex-wrap min-w-0">
                <span className="font-display font-extrabold text-[15px] text-amber-700 dark:text-[#ffb800] tracking-[0.04em] shrink-0">
                  {msb.code}
                </span>
                <span className="text-slate-300 dark:text-white/25">/</span>
                <span className="text-slate-600 dark:text-[#f0f4f8]/80 shrink-0">
                  Incomer:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {msb.mainIncomerBreaker?.rating || 0}A {msb.mainIncomerBreaker?.type || 'ACB'}
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-white/25">/</span>
                <span className="text-slate-600 dark:text-[#f0f4f8]/80 shrink-0">
                  Total MD:{' '}
                  <strong className="text-amber-700 dark:text-[#ffb800]">
                    {msb.totalPlantMaximumDemandKW.toFixed(1)} kW
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-white/25">/</span>
                <span className="text-slate-600 dark:text-[#f0f4f8]/80 shrink-0">
                  Current:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {msb.totalPlantCurrentAmps.toFixed(0)} A
                  </strong>
                </span>
                {hoverDropKey === 'msb-busbar-footer' && (
                  <span className="px-2 py-0.5 bg-[#ffb800] text-black font-bold shrink-0">
                    Drop to connect directly to {msb.code}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-500 dark:text-white/45 tracking-[0.04em] hidden sm:inline shrink-0">
                CLICK TO INSPECT · DOUBLE CLICK TO EDIT
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ADD FLOOR LEVEL MODAL */}
      {isAddLevelModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 backdrop-blur-2xs flex items-center justify-center p-4"
          onClick={() => setIsAddLevelModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-[#0f1623] border-[1.5px] border-slate-300 dark:border-white/28 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-600 dark:text-[#ffb800]" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#f0f4f8] uppercase tracking-wide">
                  Add Floor / Elevation Level
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddLevelModalOpen(false)}
                className="p-1 text-slate-500 dark:text-white/50 hover:text-amber-700 dark:hover:text-[#ffb800] hover:bg-slate-200 dark:hover:bg-white/5 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAddLevel} className="p-4 space-y-4">
              <div>
                <label className="block font-mono text-xs font-bold text-slate-700 dark:text-[#f0f4f8]/80 mb-1.5 uppercase tracking-wider">
                  Level Label
                </label>
                <input
                  type="text"
                  value={newFloorInput}
                  onChange={(e) => setNewFloorInput(e.target.value)}
                  placeholder="e.g. L6, Mezzanine, Roof, B3, Podium"
                  autoFocus
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8] border border-slate-300 dark:border-white/28 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none placeholder:text-slate-400 dark:placeholder:text-white/30"
                />
                {newFloorInput.trim() && (
                  <p className="text-[11px] font-mono text-slate-600 dark:text-[#f0f4f8]/60 mt-1.5">
                    Normalized label:{' '}
                    <strong className="text-amber-700 dark:text-[#ffb800]">
                      {normalizeFloorLabel(newFloorInput)}
                    </strong>
                    {dropdownFloorLevels.includes(normalizeFloorLabel(newFloorInput)) && (
                      <span className="ml-2 text-amber-700 dark:text-[#ffb800] font-sans">
                        (Already exists — submitting updates vertical placement)
                      </span>
                    )}
                  </p>
                )}
              </div>

              {floorQuickSuggestions.length > 0 && (
                <div>
                  <span className="block font-mono text-[10px] font-bold text-slate-500 dark:text-[#f0f4f8]/50 uppercase tracking-wider mb-1.5">
                    Quick Fill
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {floorQuickSuggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => {
                          setNewFloorInput(sug);
                          setPlacementMode('AUTO');
                        }}
                        className="px-2.5 py-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-amber-600 dark:hover:border-[#ffb800] hover:text-amber-700 dark:hover:text-[#ffb800] text-xs font-mono font-bold text-slate-800 dark:text-[#f0f4f8] cursor-pointer transition-colors"
                      >
                        + {sug}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-mono text-xs font-bold text-slate-700 dark:text-[#f0f4f8]/80 mb-1.5 uppercase tracking-wider">
                  Vertical Order Placement
                </label>
                <div className="grid grid-cols-3 gap-1.5 mb-2">
                  {(
                    [
                      { id: 'AUTO', label: 'Auto Order' },
                      { id: 'ABOVE', label: 'Above Level' },
                      { id: 'BELOW', label: 'Below Level' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPlacementMode(opt.id)}
                      className={`px-2 py-1.5 border font-mono text-xs font-bold cursor-pointer transition-colors ${
                        placementMode === opt.id
                          ? 'bg-[#ffb800] border-[#ffb800] text-black'
                          : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-700 dark:text-[#f0f4f8]/75 hover:border-slate-500 dark:hover:border-white/50 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {placementMode === 'AUTO' ? (
                  <p className="text-[11px] font-mono text-slate-500 dark:text-[#f0f4f8]/55">
                    Automatically orders standard levels (ROOF &rarr; L1..Ln &rarr; MZ &rarr; G &rarr; LG &rarr; B1..Bn).
                  </p>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-600 dark:text-[#f0f4f8]/70 shrink-0">
                      Place {placementMode === 'ABOVE' ? 'directly above' : 'directly below'}:
                    </span>
                    <select
                      value={placementTarget}
                      onChange={(e) => setPlacementTarget(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-xs text-slate-900 dark:text-[#f0f4f8] cursor-pointer focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                    >
                      {dropdownFloorLevels.map((flr) => (
                        <option key={flr} value={flr} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                          {flr}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-white/12 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddLevelModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-xs font-mono font-bold text-slate-700 dark:text-[#f0f4f8]/80 hover:text-slate-900 dark:hover:text-white hover:border-slate-500 dark:hover:border-white/50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newFloorInput.trim()}
                  className="px-3.5 py-1.5 bg-[#ffb800] hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-black font-mono text-xs font-bold cursor-pointer"
                >
                  Add Level
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REMOVE FLOOR LEVEL CONFIRMATION MODAL (WHEN BOARDS ARE ASSIGNED) */}
      {pendingRemoveFloor && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 backdrop-blur-2xs flex items-center justify-center p-4"
          onClick={() => setPendingRemoveFloor(null)}
        >
          <div
            className="bg-white dark:bg-[#0f1623] border-[1.5px] border-rose-500 dark:border-[#fb7185] shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-rose-50 dark:bg-[#2a0812] border-b border-rose-300 dark:border-[#fb7185]/40 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-[#fb7185] shrink-0" />
                <h3 className="font-display text-sm font-bold text-rose-700 dark:text-[#fb7185] uppercase tracking-wide">
                  Remove Floor Level &ldquo;{pendingRemoveFloor.floor}&rdquo;?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingRemoveFloor(null)}
                className="p-1 text-rose-600/70 dark:text-[#fb7185]/70 hover:text-rose-900 dark:hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5">
              <p className="text-xs text-slate-700 dark:text-[#f0f4f8]/80 leading-relaxed">
                <strong className="font-mono text-amber-700 dark:text-[#ffb800]">
                  {pendingRemoveFloor.affectedBoards.length}
                </strong>{' '}
                board{pendingRemoveFloor.affectedBoards.length > 1 ? 's are' : ' is'} currently
                assigned to <strong className="font-mono text-slate-900 dark:text-white">{pendingRemoveFloor.floor}</strong>.
                Choose a remaining level to reassign them before removing this row:
              </p>

              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-slate-50 dark:bg-[#070a0f] border border-slate-200 dark:border-white/15">
                {pendingRemoveFloor.affectedBoards.map((b, idx) => (
                  <span
                    key={`${b.kind}-${b.code}-${idx}`}
                    className="px-2 py-0.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-[11px] font-bold text-slate-900 dark:text-[#f0f4f8]"
                    title={b.name || b.code}
                  >
                    <span className="text-amber-700 dark:text-[#ffb800] mr-1">{b.kind}</span>
                    {b.code}
                  </span>
                ))}
              </div>

              <div>
                <label className="block font-mono text-xs font-bold text-slate-700 dark:text-[#f0f4f8]/80 mb-1.5 uppercase tracking-wider">
                  Reassign affected boards to:
                </label>
                <select
                  value={reassignTargetFloor}
                  onChange={(e) => setReassignTargetFloor(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-xs font-bold text-slate-900 dark:text-[#f0f4f8] cursor-pointer focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                >
                  {pendingRemoveFloor.remainingFloors.map((flr) => (
                    <option key={flr} value={flr} className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">
                      {flr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-white/12 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRemoveFloor(null)}
                  className="px-3 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-xs font-mono font-bold text-slate-700 dark:text-[#f0f4f8]/80 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRemoveFloor}
                  className="px-3.5 py-1.5 bg-[#fb7185] hover:bg-rose-400 text-black font-mono text-xs font-bold cursor-pointer"
                >
                  Reassign &amp; Remove
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
