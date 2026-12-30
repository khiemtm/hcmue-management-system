import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Armchair,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  Phone,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import {
  buildHallBPreset,
  DELEGATE_ROLE_META,
  describeSeatLocation,
  expandRowSlots,
  getDefaultSeatMapForLocation,
  isHallBLocation,
  isStaffType,
  isValidSeatMapConfig,
  normalizeDelegateRole,
  normalizeSeatCode,
  SeatMapConfig,
} from '../utils/conferenceHall';
import {
  BADGE_FONT_OPTIONS,
  resolveBadgeDesign,
  resolveConferenceTheme,
  resolvePortalDesign,
  resolvePortalPreset,
} from '../utils/conferenceTheme';
import { exportBadgeCardPng } from '../utils/badgeExport';
import { formatDateVN } from '../utils/format';

interface LookupResult {
  id: string;
  personCode: string;
  fullName: string;
  department: string | null;
  position: string | null;
  photoUrl?: string | null;
  personType: string;
  delegateRole: string;
  seatCode: string | null;
  checkedIn: boolean;
}

export default function ConferenceSeatLookupPage() {
  const { code = '' } = useParams();
  const [searchParams] = useSearchParams();
  const initialQuery = (searchParams.get('q') || '').trim();
  const layoutOverride = searchParams.get('layout');

  const [conference, setConference] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<LookupResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<LookupResult | null>(null);
  const [selectedPhotoOk, setSelectedPhotoOk] = useState(true);
  const [delegateQr, setDelegateQr] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState<'front' | 'back' | null>(null);

  const mySeatRef = useRef<HTMLSpanElement | null>(null);

  const runSearch = useCallback(
    async (rawQ: string) => {
      const q = rawQ.trim();
      if (q.length < 2) return;
      setSearching(true);
      setSearched(true);
      try {
        const res = await api.get(
          `/conferences/public/lookup/${encodeURIComponent(code)}/search?q=${encodeURIComponent(q)}`
        );
        const list: LookupResult[] = res.data?.results || [];
        setResults(list);
        setSelected(list.length === 1 ? list[0] : null);
      } catch (err: any) {
        setResults([]);
        setSelected(null);
        setError(err?.message || 'Không thể tra cứu lúc này');
      } finally {
        setSearching(false);
      }
    },
    [code]
  );

  useEffect(() => {
    if (!code) return;
    setLoading(true);
    setError(null);
    api
      .get(`/conferences/public/lookup/${encodeURIComponent(code)}`)
      .then((res) => {
        setConference(res.data);
        if (initialQuery.length >= 2) {
          void runSearch(initialQuery);
        }
      })
      .catch((e: any) => setError(e?.message || 'Không tìm thấy Hội nghị'))
      .finally(() => setLoading(false));
  }, [code, initialQuery, runSearch]);

  useEffect(() => {
    setSelectedPhotoOk(true);
    if (!selected?.personCode) {
      setDelegateQr('');
      return;
    }
    QRCode.toDataURL(selected.personCode, { width: 220, margin: 1 })
      .then(setDelegateQr)
      .catch(() => setDelegateQr(''));
  }, [selected?.personCode, selected?.id]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searching) return;
    await runSearch(query);
  };

  const portal = useMemo(
    () => resolvePortalDesign(conference?.settings, layoutOverride),
    [conference?.settings, layoutOverride]
  );
  const preset = useMemo(() => resolvePortalPreset(portal.presetId), [portal.presetId]);
  const badgeDesign = useMemo(() => resolveBadgeDesign(conference?.settings), [conference?.settings]);

  const hallConfig: SeatMapConfig | null = useMemo(() => {
    const raw = conference?.seatMapConfig;
    const isSavedHallB =
      isValidSeatMapConfig(raw) &&
      raw.sections.some((s) => s.id === 'hall-b-ground' || s.id === 'hall-b-balcony');
    if (isSavedHallB || isHallBLocation(conference?.location)) {
      return buildHallBPreset(conference?.settings?.stageLabel || 'SÂN KHẤU — HỘI TRƯỜNG B');
    }
    if (isValidSeatMapConfig(raw)) {
      return raw as SeatMapConfig;
    }
    return getDefaultSeatMapForLocation(conference?.location, conference?.settings?.stageLabel);
  }, [conference?.seatMapConfig, conference?.location, conference?.settings?.stageLabel]);

  const activeSeatCode = normalizeSeatCode(selected?.seatCode);
  const seatLocation = useMemo(
    () => describeSeatLocation(activeSeatCode, hallConfig),
    [activeSeatCode, hallConfig]
  );

  useEffect(() => {
    if (!activeSeatCode || !mySeatRef.current) return;
    const t = window.setTimeout(() => {
      mySeatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }, 180);
    return () => window.clearTimeout(t);
  }, [activeSeatCode, selected?.id]);

  const downloadOnlineCardPng = async (side: 'front' | 'back' = 'front') => {
    if (!selected || !conference || downloadingCard) return;
    setDownloadingCard(side);
    try {
      const effectiveDesign = layoutOverride
        ? { ...badgeDesign, themeId: resolveConferenceTheme(layoutOverride).id }
        : badgeDesign;
      await exportBadgeCardPng(
        conference,
        {
          personCode: selected.personCode,
          fullName: selected.fullName,
          department: selected.department,
          position: selected.position,
          photoUrl: selected.photoUrl || null,
          personType: selected.personType,
          delegateRole: selected.delegateRole,
          seatCode: selected.seatCode,
        },
        effectiveDesign,
        side
      );
    } finally {
      setDownloadingCard(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-500">
        Đang tải thông tin Hội nghị…
      </div>
    );
  }

  if (error || !conference) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-2 shadow-sm">
          <div className="text-base font-bold text-slate-900">Không thể truy cập trang tra cứu</div>
          <p className="text-xs text-slate-500">
            {error || 'Hội nghị không tồn tại hoặc đã đóng tra cứu công khai.'}
          </p>
        </div>
      </div>
    );
  }

  const fontCss = BADGE_FONT_OPTIONS[portal.fontFamily]?.css || BADGE_FONT_OPTIONS.be_vietnam.css;
  const effectiveBgUrl = portal.customBgUrl || preset.bgImage || null;
  const effectivePrimary = portal.useCustomColors ? portal.primaryColor : preset.primaryColor;
  const effectiveAccent = portal.useCustomColors ? portal.accentColor : preset.accentColor;
  const effectiveTitle = portal.useCustomColors ? portal.titleColor : preset.titleColor;
  const isLight = portal.surfaceMode === 'light';
  const cardHeaderBg = portal.useCustomColors
    ? `linear-gradient(125deg, ${effectivePrimary} 0%, ${effectiveAccent} 100%)`
    : preset.cardHeaderBg;

  const headerLogos = [
    ...(portal.showSchoolLogo ? ['/logo_hcmue.png'] : []),
    ...(portal.extraLogos || []),
  ];

  const hasContentModules =
    (portal.showAgenda && portal.agendaItems.length > 0) ||
    (portal.showNotice && Boolean(portal.noticeContent.trim())) ||
    (portal.showDocuments && portal.documents.length > 0) ||
    (portal.showContact && Boolean(portal.contactInfo.trim()));

  const publicStats = conference.publicStats as
    | { totalParticipants: number; checkedInCount: number; assignedSeatsCount: number }
    | undefined;

  return (
    <div style={{ fontFamily: fontCss }} className="min-h-screen relative flex flex-col overflow-x-hidden">
      {/* Full-Bleed Per-Conference Background Layer */}
      <div
        className="fixed inset-0 bg-cover bg-center -z-20"
        style={
          effectiveBgUrl
            ? {
                backgroundImage: `url(${effectiveBgUrl})`,
                backgroundColor: isLight ? '#f8fafc' : '#0b1529',
                filter: portal.bgBlur ? `blur(${portal.bgBlur}px)` : undefined,
                transform: portal.bgBlur ? 'scale(1.05)' : undefined,
              }
            : { background: preset.cssBackground }
        }
      />

      {/* Readability Veil */}
      {portal.bgOverlayOpacity > 0 && (
        <div
          className="pointer-events-none fixed inset-0 -z-10"
          style={{
            backgroundColor: isLight
              ? `rgba(255,255,255,${portal.bgOverlayOpacity / 100})`
              : `rgba(5,12,28,${portal.bgOverlayOpacity / 100})`,
          }}
        />
      )}

      {/* Main Content Wrapper */}
      <div className="relative z-10 flex-1 flex flex-col justify-between pb-10">
        <div>
          {/* Hero Header (3 Customizable Layouts: centered | banner_card | minimal) */}
          <header className="px-3 sm:px-5 pt-7 sm:pt-9 pb-5 max-w-4xl mx-auto hcmue-page-enter">
            <div
              className={`${
                portal.heroStyle === 'banner_card'
                  ? 'rounded-2xl bg-white/94 backdrop-blur-sm border border-white/80 shadow-xl px-5 py-6 text-slate-900'
                  : isLight
                  ? 'text-slate-900'
                  : 'text-white'
              } ${portal.heroStyle === 'minimal' ? 'text-left' : 'text-center'} space-y-2.5`}
            >
              {/* Multi-Logo Row */}
              {headerLogos.length > 0 && (
                <div
                  className={`flex flex-wrap items-center gap-3 pb-1 ${
                    portal.logoPosition === 'top_left'
                      ? 'justify-start'
                      : portal.logoPosition === 'split'
                      ? 'justify-between'
                      : portal.heroStyle === 'minimal'
                      ? 'justify-start'
                      : 'justify-center'
                  }`}
                >
                  {headerLogos.map((u, idx) => (
                    <div
                      key={`${u}-${idx}`}
                      className="rounded-xl bg-white/95 p-1.5 shadow-sm border border-slate-200/70 flex items-center justify-center"
                      style={{ width: `${portal.logoSize + 12}px`, height: `${portal.logoSize + 12}px` }}
                    >
                      <img src={u} alt={`Logo ${idx + 1}`} className="w-full h-full object-contain" />
                    </div>
                  ))}
                </div>
              )}

              {/* Organization Pill */}
              {portal.orgName && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase ${
                    portal.heroStyle === 'banner_card' || isLight
                      ? 'bg-white/90 border border-slate-200 shadow-xs'
                      : 'bg-white/12 border border-white/25 text-white'
                  }`}
                  style={
                    portal.heroStyle === 'banner_card' || isLight ? { color: effectivePrimary } : undefined
                  }
                >
                  <Sparkles
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: portal.heroStyle === 'banner_card' || isLight ? effectiveAccent : '#fde047' }}
                  />
                  {portal.orgName}
                </div>
              )}

              {/* Conference Title */}
              <h1
                className="text-xl sm:text-3xl font-black tracking-tight leading-snug"
                style={{
                  color: portal.heroStyle === 'banner_card' ? effectivePrimary : effectiveTitle,
                  ...(isLight && portal.heroStyle !== 'banner_card'
                    ? { textShadow: '0 1px 0 rgba(255,255,255,0.85)' }
                    : {}),
                }}
              >
                {conference.name}
              </h1>

              {/* Subtitle / Term */}
              {portal.subtitle && (
                <div
                  className={`text-xs sm:text-sm font-bold tracking-wide uppercase ${
                    portal.heroStyle === 'banner_card' || isLight ? 'text-slate-700' : 'text-sky-100'
                  }`}
                >
                  {portal.subtitle}
                </div>
              )}

              {/* Date / Time / Venue Meta */}
              {portal.showEventMeta && (
                <div
                  className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold ${
                    portal.heroStyle === 'minimal' ? 'justify-start' : 'justify-center'
                  } ${
                    portal.heroStyle === 'banner_card' || isLight ? 'text-slate-700' : 'text-sky-100/95'
                  }`}
                >
                  {conference.eventDate && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 shrink-0" /> {formatDateVN(conference.eventDate)}
                    </span>
                  )}
                  {conference.startTime && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" /> {conference.startTime}
                      {conference.endTime ? ` – ${conference.endTime}` : ''}
                    </span>
                  )}
                  {conference.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" /> {conference.location}
                    </span>
                  )}
                </div>
              )}

              {/* Welcome Greeting / Description */}
              {portal.welcomeBannerText && (
                <p
                  className={`text-xs sm:text-sm max-w-2xl leading-relaxed ${
                    portal.heroStyle === 'minimal' ? '' : 'mx-auto'
                  } ${portal.heroStyle === 'banner_card' || isLight ? 'text-slate-600' : 'text-white/85'}`}
                >
                  {portal.welcomeBannerText}
                </p>
              )}
              {portal.showDescription && conference.description && (
                <p
                  className={`text-xs max-w-2xl leading-relaxed ${
                    portal.heroStyle === 'minimal' ? '' : 'mx-auto'
                  } ${portal.heroStyle === 'banner_card' || isLight ? 'text-slate-500' : 'text-white/75'}`}
                >
                  {conference.description}
                </p>
              )}

              {/* Optional Live Public Attendance Stats */}
              {portal.showHeroStats && publicStats && (
                <div
                  className={`inline-flex flex-wrap items-center gap-3 px-3.5 py-1.5 rounded-full text-xs font-bold ${
                    portal.heroStyle === 'banner_card' || isLight
                      ? 'bg-slate-100 text-slate-800 border border-slate-200'
                      : 'bg-white/12 text-white border border-white/20'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    Tổng đại biểu: {publicStats.totalParticipants.toLocaleString('vi-VN')}
                  </span>
                  <span className="opacity-40">•</span>
                  <span className="inline-flex items-center gap-1 text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đã check-in: {publicStats.checkedInCount.toLocaleString('vi-VN')}
                  </span>
                </div>
              )}
            </div>
          </header>

          {/* Main Lookup & Content Modules */}
          <main className="max-w-5xl mx-auto px-3 sm:px-5 space-y-5">
            {/* Search Box */}
            <form
              onSubmit={handleSearch}
              className="max-w-2xl mx-auto rounded-2xl bg-white/95 backdrop-blur-sm shadow-xl border border-slate-200/90 p-4 sm:p-5 space-y-3"
            >
              <label className="block text-xs sm:text-sm font-bold text-slate-800">
                {portal.searchLabel || 'Tra cứu vị trí chỗ ngồi & Thẻ đại biểu'}
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={portal.searchPlaceholder || 'VD: 52.01.104.040, K189 hoặc Nguyễn Văn...'}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-base sm:text-sm text-slate-900 outline-none focus:border-sky-600 focus:bg-white transition"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || query.trim().length < 2}
                  className="w-full sm:w-auto rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50 shrink-0 shadow-sm transition hover:brightness-110"
                  style={{ backgroundColor: effectivePrimary }}
                >
                  {searching ? 'Đang tìm...' : 'Tra cứu'}
                </button>
              </div>
            </form>

            {/* Empty Search Feedback */}
            {searched && !searching && results.length === 0 && (
              <div className="max-w-2xl mx-auto rounded-2xl bg-white/95 border border-slate-200 p-5 text-center text-xs text-slate-600 shadow-md">
                Không tìm thấy đại biểu khớp với &quot;<strong>{query}</strong>&quot;. Vui lòng kiểm tra lại MSSV / Mã CB hoặc liên hệ bàn tiếp đón.
              </div>
            )}

            {/* Multiple Matches Picker */}
            {results.length > 1 && (
              <div className="max-w-2xl mx-auto rounded-2xl bg-white/95 border border-slate-200 shadow-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  Tìm thấy {results.length} đại biểu — chọn tên của bạn để xem thẻ &amp; vị trí ghế:
                </div>
                <div className="divide-y divide-slate-100">
                  {results.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelected(r)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2.5 transition ${
                        selected?.id === r.id ? 'bg-sky-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{r.fullName}</div>
                        <div className="text-xs text-slate-500 truncate">
                          <span className="font-mono">{r.personCode}</span> · {r.department || '—'}
                        </div>
                      </div>
                      <span
                        className="font-mono font-black text-xs sm:text-sm px-2.5 py-1 rounded-lg text-white shrink-0"
                        style={{ backgroundColor: effectivePrimary }}
                      >
                        {r.seatCode || 'Tự do'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Delegate Online Card + Hall Locator Map */}
            {selected &&
              (() => {
                const role = normalizeDelegateRole(selected.delegateRole);
                const isVip = role === 'VIP';
                const staff = isStaffType(selected.personType);
                const shareUrl = `${window.location.origin}/conference-seat/${encodeURIComponent(code)}?q=${encodeURIComponent(selected.personCode)}`;
                const photoSrc =
                  selected.photoUrl ||
                  (selected.personCode ? `/api/students/photo/${encodeURIComponent(selected.personCode)}` : null);
                const cardLogos = headerLogos.length > 0 ? headerLogos : ['/logo_hcmue.png'];

                return (
                  <div
                    key={selected.id}
                    className="rounded-2xl bg-white/96 backdrop-blur-sm border-2 shadow-2xl overflow-hidden hcmue-tab-enter"
                    style={{ borderColor: isVip ? '#d97706' : effectiveAccent }}
                  >
                    {/* Card Header */}
                    {portal.showOnlineCard && (
                      <div
                        className="px-4 sm:px-6 py-4 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        style={{
                          background: isVip
                            ? 'linear-gradient(90deg, #b45309, #d97706, #f59e0b)'
                            : cardHeaderBg,
                        }}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {portal.showOnlineCardPhoto && photoSrc && selectedPhotoOk ? (
                            <img
                              src={photoSrc}
                              alt={selected.fullName}
                              onError={() => setSelectedPhotoOk(false)}
                              className="w-14 h-16 sm:w-16 sm:h-20 rounded-xl object-cover border-2 border-white/80 bg-white shadow-sm shrink-0"
                            />
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {cardLogos.slice(0, 2).map((u, idx) => (
                                <div
                                  key={`${u}-${idx}`}
                                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center"
                                >
                                  <img src={u} alt="Logo" className="w-full h-full object-contain" />
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[10.5px] font-bold uppercase tracking-widest opacity-95 flex items-center gap-1">
                              {isVip && <Crown className="w-3.5 h-3.5" />}
                              {DELEGATE_ROLE_META[role].label}
                            </div>
                            <div className="text-lg sm:text-2xl font-black mt-0.5 leading-snug break-words">
                              {selected.fullName}
                            </div>
                            <div className="text-xs sm:text-sm opacity-95 mt-0.5 break-words">
                              {selected.department || 'Trường ĐH Sư phạm TP.HCM'}
                              {selected.position ? ` · ${selected.position}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 pt-2 sm:pt-0 border-t border-white/20 sm:border-0">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[10.5px] font-bold">
                            {staff ? 'Cán bộ / GV' : 'Sinh viên'}
                          </span>
                          <div className="font-mono text-xs sm:text-sm font-bold opacity-95">
                            {selected.personCode}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Card Body */}
                    <div className="p-4 sm:p-5 space-y-4">
                      {/* Seat & QR Ticket Row */}
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div
                            className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5"
                            style={{ color: effectivePrimary }}
                          >
                            <Armchair className="w-4 h-4 shrink-0" /> Vị trí chỗ ngồi của bạn
                          </div>
                          {seatLocation ? (
                            <div className="text-xs sm:text-sm font-semibold text-slate-800">
                              {seatLocation.sectionName} · {seatLocation.wingLabel} · {seatLocation.rowLabel}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-600">
                              Chỗ ngồi tự do theo hướng dẫn Ban Tổ chức
                            </div>
                          )}
                          <div className="text-xs pt-0.5">
                            {selected.checkedIn ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Đã điểm danh check-in
                              </span>
                            ) : (
                              <span className="text-amber-700 font-semibold">
                                Đưa mã QR hoặc quét thẻ tại bàn tiếp đón để check-in
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div
                            className="font-mono text-2xl sm:text-4xl font-black px-4 py-2.5 rounded-xl text-amber-300 shadow-md text-center min-w-[100px]"
                            style={{ backgroundColor: effectivePrimary }}
                          >
                            {selected.seatCode || 'TỰ DO'}
                          </div>
                          {delegateQr && (
                            <img
                              src={delegateQr}
                              alt="QR đại biểu"
                              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-slate-200 bg-white p-1 shrink-0"
                            />
                          )}
                        </div>
                      </div>

                      {/* Online Card Actions */}
                      {(portal.allowDownloadPng || portal.allowShareLink) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {portal.allowDownloadPng && (
                            <>
                              <button
                                type="button"
                                disabled={downloadingCard !== null}
                                onClick={() => void downloadOnlineCardPng('front')}
                                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs disabled:opacity-50 transition hover:brightness-110"
                                style={{ backgroundColor: effectiveAccent }}
                              >
                                <Download className="w-3.5 h-3.5" />
                                {downloadingCard === 'front'
                                  ? 'Đang tạo ảnh...'
                                  : badgeDesign.enableBackSide
                                  ? 'Lưu Mặt trước Thẻ (PNG)'
                                  : 'Lưu ảnh Thẻ đại biểu (PNG)'}
                              </button>
                              {badgeDesign.enableBackSide && (
                                <button
                                  type="button"
                                  disabled={downloadingCard !== null}
                                  onClick={() => void downloadOnlineCardPng('back')}
                                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-50"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  {downloadingCard === 'back' ? 'Đang tạo...' : 'Lưu Mặt sau (PNG)'}
                                </button>
                              )}
                            </>
                          )}
                          {portal.allowShareLink && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(shareUrl);
                                setCopiedLink(true);
                                window.setTimeout(() => setCopiedLink(false), 2000);
                              }}
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              {copiedLink ? 'Đã sao chép link!' : 'Chép link Thẻ Online'}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Interactive Hall Seat Map */}
                      {portal.showSeatMap && hallConfig && activeSeatCode && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-slate-500 sm:hidden px-0.5">
                            <span>Sơ đồ vị trí ghế</span>
                            <span className="font-semibold" style={{ color: effectivePrimary }}>
                              ← Vuốt ngang để xem toàn hội trường →
                            </span>
                          </div>
                          <div className="rounded-xl bg-[#0b1529] border border-slate-800 text-white p-3 sm:p-4 space-y-3 overflow-x-auto">
                            <div className="mx-auto max-w-2xl text-center text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] py-2 rounded-lg bg-[#13294b] border border-sky-400/40 text-sky-200 min-w-[780px] sm:min-w-0">
                              {hallConfig.stageLabel || 'SÂN KHẤU'}
                            </div>
                            <div className="min-w-[780px] space-y-1.5">
                              {hallConfig.sections.map((sec, secIdx) => {
                                const maxPerBlock = sec.rows.reduce<number[]>((acc, r) => {
                                  r.blocks.forEach((cnt, bi) => {
                                    acc[bi] = Math.max(acc[bi] || 1, cnt);
                                  });
                                  return acc;
                                }, []);
                                const showSecTitle = hallConfig.sections.length > 1 && sec.id !== 'hall-b-ground';
                                const hasWingHeaders = Array.isArray(sec.wingLabels) && sec.wingLabels.length > 0;
                                return (
                                  <div key={sec.id} className="space-y-1">
                                    {showSecTitle && (
                                      <div
                                        className={`text-center text-xs font-bold uppercase tracking-[0.22em] text-sky-300 ${
                                          secIdx > 0 ? 'pt-3 mt-2 border-t border-slate-800' : ''
                                        }`}
                                      >
                                        {sec.id === 'hall-b-balcony' ? 'KHU D' : sec.name}
                                      </div>
                                    )}
                                    {hasWingHeaders && (
                                      <div className="flex items-center gap-2 pb-1">
                                        <div className="w-6 shrink-0" />
                                        {maxPerBlock.map((colCount, bi) => (
                                          <React.Fragment key={bi}>
                                            {bi > 0 && <div className="w-3 shrink-0" />}
                                            <div
                                              style={{ flexGrow: colCount, flexBasis: 0 }}
                                              className="text-center text-[10px] font-bold uppercase tracking-[0.16em] py-1 rounded bg-slate-800/80 text-sky-300"
                                            >
                                              {sec.wingLabels?.[bi] || `Khu ${bi + 1}`}
                                            </div>
                                          </React.Fragment>
                                        ))}
                                        <div className="w-6 shrink-0" />
                                      </div>
                                    )}
                                    {sec.rows.map((r) => {
                                      const blocks = expandRowSlots(r);
                                      return (
                                        <React.Fragment key={`${sec.id}-${r.row}`}>
                                          <div className="flex items-center gap-2">
                                            <span className="w-6 h-6 rounded bg-slate-800/90 border border-slate-700 font-mono text-[10px] font-bold text-sky-300 flex items-center justify-center shrink-0">
                                              {r.row}
                                            </span>
                                            {blocks.map((slots, bi) => (
                                              <React.Fragment key={bi}>
                                                {bi > 0 && (
                                                  <div className="w-3 shrink-0 self-stretch flex justify-center">
                                                    <div className="h-full w-px border-l border-dashed border-slate-700/80" />
                                                  </div>
                                                )}
                                                <div
                                                  className="grid gap-1"
                                                  style={{
                                                    flexGrow: maxPerBlock[bi] || slots.length,
                                                    flexBasis: 0,
                                                    gridTemplateColumns: `repeat(${Math.max(1, maxPerBlock[bi] || slots.length)}, minmax(0, 1fr))`,
                                                  }}
                                                >
                                                  {slots.map((slot) => {
                                                    if (slot.areaLabel) {
                                                      const spanStyle =
                                                        slot.colSpan && slot.colSpan > 1
                                                          ? { gridColumn: `span ${slot.colSpan} / span ${slot.colSpan}` }
                                                          : undefined;
                                                      if (slot.watermark) {
                                                        return (
                                                          <div
                                                            key={slot.seatCode}
                                                            style={spanStyle}
                                                            className="h-6 flex items-center justify-center text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400"
                                                          >
                                                            {slot.areaLabel}
                                                          </div>
                                                        );
                                                      }
                                                      return (
                                                        <div
                                                          key={slot.seatCode}
                                                          style={spanStyle}
                                                          className="h-6 rounded border border-dashed border-sky-500/40 bg-slate-800/80 flex items-center justify-center text-[9px] font-bold tracking-[0.14em] text-sky-200"
                                                        >
                                                          {slot.areaLabel}
                                                        </div>
                                                      );
                                                    }
                                                    if (slot.disabled) return <span key={slot.seatCode} className="h-6" />;
                                                    const isMe = normalizeSeatCode(slot.seatCode) === activeSeatCode;
                                                    return (
                                                      <span
                                                        key={slot.seatCode}
                                                        ref={isMe ? mySeatRef : undefined}
                                                        title={slot.seatCode}
                                                        className={`h-6 rounded font-mono flex items-center justify-center transition ${
                                                          isMe
                                                            ? 'bg-emerald-500 text-white text-[10px] font-extrabold ring-2 ring-amber-300 scale-110 z-10 shadow-lg'
                                                            : 'bg-slate-800/80 border border-slate-700/80 text-slate-300 text-[8.5px] font-medium'
                                                        }`}
                                                      >
                                                        {slot.seatCode}
                                                      </span>
                                                    );
                                                  })}
                                                </div>
                                              </React.Fragment>
                                            ))}
                                            <span className="w-6 h-6 rounded bg-slate-800/90 border border-slate-700 font-mono text-[10px] font-bold text-sky-300 flex items-center justify-center shrink-0">
                                              {r.row}
                                            </span>
                                          </div>
                                          {r.aisleAfter && (
                                            <div className="my-1 py-0.5 rounded border border-dashed border-slate-700 bg-slate-900/70 text-center text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                                              {r.aisleAfter}
                                            </div>
                                          )}
                                        </React.Fragment>
                                      );
                                    })}
                                  </div>
                                );
                              })}
                            </div>
                            <div className="text-center text-xs text-emerald-300 font-semibold pt-1">
                              ● Ô màu xanh viền vàng là vị trí ghế{' '}
                              <span className="font-mono font-bold text-amber-300">{selected.seatCode}</span> của bạn
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

            {/* Per-Conference Information Modules (Agenda, Notice, Documents, Contact) */}
            {hasContentModules && (
              <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 hcmue-stagger">
                {portal.showAgenda && portal.agendaItems.length > 0 && (
                  <section
                    className={`rounded-2xl bg-white/94 backdrop-blur-sm border border-slate-200/90 shadow-lg p-4 sm:p-5 space-y-3 ${
                      !portal.showNotice && !portal.showDocuments && !portal.showContact ? 'md:col-span-2' : ''
                    }`}
                  >
                    <h2
                      className="text-sm font-extrabold flex items-center gap-2 pb-2 border-b border-slate-100"
                      style={{ color: effectivePrimary }}
                    >
                      <Clock className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
                      {portal.agendaTitle || 'Chương trình Hội nghị'}
                    </h2>
                    <div className="space-y-3">
                      {portal.agendaItems.map((it, idx) => (
                        <div key={idx} className="flex items-start gap-3">
                          <span
                            className="font-mono text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-100 shrink-0"
                            style={{ color: effectivePrimary }}
                          >
                            {it.time}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">{it.title}</div>
                            {it.detail && (
                              <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">{it.detail}</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <div className="space-y-4">
                  {portal.showNotice && portal.noticeContent.trim() && (
                    <section className="rounded-2xl bg-white/94 backdrop-blur-sm border border-slate-200/90 shadow-lg p-4 sm:p-5 space-y-2">
                      <h2
                        className="text-sm font-extrabold flex items-center gap-2 pb-2 border-b border-slate-100"
                        style={{ color: effectivePrimary }}
                      >
                        <Info className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
                        {portal.noticeTitle || 'Lưu ý dành cho Đại biểu'}
                      </h2>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {portal.noticeContent}
                      </div>
                    </section>
                  )}

                  {portal.showDocuments && portal.documents.length > 0 && (
                    <section className="rounded-2xl bg-white/94 backdrop-blur-sm border border-slate-200/90 shadow-lg p-4 sm:p-5 space-y-2.5">
                      <h2
                        className="text-sm font-extrabold flex items-center gap-2 pb-2 border-b border-slate-100"
                        style={{ color: effectivePrimary }}
                      >
                        <FileText className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
                        {portal.documentsTitle || 'Tài liệu Hội nghị'}
                      </h2>
                      <div className="space-y-1.5">
                        {portal.documents.map((doc, idx) => (
                          <a
                            key={idx}
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-sky-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 transition"
                          >
                            <span className="truncate">{doc.label || doc.url}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" style={{ color: effectivePrimary }} />
                          </a>
                        ))}
                      </div>
                    </section>
                  )}

                  {portal.showContact && portal.contactInfo.trim() && (
                    <section className="rounded-2xl bg-white/94 backdrop-blur-sm border border-slate-200/90 shadow-lg p-4 sm:p-5 space-y-2">
                      <h2
                        className="text-sm font-extrabold flex items-center gap-2 pb-2 border-b border-slate-100"
                        style={{ color: effectivePrimary }}
                      >
                        <Phone className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
                        {portal.contactTitle || 'Hỗ trợ từ Ban Tổ chức'}
                      </h2>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {portal.contactInfo}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Footer */}
        {portal.footerText && (
          <footer
            className={`mt-10 px-4 text-center text-xs font-medium ${
              isLight ? 'text-slate-600' : 'text-white/75'
            }`}
          >
            {portal.footerText}
          </footer>
        )}
      </div>
    </div>
  );
}
