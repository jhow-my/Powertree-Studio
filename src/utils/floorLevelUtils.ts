/**
 * Building Floor / Elevation Level Inference & Sorting Utilities
 * Used by the interactive "SCH" (Schematic) Riser & Floor-Grid workspace.
 */

export function normalizeFloorLabel(raw: string): string {
  const s = (raw || '').trim().toUpperCase();
  if (!s) return 'G';

  if (/^(ROOF|RF|ROOFTOP|R\/F)$/.test(s)) return 'ROOF';
  if (/^(LMR|PH|PENTHOUSE|ROOF\s*\/\s*LMR)$/.test(s)) return 'ROOF';
  if (/^(G|GF|G\/F|GROUND|GRD|L0|L00)$/.test(s)) return 'G';
  if (/^(LG|LOWER\s*GROUND)$/.test(s)) return 'LG';
  if (/^(MZ|MEZZ|MEZZANINE)$/.test(s)) return 'MZ';

  const basementMatch = s.match(/^B(?:ASEMENT)?\s*[-_]?(\d+)$/);
  if (basementMatch) return `B${parseInt(basementMatch[1], 10)}`;

  const levelMatch = s.match(/^(?:L|LVL|LEVEL|FLR|FLOOR|F)\s*[-_]?(\d+)$/) || s.match(/^(\d+)\s*F$/);
  if (levelMatch) {
    const n = parseInt(levelMatch[1], 10);
    return n === 0 ? 'G' : `L${n}`;
  }

  if (/^\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return n === 0 ? 'G' : `L${n}`;
  }

  return s.slice(0, 14);
}

/**
 * Infer a board's building floor level from explicit floorLevel, location, code, or name.
 */
export function inferBoardFloorLevel(item: {
  floorLevel?: string;
  location?: string;
  code?: string;
  name?: string;
}): string {
  if (item.floorLevel && item.floorLevel.trim()) {
    return normalizeFloorLabel(item.floorLevel);
  }

  const sources = [item.location || '', item.code || '', item.name || ''];
  const genericLocations = new Set([
    'electrical riser',
    'sub-switchroom',
    'floor riser',
    'electrical cupboard 1',
    'main substation / lv switchroom',
  ]);

  for (let idx = 0; idx < sources.length; idx++) {
    const raw = sources[idx].trim();
    if (!raw) continue;
    if (idx === 0 && genericLocations.has(raw.toLowerCase())) continue;

    const upper = raw.toUpperCase();

    if (/\b(ROOF|ROOFTOP|RF|R\/F)\b/.test(upper)) return 'ROOF';
    if (/\b(LMR|PENTHOUSE|PH)\b/.test(upper)) return 'ROOF';
    if (/\b(B[1-9]\d*|BASEMENT\s*[1-9]\d*)\b/.test(upper)) {
      const m = upper.match(/\bB(?:ASEMENT)?\s*([1-9]\d*)\b/);
      if (m) return `B${parseInt(m[1], 10)}`;
    }
    if (/\b(LG|LOWER\s*GROUND)\b/.test(upper)) return 'LG';
    if (/\b(MZ|MEZZ|MEZZANINE)\b/.test(upper)) return 'MZ';
    if (/\b(GROUND|GF|G\/F)\b/.test(upper) || /[-_/]G\b/.test(upper)) return 'G';

    // Match explicit level tokens like L1, L12, FLR 5, LEVEL 10, 12F
    const tokenMatch =
      upper.match(/(?:^|[-_/\s])(?:L|LVL|LEVEL|FLR|FLOOR)\s*[-_]?(\d{1,2})(?:$|[-_/\s])/) ||
      upper.match(/(?:^|[-_/\s])(\d{1,2})F(?:$|[-_/\s])/);
    if (tokenMatch) {
      const n = parseInt(tokenMatch[1], 10);
      return n === 0 ? 'G' : `L${n}`;
    }

    // Match trailing floor number in panel code (e.g. MP/B-01, DB-ECP-6, DB-CA/A-16)
    if (idx === 1) {
      const trailingMatch = upper.match(/[-/](\d{1,2})$/);
      if (trailingMatch) {
        const n = parseInt(trailingMatch[1], 10);
        return n === 0 ? 'G' : `L${n}`;
      }
    }
  }

  return 'G';
}

/**
 * Numeric elevation rank for sorting floors top-to-bottom (higher rank = higher floor)
 */
export function getFloorSortRank(
  label: string,
  customFloorRanks?: Record<string, number>
): number {
  const norm = normalizeFloorLabel(label);
  if (customFloorRanks && typeof customFloorRanks[norm] === 'number') {
    return customFloorRanks[norm];
  }
  if (norm === 'ROOF') return 1000;
  if (norm === 'MZ') return 0.5;
  if (norm === 'G') return 0;
  if (norm === 'LG') return -0.5;

  const bMatch = norm.match(/^B(\d+)$/);
  if (bMatch) return -parseInt(bMatch[1], 10);

  const lMatch = norm.match(/^L(\d+)$/);
  if (lMatch) return parseInt(lMatch[1], 10);

  const lSubMatch = norm.match(/^L(\d+)([A-Z])$/);
  if (lSubMatch) {
    const base = parseInt(lSubMatch[1], 10);
    const offset = (lSubMatch[2].charCodeAt(0) - 64) * 0.05;
    return base + offset;
  }

  // Unknown custom floor tag sits slightly above G unless placed manually
  return 0.25;
}

export interface FloorScaleOptions {
  removedFloors?: string[];
  customFloorRanks?: Record<string, number>;
}

/**
 * Build ordered top-to-bottom floor scale (e.g. ROOF, L32..L1, G, B1)
 */
export function buildBuildingFloorScale(
  assignedFloors: string[],
  fillNumericGaps = true,
  options?: FloorScaleOptions
): string[] {
  const removedSet = new Set(
    (options?.removedFloors || []).map((f) => normalizeFloorLabel(f))
  );
  const customFloorRanks = options?.customFloorRanks;

  const set = new Set<string>();
  assignedFloors.forEach((f) => {
    const norm = normalizeFloorLabel(f);
    if (norm) set.add(norm);
  });

  if (set.size === 0) {
    set.add('G');
  }

  if (fillNumericGaps) {
    let maxL = 0;
    let minB = 0;
    set.forEach((f) => {
      const lm = f.match(/^L(\d+)$/);
      if (lm) maxL = Math.max(maxL, parseInt(lm[1], 10));
      const bm = f.match(/^B(\d+)$/);
      if (bm) minB = Math.max(minB, parseInt(bm[1], 10));
    });

    if (maxL > 0 && maxL <= 60) {
      set.add('G');
      for (let i = 1; i <= maxL; i++) {
        set.add(`L${i}`);
      }
    }
    if (minB > 0 && minB <= 10) {
      set.add('G');
      for (let i = 1; i <= minB; i++) {
        set.add(`B${i}`);
      }
    }
  }

  removedSet.forEach((f) => {
    if (set.size > 1) {
      set.delete(f);
    }
  });

  if (set.size === 0) {
    set.add('G');
  }

  return Array.from(set).sort((a, b) => {
    const diff =
      getFloorSortRank(b, customFloorRanks) - getFloorSortRank(a, customFloorRanks);
    if (diff !== 0) return diff;
    return a.localeCompare(b);
  });
}
