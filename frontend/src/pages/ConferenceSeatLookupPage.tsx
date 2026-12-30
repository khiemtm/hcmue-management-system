import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Armchair,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Download,
  ExternalLink,
  FileText,
  FlipHorizontal2,
  Info,
  MapPin,
  Maximize2,
  Phone,
  QrCode,
  Search,
  Share2,
  Sparkles,
  UserSearch,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../services/api';
import {
  buildHallBPreset,
  DELEGATE_ROLE_META,
  describeSeatLocation,
  expandRowSlots,
  getDefaultSeatMapForLocation,
  getInitials,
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
  resolveRoleColors,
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

function escapeIcsText(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function downloadConferenceIcs(conference: any, delegate?: LookupResult | null) {
  const rawDate = conference?.eventDate ? new Date(conference.eventDate) : new Date();
  const yyyy = rawDate.getFullYear();
  const mm = String(rawDate.getMonth() + 1).padStart(2, '0');
  const dd = String(rawDate.getDate()).padStart(2, '0');

  const parseTime = (t?: string | null, fallbackH = '07', fallbackM = '30') => {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return `${fallbackH}${fallbackM}00`;
    return `${m[1].padStart(2, '0')}${m[2]}00`;
  };
  const dtStart = `${yyyy}${mm}${dd}T${parseTime(conference?.startTime, '07', '30')}`;
  const dtEnd = `${yyyy}${mm}${dd}T${parseTime(conference?.endTime, '11', '30')}`;

  const descParts = [
    conference?.description || '',
    delegate ? `Đại biểu: ${delegate.fullName} (${delegate.personCode})` : '',
    delegate?.seatCode ? `Vị trí chỗ ngồi: ${delegate.seatCode}` : '',
    `Cổng tra cứu: ${window.location.origin}/conference-seat/${encodeURIComponent(conference?.code || '')}${
      delegate ? `?q=${encodeURIComponent(delegate.personCode)}` : ''
    }`,
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HCMUE Management System//Conference Portal//VI',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:hcmue-conf-${conference?.code || 'event'}-${delegate?.personCode || 'guest'}@tinhnguyen.tmkhiem.id.vn`,
    `DTSTART;TZID=Asia/Ho_Chi_Minh:${dtStart}`,
    `DTEND;TZID=Asia/Ho_Chi_Minh:${dtEnd}`,
    `SUMMARY:${escapeIcsText(conference?.name || 'Hội nghị HCMUE')}`,
    ...(conference?.location ? [`LOCATION:${escapeIcsText(conference.location)}`] : []),
    `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lich-hoi-nghi-${conference?.code || 'hcmue'}.ics`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function ConferenceSeatLookupPage() {
  const { code = '' } = useParams();
  const [searchParams] = useSearchParams();
  const initialQuery = (searchParams.get('q') || '').trim();
  const layoutOverride = searchParams.get('layout');

  const storageKey = `hcmue_conf_last_q_${code.toLowerCase()}`;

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
  const [lookupQr, setLookupQr] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState<'front' | 'back' | null>(null);

  // Interactive Delegate Pass controls
  const [cardSide, setCardSide] = useState<'front' | 'back'>('front');
  const [qrLightboxOpen, setQrLightboxOpen] = useState(false);
  const [mapZoomed, setMapZoomed] = useState(false);
  const [showPublicMapPreview, setShowPublicMapPreview] = useState(false);
  const [seatPulseKey, setSeatPulseKey] = useState(0);

  const mySeatRef = useRef<HTMLSpanElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const autoRestoredRef = useRef(false);

  const runSearch = useCallback(
    async (rawQ: string, opts?: { remember?: boolean }) => {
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
        const autoPicked = list.length === 1 ? list[0] : null;
        setSelected(autoPicked);
        if (autoPicked && opts?.remember !== false) {
          try {
            localStorage.setItem(storageKey, autoPicked.personCode);
          } catch {
            // ignore storage quota errors
          }
        }
      } catch (err: any) {
        setResults([]);
        setSelected(null);
        setError(err?.message || 'Không thể tra cứu lúc này');
      } finally {
        setSearching(false);
      }
    },
    [code, storageKey]
  );

  // Load conference info + auto-restore query from URL `?q=` or saved localStorage delegate
  useEffect(() => {
    if (!code) return;
    setLoading(true);
    setError(null);
    autoRestoredRef.current = false;
    api
      .get(`/conferences/public/lookup/${encodeURIComponent(code)}`)
      .then((res) => {
        setConference(res.data);
        if (initialQuery.length >= 2) {
          autoRestoredRef.current = true;
          void runSearch(initialQuery);
        } else {
          try {
            const saved = (localStorage.getItem(storageKey) || '').trim();
            if (saved.length >= 2) {
              autoRestoredRef.current = true;
              setQuery(saved);
              void runSearch(saved, { remember: false });
            }
          } catch {
            // ignore
          }
        }
      })
      .catch((e: any) => setError(e?.message || 'Không tìm thấy Hội nghị'))
      .finally(() => setLoading(false));
  }, [code, initialQuery, runSearch, storageKey]);

  // Smooth debounced instant search when delegate types >= 2 chars
  useEffect(() => {
    if (!conference) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      if (trimmed.length === 0) {
        setResults([]);
        setSearched(false);
      }
      return;
    }
    if (autoRestoredRef.current) {
      autoRestoredRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [query, conference, runSearch]);

  // Remember picked delegate when selecting from multi-result list
  const selectDelegate = (item: LookupResult) => {
    setSelected(item);
    setCardSide('front');
    try {
      localStorage.setItem(storageKey, item.personCode);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setSelectedPhotoOk(true);
    setCardSide('front');
    if (!selected?.personCode) {
      setDelegateQr('');
      return;
    }
    QRCode.toDataURL(selected.personCode, { width: 320, margin: 1 })
      .then(setDelegateQr)
      .catch(() => setDelegateQr(''));
  }, [selected?.personCode, selected?.id]);

  useEffect(() => {
    if (!conference?.code) return;
    const url = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}`;
    QRCode.toDataURL(url, { width: 200, margin: 1 })
      .then(setLookupQr)
      .catch(() => setLookupQr(''));
  }, [conference?.code]);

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
  const badgeTheme = useMemo(() => resolveConferenceTheme(badgeDesign.themeId), [badgeDesign.themeId]);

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

  const centerOnMySeat = useCallback(() => {
    if (!mySeatRef.current) return;
    mySeatRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    setSeatPulseKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!activeSeatCode || !mySeatRef.current) return;
    const t = window.setTimeout(() => {
      centerOnMySeat();
    }, 220);
    return () => window.clearTimeout(t);
  }, [activeSeatCode, selected?.id, centerOnMySeat]);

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

  const handleShareOrCopy = async (shareUrl: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Thẻ Đại biểu — ${conference?.name || 'Hội nghị HCMUE'}`,
          text: selected
            ? `${selected.fullName} (${selected.personCode})${selected.seatCode ? ` · Ghế ${selected.seatCode}` : ''}`
            : conference?.name,
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled native share or unsupported -> fallback to copy
      }
    }
    navigator.clipboard?.writeText(shareUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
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
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-2 shadow-sm hcmue-page-enter">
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

  const headerLogos = [
    ...(portal.showSchoolLogo ? ['/logo_hcmue.png'] : []),
    ...(portal.extraLogos || []),
  ];

  // Conference status pill (Live / Countdown / Closed)
  const eventStatusBadge = (() => {
    if (conference.status === 'OPEN') {
      return { text: 'Đang mở điểm danh', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50', lightCls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500 animate-pulse' };
    }
    if (conference.status === 'CLOSED') {
      return { text: 'Hội nghị đã kết thúc', cls: 'bg-slate-500/25 text-slate-200 border-slate-400/40', lightCls: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' };
    }
    if (conference.eventDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const ev = new Date(conference.eventDate);
      ev.setHours(0, 0, 0, 0);
      const diffDays = Math.round((ev.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
      if (diffDays === 0) {
        return { text: 'Diễn ra hôm nay', cls: 'bg-amber-500/25 text-amber-200 border-amber-400/50', lightCls: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500 animate-pulse' };
      }
      if (diffDays > 0) {
        return { text: `Sắp diễn ra · Còn ${diffDays} ngày`, cls: 'bg-sky-500/20 text-sky-200 border-sky-400/40', lightCls: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500' };
      }
    }
    return null;
  })();

  const hasContentModules =
    (portal.showAgenda && portal.agendaItems.length > 0) ||
    (portal.showNotice && Boolean(portal.noticeContent.trim())) ||
    (portal.showDocuments && portal.documents.length > 0) ||
    (portal.showContact && Boolean(portal.contactInfo.trim()));

  const publicStats = conference.publicStats as
    | { totalParticipants: number; checkedInCount: number; assignedSeatsCount: number }
    | undefined;

  const renderHallMap = (highlightCode: string, seatDisplay?: string | null) => {
    if (!hallConfig) return null;
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-0.5">
          <div className="flex items-center gap-2 text-slate-600">
            <span className="font-bold text-slate-800">Sơ đồ vị trí Hội trường</span>
            <span className="sm:hidden text-sky-700 font-semibold">(← Vuốt ngang →)</span>
          </div>
          <div className="flex items-center gap-1.5">
            {highlightCode && (
              <button
                type="button"
                onClick={centerOnMySeat}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-100"
              >
                <Compass className="w-3.5 h-3.5" /> Định vị ghế {seatDisplay || highlightCode}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMapZoomed((z) => !z)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-bold hover:bg-slate-200"
            >
              {mapZoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              {mapZoomed ? 'Thu gọn' : 'Phóng to'}
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#0b1529] border border-slate-800 text-white p-3 sm:p-4 space-y-3 overflow-x-auto">
          <div
            className={`mx-auto max-w-2xl text-center text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] py-2 rounded-lg bg-[#13294b] border border-sky-400/40 text-sky-200 ${
              mapZoomed ? 'min-w-[1060px]' : 'min-w-[780px] sm:min-w-0'
            }`}
          >
            {hallConfig.stageLabel || 'SÂN KHẤU'}
          </div>
          <div className={`${mapZoomed ? 'min-w-[1060px]' : 'min-w-[780px]'} space-y-1.5`}>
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
                                          className={`${mapZoomed ? 'h-8' : 'h-6'} flex items-center justify-center text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400`}
                                        >
                                          {slot.areaLabel}
                                        </div>
                                      );
                                    }
                                    return (
                                      <div
                                        key={slot.seatCode}
                                        style={spanStyle}
                                        className={`${mapZoomed ? 'h-8' : 'h-6'} rounded border border-dashed border-sky-500/40 bg-slate-800/80 flex items-center justify-center text-[9px] font-bold tracking-[0.14em] text-sky-200`}
                                      >
                                        {slot.areaLabel}
                                      </div>
                                    );
                                  }
                                  if (slot.disabled) return <span key={slot.seatCode} className={mapZoomed ? 'h-8' : 'h-6'} />;
                                  const isMe = Boolean(highlightCode) && normalizeSeatCode(slot.seatCode) === highlightCode;
                                  return (
                                    <span
                                      key={isMe ? `${slot.seatCode}-${seatPulseKey}` : slot.seatCode}
                                      ref={isMe ? mySeatRef : undefined}
                                      title={slot.seatCode}
                                      className={`${mapZoomed ? 'h-8 text-[10px]' : 'h-6 text-[8.5px]'} rounded font-mono flex items-center justify-center transition ${
                                        isMe
                                          ? 'bg-emerald-500 text-white !text-[10.5px] font-extrabold ring-2 ring-amber-300 scale-110 z-10 shadow-lg animate-pulse'
                                          : 'bg-slate-800/80 border border-slate-700/80 text-slate-300 font-medium'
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
          {highlightCode && (
            <div className="text-center text-xs text-emerald-300 font-semibold pt-1">
              ● Ô màu xanh viền vàng là vị trí ghế{' '}
              <span className="font-mono font-bold text-amber-300">{seatDisplay || highlightCode}</span> của bạn
            </div>
          )}
        </div>
      </div>
    );
  };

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
          {/* Hero Header */}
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

              {/* Organization Pill + Live Event Status Pill */}
              <div
                className={`flex flex-wrap items-center gap-2 ${
                  portal.heroStyle === 'minimal' ? 'justify-start' : 'justify-center'
                }`}
              >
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
                {eventStatusBadge && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold ${
                      portal.heroStyle === 'banner_card' || isLight ? eventStatusBadge.lightCls : eventStatusBadge.cls
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${eventStatusBadge.dot}`} />
                    {eventStatusBadge.text}
                  </span>
                )}
              </div>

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

              {/* Date / Time / Venue Meta + Quick Add Calendar */}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs sm:text-sm font-bold text-slate-800">
                  {portal.searchLabel || 'Tra cứu vị trí chỗ ngồi & Thẻ đại biểu'}
                </label>
                {selected && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      setResults([]);
                      setSearched(false);
                      setQuery('');
                      try {
                        localStorage.removeItem(storageKey);
                      } catch {
                        // ignore
                      }
                      window.setTimeout(() => searchInputRef.current?.focus(), 40);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline"
                  >
                    <UserSearch className="w-3.5 h-3.5" /> Tra cứu người khác
                  </button>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={portal.searchPlaceholder || 'VD: 52.01.104.040, K189 hoặc Nguyễn Văn...'}
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-base sm:text-sm text-slate-900 outline-none focus:border-sky-600 focus:bg-white transition"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setResults([]);
                        setSearched(false);
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600"
                      aria-label="Xóa từ khóa"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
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

              {/* Pre-search utility row (Calendar + Optional Hall Map preview) */}
              {!selected && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                  <span>Hỗ trợ tìm theo MSSV, Mã Cán bộ, Họ tên hoặc Số ghế (VD: B12).</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {conference.eventDate && (
                      <button
                        type="button"
                        onClick={() => downloadConferenceIcs(conference)}
                        className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-[#1e3a5f]"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" /> Lưu lịch (.ics)
                      </button>
                    )}
                    {portal.showSeatMap && hallConfig && (
                      <button
                        type="button"
                        onClick={() => setShowPublicMapPreview((v) => !v)}
                        className="inline-flex items-center gap-1 font-bold text-[#0b67b3] hover:underline"
                      >
                        <Armchair className="w-3.5 h-3.5" />
                        {showPublicMapPreview ? 'Ẩn sơ đồ Hội trường' : 'Xem trước sơ đồ Hội trường'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>

            {/* Optional Pre-Search Hall Map Preview */}
            {!selected && showPublicMapPreview && portal.showSeatMap && hallConfig && (
              <div className="rounded-2xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-xl p-4 hcmue-tab-enter">
                {renderHallMap('')}
              </div>
            )}

            {/* Empty Search Feedback */}
            {searched && !searching && results.length === 0 && (
              <div className="max-w-2xl mx-auto rounded-2xl bg-white/95 border border-slate-200 p-5 text-center text-xs text-slate-600 shadow-md hcmue-tab-enter">
                Không tìm thấy đại biểu khớp với &quot;<strong>{query}</strong>&quot;. Vui lòng kiểm tra lại MSSV / Mã CB hoặc liên hệ bàn tiếp đón.
              </div>
            )}

            {/* Multiple Matches Picker */}
            {results.length > 1 && (
              <div className="max-w-2xl mx-auto rounded-2xl bg-white/95 border border-slate-200 shadow-md overflow-hidden hcmue-tab-enter">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  Tìm thấy {results.length} đại biểu — chọn tên của bạn để xem thẻ &amp; vị trí ghế:
                </div>
                <div className="divide-y divide-slate-100">
                  {results.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => selectDelegate(r)}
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

            {/* Selected Delegate Interactive Digital Pass + Wayfinding + Hall Map */}
            {selected &&
              (() => {
                const role = normalizeDelegateRole(selected.delegateRole);
                const isVip = role === 'VIP';
                const staff = isStaffType(selected.personType);
                const shareUrl = `${window.location.origin}/conference-seat/${encodeURIComponent(code)}?q=${encodeURIComponent(selected.personCode)}`;
                const photoSrc =
                  selected.photoUrl ||
                  (selected.personCode ? `/api/students/photo/${encodeURIComponent(selected.personCode)}` : null);

                // Compute badge-accurate role colors for the live interactive Digital Delegate Pass
                const isBadgeDoan = badgeTheme.id === 'DOAN_2026' && !badgeDesign.customBgUrl;
                const badgeHeaderLight =
                  badgeDesign.headerStyle === 'transparent' ||
                  (isBadgeDoan && !badgeDesign.useCustomColors && badgeDesign.headerStyle !== 'solid');
                const badgeBasePalette = {
                  headerBg: badgeHeaderLight
                    ? 'rgba(255,255,255,0.9)'
                    : badgeDesign.useCustomColors
                    ? badgeDesign.headerStyle === 'gradient'
                      ? `linear-gradient(135deg, ${badgeDesign.headerBg} 0%, ${badgeDesign.accentColor} 100%)`
                      : badgeDesign.headerBg
                    : badgeDesign.headerStyle === 'solid'
                    ? badgeTheme.primaryHex
                    : badgeTheme.printHeaderBg,
                  primary: badgeDesign.useCustomColors
                    ? badgeDesign.primaryColor
                    : badgeTheme.id === 'HCMUE_NAVY'
                    ? '#0f172a'
                    : badgeTheme.primaryHex,
                  accent: badgeDesign.useCustomColors ? badgeDesign.accentColor : badgeTheme.accentHex,
                  isHeaderLight: badgeHeaderLight,
                };
                const roleColors = resolveRoleColors(role, badgeDesign, badgeBasePalette);
                const badgeBgUrl = badgeDesign.customBgUrl || badgeTheme.bgImage || null;
                const badgeLogos = [
                  ...(badgeDesign.showLogo ? ['/logo_hcmue.png'] : []),
                  ...(badgeDesign.extraLogos || []),
                ];
                const badgeFontCss = BADGE_FONT_OPTIONS[badgeDesign.fontFamily]?.css || fontCss;
                const displayBadgeName = badgeDesign.uppercaseName ? selected.fullName.toUpperCase() : selected.fullName;
                const photoRadiusCls =
                  badgeDesign.photoShape === 'circle'
                    ? 'rounded-full w-20 h-20 sm:w-24 sm:h-24'
                    : badgeDesign.photoShape === 'square'
                    ? 'rounded-none w-20 h-24 sm:w-24 sm:h-28'
                    : 'rounded-xl w-20 h-24 sm:w-24 sm:h-28';

                return (
                  <div
                    key={selected.id}
                    className="rounded-2xl bg-white/96 backdrop-blur-sm border-2 shadow-2xl overflow-hidden hcmue-tab-enter"
                    style={{ borderColor: isVip ? '#d97706' : effectiveAccent }}
                  >
                    <div className="p-4 sm:p-6 space-y-5">
                      {/* Top Split: Interactive Visual Digital Delegate Pass (Left) + Seat Wayfinding & Quick Actions (Right) */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                        {/* LEFT: True Conference-Designed Digital Badge (with Front/Back Flip!) */}
                        {portal.showOnlineCard && (
                          <div className="lg:col-span-5 flex flex-col items-center gap-2.5">
                            {badgeDesign.enableBackSide && (
                              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => setCardSide('front')}
                                  className={`px-3 py-1 rounded-lg font-bold transition ${
                                    cardSide === 'front' ? 'bg-[#1e3a5f] text-white shadow-xs' : 'text-slate-600'
                                  }`}
                                >
                                  Mặt trước
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCardSide('back')}
                                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg font-bold transition ${
                                    cardSide === 'back' ? 'bg-[#1e3a5f] text-white shadow-xs' : 'text-slate-600'
                                  }`}
                                >
                                  <FlipHorizontal2 className="w-3.5 h-3.5" /> Mặt sau
                                </button>
                              </div>
                            )}

                            <div
                              key={cardSide}
                              style={{
                                fontFamily: badgeFontCss,
                                border: `${Math.max(1.5, badgeDesign.borderWidth)}px solid ${roleColors.accent}`,
                                borderRadius: `${Math.max(12, badgeDesign.borderRadius + 4)}px`,
                                ...(badgeBgUrl
                                  ? { backgroundImage: `url(${badgeBgUrl})` }
                                  : { background: badgeTheme.cssBackground }),
                              }}
                              className="w-full max-w-[330px] shadow-xl overflow-hidden bg-cover bg-center text-slate-900 flex flex-col justify-between hcmue-card-flip"
                            >
                              {cardSide === 'back' ? (
                                <div className="m-3 p-4 rounded-xl bg-white/95 flex flex-col justify-between gap-3 min-h-[370px]">
                                  <div
                                    className="text-center text-xs font-black uppercase pb-2 border-b"
                                    style={{ color: roleColors.accent, borderColor: roleColors.accent }}
                                  >
                                    {badgeDesign.backTitle || 'CHƯƠNG TRÌNH & LƯU Ý ĐẠI BIỂU'}
                                  </div>
                                  <div className="flex-1 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                                    {badgeDesign.backContent || 'Chưa có nội dung mặt sau.'}
                                  </div>
                                  {badgeDesign.backShowLookupQr && lookupQr && (
                                    <div className="text-center pt-2.5 border-t border-dashed border-slate-200">
                                      <img
                                        src={lookupQr}
                                        alt="QR tra cứu"
                                        className="w-24 h-24 mx-auto rounded-lg border border-slate-200 bg-white p-1"
                                      />
                                      <div className="text-[10.5px] font-bold text-slate-500 mt-1">
                                        Quét QR tra cứu sơ đồ chỗ ngồi
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <>
                                  {/* Badge Header */}
                                  <div
                                    className="px-4 py-3 text-center space-y-1"
                                    style={{
                                      background: roleColors.headerBg,
                                      color: roleColors.isHeaderLight ? roleColors.accent : '#ffffff',
                                      ...(roleColors.isHeaderLight ? { borderBottom: `2px solid ${roleColors.accent}` } : {}),
                                    }}
                                  >
                                    {badgeLogos.length > 0 && (
                                      <div className="flex items-center justify-center gap-2 pb-1">
                                        {badgeLogos.map((u, idx) => (
                                          <img
                                            key={`${u}-${idx}`}
                                            src={u}
                                            alt="Logo"
                                            className="w-9 h-9 object-contain rounded-lg bg-white p-1 shadow-xs"
                                          />
                                        ))}
                                      </div>
                                    )}
                                    {badgeDesign.orgName && (
                                      <div className="text-[9.5px] font-bold uppercase tracking-wider opacity-90">
                                        {badgeDesign.orgName}
                                      </div>
                                    )}
                                    <div
                                      className="text-xs sm:text-[13px] font-black leading-snug"
                                      style={roleColors.isHeaderLight ? { color: roleColors.primary } : undefined}
                                    >
                                      {conference.name}
                                    </div>
                                    {badgeDesign.subtitle && (
                                      <div className="text-[10px] font-bold opacity-90">{badgeDesign.subtitle}</div>
                                    )}
                                  </div>

                                  {/* Badge Body */}
                                  <div
                                    className="m-2.5 rounded-xl p-4 text-center space-y-2"
                                    style={{
                                      backgroundColor: `rgba(255,255,255,${Math.max(0.84, badgeDesign.overlayOpacity / 100)})`,
                                    }}
                                  >
                                    {badgeDesign.badgeTitle && (
                                      <div
                                        className="text-[10px] font-black uppercase tracking-[0.16em]"
                                        style={{ color: roleColors.accent }}
                                      >
                                        {badgeDesign.badgeTitle}
                                      </div>
                                    )}

                                    {portal.showOnlineCardPhoto && (
                                      <div className="flex justify-center pt-0.5">
                                        {photoSrc && selectedPhotoOk ? (
                                          <img
                                            src={photoSrc}
                                            alt={selected.fullName}
                                            onError={() => setSelectedPhotoOk(false)}
                                            className={`${photoRadiusCls} object-cover border-2 bg-white shadow-sm`}
                                            style={{ borderColor: roleColors.accent }}
                                          />
                                        ) : (
                                          <div
                                            className={`${photoRadiusCls} flex items-center justify-center text-white font-black text-xl shadow-sm`}
                                            style={{ backgroundColor: roleColors.primary }}
                                          >
                                            {getInitials(selected.fullName)}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {badgeDesign.showRole && (
                                      <div>
                                        <span
                                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                            role === 'VIP'
                                              ? 'bg-amber-100 text-amber-800 border border-amber-400'
                                              : role === 'SPEAKER'
                                              ? 'bg-violet-100 text-violet-800 border border-violet-300'
                                              : role === 'ORGANIZER'
                                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                              : 'bg-sky-100 text-sky-800'
                                          }`}
                                        >
                                          {isVip && <Crown className="w-3 h-3" />}
                                          {DELEGATE_ROLE_META[role].label}
                                        </span>
                                      </div>
                                    )}

                                    <div
                                      className="text-lg sm:text-xl font-black leading-tight break-words"
                                      style={{ color: roleColors.primary }}
                                    >
                                      {displayBadgeName}
                                    </div>

                                    {badgeDesign.showPosition && selected.position && (
                                      <div className="text-xs font-bold" style={{ color: roleColors.accent }}>
                                        {selected.position}
                                      </div>
                                    )}
                                    {badgeDesign.showDepartment && selected.department && (
                                      <div className="text-xs font-semibold text-slate-600">
                                        {selected.department}
                                      </div>
                                    )}
                                  </div>

                                  {/* Badge Footer: Seat + Clickable Zoomable QR */}
                                  <div
                                    className="px-4 py-3 bg-white/96 border-t-2"
                                    style={{ borderColor: roleColors.accent }}
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <div className="text-left">
                                        <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                                          Vị trí chỗ ngồi
                                        </div>
                                        <div
                                          className="font-mono text-2xl font-black leading-none mt-0.5"
                                          style={{ color: roleColors.accent }}
                                        >
                                          {selected.seatCode || 'TỰ DO'}
                                        </div>
                                        <div className="font-mono text-[10.5px] font-bold text-slate-500 mt-1">
                                          {selected.personCode} · {staff ? 'Cán bộ' : 'Sinh viên'}
                                        </div>
                                      </div>
                                      {delegateQr && (
                                        <button
                                          type="button"
                                          onClick={() => setQrLightboxOpen(true)}
                                          title="Bấm để phóng to mã QR check-in"
                                          className="group relative rounded-xl border border-slate-200 bg-white p-1 shadow-xs hover:border-sky-400 shrink-0"
                                        >
                                          <img src={delegateQr} alt="QR Check-in" className="w-16 h-16 rounded-lg" />
                                          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-full bg-slate-900 text-white text-[8.5px] font-bold whitespace-nowrap opacity-90">
                                            Phóng to
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                    {badgeDesign.footerNote && (
                                      <div className="text-[9.5px] text-slate-500 text-center mt-2.5 pt-1.5 border-t border-dashed border-slate-200">
                                        {badgeDesign.footerNote}
                                      </div>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        {/* RIGHT: Check-in Status, Wayfinding Directions, QR Zoom & Quick Actions */}
                        <div className={`${portal.showOnlineCard ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
                          {/* Check-in & Seat Direction Card */}
                          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
                              <div>
                                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                  Trạng thái tiếp đón
                                </div>
                                {selected.checkedIn ? (
                                  <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-700">
                                    <CheckCircle2 className="w-4 h-4 shrink-0" /> Đã điểm danh check-in thành công
                                  </div>
                                ) : (
                                  <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-amber-700">
                                    <QrCode className="w-4 h-4 shrink-0" /> Chưa điểm danh — đưa mã QR tại bàn tiếp đón
                                  </div>
                                )}
                              </div>
                              <div
                                className="font-mono text-2xl sm:text-3xl font-black px-4 py-2 rounded-xl text-amber-300 shadow-sm text-center min-w-[96px]"
                                style={{ backgroundColor: effectivePrimary }}
                              >
                                {selected.seatCode || 'TỰ DO'}
                              </div>
                            </div>

                            {/* Step-by-step Wayfinding */}
                            <div className="space-y-1.5">
                              <div
                                className="text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5"
                                style={{ color: effectivePrimary }}
                              >
                                <Compass className="w-4 h-4 shrink-0" /> Chỉ dẫn đến vị trí ghế của bạn
                              </div>
                              {seatLocation ? (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800">
                                  {conference.location && (
                                    <>
                                      <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                                        {conference.location}
                                      </span>
                                      <span className="text-slate-400">→</span>
                                    </>
                                  )}
                                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                                    {seatLocation.sectionName}
                                  </span>
                                  <span className="text-slate-400">→</span>
                                  <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-[#0b67b3]">
                                    {seatLocation.wingLabel}
                                  </span>
                                  <span className="text-slate-400">→</span>
                                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                                    {seatLocation.rowLabel}
                                  </span>
                                  <span className="text-slate-400">→</span>
                                  <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-mono">
                                    Ghế {selected.seatCode}
                                  </span>
                                </div>
                              ) : (
                                <div className="text-xs text-slate-600">
                                  Chỗ ngồi tự do theo hướng dẫn của Ban Tổ chức tại {conference.location || 'Hội trường'}.
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Primary Action Buttons Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {delegateQr && (
                              <button
                                type="button"
                                onClick={() => setQrLightboxOpen(true)}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:brightness-110 transition"
                                style={{ backgroundColor: effectivePrimary }}
                              >
                                <Maximize2 className="w-4 h-4" /> Phóng to mã QR Check-in
                              </button>
                            )}

                            {portal.allowDownloadPng && (
                              <button
                                type="button"
                                disabled={downloadingCard !== null}
                                onClick={() => void downloadOnlineCardPng('front')}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm disabled:opacity-50 hover:brightness-110 transition"
                                style={{ backgroundColor: effectiveAccent }}
                              >
                                <Download className="w-4 h-4" />
                                {downloadingCard === 'front'
                                  ? 'Đang tạo ảnh 300 DPI...'
                                  : badgeDesign.enableBackSide
                                  ? 'Tải Mặt trước Thẻ (PNG)'
                                  : 'Lưu ảnh Thẻ đại biểu (PNG)'}
                              </button>
                            )}

                            {portal.allowDownloadPng && badgeDesign.enableBackSide && (
                              <button
                                type="button"
                                disabled={downloadingCard !== null}
                                onClick={() => void downloadOnlineCardPng('back')}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-50"
                              >
                                <Download className="w-4 h-4" />
                                {downloadingCard === 'back' ? 'Đang tạo...' : 'Tải Mặt sau Thẻ (PNG)'}
                              </button>
                            )}

                            {conference.eventDate && (
                              <button
                                type="button"
                                onClick={() => downloadConferenceIcs(conference, selected)}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                              >
                                <CalendarPlus className="w-4 h-4 text-[#0b67b3]" /> Thêm vào Lịch (.ics)
                              </button>
                            )}

                            {portal.allowShareLink && (
                              <button
                                type="button"
                                onClick={() => void handleShareOrCopy(shareUrl)}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                              >
                                {copiedLink ? (
                                  <>
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Đã sao chép link thẻ!
                                  </>
                                ) : (
                                  <>
                                    <Share2 className="w-4 h-4 text-slate-500" /> Chia sẻ / Chép link Thẻ
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Interactive Hall Seat Locator Map */}
                      {portal.showSeatMap && hallConfig && activeSeatCode && (
                        <div className="pt-2 border-t border-slate-200/80">
                          {renderHallMap(activeSeatCode, selected.seatCode)}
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

      {/* High-Contrast Fullscreen QR Check-in Modal (portaled to document.body!) */}
      {qrLightboxOpen && selected && delegateQr && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrLightboxOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white text-slate-900 p-6 shadow-2xl text-center space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Mã QR Check-in Đại biểu
              </span>
              <button
                type="button"
                onClick={() => setQrLightboxOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl border-2 border-slate-200 bg-white p-3 inline-block shadow-inner">
              <img src={delegateQr} alt="QR Check-in" className="w-60 h-60 mx-auto" />
            </div>
            <div className="space-y-1">
              <div className="text-lg font-black text-slate-900 leading-tight">{selected.fullName}</div>
              <div className="font-mono text-sm font-bold text-slate-600">{selected.personCode}</div>
              {selected.seatCode && (
                <div className="inline-flex items-center gap-1.5 mt-1 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold">
                  <Armchair className="w-3.5 h-3.5" /> Ghế {selected.seatCode}
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Đưa mã QR này trước máy quét tại bàn tiếp đón để điểm danh nhanh.
            </p>
            <button
              type="button"
              onClick={() => setQrLightboxOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#1e3a5f] text-white text-xs font-bold"
            >
              Đóng
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
