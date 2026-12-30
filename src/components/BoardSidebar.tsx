import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Search,
  X,
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import {
  MainSwitchBoard,
  CableBusductBoard,
  SubDistributionBoard,
  DistributionBoard,
} from '../types/electrical';

export type SidebarSelectionTarget =
  | { kind: 'MSB'; id: string }
  | { kind: 'CABLE_BUSDUCT'; id: string; parentMsbId?: string }
  | { kind: 'SUBDB'; id: string; parentMsbId?: string; parentCbId?: string }
  | {
      kind: 'DB';
      id: string;
      parentSubDbId?: string;
      parentMsbId?: string;
      parentCbId?: string;
    };

interface BoardSidebarProps {
  activeTab: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB';
  msbs: MainSwitchBoard[];
  cableBusducts?: CableBusductBoard[];
  subDbs: SubDistributionBoard[];
  dbs: DistributionBoard[];
  selectedMsbId: string;
  selectedCableBusductId?: string;
  selectedSubDbId: string;
  selectedDbId: string;
  onSelectMsb: (msbId: string) => void;
  onSelectCableBusduct?: (cbId: string, parentMsbId?: string) => void;
  onSelectSubDb: (subDbId: string, parentMsbId?: string, parentCbId?: string) => void;
  onSelectDb: (
    dbId: string,
    parentSubDbId?: string,
    parentMsbId?: string,
    parentCbId?: string
  ) => void;
  onAddActive: () => void;
  onDuplicateActive: () => void;
  onDeleteActive: (nextSelection?: SidebarSelectionTarget) => void;
  onReparentDb?: (dbId: string, targetParentId: string) => void;
  onReparentSubDb?: (subDbId: string, targetMsbId: string) => void;
  onReparentCableBusduct?: (cbId: string, targetMsbId: string) => void;
  canDeleteActive: boolean;
  activeEntityLabel: string;
  activeEntityCode: string;
  projectName?: string;
  projectJobNo?: string;
  projectDate?: string;
  onUpdateProjectMetadata?: (patch: { name?: string; jobNo?: string; date?: string }) => void;
}

const naturalSort = <T extends { code?: string; name?: string }>(arr: T[]): T[] =>
  [...arr].sort(
    (a, b) =>
      (a.code || '').localeCompare(b.code || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      }) ||
      (a.name || '').localeCompare(b.name || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      })
  );

interface SubNodeItem {
  subDb: SubDistributionBoard;
  dbs: DistributionBoard[];
}

interface CbNodeItem {
  cb: CableBusductBoard;
  subNodes: SubNodeItem[];
  directDbs: DistributionBoard[];
}

interface MsbNodeItem {
  msb: MainSwitchBoard;
  cbNodes: CbNodeItem[];
  subNodes: SubNodeItem[];
  directDbs: DistributionBoard[];
}

type SidebarTierFilter = 'ALL' | 'MSB' | 'BC' | 'SUBDB' | 'DB';

export const BoardSidebar: React.FC<BoardSidebarProps> = ({
  activeTab,
  msbs,
  cableBusducts = [],
  subDbs,
  dbs,
  selectedMsbId,
  selectedCableBusductId = '',
  selectedSubDbId,
  selectedDbId,
  onSelectMsb,
  onSelectCableBusduct,
  onSelectSubDb,
  onSelectDb,
  onAddActive,
  onDuplicateActive,
  onDeleteActive,
  onReparentDb,
  onReparentSubDb,
  onReparentCableBusduct,
  canDeleteActive,
  activeEntityLabel,
  activeEntityCode,
  projectName = 'New Project',
  projectJobNo = '',
  projectDate = new Date().toISOString().split('T')[0],
  onUpdateProjectMetadata,
}) => {
  type DragNode = {
    kind: 'DB' | 'SUBDB' | 'CABLE_BUSDUCT';
    id: string;
    currentParentId?: string;
    currentMsbId?: string;
  };
  type DropTarget = {
    kind: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB';
    id: string;
  };

  const [draggedNode, setDraggedNode] = useState<DragNode | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [invalidDropTarget, setInvalidDropTarget] = useState<DropTarget | null>(null);

  const canDropOnTarget = (node: DragNode | null, target: DropTarget): boolean => {
    if (!node) return false;
    if (node.kind === 'DB') {
      if (target.kind !== 'CABLE_BUSDUCT' && target.kind !== 'SUBDB') return false;
      if (node.id === target.id) return false;
      if (node.currentParentId === target.id) return false;
      return Boolean(onReparentDb);
    }
    if (node.kind === 'SUBDB') {
      if (target.kind !== 'MSB') return false;
      if (node.id === target.id) return false;
      // Valid if switching MSB OR detaching from a BC back to the same/different MSB
      if (node.currentParentId === target.id) return false;
      return Boolean(onReparentSubDb);
    }
    if (node.kind === 'CABLE_BUSDUCT') {
      if (target.kind !== 'MSB') return false;
      if (node.id === target.id) return false;
      if (node.currentMsbId === target.id) return false;
      return Boolean(onReparentCableBusduct);
    }
    return false;
  };

  const clearDragState = () => {
    setDraggedNode(null);
    setDropTarget(null);
    setInvalidDropTarget(null);
  };

  const handleNodeDragStart = (e: React.DragEvent, node: DragNode) => {
    e.stopPropagation();
    setDraggedNode(node);
    setDropTarget(null);
    setInvalidDropTarget(null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `${node.kind}:${node.id}`);
  };

  const handleTargetDragOver = (e: React.DragEvent, target: DropTarget) => {
    if (!draggedNode) return;
    if (canDropOnTarget(draggedNode, target)) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      if (dropTarget?.kind !== target.kind || dropTarget?.id !== target.id) {
        setDropTarget(target);
      }
      if (invalidDropTarget) setInvalidDropTarget(null);
    } else {
      e.stopPropagation();
      if (dropTarget?.kind === target.kind && dropTarget?.id === target.id) {
        setDropTarget(null);
      }
      if (
        draggedNode.id !== target.id &&
        (invalidDropTarget?.kind !== target.kind || invalidDropTarget?.id !== target.id)
      ) {
        setInvalidDropTarget(target);
      }
    }
  };

  const handleTargetDragLeave = (target: DropTarget) => {
    if (dropTarget?.kind === target.kind && dropTarget?.id === target.id) {
      setDropTarget(null);
    }
    if (invalidDropTarget?.kind === target.kind && invalidDropTarget?.id === target.id) {
      setInvalidDropTarget(null);
    }
  };

  const handleTargetDrop = (e: React.DragEvent, target: DropTarget) => {
    e.preventDefault();
    e.stopPropagation();
    const activeNode = draggedNode;
    if (!activeNode || !canDropOnTarget(activeNode, target)) {
      clearDragState();
      return;
    }

    if (activeNode.kind === 'DB' && (target.kind === 'CABLE_BUSDUCT' || target.kind === 'SUBDB')) {
      if (target.kind === 'CABLE_BUSDUCT') {
        setExpandedCbs((prev) => ({ ...prev, [target.id]: true }));
      } else {
        setExpandedSubDbs((prev) => ({ ...prev, [target.id]: true }));
      }
      onReparentDb?.(activeNode.id, target.id);
    } else if (activeNode.kind === 'SUBDB' && target.kind === 'MSB') {
      setCollapsedMsbs((prev) => ({ ...prev, [target.id]: false }));
      onReparentSubDb?.(activeNode.id, target.id);
    } else if (activeNode.kind === 'CABLE_BUSDUCT' && target.kind === 'MSB') {
      setCollapsedMsbs((prev) => ({ ...prev, [target.id]: false }));
      onReparentCableBusduct?.(activeNode.id, target.id);
    }

    clearDragState();
  };

  const [tierFilter, setTierFilter] = useState<SidebarTierFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedMsbs, setCollapsedMsbs] = useState<Record<string, boolean>>({});
  const [expandedCbs, setExpandedCbs] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (dbs.length <= 24) {
      cableBusducts.forEach((cb) => {
        initial[cb.id] = true;
      });
    } else if (selectedCableBusductId) {
      initial[selectedCableBusductId] = true;
    }
    return initial;
  });
  const [expandedSubDbs, setExpandedSubDbs] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (dbs.length <= 24) {
      subDbs.forEach((sb) => {
        initial[sb.id] = true;
      });
    } else if (selectedSubDbId) {
      initial[selectedSubDbId] = true;
    }
    return initial;
  });

  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  const sortedMsbs = useMemo(() => {
    const seen = new Set<string>();
    const unique = msbs.filter((m) => {
      if (!m || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
    return naturalSort(unique);
  }, [msbs]);

  const sortedCbs = useMemo(() => naturalSort(cableBusducts), [cableBusducts]);
  const sortedSubDbs = useMemo(() => naturalSort(subDbs), [subDbs]);
  const sortedDbs = useMemo(() => naturalSort(dbs), [dbs]);

  // Build multi-level tree:
  // MSB -> (Cable/Busduct -> (Sub-DBs -> DBs, Direct DBs))
  //     -> (Direct Sub-DBs -> DBs)
  //     -> (Direct DBs)
  const tree = useMemo<MsbNodeItem[]>(() => {
    const primaryMsbId = sortedMsbs[0]?.id;
    const assignedCbIds = new Set<string>();
    const assignedSubDbIds = new Set<string>();
    const assignedDbIds = new Set<string>();

    const msbNodes: MsbNodeItem[] = sortedMsbs.map((m) => {
      const isPrimary = m.id === primaryMsbId;

      // Level 1.5 Cable/Busducts under this MSB
      const childCbs = sortedCbs.filter((cb) => {
        const match =
          cb.msbId === m.id ||
          cb.msbId?.toLowerCase() === m.code?.toLowerCase() ||
          (!cb.msbId && isPrimary);
        if (match) assignedCbIds.add(cb.id);
        return match;
      });

      const cbNodes: CbNodeItem[] = childCbs.map((cb) => {
        const cbSubDbs = sortedSubDbs.filter((sb) => {
          if (assignedSubDbIds.has(sb.id)) return false;
          const match =
            !!sb.cableBusductId &&
            (sb.cableBusductId === cb.id ||
              sb.cableBusductId.toLowerCase() === cb.code?.toLowerCase());
          if (match) assignedSubDbIds.add(sb.id);
          return match;
        });

        const cbSubNodes: SubNodeItem[] = cbSubDbs.map((sb) => {
          const childDbs = sortedDbs.filter((db) => {
            if (assignedDbIds.has(db.id)) return false;
            const match =
              db.subDbId === sb.id ||
              db.subDbId?.toLowerCase() === sb.code?.toLowerCase();
            if (match) assignedDbIds.add(db.id);
            return match;
          });
          return { subDb: sb, dbs: childDbs };
        });

        const cbDirectDbs = sortedDbs.filter((db) => {
          if (assignedDbIds.has(db.id)) return false;
          const match =
            db.subDbId === cb.id ||
            db.subDbId?.toLowerCase() === cb.code?.toLowerCase();
          if (match) assignedDbIds.add(db.id);
          return match;
        });

        return {
          cb,
          subNodes: cbSubNodes,
          directDbs: cbDirectDbs,
        };
      });

      // Level 2 Direct Sub-DBs under this MSB (not fed from a Cable/Busduct)
      const childSubs = sortedSubDbs.filter((sb) => {
        if (assignedSubDbIds.has(sb.id)) return false;
        const match =
          sb.msbId === m.id ||
          sb.msbId?.toLowerCase() === m.code?.toLowerCase() ||
          (!sb.msbId && isPrimary);
        if (match) assignedSubDbIds.add(sb.id);
        return match;
      });

      const subNodes: SubNodeItem[] = childSubs.map((sb) => {
        const childDbs = sortedDbs.filter((db) => {
          if (assignedDbIds.has(db.id)) return false;
          const match =
            db.subDbId === sb.id ||
            db.subDbId?.toLowerCase() === sb.code?.toLowerCase();
          if (match) assignedDbIds.add(db.id);
          return match;
        });
        return { subDb: sb, dbs: childDbs };
      });

      // Level 3 Direct DBs under this MSB
      const directDbs = sortedDbs.filter((db) => {
        if (assignedDbIds.has(db.id)) return false;
        const match =
          db.subDbId === m.id ||
          db.subDbId?.toLowerCase() === m.code?.toLowerCase() ||
          (isPrimary &&
            (db.subDbId?.toUpperCase() === 'MSB' || db.subDbId === 'msb-main'));
        if (match) assignedDbIds.add(db.id);
        return match;
      });

      return {
        msb: m,
        cbNodes,
        subNodes,
        directDbs,
      };
    });

    // Catch any orphan Cable/Busducts, Sub-DBs, or DBs cleanly so no board is ever hidden
    const orphanCbs = sortedCbs.filter((cb) => !assignedCbIds.has(cb.id));
    if (orphanCbs.length > 0 && msbNodes.length > 0) {
      orphanCbs.forEach((cb) => {
        const cbSubDbs = sortedSubDbs.filter((sb) => {
          if (assignedSubDbIds.has(sb.id)) return false;
          const match =
            sb.cableBusductId === cb.id ||
            sb.cableBusductId?.toLowerCase() === cb.code?.toLowerCase();
          if (match) assignedSubDbIds.add(sb.id);
          return match;
        });
        const cbSubNodes = cbSubDbs.map((sb) => {
          const childDbs = sortedDbs.filter((db) => {
            if (assignedDbIds.has(db.id)) return false;
            const match =
              db.subDbId === sb.id ||
              db.subDbId?.toLowerCase() === sb.code?.toLowerCase();
            if (match) assignedDbIds.add(db.id);
            return match;
          });
          return { subDb: sb, dbs: childDbs };
        });
        const cbDirectDbs = sortedDbs.filter((db) => {
          if (assignedDbIds.has(db.id)) return false;
          const match =
            db.subDbId === cb.id ||
            db.subDbId?.toLowerCase() === cb.code?.toLowerCase();
          if (match) assignedDbIds.add(db.id);
          return match;
        });
        msbNodes[0].cbNodes.push({ cb, subNodes: cbSubNodes, directDbs: cbDirectDbs });
      });
    }

    const orphanSubDbs = sortedSubDbs.filter((sb) => !assignedSubDbIds.has(sb.id));
    if (orphanSubDbs.length > 0 && msbNodes.length > 0) {
      orphanSubDbs.forEach((sb) => {
        const childDbs = sortedDbs.filter((db) => {
          if (assignedDbIds.has(db.id)) return false;
          const match =
            db.subDbId === sb.id ||
            db.subDbId?.toLowerCase() === sb.code?.toLowerCase();
          if (match) assignedDbIds.add(db.id);
          return match;
        });
        msbNodes[0].subNodes.push({ subDb: sb, dbs: childDbs });
      });
    }

    const orphanDbs = sortedDbs.filter((db) => !assignedDbIds.has(db.id));
    if (orphanDbs.length > 0 && msbNodes.length > 0) {
      msbNodes[0].directDbs.push(...orphanDbs);
    }

    return msbNodes;
  }, [sortedMsbs, sortedCbs, sortedSubDbs, sortedDbs]);

  // Auto-expand ancestor branches when navigating to any MSB / CableBusduct / Sub-DB / DB
  useEffect(() => {
    const ensureMsbExpanded = (msbRef?: string) => {
      const parentMsb =
        msbs.find(
          (m) => m.id === msbRef || m.code?.toLowerCase() === msbRef?.toLowerCase()
        ) || msbs[0];
      if (parentMsb) {
        setCollapsedMsbs((prev) =>
          prev[parentMsb.id] ? { ...prev, [parentMsb.id]: false } : prev
        );
      }
    };

    if (activeTab === 'DB' && selectedDbId) {
      const targetDb = dbs.find((d) => d.id === selectedDbId);
      if (!targetDb) return;
      const parentSub = subDbs.find(
        (s) =>
          s.id === targetDb.subDbId ||
          s.code?.toLowerCase() === targetDb.subDbId?.toLowerCase()
      );
      if (parentSub) {
        setExpandedSubDbs((prev) =>
          prev[parentSub.id] ? prev : { ...prev, [parentSub.id]: true }
        );
        if (parentSub.cableBusductId) {
          const parentCb = cableBusducts.find(
            (c) =>
              c.id === parentSub.cableBusductId ||
              c.code?.toLowerCase() === parentSub.cableBusductId?.toLowerCase()
          );
          if (parentCb) {
            setExpandedCbs((prev) =>
              prev[parentCb.id] ? prev : { ...prev, [parentCb.id]: true }
            );
            ensureMsbExpanded(parentCb.msbId);
            return;
          }
        }
        ensureMsbExpanded(parentSub.msbId);
        return;
      }

      const parentCb = cableBusducts.find(
        (c) =>
          c.id === targetDb.subDbId ||
          c.code?.toLowerCase() === targetDb.subDbId?.toLowerCase()
      );
      if (parentCb) {
        setExpandedCbs((prev) =>
          prev[parentCb.id] ? prev : { ...prev, [parentCb.id]: true }
        );
        ensureMsbExpanded(parentCb.msbId);
        return;
      }

      ensureMsbExpanded(targetDb.subDbId);
    } else if (activeTab === 'SUBDB' && selectedSubDbId) {
      const targetSub = subDbs.find((s) => s.id === selectedSubDbId);
      if (targetSub) {
        if (targetSub.cableBusductId) {
          const parentCb = cableBusducts.find(
            (c) =>
              c.id === targetSub.cableBusductId ||
              c.code?.toLowerCase() === targetSub.cableBusductId?.toLowerCase()
          );
          if (parentCb) {
            setExpandedCbs((prev) =>
              prev[parentCb.id] ? prev : { ...prev, [parentCb.id]: true }
            );
            ensureMsbExpanded(parentCb.msbId);
            return;
          }
        }
        ensureMsbExpanded(targetSub.msbId);
      }
    } else if (activeTab === 'CABLE_BUSDUCT' && selectedCableBusductId) {
      const targetCb = cableBusducts.find((c) => c.id === selectedCableBusductId);
      if (targetCb) {
        ensureMsbExpanded(targetCb.msbId);
      }
    }
  }, [
    activeTab,
    selectedDbId,
    selectedSubDbId,
    selectedCableBusductId,
    selectedMsbId,
    dbs,
    subDbs,
    cableBusducts,
    msbs,
  ]);

  // Keep selected item scrolled into view
  useEffect(() => {
    if (activeItemRef.current) {
      activeItemRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [activeTab, selectedMsbId, selectedCableBusductId, selectedSubDbId, selectedDbId, tierFilter]);

  const q = searchQuery.trim().toLowerCase();

  const matchesText = (
    code?: string,
    name?: string,
    location?: string,
    fedFrom?: string
  ) => {
    if (!q) return true;
    return (
      (code || '').toLowerCase().includes(q) ||
      (name || '').toLowerCase().includes(q) ||
      (location || '').toLowerCase().includes(q) ||
      (fedFrom ? `fed from ${fedFrom}`.toLowerCase().includes(q) : false)
    );
  };

  const filterSubNodes = (
    nodes: SubNodeItem[],
    parentCode: string,
    parentMatched: boolean
  ): SubNodeItem[] =>
    nodes
      .map((sn) => {
        const subMatch = matchesText(
          sn.subDb.code,
          sn.subDb.location,
          parentCode
        );
        const matchingDbs = sn.dbs.filter((db) =>
          matchesText(db.code, db.location, sn.subDb.code)
        );
        if (parentMatched || subMatch || matchingDbs.length > 0) {
          return {
            subDb: sn.subDb,
            dbs: parentMatched || subMatch ? sn.dbs : matchingDbs,
          };
        }
        return null;
      })
      .filter((x): x is SubNodeItem => x !== null);

  // Filtered view preserves parent hierarchy for any matching child
  const filteredTree = useMemo<MsbNodeItem[]>(() => {
    if (!q) return tree;
    return tree
      .map((msbNode) => {
        const msbMatch = matchesText(
          msbNode.msb.code,
          msbNode.msb.location
        );

        const filteredCbs = msbNode.cbNodes
          .map((cn) => {
            const cbMatch = matchesText(
              cn.cb.code,
              cn.cb.location,
              msbNode.msb.code
            );
            const filteredCbSubs = filterSubNodes(
              cn.subNodes,
              cn.cb.code,
              msbMatch || cbMatch
            );
            const matchingCbDirectDbs =
              msbMatch || cbMatch
                ? cn.directDbs
                : cn.directDbs.filter((db) =>
                    matchesText(db.code, db.location, cn.cb.code)
                  );
            if (
              msbMatch ||
              cbMatch ||
              filteredCbSubs.length > 0 ||
              matchingCbDirectDbs.length > 0
            ) {
              return {
                cb: cn.cb,
                subNodes: filteredCbSubs,
                directDbs: matchingCbDirectDbs,
              };
            }
            return null;
          })
          .filter((x): x is CbNodeItem => x !== null);

        const filteredSubs = filterSubNodes(
          msbNode.subNodes,
          msbNode.msb.code,
          msbMatch
        );

        const matchingDirectDbs = msbMatch
          ? msbNode.directDbs
          : msbNode.directDbs.filter((db) =>
              matchesText(db.code, db.location, msbNode.msb.code)
            );

        if (
          msbMatch ||
          filteredCbs.length > 0 ||
          filteredSubs.length > 0 ||
          matchingDirectDbs.length > 0
        ) {
          return {
            msb: msbNode.msb,
            cbNodes: filteredCbs,
            subNodes: filteredSubs,
            directDbs: matchingDirectDbs,
          };
        }
        return null;
      })
      .filter((x): x is MsbNodeItem => x !== null);
  }, [tree, q]);

  const filteredMsbList = useMemo(() => {
    return tree.filter((msbNode) =>
      matchesText(msbNode.msb.code, undefined, msbNode.msb.location)
    );
  }, [tree, q]);

  const filteredBcList = useMemo(() => {
    return sortedCbs
      .map((cb) => {
        const parentMsb =
          sortedMsbs.find(
            (m) =>
              m.id === cb.msbId || m.code?.toLowerCase() === cb.msbId?.toLowerCase()
          ) || sortedMsbs[0];
        const parentCode = parentMsb?.code || 'MSB';
        return { cb, parentMsbId: parentMsb?.id, parentCode };
      })
      .filter(({ cb, parentCode }) =>
        matchesText(cb.code, undefined, cb.location, parentCode)
      );
  }, [sortedCbs, sortedMsbs, q]);

  const filteredSubDbList = useMemo(() => {
    return sortedSubDbs
      .map((subDb) => {
        const parentCb = subDb.cableBusductId
          ? sortedCbs.find(
              (c) =>
                c.id === subDb.cableBusductId ||
                c.code?.toLowerCase() === subDb.cableBusductId?.toLowerCase()
            )
          : undefined;
        const msbRef = parentCb?.msbId || subDb.msbId;
        const parentMsb =
          sortedMsbs.find(
            (m) => m.id === msbRef || m.code?.toLowerCase() === msbRef?.toLowerCase()
          ) || sortedMsbs[0];
        const parentCode = parentCb ? parentCb.code : parentMsb?.code || 'MSB';
        const childCount = sortedDbs.filter(
          (d) =>
            d.subDbId === subDb.id ||
            d.subDbId?.toLowerCase() === subDb.code?.toLowerCase()
        ).length;
        return {
          subDb,
          parentMsbId: parentMsb?.id || sortedMsbs[0]?.id || '',
          parentCbId: parentCb?.id,
          parentCode,
          childCount,
        };
      })
      .filter(({ subDb, parentCode }) =>
        matchesText(subDb.code, undefined, subDb.location, parentCode)
      );
  }, [sortedSubDbs, sortedCbs, sortedMsbs, sortedDbs, q]);

  const filteredDbList = useMemo(() => {
    return sortedDbs
      .map((db) => {
        const parentSub = sortedSubDbs.find(
          (s) =>
            s.id === db.subDbId ||
            s.code?.toLowerCase() === db.subDbId?.toLowerCase()
        );
        if (parentSub) {
          const parentCb = parentSub.cableBusductId
            ? sortedCbs.find(
                (c) =>
                  c.id === parentSub.cableBusductId ||
                  c.code?.toLowerCase() === parentSub.cableBusductId?.toLowerCase()
              )
            : undefined;
          const msbRef = parentCb?.msbId || parentSub.msbId;
          const parentMsb =
            sortedMsbs.find(
              (m) => m.id === msbRef || m.code?.toLowerCase() === msbRef?.toLowerCase()
            ) || sortedMsbs[0];
          return {
            db,
            parentCode: parentSub.code,
            parentSubDbId: parentSub.id,
            parentMsbId: parentMsb?.id,
            parentCbId: parentCb?.id,
          };
        }

        const parentCb = sortedCbs.find(
          (c) =>
            c.id === db.subDbId ||
            c.code?.toLowerCase() === db.subDbId?.toLowerCase()
        );
        if (parentCb) {
          const parentMsb =
            sortedMsbs.find(
              (m) =>
                m.id === parentCb.msbId ||
                m.code?.toLowerCase() === parentCb.msbId?.toLowerCase()
            ) || sortedMsbs[0];
          return {
            db,
            parentCode: parentCb.code,
            parentSubDbId: undefined,
            parentMsbId: parentMsb?.id,
            parentCbId: parentCb.id,
          };
        }

        const parentMsb =
          sortedMsbs.find(
            (m) =>
              m.id === db.subDbId ||
              m.code?.toLowerCase() === db.subDbId?.toLowerCase()
          ) || sortedMsbs[0];
        return {
          db,
          parentCode: parentMsb?.code || 'MSB',
          parentSubDbId: undefined,
          parentMsbId: parentMsb?.id,
          parentCbId: undefined,
        };
      })
      .filter(({ db, parentCode }) =>
        matchesText(db.code, undefined, db.location, parentCode)
      );
  }, [sortedDbs, sortedSubDbs, sortedCbs, sortedMsbs, q]);

  const areAllExpanded = useMemo(() => {
    const anyMsbCollapsed = sortedMsbs.some((m) => collapsedMsbs[m.id]);
    const anyCbCollapsed = sortedCbs.some((cb) => {
      const hasChildren =
        sortedSubDbs.some((sb) => sb.cableBusductId === cb.id || sb.cableBusductId === cb.code) ||
        sortedDbs.some((d) => d.subDbId === cb.id || d.subDbId === cb.code);
      return hasChildren && !expandedCbs[cb.id];
    });
    const anySubCollapsed = sortedSubDbs.some(
      (sb) =>
        dbs.some((d) => d.subDbId === sb.id || d.subDbId === sb.code) &&
        !expandedSubDbs[sb.id]
    );
    return !anyMsbCollapsed && !anyCbCollapsed && !anySubCollapsed;
  }, [sortedMsbs, sortedCbs, sortedSubDbs, sortedDbs, dbs, collapsedMsbs, expandedCbs, expandedSubDbs]);

  const handleToggleExpandAll = () => {
    if (areAllExpanded) {
      setCollapsedMsbs({});
      setExpandedCbs({});
      setExpandedSubDbs({});
    } else {
      setCollapsedMsbs({});
      const allCbs: Record<string, boolean> = {};
      sortedCbs.forEach((cb) => {
        allCbs[cb.id] = true;
      });
      setExpandedCbs(allCbs);
      const allSubs: Record<string, boolean> = {};
      sortedSubDbs.forEach((sb) => {
        allSubs[sb.id] = true;
      });
      setExpandedSubDbs(allSubs);
    }
  };

  const renderDbButton = (
    db: DistributionBoard,
    parentCode: string,
    onClickDb: () => void,
    indentClass: string = 'pl-6',
    draggableNode?: DragNode
  ) => {
    const isDbSelected = activeTab === 'DB' && db.id === selectedDbId;
    const isDraggingThis = draggedNode?.kind === 'DB' && draggedNode.id === db.id;
    return (
      <button
        key={db.id}
        ref={isDbSelected ? activeItemRef : undefined}
        type="button"
        draggable={Boolean(draggableNode && onReparentDb)}
        onDragStart={
          draggableNode && onReparentDb ? (e) => handleNodeDragStart(e, draggableNode) : undefined
        }
        onDragEnd={draggableNode ? clearDragState : undefined}
        onClick={onClickDb}
        className={`w-full text-left ${indentClass} pr-2.5 py-0.5 border-l-2 transition-colors ${
          draggableNode && onReparentDb ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        } flex items-center justify-between gap-1.5 min-w-0 ${
          isDraggingThis
            ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-l-amber-500 border-dashed'
            : isDbSelected
            ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
            : 'bg-white dark:bg-[#070a0f] border-l-transparent hover:bg-slate-100 dark:hover:bg-[#111a28] hover:border-l-sky-600 dark:hover:border-l-[#38bdf8] text-slate-900 dark:text-[#f0f4f8]'
        }`}
        title={
          draggableNode && onReparentDb
            ? `${db.code} fed from ${parentCode} (drag onto a BC or Sub-DB to re-parent)`
            : `${db.code} fed from ${parentCode}`
        }
      >
        <div className={`flex items-baseline gap-1 min-w-0 flex-1 pl-2 border-l ${isDbSelected ? 'border-black/25' : 'border-slate-300 dark:border-white/15'}`}>
          <span
            className={`font-mono text-[11px] truncate max-w-[60%] shrink-0 ${
              isDbSelected ? 'font-bold text-black' : 'font-bold text-slate-900 dark:text-[#f0f4f8]'
            }`}
          >
            {db.code}
          </span>
          <span
            className={`text-[10px] font-normal truncate min-w-0 flex-1 ${
              isDbSelected ? 'text-black/75' : 'text-slate-500 dark:text-[#f0f4f8]/50'
            }`}
          >
            fed from <span className="font-mono">{parentCode}</span>
          </span>
          {db.voltageDropStatus === 'EXCEEDED' && (
            <span
              title={`Voltage drop exceeds allowable limit: ${(db.voltageDropPercent ?? 0).toFixed(2)}% > ${(db.allowableVoltageDropPercent ?? 4).toFixed(2)}%`}
              className={`inline-flex items-center shrink-0 self-center ${
                isDbSelected ? 'text-rose-900' : 'text-rose-600 dark:text-[#fb7185]'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
            </span>
          )}
        </div>
        <span
          className={`font-mono text-[11px] tabular-nums shrink-0 ${
            isDbSelected ? 'font-bold text-black' : 'font-medium text-amber-700 dark:text-[#ffb800]'
          }`}
        >
          {db.maximumDemandKW.toFixed(1)} kW
        </span>
      </button>
    );
  };

  const renderSubDbNode = (
    { subDb, dbs: childDbs }: SubNodeItem,
    parentCode: string,
    msbId: string,
    parentCbId?: string,
    nestedUnderCb: boolean = false
  ) => {
    const isSubExpanded = q ? true : !!expandedSubDbs[subDb.id];
    const isSubSelected = activeTab === 'SUBDB' && subDb.id === selectedSubDbId;
    const hasDbs = childDbs.length > 0;
    const subDragNode: DragNode = {
      kind: 'SUBDB',
      id: subDb.id,
      currentParentId: parentCbId || msbId,
      currentMsbId: msbId,
    };
    const subDropTarget: DropTarget = { kind: 'SUBDB', id: subDb.id };
    const isDraggingThisSub = draggedNode?.kind === 'SUBDB' && draggedNode.id === subDb.id;
    const isValidDropOnSub = dropTarget?.kind === 'SUBDB' && dropTarget.id === subDb.id;
    const isInvalidDropOnSub = invalidDropTarget?.kind === 'SUBDB' && invalidDropTarget.id === subDb.id;

    return (
      <div key={subDb.id}>
        {/* LEVEL 2: SUB-DB */}
        <div
          draggable={Boolean(onReparentSubDb)}
          onDragStart={onReparentSubDb ? (e) => handleNodeDragStart(e, subDragNode) : undefined}
          onDragEnd={clearDragState}
          onDragOver={(e) => handleTargetDragOver(e, subDropTarget)}
          onDragLeave={() => handleTargetDragLeave(subDropTarget)}
          onDrop={(e) => handleTargetDrop(e, subDropTarget)}
          className={`flex items-center gap-1 pr-2.5 ${
            nestedUnderCb ? 'pl-5' : 'pl-3.5'
          } py-0.5 border-l-2 transition-colors ${
            isDraggingThisSub
              ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-l-amber-500'
              : isValidDropOnSub
              ? 'bg-emerald-100/90 dark:bg-[#053320] ring-2 ring-inset ring-emerald-500 dark:ring-[#34d399] border-l-emerald-600 dark:border-l-[#34d399] text-emerald-950 dark:text-[#d1fae5]'
              : isInvalidDropOnSub
              ? 'bg-rose-50/70 dark:bg-[#2a0812]/60 ring-1 ring-inset ring-rose-400/70 dark:ring-[#fb7185]/60 border-l-rose-500'
              : isSubSelected
              ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
              : 'bg-sky-50 dark:bg-[#05182e] hover:bg-sky-100 dark:hover:bg-[#082445] border-l-sky-600 dark:border-l-[#38bdf8] text-sky-950 dark:text-[#e0f2fe]'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              setExpandedSubDbs((prev) => ({
                ...prev,
                [subDb.id]: !prev[subDb.id],
              }))
            }
            disabled={!hasDbs}
            aria-label={isSubExpanded ? `Collapse ${subDb.code}` : `Expand ${subDb.code}`}
            className={`p-0.5 shrink-0 transition-colors ${
              !hasDbs
                ? 'opacity-25 cursor-default'
                : isSubSelected
                ? 'text-black hover:bg-black/15 cursor-pointer'
                : 'text-sky-700 dark:text-[#38bdf8] hover:text-sky-950 dark:hover:text-white hover:bg-sky-200/70 dark:hover:bg-white/10 cursor-pointer'
            }`}
          >
            {isSubExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            ref={isSubSelected ? activeItemRef : undefined}
            type="button"
            onClick={() => onSelectSubDb(subDb.id, msbId, parentCbId)}
            className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
            title={`${subDb.code} fed from ${parentCode}`}
          >
            <div className="flex items-baseline gap-1 min-w-0 flex-1">
              <span
                className={`font-mono text-[11.5px] truncate max-w-[60%] shrink-0 ${
                  isSubSelected ? 'font-bold text-black' : 'font-bold text-sky-800 dark:text-[#38bdf8]'
                }`}
              >
                {subDb.code}
              </span>
              <span
                className={`text-[10px] font-mono truncate min-w-0 flex-1 ${
                  isSubSelected ? 'text-black/75' : 'text-sky-700/75 dark:text-[#38bdf8]/70'
                }`}
              >
                {childDbs.length} DB{childDbs.length === 1 ? '' : 's'}
              </span>
              {subDb.voltageDropStatus === 'EXCEEDED' && (
                <span
                  title={`Voltage drop exceeds limit: ${(subDb.voltageDropPercent ?? 0).toFixed(2)}%`}
                  className={`inline-flex items-center shrink-0 self-center ${
                    isSubSelected ? 'text-rose-900' : 'text-rose-600 dark:text-[#fb7185]'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                </span>
              )}
            </div>

            <span
              className={`font-mono text-[11px] tabular-nums shrink-0 ${
                isSubSelected ? 'font-bold text-black' : 'font-bold text-slate-900 dark:text-[#f0f4f8]'
              }`}
            >
              {subDb.maximumDemandKW.toFixed(1)} kW
            </span>
          </button>
        </div>

        {/* LEVEL 3: FINAL DBs NESTED UNDER SUB-DB */}
        {isSubExpanded && hasDbs && (
          <div className="border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#070a0f] divide-y divide-slate-200 dark:divide-white/[0.06]">
            {childDbs.map((db) =>
              renderDbButton(
                db,
                subDb.code,
                () => onSelectDb(db.id, subDb.id, msbId, parentCbId),
                nestedUnderCb ? 'pl-8' : 'pl-6',
                {
                  kind: 'DB',
                  id: db.id,
                  currentParentId: subDb.id,
                  currentMsbId: msbId,
                }
              )
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="Electrical hierarchy navigation"
      className="w-full lg:w-[248px] xl:w-[268px] 2xl:w-[280px] shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none flex flex-col overflow-hidden max-h-72 lg:max-h-none lg:h-full lg:min-h-0 order-first lg:order-none"
    >
      {/* Project Metadata Panel (above Navigation header) */}
      <div className="px-2.5 py-1.5 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 space-y-1 shrink-0">
        <div className="grid grid-cols-[50px_1fr] items-center gap-1.5">
          <label
            htmlFor="sidebar-project-name"
            className="text-[11px] font-mono font-semibold text-slate-600 dark:text-white/65 whitespace-nowrap"
          >
            Project
          </label>
          <input
            id="sidebar-project-name"
            type="text"
            value={projectName}
            onChange={(e) => onUpdateProjectMetadata?.({ name: e.target.value })}
            placeholder="New Project"
            className="w-full h-[22px] px-1.5 text-[11px] font-mono bg-white dark:bg-[#070a0f] border border-slate-300 dark:border-white/28 text-slate-900 dark:text-[#f0f4f8] placeholder:text-slate-400 dark:placeholder:text-white/35 focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800]"
          />
        </div>
        <div className="grid grid-cols-[50px_1fr] items-center gap-1.5">
          <label
            htmlFor="sidebar-job-no"
            className="text-[11px] font-mono font-semibold text-slate-600 dark:text-white/65 whitespace-nowrap"
          >
            Job no.
          </label>
          <input
            id="sidebar-job-no"
            type="text"
            value={projectJobNo}
            onChange={(e) => onUpdateProjectMetadata?.({ jobNo: e.target.value })}
            placeholder=""
            className="w-full h-[22px] px-1.5 text-[11px] font-mono bg-white dark:bg-[#070a0f] border border-slate-300 dark:border-white/28 text-slate-900 dark:text-[#f0f4f8] placeholder:text-slate-400 dark:placeholder:text-white/35 focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800]"
          />
        </div>
        <div className="grid grid-cols-[50px_1fr] items-center gap-1.5">
          <label
            htmlFor="sidebar-project-date"
            className="text-[11px] font-mono font-semibold text-slate-600 dark:text-white/65 whitespace-nowrap"
          >
            Date
          </label>
          <input
            id="sidebar-project-date"
            type="date"
            value={projectDate}
            onChange={(e) => onUpdateProjectMetadata?.({ date: e.target.value })}
            className="w-full h-[22px] px-1.5 text-[11px] font-mono bg-white dark:bg-[#070a0f] border border-slate-300 dark:border-white/28 text-slate-900 dark:text-[#f0f4f8] focus:outline-none focus:border-amber-600 dark:focus:border-[#ffb800] dark:[color-scheme:dark]"
          />
        </div>
      </div>

      {/* Docked Sidebar Header: Tier Filter Dropdown + Action Buttons */}
      <div className="px-2.5 py-2 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 shrink-0">
        <div className="flex items-center gap-1.5">
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as SidebarTierFilter)}
            aria-label="Filter navigation by board tier"
            title="Filter navigation list by tier"
            className="flex-1 min-w-0 h-[26px] bg-white dark:bg-[#070a0f] border border-slate-300 dark:border-white/28 hover:border-slate-400 dark:hover:border-white/50 focus:border-amber-600 dark:focus:border-[#ffb800] px-2 text-[11px] font-mono font-bold text-slate-900 dark:text-[#f0f4f8] focus:outline-none cursor-pointer"
          >
            <option value="ALL" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">ALL</option>
            <option value="MSB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">MSB</option>
            <option value="BC" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">BC</option>
            <option value="SUBDB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">SUBDB</option>
            <option value="DB" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">DB</option>
          </select>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleExpandAll}
              disabled={tierFilter !== 'ALL'}
              className="w-[26px] h-[26px] text-slate-600 dark:text-[#f0f4f8]/75 hover:text-amber-700 dark:hover:text-[#ffb800] hover:border-amber-600 dark:hover:border-[#ffb800] disabled:opacity-35 disabled:cursor-not-allowed border border-slate-300 dark:border-white/28 bg-white dark:bg-[#0b0f17] transition-colors cursor-pointer flex items-center justify-center"
              title={
                tierFilter !== 'ALL'
                  ? 'Expand / Collapse applies in ALL hierarchy view'
                  : areAllExpanded
                  ? 'Collapse branches'
                  : 'Expand all hierarchy levels'
              }
              aria-label={areAllExpanded ? 'Collapse all branches' : 'Expand all branches'}
            >
              {areAllExpanded ? (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronsUpDown className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onAddActive}
              className="w-[26px] h-[26px] text-amber-700 dark:text-[#ffb800] hover:bg-[#ffb800] hover:text-black border border-amber-500 dark:border-[#ffb800]/60 bg-amber-50 dark:bg-[#0b0f17] transition-colors cursor-pointer flex items-center justify-center"
              title={`Add ${activeEntityLabel}`}
              aria-label={`Add ${activeEntityLabel}`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onDuplicateActive}
              disabled={!activeEntityCode}
              className="w-[26px] h-[26px] text-slate-600 dark:text-[#f0f4f8]/75 hover:text-amber-700 dark:hover:text-[#ffb800] hover:border-amber-600 dark:hover:border-[#ffb800] disabled:opacity-35 disabled:cursor-not-allowed border border-slate-300 dark:border-white/28 bg-white dark:bg-[#0b0f17] transition-colors cursor-pointer flex items-center justify-center"
              title={`Duplicate ${activeEntityLabel} (${activeEntityCode})`}
              aria-label={`Duplicate ${activeEntityLabel}`}
            >
              <Copy className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!canDeleteActive) return;

                const activeId =
                  activeTab === 'MSB'
                    ? selectedMsbId
                    : activeTab === 'CABLE_BUSDUCT'
                    ? selectedCableBusductId
                    : activeTab === 'SUBDB'
                    ? selectedSubDbId
                    : selectedDbId;

                let nextSelection: SidebarSelectionTarget | undefined;

                if (tierFilter === 'MSB') {
                  const rows: SidebarSelectionTarget[] = filteredMsbList.map(({ msb }) => ({
                    kind: 'MSB',
                    id: msb.id,
                  }));
                  const idx = rows.findIndex(
                    (r) => r.kind === activeTab && r.id === activeId
                  );
                  if (idx !== -1) {
                    nextSelection = rows[idx + 1] ?? rows[idx - 1];
                  }
                } else if (tierFilter === 'BC') {
                  const rows: SidebarSelectionTarget[] = filteredBcList.map(
                    ({ cb, parentMsbId }) => ({
                      kind: 'CABLE_BUSDUCT',
                      id: cb.id,
                      parentMsbId,
                    })
                  );
                  const idx = rows.findIndex(
                    (r) => r.kind === activeTab && r.id === activeId
                  );
                  if (idx !== -1) {
                    nextSelection = rows[idx + 1] ?? rows[idx - 1];
                  }
                } else if (tierFilter === 'SUBDB') {
                  const rows: SidebarSelectionTarget[] = filteredSubDbList.map(
                    ({ subDb, parentMsbId, parentCbId }) => ({
                      kind: 'SUBDB',
                      id: subDb.id,
                      parentMsbId,
                      parentCbId,
                    })
                  );
                  const idx = rows.findIndex(
                    (r) => r.kind === activeTab && r.id === activeId
                  );
                  if (idx !== -1) {
                    nextSelection = rows[idx + 1] ?? rows[idx - 1];
                  }
                } else if (tierFilter === 'DB') {
                  const rows: SidebarSelectionTarget[] = filteredDbList.map(
                    ({ db, parentSubDbId, parentMsbId, parentCbId }) => ({
                      kind: 'DB',
                      id: db.id,
                      parentSubDbId,
                      parentMsbId,
                      parentCbId,
                    })
                  );
                  const idx = rows.findIndex(
                    (r) => r.kind === activeTab && r.id === activeId
                  );
                  if (idx !== -1) {
                    nextSelection = rows[idx + 1] ?? rows[idx - 1];
                  }
                } else {
                  type TreeRowEntry = {
                    target: SidebarSelectionTarget;
                    msbId: string;
                    cbId?: string;
                    subDbId?: string;
                  };
                  const rows: TreeRowEntry[] = [];
                  filteredTree.forEach(({ msb, cbNodes, subNodes, directDbs }) => {
                    const isMsbExpanded = q ? true : !collapsedMsbs[msb.id];
                    rows.push({
                      target: { kind: 'MSB', id: msb.id },
                      msbId: msb.id,
                    });
                    if (!isMsbExpanded) return;

                    cbNodes.forEach(({ cb, subNodes: cbSubs, directDbs: cbDirectDbs }) => {
                      const isCbExpanded = q ? true : !!expandedCbs[cb.id];
                      rows.push({
                        target: { kind: 'CABLE_BUSDUCT', id: cb.id, parentMsbId: msb.id },
                        msbId: msb.id,
                        cbId: cb.id,
                      });
                      if (!isCbExpanded) return;

                      cbSubs.forEach(({ subDb, dbs: childDbs }) => {
                        const isSubExpanded = q ? true : !!expandedSubDbs[subDb.id];
                        rows.push({
                          target: {
                            kind: 'SUBDB',
                            id: subDb.id,
                            parentMsbId: msb.id,
                            parentCbId: cb.id,
                          },
                          msbId: msb.id,
                          cbId: cb.id,
                          subDbId: subDb.id,
                        });
                        if (!isSubExpanded) return;
                        childDbs.forEach((db) => {
                          rows.push({
                            target: {
                              kind: 'DB',
                              id: db.id,
                              parentSubDbId: subDb.id,
                              parentMsbId: msb.id,
                              parentCbId: cb.id,
                            },
                            msbId: msb.id,
                            cbId: cb.id,
                            subDbId: subDb.id,
                          });
                        });
                      });

                      cbDirectDbs.forEach((db) => {
                        rows.push({
                          target: {
                            kind: 'DB',
                            id: db.id,
                            parentMsbId: msb.id,
                            parentCbId: cb.id,
                          },
                          msbId: msb.id,
                          cbId: cb.id,
                        });
                      });
                    });

                    subNodes.forEach(({ subDb, dbs: childDbs }) => {
                      const isSubExpanded = q ? true : !!expandedSubDbs[subDb.id];
                      rows.push({
                        target: {
                          kind: 'SUBDB',
                          id: subDb.id,
                          parentMsbId: msb.id,
                        },
                        msbId: msb.id,
                        subDbId: subDb.id,
                      });
                      if (!isSubExpanded) return;
                      childDbs.forEach((db) => {
                        rows.push({
                          target: {
                            kind: 'DB',
                            id: db.id,
                            parentSubDbId: subDb.id,
                            parentMsbId: msb.id,
                          },
                          msbId: msb.id,
                          subDbId: subDb.id,
                        });
                      });
                    });

                    directDbs.forEach((db) => {
                      rows.push({
                        target: {
                          kind: 'DB',
                          id: db.id,
                          parentMsbId: msb.id,
                        },
                        msbId: msb.id,
                      });
                    });
                  });

                  const idx = rows.findIndex(
                    (r) => r.target.kind === activeTab && r.target.id === activeId
                  );
                  if (idx !== -1) {
                    const isInsideDeleted = (r: TreeRowEntry) => {
                      if (activeTab === 'MSB') return r.msbId === activeId;
                      if (activeTab === 'CABLE_BUSDUCT') return r.cbId === activeId;
                      if (activeTab === 'SUBDB') return r.subDbId === activeId;
                      return r.target.kind === 'DB' && r.target.id === activeId;
                    };
                    for (let i = idx + 1; i < rows.length; i++) {
                      if (!isInsideDeleted(rows[i])) {
                        nextSelection = rows[i].target;
                        break;
                      }
                    }
                    if (!nextSelection) {
                      for (let i = idx - 1; i >= 0; i--) {
                        if (!isInsideDeleted(rows[i])) {
                          nextSelection = rows[i].target;
                          break;
                        }
                      }
                    }
                  }
                }

                onDeleteActive(nextSelection);
              }}
              disabled={!canDeleteActive || !activeEntityCode}
              className="w-[26px] h-[26px] text-slate-600 dark:text-[#f0f4f8]/75 hover:text-rose-700 dark:hover:text-[#fb7185] hover:border-rose-500 dark:hover:border-[#fb7185] hover:bg-rose-50 dark:hover:bg-[#2a0812] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-white dark:disabled:hover:bg-[#0b0f17] disabled:hover:text-slate-600 dark:disabled:hover:text-[#f0f4f8]/75 disabled:hover:border-slate-300 dark:disabled:hover:border-white/28 border border-slate-300 dark:border-white/28 bg-white dark:bg-[#0b0f17] transition-colors cursor-pointer flex items-center justify-center"
              title={
                canDeleteActive
                  ? `Delete ${activeEntityLabel} (${activeEntityCode})`
                  : `Cannot delete the last ${activeEntityLabel}`
              }
              aria-label={`Delete ${activeEntityLabel}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Hierarchy Tree (ALL) or Tier-Filtered List */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-200 dark:divide-white/[0.12]">
        {tierFilter === 'MSB' ? (
          filteredMsbList.length === 0 ? (
            <div className="p-5 text-center text-xs font-mono text-slate-500 dark:text-[#f0f4f8]/55 space-y-1.5">
              <p>{q ? `No MSB boards matching "${searchQuery}".` : 'No MSB boards found.'}</p>
              {q && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Reset filter
                </button>
              )}
            </div>
          ) : (
            filteredMsbList.map(({ msb, cbNodes, subNodes, directDbs }) => {
              const isMsbSelected = activeTab === 'MSB' && msb.id === selectedMsbId;
              const summaryParts: string[] = [];
              if (cbNodes.length > 0) summaryParts.push(`${cbNodes.length} BC`);
              if (subNodes.length > 0) summaryParts.push(`${subNodes.length} Sub`);
              if (directDbs.length > 0) summaryParts.push(`${directDbs.length} Dir`);

              return (
                <button
                  key={msb.id}
                  ref={isMsbSelected ? activeItemRef : undefined}
                  type="button"
                  onClick={() => onSelectMsb(msb.id)}
                  className={`w-full text-left px-2.5 py-1 border-l-2 transition-colors cursor-pointer flex items-center justify-between gap-1.5 min-w-0 ${
                    isMsbSelected
                      ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
                      : 'bg-slate-50 dark:bg-[#080c14] hover:bg-slate-100 dark:hover:bg-[#111a28] border-l-amber-600 dark:border-l-[#ffb800] text-slate-900 dark:text-[#f0f4f8]'
                  }`}
                  title={msb.code}
                >
                  <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                    <span
                      className={`font-mono text-xs tracking-tight truncate font-bold ${
                        isMsbSelected ? 'text-black' : 'text-amber-700 dark:text-[#ffb800]'
                      }`}
                    >
                      {msb.code}
                    </span>
                    <span
                      className={`text-[10px] font-mono shrink-0 ${
                        isMsbSelected ? 'text-black/75 font-bold' : 'text-slate-500 dark:text-[#f0f4f8]/50'
                      }`}
                    >
                      {summaryParts.length > 0 ? summaryParts.join(' · ') : '0 Feeders'}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[11px] tabular-nums shrink-0 font-bold ${
                      isMsbSelected ? 'text-black' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {msb.totalPlantMaximumDemandKW.toFixed(1)} kW
                  </span>
                </button>
              );
            })
          )
        ) : tierFilter === 'BC' ? (
          filteredBcList.length === 0 ? (
            <div className="p-5 text-center text-xs font-mono text-slate-500 dark:text-[#f0f4f8]/55 space-y-1.5">
              <p>{q ? `No Branch-Cable items matching "${searchQuery}".` : 'No Branch-Cable items found.'}</p>
              {q ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Reset filter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setTierFilter('ALL')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Show all tiers
                </button>
              )}
            </div>
          ) : (
            filteredBcList.map(({ cb, parentMsbId, parentCode }) => {
              const isCbSelected =
                activeTab === 'CABLE_BUSDUCT' && cb.id === selectedCableBusductId;
              return (
                <button
                  key={cb.id}
                  ref={isCbSelected ? activeItemRef : undefined}
                  type="button"
                  onClick={() => onSelectCableBusduct?.(cb.id, parentMsbId)}
                  className={`w-full text-left px-2.5 py-0.5 border-l-2 transition-colors cursor-pointer flex items-center justify-between gap-1.5 min-w-0 ${
                    isCbSelected
                      ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
                      : 'bg-indigo-50 dark:bg-[#12102a] hover:bg-indigo-100 dark:hover:bg-[#19163b] border-l-indigo-600 dark:border-l-[#818cf8] text-indigo-950 dark:text-[#e0e7ff]'
                  }`}
                  title={`${cb.code} (Branch-Cable) fed from ${parentCode}`}
                >
                  <div className="flex items-baseline gap-1 min-w-0 flex-1">
                    <span
                      className={`font-mono text-[11.5px] truncate max-w-[60%] shrink-0 ${
                        isCbSelected ? 'font-bold text-black' : 'font-bold text-indigo-700 dark:text-[#a5b4fc]'
                      }`}
                    >
                      {cb.code}
                    </span>
                    <span
                      className={`text-[10px] font-normal truncate min-w-0 flex-1 ${
                        isCbSelected ? 'text-black/75' : 'text-indigo-700/75 dark:text-[#a5b4fc]/70'
                      }`}
                    >
                      fed from <span className="font-mono">{parentCode}</span>
                    </span>
                    {cb.voltageDropStatus === 'EXCEEDED' && (
                      <span
                        title={`Voltage drop exceeds limit: ${(cb.voltageDropPercent ?? 0).toFixed(2)}%`}
                        className={`inline-flex items-center shrink-0 self-center ${
                          isCbSelected ? 'text-rose-900' : 'text-rose-600 dark:text-[#fb7185]'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono text-[11px] tabular-nums shrink-0 ${
                      isCbSelected ? 'font-bold text-black' : 'font-bold text-slate-900 dark:text-[#f0f4f8]'
                    }`}
                  >
                    {cb.maximumDemandKW.toFixed(1)} kW
                  </span>
                </button>
              );
            })
          )
        ) : tierFilter === 'SUBDB' ? (
          filteredSubDbList.length === 0 ? (
            <div className="p-5 text-center text-xs font-mono text-slate-500 dark:text-[#f0f4f8]/55 space-y-1.5">
              <p>{q ? `No Sub-DB boards matching "${searchQuery}".` : 'No Sub-DB boards found.'}</p>
              {q ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Reset filter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setTierFilter('ALL')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Show all tiers
                </button>
              )}
            </div>
          ) : (
            filteredSubDbList.map(({ subDb, parentMsbId, parentCbId, parentCode, childCount }) => {
              const isSubSelected = activeTab === 'SUBDB' && subDb.id === selectedSubDbId;
              return (
                <button
                  key={subDb.id}
                  ref={isSubSelected ? activeItemRef : undefined}
                  type="button"
                  onClick={() => onSelectSubDb(subDb.id, parentMsbId, parentCbId)}
                  className={`w-full text-left px-2.5 py-0.5 border-l-2 transition-colors cursor-pointer flex items-center justify-between gap-1.5 min-w-0 ${
                    isSubSelected
                      ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
                      : 'bg-sky-50 dark:bg-[#05182e] hover:bg-sky-100 dark:hover:bg-[#082445] border-l-sky-600 dark:border-l-[#38bdf8] text-sky-950 dark:text-[#e0f2fe]'
                  }`}
                  title={`${subDb.code} fed from ${parentCode} (${childCount} DB${childCount === 1 ? '' : 's'})`}
                >
                  <div className="flex items-baseline gap-1 min-w-0 flex-1">
                    <span
                      className={`font-mono text-[11.5px] truncate max-w-[60%] shrink-0 ${
                        isSubSelected ? 'font-bold text-black' : 'font-bold text-sky-800 dark:text-[#38bdf8]'
                      }`}
                    >
                      {subDb.code}
                    </span>
                    <span
                      className={`text-[10px] font-normal truncate min-w-0 flex-1 ${
                        isSubSelected ? 'text-black/75' : 'text-sky-700/75 dark:text-[#38bdf8]/70'
                      }`}
                    >
                      fed from <span className="font-mono">{parentCode}</span>
                    </span>
                    {subDb.voltageDropStatus === 'EXCEEDED' && (
                      <span
                        title={`Voltage drop exceeds limit: ${(subDb.voltageDropPercent ?? 0).toFixed(2)}%`}
                        className={`inline-flex items-center shrink-0 self-center ${
                          isSubSelected ? 'text-rose-900' : 'text-rose-600 dark:text-[#fb7185]'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono text-[11px] tabular-nums shrink-0 ${
                      isSubSelected ? 'font-bold text-black' : 'font-bold text-slate-900 dark:text-[#f0f4f8]'
                    }`}
                  >
                    {subDb.maximumDemandKW.toFixed(1)} kW
                  </span>
                </button>
              );
            })
          )
        ) : tierFilter === 'DB' ? (
          filteredDbList.length === 0 ? (
            <div className="p-5 text-center text-xs font-mono text-slate-500 dark:text-[#f0f4f8]/55 space-y-1.5">
              <p>{q ? `No DB boards matching "${searchQuery}".` : 'No DB boards found.'}</p>
              {q ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Reset filter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setTierFilter('ALL')}
                  className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
                >
                  Show all tiers
                </button>
              )}
            </div>
          ) : (
            filteredDbList.map(({ db, parentCode, parentSubDbId, parentMsbId, parentCbId }) =>
              renderDbButton(
                db,
                parentCode,
                () => onSelectDb(db.id, parentSubDbId, parentMsbId, parentCbId),
                'pl-2.5'
              )
            )
          )
        ) : filteredTree.length === 0 ? (
          <div className="p-5 text-center text-xs font-mono text-slate-500 dark:text-[#f0f4f8]/55 space-y-1.5">
            <p>No boards matching &ldquo;{searchQuery}&rdquo;.</p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-amber-700 dark:text-[#ffb800] hover:underline font-bold cursor-pointer"
              >
                Reset filter
              </button>
            )}
          </div>
        ) : (
          filteredTree.map(({ msb, cbNodes, subNodes, directDbs }) => {
            const isMsbExpanded = q ? true : !collapsedMsbs[msb.id];
            const isMsbSelected = activeTab === 'MSB' && msb.id === selectedMsbId;
            const hasDownstreamChildren =
              cbNodes.length > 0 || subNodes.length > 0 || directDbs.length > 0;

            const summaryParts: string[] = [];
            if (cbNodes.length > 0) summaryParts.push(`${cbNodes.length} BC`);
            if (subNodes.length > 0) summaryParts.push(`${subNodes.length} Sub`);
            if (directDbs.length > 0) summaryParts.push(`${directDbs.length} Dir`);

            const msbDropTarget: DropTarget = { kind: 'MSB', id: msb.id };
            const isValidDropOnMsb = dropTarget?.kind === 'MSB' && dropTarget.id === msb.id;
            const isInvalidDropOnMsb = invalidDropTarget?.kind === 'MSB' && invalidDropTarget.id === msb.id;

            return (
              <div key={msb.id} className="bg-white dark:bg-[#070a0f]">
                {/* LEVEL 1: MSB */}
                <div
                  onDragOver={(e) => handleTargetDragOver(e, msbDropTarget)}
                  onDragLeave={() => handleTargetDragLeave(msbDropTarget)}
                  onDrop={(e) => handleTargetDrop(e, msbDropTarget)}
                  className={`flex items-center gap-1 pr-2.5 pl-1.5 py-1 border-l-2 transition-colors ${
                    isValidDropOnMsb
                      ? 'bg-emerald-100/90 dark:bg-[#053320] ring-2 ring-inset ring-emerald-500 dark:ring-[#34d399] border-l-emerald-600 dark:border-l-[#34d399] text-emerald-950 dark:text-[#d1fae5]'
                      : isInvalidDropOnMsb
                      ? 'bg-rose-50/70 dark:bg-[#2a0812]/60 ring-1 ring-inset ring-rose-400/70 dark:ring-[#fb7185]/60 border-l-rose-500'
                      : isMsbSelected
                      ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
                      : 'bg-slate-50 dark:bg-[#080c14] hover:bg-slate-100 dark:hover:bg-[#111a28] border-l-amber-600 dark:border-l-[#ffb800] text-slate-900 dark:text-[#f0f4f8]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedMsbs((prev) => ({
                        ...prev,
                        [msb.id]: !prev[msb.id],
                      }))
                    }
                    disabled={!hasDownstreamChildren}
                    aria-label={isMsbExpanded ? `Collapse ${msb.code}` : `Expand ${msb.code}`}
                    className={`p-0.5 shrink-0 transition-colors ${
                      !hasDownstreamChildren
                        ? 'opacity-0 pointer-events-none'
                        : isMsbSelected
                        ? 'text-black hover:bg-black/15 cursor-pointer'
                        : 'text-amber-700 dark:text-[#ffb800] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer'
                    }`}
                  >
                    {isMsbExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    ref={isMsbSelected ? activeItemRef : undefined}
                    type="button"
                    onClick={() => onSelectMsb(msb.id)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                    title={msb.code}
                  >
                    <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                      <span
                        className={`font-mono text-xs tracking-tight truncate font-bold ${
                          isMsbSelected ? 'text-black' : 'text-amber-700 dark:text-[#ffb800]'
                        }`}
                      >
                        {msb.code}
                      </span>
                      <span
                        className={`text-[10px] font-mono shrink-0 ${
                          isMsbSelected ? 'text-black/75 font-bold' : 'text-slate-500 dark:text-[#f0f4f8]/50'
                        }`}
                      >
                        {summaryParts.length > 0 ? summaryParts.join(' · ') : '0 Feeders'}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 font-bold ${
                        isMsbSelected ? 'text-black' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {msb.totalPlantMaximumDemandKW.toFixed(1)} kW
                    </span>
                  </button>
                </div>

                {/* DOWNSTREAM CHILDREN UNDER MSB */}
                {isMsbExpanded && hasDownstreamChildren && (
                  <div className="border-t border-slate-200 dark:border-white/[0.1] divide-y divide-slate-200 dark:divide-white/[0.06]">
                    {/* LEVEL 1.5: CABLE / BUSDUCT RISERS */}
                    {cbNodes.map(({ cb, subNodes: cbSubs, directDbs: cbDirectDbs }) => {
                      const isCbExpanded = q ? true : !!expandedCbs[cb.id];
                      const isCbSelected =
                        activeTab === 'CABLE_BUSDUCT' && cb.id === selectedCableBusductId;
                      const hasCbChildren = cbSubs.length > 0 || cbDirectDbs.length > 0;
                      const cbCountLabel = [
                        cbSubs.length > 0 ? `${cbSubs.length} Sub` : '',
                        cbDirectDbs.length > 0 ? `${cbDirectDbs.length} DB` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      const cbDragNode: DragNode = {
                        kind: 'CABLE_BUSDUCT',
                        id: cb.id,
                        currentParentId: msb.id,
                        currentMsbId: msb.id,
                      };
                      const cbDropTarget: DropTarget = { kind: 'CABLE_BUSDUCT', id: cb.id };
                      const isDraggingThisCb = draggedNode?.kind === 'CABLE_BUSDUCT' && draggedNode.id === cb.id;
                      const isValidDropOnCb = dropTarget?.kind === 'CABLE_BUSDUCT' && dropTarget.id === cb.id;
                      const isInvalidDropOnCb = invalidDropTarget?.kind === 'CABLE_BUSDUCT' && invalidDropTarget.id === cb.id;

                      return (
                        <div key={cb.id}>
                          <div
                            draggable={Boolean(onReparentCableBusduct)}
                            onDragStart={
                              onReparentCableBusduct
                                ? (e) => handleNodeDragStart(e, cbDragNode)
                                : undefined
                            }
                            onDragEnd={clearDragState}
                            onDragOver={(e) => handleTargetDragOver(e, cbDropTarget)}
                            onDragLeave={() => handleTargetDragLeave(cbDropTarget)}
                            onDrop={(e) => handleTargetDrop(e, cbDropTarget)}
                            className={`flex items-center gap-1 pr-2.5 pl-3.5 py-0.5 border-l-2 transition-colors ${
                              isDraggingThisCb
                                ? 'opacity-40 bg-amber-50 dark:bg-[#1a1303] border-l-amber-500'
                                : isValidDropOnCb
                                ? 'bg-emerald-100/90 dark:bg-[#053320] ring-2 ring-inset ring-emerald-500 dark:ring-[#34d399] border-l-emerald-600 dark:border-l-[#34d399] text-emerald-950 dark:text-[#d1fae5]'
                                : isInvalidDropOnCb
                                ? 'bg-rose-50/70 dark:bg-[#2a0812]/60 ring-1 ring-inset ring-rose-400/70 dark:ring-[#fb7185]/60 border-l-rose-500'
                                : isCbSelected
                                ? 'bg-[#ffb800] border-l-amber-900 dark:border-l-white text-black'
                                : 'bg-indigo-50 dark:bg-[#12102a] hover:bg-indigo-100 dark:hover:bg-[#19163b] border-l-indigo-600 dark:border-l-[#818cf8] text-indigo-950 dark:text-[#e0e7ff]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCbs((prev) => ({
                                  ...prev,
                                  [cb.id]: !prev[cb.id],
                                }))
                              }
                              disabled={!hasCbChildren}
                              aria-label={
                                isCbExpanded ? `Collapse ${cb.code}` : `Expand ${cb.code}`
                              }
                              className={`p-0.5 shrink-0 transition-colors ${
                                !hasCbChildren
                                  ? 'opacity-25 cursor-default'
                                  : isCbSelected
                                  ? 'text-black hover:bg-black/15 cursor-pointer'
                                  : 'text-indigo-700 dark:text-[#a5b4fc] hover:text-indigo-950 dark:hover:text-white hover:bg-indigo-200/70 dark:hover:bg-white/10 cursor-pointer'
                              }`}
                            >
                              {isCbExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              ref={isCbSelected ? activeItemRef : undefined}
                              type="button"
                              onClick={() => onSelectCableBusduct?.(cb.id, msb.id)}
                              className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left cursor-pointer"
                              title={`${cb.code} (Branch-Cable) fed from ${msb.code}`}
                            >
                              <div className="flex items-baseline gap-1 min-w-0 flex-1">
                                <span
                                  className={`font-mono text-[11.5px] truncate max-w-[60%] shrink-0 ${
                                    isCbSelected
                                      ? 'font-bold text-black'
                                      : 'font-bold text-indigo-700 dark:text-[#a5b4fc]'
                                  }`}
                                >
                                  {cb.code}
                                </span>
                                <span
                                  className={`text-[10px] font-mono truncate min-w-0 flex-1 ${
                                    isCbSelected ? 'text-black/75' : 'text-indigo-700/75 dark:text-[#a5b4fc]/70'
                                  }`}
                                >
                                  {cbCountLabel || '0 Feeders'}
                                </span>
                                {cb.voltageDropStatus === 'EXCEEDED' && (
                                  <span
                                    title={`Voltage drop exceeds limit: ${(cb.voltageDropPercent ?? 0).toFixed(2)}%`}
                                    className={`inline-flex items-center shrink-0 self-center ${
                                      isCbSelected ? 'text-rose-900' : 'text-rose-600 dark:text-[#fb7185]'
                                    }`}
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                  </span>
                                )}
                              </div>

                              <span
                                className={`font-mono text-[11px] tabular-nums shrink-0 ${
                                  isCbSelected
                                    ? 'font-bold text-black'
                                    : 'font-bold text-slate-900 dark:text-[#f0f4f8]'
                                }`}
                              >
                                {cb.maximumDemandKW.toFixed(1)} kW
                              </span>
                            </button>
                          </div>

                          {/* CHILDREN UNDER CABLE/BUSDUCT: SUB-DBs + DIRECT DBs */}
                          {isCbExpanded && hasCbChildren && (
                            <div className="border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#070a0f] divide-y divide-slate-200 dark:divide-white/[0.06]">
                              {cbSubs.map((subNode) =>
                                renderSubDbNode(subNode, cb.code, msb.id, cb.id, true)
                              )}
                              {cbDirectDbs.map((db) =>
                                renderDbButton(
                                  db,
                                  cb.code,
                                  () => onSelectDb(db.id, undefined, msb.id, cb.id),
                                  'pl-6',
                                  {
                                    kind: 'DB',
                                    id: db.id,
                                    currentParentId: cb.id,
                                    currentMsbId: msb.id,
                                  }
                                )
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* LEVEL 2: DIRECT SUB-DBs FED FROM MSB */}
                    {subNodes.map((subNode) =>
                      renderSubDbNode(subNode, msb.code, msb.id, undefined, false)
                    )}

                    {/* LEVEL 3: DIRECT DBs FED STRAIGHT FROM THIS MSB */}
                    {directDbs.map((db) =>
                      renderDbButton(
                        db,
                        msb.code,
                        () => onSelectDb(db.id, undefined, msb.id),
                        'pl-6',
                        {
                          kind: 'DB',
                          id: db.id,
                          currentParentId: msb.id,
                          currentMsbId: msb.id,
                        }
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
