export type ConferenceThemeId = 'DOAN_2026' | 'HCMUE_NAVY' | 'CEREMONIAL_GOLD';

export interface ConferenceThemeMeta {
  id: ConferenceThemeId;
  name: string;
  shortName: string;
  description: string;
  isLight: boolean;
  bgImage?: string;
  /** CSS background fallback / print background */
  cssBackground: string;
  /** Primary accent hex (title / badges) */
  primaryHex: string;
  /** Secondary accent hex (subtitles / borders) */
  accentHex: string;
  /** Print header background CSS */
  printHeaderBg: string;
}

export const CONFERENCE_THEMES: Record<ConferenceThemeId, ConferenceThemeMeta> = {
  DOAN_2026: {
    id: 'DOAN_2026',
    name: 'Đoàn TNCS HCM 2026–2027 (PPT chuẩn)',
    shortName: 'Đoàn 2026–2027',
    description: 'Nền xanh dương – trắng – cam đào, logo Trường & Đoàn, viền hình học xanh–đỏ.',
    isLight: true,
    bgImage: '/themes/doan_2026_bg.jpg',
    cssBackground: 'linear-gradient(125deg, #a8e1fc 0%, #eaf7ff 45%, #ffffff 62%, #fde5cf 88%, #f6ba86 100%)',
    primaryHex: '#d92638',
    accentHex: '#0b67b3',
    printHeaderBg: 'linear-gradient(90deg, #0b67b3 0%, #156082 60%, #e51d2e 100%)',
  },
  HCMUE_NAVY: {
    id: 'HCMUE_NAVY',
    name: 'Truyền thống HCMUE (Xanh Navy)',
    shortName: 'HCMUE Navy',
    description: 'Tông xanh navy trang trọng truyền thống Trường ĐH Sư phạm TP.HCM.',
    isLight: false,
    cssBackground: 'linear-gradient(180deg, #0b1f3f 0%, #132f5c 52%, #f1f5f9 100%)',
    primaryHex: '#1e3a5f',
    accentHex: '#0284c7',
    printHeaderBg: 'linear-gradient(135deg, #0f2442 0%, #1e3a5f 100%)',
  },
  CEREMONIAL_GOLD: {
    id: 'CEREMONIAL_GOLD',
    name: 'Trang trọng Đại hội (Đỏ – Vàng kim)',
    shortName: 'Đại hội Đỏ – Vàng',
    description: 'Tông đỏ thẫm – vàng kim dành cho Đại hội, Lễ tuyên dương trọng thể.',
    isLight: false,
    cssBackground: 'linear-gradient(160deg, #7f1d1d 0%, #991b1b 45%, #fffbeb 100%)',
    primaryHex: '#991b1b',
    accentHex: '#d97706',
    printHeaderBg: 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 60%, #d97706 100%)',
  },
};

export const CONFERENCE_THEME_LIST: ConferenceThemeMeta[] = [
  CONFERENCE_THEMES.DOAN_2026,
  CONFERENCE_THEMES.HCMUE_NAVY,
  CONFERENCE_THEMES.CEREMONIAL_GOLD,
];

export function resolveConferenceTheme(raw?: string | null): ConferenceThemeMeta {
  const key = String(raw || '').trim().toUpperCase() as ConferenceThemeId;
  if (key && key in CONFERENCE_THEMES) return CONFERENCE_THEMES[key];
  return CONFERENCE_THEMES.DOAN_2026;
}

export type BadgePresetSize = 'BADGE_92x126' | 'BADGE_85x115' | 'BADGE_LANDSCAPE_105x74' | 'SEAT_CARD_190x72';

export interface BadgeDesignConfig {
  themeId: ConferenceThemeId;
  customBgUrl: string | null;
  useCustomColors: boolean;
  headerBg: string;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  overlayOpacity: number; // 0..95 (%)
  orgName: string;
  subtitle: string;
  badgeTitle: string;
  footerNote: string;
  sizePreset: BadgePresetSize;
  nameFontSize: number; // px (16..28)
  seatFontSize: number; // px (18..36)
  showLogo: boolean;
  showPhoto: boolean;
  showRole: boolean;
  showPosition: boolean;
  showDepartment: boolean;
  showSeat: boolean;
  showQr: boolean;
  showMeta: boolean;
}

export const BADGE_SIZE_PRESETS: Record<
  BadgePresetSize,
  { label: string; desc: string; widthMm: number; heightMm: number; cols: number; landscape: boolean }
> = {
  BADGE_92x126: {
    label: 'Thẻ đeo dọc chuẩn',
    desc: '92 × 126 mm (4 thẻ / A4)',
    widthMm: 92,
    heightMm: 126,
    cols: 2,
    landscape: false,
  },
  BADGE_85x115: {
    label: 'Thẻ đeo dọc gọn',
    desc: '85 × 115 mm (4 thẻ / A4)',
    widthMm: 85,
    heightMm: 115,
    cols: 2,
    landscape: false,
  },
  BADGE_LANDSCAPE_105x74: {
    label: 'Thẻ đeo ngang',
    desc: '105 × 74 mm (6 thẻ / A4)',
    widthMm: 105,
    heightMm: 74,
    cols: 2,
    landscape: true,
  },
  SEAT_CARD_190x72: {
    label: 'Phiếu đặt ghế / bàn',
    desc: '190 × 72 mm (3 phiếu / A4)',
    widthMm: 190,
    heightMm: 72,
    cols: 1,
    landscape: true,
  },
};

export function getDefaultBadgeDesign(themeRaw?: string | null): BadgeDesignConfig {
  const theme = resolveConferenceTheme(themeRaw);
  return {
    themeId: theme.id,
    customBgUrl: null,
    useCustomColors: false,
    headerBg: theme.id === 'DOAN_2026' ? '#0b67b3' : theme.primaryHex,
    primaryColor: theme.id === 'HCMUE_NAVY' ? '#0f172a' : theme.primaryHex,
    accentColor: theme.accentHex,
    textColor: '#1e293b',
    overlayOpacity: theme.id === 'DOAN_2026' ? 78 : 92,
    orgName: 'TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM',
    subtitle: '',
    badgeTitle: 'THẺ ĐẠI BIỂU',
    footerNote: '',
    sizePreset: 'BADGE_92x126',
    nameFontSize: 20,
    seatFontSize: 24,
    showLogo: true,
    showPhoto: false,
    showRole: true,
    showPosition: true,
    showDepartment: true,
    showSeat: true,
    showQr: true,
    showMeta: true,
  };
}

export function resolveBadgeDesign(settings?: Record<string, any> | null): BadgeDesignConfig {
  const base = getDefaultBadgeDesign(settings?.themeLayout);
  const raw = settings?.badgeDesign;
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    themeId: resolveConferenceTheme(raw.themeId || base.themeId).id,
    sizePreset: raw.sizePreset in BADGE_SIZE_PRESETS ? raw.sizePreset : base.sizePreset,
    overlayOpacity: Number.isFinite(Number(raw.overlayOpacity)) ? Math.max(0, Math.min(98, Number(raw.overlayOpacity))) : base.overlayOpacity,
    nameFontSize: Number.isFinite(Number(raw.nameFontSize)) ? Math.max(14, Math.min(32, Number(raw.nameFontSize))) : base.nameFontSize,
    seatFontSize: Number.isFinite(Number(raw.seatFontSize)) ? Math.max(16, Math.min(40, Number(raw.seatFontSize))) : base.seatFontSize,
  };
}

