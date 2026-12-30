/**
 * Unified Vector Schematic Layout Engine for Engineering Single Line Diagrams (SLD)
 * Generates scale-independent vector primitives (lines, arcs, circles, polylines, text, IEC symbols,
 * and A1/A3 Title Block) consumed identically by:
 *   1. Interactive On-Screen SVG CAD Viewer (SingleLineDiagram.tsx)
 *   2. Multi-Page High-Resolution Vector PDF Exporter (sldPdfExporter.ts)
 *   3. Multi-Layer AutoCAD DXF Exporter (sldDxfExporter.ts)
 *
 * Supports:
 *   - Collision-aware dynamic column & label bounding
 *   - Proportional CAD typography (no oversized text clamping)
 *   - Multi-sheet MSB continuation (Sheet 1 of N, Sheet 2 of N with busbar continuation arrows)
 *   - Dedicated Riser Detail Sub-Diagrams for high-rise multi-floor systems
 */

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
  BreakerType,
} from '../types/electrical';
import {
  DEFAULT_CABLE_DEFINITIONS,
  DEFAULT_CABLE_SCHEDULE,
  getDbVoltageDropValidation,
  getSubDbVoltageDropValidation,
  getCableBusductVoltageDropValidation,
  normalizeCableName,
} from './electricalCalculations';

export type SldLayerName =
  | 'E-BORDER'
  | 'E-TITLEBLOCK'
  | 'E-BUSBAR'
  | 'E-FEEDER'
  | 'E-SYMBOL'
  | 'E-METERING'
  | 'E-CAPBANK'
  | 'E-GENSET'
  | 'E-INTERLOCK'
  | 'E-TEXT'
  | 'E-RISER';

export type SldSheetMode = 'auto' | 'split-risers' | 'multi-sheet' | 'single-sheet';
export type SldSheetKind = 'MSB_OVERVIEW' | 'FULL_SLD' | 'RISER_DETAIL';

export interface SldLine {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: SldLayerName;
  color: string;
  strokeWidth: number;
  dash?: number[];
}

export interface SldRect {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  layer: SldLayerName;
  color: string;
  fill?: string;
  strokeWidth: number;
  dash?: number[];
}

export interface SldCircle {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  layer: SldLayerName;
  color: string;
  fill?: string;
  strokeWidth: number;
}

export interface SldArc {
  kind: 'arc';
  cx: number;
  cy: number;
  r: number;
  /** Angles in degrees: 0 = right (+X), 90 = down (+Y), 180 = left (-X), 270 = up (-Y) */
  startAngle: number;
  endAngle: number;
  layer: SldLayerName;
  color: string;
  strokeWidth: number;
}

export interface SldPolyline {
  kind: 'polyline';
  points: [number, number][];
  closed?: boolean;
  layer: SldLayerName;
  color: string;
  fill?: string;
  strokeWidth: number;
  dash?: number[];
}

export interface SldText {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  layer: SldLayerName;
  color: string;
  fontSize: number;
  fontWeight?: 'normal' | 'bold';
  align?: 'left' | 'center' | 'right';
  baseline?: 'top' | 'middle' | 'bottom';
  /** Counter-clockwise rotation in SVG/screen space (e.g. -90 reads bottom-to-top) */
  rotate?: number;
  mono?: boolean;
}

export type SldPrimitive =
  | SldLine
  | SldRect
  | SldCircle
  | SldArc
  | SldPolyline
  | SldText;

export interface SldHitbox {
  id: string;
  targetType: 'MSB' | 'CABLE_BUSDUCT' | 'SUBDB' | 'DB' | 'CAPBANK' | 'GENSET' | 'TX' | 'DIRECT_LOAD';
  targetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  specs: string[];
  jumpToSheetIndex?: number;
}

export interface SldSheetSummary {
  index: number;
  sheetNumber: number;
  totalSheets: number;
  kind: SldSheetKind;
  title: string;
  shortLabel: string;
  drawingNoSuffix: string;
}

export interface SldScene {
  sheetWidth: number;
  sheetHeight: number;
  primitives: SldPrimitive[];
  hitboxes: SldHitbox[];
  sheetIndex: number;
  totalSheets: number;
  sheetKind: SldSheetKind;
  sheetTitle: string;
  shortLabel: string;
  sheetsSummary: SldSheetSummary[];
  resolvedSheetMode: Exclude<SldSheetMode, 'auto'>;
  stats: {
    feederCount: number;
    subDbCount: number;
    dbCount: number;
    directLoadCount: number;
    essentialCount: number;
    hasSplitBusbar: boolean;
    scale: number;
  };
}

export interface SldDrawingSet {
  sheets: SldScene[];
  resolvedSheetMode: Exclude<SldSheetMode, 'auto'>;
}

export interface SldLayoutOptions {
  projectName: string;
  projectDescription?: string;
  client?: string;
  engineer?: string;
  msb: MainSwitchBoard;
  cableBusducts?: CableBusductBoard[];
  subDbs: SubDistributionBoard[];
  dbs: DistributionBoard[];
  directLoads: MsbDirectLoad[];
  voltageSystem: VoltageSystem;
  cableDefinitions?: CableDefinitionEntry[];
  cableSchedule?: CableScheduleEntry[];
  drawingMetadata?: SldDrawingMetadata;
  layoutMode?: 'auto' | 'riser' | 'spread';
  sheetMode?: SldSheetMode;
  sheetIndex?: number;
  groupTypicalFloors?: boolean;
  showMeteringAndRelays?: boolean;
  showCableCallouts?: boolean;
  showBorderAndTitleBlock?: boolean;
  theme?: 'paper' | 'blueprint';
  isPrimaryMsb?: boolean;
}

interface Palette {
  ink: string;
  muted: string;
  busbarNormal: string;
  busbarEssential: string;
  accent: string;
  subDb: string;
  finalDb: string;
  fire: string;
  essential: string;
  cap: string;
  gen: string;
  phaseR: string;
  phaseY: string;
  phaseB: string;
  ok: string;
  warn: string;
  border: string;
  fillPanel: string;
  fillSheet: string;
}

function getPalette(theme: 'paper' | 'blueprint'): Palette {
  if (theme === 'blueprint') {
    return {
      ink: '#E2E8F0',
      muted: '#94A3B8',
      busbarNormal: '#FBBF24',
      busbarEssential: '#FB7185',
      accent: '#F59E0B',
      subDb: '#60A5FA',
      finalDb: '#34D399',
      fire: '#FB7185',
      essential: '#34D399',
      cap: '#38BDF8',
      gen: '#F472B6',
      phaseR: '#F87171',
      phaseY: '#FACC15',
      phaseB: '#60A5FA',
      ok: '#34D399',
      warn: '#FB7185',
      border: '#64748B',
      fillPanel: '#0F172A',
      fillSheet: '#0B1220',
    };
  }
  return {
    ink: '#0F172A',
    muted: '#475569',
    busbarNormal: '#0F172A',
    busbarEssential: '#B91C1C',
    accent: '#B45309',
    subDb: '#1D4ED8',
    finalDb: '#047857',
    fire: '#BE123C',
    essential: '#047857',
    cap: '#0369A1',
    gen: '#9D174D',
    phaseR: '#DC2626',
    phaseY: '#CA8A04',
    phaseB: '#2563EB',
    ok: '#047857',
    warn: '#DC2626',
    border: '#1E293B',
    fillPanel: '#FFFFFF',
    fillSheet: '#FFFFFF',
  };
}

/**
 * Resolve installation method & CPC info from Cable Definitions / Breaker Schedule
 */
export function resolveCableInstallationInfo(
  cableStr: string,
  cableDefinitions?: CableDefinitionEntry[],
  cableSchedule?: CableScheduleEntry[]
): { installationMethod: string; cpcSize?: string } {
  const s = (cableStr || '').trim();
  const lower = s.toLowerCase();

  if (lower.includes('busduct') || lower.includes('busway')) {
    return { installationMethod: 'Sandwich Busway System', cpcSize: 'Integral Ground Bus' };
  }

  const normTarget = normalizeCableName(s);
  const defs = cableDefinitions && cableDefinitions.length > 0 ? cableDefinitions : DEFAULT_CABLE_DEFINITIONS;
  const sched = cableSchedule && cableSchedule.length > 0 ? cableSchedule : DEFAULT_CABLE_SCHEDULE;

  const matchedDef =
    defs.find((d) => d.cableSize.toLowerCase().trim() === lower) ||
    defs.find((d) => normalizeCableName(d.cableSize) === normTarget);

  if (matchedDef?.installationMethod) {
    return {
      installationMethod: matchedDef.installationMethod,
      cpcSize: matchedDef.cpcSize,
    };
  }

  const matchedSched =
    sched.find((e) => e.cableSize.toLowerCase().trim() === lower) ||
    sched.find((e) => normalizeCableName(e.cableSize) === normTarget);

  if (matchedSched?.installationMethod) {
    return {
      installationMethod: matchedSched.installationMethod,
      cpcSize: matchedSched.cpcSize,
    };
  }

  const mmMatch = s.match(/(\d+(?:\.\d+)?)\s*mm/i);
  const mm = mmMatch ? parseFloat(mmMatch[1]) : 0;
  if (mm >= 120) {
    return { installationMethod: 'Laid on HDG Perforated Cable Tray - Method F' };
  }
  return { installationMethod: 'In Conduit / Trunking - Method B' };
}

function clampText(text: string, maxChars: number): string {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  return text.slice(0, Math.max(1, maxChars - 1)) + '…';
}

function deriveCtRatio(ratingAmps: number): string {
  const standards = [100, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1600, 2000, 2500, 3200, 4000, 5000, 6300];
  const ct = standards.find((s) => s >= ratingAmps) || 4000;
  return `${ct}/5A`;
}

interface RiserRowItem {
  kind: 'SINGLE' | 'GROUP';
  dbs: DistributionBoard[];
  targetType?: 'SUBDB' | 'DB';
  targetId?: string;
  parentCode?: string;
  isNestedUnderSubDb?: boolean;
  labelLeft: string;
  codeLabel: string;
  phaseLabel: string;
  phaseColor: string;
  kwLabel: string;
  specLabel: string;
  circuitsLabel: string;
  vdLabel: string;
  methodShort: string;
  vdExceeded: boolean;
  breakerRating: number;
  breakerType: BreakerType;
  essentialGenset?: string;
}

function buildRiserRows(
  linkedDbs: DistributionBoard[],
  parentSubDb: SubDistributionBoard,
  groupTypical: boolean,
  palette: Palette,
  cableDefinitions?: CableDefinitionEntry[],
  cableSchedule?: CableScheduleEntry[]
): RiserRowItem[] {
  const makeSingle = (db: DistributionBoard, idx: number): RiserRowItem => {
    const vdCheck = getDbVoltageDropValidation(db, parentSubDb);
    const phaseLabel = db.isThreePhase ? '3P' : `1P-${db.phase || 'R'}`;
    const phaseColor = db.isThreePhase
      ? palette.accent
      : (db.phase || 'R') === 'R'
      ? palette.phaseR
      : db.phase === 'Y'
      ? palette.phaseY
      : palette.phaseB;
    const cableInfo = resolveCableInstallationInfo(db.incomerCable, cableDefinitions, cableSchedule);
    return {
      kind: 'SINGLE',
      dbs: [db],
      labelLeft: db.location && db.location !== 'Electrical Riser' ? clampText(db.location, 12) : `FLR ${idx + 1}`,
      codeLabel: db.code,
      phaseLabel,
      phaseColor,
      kwLabel: `${db.maximumDemandKW.toFixed(1)} kW`,
      specLabel: `${db.incomerBreaker?.rating || 63}A ${db.incomerBreaker?.poles || (db.isThreePhase ? 4 : 2)}P ${db.incomerBreaker?.type || 'MCB'} · ${db.incomerCable || 'N/A'}`,
      circuitsLabel: `${db.circuits?.length || 0} Ckts`,
      vdLabel: `L=${db.cableLengthMeters ?? 25}m · ΔV=${(db.voltageDropPercent ?? 0).toFixed(2)}% (${vdCheck.indicatorLabel})`,
      methodShort: clampText(cableInfo.installationMethod, 26),
      vdExceeded: vdCheck.status === 'EXCEEDED',
      breakerRating: db.incomerBreaker?.rating || 63,
      breakerType: db.incomerBreaker?.type || 'MCB',
      essentialGenset: db.essentialGenset,
    };
  };

  if (!groupTypical || linkedDbs.length < 4) {
    return linkedDbs.map((db, idx) => makeSingle(db, idx));
  }

  const rows: RiserRowItem[] = [];
  let i = 0;
  while (i < linkedDbs.length) {
    const first = linkedDbs[i];
    let j = i + 1;
    while (j < linkedDbs.length) {
      const cand = linkedDbs[j];
      const sameRating = (cand.incomerBreaker?.rating || 0) === (first.incomerBreaker?.rating || 0);
      const sameCable = cand.incomerCable === first.incomerCable;
      const sameKw = Math.abs(cand.maximumDemandKW - first.maximumDemandKW) <= 0.15;
      const samePhaseMode = cand.isThreePhase === first.isThreePhase;
      const sameEss = (cand.essentialGenset || 'NORMAL') === (first.essentialGenset || 'NORMAL');
      if (sameRating && sameCable && sameKw && samePhaseMode && sameEss) {
        j++;
      } else {
        break;
      }
    }
    const runLen = j - i;
    if (runLen >= 3) {
      const slice = linkedDbs.slice(i, j);
      const last = slice[slice.length - 1];
      const vdMax = Math.max(...slice.map((d) => d.voltageDropPercent ?? 0));
      const vdCheck = getDbVoltageDropValidation(last, parentSubDb);
      const phaseLabel = first.isThreePhase ? '3P' : '1P (R/Y/B)';
      const cableInfo = resolveCableInstallationInfo(first.incomerCable, cableDefinitions, cableSchedule);
      rows.push({
        kind: 'GROUP',
        dbs: slice,
        labelLeft: `TYP ×${runLen}`,
        codeLabel: `${first.code}..${last.code} (×${runLen})`,
        phaseLabel,
        phaseColor: first.isThreePhase ? palette.accent : palette.subDb,
        kwLabel: `${first.maximumDemandKW.toFixed(1)} kW ea`,
        specLabel: `${first.incomerBreaker?.rating || 63}A ${first.incomerBreaker?.type || 'MCB'} · ${first.incomerCable || 'N/A'}`,
        circuitsLabel: `${first.circuits?.length || 0} Ckts/ea`,
        vdLabel: `Max ΔV=${vdMax.toFixed(2)}% (${vdCheck.indicatorLabel})`,
        methodShort: clampText(cableInfo.installationMethod, 26),
        vdExceeded: slice.some((d) => getDbVoltageDropValidation(d, parentSubDb).status === 'EXCEEDED'),
        breakerRating: first.incomerBreaker?.rating || 63,
        breakerType: first.incomerBreaker?.type || 'MCB',
        essentialGenset: first.essentialGenset,
      });
      i = j;
    } else {
      rows.push(makeSingle(first, i));
      i++;
    }
  }
  return rows;
}

function buildCableBusductRiserRows(
  cb: CableBusductBoard,
  linkedSubDbs: SubDistributionBoard[],
  linkedDirectDbs: DistributionBoard[],
  allDbs: DistributionBoard[],
  palette: Palette,
  cableDefinitions?: CableDefinitionEntry[],
  cableSchedule?: CableScheduleEntry[]
): RiserRowItem[] {
  const rows: RiserRowItem[] = [];

  linkedSubDbs.forEach((sb, sIdx) => {
    const sbDbs = allDbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code);
    const vdCheck = getSubDbVoltageDropValidation(sb, cb);
    const cableInfo = resolveCableInstallationInfo(sb.incomerCable, cableDefinitions, cableSchedule);

    rows.push({
      kind: 'SINGLE',
      dbs: [],
      targetType: 'SUBDB',
      targetId: sb.id,
      parentCode: cb.code,
      labelLeft: sb.floorLevel || (sb.location && sb.location !== 'Sub-Switchroom' ? clampText(sb.location, 12) : `SUB ${sIdx + 1}`),
      codeLabel: `${sb.code} [SUB-DB]`,
      phaseLabel: '3P',
      phaseColor: palette.subDb,
      kwLabel: `${sb.maximumDemandKW.toFixed(1)} kW`,
      specLabel: `${sb.incomerBreaker?.rating || 100}A ${sb.incomerBreaker?.poles || 4}P ${sb.incomerBreaker?.type || 'MCCB'} · ${sb.incomerCable || 'N/A'}`,
      circuitsLabel: `${sbDbs.length} DB${sbDbs.length === 1 ? '' : 's'}`,
      vdLabel: `L=${sb.cableLengthMeters ?? 35}m · ΔV=${(sb.voltageDropPercent ?? 0).toFixed(2)}% (${vdCheck.indicatorLabel})`,
      methodShort: clampText(cableInfo.installationMethod, 26),
      vdExceeded: vdCheck.status === 'EXCEEDED',
      breakerRating: sb.incomerBreaker?.rating || 100,
      breakerType: sb.incomerBreaker?.type || 'MCCB',
      essentialGenset: sb.essentialGenset,
    });

    sbDbs.forEach((db, dIdx) => {
      const dbVd = getDbVoltageDropValidation(db, sb, cb);
      const dbPhaseLabel = db.isThreePhase ? '3P' : `1P-${db.phase || 'R'}`;
      const dbPhaseColor = db.isThreePhase
        ? palette.accent
        : (db.phase || 'R') === 'R'
        ? palette.phaseR
        : db.phase === 'Y'
        ? palette.phaseY
        : palette.phaseB;
      const dbCableInfo = resolveCableInstallationInfo(db.incomerCable, cableDefinitions, cableSchedule);

      rows.push({
        kind: 'SINGLE',
        dbs: [db],
        targetType: 'DB',
        targetId: db.id,
        parentCode: sb.code,
        isNestedUnderSubDb: true,
        labelLeft: db.floorLevel || (db.location && db.location !== 'Electrical Riser' ? clampText(db.location, 12) : `FLR ${dIdx + 1}`),
        codeLabel: `↳ ${db.code}`,
        phaseLabel: dbPhaseLabel,
        phaseColor: dbPhaseColor,
        kwLabel: `${db.maximumDemandKW.toFixed(1)} kW`,
        specLabel: `${db.incomerBreaker?.rating || 63}A ${db.incomerBreaker?.poles || (db.isThreePhase ? 4 : 2)}P ${db.incomerBreaker?.type || 'MCB'} · ${db.incomerCable || 'N/A'}`,
        circuitsLabel: `${db.circuits?.length || 0} Ckts`,
        vdLabel: `L=${db.cableLengthMeters ?? 25}m · ΔV=${(db.voltageDropPercent ?? 0).toFixed(2)}% (${dbVd.indicatorLabel})`,
        methodShort: clampText(dbCableInfo.installationMethod, 26),
        vdExceeded: dbVd.status === 'EXCEEDED',
        breakerRating: db.incomerBreaker?.rating || 63,
        breakerType: db.incomerBreaker?.type || 'MCB',
        essentialGenset: db.essentialGenset,
      });
    });
  });

  linkedDirectDbs.forEach((db, idx) => {
    const dbVd = getDbVoltageDropValidation(db, undefined, cb);
    const dbPhaseLabel = db.isThreePhase ? '3P' : `1P-${db.phase || 'R'}`;
    const dbPhaseColor = db.isThreePhase
      ? palette.accent
      : (db.phase || 'R') === 'R'
      ? palette.phaseR
      : db.phase === 'Y'
      ? palette.phaseY
      : palette.phaseB;
    const dbCableInfo = resolveCableInstallationInfo(db.incomerCable, cableDefinitions, cableSchedule);

    rows.push({
      kind: 'SINGLE',
      dbs: [db],
      targetType: 'DB',
      targetId: db.id,
      parentCode: cb.code,
      labelLeft: db.floorLevel || (db.location && db.location !== 'Electrical Riser' ? clampText(db.location, 12) : `FLR ${idx + 1}`),
      codeLabel: db.code,
      phaseLabel: dbPhaseLabel,
      phaseColor: dbPhaseColor,
      kwLabel: `${db.maximumDemandKW.toFixed(1)} kW`,
      specLabel: `${db.incomerBreaker?.rating || 63}A ${db.incomerBreaker?.poles || (db.isThreePhase ? 4 : 2)}P ${db.incomerBreaker?.type || 'MCB'} · ${db.incomerCable || 'N/A'}`,
      circuitsLabel: `${db.circuits?.length || 0} Ckts`,
      vdLabel: `L=${db.cableLengthMeters ?? 25}m · ΔV=${(db.voltageDropPercent ?? 0).toFixed(2)}% (${dbVd.indicatorLabel})`,
      methodShort: clampText(dbCableInfo.installationMethod, 26),
      vdExceeded: dbVd.status === 'EXCEEDED',
      breakerRating: db.incomerBreaker?.rating || 63,
      breakerType: db.incomerBreaker?.type || 'MCB',
      essentialGenset: db.essentialGenset,
    });
  });

  return rows;
}

// =========================================================================
// IEC SCHEMATIC VECTOR SYMBOLS
// =========================================================================

function emitVerticalBreakerSymbol(
  primitives: SldPrimitive[],
  x: number,
  cy: number,
  type: BreakerType,
  palette: Palette,
  color: string,
  drawoutChevrons = false
) {
  const half = type === 'ACB' ? 4.2 : type === 'MCCB' ? 3.2 : 2.5;

  if (drawoutChevrons || type === 'ACB') {
    const chY1 = cy - half - 2.2;
    const chY2 = cy + half + 2.2;
    primitives.push(
      { kind: 'polyline', points: [[x - 1.8, chY1 + 1.2], [x, chY1], [x + 1.8, chY1 + 1.2]], layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
      { kind: 'polyline', points: [[x - 1.8, chY1 + 2.3], [x, chY1 + 1.1], [x + 1.8, chY1 + 2.3]], layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
      { kind: 'polyline', points: [[x - 1.8, chY2 - 1.2], [x, chY2], [x + 1.8, chY2 - 1.2]], layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
      { kind: 'polyline', points: [[x - 1.8, chY2 - 2.3], [x, chY2 - 1.1], [x + 1.8, chY2 - 2.3]], layer: 'E-SYMBOL', color, strokeWidth: 0.45 }
    );
  }

  if (type === 'ACB' || type === 'MCCB') {
    primitives.push({
      kind: 'rect',
      x: x - half,
      y: cy - half,
      w: half * 2,
      h: half * 2,
      layer: 'E-SYMBOL',
      color,
      fill: palette.fillPanel,
      strokeWidth: 0.4,
    });
  }

  const cTop = cy - (half - 0.8);
  const cBot = cy + (half - 0.8);
  primitives.push(
    { kind: 'line', x1: x, y1: cBot, x2: x - 1.9, y2: cTop + 0.5, layer: 'E-SYMBOL', color, strokeWidth: 0.55 },
    { kind: 'line', x1: x - 0.9, y1: cTop - 0.9, x2: x + 0.9, y2: cTop + 0.9, layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
    { kind: 'line', x1: x - 0.9, y1: cTop + 0.9, x2: x + 0.9, y2: cTop - 0.9, layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
    { kind: 'circle', cx: x, cy: cBot, r: 0.55, layer: 'E-SYMBOL', color, fill: color, strokeWidth: 0.3 }
  );

  if (type === 'MCB') {
    primitives.push({
      kind: 'arc',
      cx: x - 1.2,
      cy,
      r: 1.1,
      startAngle: 120,
      endAngle: 240,
      layer: 'E-SYMBOL',
      color,
      strokeWidth: 0.35,
    });
  }
}

function emitHorizontalBreakerSymbol(
  primitives: SldPrimitive[],
  cx: number,
  y: number,
  type: BreakerType,
  palette: Palette,
  color: string
) {
  const half = type === 'MCCB' ? 2.6 : 2.1;
  if (type === 'MCCB' || type === 'ACB') {
    primitives.push({
      kind: 'rect',
      x: cx - half,
      y: y - half,
      w: half * 2,
      h: half * 2,
      layer: 'E-SYMBOL',
      color,
      fill: palette.fillPanel,
      strokeWidth: 0.38,
    });
  } else {
    primitives.push({
      kind: 'rect',
      x: cx - half,
      y: y - 1.6,
      w: half * 2,
      h: 3.2,
      layer: 'E-SYMBOL',
      color: palette.fillPanel,
      fill: palette.fillPanel,
      strokeWidth: 0.1,
    });
  }

  const cL = cx - (half - 0.6);
  const cR = cx + (half - 0.6);
  primitives.push(
    { kind: 'line', x1: cL, y1: y, x2: cR - 0.3, y2: y - 1.5, layer: 'E-SYMBOL', color, strokeWidth: 0.5 },
    { kind: 'line', x1: cR - 0.7, y1: y - 0.7, x2: cR + 0.7, y2: y + 0.7, layer: 'E-SYMBOL', color, strokeWidth: 0.4 },
    { kind: 'line', x1: cR - 0.7, y1: y + 0.7, x2: cR + 0.7, y2: y - 0.7, layer: 'E-SYMBOL', color, strokeWidth: 0.4 },
    { kind: 'circle', cx: cL, cy: y, r: 0.45, layer: 'E-SYMBOL', color, fill: color, strokeWidth: 0.3 }
  );
}

function emitCtSymbol(primitives: SldPrimitive[], x: number, cy: number, color: string) {
  primitives.push(
    { kind: 'circle', cx: x, cy, r: 1.6, layer: 'E-METERING', color, strokeWidth: 0.45 },
    { kind: 'line', x1: x + 1.6, y1: cy, x2: x + 5.0, y2: cy, layer: 'E-METERING', color, strokeWidth: 0.35 }
  );
}

function emitEarthSymbol(primitives: SldPrimitive[], x: number, y: number, color: string) {
  primitives.push(
    { kind: 'line', x1: x, y1: y - 2.2, x2: x, y2: y, layer: 'E-SYMBOL', color, strokeWidth: 0.4 },
    { kind: 'line', x1: x - 2.2, y1: y, x2: x + 2.2, y2: y, layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
    { kind: 'line', x1: x - 1.4, y1: y + 1.0, x2: x + 1.4, y2: y + 1.0, layer: 'E-SYMBOL', color, strokeWidth: 0.4 },
    { kind: 'line', x1: x - 0.6, y1: y + 2.0, x2: x + 0.6, y2: y + 2.0, layer: 'E-SYMBOL', color, strokeWidth: 0.35 }
  );
}

function emitDbSymbolBox(
  primitives: SldPrimitive[],
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  palette: Palette
) {
  primitives.push(
    { kind: 'rect', x, y, w, h, layer: 'E-SYMBOL', color, fill: palette.fillPanel, strokeWidth: 0.5 },
    { kind: 'line', x1: x, y1: y + h, x2: x + w, y2: y, layer: 'E-SYMBOL', color, strokeWidth: 0.4 }
  );
}

function emitContactorSymbol(primitives: SldPrimitive[], x: number, cy: number, color: string, palette: Palette) {
  primitives.push(
    { kind: 'rect', x: x - 1.8, y: cy - 1.8, w: 3.6, h: 3.6, layer: 'E-SYMBOL', color: palette.fillPanel, fill: palette.fillPanel, strokeWidth: 0.1 },
    { kind: 'line', x1: x, y1: cy + 1.8, x2: x - 1.5, y2: cy - 1.3, layer: 'E-SYMBOL', color, strokeWidth: 0.45 },
    { kind: 'arc', cx: x, cy: cy - 1.5, r: 0.7, startAngle: 180, endAngle: 360, layer: 'E-SYMBOL', color, strokeWidth: 0.4 }
  );
}

function emitCapacitorSymbol(primitives: SldPrimitive[], x: number, cy: number, color: string, palette: Palette) {
  primitives.push(
    { kind: 'rect', x: x - 2.4, y: cy - 1.4, w: 4.8, h: 2.8, layer: 'E-CAPBANK', color: palette.fillPanel, fill: palette.fillPanel, strokeWidth: 0.1 },
    { kind: 'line', x1: x - 2.2, y1: cy - 0.8, x2: x + 2.2, y2: cy - 0.8, layer: 'E-CAPBANK', color, strokeWidth: 0.55 },
    { kind: 'line', x1: x - 2.2, y1: cy + 0.8, x2: x + 2.2, y2: cy + 0.8, layer: 'E-CAPBANK', color, strokeWidth: 0.55 },
    { kind: 'line', x1: x, y1: cy - 2.4, x2: x, y2: cy - 0.8, layer: 'E-CAPBANK', color, strokeWidth: 0.4 },
    { kind: 'line', x1: x, y1: cy + 0.8, x2: x, y2: cy + 2.4, layer: 'E-CAPBANK', color, strokeWidth: 0.4 }
  );
}

// =========================================================================
// INTERNAL COLUMN MODEL
// =========================================================================

type OutgoingColumn =
  | {
      kind: 'CABLE_BUSDUCT';
      feederIndex: number;
      cb: CableBusductBoard;
      linkedSubDbs: SubDistributionBoard[];
      linkedDirectDbs: DistributionBoard[];
      allDbs: DistributionBoard[];
      isEssential: boolean;
      isFire: boolean;
      useRiser: boolean;
      riserRows: RiserRowItem[];
      leftGutter: number;
      rightGutter: number;
      colWidth: number;
      riserSheetIndex?: number;
    }
  | {
      kind: 'SUBDB';
      feederIndex: number;
      sb: SubDistributionBoard;
      linkedDbs: DistributionBoard[];
      isEssential: boolean;
      isFire: boolean;
      useRiser: boolean;
      riserRows: RiserRowItem[];
      leftGutter: number;
      rightGutter: number;
      colWidth: number;
      riserSheetIndex?: number;
    }
  | {
      kind: 'DIRECT_DB';
      feederIndex: number;
      db: DistributionBoard;
      isEssential: boolean;
      isFire: boolean;
      leftGutter: number;
      rightGutter: number;
      colWidth: number;
    }
  | {
      kind: 'DIRECT_LOAD';
      feederIndex: number;
      load: MsbDirectLoad;
      isEssential: boolean;
      isFire: boolean;
      leftGutter: number;
      rightGutter: number;
      colWidth: number;
    };

interface SheetPlan {
  kind: SldSheetKind;
  title: string;
  shortLabel: string;
  drawingNoSuffix: string;
  columns: OutgoingColumn[];
  includeIncoming: boolean;
  includeGenset: boolean;
  includeCapBank: boolean;
  hasLeftContinuation: boolean;
  hasRightContinuation: boolean;
  leftContLabel?: string;
  rightContLabel?: string;
}

/**
 * Compute dynamic required shaft height above the MSB busbar so rotated feeder callouts never touch boxes
 */
function computeRequiredShaftTopY(
  columns: OutgoingColumn[],
  showCableCallouts: boolean,
  cableDefinitions?: CableDefinitionEntry[],
  cableSchedule?: CableScheduleEntry[]
): number {
  let maxChars = 30;
  columns.forEach((col) => {
    if (col.kind === 'CABLE_BUSDUCT') {
      const cb = col.cb;
      const brkDesc = cb.incomerBreaker?.description || `${cb.incomerBreaker?.rating || 100}A 4P ${cb.incomerBreaker?.type || 'MCCB'}`;
      const line1 = `${brkDesc} · MD ${cb.maximumDemandKW.toFixed(1)}kW (${cb.incomerCurrentAmps.toFixed(0)}A)`;
      maxChars = Math.max(maxChars, Math.min(42, line1.length));
      if (showCableCallouts) {
        const info = resolveCableInstallationInfo(cb.incomerCable, cableDefinitions, cableSchedule);
        maxChars = Math.max(maxChars, Math.min(40, (cb.incomerCable || '').length));
        maxChars = Math.max(maxChars, Math.min(38, info.installationMethod.length));
      }
    } else if (col.kind === 'SUBDB') {
      const sb = col.sb;
      const brkDesc = sb.incomerBreaker?.description || `${sb.incomerBreaker?.rating || 100}A 4P ${sb.incomerBreaker?.type || 'MCCB'}`;
      const line1 = `${brkDesc} · MD ${sb.maximumDemandKW.toFixed(1)}kW (${sb.incomerCurrentAmps.toFixed(0)}A)`;
      maxChars = Math.max(maxChars, Math.min(42, line1.length));
      if (showCableCallouts) {
        const info = resolveCableInstallationInfo(sb.incomerCable, cableDefinitions, cableSchedule);
        maxChars = Math.max(maxChars, Math.min(40, (sb.incomerCable || '').length));
        maxChars = Math.max(maxChars, Math.min(38, info.installationMethod.length));
      }
    } else if (col.kind === 'DIRECT_DB') {
      const db = col.db;
      const brkDesc = db.incomerBreaker?.description || `${db.incomerBreaker?.rating || 100}A`;
      const line1 = `${brkDesc} · MD ${db.maximumDemandKW.toFixed(1)}kW (${db.incomerCurrentAmps.toFixed(0)}A)`;
      maxChars = Math.max(maxChars, Math.min(42, line1.length));
      if (showCableCallouts) {
        const info = resolveCableInstallationInfo(db.incomerCable, cableDefinitions, cableSchedule);
        maxChars = Math.max(maxChars, Math.min(40, (db.incomerCable || '').length));
        maxChars = Math.max(maxChars, Math.min(38, info.installationMethod.length));
      }
    } else {
      const load = col.load;
      const brkDesc = load.recommendedBreaker?.description || `${load.recommendedBreaker?.rating || 100}A`;
      const line1 = `${brkDesc} · MD ${load.maximumDemandKW.toFixed(1)}kW (${load.currentIb.toFixed(0)}A)`;
      maxChars = Math.max(maxChars, Math.min(42, line1.length));
      if (showCableCallouts) {
        const info = resolveCableInstallationInfo(load.recommendedCable, cableDefinitions, cableSchedule);
        maxChars = Math.max(maxChars, Math.min(40, (load.recommendedCable || '').length));
        maxChars = Math.max(maxChars, Math.min(38, info.installationMethod.length));
      }
    }
  });

  // calloutY starts at -47; monospace rotated text height ≈ chars * 2.55 * 0.62
  const textHeight = maxChars * 2.55 * 0.62;
  return Math.min(-124, Math.round(-47 - textHeight - 14));
}

/**
 * Emit outgoing MSB feeder shaft (breaker, CT + O/C + E/F / ELR relay, rotated vertical callouts)
 */
function emitFeederShaft(
  worldPrimitives: SldPrimitive[],
  col: OutgoingColumn,
  x: number,
  busY: number,
  trunkTopY: number,
  feederColor: string,
  busColor: string,
  palette: Palette,
  showMeteringAndRelays: boolean,
  showCableCallouts: boolean,
  cableDefinitions?: CableDefinitionEntry[],
  cableSchedule?: CableScheduleEntry[]
) {
  const brkY = -20;
  const ctY = -36;
  const calloutY = -47;

  worldPrimitives.push(
    { kind: 'circle', cx: x, cy: busY, r: 1.3, layer: 'E-BUSBAR', color: busColor, fill: busColor, strokeWidth: 0.4 },
    { kind: 'line', x1: x, y1: busY, x2: x, y2: brkY + 5, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.7 },
    { kind: 'line', x1: x, y1: brkY - 5, x2: x, y2: trunkTopY, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.7 },
    // Place Feeder Index (F1, F2...) cleanly just above the busbar on the left of the vertical feeder
    { kind: 'text', x: x - 2.3, y: busY - 2.6, text: `F${col.feederIndex}`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.4, fontWeight: 'bold', align: 'right', mono: true }
  );

  let brkType: BreakerType = 'MCCB';
  let brkRating = 100;
  let brkLine = '';
  let cableStr = '';
  let lengthM = 25;
  let vdPct = 0;
  let vdExceeded = false;
  let vdIndicator = 'OK';
  let hasVd = true;

  if (col.kind === 'CABLE_BUSDUCT') {
    const cb = col.cb;
    brkType = cb.incomerBreaker?.type || 'MCCB';
    brkRating = cb.incomerBreaker?.rating || 100;
    const brkDesc = cb.incomerBreaker?.description || `${brkRating}A 4P ${brkType}`;
    brkLine = `${brkDesc} · MD ${cb.maximumDemandKW.toFixed(1)}kW (${cb.incomerCurrentAmps.toFixed(0)}A)`;
    cableStr = cb.incomerCable || 'N/A';
    lengthM = cb.cableLengthMeters ?? 35;
    vdPct = cb.voltageDropPercent ?? 0;
    const vdCheck = getCableBusductVoltageDropValidation(cb);
    vdExceeded = vdCheck.status === 'EXCEEDED';
    vdIndicator = vdCheck.indicatorLabel;
  } else if (col.kind === 'SUBDB') {
    const sb = col.sb;
    brkType = sb.incomerBreaker?.type || 'MCCB';
    brkRating = sb.incomerBreaker?.rating || 100;
    const brkDesc = sb.incomerBreaker?.description || `${brkRating}A 4P ${brkType}`;
    brkLine = `${brkDesc} · MD ${sb.maximumDemandKW.toFixed(1)}kW (${sb.incomerCurrentAmps.toFixed(0)}A)`;
    cableStr = sb.incomerCable || 'N/A';
    lengthM = sb.cableLengthMeters ?? 35;
    vdPct = sb.voltageDropPercent ?? 0;
    const vdCheck = getSubDbVoltageDropValidation(sb);
    vdExceeded = vdCheck.status === 'EXCEEDED';
    vdIndicator = vdCheck.indicatorLabel;
  } else if (col.kind === 'DIRECT_DB') {
    const db = col.db;
    brkType = db.incomerBreaker?.type || 'MCCB';
    brkRating = db.incomerBreaker?.rating || 100;
    const brkDesc = db.incomerBreaker?.description || `${brkRating}A ${brkType}`;
    brkLine = `${brkDesc} · MD ${db.maximumDemandKW.toFixed(1)}kW (${db.incomerCurrentAmps.toFixed(0)}A)`;
    cableStr = db.incomerCable || 'N/A';
    lengthM = db.cableLengthMeters ?? 25;
    vdPct = db.voltageDropPercent ?? 0;
    const vdCheck = getDbVoltageDropValidation(db, undefined);
    vdExceeded = vdCheck.status === 'EXCEEDED';
    vdIndicator = vdCheck.indicatorLabel;
  } else {
    const load = col.load;
    brkType = load.recommendedBreaker?.type || 'MCCB';
    brkRating = load.recommendedBreaker?.rating || 100;
    const brkDesc = load.recommendedBreaker?.description || `${brkRating}A ${brkType}`;
    brkLine = `${brkDesc} · MD ${load.maximumDemandKW.toFixed(1)}kW (${load.currentIb.toFixed(0)}A)`;
    cableStr = load.recommendedCable || 'N/A';
    hasVd = false;
  }

  emitVerticalBreakerSymbol(worldPrimitives, x, brkY, brkType, palette, feederColor, brkType === 'ACB');

  // CT + Relay / Contactor at ctY
  if (col.kind === 'DIRECT_LOAD') {
    emitContactorSymbol(worldPrimitives, x, ctY, feederColor, palette);
  } else if (showMeteringAndRelays && (brkRating >= 200 || brkType === 'ACB' || col.isFire)) {
    emitCtSymbol(worldPrimitives, x, ctY, feederColor);
    worldPrimitives.push(
      { kind: 'rect', x: x + 5.0, y: ctY - 3.0, w: 15.5, h: 6.0, layer: 'E-METERING', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.35 },
      { kind: 'text', x: x + 12.75, y: ctY + 0.1, text: col.isFire ? 'O/C+ELR' : 'O/C+E/F', layer: 'E-TEXT', color: feederColor, fontSize: 2.05, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true }
    );
  }

  // Vertical Rotated Feeder Annotations (split across clean parallel tracks so lines stay concise & never clip)
  worldPrimitives.push({
    kind: 'text',
    x: x - 3.6,
    y: calloutY,
    text: clampText(brkLine, 42),
    layer: 'E-TEXT',
    color: palette.ink,
    fontSize: 2.55,
    fontWeight: 'bold',
    align: 'left',
    rotate: -90,
    mono: true,
  });

  if (col.isEssential) {
    worldPrimitives.push({
      kind: 'text',
      x: x - 8.2,
      y: calloutY,
      text: col.isFire ? '[FIRE RATED / LIFE-SAFETY]' : '[ESSENTIAL STANDBY]',
      layer: 'E-TEXT',
      color: col.isFire ? palette.fire : palette.essential,
      fontSize: 2.25,
      fontWeight: 'bold',
      align: 'left',
      rotate: -90,
      mono: true,
    });
  }

  if (showCableCallouts) {
    const cableInfo = resolveCableInstallationInfo(cableStr, cableDefinitions, cableSchedule);
    worldPrimitives.push(
      { kind: 'text', x: x + 4.4, y: calloutY, text: clampText(cableStr, 40), layer: 'E-TEXT', color: feederColor, fontSize: 2.45, align: 'left', rotate: -90, mono: true },
      { kind: 'text', x: x + 8.8, y: calloutY, text: clampText(cableInfo.installationMethod, 38), layer: 'E-TEXT', color: palette.muted, fontSize: 2.2, align: 'left', rotate: -90, mono: true }
    );
    if (hasVd) {
      worldPrimitives.push({
        kind: 'text',
        x: x + 13.2,
        y: calloutY,
        text: `L=${lengthM}m · ΔV=${vdPct.toFixed(2)}% (${vdIndicator})`,
        layer: 'E-TEXT',
        color: vdExceeded ? palette.warn : palette.muted,
        fontSize: 2.15,
        fontWeight: vdExceeded ? 'bold' : 'normal',
        align: 'left',
        rotate: -90,
        mono: true,
      });
    }
  }
}

/**
 * Emit a Sub-DB Vertical Riser Stack anchored at (x, sbBoxTopY)
 */
function emitRiserStack(
  worldPrimitives: SldPrimitive[],
  worldHitboxes: SldHitbox[],
  col: Extract<OutgoingColumn, { kind: 'SUBDB' }>,
  x: number,
  sbBoxY: number,
  feederColor: string,
  msbCode: string,
  palette: Palette
) {
  const sb = col.sb;
  const brkDesc = sb.incomerBreaker?.description || `${sb.incomerBreaker?.rating || 100}A 4P ${sb.incomerBreaker?.type || 'MCCB'}`;
  const sbBoxW = 54;
  const sbBoxH = 16;

  worldPrimitives.push(
    { kind: 'rect', x: x - sbBoxW / 2, y: sbBoxY, w: sbBoxW, h: sbBoxH, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.6 },
    { kind: 'text', x, y: sbBoxY + 6.8, text: `${sb.code}`, layer: 'E-TEXT', color: feederColor, fontSize: 3.6, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x, y: sbBoxY + 12.6, text: `MD ${sb.maximumDemandKW.toFixed(1)}kW (${sb.incomerCurrentAmps.toFixed(0)}A) · DF ×${sb.groupDiversityFactor.toFixed(2)}`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.15, align: 'center', mono: true }
  );

  worldHitboxes.push({
    id: `subdb-${sb.id}`,
    targetType: 'SUBDB',
    targetId: sb.id,
    x: x - sbBoxW / 2,
    y: sbBoxY,
    w: sbBoxW,
    h: sbBoxH,
    title: sb.code,
    subtitle: `Fed from ${msbCode} (Feeder F${col.feederIndex}) · ${col.linkedDbs.length} Final DBs`,
    specs: [
      `MD: ${sb.maximumDemandKW.toFixed(1)} kW (${sb.incomerCurrentAmps.toFixed(1)} A)`,
      `Breaker: ${brkDesc}`,
      `Feeder: ${sb.incomerCable} (${sb.cableLengthMeters ?? 35}m, ΔV ${(sb.voltageDropPercent ?? 0).toFixed(2)}%)`,
    ],
  });

  const rows = col.riserRows;
  const rowPitch = 22.5;
  const isBusduct = (sb.incomerCable || '').toLowerCase().includes('busduct') || (sb.incomerCable || '').toLowerCase().includes('busway');
  const riserTopY = sbBoxY - Math.max(1, rows.length) * rowPitch - 8;

  if (isBusduct) {
    worldPrimitives.push(
      { kind: 'line', x1: x - 0.9, y1: sbBoxY, x2: x - 0.9, y2: riserTopY, layer: 'E-RISER', color: feederColor, strokeWidth: 0.65 },
      { kind: 'line', x1: x + 0.9, y1: sbBoxY, x2: x + 0.9, y2: riserTopY, layer: 'E-RISER', color: feederColor, strokeWidth: 0.65 }
    );
  } else {
    worldPrimitives.push(
      { kind: 'line', x1: x, y1: sbBoxY, x2: x, y2: riserTopY, layer: 'E-RISER', color: feederColor, strokeWidth: 0.9 }
    );
  }

  rows.forEach((row, rIdx) => {
    const ry = sbBoxY - 16 - rIdx * rowPitch;
    const dbBoxX = x + 32;
    const dbBoxW = 114;
    const dbBoxH = 17.5;

    worldPrimitives.push(
      { kind: 'line', x1: x - 24, y1: ry, x2: x, y2: ry, layer: 'E-RISER', color: palette.muted, strokeWidth: 0.25, dash: [1.5, 1.5] },
      { kind: 'text', x: x - 3.8, y: ry - 2.0, text: row.labelLeft, layer: 'E-TEXT', color: palette.muted, fontSize: 2.25, fontWeight: 'bold', align: 'right', mono: true },
      { kind: 'circle', cx: x, cy: ry, r: 1.0, layer: 'E-RISER', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
      { kind: 'line', x1: x, y1: ry, x2: dbBoxX, y2: ry, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.5 }
    );

    emitHorizontalBreakerSymbol(worldPrimitives, x + 14, ry, row.breakerType, palette, feederColor);

    const symW = 8;
    const borderCol = row.vdExceeded ? palette.warn : palette.finalDb;
    worldPrimitives.push(
      { kind: 'rect', x: dbBoxX, y: ry - dbBoxH / 2, w: dbBoxW, h: dbBoxH, layer: 'E-SYMBOL', color: borderCol, fill: palette.fillPanel, strokeWidth: 0.45 }
    );
    emitDbSymbolBox(worldPrimitives, dbBoxX, ry - dbBoxH / 2, symW, dbBoxH, borderCol, palette);

    const txLeft = dbBoxX + symW + 2.5;
    const txRight = dbBoxX + dbBoxW - 2.2;

    worldPrimitives.push(
      // Row 1: Board Name (left) | Phase + kW (right)
      { kind: 'text', x: txLeft, y: ry - 4.4, text: clampText(row.codeLabel, 30), layer: 'E-TEXT', color: palette.ink, fontSize: 2.65, fontWeight: 'bold', align: 'left', mono: true },
      { kind: 'text', x: txRight, y: ry - 4.4, text: `${row.phaseLabel} · ${row.kwLabel}`, layer: 'E-TEXT', color: row.phaseColor, fontSize: 2.5, fontWeight: 'bold', align: 'right', mono: true },
      // Row 2: Breaker + Cable Spec (left) | Circuits count (right)
      { kind: 'text', x: txLeft, y: ry + 0.5, text: clampText(row.specLabel, 48), layer: 'E-TEXT', color: palette.muted, fontSize: 2.15, align: 'left', mono: true },
      { kind: 'text', x: txRight, y: ry + 0.5, text: row.circuitsLabel, layer: 'E-TEXT', color: palette.muted, fontSize: 2.05, align: 'right', mono: true },
      // Row 3: Length & Voltage Drop (left) | Installation Method (right)
      { kind: 'text', x: txLeft, y: ry + 5.2, text: row.vdLabel, layer: 'E-TEXT', color: row.vdExceeded ? palette.warn : palette.ok, fontSize: 2.05, fontWeight: 'bold', align: 'left', mono: true },
      { kind: 'text', x: txRight, y: ry + 5.2, text: row.methodShort, layer: 'E-TEXT', color: palette.muted, fontSize: 1.9, align: 'right', mono: true }
    );

    const primaryDb = row.dbs[0];
    if (primaryDb) {
      worldHitboxes.push({
        id: `db-riser-${primaryDb.id}`,
        targetType: 'DB',
        targetId: primaryDb.id,
        x: dbBoxX,
        y: ry - dbBoxH / 2,
        w: dbBoxW,
        h: dbBoxH,
        title: row.codeLabel,
        subtitle: row.kind === 'GROUP' ? `${row.dbs.length} Grouped Boards under ${sb.code}` : `Fed from ${sb.code} · ${row.phaseLabel}`,
        specs: [row.specLabel, `MD: ${row.kwLabel}`, row.vdLabel],
      });
    }
  });
}

function emitCableBusductRiserStack(
  worldPrimitives: SldPrimitive[],
  worldHitboxes: SldHitbox[],
  col: Extract<OutgoingColumn, { kind: 'CABLE_BUSDUCT' }>,
  x: number,
  cbBoxY: number,
  feederColor: string,
  msbCode: string,
  palette: Palette
) {
  const cb = col.cb;
  const brkDesc = cb.incomerBreaker?.description || `${cb.incomerBreaker?.rating || 100}A 4P ${cb.incomerBreaker?.type || 'MCCB'}`;
  const cbBoxW = 58;
  const cbBoxH = 16;

  worldPrimitives.push(
    { kind: 'rect', x: x - cbBoxW / 2, y: cbBoxY, w: cbBoxW, h: cbBoxH, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.65 },
    { kind: 'text', x, y: cbBoxY + 6.8, text: `${cb.code} (BC)`, layer: 'E-TEXT', color: feederColor, fontSize: 3.5, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x, y: cbBoxY + 12.6, text: `MD ${cb.maximumDemandKW.toFixed(1)}kW (${cb.incomerCurrentAmps.toFixed(0)}A) · DF ×${cb.groupDiversityFactor.toFixed(2)}`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.1, align: 'center', mono: true }
  );

  worldHitboxes.push({
    id: `cb-${cb.id}`,
    targetType: 'CABLE_BUSDUCT',
    targetId: cb.id,
    x: x - cbBoxW / 2,
    y: cbBoxY,
    w: cbBoxW,
    h: cbBoxH,
    title: cb.code,
    subtitle: `Fed from ${msbCode} (Feeder F${col.feederIndex}) · ${col.linkedSubDbs.length} Sub-DBs · ${col.linkedDirectDbs.length} Direct DBs`,
    specs: [
      `MD: ${cb.maximumDemandKW.toFixed(1)} kW (${cb.incomerCurrentAmps.toFixed(1)} A)`,
      `Breaker: ${brkDesc}`,
      `Feeder: ${cb.incomerCable} (${cb.cableLengthMeters ?? 35}m, ΔV ${(cb.voltageDropPercent ?? 0).toFixed(2)}%)`,
    ],
  });

  const rows = col.riserRows;
  const rowPitch = 22.5;
  const isBusduct = (cb.incomerCable || '').toLowerCase().includes('busduct') || (cb.incomerCable || '').toLowerCase().includes('busway');
  const riserTopY = cbBoxY - Math.max(1, rows.length) * rowPitch - 8;

  if (isBusduct) {
    worldPrimitives.push(
      { kind: 'line', x1: x - 0.9, y1: cbBoxY, x2: x - 0.9, y2: riserTopY, layer: 'E-RISER', color: feederColor, strokeWidth: 0.65 },
      { kind: 'line', x1: x + 0.9, y1: cbBoxY, x2: x + 0.9, y2: riserTopY, layer: 'E-RISER', color: feederColor, strokeWidth: 0.65 }
    );
  } else {
    worldPrimitives.push(
      { kind: 'line', x1: x, y1: cbBoxY, x2: x, y2: riserTopY, layer: 'E-RISER', color: feederColor, strokeWidth: 0.9 }
    );
  }

  rows.forEach((row, rIdx) => {
    const ry = cbBoxY - 16 - rIdx * rowPitch;
    const indentOffset = row.isNestedUnderSubDb ? 12 : 0;
    const dbBoxX = x + 32 + indentOffset;
    const dbBoxW = 114 - indentOffset;
    const dbBoxH = 17.5;

    worldPrimitives.push(
      { kind: 'line', x1: x - 24, y1: ry, x2: x, y2: ry, layer: 'E-RISER', color: palette.muted, strokeWidth: 0.25, dash: [1.5, 1.5] },
      { kind: 'text', x: x - 3.8, y: ry - 2.0, text: row.labelLeft, layer: 'E-TEXT', color: palette.muted, fontSize: 2.25, fontWeight: 'bold', align: 'right', mono: true },
      { kind: 'circle', cx: x, cy: ry, r: 1.0, layer: 'E-RISER', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
      { kind: 'line', x1: x, y1: ry, x2: dbBoxX, y2: ry, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.5 }
    );

    emitHorizontalBreakerSymbol(worldPrimitives, x + 14 + indentOffset * 0.4, ry, row.breakerType, palette, feederColor);

    const symW = 8;
    const borderCol = row.vdExceeded
      ? palette.warn
      : row.targetType === 'SUBDB'
      ? palette.subDb
      : palette.finalDb;
    worldPrimitives.push(
      { kind: 'rect', x: dbBoxX, y: ry - dbBoxH / 2, w: dbBoxW, h: dbBoxH, layer: 'E-SYMBOL', color: borderCol, fill: palette.fillPanel, strokeWidth: row.targetType === 'SUBDB' ? 0.55 : 0.45 }
    );
    emitDbSymbolBox(worldPrimitives, dbBoxX, ry - dbBoxH / 2, symW, dbBoxH, borderCol, palette);

    const txLeft = dbBoxX + symW + 2.5;
    const txRight = dbBoxX + dbBoxW - 2.2;

    worldPrimitives.push(
      { kind: 'text', x: txLeft, y: ry - 4.4, text: clampText(row.codeLabel, 28), layer: 'E-TEXT', color: palette.ink, fontSize: 2.55, fontWeight: 'bold', align: 'left', mono: true },
      { kind: 'text', x: txRight, y: ry - 4.4, text: `${row.phaseLabel} · ${row.kwLabel}`, layer: 'E-TEXT', color: row.phaseColor, fontSize: 2.45, fontWeight: 'bold', align: 'right', mono: true },
      { kind: 'text', x: txLeft, y: ry + 0.5, text: clampText(row.specLabel, 44), layer: 'E-TEXT', color: palette.muted, fontSize: 2.1, align: 'left', mono: true },
      { kind: 'text', x: txRight, y: ry + 0.5, text: row.circuitsLabel, layer: 'E-TEXT', color: palette.muted, fontSize: 2.0, align: 'right', mono: true },
      { kind: 'text', x: txLeft, y: ry + 5.2, text: row.vdLabel, layer: 'E-TEXT', color: row.vdExceeded ? palette.warn : palette.ok, fontSize: 2.0, fontWeight: 'bold', align: 'left', mono: true },
      { kind: 'text', x: txRight, y: ry + 5.2, text: row.methodShort, layer: 'E-TEXT', color: palette.muted, fontSize: 1.85, align: 'right', mono: true }
    );

    if (row.targetType === 'SUBDB' && row.targetId) {
      worldHitboxes.push({
        id: `cb-subdb-${row.targetId}`,
        targetType: 'SUBDB',
        targetId: row.targetId,
        x: dbBoxX,
        y: ry - dbBoxH / 2,
        w: dbBoxW,
        h: dbBoxH,
        title: row.codeLabel,
        subtitle: `Fed from ${cb.code} · ${row.circuitsLabel}`,
        specs: [row.specLabel, `MD: ${row.kwLabel}`, row.vdLabel],
      });
    } else {
      const primaryDb = row.dbs[0];
      if (primaryDb) {
        worldHitboxes.push({
          id: `cb-db-${primaryDb.id}`,
          targetType: 'DB',
          targetId: primaryDb.id,
          x: dbBoxX,
          y: ry - dbBoxH / 2,
          w: dbBoxW,
          h: dbBoxH,
          title: row.codeLabel,
          subtitle: `Fed from ${row.parentCode || cb.code} · ${row.phaseLabel}`,
          specs: [row.specLabel, `MD: ${row.kwLabel}`, row.vdLabel],
        });
      }
    }
  });
}

// =========================================================================
// RENDER A SINGLE SHEET FROM A SHEET PLAN
// =========================================================================

function renderSheetPlan(
  plan: SheetPlan,
  sheetIndex: number,
  totalSheets: number,
  sheetsSummary: SldSheetSummary[],
  resolvedSheetMode: Exclude<SldSheetMode, 'auto'>,
  options: SldLayoutOptions,
  palette: Palette
): SldScene {
  const {
    projectName,
    projectDescription,
    client,
    engineer,
    msb,
    cableBusducts = [],
    dbs,
    directLoads,
    subDbs,
    voltageSystem,
    cableDefinitions,
    cableSchedule,
    drawingMetadata,
    showMeteringAndRelays = true,
    showCableCallouts = true,
    showBorderAndTitleBlock = true,
    isPrimaryMsb = true,
  } = options;

  const sheetSize = drawingMetadata?.sheetSize || 'A1';
  const sheetWidth = 841;
  const sheetHeight = 594;

  const worldPrimitives: SldPrimitive[] = [];
  const worldHitboxes: SldHitbox[] = [];

  const linkedCableBusductsAll = cableBusducts.filter(
    (cb) => cb.msbId === msb.id || cb.msbId === msb.code || (!cb.msbId && isPrimaryMsb)
  );
  const linkedCbIdSetAll = new Set(linkedCableBusductsAll.map((c) => c.id));
  const linkedSubDbsUnderMsbAll = subDbs.filter(
    (sb) => sb.msbId === msb.id || sb.msbId === msb.code || (!sb.msbId && isPrimaryMsb)
  );
  const linkedDirectSubDbsAll = linkedSubDbsUnderMsbAll.filter(
    (sb) => !sb.cableBusductId || !linkedCbIdSetAll.has(sb.cableBusductId)
  );
  const linkedDirectLoadsAll = directLoads.filter(
    (l) => l.msbId === msb.id || l.msbId === msb.code || (!l.msbId && isPrimaryMsb)
  );
  const directDbsCountAll = dbs.filter(
    (db) => db.subDbId === msb.id || db.subDbId === msb.code || (isPrimaryMsb && (db.subDbId === 'MSB' || db.subDbId === 'msb' || db.subDbId === 'msb-main'))
  ).length;
  const essentialCountAll =
    linkedCableBusductsAll.filter((cb) => cb.essentialGenset === 'FIRE_LIFT_SAFETY' || cb.essentialGenset === 'ESSENTIAL').length +
    linkedDirectSubDbsAll.filter((sb) => sb.essentialGenset === 'FIRE_LIFT_SAFETY' || sb.essentialGenset === 'ESSENTIAL').length +
    dbs.filter(
      (db) =>
        (db.subDbId === msb.id || db.subDbId === msb.code || (isPrimaryMsb && (db.subDbId === 'MSB' || db.subDbId === 'msb' || db.subDbId === 'msb-main'))) &&
        (db.essentialGenset === 'FIRE_LIFT_SAFETY' || db.essentialGenset === 'ESSENTIAL')
    ).length +
    linkedDirectLoadsAll.filter((l) => l.isEssential).length;
  const totalFeedersAll = linkedCableBusductsAll.length + linkedDirectSubDbsAll.length + linkedDirectLoadsAll.length + directDbsCountAll;

  const busbarText = `${msb.busbarSizing?.formattedDescription || `${msb.totalPlantCurrentAmps.toFixed(0)}A`} ${msb.busbarSizing?.material === 'ALUMINIUM' ? 'ALUMINIUM' : 'TINNED COPPER'} BUSBAR (${msb.busbarSizing?.shortCircuitCurrentIcwKA || 65}kA 1s)`;

  // =========================================================================
  // CASE A: DEDICATED RISER DETAIL SHEET
  // =========================================================================
  if (plan.kind === 'RISER_DETAIL') {
    const colGap = 22;
    let cursorX = 30;
    const riserXs: {
      col: Extract<OutgoingColumn, { kind: 'SUBDB' | 'CABLE_BUSDUCT' }>;
      x: number;
    }[] = [];

    plan.columns.forEach((col) => {
      if (col.kind !== 'SUBDB' && col.kind !== 'CABLE_BUSDUCT') return;
      const leftGutter = 34;
      const rightGutter = 152;
      const x = cursorX + leftGutter;
      riserXs.push({ col, x });
      cursorX += leftGutter + rightGutter + colGap;
    });

    riserXs.forEach(({ col, x }) => {
      if (col.kind === 'CABLE_BUSDUCT') {
        const cb = col.cb;
        const feederColor = col.isFire
          ? palette.fire
          : col.isEssential
          ? palette.essential
          : '#4338CA';
        const brkDesc = cb.incomerBreaker?.description || `${cb.incomerBreaker?.rating || 100}A 4P ${cb.incomerBreaker?.type || 'MCCB'}`;
        const cableInfo = resolveCableInstallationInfo(cb.incomerCable, cableDefinitions, cableSchedule);
        const vdCheck = getCableBusductVoltageDropValidation(cb);

        const cbBoxY = -28;
        worldPrimitives.push(
          { kind: 'line', x1: x, y1: 12, x2: x, y2: cbBoxY + 16, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.9 },
          { kind: 'polyline', points: [[x - 2.2, 8], [x, 4], [x + 2.2, 8]], layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.7 },
          { kind: 'rect', x: x - 34, y: 12, w: 124, h: 19, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.4 },
          { kind: 'text', x: x + 28, y: 17.0, text: `FROM ${msb.code} FEEDER F${col.feederIndex} (SEE SHT 1/${totalSheets})`, layer: 'E-TEXT', color: feederColor, fontSize: 2.55, fontWeight: 'bold', align: 'center', mono: true },
          { kind: 'text', x: x + 28, y: 22.0, text: clampText(`${brkDesc} · ${cb.incomerCable || 'N/A'}`, 46), layer: 'E-TEXT', color: palette.ink, fontSize: 2.25, align: 'center', mono: true },
          { kind: 'text', x: x + 28, y: 26.8, text: clampText(`${cableInfo.installationMethod} · L=${cb.cableLengthMeters ?? 35}m · ΔV=${(cb.voltageDropPercent ?? 0).toFixed(2)}% (${vdCheck.indicatorLabel})`, 50), layer: 'E-TEXT', color: vdCheck.status === 'EXCEEDED' ? palette.warn : palette.muted, fontSize: 2.0, align: 'center', mono: true }
        );

        const effectiveRows =
          col.riserRows.length > 0
            ? col.riserRows
            : buildCableBusductRiserRows(
                cb,
                col.linkedSubDbs,
                col.linkedDirectDbs,
                col.allDbs,
                palette,
                cableDefinitions,
                cableSchedule
              );

        emitCableBusductRiserStack(
          worldPrimitives,
          worldHitboxes,
          { ...col, riserRows: effectiveRows },
          x,
          cbBoxY,
          feederColor,
          msb.code,
          palette
        );
        return;
      }

      const sb = col.sb;
      const feederColor = col.isFire
        ? palette.fire
        : col.isEssential
        ? palette.essential
        : palette.subDb;
      const brkDesc = sb.incomerBreaker?.description || `${sb.incomerBreaker?.rating || 100}A 4P ${sb.incomerBreaker?.type || 'MCCB'}`;
      const cableInfo = resolveCableInstallationInfo(sb.incomerCable, cableDefinitions, cableSchedule);
      const vdCheck = getSubDbVoltageDropValidation(sb);

      const sbBoxY = -28;
      // Incoming feeder line from MSB cross-reference arrow below Sub-DB box
      worldPrimitives.push(
        { kind: 'line', x1: x, y1: 12, x2: x, y2: sbBoxY + 16, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.9 },
        { kind: 'polyline', points: [[x - 2.2, 8], [x, 4], [x + 2.2, 8]], layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.7 },
        { kind: 'rect', x: x - 34, y: 12, w: 124, h: 19, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.4 },
        { kind: 'text', x: x + 28, y: 17.0, text: `FROM ${msb.code} FEEDER F${col.feederIndex} (SEE SHT 1/${totalSheets})`, layer: 'E-TEXT', color: feederColor, fontSize: 2.55, fontWeight: 'bold', align: 'center', mono: true },
        { kind: 'text', x: x + 28, y: 22.0, text: clampText(`${brkDesc} · ${sb.incomerCable || 'N/A'}`, 46), layer: 'E-TEXT', color: palette.ink, fontSize: 2.25, align: 'center', mono: true },
        { kind: 'text', x: x + 28, y: 26.8, text: clampText(`${cableInfo.installationMethod} · L=${sb.cableLengthMeters ?? 35}m · ΔV=${(sb.voltageDropPercent ?? 0).toFixed(2)}% (${vdCheck.indicatorLabel})`, 50), layer: 'E-TEXT', color: vdCheck.status === 'EXCEEDED' ? palette.warn : palette.muted, fontSize: 2.0, align: 'center', mono: true }
      );

      // Emit the full Riser Stack (using riserRows; if layoutMode was 'spread', build riserRows anyway on Riser Detail Sheet)
      const effectiveRows =
        col.riserRows.length > 0
          ? col.riserRows
          : buildRiserRows(col.linkedDbs, sb, !!options.groupTypicalFloors, palette, cableDefinitions, cableSchedule);

      emitRiserStack(
        worldPrimitives,
        worldHitboxes,
        { ...col, riserRows: effectiveRows },
        x,
        sbBoxY,
        feederColor,
        msb.code,
        palette
      );
    });

    // Add Riser Sheet Banner at Top of World Content
    let minWorldY = -80;
    worldPrimitives.forEach((p) => {
      if (p.kind === 'line') minWorldY = Math.min(minWorldY, p.y1, p.y2);
      else if (p.kind === 'rect') minWorldY = Math.min(minWorldY, p.y);
    });
    const bannerCenterX = Math.max(120, (cursorX - colGap + 20) / 2);
    worldPrimitives.push(
      { kind: 'text', x: bannerCenterX, y: minWorldY - 12, text: `${msb.code} · ${plan.title.toUpperCase()}`, layer: 'E-TEXT', color: palette.ink, fontSize: 4.0, fontWeight: 'bold', align: 'center', mono: true },
      { kind: 'line', x1: 24, y1: minWorldY - 8, x2: Math.max(220, cursorX - colGap), y2: minWorldY - 8, layer: 'E-BUSBAR', color: palette.accent, strokeWidth: 0.6 }
    );
  } else {
    // =========================================================================
    // CASE B: MSB OVERVIEW OR FULL SLD SHEET (WITH BUSBAR + OUTGOING + INCOMING)
    // =========================================================================
    const isOverviewOnly = plan.kind === 'MSB_OVERVIEW';
    const trunkTopY = computeRequiredShaftTopY(plan.columns, showCableCallouts, cableDefinitions, cableSchedule);

    const essentialCols = plan.columns.filter((c) => c.isEssential);
    const normalCols = plan.columns.filter((c) => !c.isEssential);
    const hasLocalSplit = essentialCols.length > 0 && normalCols.length > 0;
    const allNormalOnly = essentialCols.length === 0;
    const allEssentialOnly = normalCols.length === 0 && plan.columns.length > 0;

    // Position columns with collision-aware gutters
    let cursorX = plan.hasLeftContinuation ? 56 : 36;
    const colPositions: { col: OutgoingColumn; x: number; left: number; right: number }[] = [];
    const couplerGap = hasLocalSplit ? 40 : 0;
    let couplerX = 0;

    plan.columns.forEach((col, idx) => {
      if (hasLocalSplit && idx === essentialCols.length) {
        couplerX = cursorX + couplerGap / 2 - 2;
        cursorX += couplerGap;
      }
      const left = cursorX;
      const x = left + col.leftGutter;
      const right = left + col.leftGutter + col.rightGutter;
      colPositions.push({ col, x, left, right });
      cursorX = right + 12;
    });

    const feedersStartX = colPositions[0]?.left ?? 40;
    const feedersEndX = colPositions.length > 0 ? colPositions[colPositions.length - 1].right : 180;

    // Compute X positions for Incoming Tx, Standby Generator, and APFC Capacitor Bank without ANY collision
    const capSteps = (msb.capacitorBankSizing?.steps || []).filter((s) => s.quantity > 0);
    const capSectionWidth = plan.includeCapBank ? Math.max(104, capSteps.length * 24 + 44) : 0;

    let genTargetX = 68;
    let mainIncomerX = 180;

    if (plan.includeIncoming || plan.includeGenset) {
      if (hasLocalSplit) {
        // Place Generator cleanly under EMSB (left of couplerX), and Main Tx Incomer cleanly under MSB (right of couplerX)
        genTargetX = Math.min(couplerX - 44, Math.max(76, (feedersStartX + couplerX - 18) / 2));
        mainIncomerX = Math.max(couplerX + 60, genTargetX + 114);
      } else {
        // Non-split on this sheet: keep >= 114 units between genTargetX and mainIncomerX so Metering panel never overlaps Gen CT/relay
        const centerRef = Math.max(160, (feedersStartX + feedersEndX) / 2);
        genTargetX = Math.max(74, centerRef - 66);
        mainIncomerX = genTargetX + 114;
      }
    }

    const incomingLeftNeed = plan.includeGenset ? genTargetX - 54 : plan.includeIncoming ? mainIncomerX - 54 : feedersStartX;
    const incomingRightNeed = plan.includeIncoming ? mainIncomerX + 58 : plan.includeGenset ? genTargetX + 36 : feedersEndX;

    const busStartX = Math.min(plan.hasLeftContinuation ? 20 : 24, feedersStartX - 16, incomingLeftNeed);
    let busEndX = Math.max(feedersEndX + 18, incomingRightNeed, busStartX + 260);

    let capRootX = busEndX - 50;
    if (plan.includeCapBank) {
      const minCapLeft = Math.max(feedersEndX + 16, plan.includeIncoming ? mainIncomerX + 58 : busStartX + 120);
      capRootX = minCapLeft + capSectionWidth / 2;
      busEndX = Math.max(busEndX, capRootX + capSectionWidth / 2 + 16);
    }

    if (plan.hasRightContinuation) {
      busEndX += 24;
    }

    const busY = 0;

    // =========================================================================
    // 1. HORIZONTAL MSB BUSBAR(S) + BUS-COUPLER + CONTINUATION ARROWS
    // =========================================================================
    if (hasLocalSplit) {
      const emsbEndX = couplerX - 10;
      const normalStartX = couplerX + 10;

      worldPrimitives.push(
        { kind: 'line', x1: busStartX, y1: busY, x2: emsbEndX, y2: busY, layer: 'E-BUSBAR', color: palette.busbarEssential, strokeWidth: 2.2 },
        { kind: 'line', x1: normalStartX, y1: busY, x2: busEndX, y2: busY, layer: 'E-BUSBAR', color: palette.busbarNormal, strokeWidth: 2.2 },
        { kind: 'line', x1: emsbEndX, y1: busY, x2: normalStartX, y2: busY, layer: 'E-BUSBAR', color: palette.ink, strokeWidth: 0.9 }
      );
      emitHorizontalBreakerSymbol(worldPrimitives, couplerX, busY, 'ACB', palette, palette.ink);
      worldPrimitives.push(
        { kind: 'text', x: couplerX, y: busY - 5, text: 'BUS-COUPLER', layer: 'E-TEXT', color: palette.accent, fontSize: 3.1, fontWeight: 'bold', align: 'center', mono: true },
        { kind: 'text', x: couplerX, y: busY + 6.5, text: `${msb.mainIncomerBreaker?.rating || 1600}A ACB`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.8, align: 'center', mono: true },
        { kind: 'text', x: (busStartX + emsbEndX) / 2, y: busY + 7.5, text: `EMSB SECTION (ESSENTIAL) · ${busbarText}`, layer: 'E-TEXT', color: palette.busbarEssential, fontSize: 3.1, fontWeight: 'bold', align: 'center', mono: true },
        { kind: 'text', x: (normalStartX + busEndX) / 2, y: busY + 7.5, text: `${msb.code} MAIN BUSBAR · ${busbarText}`, layer: 'E-TEXT', color: palette.ink, fontSize: 3.1, fontWeight: 'bold', align: 'center', mono: true }
      );
    } else {
      const busCol = allEssentialOnly ? palette.busbarEssential : palette.busbarNormal;
      const sectionTitle = allEssentialOnly
        ? `${msb.code} EMSB SECTION · ${busbarText}`
        : `${msb.code} · ${busbarText}`;
      worldPrimitives.push(
        { kind: 'line', x1: busStartX, y1: busY, x2: busEndX, y2: busY, layer: 'E-BUSBAR', color: busCol, strokeWidth: 2.3 },
        { kind: 'text', x: (busStartX + busEndX) / 2, y: busY + 7.5, text: sectionTitle, layer: 'E-TEXT', color: busCol, fontSize: 3.3, fontWeight: 'bold', align: 'center', mono: true }
      );
    }

    // Continuation Arrows when MSB spans multiple sheets
    if (plan.hasLeftContinuation) {
      worldPrimitives.push(
        { kind: 'polyline', points: [[busStartX + 4, busY - 2.6], [busStartX, busY], [busStartX + 4, busY + 2.6]], layer: 'E-BUSBAR', color: palette.accent, strokeWidth: 0.9 },
        { kind: 'text', x: busStartX, y: busY - 5.2, text: `◀ ${plan.leftContLabel || 'CONT. FROM PREV SHEET'}`, layer: 'E-TEXT', color: palette.accent, fontSize: 2.7, fontWeight: 'bold', align: 'left', mono: true }
      );
    }
    if (plan.hasRightContinuation) {
      worldPrimitives.push(
        { kind: 'polyline', points: [[busEndX - 4, busY - 2.6], [busEndX, busY], [busEndX - 4, busY + 2.6]], layer: 'E-BUSBAR', color: palette.accent, strokeWidth: 0.9 },
        { kind: 'text', x: busEndX, y: busY - 5.2, text: `${plan.rightContLabel || 'CONT. ON NEXT SHEET'} ▶`, layer: 'E-TEXT', color: palette.accent, fontSize: 2.7, fontWeight: 'bold', align: 'right', mono: true }
      );
    }

    worldHitboxes.push({
      id: `msb-${msb.id}`,
      targetType: 'MSB',
      targetId: msb.id,
      x: busStartX,
      y: busY - 6,
      w: busEndX - busStartX,
      h: 16,
      title: msb.code,
      subtitle: `${voltageSystem.Vll}V / ${voltageSystem.Vln}V · ${voltageSystem.frequency}Hz · DF ×${msb.overallBuildingDiversityFactor.toFixed(2)}`,
      specs: [
        `Total MD: ${msb.totalPlantMaximumDemandKW.toFixed(1)} kW (${msb.totalPlantMaximumDemandKVA.toFixed(1)} kVA)`,
        `Plant Current: ${msb.totalPlantCurrentAmps.toFixed(0)} A`,
        `Main Incomer: ${msb.mainIncomerBreaker?.description || 'N/A'}`,
        `Busbar: ${busbarText}`,
      ],
    });

    // =========================================================================
    // 2. INCOMING SUPPLY: TRANSFORMER + STANDBY GENSET + ATS + METERING
    // =========================================================================
    const acb = msb.mainIncomerBreaker;
    const acbRating = acb?.rating || 1600;
    const acbType: BreakerType = acb?.type || (acbRating >= 800 ? 'ACB' : 'MCCB');
    const ctRatio = drawingMetadata?.ctRatioOverride || deriveCtRatio(acbRating);
    const txKva = msb.transformerSizing?.recommendedKVA || 1000;
    const txLoad = msb.transformerSizing?.loadingPercent || 0;
    const txFlc = msb.transformerSizing?.fullLoadCurrentAmps || 0;
    const genPrime = msb.generatorSizing?.recommendedPrimeKVA || 500;
    const genStandby = msb.generatorSizing?.recommendedStandbyKVA || Math.round(genPrime * 1.1);
    const genBreakerRating = Math.max(100, Math.ceil((msb.generatorSizing?.fullLoadCurrentAmps || 500) / 100) * 100);
    const incomingSpec =
      drawingMetadata?.incomingCableSpec ||
      (acbRating >= 1000
        ? `Copper Sandwich Busduct ${acbRating}A`
        : `2x (4x1C 300mm² Cu/XLPE/PVC + E)`);

    if (plan.includeIncoming) {
      const txCenterY = 128;
      worldPrimitives.push(
        { kind: 'line', x1: mainIncomerX, y1: busY, x2: mainIncomerX, y2: 36, layer: 'E-FEEDER', color: palette.ink, strokeWidth: 0.9 },
        { kind: 'line', x1: mainIncomerX, y1: 48, x2: mainIncomerX, y2: txCenterY - 14, layer: 'E-FEEDER', color: palette.ink, strokeWidth: 0.9 },
        { kind: 'circle', cx: mainIncomerX, cy: busY, r: 1.4, layer: 'E-BUSBAR', color: palette.ink, fill: palette.ink, strokeWidth: 0.4 }
      );

      emitVerticalBreakerSymbol(worldPrimitives, mainIncomerX, 42, acbType, palette, palette.ink, acbType === 'ACB');
      worldPrimitives.push(
        { kind: 'text', x: mainIncomerX + 7, y: 39, text: `MAIN INCOMER: ${acbRating}A ${acb?.poles || 4}P ${acbType}`, layer: 'E-TEXT', color: palette.ink, fontSize: 3.1, fontWeight: 'bold', align: 'left', mono: true },
        { kind: 'text', x: mainIncomerX + 7, y: 44, text: `${acb?.breakingCapacityKA || 50}kA · ${msb.totalPlantMaximumDemandKW.toFixed(1)}kW (${msb.totalPlantCurrentAmps.toFixed(0)}A)`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.75, align: 'left', mono: true }
      );

      if (showMeteringAndRelays) {
        emitCtSymbol(worldPrimitives, mainIncomerX, 60, palette.accent);
        worldPrimitives.push(
          { kind: 'text', x: mainIncomerX + 6.5, y: 58.5, text: `CT ${ctRatio} Cl.1.0 & 5P10`, layer: 'E-TEXT', color: palette.accent, fontSize: 2.7, fontWeight: 'bold', align: 'left', mono: true },
          { kind: 'line', x1: mainIncomerX + 5, y1: 60, x2: mainIncomerX + 5, y2: 72, layer: 'E-METERING', color: palette.accent, strokeWidth: 0.35 },
          { kind: 'rect', x: mainIncomerX + 5, y: 63, w: 14, h: 5.5, layer: 'E-METERING', color: palette.accent, fill: palette.fillPanel, strokeWidth: 0.35 },
          { kind: 'text', x: mainIncomerX + 12, y: 66, text: 'O/C + E/F', layer: 'E-TEXT', color: palette.ink, fontSize: 2.35, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
          { kind: 'rect', x: mainIncomerX + 5, y: 70, w: 14, h: 5.5, layer: 'E-METERING', color: palette.accent, fill: palette.fillPanel, strokeWidth: 0.35 },
          { kind: 'text', x: mainIncomerX + 12, y: 73, text: 'ELR (ZCT)', layer: 'E-TEXT', color: palette.ink, fontSize: 2.35, align: 'center', baseline: 'middle', mono: true },
          { kind: 'line', x1: mainIncomerX + 19, y1: 65.5, x2: mainIncomerX + 22, y2: 65.5, layer: 'E-METERING', color: palette.accent, strokeWidth: 0.3, dash: [1.5, 1.2] },
          { kind: 'line', x1: mainIncomerX + 22, y1: 65.5, x2: mainIncomerX + 22, y2: 42, layer: 'E-METERING', color: palette.accent, strokeWidth: 0.3, dash: [1.5, 1.2] },
          { kind: 'line', x1: mainIncomerX + 22, y1: 42, x2: mainIncomerX + 4.5, y2: 42, layer: 'E-METERING', color: palette.accent, strokeWidth: 0.3, dash: [1.5, 1.2] }
        );

        const meterX = mainIncomerX - 46;
        const meterY = 14;
        worldPrimitives.push(
          { kind: 'line', x1: mainIncomerX, y1: 22, x2: meterX + 38, y2: 22, layer: 'E-METERING', color: palette.muted, strokeWidth: 0.35 },
          { kind: 'rect', x: meterX, y: meterY, w: 38, h: 17, layer: 'E-METERING', color: palette.muted, fill: palette.fillPanel, strokeWidth: 0.4 },
          { kind: 'text', x: meterX + 19, y: meterY + 3.2, text: 'METERING & INDICATION', layer: 'E-TEXT', color: palette.muted, fontSize: 2.35, fontWeight: 'bold', align: 'center', mono: true },
          { kind: 'rect', x: meterX + 2.5, y: meterY + 5, w: 9, h: 5.5, layer: 'E-METERING', color: palette.ink, fill: palette.fillPanel, strokeWidth: 0.35 },
          { kind: 'text', x: meterX + 7, y: meterY + 8, text: 'DPM', layer: 'E-TEXT', color: palette.ink, fontSize: 2.35, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
          { kind: 'circle', cx: meterX + 17, cy: meterY + 7.7, r: 2.6, layer: 'E-METERING', color: palette.ink, fill: palette.fillPanel, strokeWidth: 0.35 },
          { kind: 'text', x: meterX + 17, y: meterY + 7.9, text: 'A', layer: 'E-TEXT', color: palette.ink, fontSize: 2.5, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
          { kind: 'circle', cx: meterX + 24.5, cy: meterY + 7.7, r: 2.6, layer: 'E-METERING', color: palette.ink, fill: palette.fillPanel, strokeWidth: 0.35 },
          { kind: 'text', x: meterX + 24.5, y: meterY + 7.9, text: 'V', layer: 'E-TEXT', color: palette.ink, fontSize: 2.5, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
          { kind: 'circle', cx: meterX + 30.5, cy: meterY + 6.5, r: 1.1, layer: 'E-METERING', color: palette.phaseR, fill: palette.phaseR, strokeWidth: 0.25 },
          { kind: 'circle', cx: meterX + 33.2, cy: meterY + 6.5, r: 1.1, layer: 'E-METERING', color: palette.phaseY, fill: palette.phaseY, strokeWidth: 0.25 },
          { kind: 'circle', cx: meterX + 35.8, cy: meterY + 6.5, r: 1.1, layer: 'E-METERING', color: palette.phaseB, fill: palette.phaseB, strokeWidth: 0.25 },
          { kind: 'text', x: meterX + 33, y: meterY + 9.5, text: 'R-Y-B', layer: 'E-TEXT', color: palette.muted, fontSize: 2.05, align: 'center', mono: true },
          { kind: 'text', x: meterX + 19, y: meterY + 14.3, text: 'A.S.S. · V.S.S. · SPD TYPE 1+2', layer: 'E-TEXT', color: palette.muted, fontSize: 2.15, align: 'center', mono: true }
        );
      }

      worldPrimitives.push(
        { kind: 'text', x: mainIncomerX - 4, y: 95, text: incomingSpec, layer: 'E-TEXT', color: palette.ink, fontSize: 2.9, fontWeight: 'bold', align: 'right', mono: true },
        { kind: 'text', x: mainIncomerX - 4, y: 100, text: 'INCOMING LV FEEDER FROM TX', layer: 'E-TEXT', color: palette.muted, fontSize: 2.5, align: 'right', mono: true },
        { kind: 'circle', cx: mainIncomerX, cy: txCenterY - 5.5, r: 8.5, layer: 'E-SYMBOL', color: palette.accent, fill: palette.fillPanel, strokeWidth: 0.6 },
        { kind: 'circle', cx: mainIncomerX, cy: txCenterY + 5.5, r: 8.5, layer: 'E-SYMBOL', color: palette.accent, strokeWidth: 0.6 },
        { kind: 'polyline', points: [[mainIncomerX, txCenterY - 8.5], [mainIncomerX - 2.6, txCenterY - 4], [mainIncomerX + 2.6, txCenterY - 4]], closed: true, layer: 'E-SYMBOL', color: palette.accent, strokeWidth: 0.4 },
        { kind: 'line', x1: mainIncomerX, y1: txCenterY + 5.5, x2: mainIncomerX, y2: txCenterY + 2.5, layer: 'E-SYMBOL', color: palette.accent, strokeWidth: 0.4 },
        { kind: 'line', x1: mainIncomerX, y1: txCenterY + 5.5, x2: mainIncomerX - 2.4, y2: txCenterY + 7.5, layer: 'E-SYMBOL', color: palette.accent, strokeWidth: 0.4 },
        { kind: 'line', x1: mainIncomerX, y1: txCenterY + 5.5, x2: mainIncomerX + 2.4, y2: txCenterY + 7.5, layer: 'E-SYMBOL', color: palette.accent, strokeWidth: 0.4 },
        { kind: 'line', x1: mainIncomerX + 8.5, y1: txCenterY + 5.5, x2: mainIncomerX + 14, y2: txCenterY + 5.5, layer: 'E-SYMBOL', color: palette.ink, strokeWidth: 0.4 },
        { kind: 'line', x1: mainIncomerX + 14, y1: txCenterY + 5.5, x2: mainIncomerX + 14, y2: txCenterY + 8.5, layer: 'E-SYMBOL', color: palette.ink, strokeWidth: 0.4 },
        { kind: 'text', x: mainIncomerX, y: txCenterY + 20, text: `TX: ${txKva} kVA (${msb.transformerSizing?.recommendedUnits || 1}x${msb.transformerSizing?.unitRatingKVA || txKva}kVA)`, layer: 'E-TEXT', color: palette.accent, fontSize: 3.2, fontWeight: 'bold', align: 'center', mono: true },
        { kind: 'text', x: mainIncomerX, y: txCenterY + 25, text: `11kV / ${voltageSystem.Vll}V Dyn11 · Load ${txLoad.toFixed(1)}% · FLC ${txFlc.toFixed(0)}A`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.7, align: 'center', mono: true }
      );
      emitEarthSymbol(worldPrimitives, mainIncomerX + 14, txCenterY + 10.5, palette.ink);

      worldHitboxes.push({
        id: `tx-${msb.id}`,
        targetType: 'TX',
        targetId: msb.id,
        x: mainIncomerX - 25,
        y: txCenterY - 16,
        w: 50,
        h: 45,
        title: `Distribution Transformer (${txKva} kVA)`,
        subtitle: `11kV / ${voltageSystem.Vll}V, 3-Phase ${voltageSystem.frequency}Hz, Dyn11`,
        specs: [
          `Configuration: ${msb.transformerSizing?.recommendedUnits || 1} × ${msb.transformerSizing?.unitRatingKVA || txKva} kVA`,
          `Loading: ${txLoad.toFixed(1)}% · Spare: ${(msb.transformerSizing?.spareCapacityKVA || 0).toFixed(0)} kVA`,
          `Secondary FLC: ${txFlc.toFixed(0)} A`,
        ],
      });
    }

    if (plan.includeGenset) {
      const genCenterY = 128;
      worldPrimitives.push(
        { kind: 'line', x1: genTargetX, y1: busY, x2: genTargetX, y2: 36, layer: 'E-GENSET', color: palette.gen, strokeWidth: 0.8 },
        { kind: 'line', x1: genTargetX, y1: 48, x2: genTargetX, y2: genCenterY - 11, layer: 'E-GENSET', color: palette.gen, strokeWidth: 0.8 },
        { kind: 'circle', cx: genTargetX, cy: busY, r: 1.3, layer: 'E-BUSBAR', color: palette.gen, fill: palette.gen, strokeWidth: 0.4 }
      );

      emitVerticalBreakerSymbol(worldPrimitives, genTargetX, 42, genBreakerRating >= 800 ? 'ACB' : 'MCCB', palette, palette.gen, genBreakerRating >= 800);
      worldPrimitives.push(
        { kind: 'text', x: genTargetX - 6, y: 39.5, text: `GEN INCOMER: ${genBreakerRating}A 4P`, layer: 'E-TEXT', color: palette.gen, fontSize: 2.9, fontWeight: 'bold', align: 'right', mono: true },
        { kind: 'text', x: genTargetX - 6, y: 44, text: `${genBreakerRating >= 800 ? 'ACB' : 'MCCB'} (ATS INTERLOCKED)`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.5, align: 'right', mono: true }
      );

      if (plan.includeIncoming) {
        worldPrimitives.push(
          { kind: 'line', x1: genTargetX + 4.5, y1: 42, x2: mainIncomerX - 4.5, y2: 42, layer: 'E-INTERLOCK', color: palette.fire, strokeWidth: 0.45, dash: [2.2, 1.4] },
          { kind: 'circle', cx: (genTargetX + mainIncomerX) / 2, cy: 42, r: 3.0, layer: 'E-INTERLOCK', color: palette.fire, fill: palette.fillPanel, strokeWidth: 0.45 },
          { kind: 'text', x: (genTargetX + mainIncomerX) / 2, y: 42.2, text: 'M', layer: 'E-TEXT', color: palette.fire, fontSize: 2.9, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
          { kind: 'text', x: (genTargetX + mainIncomerX) / 2, y: 48.2, text: 'MECH. & ELEC. INTERLOCK (ATS)', layer: 'E-TEXT', color: palette.fire, fontSize: 2.5, fontWeight: 'bold', align: 'center', mono: true }
        );
        if (hasLocalSplit) {
          worldPrimitives.push({
            kind: 'line',
            x1: couplerX,
            y1: busY + 3,
            x2: couplerX,
            y2: 42,
            layer: 'E-INTERLOCK',
            color: palette.fire,
            strokeWidth: 0.4,
            dash: [1.8, 1.2],
          });
        }
      }

      if (showMeteringAndRelays) {
        emitCtSymbol(worldPrimitives, genTargetX, 62, palette.gen);
        worldPrimitives.push(
          { kind: 'rect', x: genTargetX + 5, y: 59.2, w: 14, h: 5.5, layer: 'E-METERING', color: palette.gen, fill: palette.fillPanel, strokeWidth: 0.35 },
          { kind: 'text', x: genTargetX + 12, y: 62.1, text: 'O/C+E/F', layer: 'E-TEXT', color: palette.gen, fontSize: 2.2, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true }
        );
      }

      worldPrimitives.push(
        { kind: 'circle', cx: genTargetX, cy: genCenterY, r: 10.5, layer: 'E-GENSET', color: palette.gen, fill: palette.fillPanel, strokeWidth: 0.65 },
        { kind: 'text', x: genTargetX, y: genCenterY - 1.2, text: 'G', layer: 'E-TEXT', color: palette.gen, fontSize: 6.5, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
        { kind: 'text', x: genTargetX, y: genCenterY + 5.2, text: '3~', layer: 'E-TEXT', color: palette.gen, fontSize: 3.2, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
        { kind: 'line', x1: genTargetX + 10.5, y1: genCenterY, x2: genTargetX + 15.5, y2: genCenterY, layer: 'E-GENSET', color: palette.ink, strokeWidth: 0.4 },
        { kind: 'line', x1: genTargetX + 15.5, y1: genCenterY, x2: genTargetX + 15.5, y2: genCenterY + 3.5, layer: 'E-GENSET', color: palette.ink, strokeWidth: 0.4 },
        { kind: 'text', x: genTargetX, y: genCenterY + 16, text: `GEN-SET: ${genPrime} kVA PRIME / ${genStandby} kVA STANDBY`, layer: 'E-TEXT', color: palette.gen, fontSize: 3.1, fontWeight: 'bold', align: 'center', mono: true },
        { kind: 'text', x: genTargetX, y: genCenterY + 21, text: `${voltageSystem.Vll}V 3Ph ${voltageSystem.frequency}Hz · PF 0.8 · Ess MD ${(msb.generatorSizing?.essentialDemandKW || 0).toFixed(1)}kW`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.6, align: 'center', mono: true }
      );
      emitEarthSymbol(worldPrimitives, genTargetX + 15.5, genCenterY + 5.5, palette.ink);

      worldHitboxes.push({
        id: `gen-${msb.id}`,
        targetType: 'GENSET',
        targetId: msb.id,
        x: genTargetX - 24,
        y: genCenterY - 13,
        w: 48,
        h: 40,
        title: `Standby Generator Set (${genPrime} kVA Prime)`,
        subtitle: `${voltageSystem.Vll}V, 3-Phase, ${voltageSystem.frequency}Hz, PF 0.8`,
        specs: [
          `Standby Rating: ${genStandby} kVA`,
          `Essential Load MD: ${(msb.generatorSizing?.essentialDemandKW || 0).toFixed(1)} kW (${(msb.generatorSizing?.essentialDemandKVA || 0).toFixed(1)} kVA)`,
          `Loading: ${(msb.generatorSizing?.loadingPercent || 0).toFixed(1)}%`,
        ],
      });
    }

    // =========================================================================
    // 3. CAPACITOR BANK SECTION
    // =========================================================================
    if (plan.includeCapBank) {
      const capBank = msb.capacitorBankSizing;
      const capBusY = 74;

      worldPrimitives.push(
        { kind: 'line', x1: capRootX, y1: busY, x2: capRootX, y2: 28, layer: 'E-CAPBANK', color: palette.cap, strokeWidth: 0.8 },
        { kind: 'line', x1: capRootX, y1: 38, x2: capRootX, y2: capBusY, layer: 'E-CAPBANK', color: palette.cap, strokeWidth: 0.8 },
        { kind: 'circle', cx: capRootX, cy: busY, r: 1.3, layer: 'E-BUSBAR', color: palette.cap, fill: palette.cap, strokeWidth: 0.4 }
      );

      const capIncomerRating = capBank?.mainIncomerBreakerRating || 400;
      emitVerticalBreakerSymbol(worldPrimitives, capRootX, 33, capIncomerRating >= 800 ? 'ACB' : 'MCCB', palette, palette.cap);

      const ckSetting = drawingMetadata?.pfrCkSetting || '0.40';
      worldPrimitives.push(
        { kind: 'text', x: capRootX + 5.5, y: 31.5, text: `CAP BANK: ${capIncomerRating}A 3P ${capIncomerRating >= 800 ? 'ACB' : 'MCCB'}`, layer: 'E-TEXT', color: palette.cap, fontSize: 3.0, fontWeight: 'bold', align: 'left', mono: true },
        { kind: 'text', x: capRootX + 5.5, y: 36, text: `${capBank?.recommendedBankKVAr || 0} kVAr @ ${capBank?.vRated || 525}V (${Math.round(capBank?.totalConfiguredKVArSupply || 0)} kVAr @ ${capBank?.vSupply || 420}V)`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.6, align: 'left', mono: true }
      );

      if (showMeteringAndRelays) {
        emitCtSymbol(worldPrimitives, capRootX, 49, palette.cap);
        worldPrimitives.push(
          { kind: 'rect', x: capRootX + 5, y: 44, w: 34, h: 12, layer: 'E-CAPBANK', color: palette.cap, fill: palette.fillPanel, strokeWidth: 0.4 },
          { kind: 'text', x: capRootX + 22, y: 48.2, text: `PFR (${capBank?.totalConfiguredSteps || msb.capacitorStepsCount || 12}-STEP APFC)`, layer: 'E-TEXT', color: palette.cap, fontSize: 2.55, fontWeight: 'bold', align: 'center', mono: true },
          { kind: 'text', x: capRootX + 22, y: 52.8, text: `C/K: ${ckSetting} · PF ${(msb.initialPowerFactor ?? 0.8).toFixed(2)}→${(msb.targetPowerFactor ?? 0.99).toFixed(2)}`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.25, align: 'center', mono: true }
        );
      }

      if (capSteps.length > 0) {
        const stepSpacing = 22;
        const totalStepSpan = (capSteps.length - 1) * stepSpacing;
        const stepStartX = capRootX - totalStepSpan / 2;
        const capSubLeft = Math.min(capRootX - 16, stepStartX - 8);
        const capSubRight = Math.max(capRootX + 16, stepStartX + totalStepSpan + 8);

        worldPrimitives.push(
          { kind: 'line', x1: capSubLeft, y1: capBusY, x2: capSubRight, y2: capBusY, layer: 'E-CAPBANK', color: palette.cap, strokeWidth: 1.4 }
        );

        capSteps.forEach((step, idx) => {
          const sx = stepStartX + idx * stepSpacing;
          worldPrimitives.push(
            { kind: 'line', x1: sx, y1: capBusY, x2: sx, y2: 112, layer: 'E-CAPBANK', color: palette.cap, strokeWidth: 0.45 },
            { kind: 'circle', cx: sx, cy: capBusY, r: 0.9, layer: 'E-CAPBANK', color: palette.cap, fill: palette.cap, strokeWidth: 0.3 }
          );
          emitVerticalBreakerSymbol(worldPrimitives, sx, 84, 'MCCB', palette, palette.cap);
          emitContactorSymbol(worldPrimitives, sx, 97, palette.cap, palette);
          emitCapacitorSymbol(worldPrimitives, sx, 108, palette.cap, palette);
          worldPrimitives.push(
            { kind: 'text', x: sx, y: 117, text: `${step.quantity}×${step.sizeKVAr}kVAr`, layer: 'E-TEXT', color: palette.cap, fontSize: 2.5, fontWeight: 'bold', align: 'center', mono: true },
            { kind: 'text', x: sx, y: 121.5, text: `${step.proposedMCCBRating}A MCCB`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.2, align: 'center', mono: true }
          );
        });
      } else {
        worldPrimitives.push(
          { kind: 'text', x: capRootX, y: capBusY + 8, text: 'APFC CAPACITOR BANK (AUTO STEP CONFIG)', layer: 'E-TEXT', color: palette.cap, fontSize: 2.8, align: 'center', mono: true }
        );
      }

      worldHitboxes.push({
        id: `cap-${msb.id}`,
        targetType: 'CAPBANK',
        targetId: msb.id,
        x: capRootX - Math.max(30, capSectionWidth / 2),
        y: 26,
        w: Math.max(60, capSectionWidth),
        h: 98,
        title: `APFC Capacitor Bank (${capBank?.recommendedBankKVAr || 0} kVAr @ ${capBank?.vRated || 525}V)`,
        subtitle: `${capBank?.totalConfiguredSteps || 0} Active Steps · C/K = ${ckSetting}`,
        specs: [
          `Effective Output: ${Math.round(capBank?.totalConfiguredKVArSupply || 0)} kVAr @ ${capBank?.vSupply || 420}V`,
          `Main Breaker: ${capIncomerRating}A 3P`,
          `Steps: ${capBank?.recommendedSteps || 'None'}`,
        ],
      });
    }

    // =========================================================================
    // 4. OUTGOING FEEDERS
    // =========================================================================
    colPositions.forEach(({ col, x }) => {
      const feederColor = col.isFire
        ? palette.fire
        : col.isEssential
        ? palette.essential
        : col.kind === 'CABLE_BUSDUCT'
        ? '#4338CA'
        : col.kind === 'SUBDB'
        ? palette.subDb
        : col.kind === 'DIRECT_DB'
        ? palette.finalDb
        : palette.accent;
      const busColor = col.isEssential ? palette.busbarEssential : palette.ink;

      emitFeederShaft(
        worldPrimitives,
        col,
        x,
        busY,
        trunkTopY,
        feederColor,
        busColor,
        palette,
        showMeteringAndRelays,
        showCableCallouts,
        cableDefinitions,
        cableSchedule
      );

      if (col.kind === 'CABLE_BUSDUCT') {
        const cb = col.cb;
        const brkDesc = cb.incomerBreaker?.description || `${cb.incomerBreaker?.rating || 100}A 4P ${cb.incomerBreaker?.type || 'MCCB'}`;
        const totalChildren = col.linkedSubDbs.length + col.linkedDirectDbs.length;

        if (isOverviewOnly) {
          const boxW = 54;
          const boxH = 24;
          const boxY = trunkTopY - boxH;
          const riserSheetNum = (col.riserSheetIndex ?? 1) + 1;
          const countSummary = [
            col.linkedSubDbs.length > 0 ? `${col.linkedSubDbs.length} Sub` : '',
            col.linkedDirectDbs.length > 0 ? `${col.linkedDirectDbs.length} DB` : '',
          ]
            .filter(Boolean)
            .join(' · ') || '0 Feeders';

          worldPrimitives.push(
            { kind: 'rect', x: x - boxW / 2, y: boxY, w: boxW, h: boxH, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.65 }
          );
          emitDbSymbolBox(worldPrimitives, x - boxW / 2, boxY, 7.5, 7.5, feederColor, palette);
          worldPrimitives.push(
            { kind: 'text', x: x + 3.5, y: boxY + 6.4, text: `${clampText(cb.code, 14)} [BC]`, layer: 'E-TEXT', color: feederColor, fontSize: 3.1, fontWeight: 'bold', align: 'center', mono: true },
            { kind: 'text', x, y: boxY + 13.4, text: `MD ${cb.maximumDemandKW.toFixed(1)}kW · ${cb.incomerCurrentAmps.toFixed(0)}A`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.2, align: 'center', mono: true },
            { kind: 'text', x, y: boxY + 20.0, text: totalChildren > 0 ? `${countSummary} · RISER SHT ${riserSheetNum}` : 'BRANCH-CABLE', layer: 'E-TEXT', color: palette.accent, fontSize: 2.1, fontWeight: 'bold', align: 'center', mono: true }
          );

          worldHitboxes.push({
            id: `cb-${cb.id}`,
            targetType: 'CABLE_BUSDUCT',
            targetId: cb.id,
            x: x - boxW / 2,
            y: boxY,
            w: boxW,
            h: boxH,
            title: cb.code,
            subtitle: `Fed from ${msb.code} (F${col.feederIndex}) · ${countSummary}`,
            specs: [
              `MD: ${cb.maximumDemandKW.toFixed(1)} kW (${cb.incomerCurrentAmps.toFixed(1)} A)`,
              `Breaker: ${brkDesc}`,
              `Feeder: ${cb.incomerCable} (${cb.cableLengthMeters ?? 35}m, ΔV ${(cb.voltageDropPercent ?? 0).toFixed(2)}%)`,
            ],
            jumpToSheetIndex: totalChildren > 0 ? col.riserSheetIndex : undefined,
          });
        } else if (col.useRiser) {
          const cbBoxY = trunkTopY - 16;
          emitCableBusductRiserStack(worldPrimitives, worldHitboxes, col, x, cbBoxY, feederColor, msb.code, palette);
        } else {
          // HORIZONTAL CABLE/BUSDUCT TREE
          const childSpacing = 54;
          const cbBusW = Math.max(62, (Math.max(1, totalChildren) - 1) * childSpacing + 34);
          const cbBusLeft = x - cbBusW / 2;
          const cbBusRight = x + cbBusW / 2;
          const cbBusY = trunkTopY - 16;

          worldPrimitives.push(
            { kind: 'line', x1: x, y1: trunkTopY, x2: x, y2: cbBusY, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.7 },
            { kind: 'line', x1: cbBusLeft, y1: cbBusY, x2: cbBusRight, y2: cbBusY, layer: 'E-BUSBAR', color: feederColor, strokeWidth: 1.7 },
            { kind: 'circle', cx: x, cy: cbBusY, r: 1.1, layer: 'E-BUSBAR', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
            { kind: 'rect', x: x - 29, y: cbBusY + 2.5, w: 58, h: 11, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.5 },
            { kind: 'text', x, y: cbBusY + 6.6, text: `${cb.code} [BC]`, layer: 'E-TEXT', color: feederColor, fontSize: 2.65, fontWeight: 'bold', align: 'center', mono: true },
            { kind: 'text', x, y: cbBusY + 11.0, text: `MD ${cb.maximumDemandKW.toFixed(1)}kW (${cb.incomerCurrentAmps.toFixed(0)}A) · DF ×${cb.groupDiversityFactor.toFixed(2)}`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.05, align: 'center', mono: true }
          );

          worldHitboxes.push({
            id: `cb-${cb.id}`,
            targetType: 'CABLE_BUSDUCT',
            targetId: cb.id,
            x: x - 29,
            y: cbBusY - 2,
            w: 58,
            h: 16,
            title: cb.code,
            subtitle: `Fed from ${msb.code} · ${col.linkedSubDbs.length} Sub-DBs · ${col.linkedDirectDbs.length} Direct DBs`,
            specs: [
              `MD: ${cb.maximumDemandKW.toFixed(1)} kW (${cb.incomerCurrentAmps.toFixed(1)} A)`,
              `Breaker: ${brkDesc}`,
              `Feeder: ${cb.incomerCable} (${cb.cableLengthMeters ?? 35}m, ΔV ${(cb.voltageDropPercent ?? 0).toFixed(2)}%)`,
            ],
          });

          const startChildX = totalChildren > 1 ? x - ((totalChildren - 1) * childSpacing) / 2 : x;
          let childIdx = 0;

          col.linkedSubDbs.forEach((sb) => {
            const sx = startChildX + childIdx * childSpacing;
            childIdx++;
            const sbTopY = cbBusY - 94;
            const sbBrkY = cbBusY - 14;
            const vdCheck = getSubDbVoltageDropValidation(sb, cb);
            const sbColor = vdCheck.status === 'EXCEEDED' ? palette.warn : palette.subDb;
            const sbChildDbs = col.allDbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code);

            worldPrimitives.push(
              { kind: 'circle', cx: sx, cy: cbBusY, r: 0.9, layer: 'E-BUSBAR', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
              { kind: 'line', x1: sx, y1: cbBusY, x2: sx, y2: sbBrkY + 3.5, layer: 'E-FEEDER', color: sbColor, strokeWidth: 0.5 },
              { kind: 'line', x1: sx, y1: sbBrkY - 3.5, x2: sx, y2: sbTopY, layer: 'E-FEEDER', color: sbColor, strokeWidth: 0.5 }
            );
            emitVerticalBreakerSymbol(worldPrimitives, sx, sbBrkY, sb.incomerBreaker?.type || 'MCCB', palette, sbColor);
            worldPrimitives.push(
              { kind: 'text', x: sx - 2.6, y: cbBusY - 22, text: `${sb.incomerBreaker?.rating || 100}A ${sb.incomerBreaker?.type || 'MCCB'}`, layer: 'E-TEXT', color: palette.ink, fontSize: 2.25, fontWeight: 'bold', align: 'left', rotate: -90, mono: true }
            );
            if (showCableCallouts) {
              worldPrimitives.push(
                { kind: 'text', x: sx + 3.6, y: cbBusY - 22, text: `${clampText(sb.incomerCable || 'N/A', 30)}`, layer: 'E-TEXT', color: sbColor, fontSize: 2.15, align: 'left', rotate: -90, mono: true },
                { kind: 'text', x: sx + 7.2, y: cbBusY - 22, text: `L=${sb.cableLengthMeters ?? 35}m · ΔV=${(sb.voltageDropPercent ?? 0).toFixed(2)}%`, layer: 'E-TEXT', color: vdCheck.status === 'EXCEEDED' ? palette.warn : palette.muted, fontSize: 2.05, align: 'left', rotate: -90, mono: true }
              );
            }

            const boxW = 46;
            const boxH = 20;
            const boxY = sbTopY - boxH;
            worldPrimitives.push(
              { kind: 'rect', x: sx - boxW / 2, y: boxY, w: boxW, h: boxH, layer: 'E-SYMBOL', color: sbColor, fill: palette.fillPanel, strokeWidth: 0.5 }
            );
            emitDbSymbolBox(worldPrimitives, sx - boxW / 2, boxY, 7, 7, sbColor, palette);
            worldPrimitives.push(
              { kind: 'text', x: sx + 3.5, y: boxY + 6.8, text: clampText(sb.code, 16), layer: 'E-TEXT', color: sbColor, fontSize: 3.0, fontWeight: 'bold', align: 'center', mono: true },
              { kind: 'text', x: sx, y: boxY + 14.5, text: `${sbChildDbs.length} DBs · ${sb.maximumDemandKW.toFixed(1)}kW`, layer: 'E-TEXT', color: palette.ink, fontSize: 2.2, fontWeight: 'bold', align: 'center', mono: true }
            );

            worldHitboxes.push({
              id: `cb-subdb-${sb.id}`,
              targetType: 'SUBDB',
              targetId: sb.id,
              x: sx - boxW / 2,
              y: boxY,
              w: boxW,
              h: boxH,
              title: sb.code,
              subtitle: `Fed from ${cb.code} · ${sbChildDbs.length} Final DBs`,
              specs: [
                `MD: ${sb.maximumDemandKW.toFixed(1)} kW (${sb.incomerCurrentAmps.toFixed(1)} A)`,
                `Incomer: ${sb.incomerBreaker?.description || 'N/A'}`,
                `Cable: ${sb.incomerCable} (${sb.cableLengthMeters ?? 35}m, ΔV ${(sb.voltageDropPercent ?? 0).toFixed(2)}%)`,
              ],
            });
          });

          col.linkedDirectDbs.forEach((db) => {
            const dx = startChildX + childIdx * childSpacing;
            childIdx++;
            const dbTopY = cbBusY - 94;
            const dbBrkY = cbBusY - 14;
            const vdCheck = getDbVoltageDropValidation(db, undefined, cb);
            const dbColor = vdCheck.status === 'EXCEEDED' ? palette.warn : palette.finalDb;
            const phaseLabel = db.isThreePhase ? '3P' : `1P-${db.phase || 'R'}`;
            const phaseColor = db.isThreePhase
              ? palette.accent
              : (db.phase || 'R') === 'R'
              ? palette.phaseR
              : db.phase === 'Y'
              ? palette.phaseY
              : palette.phaseB;

            worldPrimitives.push(
              { kind: 'circle', cx: dx, cy: cbBusY, r: 0.9, layer: 'E-BUSBAR', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
              { kind: 'line', x1: dx, y1: cbBusY, x2: dx, y2: dbBrkY + 3.5, layer: 'E-FEEDER', color: dbColor, strokeWidth: 0.5 },
              { kind: 'line', x1: dx, y1: dbBrkY - 3.5, x2: dx, y2: dbTopY, layer: 'E-FEEDER', color: dbColor, strokeWidth: 0.5 }
            );
            emitVerticalBreakerSymbol(worldPrimitives, dx, dbBrkY, db.incomerBreaker?.type || 'MCB', palette, dbColor);
            worldPrimitives.push(
              { kind: 'text', x: dx - 2.6, y: cbBusY - 22, text: `${db.incomerBreaker?.rating || 63}A ${db.incomerBreaker?.type || 'MCB'}`, layer: 'E-TEXT', color: palette.ink, fontSize: 2.25, fontWeight: 'bold', align: 'left', rotate: -90, mono: true }
            );
            if (showCableCallouts) {
              worldPrimitives.push(
                { kind: 'text', x: dx + 3.6, y: cbBusY - 22, text: `${clampText(db.incomerCable || 'N/A', 30)}`, layer: 'E-TEXT', color: dbColor, fontSize: 2.15, align: 'left', rotate: -90, mono: true },
                { kind: 'text', x: dx + 7.2, y: cbBusY - 22, text: `L=${db.cableLengthMeters ?? 25}m · ΔV=${(db.voltageDropPercent ?? 0).toFixed(2)}%`, layer: 'E-TEXT', color: vdCheck.status === 'EXCEEDED' ? palette.warn : palette.muted, fontSize: 2.05, align: 'left', rotate: -90, mono: true }
              );
            }

            const boxW = 46;
            const boxH = 20;
            const boxY = dbTopY - boxH;
            worldPrimitives.push(
              { kind: 'rect', x: dx - boxW / 2, y: boxY, w: boxW, h: boxH, layer: 'E-SYMBOL', color: dbColor, fill: palette.fillPanel, strokeWidth: 0.5 }
            );
            emitDbSymbolBox(worldPrimitives, dx - boxW / 2, boxY, 7, 7, dbColor, palette);
            worldPrimitives.push(
              { kind: 'text', x: dx + 3.5, y: boxY + 6.8, text: clampText(db.code, 16), layer: 'E-TEXT', color: palette.ink, fontSize: 3.0, fontWeight: 'bold', align: 'center', mono: true },
              { kind: 'text', x: dx, y: boxY + 14.5, text: `${phaseLabel} · ${db.maximumDemandKW.toFixed(1)}kW · ${vdCheck.indicatorLabel}`, layer: 'E-TEXT', color: phaseColor, fontSize: 2.15, fontWeight: 'bold', align: 'center', mono: true }
            );

            worldHitboxes.push({
              id: `cb-db-${db.id}`,
              targetType: 'DB',
              targetId: db.id,
              x: dx - boxW / 2,
              y: boxY,
              w: boxW,
              h: boxH,
              title: db.code,
              subtitle: `Fed from ${cb.code} · ${phaseLabel} · ${db.circuits.length} Circuits`,
              specs: [
                `MD: ${db.maximumDemandKW.toFixed(2)} kW (${db.incomerCurrentAmps.toFixed(1)} A)`,
                `Incomer: ${db.incomerBreaker?.description || 'N/A'}`,
                `Cable: ${db.incomerCable} (${db.cableLengthMeters ?? 25}m, ΔV ${(db.voltageDropPercent ?? 0).toFixed(2)}%)`,
              ],
            });
          });
        }
      } else if (col.kind === 'SUBDB') {
        const sb = col.sb;
        const brkDesc = sb.incomerBreaker?.description || `${sb.incomerBreaker?.rating || 100}A 4P ${sb.incomerBreaker?.type || 'MCCB'}`;

        if (isOverviewOnly) {
          // TERMINAL / RISER CROSS-REFERENCE BOX (Points cleanly to Riser Detail Sheet!)
          const boxW = 50;
          const boxH = 24;
          const boxY = trunkTopY - boxH;
          const riserSheetNum = (col.riserSheetIndex ?? 1) + 1;

          worldPrimitives.push(
            { kind: 'rect', x: x - boxW / 2, y: boxY, w: boxW, h: boxH, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.6 }
          );
          emitDbSymbolBox(worldPrimitives, x - boxW / 2, boxY, 7.5, 7.5, feederColor, palette);
          worldPrimitives.push(
            { kind: 'text', x: x + 3.5, y: boxY + 6.4, text: clampText(sb.code, 15), layer: 'E-TEXT', color: feederColor, fontSize: 3.2, fontWeight: 'bold', align: 'center', mono: true },
            { kind: 'text', x, y: boxY + 13.4, text: `MD ${sb.maximumDemandKW.toFixed(1)}kW · ${sb.incomerCurrentAmps.toFixed(0)}A`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.2, align: 'center', mono: true },
            { kind: 'text', x, y: boxY + 20.0, text: `${col.linkedDbs.length} DBs · RISER SHT ${riserSheetNum}`, layer: 'E-TEXT', color: palette.accent, fontSize: 2.15, fontWeight: 'bold', align: 'center', mono: true }
          );

          worldHitboxes.push({
            id: `subdb-${sb.id}`,
            targetType: 'SUBDB',
            targetId: sb.id,
            x: x - boxW / 2,
            y: boxY,
            w: boxW,
            h: boxH,
            title: sb.code,
            subtitle: `Fed from ${msb.code} (F${col.feederIndex}) · ${col.linkedDbs.length} Final DBs (Riser Sheet ${riserSheetNum}/${totalSheets})`,
            specs: [
              `MD: ${sb.maximumDemandKW.toFixed(1)} kW (${sb.incomerCurrentAmps.toFixed(1)} A)`,
              `Breaker: ${brkDesc}`,
              `Feeder: ${sb.incomerCable} (${sb.cableLengthMeters ?? 35}m, ΔV ${(sb.voltageDropPercent ?? 0).toFixed(2)}%)`,
            ],
            jumpToSheetIndex: col.riserSheetIndex,
          });
        } else if (col.useRiser) {
          const sbBoxY = trunkTopY - 16;
          emitRiserStack(worldPrimitives, worldHitboxes, col, x, sbBoxY, feederColor, msb.code, palette);
        } else {
          // HORIZONTAL SUB-DB BUSBAR TREE
          const linkedCount = col.linkedDbs.length;
          const dbSpacing = 54;
          const sbBusW = Math.max(58, (linkedCount - 1) * dbSpacing + 34);
          const sbBusLeft = x - sbBusW / 2;
          const sbBusRight = x + sbBusW / 2;
          const sbBusY = trunkTopY - 16;

          worldPrimitives.push(
            { kind: 'line', x1: x, y1: trunkTopY, x2: x, y2: sbBusY, layer: 'E-FEEDER', color: feederColor, strokeWidth: 0.7 },
            { kind: 'line', x1: sbBusLeft, y1: sbBusY, x2: sbBusRight, y2: sbBusY, layer: 'E-BUSBAR', color: feederColor, strokeWidth: 1.6 },
            { kind: 'circle', cx: x, cy: sbBusY, r: 1.1, layer: 'E-BUSBAR', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
            { kind: 'rect', x: x - 27, y: sbBusY + 2.5, w: 54, h: 11, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.45 },
            { kind: 'text', x, y: sbBusY + 6.6, text: sb.code, layer: 'E-TEXT', color: feederColor, fontSize: 2.75, fontWeight: 'bold', align: 'center', mono: true },
            { kind: 'text', x, y: sbBusY + 11.0, text: `MD ${sb.maximumDemandKW.toFixed(1)}kW (${sb.incomerCurrentAmps.toFixed(0)}A) · DF ×${sb.groupDiversityFactor.toFixed(2)}`, layer: 'E-TEXT', color: palette.muted, fontSize: 2.1, align: 'center', mono: true }
          );

          worldHitboxes.push({
            id: `subdb-${sb.id}`,
            targetType: 'SUBDB',
            targetId: sb.id,
            x: x - 27,
            y: sbBusY - 2,
            w: 54,
            h: 16,
            title: sb.code,
            subtitle: `Fed from ${msb.code} · ${linkedCount} Final DBs`,
            specs: [
              `MD: ${sb.maximumDemandKW.toFixed(1)} kW (${sb.incomerCurrentAmps.toFixed(1)} A)`,
              `Breaker: ${brkDesc}`,
              `Feeder: ${sb.incomerCable} (${sb.cableLengthMeters ?? 35}m, ΔV ${(sb.voltageDropPercent ?? 0).toFixed(2)}%)`,
            ],
          });

          const startDbX = linkedCount > 1 ? x - ((linkedCount - 1) * dbSpacing) / 2 : x;
          col.linkedDbs.forEach((db, dIdx) => {
            const dx = startDbX + dIdx * dbSpacing;
            const dbTopY = sbBusY - 94;
            const dbBrkY = sbBusY - 14;
            const vdCheck = getDbVoltageDropValidation(db, sb);
            const dbColor = vdCheck.status === 'EXCEEDED' ? palette.warn : palette.finalDb;
            const phaseLabel = db.isThreePhase ? '3P' : `1P-${db.phase || 'R'}`;
            const phaseColor = db.isThreePhase
              ? palette.accent
              : (db.phase || 'R') === 'R'
              ? palette.phaseR
              : db.phase === 'Y'
              ? palette.phaseY
              : palette.phaseB;

            worldPrimitives.push(
              { kind: 'circle', cx: dx, cy: sbBusY, r: 0.9, layer: 'E-BUSBAR', color: feederColor, fill: feederColor, strokeWidth: 0.3 },
              { kind: 'line', x1: dx, y1: sbBusY, x2: dx, y2: dbBrkY + 3.5, layer: 'E-FEEDER', color: dbColor, strokeWidth: 0.5 },
              { kind: 'line', x1: dx, y1: dbBrkY - 3.5, x2: dx, y2: dbTopY, layer: 'E-FEEDER', color: dbColor, strokeWidth: 0.5 }
            );
            emitVerticalBreakerSymbol(worldPrimitives, dx, dbBrkY, db.incomerBreaker?.type || 'MCB', palette, dbColor);

            worldPrimitives.push(
              { kind: 'text', x: dx - 2.6, y: sbBusY - 22, text: `${db.incomerBreaker?.rating || 63}A ${db.incomerBreaker?.type || 'MCB'}`, layer: 'E-TEXT', color: palette.ink, fontSize: 2.25, fontWeight: 'bold', align: 'left', rotate: -90, mono: true }
            );
            if (showCableCallouts) {
              worldPrimitives.push(
                { kind: 'text', x: dx + 3.6, y: sbBusY - 22, text: `${clampText(db.incomerCable || 'N/A', 30)}`, layer: 'E-TEXT', color: dbColor, fontSize: 2.15, align: 'left', rotate: -90, mono: true },
                { kind: 'text', x: dx + 7.2, y: sbBusY - 22, text: `L=${db.cableLengthMeters ?? 25}m · ΔV=${(db.voltageDropPercent ?? 0).toFixed(2)}%`, layer: 'E-TEXT', color: vdCheck.status === 'EXCEEDED' ? palette.warn : palette.muted, fontSize: 2.05, align: 'left', rotate: -90, mono: true }
              );
            }

            const boxW = 46;
            const boxH = 20;
            const boxY = dbTopY - boxH;
            worldPrimitives.push(
              { kind: 'rect', x: dx - boxW / 2, y: boxY, w: boxW, h: boxH, layer: 'E-SYMBOL', color: dbColor, fill: palette.fillPanel, strokeWidth: 0.5 }
            );
            emitDbSymbolBox(worldPrimitives, dx - boxW / 2, boxY, 7, 7, dbColor, palette);
            worldPrimitives.push(
              { kind: 'text', x: dx + 3.5, y: boxY + 6.8, text: clampText(db.code, 16), layer: 'E-TEXT', color: palette.ink, fontSize: 3.0, fontWeight: 'bold', align: 'center', mono: true },
              { kind: 'text', x: dx, y: boxY + 14.5, text: `${phaseLabel} · ${db.maximumDemandKW.toFixed(1)}kW · ${vdCheck.indicatorLabel}`, layer: 'E-TEXT', color: phaseColor, fontSize: 2.15, fontWeight: 'bold', align: 'center', mono: true }
            );

            worldHitboxes.push({
              id: `db-${db.id}`,
              targetType: 'DB',
              targetId: db.id,
              x: dx - boxW / 2,
              y: boxY,
              w: boxW,
              h: boxH,
              title: db.code,
              subtitle: `Fed from ${sb.code} · ${phaseLabel} · ${db.circuits.length} Circuits`,
              specs: [
                `MD: ${db.maximumDemandKW.toFixed(2)} kW (${db.incomerCurrentAmps.toFixed(1)} A)`,
                `Incomer: ${db.incomerBreaker?.description || 'N/A'}`,
                `Cable: ${db.incomerCable} (${db.cableLengthMeters ?? 25}m, ΔV ${(db.voltageDropPercent ?? 0).toFixed(2)}%)`,
              ],
            });
          });
        }
      } else if (col.kind === 'DIRECT_DB') {
        const db = col.db;
        const brkDesc = db.incomerBreaker?.description || `${db.incomerBreaker?.rating || 100}A ${db.incomerBreaker?.type || 'MCCB'}`;
        const phaseLabel = db.isThreePhase ? '3P' : `1P-${db.phase || 'R'}`;
        const boxW = 48;
        const boxH = 22;
        const boxY = trunkTopY - boxH;

        worldPrimitives.push(
          { kind: 'rect', x: x - boxW / 2, y: boxY, w: boxW, h: boxH, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.55 }
        );
        emitDbSymbolBox(worldPrimitives, x - boxW / 2, boxY, 7.5, 7.5, feederColor, palette);
        worldPrimitives.push(
          { kind: 'text', x: x + 3.5, y: boxY + 7.2, text: clampText(db.code, 16), layer: 'E-TEXT', color: palette.ink, fontSize: 3.1, fontWeight: 'bold', align: 'center', mono: true },
          { kind: 'text', x: x, y: boxY + 15.6, text: `DIRECT · ${phaseLabel} · ${db.maximumDemandKW.toFixed(1)}kW`, layer: 'E-TEXT', color: feederColor, fontSize: 2.2, fontWeight: 'bold', align: 'center', mono: true }
        );

        worldHitboxes.push({
          id: `db-direct-${db.id}`,
          targetType: 'DB',
          targetId: db.id,
          x: x - boxW / 2,
          y: boxY,
          w: boxW,
          h: boxH,
          title: db.code,
          subtitle: `Fed Directly from ${msb.code} (F${col.feederIndex}) · ${phaseLabel}`,
          specs: [
            `MD: ${db.maximumDemandKW.toFixed(2)} kW (${db.incomerCurrentAmps.toFixed(1)} A)`,
            `Incomer: ${brkDesc}`,
            `Cable: ${db.incomerCable} (${db.cableLengthMeters ?? 25}m, ΔV ${(db.voltageDropPercent ?? 0).toFixed(2)}%)`,
          ],
        });
      } else {
        const load = col.load;
        const brkDesc = load.recommendedBreaker?.description || `${load.recommendedBreaker?.rating || 100}A ${load.recommendedBreaker?.type || 'MCCB'}`;
        const eqY = trunkTopY - 12;

        worldPrimitives.push(
          { kind: 'circle', cx: x, cy: eqY, r: 9.5, layer: 'E-SYMBOL', color: feederColor, fill: palette.fillPanel, strokeWidth: 0.6 },
          { kind: 'text', x, y: eqY + 0.5, text: load.equipmentType === 'SOLAR_PV' ? 'PV' : 'M', layer: 'E-TEXT', color: feederColor, fontSize: 5.5, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true },
          { kind: 'text', x, y: eqY - 15.0, text: `${load.code || 'EQ'} · ${clampText(load.name, 18)}`, layer: 'E-TEXT', color: palette.ink, fontSize: 2.7, fontWeight: 'bold', align: 'center', mono: true },
          { kind: 'text', x, y: eqY - 10.8, text: `${load.equipmentType} · ${load.maximumDemandKW.toFixed(1)}kW${load.isEssential ? ' · ESS' : ''}`, layer: 'E-TEXT', color: feederColor, fontSize: 2.15, align: 'center', mono: true }
        );

        worldHitboxes.push({
          id: `load-${load.id}`,
          targetType: 'DIRECT_LOAD',
          targetId: load.id,
          x: x - 22,
          y: eqY - 19,
          w: 44,
          h: 32,
          title: `${load.code || 'Equipment'} — ${load.name}`,
          subtitle: `${load.equipmentType} · ${load.isEssential ? 'Essential / Standby' : 'Normal Supply'}`,
          specs: [
            `MD: ${load.maximumDemandKW.toFixed(1)} kW (${load.currentIb.toFixed(1)} A)`,
            `Breaker: ${brkDesc}`,
            `Cable: ${load.recommendedCable}`,
          ],
        });
      }
    });
  }

  // =========================================================================
  // 5. COMPUTE SCHEMATIC WORLD BOUNDING BOX & FIT INTO A1 ENGINEERING SHEET
  // =========================================================================
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const expandBounds = (bx: number, by: number) => {
    if (bx < minX) minX = bx;
    if (by < minY) minY = by;
    if (bx > maxX) maxX = bx;
    if (by > maxY) maxY = by;
  };

  worldPrimitives.forEach((p) => {
    switch (p.kind) {
      case 'line':
        expandBounds(p.x1, p.y1);
        expandBounds(p.x2, p.y2);
        break;
      case 'rect':
        expandBounds(p.x, p.y);
        expandBounds(p.x + p.w, p.y + p.h);
        break;
      case 'circle':
      case 'arc':
        expandBounds(p.cx - p.r, p.cy - p.r);
        expandBounds(p.cx + p.r, p.cy + p.r);
        break;
      case 'polyline':
        p.points.forEach(([px, py]) => expandBounds(px, py));
        break;
      case 'text': {
        const w = (p.text?.length || 4) * p.fontSize * (p.mono ? 0.6 : 0.54);
        if (p.rotate) {
          expandBounds(p.x - p.fontSize * 1.5, p.y - w);
          expandBounds(p.x + p.fontSize * 1.5, p.y + 4);
        } else {
          const left = p.align === 'right' ? p.x - w : p.align === 'center' ? p.x - w / 2 : p.x;
          const right = p.align === 'right' ? p.x : p.align === 'center' ? p.x + w / 2 : p.x + w;
          expandBounds(left, p.y - p.fontSize * 1.4);
          expandBounds(right, p.y + p.fontSize * 1.4);
        }
        break;
      }
    }
  });

  if (!isFinite(minX)) {
    minX = 0;
    minY = -200;
    maxX = 400;
    maxY = 180;
  }

  minX -= 14;
  maxX += 14;
  minY -= 14;
  maxY += 14;

  const worldW = Math.max(1, maxX - minX);
  const worldH = Math.max(1, maxY - minY);

  const vpLeft = showBorderAndTitleBlock ? 22 : 16;
  const vpTop = showBorderAndTitleBlock ? 22 : 16;
  const vpRight = showBorderAndTitleBlock ? 702 : sheetWidth - 16;
  const vpBottom = showBorderAndTitleBlock ? 566 : sheetHeight - 16;
  const vpW = vpRight - vpLeft;
  const vpH = vpBottom - vpTop;

  const scale = Math.min(vpW / worldW, vpH / worldH);
  const offsetX = vpLeft + (vpW - worldW * scale) / 2 - minX * scale;
  const offsetY = vpTop + (vpH - worldH * scale) / 2 - minY * scale;

  const tx = (wx: number) => offsetX + wx * scale;
  const ty = (wy: number) => offsetY + wy * scale;

  const transformedPrimitives: SldPrimitive[] = worldPrimitives.map((p) => {
    switch (p.kind) {
      case 'line':
        return {
          ...p,
          x1: tx(p.x1),
          y1: ty(p.y1),
          x2: tx(p.x2),
          y2: ty(p.y2),
          strokeWidth: Math.max(0.14, p.strokeWidth * scale),
          dash: p.dash ? p.dash.map((d) => d * scale) : undefined,
        };
      case 'rect':
        return {
          ...p,
          x: tx(p.x),
          y: ty(p.y),
          w: p.w * scale,
          h: p.h * scale,
          strokeWidth: Math.max(0.14, p.strokeWidth * scale),
          dash: p.dash ? p.dash.map((d) => d * scale) : undefined,
        };
      case 'circle':
        return {
          ...p,
          cx: tx(p.cx),
          cy: ty(p.cy),
          r: p.r * scale,
          strokeWidth: Math.max(0.14, p.strokeWidth * scale),
        };
      case 'arc':
        return {
          ...p,
          cx: tx(p.cx),
          cy: ty(p.cy),
          r: p.r * scale,
          strokeWidth: Math.max(0.14, p.strokeWidth * scale),
        };
      case 'polyline':
        return {
          ...p,
          points: p.points.map(([px, py]) => [tx(px), ty(py)] as [number, number]),
          strokeWidth: Math.max(0.14, p.strokeWidth * scale),
          dash: p.dash ? p.dash.map((d) => d * scale) : undefined,
        };
      case 'text':
        // Proportionally scale text with geometry so labels NEVER overflow their boxes!
        return {
          ...p,
          x: tx(p.x),
          y: ty(p.y),
          fontSize: Math.max(0.5, p.fontSize * scale),
        };
    }
  });

  const transformedHitboxes: SldHitbox[] = worldHitboxes.map((hb) => ({
    ...hb,
    x: tx(hb.x),
    y: ty(hb.y),
    w: hb.w * scale,
    h: hb.h * scale,
  }));

  // =========================================================================
  // 6. ENGINEERING DRAWING BORDER, ZONE GRID & TITLE BLOCK
  // =========================================================================
  const finalPrimitives: SldPrimitive[] = [];

  if (showBorderAndTitleBlock) {
    emitEngineeringBorderAndTitleBlock(finalPrimitives, {
      sheetWidth,
      sheetHeight,
      sheetSize,
      sheetNumber: sheetIndex + 1,
      totalSheets,
      sheetSubtitle: plan.title,
      drawingNoSuffix: plan.drawingNoSuffix,
      projectName,
      projectDescription,
      client,
      engineer,
      msb,
      voltageSystem,
      drawingMetadata,
      palette,
    });
  }

  finalPrimitives.push(...transformedPrimitives);

  return {
    sheetWidth,
    sheetHeight,
    primitives: finalPrimitives,
    hitboxes: transformedHitboxes,
    sheetIndex,
    totalSheets,
    sheetKind: plan.kind,
    sheetTitle: plan.title,
    shortLabel: plan.shortLabel,
    sheetsSummary,
    resolvedSheetMode,
    stats: {
      feederCount: totalFeedersAll,
      subDbCount: linkedCableBusductsAll.length + linkedSubDbsUnderMsbAll.length,
      dbCount: dbs.length,
      directLoadCount: linkedDirectLoadsAll.length,
      essentialCount: essentialCountAll,
      hasSplitBusbar: essentialCountAll > 0 && essentialCountAll < totalFeedersAll,
      scale,
    },
  };
}

// =========================================================================
// DRAWING SET PLANNER & PUBLIC ENTRYPOINTS
// =========================================================================

export function buildSldDrawingSet(options: SldLayoutOptions): SldDrawingSet {
  const {
    msb,
    cableBusducts = [],
    subDbs,
    dbs,
    directLoads,
    cableDefinitions,
    cableSchedule,
    layoutMode = 'auto',
    sheetMode = 'auto',
    groupTypicalFloors = false,
    theme = 'paper',
    isPrimaryMsb = true,
  } = options;

  const palette = getPalette(theme);

  const linkedCableBusducts = cableBusducts.filter(
    (cb) => cb.msbId === msb.id || cb.msbId === msb.code || (!cb.msbId && isPrimaryMsb)
  );
  const linkedCbIds = new Set(linkedCableBusducts.map((c) => c.id));
  const linkedSubDbs = subDbs.filter(
    (sb) =>
      (!sb.cableBusductId || !linkedCbIds.has(sb.cableBusductId)) &&
      (sb.msbId === msb.id || sb.msbId === msb.code || (!sb.msbId && isPrimaryMsb))
  );
  const directDbs = dbs.filter(
    (db) =>
      db.subDbId === msb.id ||
      db.subDbId === msb.code ||
      (isPrimaryMsb && (db.subDbId === 'MSB' || db.subDbId === 'msb' || db.subDbId === 'msb-main'))
  );
  const linkedDirectLoads = directLoads.filter(
    (l) => l.msbId === msb.id || l.msbId === msb.code || (!l.msbId && isPrimaryMsb)
  );

  const isCbEss = (cb: CableBusductBoard) =>
    cb.essentialGenset === 'FIRE_LIFT_SAFETY' || cb.essentialGenset === 'ESSENTIAL';
  const isSubDbEss = (sb: SubDistributionBoard) =>
    sb.essentialGenset === 'FIRE_LIFT_SAFETY' || sb.essentialGenset === 'ESSENTIAL';
  const isDbEss = (db: DistributionBoard) =>
    db.essentialGenset === 'FIRE_LIFT_SAFETY' || db.essentialGenset === 'ESSENTIAL';

  // Build sorted outgoing feeder list (Essential / Fire on left, Normal on right)
  const rawList: OutgoingColumn[] = [];

  linkedCableBusducts.forEach((cb) => {
    const cbSubDbs = subDbs.filter(
      (sb) => sb.cableBusductId === cb.id || sb.cableBusductId === cb.code
    );
    const cbDirectDbs = dbs.filter(
      (d) => d.subDbId === cb.id || d.subDbId === cb.code
    );
    const totalCbRows =
      cbSubDbs.length +
      cbSubDbs.reduce(
        (sum, sb) => sum + dbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code).length,
        0
      ) +
      cbDirectDbs.length;
    const isBusduct =
      (cb.incomerCable || '').toLowerCase().includes('busduct') ||
      (cb.incomerCable || '').toLowerCase().includes('busway');
    const useRiser =
      layoutMode === 'riser'
        ? totalCbRows > 0
        : layoutMode === 'spread'
        ? false
        : totalCbRows >= 3 || (isBusduct && totalCbRows >= 2) || cbSubDbs.some((sb) => dbs.some((d) => d.subDbId === sb.id || d.subDbId === sb.code));
    const riserRows = useRiser
      ? buildCableBusductRiserRows(
          cb,
          cbSubDbs,
          cbDirectDbs,
          dbs,
          palette,
          cableDefinitions,
          cableSchedule
        )
      : [];

    const treeCount = cbSubDbs.length + cbDirectDbs.length;
    let leftGutter = 32;
    let rightGutter = 32;
    if (useRiser) {
      leftGutter = 34;
      rightGutter = 152;
    } else if (treeCount > 0) {
      const treeW = Math.max(76, (treeCount - 1) * 54 + 48);
      leftGutter = Math.max(32, treeW / 2);
      rightGutter = Math.max(32, treeW / 2);
    }

    rawList.push({
      kind: 'CABLE_BUSDUCT',
      feederIndex: 0,
      cb,
      linkedSubDbs: cbSubDbs,
      linkedDirectDbs: cbDirectDbs,
      allDbs: dbs,
      isEssential: isCbEss(cb),
      isFire: cb.essentialGenset === 'FIRE_LIFT_SAFETY',
      useRiser,
      riserRows,
      leftGutter,
      rightGutter,
      colWidth: leftGutter + rightGutter,
    });
  });

  linkedSubDbs.forEach((sb) => {
    const sbDbs = dbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code);
    const isBusduct =
      (sb.incomerCable || '').toLowerCase().includes('busduct') ||
      (sb.incomerCable || '').toLowerCase().includes('busway');
    const useRiser =
      layoutMode === 'riser'
        ? sbDbs.length > 0
        : layoutMode === 'spread'
        ? false
        : sbDbs.length >= 4 || (isBusduct && sbDbs.length >= 2);
    const riserRows = useRiser
      ? buildRiserRows(sbDbs, sb, groupTypicalFloors, palette, cableDefinitions, cableSchedule)
      : [];

    let leftGutter = 30;
    let rightGutter = 30;
    if (useRiser) {
      leftGutter = 34;
      rightGutter = 152;
    } else if (sbDbs.length > 0) {
      const treeW = Math.max(76, (sbDbs.length - 1) * 54 + 48);
      leftGutter = Math.max(30, treeW / 2);
      rightGutter = Math.max(30, treeW / 2);
    }

    rawList.push({
      kind: 'SUBDB',
      feederIndex: 0,
      sb,
      linkedDbs: sbDbs,
      isEssential: isSubDbEss(sb),
      isFire: sb.essentialGenset === 'FIRE_LIFT_SAFETY',
      useRiser,
      riserRows,
      leftGutter,
      rightGutter,
      colWidth: leftGutter + rightGutter,
    });
  });

  directDbs.forEach((db) => {
    rawList.push({
      kind: 'DIRECT_DB',
      feederIndex: 0,
      db,
      isEssential: isDbEss(db),
      isFire: db.essentialGenset === 'FIRE_LIFT_SAFETY',
      leftGutter: 27,
      rightGutter: 28,
      colWidth: 55,
    });
  });

  linkedDirectLoads.forEach((load) => {
    const isFire =
      load.equipmentType === 'FIRE_PUMP' ||
      (load.isEssential && (load.code?.toLowerCase().includes('fire') || load.name?.toLowerCase().includes('fire')));
    rawList.push({
      kind: 'DIRECT_LOAD',
      feederIndex: 0,
      load,
      isEssential: !!load.isEssential,
      isFire,
      leftGutter: 27,
      rightGutter: 28,
      colWidth: 55,
    });
  });

  const essentialCols = rawList.filter((c) => c.isEssential);
  const normalCols = rawList.filter((c) => !c.isEssential);
  const orderedColumns = [...essentialCols, ...normalCols].map((c, idx) => ({
    ...c,
    feederIndex: idx + 1,
  }));

  // Resolve 'auto' sheet mode intelligently
  const totalDbsForMsb =
    linkedCableBusducts.reduce(
      (s, cb) =>
        s +
        dbs.filter((d) => d.subDbId === cb.id || d.subDbId === cb.code).length +
        subDbs
          .filter((sb) => sb.cableBusductId === cb.id || sb.cableBusductId === cb.code)
          .reduce((ss, sb) => ss + dbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code).length, 0),
      0
    ) +
    linkedSubDbs.reduce((s, sb) => s + dbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code).length, 0) +
    directDbs.length;
  const maxSubDbSize = Math.max(
    linkedCableBusducts.reduce((mx, cb) => {
      const cnt =
        dbs.filter((d) => d.subDbId === cb.id || d.subDbId === cb.code).length +
        subDbs.filter((sb) => sb.cableBusductId === cb.id || sb.cableBusductId === cb.code).length;
      return Math.max(mx, cnt);
    }, 0),
    linkedSubDbs.reduce(
      (mx, sb) => Math.max(mx, dbs.filter((d) => d.subDbId === sb.id || d.subDbId === sb.code).length),
      0
    )
  );
  const totalFullWidth = orderedColumns.reduce((sum, c) => sum + c.colWidth + 12, 0);

  let resolvedSheetMode: Exclude<SldSheetMode, 'auto'>;
  if (sheetMode !== 'auto') {
    resolvedSheetMode = sheetMode;
  } else if (orderedColumns.length <= 7 && totalDbsForMsb <= 16 && maxSubDbSize <= 6 && totalFullWidth <= 760) {
    resolvedSheetMode = 'single-sheet';
  } else if (
    linkedCableBusducts.some(
      (cb) =>
        subDbs.some((sb) => sb.cableBusductId === cb.id || sb.cableBusductId === cb.code) ||
        dbs.some((d) => d.subDbId === cb.id || d.subDbId === cb.code)
    ) ||
    linkedSubDbs.some((sb) => dbs.some((d) => d.subDbId === sb.id || d.subDbId === sb.code))
  ) {
    resolvedSheetMode = 'split-risers';
  } else {
    resolvedSheetMode = 'multi-sheet';
  }

  const plans: SheetPlan[] = [];

  if (resolvedSheetMode === 'single-sheet') {
    plans.push({
      kind: 'FULL_SLD',
      title: `${msb.code} MAIN SWITCHBOARD & SUB-DISTRIBUTION SCHEMATIC`,
      shortLabel: `${msb.code} Full SLD`,
      drawingNoSuffix: '',
      columns: orderedColumns,
      includeIncoming: true,
      includeGenset: true,
      includeCapBank: true,
      hasLeftContinuation: false,
      hasRightContinuation: false,
    });
  } else if (resolvedSheetMode === 'multi-sheet') {
    // Paginate FULL_SLD columns so each sheet's world width stays <= ~740 units (high readability!)
    const maxSheetWidth = 740;
    const chunks: OutgoingColumn[][] = [];
    let currentChunk: OutgoingColumn[] = [];
    let currentWidth = 0;

    orderedColumns.forEach((col) => {
      const added = col.colWidth + 12;
      if (currentChunk.length > 0 && currentWidth + added > maxSheetWidth) {
        chunks.push(currentChunk);
        currentChunk = [col];
        currentWidth = added;
      } else {
        currentChunk.push(col);
        currentWidth += added;
      }
    });
    if (currentChunk.length > 0 || chunks.length === 0) {
      chunks.push(currentChunk);
    }

    chunks.forEach((chunk, idx) => {
      const fFirst = chunk[0]?.feederIndex ?? 1;
      const fLast = chunk[chunk.length - 1]?.feederIndex ?? 1;
      const nextFirst = chunks[idx + 1]?.[0]?.feederIndex;
      const nextLast = chunks[idx + 1]?.[chunks[idx + 1].length - 1]?.feederIndex;
      const prevFirst = chunks[idx - 1]?.[0]?.feederIndex;
      const prevLast = chunks[idx - 1]?.[chunks[idx - 1].length - 1]?.feederIndex;

      plans.push({
        kind: 'FULL_SLD',
        title:
          chunks.length === 1
            ? `${msb.code} MAIN SWITCHBOARD & SUB-DISTRIBUTION SCHEMATIC`
            : `${msb.code} SCHEMATIC (FEEDERS F${fFirst}–F${fLast})`,
        shortLabel: chunks.length === 1 ? `${msb.code}` : `${msb.code} (F${fFirst}–F${fLast})`,
        drawingNoSuffix: chunks.length > 1 ? `-S${idx + 1}` : '',
        columns: chunk,
        includeIncoming: idx === 0,
        includeGenset: idx === 0,
        includeCapBank: idx === chunks.length - 1,
        hasLeftContinuation: idx > 0,
        hasRightContinuation: idx < chunks.length - 1,
        leftContLabel: idx > 0 ? `FROM SHT ${idx} (F${prevFirst}–F${prevLast})` : undefined,
        rightContLabel:
          idx < chunks.length - 1 ? `CONT. SHT ${idx + 2} (F${nextFirst}–F${nextLast})` : undefined,
      });
    });
  } else {
    // 'split-risers': MSB Overview Sheet(s) + Separate Cable/Busduct & Sub-DB Riser Detail Sheets
    const overviewCols: OutgoingColumn[] = orderedColumns.map((col) => ({
      ...col,
      leftGutter: 28,
      rightGutter: 28,
      colWidth: 56,
    }));

    // Split MSB feeders at max 10 feeders per sheet (fits comfortably inside A1 at ~0.95x–1.1x scale!)
    const maxFeedersPerMsbSheet = 10;
    const msbChunks: OutgoingColumn[][] = [];
    for (let i = 0; i < overviewCols.length; i += maxFeedersPerMsbSheet) {
      msbChunks.push(overviewCols.slice(i, i + maxFeedersPerMsbSheet));
    }
    if (msbChunks.length === 0) msbChunks.push([]);

    // Plan Riser Detail Sheets for Cable/Busducts and Sub-DBs that have connected downstream nodes
    type RiserCapableCol = Extract<OutgoingColumn, { kind: 'SUBDB' | 'CABLE_BUSDUCT' }>;
    const riserCols = orderedColumns.filter((c): c is RiserCapableCol => {
      if (c.kind === 'CABLE_BUSDUCT') {
        return c.linkedSubDbs.length > 0 || c.linkedDirectDbs.length > 0;
      }
      if (c.kind === 'SUBDB') {
        return c.linkedDbs.length > 0;
      }
      return false;
    });

    const getColRowCount = (c: RiserCapableCol): number =>
      c.kind === 'CABLE_BUSDUCT'
        ? c.riserRows.length || c.linkedSubDbs.length + c.linkedDirectDbs.length
        : c.riserRows.length || c.linkedDbs.length;

    const riserChunks: RiserCapableCol[][] = [];
    let currentRiserGroup: RiserCapableCol[] = [];
    riserCols.forEach((col) => {
      const maxRowsIfAdded = Math.max(
        getColRowCount(col),
        ...currentRiserGroup.map(getColRowCount)
      );
      const maxColsThisSheet = maxRowsIfAdded > 13 ? 3 : 4;
      if (currentRiserGroup.length >= maxColsThisSheet) {
        riserChunks.push(currentRiserGroup);
        currentRiserGroup = [col];
      } else {
        currentRiserGroup.push(col);
      }
    });
    if (currentRiserGroup.length > 0) {
      riserChunks.push(currentRiserGroup);
    }

    // Assign each Riser Column its destination Riser Sheet Index for cross-reference tags
    const feederToRiserSheetIdx = new Map<string, number>();
    riserChunks.forEach((chunk, rIdx) => {
      const sheetIdx = msbChunks.length + rIdx;
      chunk.forEach((col) => {
        if (col.kind === 'CABLE_BUSDUCT') {
          feederToRiserSheetIdx.set(`cb:${col.cb.id}`, sheetIdx);
        } else {
          feederToRiserSheetIdx.set(`sb:${col.sb.id}`, sheetIdx);
        }
      });
    });

    // Create MSB Overview SheetPlans
    msbChunks.forEach((chunk, idx) => {
      const annotatedChunk = chunk.map((c) =>
        c.kind === 'CABLE_BUSDUCT'
          ? { ...c, riserSheetIndex: feederToRiserSheetIdx.get(`cb:${c.cb.id}`) }
          : c.kind === 'SUBDB'
          ? { ...c, riserSheetIndex: feederToRiserSheetIdx.get(`sb:${c.sb.id}`) }
          : c
      );
      const fFirst = annotatedChunk[0]?.feederIndex ?? 1;
      const fLast = annotatedChunk[annotatedChunk.length - 1]?.feederIndex ?? 1;
      const nextFirst = msbChunks[idx + 1]?.[0]?.feederIndex;
      const nextLast = msbChunks[idx + 1]?.[msbChunks[idx + 1].length - 1]?.feederIndex;
      const prevFirst = msbChunks[idx - 1]?.[0]?.feederIndex;
      const prevLast = msbChunks[idx - 1]?.[msbChunks[idx - 1].length - 1]?.feederIndex;

      plans.push({
        kind: 'MSB_OVERVIEW',
        title:
          msbChunks.length === 1
            ? `${msb.code} MAIN SWITCHBOARD SCHEMATIC`
            : `${msb.code} MAIN SWITCHBOARD (FEEDERS F${fFirst}–F${fLast})`,
        shortLabel: msbChunks.length === 1 ? `${msb.code} Main` : `${msb.code} (F${fFirst}–F${fLast})`,
        drawingNoSuffix: `-S${idx + 1}`,
        columns: annotatedChunk,
        includeIncoming: idx === 0,
        includeGenset: idx === 0,
        includeCapBank: idx === msbChunks.length - 1,
        hasLeftContinuation: idx > 0,
        hasRightContinuation: idx < msbChunks.length - 1,
        leftContLabel: idx > 0 ? `FROM SHT ${idx} (F${prevFirst}–F${prevLast})` : undefined,
        rightContLabel:
          idx < msbChunks.length - 1 ? `CONT. SHT ${idx + 2} (F${nextFirst}–F${nextLast})` : undefined,
      });
    });

    // Create Riser Detail SheetPlans
    riserChunks.forEach((chunk, rIdx) => {
      const sheetNum = msbChunks.length + rIdx + 1;
      const getColCode = (c: RiserCapableCol) => (c.kind === 'CABLE_BUSDUCT' ? c.cb.code : c.sb.code);
      const firstCode = getColCode(chunk[0]);
      const lastCode = getColCode(chunk[chunk.length - 1]);
      const labelRange = chunk.length === 1 ? firstCode : `${firstCode}..${lastCode}`;
      plans.push({
        kind: 'RISER_DETAIL',
        title: `RISER & SUB-DB SCHEMATICS (${labelRange})`,
        shortLabel: `Risers (${labelRange})`,
        drawingNoSuffix: `-S${sheetNum}`,
        columns: chunk,
        includeIncoming: false,
        includeGenset: false,
        includeCapBank: false,
        hasLeftContinuation: false,
        hasRightContinuation: false,
      });
    });
  }

  const totalSheets = plans.length;
  const sheetsSummary: SldSheetSummary[] = plans.map((p, idx) => ({
    index: idx,
    sheetNumber: idx + 1,
    totalSheets,
    kind: p.kind,
    title: p.title,
    shortLabel: p.shortLabel,
    drawingNoSuffix: p.drawingNoSuffix,
  }));

  const sheets = plans.map((plan, idx) =>
    renderSheetPlan(plan, idx, totalSheets, sheetsSummary, resolvedSheetMode, options, palette)
  );

  return {
    sheets,
    resolvedSheetMode,
  };
}

export function buildSldScene(options: SldLayoutOptions): SldScene {
  const drawingSet = buildSldDrawingSet(options);
  const idx = Math.max(0, Math.min(drawingSet.sheets.length - 1, options.sheetIndex ?? 0));
  return drawingSet.sheets[idx];
}

// =========================================================================
// ENGINEERING DRAWING BORDER & TITLE BLOCK
// =========================================================================

function emitEngineeringBorderAndTitleBlock(
  primitives: SldPrimitive[],
  params: {
    sheetWidth: number;
    sheetHeight: number;
    sheetSize: 'A1' | 'A3';
    sheetNumber: number;
    totalSheets: number;
    sheetSubtitle: string;
    drawingNoSuffix: string;
    projectName: string;
    projectDescription?: string;
    client?: string;
    engineer?: string;
    msb: MainSwitchBoard;
    voltageSystem: VoltageSystem;
    drawingMetadata?: SldDrawingMetadata;
    palette: Palette;
  }
) {
  const {
    sheetWidth,
    sheetHeight,
    sheetSize,
    sheetNumber,
    totalSheets,
    sheetSubtitle,
    drawingNoSuffix,
    projectName,
    projectDescription,
    client,
    engineer,
    msb,
    voltageSystem,
    drawingMetadata,
    palette,
  } = params;

  const outer = 8;
  const inner = 14;
  const rightFrame = sheetWidth - inner;
  const bottomFrame = sheetHeight - inner;
  const tbX = 708;
  const tbW = rightFrame - tbX;

  primitives.push(
    { kind: 'rect', x: outer, y: outer, w: sheetWidth - outer * 2, h: sheetHeight - outer * 2, layer: 'E-BORDER', color: palette.border, strokeWidth: 0.45 },
    { kind: 'rect', x: inner, y: inner, w: sheetWidth - inner * 2, h: sheetHeight - inner * 2, layer: 'E-BORDER', color: palette.border, strokeWidth: 0.8 }
  );

  const hCols = 8;
  const colStep = (tbX - inner) / hCols;
  for (let i = 0; i < hCols; i++) {
    const gx = inner + i * colStep;
    const midX = gx + colStep / 2;
    if (i > 0) {
      primitives.push(
        { kind: 'line', x1: gx, y1: outer, x2: gx, y2: inner, layer: 'E-BORDER', color: palette.border, strokeWidth: 0.35 },
        { kind: 'line', x1: gx, y1: bottomFrame, x2: gx, y2: sheetHeight - outer, layer: 'E-BORDER', color: palette.border, strokeWidth: 0.35 }
      );
    }
    primitives.push(
      { kind: 'text', x: midX, y: outer + 4.0, text: String(i + 1), layer: 'E-BORDER', color: palette.muted, fontSize: 3.0, align: 'center', mono: true },
      { kind: 'text', x: midX, y: bottomFrame + 4.3, text: String(i + 1), layer: 'E-BORDER', color: palette.muted, fontSize: 3.0, align: 'center', mono: true }
    );
  }

  const vRows = ['A', 'B', 'C', 'D', 'E', 'F'];
  const rowStep = (bottomFrame - inner) / vRows.length;
  vRows.forEach((lbl, idx) => {
    const gy = inner + idx * rowStep;
    const midY = gy + rowStep / 2;
    if (idx > 0) {
      primitives.push(
        { kind: 'line', x1: outer, y1: gy, x2: inner, y2: gy, layer: 'E-BORDER', color: palette.border, strokeWidth: 0.35 },
        { kind: 'line', x1: rightFrame, y1: gy, x2: sheetWidth - outer, y2: gy, layer: 'E-BORDER', color: palette.border, strokeWidth: 0.35 }
      );
    }
    primitives.push(
      { kind: 'text', x: outer + 3.0, y: midY + 1, text: lbl, layer: 'E-BORDER', color: palette.muted, fontSize: 3.0, align: 'center', mono: true },
      { kind: 'text', x: rightFrame + 3.0, y: midY + 1, text: lbl, layer: 'E-BORDER', color: palette.muted, fontSize: 3.0, align: 'center', mono: true }
    );
  });

  primitives.push(
    { kind: 'rect', x: tbX, y: inner, w: tbW, h: bottomFrame - inner, layer: 'E-TITLEBLOCK', color: palette.border, fill: palette.fillPanel, strokeWidth: 0.7 }
  );

  const dividersY = [220, 244, 296, 346, 390, 460, 502, 522, 538];

  primitives.push(
    { kind: 'text', x: tbX + 4, y: inner + 9, text: 'LEGEND & GENERAL NOTES', layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 3.8, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'line', x1: tbX, y1: inner + 13, x2: rightFrame, y2: inner + 13, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.4 }
  );

  const notes = [
    `1. ALL ELECTRICAL WORKS TO COMPLY WITH IEC 60364 & BS 7671.`,
    `2. SUPPLY SYSTEM: 3-PHASE 4-WIRE ${voltageSystem.Vll}V/${voltageSystem.Vln}V ${voltageSystem.frequency}Hz.`,
    `3. BUSBAR: ${msb.busbarSizing?.formattedDescription || 'TINNED COPPER'} (${msb.busbarSizing?.shortCircuitCurrentIcwKA || 65}kA 1s).`,
    `4. TOTAL PLANT MD: ${msb.totalPlantMaximumDemandKW.toFixed(1)} kW (${msb.totalPlantMaximumDemandKVA.toFixed(1)} kVA).`,
    `5. MAIN INCOMER: ${msb.mainIncomerBreaker?.description || 'N/A'}.`,
    `6. TRANSFORMER: ${msb.transformerSizing?.recommendedKVA || 0} kVA (${(msb.transformerSizing?.loadingPercent || 0).toFixed(1)}% LOAD).`,
    `7. STANDBY GENSET: ${msb.generatorSizing?.recommendedPrimeKVA || 0} kVA PRIME.`,
    `8. APFC CAP BANK: ${msb.capacitorBankSizing?.recommendedBankKVAr || 0} kVAr @ ${msb.vRated ?? 525}V.`,
    `9. MAX CUMULATIVE VOLTAGE DROP SHALL NOT EXCEED 4.0%.`,
    `10. FIRE-RATED CABLES TO BE USED FOR ALL LIFE-SAFETY FEEDERS.`,
    ``,
    `SYMBOL LEGEND:`,
    `  ACB  - AIR CIRCUIT BREAKER (WITHDRAWABLE)`,
    `  MCCB - MOLDED CASE CIRCUIT BREAKER`,
    `  MCB  - MINIATURE CIRCUIT BREAKER`,
    `  CT   - CURRENT TRANSFORMER`,
    `  O/C  - OVERCURRENT RELAY (50/51)`,
    `  E/F  - EARTH FAULT RELAY (50N/51N)`,
    `  ELR  - EARTH LEAKAGE RELAY (ZCT)`,
    `  DPM  - DIGITAL POWER METER`,
    `  PFR  - POWER FACTOR REGULATOR`,
    `  SPD  - SURGE PROTECTION DEVICE`,
    `  [M]  - MECHANICAL & ELECTRICAL INTERLOCK`,
  ];

  notes.forEach((line, idx) => {
    if (!line) return;
    const isHeader = line === 'SYMBOL LEGEND:';
    primitives.push({
      kind: 'text',
      x: tbX + 4,
      y: inner + 21 + idx * 7.2,
      text: clampText(line, 56),
      layer: 'E-TITLEBLOCK',
      color: isHeader ? palette.ink : palette.muted,
      fontSize: isHeader ? 3.2 : 2.6,
      fontWeight: isHeader ? 'bold' : 'normal',
      align: 'left',
      mono: true,
    });
  });

  dividersY.forEach((dy) => {
    primitives.push({
      kind: 'line',
      x1: tbX,
      y1: dy,
      x2: rightFrame,
      y2: dy,
      layer: 'E-TITLEBLOCK',
      color: palette.border,
      strokeWidth: 0.45,
    });
  });

  const rev = drawingMetadata?.revision || 'A';
  const drawDate =
    drawingMetadata?.drawingDate ||
    new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();

  primitives.push(
    { kind: 'line', x1: tbX, y1: 227, x2: rightFrame, y2: 227, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.35 },
    { kind: 'line', x1: tbX + 14, y1: 220, x2: tbX + 14, y2: 244, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.35 },
    { kind: 'line', x1: tbX + 86, y1: 220, x2: tbX + 86, y2: 244, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.35 },
    { kind: 'text', x: tbX + 7, y: 225, text: 'REV', layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 2.7, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x: tbX + 50, y: 225, text: 'DESCRIPTION', layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 2.7, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x: tbX + 102, y: 225, text: 'DATE', layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 2.7, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x: tbX + 7, y: 235, text: rev, layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 2.8, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x: tbX + 17, y: 235, text: clampText(drawingMetadata?.statusLabel || 'FOR CONSTRUCTION SUBMISSION', 32), layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.5, align: 'left', mono: true },
    { kind: 'text', x: tbX + 102, y: 235, text: clampText(drawDate, 12), layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.4, align: 'center', mono: true }
  );

  primitives.push(
    { kind: 'text', x: tbX + 3, y: 250, text: 'OWNER / DEVELOPER:', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 263, text: clampText(drawingMetadata?.owner || client || 'CLIENT / DEVELOPER', 36), layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 3.6, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 3, y: 302, text: 'ARCHITECT:', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 315, text: clampText(drawingMetadata?.architect || 'PROJECT ARCHITECTURAL CONSULTANT', 36), layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 3.2, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 3, y: 352, text: 'M&E CONSULTING ENGINEER:', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 365, text: clampText(drawingMetadata?.meEngineer || engineer || 'SENIOR ELECTRICAL PE', 36), layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 3.5, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 374, text: 'MECHANICAL & ELECTRICAL ENGINEERING', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, align: 'left', mono: true },
    { kind: 'text', x: tbX + 3, y: 396, text: 'PROJECT TITLE:', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 408, text: clampText((projectName || 'ELECTRICAL DISTRIBUTION PROJECT').toUpperCase(), 34), layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 3.4, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 418, text: clampText((projectDescription || `3-PHASE ${voltageSystem.Vll}V/${voltageSystem.Vln}V ${voltageSystem.frequency}HZ SYSTEM`).toUpperCase(), 42), layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 428, text: `MAIN SWITCHBOARD: ${msb.code} (${msb.location || 'LV SWITCHROOM'})`, layer: 'E-TITLEBLOCK', color: palette.accent, fontSize: 2.7, fontWeight: 'bold', align: 'left', mono: true }
  );

  const drawTitle = drawingMetadata?.drawingTitle || 'ELECTRICAL SERVICES SCHEMATIC DIAGRAM';
  primitives.push(
    { kind: 'text', x: tbX + 3, y: 466, text: 'DRAWING TITLE:', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.6, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 478, text: clampText(drawTitle.toUpperCase(), 36), layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 3.5, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 5, y: 488, text: clampText(sheetSubtitle.toUpperCase(), 44), layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.55, align: 'left', mono: true },
    { kind: 'text', x: tbX + 4, y: 509, text: 'ALL DESIGN VERIFIED TO IEC 60364 / BS 7671.', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.4, align: 'left', mono: true },
    { kind: 'text', x: tbX + 4, y: 516, text: `SHEET FORMAT: ${sheetSize} LANDSCAPE · SHEET ${sheetNumber} OF ${totalSheets}`, layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 2.4, fontWeight: 'bold', align: 'left', mono: true }
  );

  const statusStr = (drawingMetadata?.statusLabel || 'CONSTRUCTION DRAWING').toUpperCase();
  primitives.push(
    { kind: 'rect', x: tbX - 66, y: bottomFrame - 13, w: 62, h: 11, layer: 'E-TITLEBLOCK', color: palette.fire, fill: palette.fillPanel, strokeWidth: 0.6 },
    { kind: 'text', x: tbX - 35, y: bottomFrame - 7.3, text: clampText(statusStr, 22), layer: 'E-TITLEBLOCK', color: palette.fire, fontSize: 3.4, fontWeight: 'bold', align: 'center', baseline: 'middle', mono: true }
  );

  const signCols = 6;
  const signW = tbW / signCols;
  const signLabels = ['DATE', 'SCALE', 'DESIGNED', 'DRAWN', 'CHECKED', 'APPROVED'];
  const signVals = [
    clampText(drawDate, 9),
    drawingMetadata?.scale || 'N.T.S.',
    clampText(drawingMetadata?.designedBy || engineer || 'PE', 8),
    clampText(drawingMetadata?.drawnBy || 'CAD', 8),
    clampText(drawingMetadata?.checkedBy || 'SE', 8),
    clampText(drawingMetadata?.approvedBy || 'PE', 8),
  ];
  primitives.push(
    { kind: 'line', x1: tbX, y1: 530, x2: rightFrame, y2: 530, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.35 }
  );
  signLabels.forEach((lbl, idx) => {
    const cx = tbX + idx * signW;
    if (idx > 0) {
      primitives.push({ kind: 'line', x1: cx, y1: 522, x2: cx, y2: 538, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.35 });
    }
    primitives.push(
      { kind: 'text', x: cx + signW / 2, y: 527.5, text: lbl, layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.2, fontWeight: 'bold', align: 'center', mono: true },
      { kind: 'text', x: cx + signW / 2, y: 535.5, text: signVals[idx], layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 2.3, fontWeight: 'bold', align: 'center', mono: true }
    );
  });

  const baseDrwNo = drawingMetadata?.drawingNo || `ELC-SCH-${msb.code || '001'}`;
  const drwNo = totalSheets > 1 ? `${baseDrwNo}${drawingNoSuffix}` : baseDrwNo;
  primitives.push(
    { kind: 'line', x1: tbX + 94, y1: 538, x2: tbX + 94, y2: bottomFrame, layer: 'E-TITLEBLOCK', color: palette.border, strokeWidth: 0.45 },
    { kind: 'text', x: tbX + 3, y: 546, text: 'DRAWING NO.', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.5, fontWeight: 'bold', align: 'left', mono: true },
    { kind: 'text', x: tbX + 47, y: 564, text: clampText(drwNo, 22), layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 4.5, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x: tbX + 106.5, y: 546, text: 'REV', layer: 'E-TITLEBLOCK', color: palette.muted, fontSize: 2.5, fontWeight: 'bold', align: 'center', mono: true },
    { kind: 'text', x: tbX + 106.5, y: 564, text: rev, layer: 'E-TITLEBLOCK', color: palette.ink, fontSize: 5.5, fontWeight: 'bold', align: 'center', mono: true }
  );
}
