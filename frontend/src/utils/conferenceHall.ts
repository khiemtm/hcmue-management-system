export type DelegateRole = 'VIP' | 'SPEAKER' | 'DELEGATE' | 'ORGANIZER' | 'OBSERVER';

export interface ConferenceSettings {
  welcomeTitle?: string;
  welcomeSubtitle?: string;
  stageLabel?: string;
  enablePublicSeatLookup?: boolean;
  allowWalkIn?: boolean;
  trackMaterials?: boolean;
  showLookupQrOnLive?: boolean;
}

export interface HallSeatRowConfig {
  row: string;
  label?: string;
  zone?: 'VIP' | 'STAFF' | 'STUDENT' | 'GUEST' | string;
  /** Number of physical seats in each wing/block, e.g. [6, 6] (2 wings) or [5, 8, 5] (3 blocks) */
  blocks: number[];
  startNum?: number;
  disabledSeats?: string[];
  /**
   * Optional explicit seat layout per block (supports exact hall numbering, right-to-left rows,
   * empty spacers via null, and non-seat technical/area labels via "LABEL:<text>").
   */
  customBlocks?: Array<Array<string | null>>;
  /** Optional horizontal walkway divider label rendered after this row */
  aisleAfter?: string;
}

export interface HallSectionConfig {
  id: string;
  name: string;
  wingLabels?: string[];
  aisleLabels?: string[];
  rows: HallSeatRowConfig[];
}

export interface SeatMapConfig {
  version: 1;
  presetName?: string;
  stageLabel?: string;
  sections: HallSectionConfig[];
}

export interface SeatSlot {
  seatCode: string;
  row: string;
  num: number;
  blockIndex: number;
  zone?: string;
  disabled?: boolean;
  areaLabel?: string;
  /** Optional CSS grid column span for merged technical/watermark cells (e.g. LIVESTREAM = 3) */
  colSpan?: number;
  /** Render as subtle borderless area watermark text instead of a bordered box */
  watermark?: boolean;
}

export const DELEGATE_ROLE_META: Record<
  DelegateRole,
  { label: string; short: string; badgeClass: string; darkBadgeClass: string; priority: number }
> = {
  VIP: {
    label: 'VIP / Đoàn Chủ tọa',
    short: 'VIP',
    badgeClass: 'bg-amber-100 text-amber-800 border border-amber-300',
    darkBadgeClass: 'bg-amber-500/20 text-amber-300 border border-amber-400/50',
    priority: 0,
  },
  SPEAKER: {
    label: 'Khách mời / Báo cáo viên',
    short: 'Khách mời',
    badgeClass: 'bg-purple-100 text-purple-800 border border-purple-200',
    darkBadgeClass: 'bg-purple-500/20 text-purple-300 border border-purple-400/40',
    priority: 1,
  },
  DELEGATE: {
    label: 'Đại biểu chính thức',
    short: 'Đại biểu',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    darkBadgeClass: 'bg-slate-700/60 text-slate-200 border border-slate-600',
    priority: 2,
  },
  ORGANIZER: {
    label: 'Ban tổ chức / Điều phối',
    short: 'BTC',
    badgeClass: 'bg-teal-100 text-teal-800 border border-teal-200',
    darkBadgeClass: 'bg-teal-500/20 text-teal-300 border border-teal-400/40',
    priority: 3,
  },
  OBSERVER: {
    label: 'Khách tham dự',
    short: 'Tham dự',
    badgeClass: 'bg-sky-50 text-sky-700 border border-sky-200',
    darkBadgeClass: 'bg-sky-500/20 text-sky-300 border border-sky-400/40',
    priority: 4,
  },
};

export function normalizeDelegateRole(role?: string | null): DelegateRole {
  const u = String(role || 'DELEGATE').trim().toUpperCase();
  if (u === 'VIP' || u === 'SPEAKER' || u === 'DELEGATE' || u === 'ORGANIZER' || u === 'OBSERVER') return u;
  return 'DELEGATE';
}

export function isStaffType(personType?: string | null): boolean {
  const u = String(personType || '').toUpperCase();
  return u === 'CAN_BO' || u === 'GIANG_VIEN_CBNV';
}

export function rowLetterToIndex(letter: string): number {
  const clean = letter.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (!clean) return 0;
  let idx = 0;
  for (let i = 0; i < clean.length; i++) {
    idx = idx * 26 + (clean.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

export function indexToRowLetter(idx: number): string {
  let n = Math.max(0, idx);
  let res = '';
  do {
    res = String.fromCharCode(65 + (n % 26)) + res;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return res;
}

export function splitSeatRow(seatCode: string): { row: string; num: number; raw: string } {
  const clean = seatCode.trim().toUpperCase();
  const m = clean.match(/^([A-Z]+)[-\s]?(\d+)$/);
  if (m) return { row: m[1], num: Number(m[2]), raw: clean };
  return { row: clean.slice(0, 1) || '#', num: 9999, raw: clean };
}

export function compareSeatRows(a: string, b: string): number {
  const isAlphaA = /^[A-Z]+$/.test(a);
  const isAlphaB = /^[A-Z]+$/.test(b);
  if (isAlphaA && isAlphaB) {
    if (a.length !== b.length) return a.length - b.length;
    return a.localeCompare(b, 'en');
  }
  return a.localeCompare(b, 'en', { numeric: true });
}

export function getShortDisplayName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return name.trim();
  return `${parts[parts.length - 2][0]}. ${parts[parts.length - 1]}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ĐB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatSeatCode(row: string, num: number): string {
  return `${row.trim().toUpperCase()}${String(num).padStart(2, '0')}`;
}

/**
 * Canonical seat code normalizer so "A01", "A1", "A.1", "A-01" all match the same physical seat.
 * E.g. "C01" -> "C1", "B.155" -> "B155", "A10" -> "A10".
 */
export function normalizeSeatCode(seatCode?: string | null): string {
  const clean = String(seatCode || '').trim().toUpperCase();
  if (!clean) return '';
  const m = clean.match(/^([A-Z]+)[.\-\s]?0*(\d+)$/);
  if (m) return `${m[1]}${Number(m[2])}`;
  return clean;
}

/** Generate physical seat slots for a single configured row */
export function expandRowSlots(rowCfg: HallSeatRowConfig): SeatSlot[][] {
  const disabledSet = new Set((rowCfg.disabledSeats || []).map((s) => normalizeSeatCode(s)));

  if (Array.isArray(rowCfg.customBlocks) && rowCfg.customBlocks.length > 0) {
    return rowCfg.customBlocks.map((blockEntries, blockIndex) =>
      blockEntries.map((entry, slotIdx) => {
        if (entry === null || entry === '') {
          return {
            seatCode: `__EMPTY_${rowCfg.row}_${blockIndex}_${slotIdx}`,
            row: rowCfg.row.toUpperCase(),
            num: slotIdx + 1,
            blockIndex,
            zone: rowCfg.zone,
            disabled: true,
          };
        }
        if (entry.startsWith('SPAN:') || entry.startsWith('WATERMARK:')) {
          const isWatermark = entry.startsWith('WATERMARK:');
          const parts = entry.split(':');
          const spanNum = Math.max(1, Number(parts[1]) || 1);
          const text = parts.slice(2).join(':').trim();
          return {
            seatCode: `__SPAN_${rowCfg.row}_${blockIndex}_${slotIdx}`,
            row: rowCfg.row.toUpperCase(),
            num: slotIdx + 1,
            blockIndex,
            zone: rowCfg.zone,
            disabled: true,
            areaLabel: text,
            colSpan: spanNum,
            watermark: isWatermark,
          };
        }
        if (entry.startsWith('LABEL:')) {
          return {
            seatCode: `__LABEL_${rowCfg.row}_${blockIndex}_${slotIdx}`,
            row: rowCfg.row.toUpperCase(),
            num: slotIdx + 1,
            blockIndex,
            zone: rowCfg.zone,
            disabled: true,
            areaLabel: entry.slice(6).trim(),
          };
        }
        const seatCode = entry.trim().toUpperCase();
        const parsed = splitSeatRow(seatCode);
        return {
          seatCode,
          row: rowCfg.row.toUpperCase(),
          num: parsed.num,
          blockIndex,
          zone: rowCfg.zone,
          disabled: disabledSet.has(normalizeSeatCode(seatCode)),
        };
      })
    );
  }

  let num = Math.max(1, rowCfg.startNum || 1);
  return rowCfg.blocks.map((count, blockIndex) => {
    const slots: SeatSlot[] = [];
    for (let i = 0; i < Math.max(0, count); i++) {
      const seatCode = formatSeatCode(rowCfg.row, num);
      slots.push({
        seatCode,
        row: rowCfg.row.toUpperCase(),
        num,
        blockIndex,
        zone: rowCfg.zone,
        disabled: disabledSet.has(normalizeSeatCode(seatCode)),
      });
      num++;
    }
    return slots;
  });
}

/** Flatten all non-disabled physical seat codes in natural hall order (great for auto-assign!) */
export function listPhysicalSeatCodes(
  config: SeatMapConfig | null | undefined,
  options?: { centerFirst?: boolean }
): Array<{
  seatCode: string;
  sectionId: string;
  sectionName: string;
  wingLabel: string;
  blockIndex: number;
  row: string;
  zone?: string;
}> {
  if (!config || !Array.isArray(config.sections)) return [];
  const out: Array<{
    seatCode: string;
    sectionId: string;
    sectionName: string;
    wingLabel: string;
    blockIndex: number;
    row: string;
    zone?: string;
  }> = [];
  for (const sec of config.sections) {
    for (const r of sec.rows || []) {
      const blocks = expandRowSlots(r);
      const blockOrder =
        options?.centerFirst && blocks.length === 3
          ? [1, 0, 2]
          : blocks.map((_, i) => i);
      for (const bi of blockOrder) {
        const blk = blocks[bi] || [];
        const wingLabel = sec.wingLabels?.[bi] || `Khu ${bi + 1}`;
        // For center-first on 3-block halls, order left wing inner->outer (reverse), center right->left as numbered (B1..B7)
        const slots =
          options?.centerFirst && blocks.length === 3 && bi === 0
            ? [...blk].reverse()
            : options?.centerFirst && blocks.length === 3 && bi === 1
            ? [...blk].reverse()
            : blk;
        for (const slot of slots) {
          if (!slot.disabled) {
            out.push({
              seatCode: slot.seatCode,
              sectionId: sec.id,
              sectionName: sec.name,
              wingLabel,
              blockIndex: bi,
              row: slot.row,
              zone: slot.zone,
            });
          }
        }
      }
    }
  }
  return out;
}

/** Locate section/wing info for a seatCode (used in Delegate Lookup & tooltips) */
export function describeSeatLocation(
  seatCode: string | null | undefined,
  config?: SeatMapConfig | null
): { sectionName: string; wingLabel: string; rowLabel: string; zone?: string } | null {
  if (!seatCode) return null;
  const target = normalizeSeatCode(seatCode);
  if (config && Array.isArray(config.sections)) {
    for (const sec of config.sections) {
      for (const r of sec.rows || []) {
        const blocks = expandRowSlots(r);
        for (let bi = 0; bi < blocks.length; bi++) {
          const hit = blocks[bi].find((s) => !s.disabled && normalizeSeatCode(s.seatCode) === target);
          if (hit) {
            const wingLabel =
              sec.wingLabels?.[bi] ||
              (blocks.length === 2
                ? bi === 0
                  ? 'Khu vực bên trái'
                  : 'Khu vực bên phải'
                : blocks.length === 3
                ? ['Cánh trái', 'Khu giữa', 'Cánh phải'][bi]
                : `Khu ${bi + 1}`);
            return {
              sectionName: sec.name,
              wingLabel,
              rowLabel: r.label || `Hàng ${r.row}`,
              zone: r.zone,
            };
          }
        }
      }
    }
  }
  const parsed = splitSeatRow(seatCode);
  return {
    sectionName: 'Hội trường chính',
    wingLabel: 'Khu vực hội trường',
    rowLabel: `Dãy ${parsed.row}`,
  };
}

/**
 * Exact physical seat map of Hội trường B — Trường ĐH Sư phạm TP.HCM (824 ghế):
 * - Tầng trệt: Khu A (238 ghế, A1..A238) • Khu B (153 ghế, B1..B149, B153..B156 + LIVESTREAM) • Khu C (238 ghế, C1..C238)
 * - Khu D - Lầu: 195 ghế (D1..D172, D175..D197)
 */
export function buildHallBPreset(stageLabel = 'SÂN KHẤU — HỘI TRƯỜNG B'): SeatMapConfig {
  const rangeAsc = (prefix: string, start: number, end: number): string[] =>
    Array.from({ length: end - start + 1 }, (_, i) => `${prefix}${start + i}`);
  const rangeDesc = (prefix: string, high: number, low: number): string[] =>
    Array.from({ length: high - low + 1 }, (_, i) => `${prefix}${high - i}`);

  const groundRows: HallSeatRowConfig[] = [];

  for (let r = 1; r <= 21; r++) {
    const aBlock = rangeDesc('A', r * 10, (r - 1) * 10 + 1);
    const bBlock = r === 8 ? rangeAsc('B', 50, 56) : rangeDesc('B', r * 7, (r - 1) * 7 + 1);
    const cBlock = rangeAsc('C', (r - 1) * 10 + 1, r * 10);
    groundRows.push({
      row: String(r),
      label: `Hàng ${r}`,
      zone: r === 1 ? 'VIP' : r <= 12 ? 'STAFF' : 'STUDENT',
      blocks: [10, 7, 10],
      customBlocks: [aBlock, bBlock, cBlock],
      ...(r === 21 ? { aisleAfter: 'Lối đi ngang' } : {}),
    });
  }

  // Hàng 22: Khu A (220..211), Khu B (154, 153, LIVESTREAM [span 3], 149, 148), Khu C (211..220)
  groundRows.push({
    row: '22',
    label: 'Hàng 22',
    zone: 'STUDENT',
    blocks: [10, 7, 10],
    customBlocks: [
      rangeDesc('A', 220, 211),
      ['B154', 'B153', 'SPAN:3:LIVESTREAM', 'B149', 'B148'],
      rangeAsc('C', 211, 220),
    ],
  });

  // Hàng 23: Khu A (226..221 + 4 trống), Khu B (trống — thực tế không có B155/B156), Khu C (4 trống + 221..226)
  groundRows.push({
    row: '23',
    label: 'Hàng 23',
    zone: 'STUDENT',
    blocks: [10, 7, 10],
    customBlocks: [
      [...rangeDesc('A', 226, 221), null, null, null, null],
      [null, null, null, null, null, null, null],
      [null, null, null, null, ...rangeAsc('C', 221, 226)],
    ],
  });

  // Hàng 24: Khu A (232..227 + watermark KHU A), Khu B (watermark KHU B), Khu C (watermark KHU C + 227..232)
  groundRows.push({
    row: '24',
    label: 'Hàng 24',
    zone: 'STUDENT',
    blocks: [10, 7, 10],
    customBlocks: [
      [...rangeDesc('A', 232, 227), 'WATERMARK:4:KHU A'],
      ['WATERMARK:7:KHU B'],
      ['WATERMARK:4:KHU C', ...rangeAsc('C', 227, 232)],
    ],
  });

  // Hàng 25: Khu A (238..233), Khu B (trống), Khu C (233..238)
  groundRows.push({
    row: '25',
    label: 'Hàng 25',
    zone: 'STUDENT',
    blocks: [10, 7, 10],
    customBlocks: [
      [...rangeDesc('A', 238, 233), null, null, null, null],
      [null, null, null, null, null, null, null],
      [null, null, null, null, ...rangeAsc('C', 233, 238)],
    ],
  });

  // Khu D - Lầu (195 ghế, hàng 1..9 giống sơ đồ Excel)
  const balconyRows: HallSeatRowConfig[] = [
    {
      row: '1',
      label: 'Khu D - Hàng 1',
      zone: 'STUDENT',
      blocks: [10, 7, 10],
      customBlocks: [rangeAsc('D', 1, 10), rangeAsc('D', 11, 17), rangeAsc('D', 18, 27)],
    },
    {
      row: '2',
      label: 'Khu D - Hàng 2',
      zone: 'STUDENT',
      blocks: [10, 7, 10],
      customBlocks: [Array(10).fill(null), rangeAsc('D', 28, 34), Array(10).fill(null)],
    },
  ];

  const balconySpec: Array<[number, number, number, number]> = [
    [3, 35, 43, 50],
    [4, 58, 66, 73],
    [5, 81, 89, 96],
    [6, 104, 112, 119],
    [7, 127, 135, 142],
    [8, 150, 158, 165],
    [9, 175, 183, 190],
  ];
  for (const [rNum, leftStart, midStart, rightStart] of balconySpec) {
    balconyRows.push({
      row: String(rNum),
      label: `Khu D - Hàng ${rNum}`,
      zone: 'STUDENT',
      blocks: [10, 7, 10],
      customBlocks: [
        [...rangeAsc('D', leftStart, leftStart + 7), null, null],
        rangeAsc('D', midStart, midStart + 6),
        [null, null, ...rangeAsc('D', rightStart, rightStart + 7)],
      ],
    });
  }

  return {
    version: 1,
    presetName: 'Hội trường B — HCMUE (822 ghế)',
    stageLabel,
    sections: [
      {
        id: 'hall-b-ground',
        name: 'Tầng trệt',
        wingLabels: ['KHU A', 'KHU B', 'KHU C'],
        aisleLabels: ['Lối đi', 'Lối đi'],
        rows: groundRows,
      },
      {
        id: 'hall-b-balcony',
        name: 'KHU D',
        wingLabels: [],
        aisleLabels: ['Lối đi', 'Lối đi'],
        rows: balconyRows,
      },
    ],
  };
}

/** Built-in HCMUE Auditorium Presets */
export function buildHallPreset(
  preset: 'HALL_B' | 'TWO_WING' | 'THREE_BLOCK' | 'TWO_FLOOR',
  opts?: { rows?: number; leftSeats?: number; midSeats?: number; rightSeats?: number; vipRows?: number; stageLabel?: string }
): SeatMapConfig {
  if (preset === 'HALL_B') {
    return buildHallBPreset(opts?.stageLabel || 'SÂN KHẤU — HỘI TRƯỜNG B');
  }
  const stageLabel = opts?.stageLabel || 'SÂN KHẤU / ĐOÀN CHỦ TỌA';
  const vipRows = Math.max(0, opts?.vipRows ?? 2);

  if (preset === 'THREE_BLOCK') {
    const totalRows = Math.max(1, Math.min(40, opts?.rows ?? 16));
    const l = Math.max(1, opts?.leftSeats ?? 5);
    const m = Math.max(1, opts?.midSeats ?? 8);
    const r = Math.max(1, opts?.rightSeats ?? 5);
    return {
      version: 1,
      presetName: 'Hội trường 3 khối (Trái • Giữa • Phải)',
      stageLabel,
      sections: [
        {
          id: 'main',
          name: 'Hội trường chính',
          wingLabels: ['Cánh trái', 'Khu trung tâm', 'Cánh phải'],
          aisleLabels: ['Lối đi trái', 'Lối đi phải'],
          rows: Array.from({ length: totalRows }, (_, i) => ({
            row: indexToRowLetter(i),
            zone: i < vipRows ? 'VIP' : i < vipRows + 5 ? 'STAFF' : 'STUDENT',
            blocks: [l, m, r],
            startNum: 1,
          })),
        },
      ],
    };
  }

  if (preset === 'TWO_FLOOR') {
    const groundRows = Math.max(2, Math.min(30, opts?.rows ?? 14));
    const l = Math.max(1, opts?.leftSeats ?? 6);
    const r = Math.max(1, opts?.rightSeats ?? 6);
    const balconyRows = Math.max(2, Math.min(12, Math.ceil(groundRows / 2)));
    return {
      version: 1,
      presetName: 'Hội trường 2 tầng (Tầng trệt + Ban công)',
      stageLabel,
      sections: [
        {
          id: 'ground',
          name: 'Tầng trệt (Khu vực chính)',
          wingLabels: ['Khu vực bên trái', 'Khu vực bên phải'],
          aisleLabels: ['Lối đi giữa'],
          rows: Array.from({ length: groundRows }, (_, i) => ({
            row: indexToRowLetter(i),
            zone: i < vipRows ? 'VIP' : 'STAFF',
            blocks: [l, r],
            startNum: 1,
          })),
        },
        {
          id: 'balcony',
          name: 'Tầng lầu / Ban công',
          wingLabels: ['Ban công trái', 'Ban công phải'],
          aisleLabels: ['Lối đi giữa'],
          rows: Array.from({ length: balconyRows }, (_, i) => ({
            row: indexToRowLetter(groundRows + i),
            zone: 'STUDENT',
            blocks: [l, r],
            startNum: 1,
          })),
        },
      ],
    };
  }

  // Default: TWO_WING symmetric auditorium
  const totalRows = Math.max(1, Math.min(50, opts?.rows ?? 20));
  const l = Math.max(1, opts?.leftSeats ?? 6);
  const r = Math.max(1, opts?.rightSeats ?? 6);
  return {
    version: 1,
    presetName: 'Hội trường 2 cánh cân đối',
    stageLabel,
    sections: [
      {
        id: 'main',
        name: 'Hội trường chính',
        wingLabels: ['Khu vực bên trái', 'Khu vực bên phải'],
        aisleLabels: ['Lối đi giữa'],
        rows: Array.from({ length: totalRows }, (_, i) => ({
          row: indexToRowLetter(i),
          zone: i < vipRows ? 'VIP' : i < vipRows + 6 ? 'STAFF' : 'STUDENT',
          blocks: [l, r],
          startNum: 1,
        })),
      },
    ],
  };
}

export const HCMUE_HALL_OPTIONS = [
  { value: 'Hội trường B', label: 'Hội trường B (Sơ đồ chuẩn 822 ghế)', hasDefaultMap: true },
  { value: 'Hội trường A', label: 'Hội trường A', hasDefaultMap: false },
  { value: 'Hội trường Thư viện', label: 'Hội trường Thư viện', hasDefaultMap: false },
] as const;

export function isHallBLocation(location?: string | null): boolean {
  const clean = String(location || '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'hội trường b' ||
    clean === 'hoi truong b' ||
    /(^|[\s,/-])hội\s*trường\s*b($|[\s,/-])/i.test(clean) ||
    /(^|[\s,/-])hoi\s*truong\s*b($|[\s,/-])/i.test(clean)
  );
}

export function getDefaultSeatMapForLocation(location?: string | null, stageLabel?: string): SeatMapConfig | null {
  if (isHallBLocation(location)) {
    return buildHallBPreset(stageLabel || 'SÂN KHẤU — HỘI TRƯỜNG B');
  }
  return null;
}

export function isValidSeatMapConfig(raw: any): raw is SeatMapConfig {
  return Boolean(
    raw &&
      typeof raw === 'object' &&
      Array.isArray(raw.sections) &&
      raw.sections.length > 0 &&
      raw.sections.every((s: any) => s && typeof s.name === 'string' && Array.isArray(s.rows))
  );
}
