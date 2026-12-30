/**
 * Multi-Layer, Multi-Sheet AutoCAD DXF Vector Exporter (R12 / AC1009 Compatible)
 * Exports the Single Line Diagram schematic (including multi-sheet continuations and
 * dedicated Riser Detail sheets laid out side-by-side in CAD modelspace) with standardized layers:
 *   E-BORDER, E-TITLEBLOCK, E-BUSBAR, E-FEEDER, E-SYMBOL, E-METERING,
 *   E-CAPBANK, E-GENSET, E-INTERLOCK, E-TEXT, E-RISER
 * Directly openable in AutoCAD, BricsCAD, DraftSight, LibreCAD, and QCAD,
 * where it can be edited or saved as native DWG.
 */

import { SldLayerName, SldLayoutOptions, buildSldDrawingSet } from './sldLayoutEngine';

const LAYER_ACI_MAP: Record<SldLayerName, number> = {
  'E-BORDER': 7,
  'E-TITLEBLOCK': 7,
  'E-BUSBAR': 30,
  'E-FEEDER': 5,
  'E-SYMBOL': 7,
  'E-METERING': 40,
  'E-CAPBANK': 4,
  'E-GENSET': 6,
  'E-INTERLOCK': 1,
  'E-TEXT': 7,
  'E-RISER': 3,
};

function hexToAci(hex: string, fallbackLayer: SldLayerName): number {
  const lower = (hex || '').toLowerCase();
  if (lower.includes('dc2626') || lower.includes('be123c') || lower.includes('b91c1c') || lower.includes('fb7185')) return 1;
  if (lower.includes('ca8a04') || lower.includes('facc15') || lower.includes('fbbf24')) return 2;
  if (lower.includes('047857') || lower.includes('34d399')) return 3;
  if (lower.includes('0369a1') || lower.includes('38bdf8')) return 4;
  if (lower.includes('1d4ed8') || lower.includes('2563eb') || lower.includes('60a5fa')) return 5;
  if (lower.includes('9d174d') || lower.includes('f472b6')) return 6;
  if (lower.includes('b45309') || lower.includes('f59e0b')) return 30;
  if (lower.includes('475569') || lower.includes('64748b') || lower.includes('94a3b8')) return 8;
  return LAYER_ACI_MAP[fallbackLayer] ?? 7;
}

function sanitizeDxfText(text: string): string {
  return (text || '')
    .replace(/²/g, '^2')
    .replace(/Δ/g, 'd')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/×/g, 'x')
    .replace(/·/g, '-')
    .replace(/→/g, '->')
    .replace(/◀/g, '<')
    .replace(/▶/g, '>')
    .replace(/…/g, '...')
    .replace(/—/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ');
}

export function exportSldToDxf(options: SldLayoutOptions, singleSheetOnly = false): void {
  const drawingSet = buildSldDrawingSet({
    ...options,
    showBorderAndTitleBlock: true,
    theme: 'paper',
  });

  const sheetsToExport = singleSheetOnly
    ? [drawingSet.sheets[Math.max(0, Math.min(drawingSet.sheets.length - 1, options.sheetIndex ?? 0))]]
    : drawingSet.sheets;

  const sheetPitchX = 900; // 841mm A1 sheet + 59mm clean spacing between sheets in CAD modelspace
  const firstSheet = sheetsToExport[0];
  const totalWidth = Math.max(firstSheet.sheetWidth, (sheetsToExport.length - 1) * sheetPitchX + firstSheet.sheetWidth);
  const H = firstSheet.sheetHeight;
  const dy = (y: number) => H - y;

  const out: string[] = [];
  const pushPair = (code: number | string, val: number | string) => {
    out.push(String(code), String(val));
  };

  // 1. HEADER SECTION
  pushPair(0, 'SECTION');
  pushPair(2, 'HEADER');
  pushPair(9, '$ACADVER');
  pushPair(1, 'AC1009');
  pushPair(9, '$INSUNITS');
  pushPair(70, 4);
  pushPair(9, '$EXTMIN');
  pushPair(10, 0);
  pushPair(20, 0);
  pushPair(9, '$EXTMAX');
  pushPair(10, totalWidth);
  pushPair(20, H);
  pushPair(0, 'ENDSEC');

  // 2. TABLES SECTION (LTYPE + LAYER)
  pushPair(0, 'SECTION');
  pushPair(2, 'TABLES');

  pushPair(0, 'TABLE');
  pushPair(2, 'LTYPE');
  pushPair(70, 2);
  pushPair(0, 'LTYPE');
  pushPair(2, 'CONTINUOUS');
  pushPair(70, 0);
  pushPair(3, 'Solid line');
  pushPair(72, 65);
  pushPair(73, 0);
  pushPair(40, 0.0);
  pushPair(0, 'LTYPE');
  pushPair(2, 'DASHED');
  pushPair(70, 0);
  pushPair(3, 'Dashed line');
  pushPair(72, 65);
  pushPair(73, 2);
  pushPair(40, 4.0);
  pushPair(49, 2.5);
  pushPair(49, -1.5);
  pushPair(0, 'ENDTAB');

  const layers = Object.keys(LAYER_ACI_MAP) as SldLayerName[];
  pushPair(0, 'TABLE');
  pushPair(2, 'LAYER');
  pushPair(70, layers.length);
  layers.forEach((layer) => {
    pushPair(0, 'LAYER');
    pushPair(2, layer);
    pushPair(70, 0);
    pushPair(62, LAYER_ACI_MAP[layer]);
    pushPair(6, layer === 'E-INTERLOCK' ? 'DASHED' : 'CONTINUOUS');
  });
  pushPair(0, 'ENDTAB');

  pushPair(0, 'ENDSEC');

  // 3. ENTITIES SECTION
  pushPair(0, 'SECTION');
  pushPair(2, 'ENTITIES');

  const emitLine = (x1: number, y1: number, x2: number, y2: number, layer: SldLayerName, color: string, dashed = false) => {
    pushPair(0, 'LINE');
    pushPair(8, layer);
    pushPair(62, hexToAci(color, layer));
    if (dashed) pushPair(6, 'DASHED');
    pushPair(10, x1.toFixed(3));
    pushPair(20, dy(y1).toFixed(3));
    pushPair(11, x2.toFixed(3));
    pushPair(21, dy(y2).toFixed(3));
  };

  sheetsToExport.forEach((scene, sIdx) => {
    const ox = sIdx * sheetPitchX;

    scene.primitives.forEach((p) => {
      switch (p.kind) {
        case 'line': {
          emitLine(p.x1 + ox, p.y1, p.x2 + ox, p.y2, p.layer, p.color, !!p.dash?.length);
          break;
        }

        case 'rect': {
          pushPair(0, 'POLYLINE');
          pushPair(8, p.layer);
          pushPair(62, hexToAci(p.color, p.layer));
          if (p.dash?.length) pushPair(6, 'DASHED');
          pushPair(66, 1);
          pushPair(70, 1);
          const corners: [number, number][] = [
            [p.x + ox, p.y],
            [p.x + p.w + ox, p.y],
            [p.x + p.w + ox, p.y + p.h],
            [p.x + ox, p.y + p.h],
          ];
          corners.forEach(([cx, cy]) => {
            pushPair(0, 'VERTEX');
            pushPair(8, p.layer);
            pushPair(10, cx.toFixed(3));
            pushPair(20, dy(cy).toFixed(3));
          });
          pushPair(0, 'SEQEND');
          break;
        }

        case 'circle': {
          pushPair(0, 'CIRCLE');
          pushPair(8, p.layer);
          pushPair(62, hexToAci(p.color, p.layer));
          pushPair(10, (p.cx + ox).toFixed(3));
          pushPair(20, dy(p.cy).toFixed(3));
          pushPair(40, p.r.toFixed(3));
          break;
        }

        case 'arc': {
          const dxfStart = (360 - p.endAngle) % 360;
          const dxfEnd = (360 - p.startAngle) % 360;
          pushPair(0, 'ARC');
          pushPair(8, p.layer);
          pushPair(62, hexToAci(p.color, p.layer));
          pushPair(10, (p.cx + ox).toFixed(3));
          pushPair(20, dy(p.cy).toFixed(3));
          pushPair(40, p.r.toFixed(3));
          pushPair(50, dxfStart.toFixed(2));
          pushPair(51, dxfEnd.toFixed(2));
          break;
        }

        case 'polyline': {
          if (p.points.length < 2) break;
          pushPair(0, 'POLYLINE');
          pushPair(8, p.layer);
          pushPair(62, hexToAci(p.color, p.layer));
          if (p.dash?.length) pushPair(6, 'DASHED');
          pushPair(66, 1);
          pushPair(70, p.closed ? 1 : 0);
          p.points.forEach(([px, py]) => {
            pushPair(0, 'VERTEX');
            pushPair(8, p.layer);
            pushPair(10, (px + ox).toFixed(3));
            pushPair(20, dy(py).toFixed(3));
          });
          pushPair(0, 'SEQEND');
          break;
        }

        case 'text': {
          const clean = sanitizeDxfText(p.text);
          if (!clean.trim()) break;
          const hAlign = p.align === 'center' ? 1 : p.align === 'right' ? 2 : 0;
          const vAlign = p.baseline === 'middle' ? 2 : p.baseline === 'top' ? 3 : 0;
          const rot = p.rotate ? -p.rotate : 0;

          pushPair(0, 'TEXT');
          pushPair(8, p.layer);
          pushPair(62, hexToAci(p.color, p.layer));
          pushPair(10, (p.x + ox).toFixed(3));
          pushPair(20, dy(p.y).toFixed(3));
          pushPair(40, Math.max(0.6, p.fontSize * 0.72).toFixed(3));
          pushPair(1, clean);
          if (rot !== 0) {
            pushPair(50, rot.toFixed(2));
          }
          if (hAlign !== 0 || vAlign !== 0) {
            pushPair(72, hAlign);
            pushPair(73, vAlign);
            pushPair(11, (p.x + ox).toFixed(3));
            pushPair(21, dy(p.y).toFixed(3));
          }
          break;
        }
      }
    });
  });

  pushPair(0, 'ENDSEC');
  pushPair(0, 'EOF');

  const dxfContent = out.join('\n') + '\n';
  const blob = new Blob([dxfContent], { type: 'application/dxf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeProj = (options.projectName || 'Electrical_Project')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .substring(0, 32);
  const safeMsb = (options.msb.code || 'MSB').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeDrw = (options.drawingMetadata?.drawingNo || 'SLD').replace(/[^a-zA-Z0-9_-]/g, '_');
  link.href = url;
  link.download = `${safeProj}_${safeMsb}_${safeDrw}.dxf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
