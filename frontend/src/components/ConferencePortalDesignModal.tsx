import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Armchair,
  CalendarDays,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  FileUp,
  Globe,
  ImagePlus,
  ListChecks,
  MapPin,
  Monitor,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import {
  BADGE_FONT_OPTIONS,
  BadgeFontFamily,
  getDefaultPortalDesign,
  PORTAL_PRESET_LIST,
  PortalDesignConfig,
  PortalHeroStyle,
  PortalLogoPosition,
  PortalPresetId,
  resolveBadgeDesign,
  resolvePortalDesign,
  resolvePortalPreset,
} from '../utils/conferenceTheme';
import { formatDateVN } from '../utils/format';

interface ConferencePortalDesignModalProps {
  conference: {
    id: string;
    code: string;
    name: string;
    description?: string | null;
    eventDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    location?: string | null;
    settings?: Record<string, any> | null;
    totalParticipants?: number;
    checkedInCount?: number;
  };
  onClose: () => void;
  onSaved?: () => void;
}

export default function ConferencePortalDesignModal({
  conference,
  onClose,
  onSaved,
}: ConferencePortalDesignModalProps) {
  const [tab, setTab] = useState<'THEME' | 'HEADER' | 'CONTENT' | 'FEATURES'>('THEME');
  const [portal, setPortal] = useState<PortalDesignConfig>(() => resolvePortalDesign(conference.settings));
  const [enableLookup, setEnableLookup] = useState<boolean>(
    conference.settings?.enablePublicSeatLookup !== false
  );
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewView, setPreviewView] = useState<'home' | 'result'>('home');
  const [saving, setSaving] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const preset = useMemo(() => resolvePortalPreset(portal.presetId), [portal.presetId]);
  const fontCss = BADGE_FONT_OPTIONS[portal.fontFamily]?.css || BADGE_FONT_OPTIONS.be_vietnam.css;
  const effectiveBgUrl = portal.customBgUrl || preset.bgImage || null;
  const effectivePrimary = portal.useCustomColors ? portal.primaryColor : preset.primaryColor;
  const effectiveAccent = portal.useCustomColors ? portal.accentColor : preset.accentColor;
  const effectiveTitle = portal.useCustomColors ? portal.titleColor : preset.titleColor;
  const isLight = portal.surfaceMode === 'light';

  const patchPortal = (patch: Partial<PortalDesignConfig>) => {
    setPortal((prev) => ({ ...prev, ...patch }));
  };

  const applyPreset = (id: PortalPresetId) => {
    const p = resolvePortalPreset(id);
    setPortal((prev) => ({
      ...prev,
      presetId: p.id,
      customBgUrl: null,
      useCustomColors: false,
      surfaceMode: p.surfaceMode,
      primaryColor: p.primaryColor,
      accentColor: p.accentColor,
      titleColor: p.titleColor,
      bgOverlayOpacity: p.defaultOverlay,
      showSchoolLogo: p.defaultShowSchoolLogo,
    }));
    toast.success(`Đã áp dụng giao diện "${p.shortName}"`);
  };

  const handleSyncFromBadge = () => {
    const badge = resolveBadgeDesign(conference.settings);
    const mappedPreset: PortalPresetId =
      badge.themeId === 'DOAN_2026'
        ? 'DOAN_2026'
        : badge.themeId === 'CEREMONIAL_GOLD'
        ? 'CEREMONIAL_GOLD'
        : 'HCMUE_NAVY';
    const presetMeta = resolvePortalPreset(mappedPreset);
    setPortal((prev) => ({
      ...prev,
      presetId: mappedPreset,
      customBgUrl: badge.customBgUrl || null,
      showSchoolLogo: badge.showLogo,
      extraLogos: [...(badge.extraLogos || [])].slice(0, 3),
      orgName: badge.orgName || prev.orgName,
      subtitle: badge.subtitle || prev.subtitle,
      fontFamily: badge.fontFamily,
      useCustomColors: badge.useCustomColors,
      primaryColor: badge.useCustomColors ? badge.primaryColor : presetMeta.primaryColor,
      accentColor: badge.useCustomColors ? badge.accentColor : presetMeta.accentColor,
      surfaceMode: presetMeta.surfaceMode,
      titleColor: presetMeta.titleColor,
    }));
    toast.success('Đã đồng bộ nền, logo & đơn vị từ mẫu Thẻ đại biểu');
  };

  const handleUploadBg = async (file: File) => {
    setUploadingBg(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const res = await api.post(`/conferences/${conference.id}/portal-background`, fd);
      const url = res.data?.portalBackgroundUrl || null;
      if (url) {
        patchPortal({ customBgUrl: url, bgOverlayOpacity: Math.max(25, portal.bgOverlayOpacity) });
        toast.success('Đã tải ảnh nền riêng cho Cổng tra cứu');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Không thể tải ảnh nền');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleRemoveBg = async () => {
    setUploadingBg(true);
    try {
      await api.delete(`/conferences/${conference.id}/portal-background`);
      patchPortal({ customBgUrl: null });
      toast.success('Đã xóa ảnh nền riêng');
    } catch (e: any) {
      toast.error(e?.message || 'Không thể xóa ảnh nền');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleUploadLogo = async (file: File) => {
    if ((portal.extraLogos || []).length >= 3) {
      toast.info('Tối đa 3 logo đơn vị/đối tác ngoài Logo Trường');
      return;
    }
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const res = await api.post(`/conferences/${conference.id}/portal-logo`, fd);
      const logoUrl = res.data?.logoUrl;
      if (logoUrl) {
        patchPortal({ extraLogos: [...(portal.extraLogos || []), logoUrl].slice(0, 3) });
        toast.success('Đã thêm logo lên Cổng tra cứu');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Không thể tải logo');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async (url: string) => {
    patchPortal({ extraLogos: (portal.extraLogos || []).filter((x) => x !== url) });
    try {
      await api.delete(`/conferences/${conference.id}/portal-logo?url=${encodeURIComponent(url)}`);
    } catch {
      // ignore if logo belongs to badgeDesign or already deleted
    }
  };

  const handleExportJson = () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), portalDesign: portal };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cong-hoi-nghi-${conference.code}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Đã xuất file cấu hình Cổng tra cứu (.json)');
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      const raw = parsed?.portalDesign && typeof parsed.portalDesign === 'object' ? parsed.portalDesign : parsed;
      if (!raw || typeof raw !== 'object') throw new Error('Invalid');
      setPortal(resolvePortalDesign({ portalDesign: raw }));
      toast.success('Đã nhập cấu hình Cổng tra cứu thành công');
    } catch {
      toast.error('File JSON cấu hình Cổng không hợp lệ');
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const nextThemeLayout =
        portal.presetId === 'DOAN_2026' || portal.presetId === 'CEREMONIAL_GOLD'
          ? portal.presetId
          : 'HCMUE_NAVY';
      const mergedSettings = {
        ...(conference.settings && typeof conference.settings === 'object' ? conference.settings : {}),
        enablePublicSeatLookup: enableLookup,
        themeLayout: nextThemeLayout,
        portalDesign: portal,
      };
      await api.patch(`/conferences/${conference.id}`, { settings: mergedSettings });
      toast.success('Đã lưu thiết kế Cổng Tra cứu riêng cho Hội nghị này');
      onSaved?.();
    } catch (e: any) {
      toast.error(e?.message || 'Không thể lưu cấu hình Cổng Tra cứu');
    } finally {
      setSaving(false);
    }
  };

  const portalUrl = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}`;

  const previewLogos = [
    ...(portal.showSchoolLogo ? ['/logo_hcmue.png'] : []),
    ...(portal.extraLogos || []),
  ];

  const updateAgendaItem = (idx: number, patch: Partial<{ time: string; title: string; detail: string }>) => {
    const next = portal.agendaItems.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    patchPortal({ agendaItems: next });
  };

  const updateDocItem = (idx: number, patch: Partial<{ label: string; url: string }>) => {
    const next = portal.documents.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    patchPortal({ documents: next });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[95vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs"
      >
        {/* Top Modal Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#0b67b3] dark:text-sky-400 shrink-0" />
              Studio Thiết kế Cổng Tra cứu &amp; Thẻ Online —{' '}
              <span className="truncate text-[#0b67b3] dark:text-sky-400">{conference.name}</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Thiết kế trang tra cứu riêng cho từng hội nghị: nền, đa logo, màu sắc, chương trình hội nghị, thông báo, tài liệu và thẻ điện tử.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5">
          {/* LEFT 6 COLS: 4 Config Tabs */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {[
                { key: 'THEME' as const, label: 'Giao diện & Nền', Icon: Palette },
                { key: 'HEADER' as const, label: 'Logo & Tiêu đề', Icon: Type },
                { key: 'CONTENT' as const, label: 'Chương trình', Icon: ListChecks },
                { key: 'FEATURES' as const, label: 'Thẻ & Quyền', Icon: Sliders },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg font-semibold transition ${
                    tab === key
                      ? 'bg-white dark:bg-slate-900 text-[#1e3a5f] dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: THEME & BACKGROUND */}
            {tab === 'THEME' && (
              <div key="portal-tab-theme" className="space-y-3.5 hcmue-tab-enter">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-200">Giao diện dựng sẵn (chọn riêng cho từng hội nghị)</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSyncFromBadge}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-[#0b67b3] dark:text-sky-300 font-semibold text-[11px]"
                    >
                      <RefreshCw className="h-3 w-3" /> Đồng bộ từ Thẻ in
                    </button>
                    <input
                      ref={jsonInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleImportJson(f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      <FileDown className="h-3 w-3" /> JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      <FileUp className="h-3 w-3" /> Nhập
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PORTAL_PRESET_LIST.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id)}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition ${
                        portal.presetId === p.id && !portal.customBgUrl
                          ? 'border-[#0b67b3] bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-[#0b67b3]'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="w-9 h-9 rounded-lg border border-slate-300 shrink-0 bg-cover bg-center"
                        style={p.bgImage ? { backgroundImage: `url(${p.bgImage})` } : { background: p.swatch }}
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{p.shortName}</div>
                        <div className="text-[10.5px] text-slate-500 truncate">{p.summary}</div>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Custom Background Image */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-800 dark:text-slate-200">Ảnh nền riêng cho Hội nghị này</div>
                      <div className="text-[11px] text-slate-500">
                        {portal.customBgUrl ? 'Đang dùng ảnh nền tải riêng (JPG/PNG/WEBP)' : 'Tải poster/backdrop riêng cho trang tra cứu (tối đa 50MB)'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={bgInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadBg(f);
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingBg}
                        onClick={() => bgInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1e3a5f] text-white font-semibold disabled:opacity-50"
                      >
                        <ImagePlus className="h-3.5 w-3.5" /> {uploadingBg ? 'Đang tải...' : 'Tải ảnh nền'}
                      </button>
                      {portal.customBgUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveBg()}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 text-rose-600 font-semibold"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Xóa
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">
                        Độ phủ lớp đọc chữ: {portal.bgOverlayOpacity}%
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={88}
                        value={portal.bgOverlayOpacity}
                        onChange={(e) => patchPortal({ bgOverlayOpacity: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Làm mờ ảnh nền: {portal.bgBlur}px</div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        value={portal.bgBlur}
                        onChange={(e) => patchPortal({ bgBlur: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                  </div>
                </div>

                {/* Layout Style, Surface Mode & Colors */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Bố cục phần đầu trang</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['centered', 'Cân giữa'],
                            ['banner_card', 'Thẻ Banner'],
                            ['minimal', 'Tối giản'],
                          ] as Array<[PortalHeroStyle, string]>
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => patchPortal({ heroStyle: k })}
                            className={`py-1.5 rounded-lg border font-semibold text-[11px] ${
                              portal.heroStyle === k ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Tông chữ nền trang</div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => patchPortal({ surfaceMode: 'dark' })}
                          className={`py-1.5 rounded-lg border font-semibold text-[11px] ${
                            portal.surfaceMode === 'dark' ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Chữ sáng (nền tối)
                        </button>
                        <button
                          type="button"
                          onClick={() => patchPortal({ surfaceMode: 'light' })}
                          className={`py-1.5 rounded-lg border font-semibold text-[11px] ${
                            portal.surfaceMode === 'light' ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Chữ đậm (nền sáng)
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={portal.useCustomColors}
                        onChange={(e) => patchPortal({ useCustomColors: e.target.checked })}
                      />
                      <span>Tự chọn màu chủ đạo riêng cho Cổng</span>
                    </label>
                    {portal.useCustomColors && (
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { key: 'primaryColor' as const, label: 'Màu nút / Chính' },
                          { key: 'accentColor' as const, label: 'Màu nhấn / Ghế' },
                          { key: 'titleColor' as const, label: 'Màu tiêu đề' },
                        ].map((c) => (
                          <label key={c.key} className="flex flex-col gap-1">
                            <span className="text-[11px] text-slate-500 font-semibold">{c.label}</span>
                            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-1">
                              <input
                                type="color"
                                value={portal[c.key]}
                                onChange={(e) => patchPortal({ [c.key]: e.target.value })}
                                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                              />
                              <span className="font-mono text-[10px] uppercase">{portal[c.key]}</span>
                            </div>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: LOGOS & HEADER TEXTS */}
            {tab === 'HEADER' && (
              <div key="portal-tab-header" className="space-y-3.5 hcmue-tab-enter">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Hàng Logo trên Cổng (Logo Trường + tối đa 3 logo đơn vị)
                    </span>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUploadLogo(f);
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo || (portal.extraLogos || []).length >= 3}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1e3a5f] text-white font-semibold disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" /> {uploadingLogo ? 'Đang tải...' : 'Thêm logo'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={portal.showSchoolLogo}
                        onChange={(e) => patchPortal({ showSchoolLogo: e.target.checked })}
                      />
                      <img src="/logo_hcmue.png" alt="HCMUE" className="w-5 h-5 object-contain" />
                      <span className="font-semibold">Logo Trường HCMUE</span>
                    </label>
                    {(portal.extraLogos || []).map((u, idx) => (
                      <div
                        key={`${u}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900"
                      >
                        <img src={u} alt={`Logo ${idx + 1}`} className="w-6 h-6 object-contain" />
                        <button
                          type="button"
                          onClick={() => void handleRemoveLogo(u)}
                          className="text-rose-500 hover:text-rose-700 p-0.5"
                          title="Xóa logo"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Cỡ logo: {portal.logoSize}px</div>
                      <input
                        type="range"
                        min={32}
                        max={72}
                        value={portal.logoSize}
                        onChange={(e) => patchPortal({ logoSize: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Vị trí logo</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['center_top', 'Giữa'],
                            ['top_left', 'Góc trái'],
                            ['split', 'Trải đều'],
                          ] as Array<[PortalLogoPosition, string]>
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => patchPortal({ logoPosition: k })}
                            className={`py-1 rounded-lg border font-semibold ${
                              portal.logoPosition === k ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Đơn vị tổ chức (nhãn phía trên tiêu đề)</label>
                    <input
                      value={portal.orgName}
                      onChange={(e) => patchPortal({ orgName: e.target.value })}
                      placeholder="TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Tiêu đề phụ / Nhiệm kỳ / Năm học</label>
                    <input
                      value={portal.subtitle}
                      onChange={(e) => patchPortal({ subtitle: e.target.value })}
                      placeholder="VD: NHIỆM KỲ 2026 – 2027"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Kiểu chữ (Font)</label>
                    <select
                      value={portal.fontFamily}
                      onChange={(e) => patchPortal({ fontFamily: e.target.value as BadgeFontFamily })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    >
                      {(Object.keys(BADGE_FONT_OPTIONS) as BadgeFontFamily[]).map((fk) => (
                        <option key={fk} value={fk}>
                          {BADGE_FONT_OPTIONS[fk].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Lời chào / Thông điệp nổi bật dưới tiêu đề</label>
                    <input
                      value={portal.welcomeBannerText}
                      onChange={(e) => patchPortal({ welcomeBannerText: e.target.value })}
                      placeholder="VD: Kính mời Quý Đại biểu tra cứu số ghế và lưu Thẻ đại biểu điện tử..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">Tiêu đề khung tìm kiếm</label>
                    <input
                      value={portal.searchLabel}
                      onChange={(e) => patchPortal({ searchLabel: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Gợi ý ô nhập tra cứu</label>
                    <input
                      value={portal.searchPlaceholder}
                      onChange={(e) => patchPortal({ searchPlaceholder: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Dòng chân trang (Footer)</label>
                    <input
                      value={portal.footerText}
                      onChange={(e) => patchPortal({ footerText: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: AGENDA, NOTICE, DOCUMENTS & CONTACT */}
            {tab === 'CONTENT' && (
              <div key="portal-tab-content" className="space-y-3 hcmue-tab-enter">
                {/* 1. Agenda */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={portal.showAgenda}
                        onChange={(e) => patchPortal({ showAgenda: e.target.checked })}
                      />
                      <span>Hiển thị Chương trình / Lịch trình Hội nghị</span>
                    </label>
                    {portal.showAgenda && (
                      <button
                        type="button"
                        onClick={() =>
                          patchPortal({
                            agendaItems: [...portal.agendaItems, { time: '09:00 – 10:00', title: 'Nội dung mới', detail: '' }],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1e3a5f] text-white font-semibold"
                      >
                        <Plus className="h-3 w-3" /> Thêm mốc giờ
                      </button>
                    )}
                  </div>
                  {portal.showAgenda && (
                    <div className="space-y-2 pt-1">
                      <input
                        value={portal.agendaTitle}
                        onChange={(e) => patchPortal({ agendaTitle: e.target.value })}
                        placeholder="Tiêu đề mục (VD: Chương trình Hội nghị)"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                      />
                      {portal.agendaItems.map((item, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-start bg-slate-50 dark:bg-slate-800/50 p-2 rounded-lg">
                          <input
                            value={item.time}
                            onChange={(e) => updateAgendaItem(idx, { time: e.target.value })}
                            placeholder="07:30 – 08:00"
                            className="col-span-4 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px]"
                          />
                          <input
                            value={item.title}
                            onChange={(e) => updateAgendaItem(idx, { title: e.target.value })}
                            placeholder="Nội dung chính..."
                            className="col-span-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              patchPortal({ agendaItems: portal.agendaItems.filter((_, i) => i !== idx) })
                            }
                            className="col-span-1 p-1 text-rose-500 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <input
                            value={item.detail || ''}
                            onChange={(e) => updateAgendaItem(idx, { detail: e.target.value })}
                            placeholder="Mô tả chi tiết / báo cáo viên (tùy chọn)..."
                            className="col-span-12 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Notice / Guidelines */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={portal.showNotice}
                      onChange={(e) => patchPortal({ showNotice: e.target.checked })}
                    />
                    <span>Hiển thị Lưu ý / Quy định đại biểu (trang phục, Wi-Fi, check-in)</span>
                  </label>
                  {portal.showNotice && (
                    <div className="space-y-1.5">
                      <input
                        value={portal.noticeTitle}
                        onChange={(e) => patchPortal({ noticeTitle: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                      />
                      <textarea
                        rows={3}
                        value={portal.noticeContent}
                        onChange={(e) => patchPortal({ noticeContent: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                  )}
                </div>

                {/* 3. Documents */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={portal.showDocuments}
                        onChange={(e) => patchPortal({ showDocuments: e.target.checked })}
                      />
                      <span>Hiển thị Tài liệu Hội nghị (link Văn kiện / Slide / Biểu mẫu)</span>
                    </label>
                    {portal.showDocuments && (
                      <button
                        type="button"
                        onClick={() =>
                          patchPortal({
                            documents: [...portal.documents, { label: 'Văn kiện Hội nghị (PDF)', url: 'https://' }],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1e3a5f] text-white font-semibold"
                      >
                        <Plus className="h-3 w-3" /> Thêm tài liệu
                      </button>
                    )}
                  </div>
                  {portal.showDocuments && (
                    <div className="space-y-1.5">
                      <input
                        value={portal.documentsTitle}
                        onChange={(e) => patchPortal({ documentsTitle: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                      />
                      {portal.documents.map((doc, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                          <input
                            value={doc.label}
                            onChange={(e) => updateDocItem(idx, { label: e.target.value })}
                            placeholder="Tên tài liệu..."
                            className="col-span-5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                          />
                          <input
                            value={doc.url}
                            onChange={(e) => updateDocItem(idx, { url: e.target.value })}
                            placeholder="https://drive.google.com/..."
                            className="col-span-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              patchPortal({ documents: portal.documents.filter((_, i) => i !== idx) })
                            }
                            className="col-span-1 p-1 text-rose-500 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. BTC Contact */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={portal.showContact}
                      onChange={(e) => patchPortal({ showContact: e.target.checked })}
                    />
                    <span>Hiển thị Thông tin hỗ trợ / Hotline Ban Tổ chức</span>
                  </label>
                  {portal.showContact && (
                    <div className="space-y-1.5">
                      <input
                        value={portal.contactTitle}
                        onChange={(e) => patchPortal({ contactTitle: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                      />
                      <textarea
                        rows={2}
                        value={portal.contactInfo}
                        onChange={(e) => patchPortal({ contactInfo: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: ONLINE CARD & PORTAL PERMISSIONS */}
            {tab === 'FEATURES' && (
              <div key="portal-tab-features" className="space-y-3 hcmue-tab-enter">
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableLookup}
                      onChange={(e) => setEnableLookup(e.target.checked)}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-bold text-emerald-900 dark:text-emerald-200">
                        Bật Cổng Tra cứu công khai cho Hội nghị này
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Nếu tắt, đại biểu truy cập link công khai sẽ thấy thông báo cổng đang đóng.
                      </div>
                    </div>
                  </label>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <div className="font-bold text-slate-800 dark:text-slate-200">Thành phần hiển thị trên trang chủ Cổng</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { key: 'showEventMeta' as const, label: 'Hiển thị Ngày, Giờ & Địa điểm' },
                      { key: 'showDescription' as const, label: 'Hiển thị Mô tả Hội nghị' },
                      { key: 'showHeroStats' as const, label: 'Hiển thị thống kê tổng đại biểu / check-in' },
                    ].map((opt) => (
                      <label key={opt.key} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={portal[opt.key]}
                          onChange={(e) => patchPortal({ [opt.key]: e.target.checked })}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <div className="font-bold text-slate-800 dark:text-slate-200">Hiển thị kết quả khi Đại biểu tra cứu</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { key: 'showOnlineCard' as const, label: 'Hiện Thẻ Đại biểu điện tử (kèm QR)' },
                      { key: 'showOnlineCardPhoto' as const, label: 'Hiện Ảnh chân dung trên Thẻ Online' },
                      { key: 'showSeatMap' as const, label: 'Hiện Sơ đồ Hội trường đánh dấu ghế' },
                      { key: 'allowDownloadPng' as const, label: 'Cho phép tải ảnh Thẻ PNG (300 DPI)' },
                      { key: 'allowShareLink' as const, label: 'Cho phép sao chép link thẻ cá nhân' },
                    ].map((opt) => (
                      <label key={opt.key} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={portal[opt.key]}
                          onChange={(e) => patchPortal({ [opt.key]: e.target.checked })}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT 6 COLS: Live Interactive Portal Preview (Desktop / Mobile + Home / Result) */}
          <div className="lg:col-span-6 rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-3.5 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewView('home')}
                  className={`px-2 py-1 rounded-md font-bold ${
                    previewView === 'home' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Trang tra cứu
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewView('result')}
                  className={`px-2 py-1 rounded-md font-bold ${
                    previewView === 'result' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Thẻ sau tra cứu
                </button>
              </div>
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold ${
                    previewDevice === 'desktop' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Monitor className="h-3 w-3" /> Máy tính
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold ${
                    previewDevice === 'mobile' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Smartphone className="h-3 w-3" /> Điện thoại
                </button>
              </div>
            </div>

            {/* Simulated Browser Stage */}
            <div className="flex-1 flex justify-center overflow-y-auto py-1">
              <div
                style={{ fontFamily: fontCss }}
                className={`relative rounded-2xl border-2 border-slate-300 dark:border-slate-700 overflow-hidden shadow-xl transition-all duration-200 ${
                  previewDevice === 'mobile' ? 'w-[300px] min-h-[500px]' : 'w-full min-h-[460px]'
                }`}
              >
                {/* Background layer */}
                <div
                  className="absolute inset-0 bg-cover bg-center"
                  style={
                    effectiveBgUrl
                      ? {
                          backgroundImage: `url(${effectiveBgUrl})`,
                          filter: portal.bgBlur ? `blur(${portal.bgBlur}px)` : undefined,
                          transform: portal.bgBlur ? 'scale(1.06)' : undefined,
                        }
                      : { background: preset.cssBackground }
                  }
                />
                {/* Veil overlay */}
                {portal.bgOverlayOpacity > 0 && (
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundColor: isLight
                        ? `rgba(255,255,255,${portal.bgOverlayOpacity / 100})`
                        : `rgba(5,12,28,${portal.bgOverlayOpacity / 100})`,
                    }}
                  />
                )}

                {/* Content inside preview */}
                <div className="relative z-10 p-4 space-y-3 h-full flex flex-col justify-between">
                  <div className="space-y-3">
                    {/* Hero */}
                    <div
                      className={`${
                        portal.heroStyle === 'banner_card'
                          ? 'rounded-xl bg-white/92 backdrop-blur-xs p-3.5 shadow-md text-slate-900'
                          : isLight
                          ? 'text-slate-900'
                          : 'text-white'
                      } ${portal.heroStyle === 'minimal' ? 'text-left' : 'text-center'} space-y-1.5`}
                    >
                      {previewLogos.length > 0 && (
                        <div
                          className={`flex items-center gap-2 mb-1.5 ${
                            portal.logoPosition === 'top_left'
                              ? 'justify-start'
                              : portal.logoPosition === 'split'
                              ? 'justify-between'
                              : 'justify-center'
                          }`}
                        >
                          {previewLogos.map((u, idx) => (
                            <img
                              key={`${u}-${idx}`}
                              src={u}
                              alt="Logo"
                              style={{
                                width: `${Math.round(portal.logoSize * 0.72)}px`,
                                height: `${Math.round(portal.logoSize * 0.72)}px`,
                              }}
                              className="object-contain rounded-lg bg-white/95 p-1 shadow-xs"
                            />
                          ))}
                        </div>
                      )}
                      {portal.orgName && (
                        <div
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                            portal.heroStyle === 'banner_card' || isLight
                              ? 'bg-white/90 border border-slate-200'
                              : 'bg-white/15 border border-white/20 text-white'
                          }`}
                          style={portal.heroStyle === 'banner_card' || isLight ? { color: effectivePrimary } : undefined}
                        >
                          <Sparkles className="w-2.5 h-2.5" style={{ color: effectiveAccent }} />
                          {portal.orgName}
                        </div>
                      )}
                      <div
                        className="font-black text-base leading-snug"
                        style={{ color: portal.heroStyle === 'banner_card' ? effectivePrimary : effectiveTitle }}
                      >
                        {conference.name}
                      </div>
                      {portal.subtitle && (
                        <div className="text-[10.5px] font-bold opacity-90">{portal.subtitle}</div>
                      )}
                      {portal.showEventMeta && (
                        <div className="flex flex-wrap items-center justify-center gap-2 text-[9.5px] font-semibold opacity-90">
                          {conference.eventDate && (
                            <span className="inline-flex items-center gap-0.5">
                              <CalendarDays className="w-3 h-3" /> {formatDateVN(conference.eventDate)}
                            </span>
                          )}
                          {conference.startTime && (
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="w-3 h-3" /> {conference.startTime}
                            </span>
                          )}
                          {conference.location && (
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="w-3 h-3" /> {conference.location}
                            </span>
                          )}
                        </div>
                      )}
                      {portal.welcomeBannerText && (
                        <div className="text-[10px] opacity-85 pt-0.5">{portal.welcomeBannerText}</div>
                      )}
                      {portal.showHeroStats && (
                        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/15 text-[9.5px] font-bold">
                          <span>Tổng đại biểu: {conference.totalParticipants ?? 0}</span>
                          <span>•</span>
                          <span>Đã check-in: {conference.checkedInCount ?? 0}</span>
                        </div>
                      )}
                    </div>

                    {/* Search Bar Preview */}
                    <div className="rounded-xl bg-white/95 p-3 shadow-lg border border-slate-200/80 space-y-1.5 text-slate-900">
                      <div className="text-[10px] font-bold text-slate-700">{portal.searchLabel}</div>
                      <div className="flex gap-1.5">
                        <div className="flex-1 flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[10px] text-slate-400">
                          <Search className="w-3 h-3 shrink-0" />
                          <span className="truncate">{portal.searchPlaceholder}</span>
                        </div>
                        <span
                          className="px-3 py-1.5 rounded-lg text-[10px] font-bold text-white shrink-0"
                          style={{ backgroundColor: effectivePrimary }}
                        >
                          Tra cứu
                        </span>
                      </div>
                    </div>

                    {/* Preview Switch: Home Content Modules vs Result Online Card */}
                    {previewView === 'home' ? (
                      <div key="pv-home" className="space-y-2 text-slate-900 hcmue-tab-enter">
                        {portal.showAgenda && portal.agendaItems.length > 0 && (
                          <div className="rounded-xl bg-white/94 p-2.5 border border-slate-200/80 space-y-1.5">
                            <div className="text-[10.5px] font-bold flex items-center gap-1" style={{ color: effectivePrimary }}>
                              <Clock className="w-3 h-3" /> {portal.agendaTitle}
                            </div>
                            <div className="space-y-1">
                              {portal.agendaItems.slice(0, 3).map((it, i) => (
                                <div key={i} className="flex gap-2 text-[9.5px]">
                                  <span className="font-mono font-bold shrink-0" style={{ color: effectiveAccent }}>
                                    {it.time}
                                  </span>
                                  <span className="font-semibold text-slate-800 truncate">{it.title}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {portal.showNotice && portal.noticeContent && (
                          <div className="rounded-xl bg-white/94 p-2.5 border border-slate-200/80 space-y-1">
                            <div className="text-[10.5px] font-bold" style={{ color: effectivePrimary }}>
                              {portal.noticeTitle}
                            </div>
                            <div className="text-[9.5px] text-slate-600 line-clamp-3 whitespace-pre-line">
                              {portal.noticeContent}
                            </div>
                          </div>
                        )}
                        {portal.showDocuments && portal.documents.length > 0 && (
                          <div className="rounded-xl bg-white/94 p-2.5 border border-slate-200/80 space-y-1">
                            <div className="text-[10.5px] font-bold flex items-center gap-1" style={{ color: effectivePrimary }}>
                              <FileText className="w-3 h-3" /> {portal.documentsTitle}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {portal.documents.slice(0, 3).map((d, i) => (
                                <span key={i} className="px-2 py-0.5 rounded bg-sky-50 text-[#0b67b3] text-[9.5px] font-semibold">
                                  {d.label}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {portal.showContact && portal.contactInfo && (
                          <div className="rounded-xl bg-white/94 p-2.5 border border-slate-200/80 text-[9.5px] text-slate-600 flex items-start gap-1.5">
                            <Phone className="w-3 h-3 mt-0.5 shrink-0" style={{ color: effectiveAccent }} />
                            <div>
                              <span className="font-bold text-slate-800">{portal.contactTitle}: </span>
                              {portal.contactInfo}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        key="pv-result"
                        className="rounded-xl bg-white/95 border-2 shadow-md overflow-hidden text-slate-900 hcmue-tab-enter"
                        style={{ borderColor: effectiveAccent }}
                      >
                        <div
                          className="px-3 py-2.5 text-white flex items-center justify-between gap-2"
                          style={{
                            background: portal.useCustomColors
                              ? `linear-gradient(120deg, ${effectivePrimary}, ${effectiveAccent})`
                              : preset.cardHeaderBg,
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {previewLogos[0] && (
                              <img src={previewLogos[0]} alt="Logo" className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-[8.5px] font-bold uppercase opacity-90">Đại biểu chính thức</div>
                              <div className="text-xs font-black truncate">Nguyễn Văn Mẫu</div>
                              <div className="text-[9.5px] opacity-85 truncate">Khoa Công nghệ Thông tin</div>
                            </div>
                          </div>
                          <span className="font-mono text-[10px] font-bold">K001</span>
                        </div>
                        <div className="p-2.5 space-y-2">
                          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 flex items-center justify-between">
                            <div>
                              <div className="text-[9px] font-bold uppercase flex items-center gap-1" style={{ color: effectivePrimary }}>
                                <Armchair className="w-3 h-3" /> Vị trí chỗ ngồi
                              </div>
                              <div className="text-[9.5px] text-slate-500">Khu A · Hàng 1</div>
                            </div>
                            <span
                              className="font-mono text-base font-black px-2.5 py-1 rounded-lg text-amber-300"
                              style={{ backgroundColor: effectivePrimary }}
                            >
                              A01
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {portal.allowDownloadPng && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[9.5px] font-bold text-white"
                                style={{ backgroundColor: effectiveAccent }}
                              >
                                <Download className="w-3 h-3" /> Lưu Thẻ PNG
                              </span>
                            )}
                            {portal.allowShareLink && (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 text-[9.5px] font-bold text-slate-700">
                                <Copy className="w-3 h-3" /> Chép link
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {portal.footerText && (
                    <div className={`text-center text-[9px] pt-2 opacity-80 ${isLight ? 'text-slate-700' : 'text-white'}`}>
                      {portal.footerText}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setPortal(getDefaultPortalDesign(portal.presetId))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Đặt lại mặc định
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(portalUrl);
                toast.success('Đã sao chép đường dẫn Cổng Tra cứu');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5" /> Chép link
            </button>
            <a
              href={portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-[#0b67b3] dark:text-sky-300 font-semibold hover:bg-sky-100"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Xem trang thật
            </a>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Đang lưu...' : 'Lưu giao diện Cổng'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
