import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Armchair, Copy, Palette, Printer, QrCode, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { DELEGATE_ROLE_META, isStaffType, normalizeDelegateRole } from '../utils/conferenceHall';
import {
  CONFERENCE_THEME_LIST,
  ConferenceThemeId,
  resolveConferenceTheme,
} from '../utils/conferenceTheme';
import { formatDateVN } from '../utils/format';
import { appAlert } from './AppDialog';

interface BadgeParticipant {
  id: string;
  employeeCodeSnapshot?: string | null;
  fullNameSnapshot?: string | null;
  departmentSnapshot?: string | null;
  positionSnapshot?: string | null;
  delegateRole?: string | null;
  seatCode?: string | null;
  student?: {
    studentNo: string;
    fullName: string;
    department?: string | null;
    position?: string | null;
    cohort?: string | null;
    personType?: string | null;
  };
}

interface ConferenceBadgePrintModalProps {
  conference: {
    code: string;
    name: string;
    eventDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    location?: string | null;
    settings?: Record<string, any> | null;
  };
  participants: BadgeParticipant[];
  preselectedIds?: string[];
  onClose: () => void;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function ConferenceBadgePrintModal({
  conference,
  participants,
  preselectedIds = [],
  onClose,
}: ConferenceBadgePrintModalProps) {
  const [scope, setScope] = useState<'SELECTED' | 'ALL' | 'VIP_SPEAKER' | 'SEATED'>(
    preselectedIds.length > 0 ? 'SELECTED' : 'ALL'
  );
  const [layoutMode, setLayoutMode] = useState<'BADGE' | 'SEAT_CARD'>('BADGE');
  const [themeId, setThemeId] = useState<ConferenceThemeId>(
    () => resolveConferenceTheme(conference.settings?.themeLayout).id
  );
  const [showQr, setShowQr] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [previewQr, setPreviewQr] = useState('');

  const theme = useMemo(() => resolveConferenceTheme(themeId), [themeId]);
  const isDoan = theme.id === 'DOAN_2026';

  const targetList = useMemo(() => {
    const selSet = new Set(preselectedIds);
    return participants.filter((p) => {
      if (scope === 'SELECTED') return selSet.has(p.id);
      if (scope === 'VIP_SPEAKER') {
        const role = normalizeDelegateRole(p.delegateRole);
        return role === 'VIP' || role === 'SPEAKER';
      }
      if (scope === 'SEATED') return Boolean(p.seatCode && p.seatCode.trim());
      return true;
    });
  }, [participants, preselectedIds, scope]);

  const sample = targetList[0] || participants[0];

  useEffect(() => {
    const code = sample?.employeeCodeSnapshot || sample?.student?.studentNo || 'HCMUE';
    QRCode.toDataURL(code, { width: 120, margin: 1 })
      .then(setPreviewQr)
      .catch(() => setPreviewQr(''));
  }, [sample]);

  const copyOnlinePortalLink = () => {
    const url = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}?layout=${theme.id}`;
    navigator.clipboard?.writeText(url);
    toast.success(`Đã sao chép link Thẻ Đại biểu Online (Layout: ${theme.shortName})`);
  };

  const handlePrint = async () => {
    if (!targetList.length || printing) return;
    setPrinting(true);
    try {
      const qrMap = new Map<string, string>();
      if (showQr) {
        for (const p of targetList) {
          const code = p.employeeCodeSnapshot || p.student?.studentNo || p.id;
          if (!qrMap.has(code)) {
            const dataUrl = await QRCode.toDataURL(code, { width: 150, margin: 1 });
            qrMap.set(code, dataUrl);
          }
        }
      }

      const dateStr = conference.eventDate ? formatDateVN(conference.eventDate) : '';
      const timeStr = conference.startTime
        ? `${conference.startTime}${conference.endTime ? ` - ${conference.endTime}` : ''}`
        : '';
      const origin = window.location.origin;
      const doanBgUrl = `${origin}/themes/doan_2026_bg.jpg`;
      const logoUrl = `${origin}/logo_hcmue.png`;

      const cardsHtml = targetList
        .map((p) => {
          const code = p.employeeCodeSnapshot || p.student?.studentNo || '';
          const name = p.fullNameSnapshot || p.student?.fullName || '';
          const dept = p.departmentSnapshot || p.student?.department || 'Trường ĐH Sư phạm TP.HCM';
          const role = normalizeDelegateRole(p.delegateRole);
          const roleMeta = DELEGATE_ROLE_META[role];
          const staff = isStaffType(p.student?.personType);
          const sub = p.positionSnapshot || (staff ? p.student?.position : '') || '';
          const seat = p.seatCode?.trim().toUpperCase() || '';
          const qrUrl = showQr ? qrMap.get(code) || '' : '';
          const isVip = role === 'VIP';

          if (layoutMode === 'SEAT_CARD') {
            return `
              <div class="seat-card theme-${theme.id.toLowerCase()} ${isVip ? 'vip' : ''}">
                <div class="sc-top ${isVip ? 'vip' : ''}">
                  <div class="sc-org-wrap">
                    <img class="sc-logo" src="${logoUrl}" alt="HCMUE" />
                    <div class="sc-org">TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM</div>
                  </div>
                  <div class="sc-conf">${escapeHtml(conference.name)}</div>
                </div>
                <div class="sc-body">
                  <div class="sc-left">
                    <div class="sc-role ${isVip ? 'vip' : ''}">${escapeHtml(roleMeta.label)}</div>
                    <div class="sc-name">${escapeHtml(name)}</div>
                    <div class="sc-dept">${escapeHtml(dept)}${sub ? ` • ${escapeHtml(sub)}` : ''}</div>
                    <div class="sc-code">Mã: ${escapeHtml(code)}</div>
                  </div>
                  <div class="sc-right">
                    <div class="sc-seat-label">VỊ TRÍ GHẾ</div>
                    <div class="sc-seat">${escapeHtml(seat || 'TỰ DO')}</div>
                    ${qrUrl ? `<img class="sc-qr" src="${qrUrl}" alt="QR" />` : ''}
                  </div>
                </div>
              </div>`;
          }

          return `
            <div class="badge theme-${theme.id.toLowerCase()} ${isVip ? 'vip' : ''}">
              <div class="b-head ${isVip ? 'vip' : ''}">
                <div class="b-logo-row">
                  <img class="b-logo" src="${logoUrl}" alt="HCMUE" />
                </div>
                <div class="b-school">TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM</div>
                <div class="b-conf">${escapeHtml(conference.name)}</div>
                ${dateStr || conference.location ? `<div class="b-meta">${escapeHtml([dateStr, timeStr, conference.location || ''].filter(Boolean).join(' • '))}</div>` : ''}
              </div>
              <div class="b-body">
                <div class="b-role ${isVip ? 'vip' : ''}">${escapeHtml(roleMeta.label)}</div>
                <div class="b-name">${escapeHtml(name)}</div>
                <div class="b-dept">${escapeHtml(dept)}</div>
                ${sub ? `<div class="b-sub">${escapeHtml(sub)}</div>` : ''}
              </div>
              <div class="b-foot">
                <div class="b-seat-box">
                  <div class="b-seat-lbl">GHẾ NGỒI</div>
                  <div class="b-seat-val">${escapeHtml(seat || 'TỰ DO')}</div>
                  <div class="b-code">${escapeHtml(code)}</div>
                </div>
                ${qrUrl ? `<img class="b-qr" src="${qrUrl}" alt="QR" />` : ''}
              </div>
            </div>`;
        })
        .join('\n');

      const win = window.open('', '_blank', 'width=1024,height=800');
      if (!win) {
        await appAlert({
          title: 'Trình duyệt đang chặn cửa sổ in',
          message: 'Vui lòng cho phép mở cửa sổ mới (popup) cho trang web này rồi bấm In lại.',
          tone: 'warning',
        });
        return;
      }

      win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>In thẻ đại biểu - ${escapeHtml(conference.code)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: 'Segoe UI', Arial, sans-serif; background: #f1f5f9; color: #0f172a; padding: 16px; }
  .toolbar { max-width: 900px; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #fff; padding: 10px 14px; border-radius: 10px; border: 1px solid #e2e8f0; }
  .toolbar button { background: #1e3a5f; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 13px; }
  .grid-badge { display: grid; grid-template-columns: repeat(2, 92mm); gap: 6mm; justify-content: center; }
  .badge { width: 92mm; height: 126mm; background: #fff; border: 1px dashed #94a3b8; border-radius: 6px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; page-break-inside: avoid; break-inside: avoid; }
  .badge.vip { border: 2px solid #d97706; }

  /* Theme DOAN_2026 (PPT SHCD 2026-2027) */
  .badge.theme-doan_2026 { background: url('${doanBgUrl}') center/cover no-repeat, linear-gradient(125deg, #a8e1fc 0%, #eaf7ff 45%, #fff 65%, #f6ba86 100%); border: 1.5px solid #0b67b3; }
  .badge.theme-doan_2026 .b-head { background: rgba(255,255,255,0.86); color: #0b67b3; border-bottom: 2px solid #0b67b3; padding: 14px 10px 8px; }
  .badge.theme-doan_2026 .b-conf { color: #d92638; }
  .badge.theme-doan_2026 .b-meta { color: #0b4f8a; }
  .badge.theme-doan_2026 .b-body { background: rgba(255,255,255,0.72); margin: 6px 8px; border-radius: 8px; }
  .badge.theme-doan_2026 .b-name { color: #d92638; }
  .badge.theme-doan_2026 .b-dept { color: #0b4f8a; }
  .badge.theme-doan_2026 .b-foot { background: rgba(255,255,255,0.92); border-top: 2px solid #0b67b3; }
  .badge.theme-doan_2026 .b-seat-val { color: #0b67b3; }

  /* Theme CEREMONIAL_GOLD */
  .badge.theme-ceremonial_gold { border: 1.5px solid #b45309; background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%); }
  .badge.theme-ceremonial_gold .b-head { background: linear-gradient(135deg, #7f1d1d 0%, #b91c1c 60%, #d97706 100%); color: #fff; }
  .badge.theme-ceremonial_gold .b-name { color: #991b1b; }
  .badge.theme-ceremonial_gold .b-seat-val { color: #991b1b; }

  .b-head { background: #1e3a5f; color: #fff; padding: 8px 12px 10px; text-align: center; }
  .b-head.vip { background: linear-gradient(135deg, #92400e, #b45309, #d97706) !important; color: #fff !important; }
  .b-head.vip .b-conf, .b-head.vip .b-meta { color: #fff !important; }
  .b-logo-row { display: flex; justify-content: center; margin-bottom: 4px; }
  .b-logo { width: 11mm; height: 11mm; object-fit: contain; background: #fff; border-radius: 5px; padding: 1.5px; box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
  .b-school { font-size: 9px; font-weight: 700; letter-spacing: 1px; opacity: 0.92; }
  .b-conf { font-size: 12px; font-weight: 800; margin-top: 3px; line-height: 1.25; }
  .b-meta { font-size: 8.5px; opacity: 0.85; margin-top: 3px; }
  .b-body { padding: 12px 12px 8px; text-align: center; flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; }
  .b-role { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; background: #e0f2fe; color: #0369a1; }
  .b-role.vip { background: #fef3c7; color: #b45309; border: 1px solid #f59e0b; }
  .b-name { font-size: 20px; font-weight: 900; color: #0f172a; margin-top: 10px; line-height: 1.2; }
  .b-dept { font-size: 12px; font-weight: 600; color: #334155; margin-top: 6px; }
  .b-sub { font-size: 10.5px; color: #64748b; margin-top: 3px; }
  .b-foot { border-top: 1px solid #e2e8f0; background: #f8fafc; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .b-seat-lbl { font-size: 8.5px; font-weight: 700; color: #64748b; letter-spacing: 0.8px; }
  .b-seat-val { font-family: monospace; font-size: 24px; font-weight: 900; color: #1e3a5f; line-height: 1.1; }
  .b-code { font-family: monospace; font-size: 10px; color: #475569; margin-top: 2px; }
  .b-qr { width: 22mm; height: 22mm; border-radius: 4px; border: 1px solid #e2e8f0; background: #fff; }

  .grid-seat { display: grid; grid-template-columns: 1fr; gap: 6mm; max-width: 190mm; margin: 0 auto; }
  .seat-card { background: #fff; border: 1.5px dashed #94a3b8; border-radius: 8px; overflow: hidden; page-break-inside: avoid; break-inside: avoid; }
  .seat-card.vip { border: 2px solid #d97706; }
  .seat-card.theme-doan_2026 { background: url('${doanBgUrl}') center/cover no-repeat, #f0f9ff; border: 1.5px solid #0b67b3; }
  .seat-card.theme-doan_2026 .sc-top { background: linear-gradient(90deg, #0b67b3 0%, #156082 65%, #e51d2e 100%); }
  .seat-card.theme-doan_2026 .sc-body { background: rgba(255,255,255,0.86); }
  .seat-card.theme-doan_2026 .sc-name { color: #d92638; }
  .seat-card.theme-doan_2026 .sc-seat { color: #0b67b3; }
  .seat-card.theme-ceremonial_gold .sc-top { background: linear-gradient(90deg, #7f1d1d 0%, #b91c1c 60%, #d97706 100%); }
  .seat-card.theme-ceremonial_gold .sc-name, .seat-card.theme-ceremonial_gold .sc-seat { color: #991b1b; }

  .sc-top { background: #1e3a5f; color: #fff; padding: 8px 14px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .sc-top.vip { background: linear-gradient(90deg, #92400e, #d97706) !important; }
  .sc-org-wrap { display: flex; align-items: center; gap: 7px; }
  .sc-logo { width: 8mm; height: 8mm; object-fit: contain; background: #fff; border-radius: 4px; padding: 1px; }
  .sc-org { font-size: 9px; font-weight: 800; letter-spacing: 0.8px; }
  .sc-conf { font-size: 11px; font-weight: 700; text-align: right; }
  .sc-body { padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .sc-role { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; background: #e0f2fe; color: #0369a1; text-transform: uppercase; }
  .sc-role.vip { background: #fef3c7; color: #b45309; }
  .sc-name { font-size: 24px; font-weight: 900; margin-top: 6px; }
  .sc-dept { font-size: 13px; font-weight: 600; color: #334155; margin-top: 4px; }
  .sc-code { font-family: monospace; font-size: 11px; color: #64748b; margin-top: 4px; }
  .sc-right { text-align: center; border-left: 1px solid #e2e8f0; padding-left: 16px; min-width: 110px; }
  .sc-seat-label { font-size: 9px; font-weight: 700; color: #64748b; letter-spacing: 0.8px; }
  .sc-seat { font-family: monospace; font-size: 30px; font-weight: 900; color: #1e3a5f; line-height: 1.1; }
  .sc-qr { width: 18mm; height: 18mm; margin-top: 4px; }

  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none; }
    @page { size: A4 portrait; margin: 10mm; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div><strong>${escapeHtml(conference.name)}</strong> — ${targetList.length} ${layoutMode === 'BADGE' ? 'thẻ đại biểu' : 'phiếu chỗ ngồi'} (${escapeHtml(theme.shortName)})</div>
    <button id="hcmue-print-btn" type="button">In ngay (${targetList.length})</button>
  </div>
  <div class="${layoutMode === 'BADGE' ? 'grid-badge' : 'grid-seat'}">
    ${cardsHtml}
  </div>
</body>
</html>`);
      win.document.close();
      win.document.getElementById('hcmue-print-btn')?.addEventListener('click', () => win.print());
      setTimeout(() => win.print(), 350);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4"
      onClick={() => !printing && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Printer className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" />
            Thẻ Đại biểu Online &amp; In Thẻ (chọn Layout)
          </h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Controls */}
          <div className="space-y-3">
            {/* Theme / Layout Selector */}
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Palette className="h-3.5 w-3.5 text-[#0b67b3]" /> Đổi Layout / Nền thẻ
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {CONFERENCE_THEME_LIST.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`p-2 rounded-xl border text-left transition flex items-center gap-2.5 ${
                      themeId === t.id
                        ? 'border-[#0b67b3] bg-sky-50/80 dark:bg-sky-950/40 ring-1 ring-[#0b67b3]'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-lg border border-slate-300 shrink-0 bg-cover bg-center"
                      style={
                        t.bgImage
                          ? { backgroundImage: `url(${t.bgImage})` }
                          : { background: t.printHeaderBg }
                      }
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{t.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">{t.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Kiểu mẫu in</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLayoutMode('BADGE')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    layoutMode === 'BADGE'
                      ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" /> Thẻ đeo đại biểu
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5">Khổ dọc 92×126mm</div>
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('SEAT_CARD')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    layoutMode === 'SEAT_CARD'
                      ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <Armchair className="h-3.5 w-3.5" /> Phiếu đặt ghế
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5">Khổ ngang, số ghế lớn</div>
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Phạm vi đại biểu</label>
              <div className="space-y-1.5">
                {[
                  ...(preselectedIds.length > 0
                    ? [{ key: 'SELECTED' as const, label: `Đại biểu đang chọn (${preselectedIds.length})` }]
                    : []),
                  { key: 'ALL' as const, label: `Toàn bộ danh sách hiện tại (${participants.length})` },
                  {
                    key: 'VIP_SPEAKER' as const,
                    label: `Chỉ VIP & Khách mời (${participants.filter((p) => ['VIP', 'SPEAKER'].includes(normalizeDelegateRole(p.delegateRole))).length})`,
                  },
                  {
                    key: 'SEATED' as const,
                    label: `Chỉ đại biểu đã gán ghế (${participants.filter((p) => Boolean(p.seatCode?.trim())).length})`,
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                      scope === opt.key
                        ? 'border-[#1e3a5f] bg-sky-50/70 dark:bg-sky-950/30 font-semibold'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <input type="radio" checked={scope === opt.key} onChange={() => setScope(opt.key)} />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input type="checkbox" checked={showQr} onChange={(e) => setShowQr(e.target.checked)} />
              <QrCode className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-sky-400" />
              <span className="font-semibold">Nhúng mã QR định danh để quét check-in nhanh</span>
            </label>
          </div>

          {/* Live Preview */}
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-4 flex flex-col items-center justify-center">
            <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">
              Xem trước ({theme.shortName})
            </div>
            {sample ? (
              <div
                className="w-full max-w-[260px] rounded-xl text-slate-900 shadow-md overflow-hidden border bg-cover bg-center"
                style={{
                  borderColor: theme.accentHex,
                  ...(theme.bgImage ? { backgroundImage: `url(${theme.bgImage})` } : { backgroundColor: '#ffffff' }),
                }}
              >
                <div
                  className="px-3 py-2 text-center"
                  style={
                    isDoan
                      ? { background: 'rgba(255,255,255,0.88)', borderBottom: '2px solid #0b67b3' }
                      : {
                          background:
                            normalizeDelegateRole(sample.delegateRole) === 'VIP'
                              ? 'linear-gradient(90deg, #b45309, #f59e0b)'
                              : theme.printHeaderBg,
                          color: '#ffffff',
                        }
                  }
                >
                  <div className="flex justify-center mb-1">
                    <img
                      src="/logo_hcmue.png"
                      alt="HCMUE"
                      className="w-8 h-8 object-contain rounded-md bg-white p-0.5 shadow-xs"
                    />
                  </div>
                  <div className={`text-[8px] font-bold tracking-wider ${isDoan ? 'text-[#0b67b3]' : 'opacity-85'}`}>
                    TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM
                  </div>
                  <div className={`text-[11px] font-extrabold leading-tight mt-0.5 line-clamp-2 ${isDoan ? 'text-[#d92638]' : ''}`}>
                    {conference.name}
                  </div>
                </div>
                <div className={`p-3.5 text-center space-y-1 ${isDoan ? 'bg-white/75 m-1.5 rounded-lg' : 'bg-white'}`}>
                  <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-bold bg-sky-100 text-sky-700 uppercase">
                    {DELEGATE_ROLE_META[normalizeDelegateRole(sample.delegateRole)].label}
                  </span>
                  <div
                    className="text-base font-black leading-tight pt-1"
                    style={{ color: theme.id === 'HCMUE_NAVY' ? '#0f172a' : theme.primaryHex }}
                  >
                    {sample.fullNameSnapshot || sample.student?.fullName}
                  </div>
                  <div className="text-[11px] text-slate-700 font-medium">
                    {sample.departmentSnapshot || sample.student?.department || '—'}
                  </div>
                </div>
                <div className="px-3 py-2.5 bg-white/95 border-t border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[8px] font-bold text-slate-400">GHẾ NGỒI</div>
                    <div className="font-mono text-xl font-black leading-none" style={{ color: theme.accentHex }}>
                      {sample.seatCode || 'TỰ DO'}
                    </div>
                    <div className="font-mono text-[9px] text-slate-500 mt-0.5">
                      {sample.employeeCodeSnapshot || sample.student?.studentNo}
                    </div>
                  </div>
                  {showQr && previewQr && <img src={previewQr} alt="QR" className="w-12 h-12 rounded border border-slate-200 bg-white" />}
                </div>
              </div>
            ) : (
              <div className="text-slate-400 py-8">Không có đại biểu nào trong phạm vi đã chọn</div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <span className="text-slate-500">
            Phạm vi: <strong className="text-slate-900 dark:text-white">{targetList.length.toLocaleString('vi-VN')}</strong> thẻ
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyOnlinePortalLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-[#0b67b3] dark:text-sky-300 font-semibold hover:bg-sky-100"
            >
              <Copy className="h-3.5 w-3.5" /> Chép link Thẻ Online
            </button>
            <button
              type="button"
              disabled={printing || targetList.length === 0}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" /> {printing ? 'Đang tạo...' : `In thẻ (${targetList.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
