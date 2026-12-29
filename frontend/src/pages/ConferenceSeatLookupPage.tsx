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
  MapPin,
  Search,
  Sparkles,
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
import { resolveConferenceTheme } from '../utils/conferenceTheme';
import { formatDateVN } from '../utils/format';

interface LookupResult {
  id: string;
  personCode: string;
  fullName: string;
  department: string | null;
  position: string | null;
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
  const [delegateQr, setDelegateQr] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);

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
    if (!selected?.personCode) {
      setDelegateQr('');
      return;
    }
    QRCode.toDataURL(selected.personCode, { width: 220, margin: 1 })
      .then(setDelegateQr)
      .catch(() => setDelegateQr(''));
  }, [selected?.personCode]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searching) return;
    await runSearch(query);
  };

  const theme = useMemo(
    () => resolveConferenceTheme(layoutOverride || conference?.settings?.themeLayout),
    [layoutOverride, conference?.settings?.themeLayout]
  );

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

  // Auto-center the user's seat on mobile/desktop horizontal scroll map
  useEffect(() => {
    if (!activeSeatCode || !mySeatRef.current) return;
    const t = window.setTimeout(() => {
      mySeatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }, 180);
    return () => window.clearTimeout(t);
  }, [activeSeatCode, selected?.id]);

  // Download online delegate card as crisp PNG (matches chosen layout!)
  const downloadOnlineCardPng = async () => {
    if (!selected || !conference || downloadingCard) return;
    setDownloadingCard(true);
    try {
      const W = 900;
      const H = 1280;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const loadImg = (src: string) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });

      // 1. Background according to layout
      if (theme.id === 'DOAN_2026') {
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#a8e1fc');
        grad.addColorStop(0.42, '#eef9ff');
        grad.addColorStop(0.65, '#ffffff');
        grad.addColorStop(1, '#f7bf8b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        const bgImg = await loadImg('/themes/doan_2026_bg.jpg');
        if (bgImg) {
          // Cover fill
          const scale = Math.max(W / bgImg.width, H / bgImg.height);
          const dw = bgImg.width * scale;
          const dh = bgImg.height * scale;
          ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
        }
        // Soft white veil in center for crystal-clear typography
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.roundRect(52, 210, W - 104, 860, 32);
        ctx.fill();
        ctx.strokeStyle = 'rgba(11, 103, 179, 0.25)';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (theme.id === 'CEREMONIAL_GOLD') {
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#7f1d1d');
        grad.addColorStop(0.5, '#991b1b');
        grad.addColorStop(1, '#b45309');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.roundRect(52, 220, W - 104, 860, 32);
        ctx.fill();
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#0b1f3f');
        grad.addColorStop(0.45, '#1e3a5f');
        grad.addColorStop(1, '#0f2442');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.beginPath();
        ctx.roundRect(52, 220, W - 104, 860, 32);
        ctx.fill();
      }

      // Header: Official HCMUE Logo + School Name + Conference Name
      const logoImg = await loadImg('/logo_hcmue.png');
      if (logoImg) {
        const lw = 86;
        const lh = 86;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(W / 2 - lw / 2 - 8, 28, lw + 16, lh + 16, 18);
        ctx.fill();
        ctx.strokeStyle = theme.isLight ? 'rgba(11,103,179,0.22)' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        const ratio = Math.min(lw / logoImg.width, lh / logoImg.height);
        const dw = logoImg.width * ratio;
        const dh = logoImg.height * ratio;
        ctx.drawImage(logoImg, W / 2 - dw / 2, 36 + (lh - dh) / 2, dw, dh);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = theme.isLight ? '#0b67b3' : '#fde68a';
      ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText('TRƯỜNG ĐẠI HỌC SƯ PHẠM THÀNH PHỐ HỒ CHÍ MINH', W / 2, 152);

      ctx.fillStyle = theme.isLight ? '#d92638' : '#ffffff';
      ctx.font = '900 30px "Segoe UI", Arial, sans-serif';
      const confLines = wrapText(ctx, String(conference.name || '').toUpperCase(), W - 120);
      confLines.slice(0, 2).forEach((ln, idx) => {
        ctx.fillText(ln, W / 2, 190 + idx * 36);
      });

      // Role Pill
      const role = normalizeDelegateRole(selected.delegateRole);
      const roleLabel = DELEGATE_ROLE_META[role].label.toUpperCase();
      ctx.fillStyle = role === 'VIP' ? '#d97706' : theme.accentHex;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 150, 260, 300, 48, 24);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText(roleLabel, W / 2, 291);

      // Delegate Name
      ctx.fillStyle = theme.id === 'DOAN_2026' ? '#d92638' : '#0f172a';
      ctx.font = '900 50px "Segoe UI", Arial, sans-serif';
      const nameLines = wrapText(ctx, selected.fullName.toUpperCase(), W - 160);
      nameLines.slice(0, 2).forEach((ln, idx) => {
        ctx.fillText(ln, W / 2, 385 + idx * 58);
      });

      const afterNameY = 385 + Math.min(2, nameLines.length) * 58 + 16;
      ctx.fillStyle = '#1e3a5f';
      ctx.font = '700 26px "Segoe UI", Arial, sans-serif';
      ctx.fillText(selected.department || 'Trường ĐH Sư phạm TP.HCM', W / 2, afterNameY);

      if (selected.position) {
        ctx.fillStyle = '#475569';
        ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
        ctx.fillText(selected.position, W / 2, afterNameY + 38);
      }

      // Seat Box
      const boxY = 560;
      ctx.fillStyle = theme.id === 'DOAN_2026' ? '#0b67b3' : '#1e3a5f';
      ctx.beginPath();
      ctx.roundRect(140, boxY, W - 280, 170, 24);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText('VỊ TRÍ CHỖ NGỒI', W / 2, boxY + 46);
      ctx.fillStyle = '#fde047';
      ctx.font = '900 76px Consolas, monospace';
      ctx.fillText(selected.seatCode || 'TỰ DO', W / 2, boxY + 132);

      // QR Code
      if (delegateQr) {
        const qrImg = await loadImg(delegateQr);
        if (qrImg) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(W / 2 - 110, 765, 220, 220, 16);
          ctx.fill();
          ctx.drawImage(qrImg, W / 2 - 98, 777, 196, 196);
        }
      }

      ctx.fillStyle = '#334155';
      ctx.font = '700 22px Consolas, monospace';
      ctx.fillText(`MÃ ĐẠI BIỂU: ${selected.personCode}`, W / 2, 1025);

      const metaLine = [
        conference.eventDate ? formatDateVN(conference.eventDate) : '',
        conference.startTime ? `${conference.startTime}${conference.endTime ? ` – ${conference.endTime}` : ''}` : '',
        conference.location || '',
      ]
        .filter(Boolean)
        .join('  •  ');
      if (metaLine) {
        ctx.fillStyle = theme.isLight ? '#0f2442' : '#e2e8f0';
        ctx.font = '600 20px "Segoe UI", Arial, sans-serif';
        ctx.fillText(metaLine, W / 2, 1135);
      }

      const link = document.createElement('a');
      link.download = `the-dai-bieu-${selected.personCode}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloadingCard(false);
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
          <p className="text-xs text-slate-500">{error || 'Hội nghị không tồn tại hoặc đã đóng tra cứu công khai.'}</p>
        </div>
      </div>
    );
  }

  const isDoan = theme.id === 'DOAN_2026';

  return (
    <div
      className="min-h-screen pb-14 bg-fixed bg-cover bg-center relative"
      style={
        theme.bgImage
          ? {
              backgroundImage: `url(${theme.bgImage})`,
              backgroundColor: '#eef8ff',
            }
          : { background: theme.cssBackground }
      }
    >
      {/* Subtle readability veil on mobile for DOAN_2026 so background logos never clash with text */}
      {isDoan && (
        <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-white/55 via-white/35 to-white/60 sm:from-white/30 sm:via-transparent sm:to-white/40" />
      )}

      <div className="relative z-10">
        {/* Top HCMUE Banner */}
        <header
          className={`px-3 sm:px-4 pt-10 sm:pt-8 pb-5 sm:pb-7 text-center max-w-2xl mx-auto space-y-2 ${
            isDoan ? 'text-slate-900' : 'text-white'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase ${
              isDoan
                ? 'bg-white/90 border border-sky-200 text-[#0b67b3] shadow-xs'
                : 'bg-white/10 border border-white/20 text-sky-200'
            }`}
          >
            <Sparkles className={`w-3.5 h-3.5 ${isDoan ? 'text-[#e51d2e]' : 'text-amber-300'}`} />
            Trường Đại học Sư phạm TP.HCM
          </div>
          <h1
            className={`text-lg sm:text-2xl font-black tracking-tight leading-snug px-1 ${
              isDoan ? 'text-[#d92638] drop-shadow-[0_1px_0_rgba(255,255,255,0.9)]' : 'text-white'
            }`}
          >
            {conference.name}
          </h1>
          <div
            className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-semibold ${
              isDoan ? 'text-[#0b4f8a]' : 'text-sky-200'
            }`}
          >
            {conference.eventDate && (
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5 shrink-0" /> {formatDateVN(conference.eventDate)}
              </span>
            )}
            {conference.startTime && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 shrink-0" /> {conference.startTime}
                {conference.endTime ? ` – ${conference.endTime}` : ''}
              </span>
            )}
            {conference.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 shrink-0" /> {conference.location}
              </span>
            )}
          </div>
        </header>

        {/* Main Lookup Container */}
        <main className="max-w-5xl mx-auto px-3 sm:px-4 space-y-4">
          <form
            onSubmit={handleSearch}
            className={`max-w-xl mx-auto rounded-2xl bg-white/95 backdrop-blur-xs shadow-xl border p-3.5 sm:p-4 space-y-2.5 ${
              isDoan ? 'border-sky-200/90' : 'border-slate-200'
            }`}
          >
            <label className="block text-xs font-bold text-slate-700">
              Tra cứu vị trí chỗ ngồi &amp; Thẻ đại biểu (nhập MSSV, Mã CB hoặc Họ tên)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="VD: 52.01.104.040 hoặc Nguyễn Văn..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-base sm:text-sm text-slate-900 outline-none focus:border-[#0b67b3]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || query.trim().length < 2}
                className="w-full sm:w-auto rounded-xl px-5 py-2.5 text-sm sm:text-xs font-bold text-white disabled:opacity-50 shrink-0 transition"
                style={{ backgroundColor: isDoan ? '#0b67b3' : '#1e3a5f' }}
              >
                {searching ? 'Đang tìm...' : 'Tra cứu'}
              </button>
            </div>
          </form>

          {/* Search Results List */}
          {searched && !searching && results.length === 0 && (
            <div className="max-w-xl mx-auto rounded-2xl bg-white/95 border border-slate-200 p-5 text-center text-xs text-slate-600 shadow-sm">
              Không tìm thấy đại biểu khớp với &quot;<strong>{query}</strong>&quot;. Vui lòng kiểm tra lại MSSV / Mã CB hoặc liên hệ bàn tiếp đón.
            </div>
          )}

          {results.length > 1 && (
            <div className="max-w-xl mx-auto rounded-2xl bg-white/95 border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                Tìm thấy {results.length} đại biểu — chọn tên của bạn để xem thẻ &amp; vị trí ghế:
              </div>
              <div className="divide-y divide-slate-100">
                {results.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelected(r)}
                    className={`w-full text-left px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5 transition ${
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
                      style={{ backgroundColor: isDoan ? '#0b67b3' : '#1e3a5f' }}
                    >
                      {r.seatCode || 'Tự do'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Selected Delegate Online Card + Hall Locator Map */}
          {selected && (() => {
            const role = normalizeDelegateRole(selected.delegateRole);
            const isVip = role === 'VIP';
            const staff = isStaffType(selected.personType);
            const shareUrl = `${window.location.origin}/conference-seat/${encodeURIComponent(code)}?q=${encodeURIComponent(selected.personCode)}`;

            return (
              <div
                className="rounded-2xl bg-white/95 backdrop-blur-xs border-2 shadow-xl overflow-hidden"
                style={{ borderColor: isVip ? '#d97706' : theme.accentHex }}
              >
                {/* Card Header with Official HCMUE Logo */}
                <div
                  className="px-4 sm:px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  style={{
                    background: isVip
                      ? 'linear-gradient(90deg, #b45309, #d97706, #f59e0b)'
                      : theme.printHeaderBg,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white p-1.5 shadow-sm shrink-0 flex items-center justify-center">
                      <img
                        src="/logo_hcmue.png"
                        alt="Logo Trường ĐH Sư phạm TP.HCM"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-widest opacity-90 flex items-center gap-1">
                        {isVip && <Crown className="w-3.5 h-3.5" />}
                        {DELEGATE_ROLE_META[role].label}
                      </div>
                      <div className="text-lg sm:text-xl font-black mt-0.5 leading-snug break-words">{selected.fullName}</div>
                      <div className="text-xs opacity-90 mt-0.5 break-words">
                        {selected.department || 'Trường ĐH Sư phạm TP.HCM'}
                        {selected.position ? ` · ${selected.position}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 pt-1 sm:pt-0 border-t border-white/15 sm:border-0">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold">
                      {staff ? 'Cán bộ / GV' : 'Sinh viên'}
                    </span>
                    <div className="font-mono text-xs font-bold opacity-95">{selected.personCode}</div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-3.5 sm:p-5 space-y-4">
                  {/* Seat & QR Ticket Row — Mobile-Friendly Stack */}
                  <div className="rounded-2xl bg-sky-50/80 border border-sky-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#0b67b3] flex items-center gap-1.5">
                        <Armchair className="w-4 h-4 shrink-0" /> Vị trí chỗ ngồi của bạn
                      </div>
                      {seatLocation ? (
                        <div className="text-xs font-semibold text-slate-800">
                          {seatLocation.sectionName} · {seatLocation.wingLabel} · {seatLocation.rowLabel}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-600">Chỗ ngồi tự do theo hướng dẫn ban tổ chức</div>
                      )}
                      <div className="text-[11px] pt-0.5">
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
                        className="font-mono text-2xl sm:text-4xl font-black px-4 py-2.5 rounded-xl text-amber-300 shadow-md text-center min-w-[96px]"
                        style={{ backgroundColor: isDoan ? '#0b67b3' : '#1e3a5f' }}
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

                  {/* Online Card Actions (Save PNG / Copy Share Link) */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingCard}
                      onClick={downloadOnlineCardPng}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs disabled:opacity-50"
                      style={{ backgroundColor: isDoan ? '#d92638' : '#1e3a5f' }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      {downloadingCard ? 'Đang tạo ảnh...' : 'Lưu ảnh Thẻ đại biểu (PNG)'}
                    </button>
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
                  </div>

                  {/* Crisp Full-Width Hall Locator Map with Auto-Scroll to Seat */}
                  {hallConfig && activeSeatCode && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 sm:hidden px-0.5">
                        <span>Sơ đồ vị trí ghế</span>
                        <span className="font-semibold text-[#0b67b3]">← Vuốt ngang để xem toàn hội trường →</span>
                      </div>
                      <div className="rounded-xl bg-[#0b1529] border border-slate-800 text-white p-3 sm:p-4 space-y-3 overflow-x-auto">
                        <div className="mx-auto max-w-2xl text-center text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em] py-2 rounded-lg bg-[#13294b] border border-sky-400/40 text-sky-200 min-w-[780px] sm:min-w-0">
                          {hallConfig.stageLabel || 'SÂN KHẤU — HỘI TRƯỜNG B'}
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
        </main>
      </div>
    </div>
  );
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}
