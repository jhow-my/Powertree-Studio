import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  MainSwitchBoard,
  CableBusductBoard,
  SubDistributionBoard,
  DistributionBoard,
  MsbDirectLoad,
  VoltageSystem,
  CableDefinitionEntry,
  CableScheduleEntry,
  SldDrawingMetadata,
} from '../types/electrical';
import {
  getSubDbVoltageDropValidation,
  getDbVoltageDropValidation,
} from '../utils/electricalCalculations';
import {
  Zap,
  ArrowRight,
  GitMerge,
  LayoutGrid,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  FileCode2,
  SlidersHorizontal,
  X,
  Eye,
  Layers,
  Building2,
  Sun,
  Moon,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  FileStack,
} from 'lucide-react';
import {
  buildSldDrawingSet,
  SldHitbox,
  SldPrimitive,
  SldSheetMode,
} from '../utils/sldLayoutEngine';
import { exportSldToVectorPdf } from '../utils/sldPdfExporter';
import { exportSldToDxf } from '../utils/sldDxfExporter';

interface SingleLineDiagramProps {
  msb: MainSwitchBoard;
  msbs?: MainSwitchBoard[];
  onSelectMsbId?: (id: string) => void;
  cableBusducts?: CableBusductBoard[];
  subDbs: SubDistributionBoard[];
  dbs: DistributionBoard[];
  directLoads: MsbDirectLoad[];
  onNavigateToDb: (dbId: string) => void;
  onNavigateToSubDb: (subDbId: string) => void;
  onNavigateToCableBusduct?: (cbId: string) => void;
  onNavigateToMsb: (msbId?: string) => void;
  voltageSystem: VoltageSystem;
  projectName?: string;
  projectDescription?: string;
  client?: string;
  engineer?: string;
  cableDefinitions?: CableDefinitionEntry[];
  cableSchedule?: CableScheduleEntry[];
  drawingMetadata?: SldDrawingMetadata;
  onUpdateDrawingMetadata?: (meta: SldDrawingMetadata) => void;
  appTheme?: 'dark' | 'light';
}

/**
 * Render an SVG arc path from center + radius + start/end degrees (0=+X, 90=+Y)
 */
function describeSvgArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startAngle));
  const y1 = cy + r * Math.sin(rad(startAngle));
  const x2 = cx + r * Math.cos(rad(endAngle));
  const y2 = cy + r * Math.sin(rad(endAngle));
  const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export const SingleLineDiagram: React.FC<SingleLineDiagramProps> = ({
  msb,
  msbs,
  onSelectMsbId,
  cableBusducts = [],
  subDbs,
  dbs,
  directLoads,
  onNavigateToDb,
  onNavigateToSubDb,
  onNavigateToCableBusduct,
  onNavigateToMsb,
  voltageSystem,
  projectName = 'Electrical Distribution Project',
  projectDescription,
  client,
  engineer,
  cableDefinitions,
  cableSchedule,
  drawingMetadata,
  onUpdateDrawingMetadata,
  appTheme = 'dark',
}) => {
  const msbList = useMemo(() => {
    const list = msbs && msbs.length > 0 ? msbs : [msb];
    return list.filter(Boolean);
  }, [msbs, msb]);

  const isPrimaryMsb = msb.id === msbList[0]?.id;

  // View & CAD controls
  const [viewMode, setViewMode] = useState<'schematic' | 'compact'>('schematic');
  const [sheetMode, setSheetMode] = useState<SldSheetMode>('auto');
  const [activeSheetIndex, setActiveSheetIndex] = useState<number>(0);
  const [layoutMode, setLayoutMode] = useState<'auto' | 'riser' | 'spread'>('auto');
  const [groupTypicalFloors, setGroupTypicalFloors] = useState<boolean>(false);
  const [showMeteringAndRelays, setShowMeteringAndRelays] = useState<boolean>(true);
  const [showCableCallouts, setShowCableCallouts] = useState<boolean>(true);
  const [showBorderAndTitleBlock, setShowBorderAndTitleBlock] = useState<boolean>(true);
  const [theme, setTheme] = useState<'paper' | 'blueprint'>(appTheme === 'light' ? 'paper' : 'blueprint');

  useEffect(() => {
    setTheme(appTheme === 'light' ? 'paper' : 'blueprint');
  }, [appTheme]);

  // Pan & Zoom state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  // Interactive Selection & Title Block Modal state
  const [selectedHitbox, setSelectedHitbox] = useState<SldHitbox | null>(null);
  const [hoveredHitboxId, setHoveredHitboxId] = useState<string | null>(null);
  const [isTitleBlockModalOpen, setIsTitleBlockModalOpen] = useState<boolean>(false);
  const [metaDraft, setMetaDraft] = useState<SldDrawingMetadata>(() => drawingMetadata || {});

  // Sync draft when opening modal
  const openTitleBlockModal = () => {
    setMetaDraft(drawingMetadata || {});
    setIsTitleBlockModalOpen(true);
  };

  const handleSaveTitleBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (onUpdateDrawingMetadata) {
      onUpdateDrawingMetadata(metaDraft);
    }
    setIsTitleBlockModalOpen(false);
  };

  // Filtered boards for compact tree view
  const msbCableBusducts = useMemo(
    () =>
      cableBusducts.filter(
        (cb) => cb.msbId === msb.id || cb.msbId === msb.code || (!cb.msbId && isPrimaryMsb)
      ),
    [cableBusducts, msb, isPrimaryMsb]
  );

  const msbCbIdSet = useMemo(
    () => new Set(msbCableBusducts.map((c) => c.id)),
    [msbCableBusducts]
  );

  const msbSubDbs = useMemo(
    () =>
      subDbs.filter(
        (sb) =>
          (!sb.cableBusductId || !msbCbIdSet.has(sb.cableBusductId)) &&
          (sb.msbId === msb.id || sb.msbId === msb.code || (!sb.msbId && isPrimaryMsb))
      ),
    [subDbs, msb, isPrimaryMsb, msbCbIdSet]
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

  const msbDirectLoads = useMemo(
    () =>
      directLoads.filter(
        (l) => l.msbId === msb.id || l.msbId === msb.code || (!l.msbId && isPrimaryMsb)
      ),
    [directLoads, msb, isPrimaryMsb]
  );

  const sceneOptions = useMemo(
    () => ({
      projectName,
      projectDescription,
      client,
      engineer,
      msb,
      cableBusducts,
      subDbs,
      dbs,
      directLoads,
      voltageSystem,
      cableDefinitions,
      cableSchedule,
      drawingMetadata,
      layoutMode,
      sheetMode,
      sheetIndex: activeSheetIndex,
      groupTypicalFloors,
      showMeteringAndRelays,
      showCableCallouts,
      showBorderAndTitleBlock,
      theme,
      isPrimaryMsb,
    }),
    [
      projectName,
      projectDescription,
      client,
      engineer,
      msb,
      cableBusducts,
      subDbs,
      dbs,
      directLoads,
      voltageSystem,
      cableDefinitions,
      cableSchedule,
      drawingMetadata,
      layoutMode,
      sheetMode,
      activeSheetIndex,
      groupTypicalFloors,
      showMeteringAndRelays,
      showCableCallouts,
      showBorderAndTitleBlock,
      theme,
      isPrimaryMsb,
    ]
  );

  const drawingSet = useMemo(() => buildSldDrawingSet(sceneOptions), [sceneOptions]);
  const safeSheetIdx = Math.max(0, Math.min(drawingSet.sheets.length - 1, activeSheetIndex));
  const scene = drawingSet.sheets[safeSheetIdx];

  const handleSelectSheet = useCallback((idx: number) => {
    setActiveSheetIndex(idx);
    setSelectedHitbox(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Zoom / Pan handlers
  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      setZoom((z) => Math.min(8, Math.max(0.5, Number((z * factor).toFixed(2)))));
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-sld-hitbox="true"]')) return;
    setIsPanning(true);
    panOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panOriginRef.current) return;
    const dx = e.clientX - panOriginRef.current.x;
    const dy = e.clientY - panOriginRef.current.y;
    setPan({ x: panOriginRef.current.panX + dx, y: panOriginRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setIsPanning(false);
    panOriginRef.current = null;
  };

  const handleInspectHitbox = (hb: SldHitbox) => {
    setSelectedHitbox(hb);
  };

  const handleNavigateHitbox = (hb: SldHitbox) => {
    if (hb.targetType === 'DB') onNavigateToDb(hb.targetId);
    else if (hb.targetType === 'SUBDB') onNavigateToSubDb(hb.targetId);
    else if (hb.targetType === 'CABLE_BUSDUCT') onNavigateToCableBusduct?.(hb.targetId);
    else if (hb.targetType === 'MSB' || hb.targetType === 'TX' || hb.targetType === 'GENSET' || hb.targetType === 'CAPBANK' || hb.targetType === 'DIRECT_LOAD') {
      onNavigateToMsb(msb.id);
    }
  };

  const renderPrimitive = (p: SldPrimitive, idx: number) => {
    switch (p.kind) {
      case 'line':
        return (
          <line
            key={idx}
            x1={p.x1}
            y1={p.y1}
            x2={p.x2}
            y2={p.y2}
            stroke={p.color}
            strokeWidth={p.strokeWidth}
            strokeDasharray={p.dash ? p.dash.join(' ') : undefined}
            strokeLinecap="round"
          />
        );
      case 'rect':
        return (
          <rect
            key={idx}
            x={p.x}
            y={p.y}
            width={p.w}
            height={p.h}
            stroke={p.color}
            fill={p.fill || 'none'}
            strokeWidth={p.strokeWidth}
            strokeDasharray={p.dash ? p.dash.join(' ') : undefined}
          />
        );
      case 'circle':
        return (
          <circle
            key={idx}
            cx={p.cx}
            cy={p.cy}
            r={p.r}
            stroke={p.color}
            fill={p.fill || 'none'}
            strokeWidth={p.strokeWidth}
          />
        );
      case 'arc':
        return (
          <path
            key={idx}
            d={describeSvgArc(p.cx, p.cy, p.r, p.startAngle, p.endAngle)}
            stroke={p.color}
            fill="none"
            strokeWidth={p.strokeWidth}
            strokeLinecap="round"
          />
        );
      case 'polyline':
        return (
          <polyline
            key={idx}
            points={p.points.map(([px, py]) => `${px.toFixed(2)},${py.toFixed(2)}`).join(' ')}
            stroke={p.color}
            fill={p.fill || 'none'}
            strokeWidth={p.strokeWidth}
            strokeDasharray={p.dash ? p.dash.join(' ') : undefined}
            strokeLinejoin="round"
          />
        );
      case 'text': {
        const anchor = p.align === 'center' ? 'middle' : p.align === 'right' ? 'end' : 'start';
        const dominantBaseline =
          p.baseline === 'middle' ? 'central' : p.baseline === 'top' ? 'hanging' : 'auto';
        return (
          <text
            key={idx}
            x={p.x}
            y={p.y}
            fill={p.color}
            fontSize={p.fontSize}
            fontWeight={p.fontWeight === 'bold' ? 700 : 400}
            fontFamily={
              p.mono
                ? "'Space Mono', ui-monospace, monospace"
                : "'Plus Jakarta Sans', system-ui, sans-serif"
            }
            textAnchor={anchor}
            dominantBaseline={dominantBaseline}
            transform={p.rotate ? `rotate(${p.rotate} ${p.x} ${p.y})` : undefined}
          >
            {p.text}
          </text>
        );
      }
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* TOP ENGINEERING CONTROL BAR */}
      <div className="shrink-0 bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none p-3 sm:p-3.5 space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2.5">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold uppercase tracking-tight text-slate-900 dark:text-[#f0f4f8] flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-700 dark:text-[#ffb800] shrink-0" />
              <span className="truncate">Engineering Single Line Diagram (SLD)</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#f0f4f8]/60 font-mono tabular-nums mt-0.5">
              {msb.code} · {scene.stats.feederCount} MSB Feeders · {msbCableBusducts.length > 0 ? `${msbCableBusducts.length} Branch-Cable · ` : ''}{scene.stats.subDbCount} Sub-DBs/Risers · <span className="text-amber-700 dark:text-[#ffb800] font-bold">{msb.totalPlantMaximumDemandKW.toFixed(1)} kW</span> ({msb.totalPlantCurrentAmps.toFixed(0)} A)
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Multi-MSB Switcher */}
            {msbList.length > 1 && (
              <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
                {msbList.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectMsbId?.(m.id);
                      setSelectedHitbox(null);
                      setActiveSheetIndex(0);
                    }}
                    className={`px-2.5 py-1 text-xs font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      m.id === msb.id
                        ? 'bg-[#ffb800] text-black font-bold'
                        : 'text-slate-600 dark:text-[#f0f4f8]/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {m.code}
                  </button>
                ))}
              </div>
            )}

            {/* Schematic vs Tree View Switch */}
            <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
              <button
                type="button"
                onClick={() => setViewMode('schematic')}
                className={`px-2.5 py-1 text-xs font-mono whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'schematic'
                    ? 'bg-[#ffb800] text-black font-bold'
                    : 'text-slate-600 dark:text-[#f0f4f8]/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>CAD Schematic</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('compact')}
                className={`px-2.5 py-1 text-xs font-mono whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'compact'
                    ? 'bg-[#ffb800] text-black font-bold'
                    : 'text-slate-600 dark:text-[#f0f4f8]/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Tree Overview</span>
              </button>
            </div>
          </div>
        </div>

        {/* CAD SCHEMATIC TOOLBAR (Only in Schematic Mode) */}
        {viewMode === 'schematic' && (
          <div className="pt-2.5 border-t border-slate-200 dark:border-white/12 flex items-center justify-between flex-wrap gap-2 text-xs">
            {/* Left: Sheet Mode, Layout & Layer Toggles */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Sheet Organization Mode */}
              <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28" title="Choose how large multi-feeder / high-rise systems are paginated across engineering sheets">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'split-risers', label: 'MSB + Risers' },
                    { id: 'multi-sheet', label: 'Multi-Sheet' },
                    { id: 'single-sheet', label: '1-Sheet' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSheetMode(item.id);
                      setActiveSheetIndex(0);
                      setSelectedHitbox(null);
                    }}
                    className={`px-2 py-1 text-[11px] font-mono whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      sheetMode === item.id
                        ? 'bg-[#ffb800] text-black font-bold'
                        : 'text-slate-600 dark:text-[#f0f4f8]/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Sub-DB Style (for Full / Multi-Sheet mode) */}
              {drawingSet.resolvedSheetMode !== 'split-risers' && (
                <div className="flex items-center bg-slate-200 dark:bg-black p-0.5 border border-slate-300 dark:border-white/28">
                  {(
                    [
                      { id: 'auto', label: 'Sub-DB Auto' },
                      { id: 'riser', label: 'Riser Stack' },
                      { id: 'spread', label: 'Busbar Tree' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLayoutMode(item.id)}
                      className={`px-2 py-1 text-[11px] font-mono whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        layoutMode === item.id
                          ? 'bg-[#ffb800] text-black font-bold'
                          : 'text-slate-600 dark:text-[#f0f4f8]/70 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Group Typical Floors Toggle */}
              <button
                type="button"
                onClick={() => setGroupTypicalFloors((v) => !v)}
                className={`px-2.5 py-1 border font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors ${
                  groupTypicalFloors
                    ? 'bg-[#ffb800] border-[#ffb800] text-black'
                    : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-700 dark:text-[#f0f4f8]/75 hover:border-amber-500 dark:hover:border-[#ffb800] hover:text-amber-800 dark:hover:text-[#ffb800]'
                }`}
                title="Collapse consecutive identical typical floors into riser bands"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Group Typical</span>
              </button>

              {/* Layer Toggles */}
              <button
                type="button"
                onClick={() => setShowMeteringAndRelays((v) => !v)}
                className={`px-2.5 py-1 border font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors ${
                  showMeteringAndRelays
                    ? 'bg-amber-50 dark:bg-black border-amber-500 dark:border-[#ffb800] text-amber-800 dark:text-[#ffb800]'
                    : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-600 dark:text-[#f0f4f8]/60 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Toggle CTs, DPM, Ammeter/Voltmeter, and O/C, E/F, ELR protection relays"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Relays & Metering</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCableCallouts((v) => !v)}
                className={`px-2.5 py-1 border font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors ${
                  showCableCallouts
                    ? 'bg-amber-50 dark:bg-black border-amber-500 dark:border-[#ffb800] text-amber-800 dark:text-[#ffb800]'
                    : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-600 dark:text-[#f0f4f8]/60 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Toggle cable specifications, installation methods, and voltage drop annotations"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Cables & Method</span>
              </button>

              <button
                type="button"
                onClick={() => setShowBorderAndTitleBlock((v) => !v)}
                className={`px-2.5 py-1 border font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer transition-colors ${
                  showBorderAndTitleBlock
                    ? 'bg-amber-50 dark:bg-black border-amber-500 dark:border-[#ffb800] text-amber-800 dark:text-[#ffb800]'
                    : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-600 dark:text-[#f0f4f8]/60 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Toggle A1/A3 Engineering Drawing Border & Title Block"
              >
                <span>Title Block</span>
              </button>

              {/* Paper vs Blueprint Theme */}
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'paper' ? 'blueprint' : 'paper'))}
                className="px-2.5 py-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8] font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title="Switch between CAD White Paper and Dark Blueprint view"
              >
                {theme === 'paper' ? <Moon className="w-3.5 h-3.5 text-sky-700 dark:text-[#38bdf8]" /> : <Sun className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffb800]" />}
                <span>{theme === 'paper' ? 'Paper' : 'Blueprint'}</span>
              </button>
            </div>

            {/* Right: Zoom, Title Block Edit, Vector PDF & DXF Export */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Zoom Cluster */}
              <div className="flex items-center bg-white dark:bg-black border border-slate-300 dark:border-white/28 p-0.5 font-mono">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z * 0.85).toFixed(2))))}
                  className="p-1 text-slate-600 dark:text-[#f0f4f8]/70 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-bold text-amber-700 dark:text-[#ffb800] tabular-nums min-w-[42px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(8, Number((z * 1.18).toFixed(2))))}
                  className="p-1 text-slate-600 dark:text-[#f0f4f8]/70 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  className="p-1 text-slate-600 dark:text-[#f0f4f8]/70 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
                  title="Fit Sheet to Viewport"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={openTitleBlockModal}
                className="px-2.5 py-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8] hover:text-amber-800 dark:hover:text-[#ffb800] font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title="Customize Engineering Drawing Title Block & Protection Parameters"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800]" />
                <span>Drawing Info</span>
              </button>

              <button
                type="button"
                onClick={() => exportSldToVectorPdf(sceneOptions, 'A1')}
                className="px-2.5 py-1 bg-[#ffb800] hover:bg-amber-300 text-black font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title={`Export high-resolution A1 Vector PDF (${drawingSet.sheets.length} sheet${drawingSet.sheets.length > 1 ? 's' : ''})`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF (A1)</span>
              </button>

              <button
                type="button"
                onClick={() => exportSldToVectorPdf(sceneOptions, 'A3')}
                className="px-2.5 py-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] text-slate-900 dark:text-[#f0f4f8] hover:text-amber-800 dark:hover:text-[#ffb800] font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title={`Export high-resolution A3 Vector PDF (${drawingSet.sheets.length} sheet${drawingSet.sheets.length > 1 ? 's' : ''})`}
              >
                <Download className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800]" />
                <span>PDF (A3)</span>
              </button>

              <button
                type="button"
                onClick={() => exportSldToDxf(sceneOptions)}
                className="px-2.5 py-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-sky-500 dark:hover:border-[#38bdf8] text-slate-900 dark:text-[#f0f4f8] hover:text-sky-700 dark:hover:text-[#38bdf8] font-mono text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title={`Export multi-layer AutoCAD .DXF schematic (${drawingSet.sheets.length} sheet${drawingSet.sheets.length > 1 ? 's laid out side-by-side' : ''})`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-sky-700 dark:text-[#38bdf8]" />
                <span>CAD (.DXF)</span>
              </button>
            </div>
          </div>
        )}

        {/* MULTI-SHEET NAVIGATOR BAR (Visible whenever schematic spans > 1 engineering sheet) */}
        {viewMode === 'schematic' && drawingSet.sheets.length > 1 && (
          <div className="pt-2.5 border-t border-slate-200 dark:border-white/12 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-slate-900 dark:text-[#f0f4f8] font-mono shrink-0">
              <FileStack className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800] shrink-0" />
              <span className="font-bold whitespace-nowrap">
                Sheet {safeSheetIdx + 1}/{drawingSet.sheets.length}
              </span>
              <div className="flex items-center gap-0.5 ml-1">
                <button
                  type="button"
                  disabled={safeSheetIdx <= 0}
                  onClick={() => handleSelectSheet(Math.max(0, safeSheetIdx - 1))}
                  className="p-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  title="Previous Sheet"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeSheetIdx >= drawingSet.sheets.length - 1}
                  onClick={() => handleSelectSheet(Math.min(drawingSet.sheets.length - 1, safeSheetIdx + 1))}
                  className="p-1 border border-slate-300 dark:border-white/28 bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  title="Next Sheet"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto py-0.5">
              {scene.sheetsSummary.map((s) => {
                const isActive = s.index === safeSheetIdx;
                return (
                  <button
                    key={`sheet-tab-${s.index}`}
                    type="button"
                    onClick={() => handleSelectSheet(s.index)}
                    className={`px-2.5 py-1 border text-[11px] font-mono whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#ffb800] border-[#ffb800] text-black font-bold'
                        : 'bg-white dark:bg-black border-slate-300 dark:border-white/28 text-slate-600 dark:text-[#f0f4f8]/70 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-white/50'
                    }`}
                    title={s.title}
                  >
                    {s.sheetNumber}. {s.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* CAD SCHEMATIC VIEWPORT */}
      {viewMode === 'schematic' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5">
          <div
            ref={viewportRef}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className={`relative flex-1 min-h-0 overscroll-contain border-[1.5px] overflow-hidden select-none ${
              theme === 'blueprint'
                ? 'bg-[#070a0f] border-slate-300 dark:border-white/28'
                : 'bg-slate-200 border-slate-300 dark:border-white/28'
            } ${isPanning ? 'cursor-grabbing' : 'cursor-grab'}`}
          >
            {/* Pan & Zoom Transform Container */}
            <div
              className="w-full h-full flex items-center justify-center p-2 sm:p-4"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
            >
              <svg
                viewBox={`0 0 ${scene.sheetWidth} ${scene.sheetHeight}`}
                className={`w-full h-full max-w-full max-h-full shadow-md ${
                  theme === 'blueprint' ? 'bg-[#0B1220]' : 'bg-white'
                }`}
                preserveAspectRatio="xMidYMid meet"
              >
                {/* Engineering Vector Primitives */}
                {scene.primitives.map((p, idx) => renderPrimitive(p, idx))}

                {/* Interactive Hitboxes for Hover & Click-to-Inspect */}
                {scene.hitboxes.map((hb) => {
                  const isSelected = selectedHitbox?.id === hb.id;
                  const isHovered = hoveredHitboxId === hb.id;
                  return (
                    <rect
                      key={hb.id}
                      data-sld-hitbox="true"
                      x={hb.x}
                      y={hb.y}
                      width={hb.w}
                      height={hb.h}
                      fill={
                        isSelected
                          ? 'rgba(255, 184, 0, 0.16)'
                          : isHovered
                          ? 'rgba(56, 189, 248, 0.12)'
                          : 'transparent'
                      }
                      stroke={
                        isSelected
                          ? '#ffb800'
                          : isHovered
                          ? '#38bdf8'
                          : 'transparent'
                      }
                      strokeWidth={isSelected || isHovered ? 0.8 : 0}
                      strokeDasharray={isHovered && !isSelected ? '2 1.5' : undefined}
                      className="cursor-pointer transition-opacity"
                      onMouseEnter={() => setHoveredHitboxId(hb.id)}
                      onMouseLeave={() => setHoveredHitboxId(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleInspectHitbox(hb);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleNavigateHitbox(hb);
                      }}
                    >
                      <title>{`${hb.title} — Click to inspect, double-click to edit`}</title>
                    </rect>
                  );
                })}
              </svg>
            </div>

            {/* Subtle Canvas Navigation Hint */}
            <div className="absolute bottom-2.5 left-3 pointer-events-none text-[11px] font-mono px-2.5 py-1 bg-white/95 dark:bg-black/90 text-slate-800 dark:text-[#f0f4f8]/75 border border-slate-300 dark:border-white/28 shadow-xs dark:shadow-none">
              Scroll to zoom · Drag to pan · Click any board/equipment to inspect
            </div>
          </div>

          {/* SELECTED ELEMENT INSPECTOR BAR */}
          {selectedHitbox && (
            <div className="shrink-0 bg-white dark:bg-[#0f1623] border border-amber-500 dark:border-[#ffb800] shadow-xs dark:shadow-none p-3 flex items-center justify-between flex-wrap gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-1.5 py-0.5 bg-amber-50 dark:bg-black border border-amber-500 dark:border-[#ffb800] text-[10px] font-mono font-bold text-amber-800 dark:text-[#ffb800] uppercase">
                    {selectedHitbox.targetType}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate">
                    {selectedHitbox.title}
                  </h3>
                  <span className="text-slate-300 dark:text-white/25 hidden sm:inline" aria-hidden="true">/</span>
                  <span className="text-xs text-slate-600 dark:text-[#f0f4f8]/70 truncate">
                    {selectedHitbox.subtitle}
                  </span>
                </div>
                <div className="flex items-center gap-3 flex-wrap text-xs font-mono text-slate-700 dark:text-[#f0f4f8]/80 tabular-nums">
                  {selectedHitbox.specs.map((sp, idx) => (
                    <span key={idx}>
                      {idx > 0 && <span className="text-slate-300 dark:text-white/25 mr-3">|</span>}
                      {sp}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedHitbox.jumpToSheetIndex !== undefined && (
                  <button
                    type="button"
                    onClick={() => handleSelectSheet(selectedHitbox.jumpToSheetIndex!)}
                    className="px-3 py-1.5 bg-white dark:bg-black border border-slate-300 dark:border-white/28 hover:border-amber-500 dark:hover:border-[#ffb800] text-slate-900 dark:text-white font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Layers className="w-3.5 h-3.5 text-amber-700 dark:text-[#ffb800]" />
                    <span>View Riser Sheet {selectedHitbox.jumpToSheetIndex + 1}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleNavigateHitbox(selectedHitbox)}
                  className="px-3 py-1.5 bg-[#ffb800] hover:bg-amber-300 text-black font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Open Board Editor</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedHitbox(null)}
                  className="p-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:border-slate-500 dark:hover:border-white cursor-pointer"
                  title="Dismiss Inspector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* COMPACT / MOBILE RESPONSIVE TREE VIEW */}
      {viewMode === 'compact' && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-0.5">
          <div className="bg-white dark:bg-[#0f1623] border border-amber-500 dark:border-[#ffb800] p-4 shadow-xs dark:shadow-none">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/12">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-amber-50 dark:bg-black border border-amber-500 dark:border-[#ffb800] flex items-center justify-center text-amber-700 dark:text-[#ffb800]">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-mono text-amber-700 dark:text-[#ffb800] uppercase font-bold block">
                    Level 1 MSB Plant
                  </span>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">{msb.code}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToMsb(msb.id)}
                className="px-3 py-1.5 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <span>Edit</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs font-mono tabular-nums">
              <div className="bg-slate-50 dark:bg-[#070a0f] p-2.5 border border-slate-200 dark:border-white/15">
                <span className="text-slate-500 dark:text-[#f0f4f8]/55 block text-[10px]">MD</span>
                <span className="font-bold text-amber-700 dark:text-[#ffb800]">{msb.totalPlantMaximumDemandKW.toFixed(1)} kW</span>
              </div>
              <div className="bg-slate-50 dark:bg-[#070a0f] p-2.5 border border-slate-200 dark:border-white/15">
                <span className="text-slate-500 dark:text-[#f0f4f8]/55 block text-[10px]">I</span>
                <span className="font-bold text-slate-900 dark:text-white">{msb.totalPlantCurrentAmps.toFixed(0)} A</span>
              </div>
              <div className="bg-slate-50 dark:bg-[#070a0f] p-2.5 border border-slate-200 dark:border-white/15">
                <span className="text-slate-500 dark:text-[#f0f4f8]/55 block text-[10px]">ACB</span>
                <span className="font-bold text-emerald-700 dark:text-[#34d399]">{msb.mainIncomerBreaker?.rating || 0}A</span>
              </div>
              <div className="bg-slate-50 dark:bg-[#070a0f] p-2.5 border border-slate-200 dark:border-white/15">
                <span className="text-slate-500 dark:text-[#f0f4f8]/55 block text-[10px]">Tx</span>
                <span className="font-bold text-slate-900 dark:text-white">{msb.transformerSizing?.recommendedKVA || 0} kVA</span>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {msbCableBusducts.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold font-mono text-indigo-700 dark:text-[#a5b4fc] uppercase tracking-wider">
                  Level 1.5 Branch-Cables ({msbCableBusducts.length}):
                </h4>
                {msbCableBusducts.map((cb) => {
                  const cbSubDbs = subDbs.filter(
                    (s) => s.cableBusductId === cb.id || s.cableBusductId === cb.code
                  );
                  const cbDirectDbs = dbs.filter(
                    (d) => d.subDbId === cb.id || d.subDbId === cb.code
                  );
                  return (
                    <div
                      key={cb.id}
                      className="bg-white dark:bg-[#0f1623] border border-indigo-400 dark:border-[#818cf8]/60 p-3.5 space-y-3 shadow-xs dark:shadow-none"
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onNavigateToCableBusduct?.(cb.id)}
                          className="text-left hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
                        >
                          <span className="text-xs font-mono font-bold text-indigo-700 dark:text-[#a5b4fc]">
                            {cb.code}
                          </span>
                        </button>
                        <div className="text-right font-mono tabular-nums">
                          <span className="text-xs font-bold text-amber-700 dark:text-[#ffb800] block">
                            {cb.maximumDemandKW.toFixed(1)} kW
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-[#f0f4f8]/55 block">
                            {cb.incomerBreaker?.description ||
                              `${cb.incomerBreaker?.rating || 0}A ${cb.incomerBreaker?.type || ''}`}
                          </span>
                        </div>
                      </div>

                      {cbSubDbs.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/12">
                          <span className="text-[10px] font-mono text-sky-700 dark:text-[#38bdf8] uppercase block font-bold">
                            Downstream Sub-DBs ({cbSubDbs.length}):
                          </span>
                          <div className="space-y-2">
                            {cbSubDbs.map((sb) => {
                              const sbDbs = dbs.filter(
                                (d) => d.subDbId === sb.id || d.subDbId === sb.code
                              );
                              const sbVdCheck = getSubDbVoltageDropValidation(sb, cb);
                              return (
                                <div
                                  key={sb.id}
                                  className="bg-sky-50/70 dark:bg-[#05182e] border border-sky-300 dark:border-[#38bdf8]/40 p-2.5 space-y-2"
                                >
                                  <div className="flex items-center justify-between">
                                    <button
                                      type="button"
                                      onClick={() => onNavigateToSubDb(sb.id)}
                                      className="text-left hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
                                    >
                                      <span className="text-xs font-mono font-bold text-sky-700 dark:text-[#38bdf8]">
                                        {sb.code}
                                      </span>
                                    </button>
                                    <div className="text-right font-mono tabular-nums text-[11px]">
                                      <span className="font-bold text-amber-700 dark:text-[#ffb800] block">
                                        {sb.maximumDemandKW.toFixed(1)} kW
                                      </span>
                                      <span
                                        className={`text-[10px] ${
                                          sbVdCheck.status === 'EXCEEDED'
                                            ? 'text-rose-700 dark:text-[#fb7185] font-bold'
                                            : 'text-emerald-700 dark:text-[#34d399]'
                                        }`}
                                      >
                                        Cum ΔV: {(sb.voltageDropPercent ?? 0).toFixed(2)}% ({sbVdCheck.indicatorLabel})
                                      </span>
                                    </div>
                                  </div>
                                  {sbDbs.length > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {sbDbs.map((db) => {
                                        const dbVdCheck = getDbVoltageDropValidation(db, sb, cb);
                                        return (
                                          <button
                                            key={db.id}
                                            type="button"
                                            onClick={() => onNavigateToDb(db.id)}
                                            className="text-left bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] border border-slate-300 dark:border-white/28 p-1.5 text-xs flex justify-between items-center transition-colors cursor-pointer"
                                          >
                                            <div>
                                              <span className="font-bold text-slate-900 dark:text-white font-mono block">
                                                {db.code}
                                              </span>
                                            </div>
                                            <div className="text-right font-mono tabular-nums">
                                              <span className="text-amber-700 dark:text-[#ffb800] font-bold block">
                                                {db.maximumDemandKW.toFixed(1)} kW
                                              </span>
                                              <span
                                                className={`text-[10px] ${
                                                  dbVdCheck.status === 'EXCEEDED'
                                                    ? 'text-rose-700 dark:text-[#fb7185] font-bold'
                                                    : 'text-slate-500 dark:text-[#f0f4f8]/55'
                                                }`}
                                              >
                                                ΔV {(db.voltageDropPercent ?? 0).toFixed(2)}% ({dbVdCheck.indicatorLabel})
                                              </span>
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {cbDirectDbs.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/12">
                          <span className="text-[10px] font-mono text-slate-500 dark:text-[#f0f4f8]/55 uppercase block">
                            Direct DBs under {cb.code} ({cbDirectDbs.length}):
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {cbDirectDbs.map((db) => {
                              const dbVdCheck = getDbVoltageDropValidation(db, undefined, cb);
                              return (
                                <button
                                  key={db.id}
                                  type="button"
                                  onClick={() => onNavigateToDb(db.id)}
                                  className="text-left bg-white dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] border border-slate-300 dark:border-white/28 p-2 text-xs flex justify-between items-center transition-colors cursor-pointer"
                                >
                                  <div>
                                    <span className="font-bold text-slate-900 dark:text-white font-mono block">
                                      {db.code}
                                    </span>
                                  </div>
                                  <div className="text-right font-mono tabular-nums">
                                    <span className="text-amber-700 dark:text-[#ffb800] font-bold block">
                                      {db.maximumDemandKW.toFixed(1)} kW
                                    </span>
                                    <span
                                      className={`text-[10px] ${
                                        dbVdCheck.status === 'EXCEEDED'
                                          ? 'text-rose-700 dark:text-[#fb7185] font-bold'
                                          : 'text-slate-500 dark:text-[#f0f4f8]/55'
                                      }`}
                                    >
                                      ΔV: {(db.voltageDropPercent ?? 0).toFixed(2)}% ({dbVdCheck.indicatorLabel})
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <h4 className="text-xs font-bold font-mono text-sky-700 dark:text-[#38bdf8] uppercase tracking-wider">
              Level 2 {msbCableBusducts.length > 0 ? 'Direct ' : ''}Sub-Distribution Boards ({msbSubDbs.length}):
            </h4>

            {msbSubDbs.map((sb) => {
              const linkedDbs = dbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code);
              return (
                <div key={sb.id} className="bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 p-3.5 space-y-3 shadow-xs dark:shadow-none">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => onNavigateToSubDb(sb.id)}
                      className="text-left hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
                    >
                      <span className="text-xs font-mono font-bold text-sky-700 dark:text-[#38bdf8]">{sb.code}</span>
                    </button>
                    <div className="text-right font-mono tabular-nums">
                      <span className="text-xs font-bold text-amber-700 dark:text-[#ffb800] block">
                        {sb.maximumDemandKW.toFixed(1)} kW
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-[#f0f4f8]/55 block">
                        {sb.incomerBreaker?.description || `${sb.incomerBreaker?.rating || 0}A ${sb.incomerBreaker?.type || ''}`}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/12">
                    <span className="text-[10px] font-mono text-slate-500 dark:text-[#f0f4f8]/55 uppercase block">
                      Connected DBs ({linkedDbs.length}):
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {linkedDbs.map((db) => {
                        const allowableLimit = Math.max(0, 4.0 - (sb.voltageDropPercent ?? 0));
                        const dbVd = db.voltageDropPercent ?? 0;
                        const isExceeded = dbVd + (sb.voltageDropPercent ?? 0) > 4.0 || dbVd > allowableLimit;
                        return (
                          <button
                            key={db.id}
                            type="button"
                            onClick={() => onNavigateToDb(db.id)}
                            className="text-left bg-slate-50 dark:bg-black hover:border-amber-500 dark:hover:border-[#ffb800] border border-slate-300 dark:border-white/28 p-2 text-xs flex justify-between items-center transition-colors cursor-pointer"
                          >
                            <div>
                              <span className="font-bold text-slate-900 dark:text-white font-mono block">{db.code}</span>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              <span className="text-amber-700 dark:text-[#ffb800] font-bold block">
                                {db.maximumDemandKW.toFixed(1)} kW
                              </span>
                              <span className={`text-[10px] ${isExceeded ? 'text-rose-700 dark:text-[#fb7185] font-bold' : 'text-emerald-700 dark:text-[#34d399]'}`}>
                                ΔV: {dbVd.toFixed(2)}% ({isExceeded ? `> ${allowableLimit.toFixed(2)}% High` : `≤ ${allowableLimit.toFixed(2)}% OK`})
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}

            {directDbs.length > 0 && (
              <div className="bg-white dark:bg-[#0f1623] border border-emerald-400 dark:border-[#34d399]/60 p-3.5 space-y-2.5 shadow-xs dark:shadow-none">
                <span className="text-xs font-bold font-mono text-emerald-700 dark:text-[#34d399] uppercase tracking-wider block">
                  Directly-Fed Final DBs ({directDbs.length}):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                  {directDbs.map((db) => (
                    <button
                      key={db.id}
                      type="button"
                      onClick={() => onNavigateToDb(db.id)}
                      className="text-left bg-slate-50 dark:bg-black hover:border-emerald-500 dark:hover:border-[#34d399] border border-slate-300 dark:border-white/28 p-2 flex justify-between items-center transition-colors cursor-pointer"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">{db.code}</span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="text-amber-700 dark:text-[#ffb800] font-bold block">{db.maximumDemandKW.toFixed(1)} kW</span>
                        <span className="text-[10px] text-slate-500 dark:text-[#f0f4f8]/55 block">
                          {db.incomerCurrentAmps.toFixed(0)}A · ΔV: {(db.voltageDropPercent ?? 0).toFixed(2)}%
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {msbDirectLoads.length > 0 && (
              <div className="bg-white dark:bg-[#0f1623] border border-slate-300 dark:border-white/28 p-3.5 space-y-2 shadow-xs dark:shadow-none">
                <h4 className="text-xs font-bold font-mono text-amber-700 dark:text-[#ffb800] uppercase tracking-wider">
                  Direct Major Equipment ({msbDirectLoads.length}):
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                  {msbDirectLoads.map((load) => (
                    <div key={load.id} className="bg-slate-50 dark:bg-black p-2 border border-slate-300 dark:border-white/28 flex justify-between">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">{load.name}</span>
                        <span className="text-[10px] text-slate-500 dark:text-[#f0f4f8]/55">{load.equipmentType}</span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-amber-700 dark:text-[#ffb800]">{load.maximumDemandKW.toFixed(1)} kW</span>
                        <span className="text-[10px] text-slate-500 dark:text-[#f0f4f8]/55 block">{load.recommendedBreaker?.rating || 0}A</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAWING TITLE BLOCK & PROTECTION METADATA MODAL */}
      {isTitleBlockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-[#0f1623] max-w-2xl w-full border-[1.5px] border-slate-300 dark:border-white/28 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-100 dark:bg-black border-b border-slate-300 dark:border-white/28 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-amber-700 dark:text-[#ffb800] uppercase tracking-wide">
                Engineering Drawing Title Block & Schematic Settings
              </h3>
              <button
                type="button"
                onClick={() => setIsTitleBlockModalOpen(false)}
                className="p-1 text-slate-500 dark:text-white/50 hover:text-amber-700 dark:hover:text-[#ffb800] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTitleBlock} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Drawing No.</label>
                  <input
                    type="text"
                    value={metaDraft.drawingNo ?? `ELC-SCH-${msb.code}`}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, drawingNo: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Revision</label>
                  <input
                    type="text"
                    value={metaDraft.revision ?? 'A'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, revision: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Status Label</label>
                  <select
                    value={metaDraft.statusLabel ?? 'CONSTRUCTION DRAWING'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, statusLabel: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 font-mono text-slate-900 dark:text-white bg-white dark:bg-black focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  >
                    <option value="CONSTRUCTION DRAWING" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">CONSTRUCTION DRAWING</option>
                    <option value="FOR TENDER" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">FOR TENDER</option>
                    <option value="FOR SUBMISSION" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">FOR SUBMISSION</option>
                    <option value="AS-BUILT DRAWING" className="bg-white dark:bg-black text-slate-900 dark:text-[#f0f4f8]">AS-BUILT DRAWING</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Drawing Title</label>
                  <input
                    type="text"
                    value={metaDraft.drawingTitle ?? 'ELECTRICAL SERVICES SCHEMATIC DIAGRAM'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, drawingTitle: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Scale</label>
                  <input
                    type="text"
                    value={metaDraft.scale ?? 'N.T.S.'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, scale: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Owner / Developer</label>
                  <input
                    type="text"
                    value={metaDraft.owner ?? client ?? ''}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, owner: e.target.value }))}
                    placeholder="Client / Developer Name"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Architect</label>
                  <input
                    type="text"
                    value={metaDraft.architect ?? ''}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, architect: e.target.value }))}
                    placeholder="Architectural Firm"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">M&E Engineer</label>
                  <input
                    type="text"
                    value={metaDraft.meEngineer ?? engineer ?? ''}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, meEngineer: e.target.value }))}
                    placeholder="Consulting M&E Firm"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Designed By</label>
                  <input
                    type="text"
                    value={metaDraft.designedBy ?? engineer ?? 'PE'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, designedBy: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Drawn By</label>
                  <input
                    type="text"
                    value={metaDraft.drawnBy ?? 'CAD'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, drawnBy: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Checked By</label>
                  <input
                    type="text"
                    value={metaDraft.checkedBy ?? 'SE'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, checkedBy: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Approved By</label>
                  <input
                    type="text"
                    value={metaDraft.approvedBy ?? 'PE'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, approvedBy: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-white/12">
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Main CT Ratio</label>
                  <input
                    type="text"
                    value={metaDraft.ctRatioOverride ?? ''}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, ctRatioOverride: e.target.value }))}
                    placeholder="Auto (e.g. 1600/5A)"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">PFR C/K Setting</label>
                  <input
                    type="text"
                    value={metaDraft.pfrCkSetting ?? '0.40'}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, pfrCkSetting: e.target.value }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#f0f4f8]/70 font-mono font-bold mb-1">Incoming LV Feeder</label>
                  <input
                    type="text"
                    value={metaDraft.incomingCableSpec ?? ''}
                    onChange={(e) => setMetaDraft((d) => ({ ...d, incomingCableSpec: e.target.value }))}
                    placeholder="Auto from Incomer Rating"
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30 focus:border-amber-600 dark:focus:border-[#ffb800] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/12">
                <button
                  type="button"
                  onClick={() => setIsTitleBlockModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 dark:border-white/28 bg-white dark:bg-black text-slate-700 dark:text-[#f0f4f8]/80 hover:text-slate-900 dark:hover:text-white font-mono font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#ffb800] hover:bg-amber-300 text-black font-mono font-bold cursor-pointer"
                >
                  Apply to Drawing
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
