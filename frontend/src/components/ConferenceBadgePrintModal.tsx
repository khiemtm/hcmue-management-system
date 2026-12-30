import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  ImagePlus,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { DELEGATE_ROLE_META, getInitials, isStaffType, normalizeDelegateRole } from '../utils/conferenceHall';
import {
  BADGE_SIZE_PRESETS,
  BadgeDesignConfig,
  BadgePresetSize,
  CONFERENCE_THEME_LIST,
  ConferenceThemeId,
  getDefaultBadgeDesign,
  resolveBadgeDesign,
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
  photoUrl?: string | null;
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
    id: string;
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
  onSaved?: () => void;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getParticipantPhotoSrc(p?: BadgeParticipant | null): string | null {
  if (!p) return null;
  if (p.photoUrl) return p.photoUrl;
  const code = p.employeeCodeSnapshot || p.student?.studentNo;
  return code ? `/api/students/photo/${encodeURIComponent(code)}` : null;
}

export default function ConferenceBadgePrintModal({
  conference,
  participants,
  preselectedIds = [],
  onClose,
  onSaved,
}: ConferenceBadgePrintModalProps) {
  const [scope, setScope] = useState<'SELECTED' | 'ALL' | 'VIP_SPEAKER' | 'SEATED'>(
    preselectedIds.length > 0 ? 'SELECTED' : 'ALL'
  );
  const [editorTab, setEditorTab] = useState<'LAYOUT' | 'TEXT' | 'FIELDS'>('LAYOUT');
  const [design, setDesign] = useState<BadgeDesignConfig>(() => resolveBadgeDesign(conference.settings));
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewPhotoOk, setPreviewPhotoOk] = useState(true);
  const [previewQr, setPreviewQr] = useState('');
  const [printing, setPrinting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  const theme = useMemo(() => resolveConferenceTheme(design.themeId), [design.themeId]);
  const sizeSpec = BADGE_SIZE_PRESETS[design.sizePreset];
  const isDoan = theme.id === 'DOAN_2026' && !design.customBgUrl;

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

  const sample = targetList.length > 0 ? targetList[previewIdx % targetList.length] : participants[0];
  const samplePhotoSrc = getParticipantPhotoSrc(sample);

  useEffect(() => {
    setPreviewPhotoOk(true);
  }, [sample?.id, samplePhotoSrc]);

  useEffect(() => {
    const code = sample?.employeeCodeSnapshot || sample?.student?.studentNo || 'HCMUE';
    QRCode.toDataURL(code, { width: 150, margin: 1 })
      .then(setPreviewQr)
      .catch(() => setPreviewQr(''));
  }, [sample]);

  // Effective colors (custom override vs theme defaults)
  const effectiveHeaderBg = design.useCustomColors
    ? design.headerBg
    : isDoan
    ? 'rgba(255,255,255,0.88)'
    : theme.printHeaderBg;
  const effectivePrimary = design.useCustomColors
    ? design.primaryColor
    : theme.id === 'HCMUE_NAVY'
    ? '#0f172a'
    : theme.primaryHex;
  const effectiveAccent = design.useCustomColors ? design.accentColor : theme.accentHex;
  const effectiveText = design.useCustomColors ? design.textColor : '#334155';
  const effectiveBgUrl = design.customBgUrl || theme.bgImage || null;
  const overlayAlpha = (design.overlayOpacity / 100).toFixed(2);
  const headerIsLight = isDoan && !design.useCustomColors;

  const patchDesign = (patch: Partial<BadgeDesignConfig>) => {
    setDesign((prev) => ({ ...prev, ...patch }));
  };

  const applyThemePreset = (nextThemeId: ConferenceThemeId) => {
    const def = getDefaultBadgeDesign(nextThemeId);
    setDesign((prev) => ({
      ...prev,
      themeId: nextThemeId,
      headerBg: def.headerBg,
      primaryColor: def.primaryColor,
      accentColor: def.accentColor,
      overlayOpacity: def.overlayOpacity,
      useCustomColors: false,
    }));
  };

  const handleUploadBg = async (file: File) => {
    setUploadingBg(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const res = await api.post(`/conferences/${conference.id}/badge-background`, fd);
      const url = res.data?.badgeBackgroundUrl || null;
      if (url) {
        patchDesign({ customBgUrl: url });
        toast.success('Đã tải ảnh nền riêng cho Thẻ đại biểu');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Không thể tải ảnh nền');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleRemoveCustomBg = async () => {
    setUploadingBg(true);
    try {
      await api.delete(`/conferences/${conference.id}/badge-background`);
      patchDesign({ customBgUrl: null });
      toast.success('Đã xóa ảnh nền riêng');
    } catch (e: any) {
      toast.error(e?.message || 'Không thể xóa ảnh nền');
    } finally {
      setUploadingBg(false);
    }
  };

  const handleSaveDesign = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const mergedSettings = {
        ...(conference.settings && typeof conference.settings === 'object' ? conference.settings : {}),
        themeLayout: design.themeId,
        badgeDesign: design,
      };
      await api.patch(`/conferences/${conference.id}`, { settings: mergedSettings });
      toast.success('Đã lưu mẫu thiết kế Thẻ đại biểu cho Hội nghị này');
      onSaved?.();
    } catch (e: any) {
      toast.error(e?.message || 'Không thể lưu cấu hình mẫu thẻ');
    } finally {
      setSaving(false);
    }
  };

  const copyOnlinePortalLink = () => {
    const url = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}?layout=${design.themeId}`;
    navigator.clipboard?.writeText(url);
    toast.success(`Đã sao chép link Thẻ Đại biểu Online (${theme.shortName})`);
  };

  const handlePrint = async () => {
    if (!targetList.length || printing) return;
    setPrinting(true);
    try {
      const qrMap = new Map<string, string>();
      if (design.showQr) {
        for (const p of targetList) {
          const code = p.employeeCodeSnapshot || p.student?.studentNo || p.id;
          if (!qrMap.has(code)) {
            const dataUrl = await QRCode.toDataURL(code, { width: 160, margin: 1 });
            qrMap.set(code, dataUrl);
          }
        }
      }

      const origin = window.location.origin;
      const logoUrl = `${origin}/logo_hcmue.png`;
      const absBgUrl = effectiveBgUrl
        ? effectiveBgUrl.startsWith('http')
          ? effectiveBgUrl
          : `${origin}${effectiveBgUrl}`
        : '';

      const dateStr = conference.eventDate ? formatDateVN(conference.eventDate) : '';
      const timeStr = conference.startTime
        ? `${conference.startTime}${conference.endTime ? ` - ${conference.endTime}` : ''}`
        : '';
      const metaLine = [dateStr, timeStr, conference.location || ''].filter(Boolean).join(' • ');

      const cardsHtml = targetList
        .map((p) => {
          const code = p.employeeCodeSnapshot || p.student?.studentNo || '';
          const name = p.fullNameSnapshot || p.student?.fullName || '';
          const dept = p.departmentSnapshot || p.student?.department || '';
          const role = normalizeDelegateRole(p.delegateRole);
          const roleMeta = DELEGATE_ROLE_META[role];
          const staff = isStaffType(p.student?.personType);
          const pos = p.positionSnapshot || (staff ? p.student?.position : '') || '';
          const seat = p.seatCode?.trim().toUpperCase() || '';
          const qrUrl = design.showQr ? qrMap.get(code) || '' : '';
          const isVip = role === 'VIP';
          const photoRel = getParticipantPhotoSrc(p);
          const photoAbs = photoRel ? (photoRel.startsWith('http') ? photoRel : `${origin}${photoRel}`) : '';

          if (sizeSpec.landscape) {
            return `
              <div class="card card-land ${isVip ? 'vip' : ''}">
                <div class="c-head ${isVip ? 'vip' : ''}">
                  <div class="c-head-left">
                    ${design.showLogo ? `<img class="c-logo-sm" src="${logoUrl}" alt="HCMUE" />` : ''}
                    <div>
                      ${design.orgName ? `<div class="c-org">${escapeHtml(design.orgName)}</div>` : ''}
                      <div class="c-conf">${escapeHtml(conference.name)}</div>
                    </div>
                  </div>
                  ${design.badgeTitle ? `<div class="c-badge-pill">${escapeHtml(design.badgeTitle)}</div>` : ''}
                </div>
                <div class="c-land-body">
                  ${
                    design.showPhoto && photoAbs
                      ? `<img class="c-photo-land" src="${photoAbs}" alt="" onerror="this.style.display='none'" />`
                      : ''
                  }
                  <div class="c-land-info">
                    ${design.showRole ? `<div class="c-role ${isVip ? 'vip' : ''}">${escapeHtml(roleMeta.label)}</div>` : ''}
                    <div class="c-name">${escapeHtml(name)}</div>
                    ${design.showPosition && pos ? `<div class="c-pos">${escapeHtml(pos)}</div>` : ''}
                    ${design.showDepartment && dept ? `<div class="c-dept">${escapeHtml(dept)}</div>` : ''}
                    <div class="c-code">Mã: ${escapeHtml(code)}${design.showMeta && metaLine ? ` • ${escapeHtml(metaLine)}` : ''}</div>
                  </div>
                  ${
                    design.showSeat || qrUrl
                      ? `<div class="c-land-right">
                          ${
                            design.showSeat
                              ? `<div class="c-seat-lbl">VỊ TRÍ GHẾ</div><div class="c-seat-val">${escapeHtml(seat || 'TỰ DO')}</div>`
                              : ''
                          }
                          ${qrUrl ? `<img class="c-qr-land" src="${qrUrl}" alt="QR" />` : ''}
                        </div>`
                      : ''
                  }
                </div>
                ${design.footerNote ? `<div class="c-foot-note">${escapeHtml(design.footerNote)}</div>` : ''}
              </div>`;
          }

          return `
            <div class="card card-port ${isVip ? 'vip' : ''}">
              <div class="c-head ${isVip ? 'vip' : ''}">
                ${design.showLogo ? `<div class="c-logo-wrap"><img class="c-logo" src="${logoUrl}" alt="HCMUE" /></div>` : ''}
                ${design.orgName ? `<div class="c-org">${escapeHtml(design.orgName)}</div>` : ''}
                <div class="c-conf">${escapeHtml(conference.name)}</div>
                ${design.subtitle ? `<div class="c-sub-title">${escapeHtml(design.subtitle)}</div>` : ''}
                ${design.showMeta && metaLine ? `<div class="c-meta">${escapeHtml(metaLine)}</div>` : ''}
              </div>
              <div class="c-port-body">
                ${design.badgeTitle ? `<div class="c-title-tag">${escapeHtml(design.badgeTitle)}</div>` : ''}
                ${
                  design.showPhoto && photoAbs
                    ? `<img class="c-photo-port" src="${photoAbs}" alt="" onerror="this.style.display='none'" />`
                    : ''
                }
                ${design.showRole ? `<div class="c-role ${isVip ? 'vip' : ''}">${escapeHtml(roleMeta.label)}</div>` : ''}
                <div class="c-name">${escapeHtml(name)}</div>
                ${design.showPosition && pos ? `<div class="c-pos">${escapeHtml(pos)}</div>` : ''}
                ${design.showDepartment && dept ? `<div class="c-dept">${escapeHtml(dept)}</div>` : ''}
              </div>
              ${
                design.showSeat || qrUrl || design.footerNote
                  ? `<div class="c-port-foot">
                      <div class="c-foot-row">
                        <div class="c-seat-box">
                          ${
                            design.showSeat
                              ? `<div class="c-seat-lbl">GHẾ NGỒI</div><div class="c-seat-val">${escapeHtml(seat || 'TỰ DO')}</div>`
                              : ''
                          }
                          <div class="c-code">${escapeHtml(code)}</div>
                        </div>
                        ${qrUrl ? `<img class="c-qr-port" src="${qrUrl}" alt="QR" />` : ''}
                      </div>
                      ${design.footerNote ? `<div class="c-foot-note-port">${escapeHtml(design.footerNote)}</div>` : ''}
                    </div>`
                  : ''
              }
            </div>`;
        })
        .join('\n');

      const win = window.open('', '_blank', 'width=1080,height=840');
      if (!win) {
        await appAlert({
          title: 'Trình duyệt đang chặn cửa sổ in',
          message: 'Vui lòng cho phép mở cửa sổ mới (popup) cho trang web này rồi bấm In lại.',
          tone: 'warning',
        });
        return;
      }

      const cardBgCss = absBgUrl
        ? `url('${absBgUrl}') center/cover no-repeat, #ffffff`
        : theme.cssBackground;

      win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>In thẻ đại biểu - ${escapeHtml(conference.code)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: 'Segoe UI', Arial, sans-serif; background: #f1f5f9; color: ${effectiveText}; padding: 14px; }
  .toolbar { max-width: 960px; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #fff; padding: 10px 14px; border-radius: 10px; border: 1px solid #e2e8f0; }
  .toolbar button { background: #1e3a5f; color: #fff; border: none; padding: 8px 18px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(${sizeSpec.cols}, ${sizeSpec.widthMm}mm); gap: 5mm; justify-content: center; }
  .card { width: ${sizeSpec.widthMm}mm; height: ${sizeSpec.heightMm}mm; background: ${cardBgCss}; border: 1.4px solid ${effectiveAccent}; border-radius: 6px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; page-break-inside: avoid; break-inside: avoid; }
  .card.vip { border: 2px solid #d97706; }

  .c-head { background: ${effectiveHeaderBg}; color: ${headerIsLight ? effectiveAccent : '#ffffff'}; padding: 6px 10px; text-align: center; ${headerIsLight ? `border-bottom: 2px solid ${effectiveAccent};` : ''} }
  .c-head.vip { background: linear-gradient(135deg, #92400e, #b45309, #d97706) !important; color: #ffffff !important; border-bottom: none !important; }
  .c-head.vip .c-conf, .c-head.vip .c-org, .c-head.vip .c-meta, .c-head.vip .c-sub-title { color: #ffffff !important; }
  .c-logo-wrap { display: flex; justify-content: center; margin-bottom: 3px; }
  .c-logo { width: 10mm; height: 10mm; object-fit: contain; background: #fff; border-radius: 5px; padding: 1.5px; }
  .c-org { font-size: 8.5px; font-weight: 800; letter-spacing: 0.7px; opacity: 0.92; }
  .c-conf { font-size: 11px; font-weight: 800; margin-top: 2px; line-height: 1.2; color: ${headerIsLight ? effectivePrimary : 'inherit'}; }
  .c-sub-title { font-size: 9px; font-weight: 700; margin-top: 2px; opacity: 0.9; }
  .c-meta { font-size: 8px; opacity: 0.85; margin-top: 2px; }

  .c-port-body { flex: 1; margin: 5px 7px; padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,${overlayAlpha}); text-align: center; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 4px; }
  .c-title-tag { font-size: 9px; font-weight: 900; letter-spacing: 1.2px; color: ${effectiveAccent}; text-transform: uppercase; }
  .c-photo-port { width: 22mm; height: 27mm; object-fit: cover; border-radius: 6px; border: 2px solid ${effectiveAccent}; background: #fff; margin: 2px 0; }
  .c-role { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 9px; font-weight: 800; text-transform: uppercase; background: #e0f2fe; color: #0369a1; }
  .c-role.vip { background: #fef3c7; color: #b45309; border: 1px solid #f59e0b; }
  .c-name { font-size: ${design.nameFontSize}px; font-weight: 900; color: ${effectivePrimary}; line-height: 1.18; }
  .c-pos { font-size: 11px; font-weight: 700; color: ${effectiveAccent}; }
  .c-dept { font-size: 11px; font-weight: 600; color: ${effectiveText}; }

  .c-port-foot { background: rgba(255,255,255,0.94); border-top: 1.5px solid ${effectiveAccent}; padding: 7px 10px; }
  .c-foot-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .c-seat-lbl { font-size: 8px; font-weight: 800; color: #64748b; letter-spacing: 0.7px; }
  .c-seat-val { font-family: monospace; font-size: ${design.seatFontSize}px; font-weight: 900; color: ${effectiveAccent}; line-height: 1.05; }
  .c-code { font-family: monospace; font-size: 9.5px; color: #475569; margin-top: 2px; }
  .c-qr-port { width: 19mm; height: 19mm; border-radius: 4px; border: 1px solid #e2e8f0; background: #fff; }
  .c-foot-note-port { font-size: 8px; color: #64748b; text-align: center; margin-top: 4px; border-top: 1px dashed #e2e8f0; padding-top: 3px; }

  /* Landscape cards */
  .card-land .c-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; text-align: left; padding: 6px 10px; }
  .c-head-left { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .c-logo-sm { width: 8mm; height: 8mm; object-fit: contain; background: #fff; border-radius: 4px; padding: 1px; flex-shrink: 0; }
  .c-badge-pill { font-size: 8.5px; font-weight: 900; padding: 2px 7px; border-radius: 999px; background: rgba(255,255,255,0.22); border: 1px solid currentColor; white-space: nowrap; }
  .c-land-body { flex: 1; margin: 4px 6px; padding: 8px 12px; border-radius: 7px; background: rgba(255,255,255,${overlayAlpha}); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .c-photo-land { width: 18mm; height: 23mm; object-fit: cover; border-radius: 6px; border: 1.5px solid ${effectiveAccent}; background: #fff; flex-shrink: 0; }
  .c-land-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2.5px; }
  .c-land-right { text-align: center; border-left: 1px solid #cbd5e1; padding-left: 10px; flex-shrink: 0; min-width: 24mm; }
  .c-qr-land { width: 15mm; height: 15mm; margin-top: 2px; background: #fff; border-radius: 3px; }
  .c-foot-note { background: rgba(255,255,255,0.92); text-align: center; font-size: 8px; color: #475569; padding: 3px 8px; border-top: 1px solid #e2e8f0; }

  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none; }
    @page { size: A4 portrait; margin: 8mm; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div><strong>${escapeHtml(conference.name)}</strong> — ${targetList.length} thẻ (${escapeHtml(sizeSpec.label)})</div>
    <button id="hcmue-print-btn" type="button">In ngay (${targetList.length})</button>
  </div>
  <div class="grid">
    ${cardsHtml}
  </div>
</body>
</html>`);
      win.document.close();
      win.document.getElementById('hcmue-print-btn')?.addEventListener('click', () => win.print());
      setTimeout(() => win.print(), 400);
    } finally {
      setPrinting(false);
    }
  };

  const sampleRole = sample ? normalizeDelegateRole(sample.delegateRole) : 'DELEGATE';
  const sampleStaff = sample ? isStaffType(sample.student?.personType) : false;
  const samplePos = sample?.positionSnapshot || (sampleStaff ? sample?.student?.position : '') || '';
  const sampleDept = sample?.departmentSnapshot || sample?.student?.department || '';
  const sampleName = sample?.fullNameSnapshot || sample?.student?.fullName || 'Nguyễn Văn A';
  const sampleCode = sample?.employeeCodeSnapshot || sample?.student?.studentNo || 'K001';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2.5 sm:p-4"
      onClick={() => !printing && !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[94vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Printer className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" />
              Thiết kế &amp; In Thẻ Đại biểu — <span className="truncate font-semibold text-sky-700 dark:text-sky-400">{conference.name}</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tùy chỉnh toàn bộ nền, màu sắc, tiêu đề, kích thước và lưu riêng cho từng Hội nghị.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5">
          {/* LEFT 7 COLS: Controls with 3 compact sub-tabs */}
          <div className="lg:col-span-7 space-y-3.5">
            {/* Sub-tabs */}
            <div className="flex gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {[
                { key: 'LAYOUT' as const, label: 'Nền, Màu & Khổ in', Icon: Palette },
                { key: 'TEXT' as const, label: 'Tiêu đề & Cỡ chữ', Icon: Type },
                { key: 'FIELDS' as const, label: 'Trường hiển thị & Phạm vi', Icon: Sliders },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEditorTab(key)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg font-semibold transition ${
                    editorTab === key
                      ? 'bg-white dark:bg-slate-900 text-[#1e3a5f] dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            {editorTab === 'LAYOUT' && (
              <div className="space-y-3.5">
                {/* Size preset */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Kích thước &amp; kiểu thẻ</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(BADGE_SIZE_PRESETS) as BadgePresetSize[]).map((k) => {
                      const sp = BADGE_SIZE_PRESETS[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => patchDesign({ sizePreset: k })}
                          className={`p-2.5 rounded-xl border text-left transition ${
                            design.sizePreset === k
                              ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="font-bold">{sp.label}</div>
                          <div className="text-[10px] opacity-80 mt-0.5">{sp.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preset Theme */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Bộ giao diện nền có sẵn</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {CONFERENCE_THEME_LIST.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => applyThemePreset(t.id)}
                        className={`p-2 rounded-xl border text-left transition flex items-center gap-2 ${
                          design.themeId === t.id && !design.customBgUrl
                            ? 'border-[#0b67b3] bg-sky-50/80 dark:bg-sky-950/40 ring-1 ring-[#0b67b3]'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-lg border border-slate-300 shrink-0 bg-cover bg-center"
                          style={t.bgImage ? { backgroundImage: `url(${t.bgImage})` } : { background: t.printHeaderBg }}
                        />
                        <span className="font-bold text-[11px] text-slate-900 dark:text-white leading-tight">{t.shortName}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Background Upload */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-200">Ảnh nền thẻ riêng cho Hội nghị này</div>
                    <div className="text-[11px] text-slate-500">
                      {design.customBgUrl ? 'Đang dùng ảnh nền tải lên riêng' : 'Tải ảnh nền thiết kế riêng (JPG/PNG/WEBP, tối đa 50MB)'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e3a5f] text-white font-semibold hover:bg-[#162d4a] disabled:opacity-50"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      {uploadingBg ? 'Đang tải...' : design.customBgUrl ? 'Đổi ảnh nền' : 'Tải ảnh nền'}
                    </button>
                    {design.customBgUrl && (
                      <button
                        type="button"
                        disabled={uploadingBg}
                        onClick={handleRemoveCustomBg}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 font-semibold hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Xóa
                      </button>
                    )}
                  </div>
                </div>

                {/* Custom Colors & Overlay Opacity */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={design.useCustomColors}
                      onChange={(e) => patchDesign({ useCustomColors: e.target.checked })}
                    />
                    <span>Tự chỉnh màu sắc chi tiết</span>
                  </label>
                  {design.useCustomColors && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                      {[
                        { key: 'headerBg' as const, label: 'Màu Header' },
                        { key: 'primaryColor' as const, label: 'Màu Tên' },
                        { key: 'accentColor' as const, label: 'Màu Ghế / Viền' },
                        { key: 'textColor' as const, label: 'Màu Chữ phụ' },
                      ].map((c) => (
                        <label key={c.key} className="flex flex-col gap-1">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">{c.label}</span>
                          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-white dark:bg-slate-900">
                            <input
                              type="color"
                              value={design[c.key]}
                              onChange={(e) => patchDesign({ [c.key]: e.target.value })}
                              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                            />
                            <span className="font-mono text-[10px] uppercase">{design[c.key]}</span>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                  <div>
                    <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <span>Độ mờ nền trắng khung nội dung (giúp đọc chữ rõ)</span>
                      <span className="font-mono">{design.overlayOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={98}
                      value={design.overlayOpacity}
                      onChange={(e) => patchDesign({ overlayOpacity: Number(e.target.value) })}
                      className="w-full accent-[#1e3a5f]"
                    />
                  </div>
                </div>
              </div>
            )}

            {editorTab === 'TEXT' && (
              <div className="space-y-3">
                <div>
                  <label className="block font-semibold mb-1">Tên đơn vị tổ chức (dòng trên cùng)</label>
                  <input
                    value={design.orgName}
                    onChange={(e) => patchDesign({ orgName: e.target.value })}
                    placeholder="VD: TRƯỜNG ĐẠI HỌC SƯ PHẠM TP.HCM"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Nhãn loại thẻ</label>
                    <input
                      value={design.badgeTitle}
                      onChange={(e) => patchDesign({ badgeTitle: e.target.value })}
                      placeholder="VD: THẺ ĐẠI BIỂU, THẺ KHÁCH MỜI..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Dòng tiêu đề phụ (tuỳ chọn)</label>
                    <input
                      value={design.subtitle}
                      onChange={(e) => patchDesign({ subtitle: e.target.value })}
                      placeholder="VD: NHIỆM KỲ 2026 – 2027"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ghi chú chân thẻ (tuỳ chọn)</label>
                  <input
                    value={design.footerNote}
                    onChange={(e) => patchDesign({ footerNote: e.target.value })}
                    placeholder="VD: Vui lòng đeo thẻ khi vào hội trường"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Cỡ chữ Tên đại biểu</span>
                      <span className="font-mono">{design.nameFontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={30}
                      value={design.nameFontSize}
                      onChange={(e) => patchDesign({ nameFontSize: Number(e.target.value) })}
                      className="w-full accent-[#1e3a5f]"
                    />
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Cỡ chữ Số ghế</span>
                      <span className="font-mono">{design.seatFontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={16}
                      max={38}
                      value={design.seatFontSize}
                      onChange={(e) => patchDesign({ seatFontSize: Number(e.target.value) })}
                      className="w-full accent-[#1e3a5f]"
                    />
                  </div>
                </div>
              </div>
            )}

            {editorTab === 'FIELDS' && (
              <div className="space-y-3.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Bật / tắt các thành phần trên thẻ</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'showLogo' as const, label: 'Logo Trường HCMUE' },
                      { key: 'showPhoto' as const, label: 'Ảnh chân dung đại biểu' },
                      { key: 'showRole' as const, label: 'Vai trò (VIP / Đại biểu)' },
                      { key: 'showPosition' as const, label: 'Chức vụ riêng Hội nghị' },
                      { key: 'showDepartment' as const, label: 'Đơn vị / Khoa / Phòng' },
                      { key: 'showSeat' as const, label: 'Vị trí ghế ngồi' },
                      { key: 'showQr' as const, label: 'Mã QR check-in' },
                      { key: 'showMeta' as const, label: 'Ngày, giờ & Địa điểm' },
                    ].map((f) => (
                      <label
                        key={f.key}
                        className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={design[f.key]}
                          onChange={(e) => patchDesign({ [f.key]: e.target.checked })}
                        />
                        <span className="font-medium">{f.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Phạm vi đại biểu xuất in</label>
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
              </div>
            )}
          </div>

          {/* RIGHT 5 COLS: Live Interactive Preview */}
          <div className="lg:col-span-5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-4 flex flex-col items-center justify-between gap-3">
            <div className="w-full flex items-center justify-between text-[11px]">
              <span className="uppercase tracking-wider font-bold text-slate-500">
                Xem trước ({sizeSpec.widthMm}×{sizeSpec.heightMm}mm)
              </span>
              {targetList.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPreviewIdx((i) => (i - 1 + targetList.length) % targetList.length)}
                    className="p-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                    title="Đại biểu trước"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <span className="font-mono text-[10px] px-1">
                    {(previewIdx % targetList.length) + 1}/{targetList.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewIdx((i) => (i + 1) % targetList.length)}
                    className="p-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                    title="Đại biểu tiếp theo"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {sample ? (
              <div
                className={`w-full ${sizeSpec.landscape ? 'max-w-[360px]' : 'max-w-[265px]'} rounded-xl text-slate-900 shadow-lg overflow-hidden border-2 bg-cover bg-center flex flex-col justify-between`}
                style={{
                  borderColor: sampleRole === 'VIP' ? '#d97706' : effectiveAccent,
                  ...(effectiveBgUrl ? { backgroundImage: `url(${effectiveBgUrl})` } : { background: theme.cssBackground }),
                }}
              >
                {/* Preview Header */}
                <div
                  className={`px-3 py-2 ${sizeSpec.landscape ? 'flex items-center justify-between gap-2 text-left' : 'text-center'}`}
                  style={{
                    background: sampleRole === 'VIP' ? 'linear-gradient(90deg, #b45309, #f59e0b)' : effectiveHeaderBg,
                    color: sampleRole === 'VIP' ? '#ffffff' : headerIsLight ? effectiveAccent : '#ffffff',
                    ...(headerIsLight && sampleRole !== 'VIP' ? { borderBottom: `2px solid ${effectiveAccent}` } : {}),
                  }}
                >
                  <div className={sizeSpec.landscape ? 'flex items-center gap-2 min-w-0' : ''}>
                    {design.showLogo && (
                      <div className={sizeSpec.landscape ? 'shrink-0' : 'flex justify-center mb-1'}>
                        <img src="/logo_hcmue.png" alt="HCMUE" className="w-7 h-7 object-contain rounded-md bg-white p-0.5 shadow-xs" />
                      </div>
                    )}
                    <div className="min-w-0">
                      {design.orgName && <div className="text-[8px] font-bold tracking-wider opacity-90 truncate">{design.orgName}</div>}
                      <div
                        className="text-[11px] font-extrabold leading-tight line-clamp-2"
                        style={headerIsLight && sampleRole !== 'VIP' ? { color: effectivePrimary } : undefined}
                      >
                        {conference.name}
                      </div>
                      {design.subtitle && !sizeSpec.landscape && <div className="text-[8.5px] font-bold opacity-90 mt-0.5">{design.subtitle}</div>}
                    </div>
                  </div>
                  {sizeSpec.landscape && design.badgeTitle && (
                    <span className="text-[8px] font-black px-2 py-0.5 rounded-full border border-current shrink-0">
                      {design.badgeTitle}
                    </span>
                  )}
                </div>

                {/* Preview Body */}
                <div
                  className={`m-2 rounded-lg p-3 ${sizeSpec.landscape ? 'flex items-center justify-between gap-2.5 text-left' : 'text-center space-y-1.5'}`}
                  style={{ backgroundColor: `rgba(255,255,255,${overlayAlpha})` }}
                >
                  {design.showPhoto && (
                    <div className={sizeSpec.landscape ? 'shrink-0' : 'flex justify-center'}>
                      {samplePhotoSrc && previewPhotoOk ? (
                        <img
                          src={samplePhotoSrc}
                          alt={sampleName}
                          onError={() => setPreviewPhotoOk(false)}
                          className="w-14 h-[70px] rounded-lg object-cover border-2 bg-white"
                          style={{ borderColor: effectiveAccent }}
                        />
                      ) : (
                        <div className="w-14 h-[70px] rounded-lg bg-[#1e3a5f] text-white font-bold flex items-center justify-center text-sm">
                          {getInitials(sampleName)}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-0.5">
                    {!sizeSpec.landscape && design.badgeTitle && (
                      <div className="text-[9px] font-black uppercase tracking-widest" style={{ color: effectiveAccent }}>
                        {design.badgeTitle}
                      </div>
                    )}
                    {design.showRole && (
                      <span className="inline-block px-2 py-0.5 rounded-full text-[8.5px] font-bold bg-sky-100 text-sky-700 uppercase">
                        {DELEGATE_ROLE_META[sampleRole].label}
                      </span>
                    )}
                    <div
                      className="font-black leading-tight pt-0.5 break-words"
                      style={{ color: effectivePrimary, fontSize: `${Math.max(13, Math.round(design.nameFontSize * 0.85))}px` }}
                    >
                      {sampleName}
                    </div>
                    {design.showPosition && samplePos && (
                      <div className="text-[10.5px] font-bold" style={{ color: effectiveAccent }}>
                        {samplePos}
                      </div>
                    )}
                    {design.showDepartment && sampleDept && (
                      <div className="text-[10.5px] font-medium" style={{ color: effectiveText }}>
                        {sampleDept}
                      </div>
                    )}
                  </div>

                  {sizeSpec.landscape && (design.showSeat || (design.showQr && previewQr)) && (
                    <div className="text-center border-l border-slate-300 pl-2.5 shrink-0">
                      {design.showSeat && (
                        <>
                          <div className="text-[7.5px] font-bold text-slate-500">GHẾ</div>
                          <div className="font-mono font-black leading-none" style={{ color: effectiveAccent, fontSize: `${Math.max(15, Math.round(design.seatFontSize * 0.8))}px` }}>
                            {sample.seatCode || 'TỰ DO'}
                          </div>
                        </>
                      )}
                      {design.showQr && previewQr && <img src={previewQr} alt="QR" className="w-11 h-11 rounded border border-slate-200 bg-white mx-auto mt-1" />}
                    </div>
                  )}
                </div>

                {/* Preview Portrait Footer */}
                {!sizeSpec.landscape && (design.showSeat || design.showQr || design.footerNote) && (
                  <div className="px-3 py-2 bg-white/95 border-t" style={{ borderColor: effectiveAccent }}>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        {design.showSeat && (
                          <>
                            <div className="text-[7.5px] font-bold text-slate-400">GHẾ NGỒI</div>
                            <div
                              className="font-mono font-black leading-none"
                              style={{ color: effectiveAccent, fontSize: `${Math.max(15, Math.round(design.seatFontSize * 0.85))}px` }}
                            >
                              {sample.seatCode || 'TỰ DO'}
                            </div>
                          </>
                        )}
                        <div className="font-mono text-[9px] text-slate-500 mt-0.5">{sampleCode}</div>
                      </div>
                      {design.showQr && previewQr && <img src={previewQr} alt="QR" className="w-12 h-12 rounded border border-slate-200 bg-white" />}
                    </div>
                    {design.footerNote && (
                      <div className="text-[8.5px] text-slate-500 text-center mt-1.5 pt-1 border-t border-dashed border-slate-200">
                        {design.footerNote}
                      </div>
                    )}
                  </div>
                )}

                {sizeSpec.landscape && design.footerNote && (
                  <div className="bg-white/95 text-center text-[8.5px] text-slate-500 py-1 px-2 border-t border-slate-200">
                    {design.footerNote}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-slate-400 py-10">Không có đại biểu nào trong phạm vi đã chọn</div>
            )}

            <div className="text-[11px] text-slate-500 text-center">
              Phạm vi in hiện tại: <strong className="text-slate-800 dark:text-white">{targetList.length.toLocaleString('vi-VN')}</strong> thẻ
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setDesign(getDefaultBadgeDesign(design.themeId))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Mặc định
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDesign}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-100 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Đang lưu...' : 'Lưu mẫu cho Hội nghị này'}
            </button>
            <button
              type="button"
              onClick={copyOnlinePortalLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-[#0b67b3] dark:text-sky-300 font-semibold hover:bg-sky-100"
            >
              <Copy className="h-3.5 w-3.5" /> Link Thẻ Online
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
