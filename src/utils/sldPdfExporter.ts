/**
 * Multi-Page High-Resolution Vector PDF Exporter for Engineering Single Line Diagrams (SLD)
 * Renders crisp vector primitives (lines, arcs, circles, rectangles, IEC symbols,
 * continuation sheets, riser detail sheets, and A1/A3 Title Block) directly via jsPDF without rasterization.
 */

import jsPDF from 'jspdf';
import { SldScene, SldLayoutOptions, buildSldDrawingSet } from './sldLayoutEngine';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0F172A').replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  const num = parseInt(clean, 16);
  if (isNaN(num)) return [15, 23, 42];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function renderSceneToPdfPage(doc: jsPDF, scene: SldScene) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const k = Math.min(pageW / scene.sheetWidth, pageH / scene.sheetHeight);
  const ox = (pageW - scene.sheetWidth * k) / 2;
  const oy = (pageH - scene.sheetHeight * k) / 2;

  const px = (x: number) => ox + x * k;
  const py = (y: number) => oy + y * k;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  const setDash = (dash?: number[]) => {
    const anyDoc = doc as any;
    if (typeof anyDoc.setLineDashPattern === 'function') {
      if (dash && dash.length > 0) {
        anyDoc.setLineDashPattern(dash.map((d) => d * k), 0);
      } else {
        anyDoc.setLineDashPattern([], 0);
      }
    }
  };

  scene.primitives.forEach((p) => {
    const [r, g, b] = hexToRgb(p.color);
    doc.setDrawColor(r, g, b);

    switch (p.kind) {
      case 'line': {
        doc.setLineWidth(Math.max(0.08, p.strokeWidth * k));
        setDash(p.dash);
        doc.line(px(p.x1), py(p.y1), px(p.x2), py(p.y2));
        setDash(undefined);
        break;
      }

      case 'rect': {
        doc.setLineWidth(Math.max(0.08, p.strokeWidth * k));
        setDash(p.dash);
        if (p.fill) {
          const [fr, fg, fb] = hexToRgb(p.fill);
          doc.setFillColor(fr, fg, fb);
          doc.rect(px(p.x), py(p.y), p.w * k, p.h * k, 'FD');
        } else {
          doc.rect(px(p.x), py(p.y), p.w * k, p.h * k, 'S');
        }
        setDash(undefined);
        break;
      }

      case 'circle': {
        doc.setLineWidth(Math.max(0.08, p.strokeWidth * k));
        if (p.fill) {
          const [fr, fg, fb] = hexToRgb(p.fill);
          doc.setFillColor(fr, fg, fb);
          doc.circle(px(p.cx), py(p.cy), p.r * k, 'FD');
        } else {
          doc.circle(px(p.cx), py(p.cy), p.r * k, 'S');
        }
        break;
      }

      case 'arc': {
        doc.setLineWidth(Math.max(0.08, p.strokeWidth * k));
        const segments = 12;
        const startRad = (p.startAngle * Math.PI) / 180;
        const endRad = (p.endAngle * Math.PI) / 180;
        for (let i = 0; i < segments; i++) {
          const a1 = startRad + ((endRad - startRad) * i) / segments;
          const a2 = startRad + ((endRad - startRad) * (i + 1)) / segments;
          doc.line(
            px(p.cx + Math.cos(a1) * p.r),
            py(p.cy + Math.sin(a1) * p.r),
            px(p.cx + Math.cos(a2) * p.r),
            py(p.cy + Math.sin(a2) * p.r)
          );
        }
        break;
      }

      case 'polyline': {
        if (p.points.length < 2) break;
        doc.setLineWidth(Math.max(0.08, p.strokeWidth * k));
        setDash(p.dash);
        for (let i = 0; i < p.points.length - 1; i++) {
          doc.line(
            px(p.points[i][0]),
            py(p.points[i][1]),
            px(p.points[i + 1][0]),
            py(p.points[i + 1][1])
          );
        }
        if (p.closed && p.points.length > 2) {
          const last = p.points[p.points.length - 1];
          const first = p.points[0];
          doc.line(px(last[0]), py(last[1]), px(first[0]), py(first[1]));
        }
        setDash(undefined);
        break;
      }

      case 'text': {
        doc.setTextColor(r, g, b);
        doc.setFont(p.mono ? 'courier' : 'helvetica', p.fontWeight === 'bold' ? 'bold' : 'normal');
        const ptSize = Math.max(1.4, p.fontSize * k * 2.55);
        doc.setFontSize(ptSize);
        const pdfAlign = p.align === 'right' ? 'right' : p.align === 'center' ? 'center' : 'left';
        const angle = p.rotate ? -p.rotate : 0;
        doc.text(p.text, px(p.x), py(p.y), {
          align: pdfAlign,
          angle,
          baseline: p.baseline === 'middle' ? 'middle' : p.baseline === 'top' ? 'top' : 'alphabetic',
        });
        break;
      }
    }
  });
}

export function exportSldToVectorPdf(
  options: SldLayoutOptions,
  sheetFormat: 'A1' | 'A3' = 'A1',
  singleSheetOnly = false
): void {
  const drawingSet = buildSldDrawingSet({
    ...options,
    showBorderAndTitleBlock: true,
    theme: 'paper',
    drawingMetadata: {
      ...options.drawingMetadata,
      sheetSize: sheetFormat,
    },
  });

  const sheetsToRender = singleSheetOnly
    ? [drawingSet.sheets[Math.max(0, Math.min(drawingSet.sheets.length - 1, options.sheetIndex ?? 0))]]
    : drawingSet.sheets;

  const pdfFormat = sheetFormat === 'A3' ? 'a3' : 'a1';
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: pdfFormat,
  });

  sheetsToRender.forEach((scene, idx) => {
    if (idx > 0) {
      doc.addPage(pdfFormat, 'landscape');
    }
    renderSceneToPdfPage(doc, scene);
  });

  const safeProj = (options.projectName || 'Electrical_Project')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .substring(0, 32);
  const safeMsb = (options.msb.code || 'MSB').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeDrw = (options.drawingMetadata?.drawingNo || 'SLD').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeProj}_${safeMsb}_${safeDrw}_${sheetFormat}.pdf`);
}
