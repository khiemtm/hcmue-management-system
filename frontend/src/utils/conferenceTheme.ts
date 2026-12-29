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
