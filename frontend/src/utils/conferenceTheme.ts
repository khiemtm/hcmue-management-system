export type ConferenceThemeId = 'DOAN_2026' | 'HCMUE_NAVY' | 'CEREMONIAL_GOLD';

export interface ConferenceThemeMeta {
  id: ConferenceThemeId;
  name: string;
  shortName: string;
  description: string;
  isLight: boolean;
  bgImage?: string;
  cssBackground: string;
  primaryHex: string;
  accentHex: string;
  printHeaderBg: string;
}

export const CONFERENCE_THEMES: Record<ConferenceThemeId, ConferenceThemeMeta> = {
  DOAN_2026: {
    id: 'DOAN_2026',
    name: 'Đoàn TNCS HCM 2026–2027 (PPT chuẩn)',
    shortName: 'Đoàn 2026–2027',
    description: 'Nền xanh dương – trắng – cam đào, viền hình học xanh–đỏ.',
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

export type BadgePresetSize =
  | 'BADGE_92x126'
  | 'BADGE_A6_105x148'
  | 'BADGE_85x115'
  | 'BADGE_LANDSCAPE_105x74'
  | 'SEAT_CARD_190x72'
  | 'CUSTOM';

export type BadgeFontFamily = 'be_vietnam' | 'sans' | 'serif' | 'mono';
export type BadgeHeaderStyle = 'solid' | 'transparent' | 'gradient';
export type BadgePhotoShape = 'rounded' | 'circle' | 'square';
export type BadgePhotoSize = 'sm' | 'md' | 'lg';
export type BadgeAlign = 'center' | 'left';
export type BadgeLogoAlign = 'left' | 'center' | 'right';

export interface BadgeDesignConfig {
  themeId: ConferenceThemeId;
  customBgUrl: string | null;
  useCustomColors: boolean;
  headerStyle: BadgeHeaderStyle;
  headerBg: string;
  primaryColor: string;
  accentColor: string;
  textColor: string;
  overlayOpacity: number; // 0..98 (%)
  borderRadius: number; // 0..18 (px)
  borderWidth: number; // 0..3 (px)
  roleColorCoding: boolean;

  // Logos
  showLogo: boolean;
  extraLogos: string[]; // up to 3 uploaded partner/unit logos
  logoSize: number; // 24..56 (px)
  logoAlign: BadgeLogoAlign;

  // Typography & Text
  fontFamily: BadgeFontFamily;
  textAlign: BadgeAlign;
  uppercaseName: boolean;
  orgName: string;
  subtitle: string;
  badgeTitle: string;
  footerNote: string;
  nameFontSize: number; // 14..32 (px)
  seatFontSize: number; // 16..40 (px)

  // Size & Print Production
  sizePreset: BadgePresetSize;
  customWidthMm: number;
  customHeightMm: number;
  printGapMm: number;
  printMarginMm: number;
  showCropMarks: boolean;
  showLanyardSlot: boolean;

  // Photo styling
  showPhoto: boolean;
  photoShape: BadgePhotoShape;
  photoSize: BadgePhotoSize;

  // Toggleable fields
  showRole: boolean;
  showPosition: boolean;
  showDepartment: boolean;
  showCode: boolean;
  showSeat: boolean;
  showQr: boolean;
  showMeta: boolean;

  // Back side (2-sided printing)
  enableBackSide: boolean;
  backTitle: string;
  backContent: string;
  backShowLookupQr: boolean;
}

export const BADGE_FONT_OPTIONS: Record<BadgeFontFamily, { label: string; css: string }> = {
  be_vietnam: { label: 'Be Vietnam Pro (Hiện đại)', css: "'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif" },
  sans: { label: 'Segoe UI / Arial (Chuẩn hành chính)', css: "'Segoe UI', Roboto, Arial, sans-serif" },
  serif: { label: 'Times New Roman (Trang trọng Đại hội)', css: "'Times New Roman', Georgia, serif" },
  mono: { label: 'Consolas / Mono (Kỹ thuật)', css: "'Consolas', 'Courier New', monospace" },
};

export const BADGE_SIZE_PRESETS: Record<
  Exclude<BadgePresetSize, 'CUSTOM'>,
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
  BADGE_A6_105x148: {
    label: 'Thẻ Đại hội khổ A6',
    desc: '105 × 148 mm (4 thẻ / A4)',
    widthMm: 105,
    heightMm: 148,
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
    label: 'Thẻ đeo ngang (A7)',
    desc: '105 × 74 mm (6 thẻ / A4)',
    widthMm: 105,
    heightMm: 74,
    cols: 2,
    landscape: true,
  },
  SEAT_CARD_190x72: {
    label: 'Phiếu đặt ghế / Biển tên',
    desc: '190 × 72 mm (3 phiếu / A4)',
    widthMm: 190,
    heightMm: 72,
    cols: 1,
    landscape: true,
  },
};

export function resolveBadgeDimensions(design: BadgeDesignConfig) {
  if (design.sizePreset === 'CUSTOM') {
    const widthMm = Math.max(50, Math.min(200, Number(design.customWidthMm) || 92));
    const heightMm = Math.max(45, Math.min(270, Number(design.customHeightMm) || 126));
    const usableW = Math.max(100, 210 - design.printMarginMm * 2);
    const cols = Math.max(1, Math.min(3, Math.floor((usableW + design.printGapMm) / (widthMm + design.printGapMm))));
    const landscape = widthMm > heightMm * 1.05;
    return {
      label: `Tự chỉnh (${widthMm}×${heightMm} mm)`,
      widthMm,
      heightMm,
      cols,
      landscape,
    };
  }
  const spec = BADGE_SIZE_PRESETS[design.sizePreset];
  return {
    label: spec.label,
    widthMm: spec.widthMm,
    heightMm: spec.heightMm,
    cols: spec.cols,
    landscape: spec.landscape,
  };
}

export function getDefaultBadgeDesign(themeRaw?: string | null): BadgeDesignConfig {
  const theme = resolveConferenceTheme(themeRaw);
  return {
    themeId: theme.id,
    customBgUrl: null,
    useCustomColors: false,
    headerStyle: theme.id === 'DOAN_2026' ? 'transparent' : 'gradient',
    headerBg: theme.id === 'DOAN_2026' ? '#0b67b3' : theme.primaryHex,
    primaryColor: theme.id === 'HCMUE_NAVY' ? '#0f172a' : theme.primaryHex,
    accentColor: theme.accentHex,
    textColor: '#1e293b',
    overlayOpacity: theme.id === 'DOAN_2026' ? 78 : 94,
    borderRadius: 8,
    borderWidth: 1.5,
    roleColorCoding: true,

    showLogo: true,
    extraLogos: [],
    logoSize: 34,
    logoAlign: 'center',

    fontFamily: 'be_vietnam',
    textAlign: 'center',
    uppercaseName: true,
    orgName: 'TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM',
    subtitle: '',
    badgeTitle: 'THẺ ĐẠI BIỂU',
    footerNote: 'Vui lòng đeo thẻ khi tham dự chương trình',
    nameFontSize: 20,
    seatFontSize: 24,

    sizePreset: 'BADGE_92x126',
    customWidthMm: 92,
    customHeightMm: 126,
    printGapMm: 5,
    printMarginMm: 8,
    showCropMarks: false,
    showLanyardSlot: true,

    showPhoto: false,
    photoShape: 'rounded',
    photoSize: 'md',

    showRole: true,
    showPosition: true,
    showDepartment: true,
    showCode: true,
    showSeat: true,
    showQr: true,
    showMeta: true,

    enableBackSide: false,
    backTitle: 'CHƯƠNG TRÌNH & LƯU Ý ĐẠI BIỂU',
    backContent:
      '• 07:30 – 08:00: Đón tiếp đại biểu, ổn định chỗ ngồi theo số ghế trên thẻ.\n• 08:00 – 11:30: Khai mạc & nội dung chính Hội nghị.\n• Quét mã QR bên dưới để tra cứu sơ đồ chỗ ngồi nhanh trên điện thoại.',
    backShowLookupQr: true,
  };
}

export interface BadgeTemplateItem {
  id: string;
  name: string;
  summary: string;
  swatch: string;
  patch: Partial<BadgeDesignConfig>;
}

export const BADGE_DESIGN_TEMPLATES: BadgeTemplateItem[] = [
  {
    id: 'doan-2026',
    name: 'Đoàn – Hội 2026–2027',
    summary: 'Nền PPT Đoàn, dọc 92×126mm',
    swatch: 'linear-gradient(125deg, #7fd4fa, #ffffff, #f5b884)',
    patch: {
      themeId: 'DOAN_2026',
      customBgUrl: null,
      useCustomColors: false,
      headerStyle: 'transparent',
      sizePreset: 'BADGE_92x126',
      fontFamily: 'be_vietnam',
      overlayOpacity: 78,
      orgName: 'ĐOÀN TNCS HỒ CHÍ MINH — TRƯỜNG ĐH SƯ PHẠM TP.HCM',
      badgeTitle: 'THẺ ĐẠI BIỂU',
      showLogo: true,
      showPhoto: false,
      showSeat: true,
      showQr: true,
      uppercaseName: true,
    },
  },
  {
    id: 'dai-hoi-a6',
    name: 'Đại hội Trang trọng (A6)',
    summary: 'Đỏ – Vàng kim, có ảnh tròn, A6',
    swatch: 'linear-gradient(135deg, #7f1d1d, #b91c1c, #d97706)',
    patch: {
      themeId: 'CEREMONIAL_GOLD',
      customBgUrl: null,
      useCustomColors: false,
      headerStyle: 'gradient',
      sizePreset: 'BADGE_A6_105x148',
      fontFamily: 'serif',
      overlayOpacity: 94,
      orgName: 'TRƯỜNG ĐẠI HỌC SƯ PHẠM THÀNH PHỐ HỒ CHÍ MINH',
      badgeTitle: 'THẺ ĐẠI BIỂU CHÍNH THỨC',
      showLogo: true,
      showPhoto: true,
      photoShape: 'circle',
      photoSize: 'md',
      showSeat: true,
      showQr: true,
      uppercaseName: true,
    },
  },
  {
    id: 'vien-chuc-navy',
    name: 'Hội nghị Viên chức',
    summary: 'Xanh Navy HCMUE, dọc chuẩn',
    swatch: 'linear-gradient(135deg, #0f2442, #1e3a5f, #0284c7)',
    patch: {
      themeId: 'HCMUE_NAVY',
      customBgUrl: null,
      useCustomColors: false,
      headerStyle: 'solid',
      sizePreset: 'BADGE_92x126',
      fontFamily: 'be_vietnam',
      overlayOpacity: 96,
      orgName: 'TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM',
      badgeTitle: 'THẺ ĐẠI BIỂU',
      showLogo: true,
      showPhoto: true,
      photoShape: 'rounded',
      photoSize: 'sm',
      showSeat: true,
      showQr: true,
      uppercaseName: true,
    },
  },
  {
    id: 'hoi-thao-ngang',
    name: 'Hội thảo Khoa học (Ngang)',
    summary: 'Thẻ đeo ngang 105×74mm gọn đẹp',
    swatch: 'linear-gradient(90deg, #1e3a5f, #38bdf8)',
    patch: {
      themeId: 'HCMUE_NAVY',
      customBgUrl: null,
      useCustomColors: false,
      headerStyle: 'gradient',
      sizePreset: 'BADGE_LANDSCAPE_105x74',
      fontFamily: 'sans',
      overlayOpacity: 95,
      badgeTitle: 'THẺ THAM DỰ',
      showLogo: true,
      showPhoto: false,
      showSeat: true,
      showQr: true,
      nameFontSize: 18,
      seatFontSize: 22,
    },
  },
  {
    id: 'bien-ten-ghe',
    name: 'Phiếu đặt ghế / Biển tên',
    summary: 'Khổ ngang 190×72mm, chữ & ghế lớn',
    swatch: 'linear-gradient(90deg, #0b67b3, #e51d2e)',
    patch: {
      themeId: 'DOAN_2026',
      customBgUrl: null,
      useCustomColors: false,
      headerStyle: 'gradient',
      sizePreset: 'SEAT_CARD_190x72',
      fontFamily: 'be_vietnam',
      overlayOpacity: 88,
      badgeTitle: 'VỊ TRÍ CHỖ NGỒI',
      showLogo: true,
      showPhoto: false,
      showSeat: true,
      showQr: true,
      nameFontSize: 24,
      seatFontSize: 32,
    },
  },
];

export function resolveRoleColors(
  role: string,
  design: BadgeDesignConfig,
  fallback: { headerBg: string; primary: string; accent: string; isHeaderLight: boolean }
) {
  if (!design.roleColorCoding) return fallback;
  const r = String(role || '').toUpperCase();
  if (r === 'VIP') {
    return {
      headerBg: 'linear-gradient(135deg, #92400e 0%, #b45309 55%, #d97706 100%)',
      primary: '#92400e',
      accent: '#d97706',
      isHeaderLight: false,
    };
  }
  if (r === 'SPEAKER') {
    return {
      headerBg: 'linear-gradient(135deg, #4c1d95 0%, #6d28d9 100%)',
      primary: '#5b21b6',
      accent: '#7c3aed',
      isHeaderLight: false,
    };
  }
  if (r === 'ORGANIZER') {
    return {
      headerBg: 'linear-gradient(135deg, #065f46 0%, #059669 100%)',
      primary: '#065f46',
      accent: '#059669',
      isHeaderLight: false,
    };
  }
  return fallback;
}

export function resolveBadgeDesign(settings?: Record<string, any> | null): BadgeDesignConfig {
  const base = getDefaultBadgeDesign(settings?.themeLayout);
  const raw = settings?.badgeDesign;
  if (!raw || typeof raw !== 'object') return base;
  const validPreset =
    raw.sizePreset === 'CUSTOM' || (typeof raw.sizePreset === 'string' && raw.sizePreset in BADGE_SIZE_PRESETS);
  return {
    ...base,
    ...raw,
    themeId: resolveConferenceTheme(raw.themeId || base.themeId).id,
    sizePreset: validPreset ? raw.sizePreset : base.sizePreset,
    extraLogos: Array.isArray(raw.extraLogos) ? raw.extraLogos.filter((x: any) => typeof x === 'string' && x).slice(0, 3) : [],
    overlayOpacity: Number.isFinite(Number(raw.overlayOpacity))
      ? Math.max(0, Math.min(98, Number(raw.overlayOpacity)))
      : base.overlayOpacity,
    borderRadius: Number.isFinite(Number(raw.borderRadius))
      ? Math.max(0, Math.min(18, Number(raw.borderRadius)))
      : base.borderRadius,
    borderWidth: Number.isFinite(Number(raw.borderWidth))
      ? Math.max(0, Math.min(3, Number(raw.borderWidth)))
      : base.borderWidth,
    logoSize: Number.isFinite(Number(raw.logoSize))
      ? Math.max(20, Math.min(56, Number(raw.logoSize)))
      : base.logoSize,
    nameFontSize: Number.isFinite(Number(raw.nameFontSize))
      ? Math.max(14, Math.min(32, Number(raw.nameFontSize)))
      : base.nameFontSize,
    seatFontSize: Number.isFinite(Number(raw.seatFontSize))
      ? Math.max(16, Math.min(40, Number(raw.seatFontSize)))
      : base.seatFontSize,
    customWidthMm: Number.isFinite(Number(raw.customWidthMm))
      ? Math.max(50, Math.min(200, Number(raw.customWidthMm)))
      : base.customWidthMm,
    customHeightMm: Number.isFinite(Number(raw.customHeightMm))
      ? Math.max(45, Math.min(270, Number(raw.customHeightMm)))
      : base.customHeightMm,
    printGapMm: Number.isFinite(Number(raw.printGapMm))
      ? Math.max(0, Math.min(15, Number(raw.printGapMm)))
      : base.printGapMm,
    printMarginMm: Number.isFinite(Number(raw.printMarginMm))
      ? Math.max(4, Math.min(20, Number(raw.printMarginMm)))
      : base.printMarginMm,
  };
}

// =========================================================================
// PER-CONFERENCE PUBLIC PORTAL DESIGN (/conference-seat/:code)
// =========================================================================

export type PortalPresetId = 'HCMUE_NAVY' | 'DOAN_2026' | 'CEREMONIAL_GOLD' | 'ACADEMIC_LIGHT' | 'GALA_DARK';
export type PortalHeroStyle = 'centered' | 'banner_card' | 'minimal';
export type PortalLogoPosition = 'center_top' | 'top_left' | 'split';

export interface PortalAgendaItem {
  time: string;
  title: string;
  detail?: string;
}

export interface PortalDocumentItem {
  label: string;
  url: string;
}

export interface PortalDesignConfig {
  presetId: PortalPresetId;
  customBgUrl: string | null;
  bgOverlayOpacity: number; // 0..92 (%)
  bgBlur: number; // 0..12 (px)
  useCustomColors: boolean;
  primaryColor: string;
  accentColor: string;
  titleColor: string;
  surfaceMode: 'light' | 'dark';
  heroStyle: PortalHeroStyle;
  fontFamily: BadgeFontFamily;

  // Header & Identity
  showSchoolLogo: boolean;
  extraLogos: string[]; // up to 3 unit/partner logos
  logoSize: number; // 32..72 (px)
  logoPosition: PortalLogoPosition;
  orgName: string;
  subtitle: string;
  welcomeBannerText: string;
  searchLabel: string;
  searchPlaceholder: string;
  footerText: string;

  // Event Content Modules
  showEventMeta: boolean;
  showHeroStats: boolean;
  showDescription: boolean;
  showAgenda: boolean;
  agendaTitle: string;
  agendaItems: PortalAgendaItem[];
  showNotice: boolean;
  noticeTitle: string;
  noticeContent: string;
  showContact: boolean;
  contactTitle: string;
  contactInfo: string;
  showDocuments: boolean;
  documentsTitle: string;
  documents: PortalDocumentItem[];

  // Lookup & Online Card Options
  showOnlineCard: boolean;
  showOnlineCardPhoto: boolean;
  showSeatMap: boolean;
  allowDownloadPng: boolean;
  allowShareLink: boolean;
}

export interface PortalPresetMeta {
  id: PortalPresetId;
  name: string;
  shortName: string;
  summary: string;
  swatch: string;
  surfaceMode: 'light' | 'dark';
  bgImage?: string;
  cssBackground: string;
  primaryColor: string;
  accentColor: string;
  titleColor: string;
  cardHeaderBg: string;
  defaultOverlay: number;
  defaultShowSchoolLogo: boolean;
}

export const PORTAL_PRESETS: Record<PortalPresetId, PortalPresetMeta> = {
  HCMUE_NAVY: {
    id: 'HCMUE_NAVY',
    name: 'Truyền thống HCMUE (Xanh Navy)',
    shortName: 'HCMUE Navy',
    summary: 'Trang trọng, chuẩn nhận diện Trường ĐH Sư phạm TP.HCM',
    swatch: 'linear-gradient(145deg, #0b1f3f 0%, #1e3a5f 60%, #0284c7 100%)',
    surfaceMode: 'dark',
    cssBackground: 'linear-gradient(160deg, #091a36 0%, #132e57 48%, #1e3a5f 100%)',
    primaryColor: '#1e3a5f',
    accentColor: '#0284c7',
    titleColor: '#ffffff',
    cardHeaderBg: 'linear-gradient(135deg, #0f2442 0%, #1e3a5f 100%)',
    defaultOverlay: 12,
    defaultShowSchoolLogo: true,
  },
  DOAN_2026: {
    id: 'DOAN_2026',
    name: 'Đoàn TNCS HCM 2026–2027 (PPT chuẩn)',
    shortName: 'Đoàn 2026–2027',
    summary: 'Nền xanh – trắng – cam đào kèm họa tiết hình học Đoàn',
    swatch: 'linear-gradient(125deg, #7fd4fa, #ffffff, #f5b884)',
    surfaceMode: 'light',
    bgImage: '/themes/doan_2026_bg.jpg',
    cssBackground: 'linear-gradient(125deg, #a8e1fc 0%, #eaf7ff 45%, #ffffff 62%, #fde5cf 88%, #f6ba86 100%)',
    primaryColor: '#0b67b3',
    accentColor: '#d92638',
    titleColor: '#d92638',
    cardHeaderBg: 'linear-gradient(90deg, #0b67b3 0%, #156082 60%, #e51d2e 100%)',
    defaultOverlay: 35,
    defaultShowSchoolLogo: false, // doan_2026_bg.jpg already has logos on top-left unless user toggles on
  },
  CEREMONIAL_GOLD: {
    id: 'CEREMONIAL_GOLD',
    name: 'Đại hội Trang trọng (Đỏ – Vàng kim)',
    shortName: 'Đại hội Đỏ – Vàng',
    summary: 'Tông đỏ thẫm – vàng kim dành cho Đại hội, Lễ kỷ niệm',
    swatch: 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 55%, #d97706 100%)',
    surfaceMode: 'dark',
    cssBackground: 'linear-gradient(155deg, #5c1111 0%, #8b1a1a 52%, #b45309 100%)',
    primaryColor: '#991b1b',
    accentColor: '#d97706',
    titleColor: '#fef3c7',
    cardHeaderBg: 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 60%, #d97706 100%)',
    defaultOverlay: 18,
    defaultShowSchoolLogo: true,
  },
  ACADEMIC_LIGHT: {
    id: 'ACADEMIC_LIGHT',
    name: 'Hội thảo Khoa học (Sáng tinh gọn)',
    shortName: 'Hội thảo Sáng',
    summary: 'Nền sáng hiện đại, tương phản cao, tối ưu đọc lịch trình',
    swatch: 'linear-gradient(135deg, #f8fafc 0%, #e0f2fe 65%, #bae6fd 100%)',
    surfaceMode: 'light',
    cssBackground: 'linear-gradient(160deg, #f8fafc 0%, #eef6ff 55%, #e2e8f0 100%)',
    primaryColor: '#1e3a5f',
    accentColor: '#0284c7',
    titleColor: '#0f172a',
    cardHeaderBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%)',
    defaultOverlay: 0,
    defaultShowSchoolLogo: true,
  },
  GALA_DARK: {
    id: 'GALA_DARK',
    name: 'Lễ Tuyên dương / Đêm Gala (Tối sang trọng)',
    shortName: 'Tuyên dương Gala',
    summary: 'Nền đêm sâu kết hợp ánh vàng kim nổi bật trên di động',
    swatch: 'linear-gradient(135deg, #090d1a 0%, #172554 65%, #f59e0b 100%)',
    surfaceMode: 'dark',
    cssBackground: 'radial-gradient(circle at 20% 0%, #1e3a8a 0%, #0b1120 48%, #050814 100%)',
    primaryColor: '#1d4ed8',
    accentColor: '#f59e0b',
    titleColor: '#fef08a',
    cardHeaderBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 65%, #b45309 100%)',
    defaultOverlay: 15,
    defaultShowSchoolLogo: true,
  },
};

export const PORTAL_PRESET_LIST: PortalPresetMeta[] = [
  PORTAL_PRESETS.HCMUE_NAVY,
  PORTAL_PRESETS.DOAN_2026,
  PORTAL_PRESETS.CEREMONIAL_GOLD,
  PORTAL_PRESETS.ACADEMIC_LIGHT,
  PORTAL_PRESETS.GALA_DARK,
];

export function resolvePortalPreset(raw?: string | null): PortalPresetMeta {
  const key = String(raw || '').trim().toUpperCase() as PortalPresetId;
  if (key && key in PORTAL_PRESETS) return PORTAL_PRESETS[key];
  return PORTAL_PRESETS.HCMUE_NAVY;
}

export function getDefaultPortalDesign(presetRaw?: string | null): PortalDesignConfig {
  const preset = resolvePortalPreset(presetRaw);
  return {
    presetId: preset.id,
    customBgUrl: null,
    bgOverlayOpacity: preset.defaultOverlay,
    bgBlur: 0,
    useCustomColors: false,
    primaryColor: preset.primaryColor,
    accentColor: preset.accentColor,
    titleColor: preset.titleColor,
    surfaceMode: preset.surfaceMode,
    heroStyle: 'centered',
    fontFamily: 'be_vietnam',

    showSchoolLogo: preset.defaultShowSchoolLogo,
    extraLogos: [],
    logoSize: 48,
    logoPosition: 'center_top',
    orgName: 'TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM',
    subtitle: '',
    welcomeBannerText: '',
    searchLabel: 'Tra cứu vị trí chỗ ngồi & Thẻ đại biểu (nhập MSSV, Mã CB hoặc Họ tên)',
    searchPlaceholder: 'VD: 52.01.104.040, K189 hoặc Nguyễn Văn...',
    footerText: 'Hệ thống Quản lý Hoạt động Nhà trường — Trường ĐH Sư phạm TP.HCM',

    showEventMeta: true,
    showHeroStats: false,
    showDescription: true,
    showAgenda: false,
    agendaTitle: 'Chương trình Hội nghị',
    agendaItems: [
      { time: '07:30 – 08:00', title: 'Đón tiếp đại biểu & Check-in', detail: 'Quét thẻ NFC / mã QR tại bàn tiếp đón và ổn định chỗ ngồi' },
      { time: '08:00 – 08:30', title: 'Khai mạc Hội nghị', detail: 'Chào cờ, tuyên bố lý do, giới thiệu đại biểu' },
      { time: '08:30 – 11:30', title: 'Nội dung chính & Thảo luận', detail: 'Báo cáo, tham luận và bế mạc' },
    ],
    showNotice: false,
    noticeTitle: 'Lưu ý dành cho Đại biểu',
    noticeContent:
      '• Vui lòng có mặt trước giờ khai mạc 15 phút để check-in bằng thẻ hoặc mã QR trên Thẻ đại biểu Online.\n• Ngồi đúng khu vực và số ghế đã phân bổ trên sơ đồ Hội trường.\n• Trang phục lịch sự theo quy định của Ban Tổ chức.',
    showContact: false,
    contactTitle: 'Hỗ trợ từ Ban Tổ chức',
    contactInfo: 'Liên hệ bàn tiếp đón tại sảnh Hội trường nếu cần hỗ trợ tra cứu hoặc điều chỉnh chỗ ngồi.',
    showDocuments: false,
    documentsTitle: 'Tài liệu Hội nghị',
    documents: [],

    showOnlineCard: true,
    showOnlineCardPhoto: true,
    showSeatMap: true,
    allowDownloadPng: true,
    allowShareLink: true,
  };
}

export function resolvePortalDesign(
  settings?: Record<string, any> | null,
  layoutOverride?: string | null
): PortalDesignConfig {
  const fallbackPreset = layoutOverride || settings?.portalDesign?.presetId || settings?.themeLayout || 'HCMUE_NAVY';
  const base = getDefaultPortalDesign(fallbackPreset);
  const raw = settings?.portalDesign;
  if (!raw || typeof raw !== 'object') {
    if (layoutOverride) {
      return getDefaultPortalDesign(layoutOverride);
    }
    return base;
  }
  const activePreset = layoutOverride
    ? resolvePortalPreset(layoutOverride)
    : resolvePortalPreset(raw.presetId || base.presetId);
  const merged: PortalDesignConfig = {
    ...base,
    ...raw,
    presetId: activePreset.id,
    extraLogos: Array.isArray(raw.extraLogos)
      ? raw.extraLogos.filter((x: any) => typeof x === 'string' && x).slice(0, 3)
      : [],
    bgOverlayOpacity: Number.isFinite(Number(raw.bgOverlayOpacity))
      ? Math.max(0, Math.min(92, Number(raw.bgOverlayOpacity)))
      : base.bgOverlayOpacity,
    bgBlur: Number.isFinite(Number(raw.bgBlur)) ? Math.max(0, Math.min(12, Number(raw.bgBlur))) : base.bgBlur,
    logoSize: Number.isFinite(Number(raw.logoSize)) ? Math.max(32, Math.min(72, Number(raw.logoSize))) : base.logoSize,
    agendaItems: Array.isArray(raw.agendaItems)
      ? raw.agendaItems
          .filter((x: any) => x && typeof x === 'object')
          .map((x: any) => ({
            time: String(x.time || '').slice(0, 40),
            title: String(x.title || '').slice(0, 140),
            detail: x.detail ? String(x.detail).slice(0, 220) : '',
          }))
          .slice(0, 20)
      : base.agendaItems,
    documents: Array.isArray(raw.documents)
      ? raw.documents
          .filter((x: any) => x && typeof x === 'object' && x.url)
          .map((x: any) => ({
            label: String(x.label || x.url || '').slice(0, 120),
            url: String(x.url || '').slice(0, 500),
          }))
          .slice(0, 12)
      : [],
  };
  if (layoutOverride && !raw.useCustomColors) {
    merged.surfaceMode = activePreset.surfaceMode;
    merged.primaryColor = activePreset.primaryColor;
    merged.accentColor = activePreset.accentColor;
    merged.titleColor = activePreset.titleColor;
  }
  return merged;
}
