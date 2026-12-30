import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  FileUp,
  FlipHorizontal2,
  FolderArchive,
  ImagePlus,
  LayoutTemplate,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { exportBadgeCardPng, exportBadgeCardsZip } from '../utils/badgeExport';
import { DELEGATE_ROLE_META, getInitials, isStaffType, normalizeDelegateRole } from '../utils/conferenceHall';
import {
  BADGE_DESIGN_TEMPLATES,
  BADGE_FONT_OPTIONS,
  BADGE_SIZE_PRESETS,
  BadgeAlign,
  BadgeDesignConfig,
  BadgeFontFamily,
  BadgeHeaderStyle,
  BadgeLogoAlign,
  BadgePhotoShape,
  BadgePhotoSize,
  BadgePresetSize,
  CONFERENCE_THEME_LIST,
  ConferenceThemeId,
  getDefaultBadgeDesign,
  resolveBadgeDesign,
  resolveBadgeDimensions,
  resolveConferenceTheme,
  resolvePortalDesign,
  resolveRoleColors,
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
  const [editorTab, setEditorTab] = useState<'TEMPLATE' | 'STYLE' | 'TEXT' | 'FIELDS'>('TEMPLATE');
  const [design, setDesign] = useState<BadgeDesignConfig>(() => resolveBadgeDesign(conference.settings));
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [previewZoom, setPreviewZoom] = useState<85 | 100 | 115>(100);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewPhotoOk, setPreviewPhotoOk] = useState(true);
  const [previewQr, setPreviewQr] = useState('');
  const [lookupQr, setLookupQr] = useState('');
  const [printing, setPrinting] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const theme = useMemo(() => resolveConferenceTheme(design.themeId), [design.themeId]);
  const dims = useMemo(() => resolveBadgeDimensions(design), [design]);
  const isDoan = theme.id === 'DOAN_2026' && !design.customBgUrl;
  const fontCss = BADGE_FONT_OPTIONS[design.fontFamily]?.css || BADGE_FONT_OPTIONS.be_vietnam.css;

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
    QRCode.toDataURL(code, { width: 160, margin: 1 })
      .then(setPreviewQr)
      .catch(() => setPreviewQr(''));
  }, [sample]);

  useEffect(() => {
    const url = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}`;
    QRCode.toDataURL(url, { width: 160, margin: 1 })
      .then(setLookupQr)
      .catch(() => setLookupQr(''));
  }, [conference.code]);

  const effectiveBgUrl = design.customBgUrl || theme.bgImage || null;
  const overlayAlpha = (design.overlayOpacity / 100).toFixed(2);
  const effectiveText = design.useCustomColors ? design.textColor : '#334155';

  const getColorsForRole = (roleRaw?: string | null) => {
    const baseHeaderLight =
      design.headerStyle === 'transparent' || (isDoan && !design.useCustomColors && design.headerStyle !== 'solid');
    const baseHeaderBg = baseHeaderLight
      ? 'rgba(255,255,255,0.88)'
      : design.useCustomColors
      ? design.headerStyle === 'gradient'
        ? `linear-gradient(135deg, ${design.headerBg} 0%, ${design.accentColor} 100%)`
        : design.headerBg
      : design.headerStyle === 'solid'
      ? theme.primaryHex
      : theme.printHeaderBg;
    const base = {
      headerBg: baseHeaderBg,
      primary: design.useCustomColors
        ? design.primaryColor
        : theme.id === 'HCMUE_NAVY'
        ? '#0f172a'
        : theme.primaryHex,
      accent: design.useCustomColors ? design.accentColor : theme.accentHex,
      isHeaderLight: baseHeaderLight,
    };
    return resolveRoleColors(normalizeDelegateRole(roleRaw), design, base);
  };

  const patchDesign = (patch: Partial<BadgeDesignConfig>) => {
    setDesign((prev) => ({ ...prev, ...patch }));
  };

  const applyThemePreset = (nextThemeId: ConferenceThemeId) => {
    const def = getDefaultBadgeDesign(nextThemeId);
    setDesign((prev) => ({
      ...prev,
      themeId: nextThemeId,
      headerStyle: def.headerStyle,
      headerBg: def.headerBg,
      primaryColor: def.primaryColor,
      accentColor: def.accentColor,
      overlayOpacity: def.overlayOpacity,
      useCustomColors: false,
    }));
  };

  const handleSyncFromPortal = () => {
    const portal = resolvePortalDesign(conference.settings);
    const mappedTheme: ConferenceThemeId =
      portal.presetId === 'DOAN_2026'
        ? 'DOAN_2026'
        : portal.presetId === 'CEREMONIAL_GOLD'
        ? 'CEREMONIAL_GOLD'
        : 'HCMUE_NAVY';
    setDesign((prev) => ({
      ...prev,
      themeId: mappedTheme,
      customBgUrl: portal.customBgUrl || null,
      showLogo: portal.showSchoolLogo,
      extraLogos: [...(portal.extraLogos || [])].slice(0, 3),
      orgName: portal.orgName || prev.orgName,
      subtitle: portal.subtitle || prev.subtitle,
      fontFamily: portal.fontFamily,
      useCustomColors: portal.useCustomColors,
      primaryColor: portal.useCustomColors ? portal.primaryColor : prev.primaryColor,
      accentColor: portal.useCustomColors ? portal.accentColor : prev.accentColor,
    }));
    toast.success('Đã đồng bộ nền, logo & đơn vị từ Cổng Tra cứu');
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

  const handleUploadExtraLogo = async (file: File) => {
    if ((design.extraLogos || []).length >= 3) {
      toast.info('Tối đa 3 logo phụ ngoài Logo Trường HCMUE');
      return;
    }
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const res = await api.post(`/conferences/${conference.id}/badge-logo`, fd);
      const logoUrl = res.data?.logoUrl;
      if (logoUrl) {
        patchDesign({ extraLogos: [...(design.extraLogos || []), logoUrl].slice(0, 3) });
        toast.success('Đã thêm logo đơn vị lên thẻ');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Không thể tải logo phụ');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveExtraLogo = async (url: string) => {
    patchDesign({ extraLogos: (design.extraLogos || []).filter((x) => x !== url) });
    try {
      await api.delete(`/conferences/${conference.id}/badge-logo?url=${encodeURIComponent(url)}`);
    } catch {
      // ignore if file already deleted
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
    const url = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}`;
    navigator.clipboard?.writeText(url);
    toast.success('Đã sao chép đường dẫn Cổng Tra cứu & Thẻ Đại biểu Online');
  };

  const handleExportPresetJson = () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), badgeDesign: design };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mau-the-${conference.code}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Đã xuất file cấu hình mẫu thẻ (.json)');
  };

  const handleImportPresetJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const raw = parsed?.badgeDesign && typeof parsed.badgeDesign === 'object' ? parsed.badgeDesign : parsed;
      if (!raw || typeof raw !== 'object') throw new Error('File không hợp lệ');
      setDesign(resolveBadgeDesign({ badgeDesign: raw }));
      toast.success('Đã nhập cấu hình mẫu thẻ thành công');
    } catch {
      toast.error('File JSON mẫu thẻ không đúng định dạng');
    }
  };

  const handleExportSamplePng = async () => {
    if (!sample || exportingPng) return;
    setExportingPng(true);
    try {
      const staff = isStaffType(sample.student?.personType);
      await exportBadgeCardPng(
        conference,
        {
          personCode: sample.employeeCodeSnapshot || sample.student?.studentNo || 'HCMUE',
          fullName: sample.fullNameSnapshot || sample.student?.fullName || 'Đại biểu',
          department: sample.departmentSnapshot || sample.student?.department || null,
          position: sample.positionSnapshot || (staff ? sample.student?.position : null) || null,
          photoUrl: sample.photoUrl || null,
          personType: sample.student?.personType || null,
          delegateRole: sample.delegateRole || 'DELEGATE',
          seatCode: sample.seatCode || null,
        },
        design,
        previewSide
      );
      toast.success(`Đã xuất ảnh PNG 300 DPI (${previewSide === 'front' ? 'Mặt trước' : 'Mặt sau'})`);
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportBatchZip = async () => {
    if (!targetList.length || exportingZip) return;
    if (targetList.length > 300) {
      toast.info('Khuyến nghị lọc tối đa 300 đại biểu mỗi lần xuất ZIP để trình duyệt xử lý mượt nhất');
    }
    setExportingZip(true);
    setZipProgress(`0/${targetList.length}`);
    try {
      const delegates = targetList.map((p) => {
        const staff = isStaffType(p.student?.personType);
        return {
          personCode: p.employeeCodeSnapshot || p.student?.studentNo || 'HCMUE',
          fullName: p.fullNameSnapshot || p.student?.fullName || 'Đại biểu',
          department: p.departmentSnapshot || p.student?.department || null,
          position: p.positionSnapshot || (staff ? p.student?.position : null) || null,
          photoUrl: p.photoUrl || null,
          personType: p.student?.personType || null,
          delegateRole: p.delegateRole || 'DELEGATE',
          seatCode: p.seatCode || null,
        };
      });
      const count = await exportBadgeCardsZip(conference, delegates, design, (done, total) => {
        setZipProgress(`${done}/${total}`);
      });
      toast.success(`Đã xuất thành công ${count} ảnh thẻ 300 DPI vào tệp .ZIP`);
    } catch (e: any) {
      toast.error(e?.message || 'Không thể xuất bộ ảnh ZIP');
    } finally {
      setExportingZip(false);
      setZipProgress('');
    }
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
            const dataUrl = await QRCode.toDataURL(code, { width: 170, margin: 1 });
            qrMap.set(code, dataUrl);
          }
        }
      }

      const origin = window.location.origin;
      const absUrl = (u: string) => (u.startsWith('http') || u.startsWith('data:') ? u : `${origin}${u}`);
      const logoUrls = [
        ...(design.showLogo ? [`${origin}/logo_hcmue.png`] : []),
        ...(design.extraLogos || []).map(absUrl),
      ];
      const absBgUrl = effectiveBgUrl ? absUrl(effectiveBgUrl) : '';
      const backLookupQrData =
        design.enableBackSide && design.backShowLookupQr
          ? await QRCode.toDataURL(`${origin}/conference-seat/${encodeURIComponent(conference.code)}`, {
              width: 180,
              margin: 1,
            }).catch(() => '')
          : '';

      const dateStr = conference.eventDate ? formatDateVN(conference.eventDate) : '';
      const timeStr = conference.startTime
        ? `${conference.startTime}${conference.endTime ? ` - ${conference.endTime}` : ''}`
        : '';
      const metaLine = [dateStr, timeStr, conference.location || ''].filter(Boolean).join(' • ');

      const usableH = Math.max(80, 297 - design.printMarginMm * 2);
      const rowsPerPage = Math.max(
        1,
        Math.floor((usableH + design.printGapMm) / (dims.heightMm + design.printGapMm))
      );
      const cols = dims.cols;
      const perPage = Math.max(1, cols * rowsPerPage);

      const cropMarksHtml = design.showCropMarks
        ? `<span class="cm cm-tl"></span><span class="cm cm-tr"></span><span class="cm cm-bl"></span><span class="cm cm-br"></span>`
        : '';
      const lanyardHtml = design.showLanyardSlot ? `<div class="lanyard-slot"></div>` : '';

      const isCirclePhoto = design.photoShape === 'circle';
      const photoDimsPort =
        design.photoSize === 'lg'
          ? { w: isCirclePhoto ? 28 : 26, h: isCirclePhoto ? 28 : 32 }
          : design.photoSize === 'sm'
          ? { w: isCirclePhoto ? 19 : 17, h: isCirclePhoto ? 19 : 21 }
          : { w: isCirclePhoto ? 24 : 22, h: isCirclePhoto ? 24 : 27 };
      const photoDimsLand =
        design.photoSize === 'lg'
          ? { w: isCirclePhoto ? 22 : 21, h: isCirclePhoto ? 22 : 26 }
          : design.photoSize === 'sm'
          ? { w: isCirclePhoto ? 15 : 14, h: isCirclePhoto ? 15 : 18 }
          : { w: isCirclePhoto ? 19 : 18, h: isCirclePhoto ? 19 : 22 };
      const photoRadiusCss =
        isCirclePhoto ? '9999px' : design.photoShape === 'square' ? '0px' : '6px';

      const renderFrontCard = (p: BadgeParticipant) => {
        const code = p.employeeCodeSnapshot || p.student?.studentNo || '';
        const rawName = p.fullNameSnapshot || p.student?.fullName || '';
        const name = design.uppercaseName ? rawName.toUpperCase() : rawName;
        const dept = p.departmentSnapshot || p.student?.department || '';
        const role = normalizeDelegateRole(p.delegateRole);
        const roleMeta = DELEGATE_ROLE_META[role];
        const staff = isStaffType(p.student?.personType);
        const pos = p.positionSnapshot || (staff ? p.student?.position : '') || '';
        const seat = p.seatCode?.trim().toUpperCase() || '';
        const qrUrl = design.showQr ? qrMap.get(code) || '' : '';
        const rc = getColorsForRole(role);
        const photoRel = getParticipantPhotoSrc(p);
        const photoAbs = photoRel ? absUrl(photoRel) : '';

        const logosHtml = logoUrls.length
          ? `<div class="logo-row align-${design.logoAlign}">${logoUrls
              .map((u) => `<img class="c-logo-item" src="${u}" alt="Logo" />`)
              .join('')}</div>`
          : '';

        const headStyleAttr = `background:${rc.headerBg};color:${rc.isHeaderLight ? rc.accent : '#ffffff'};${
          rc.isHeaderLight ? `border-bottom:2px solid ${rc.accent};` : ''
        }`;
        const cardStyleAttr = `border:${design.borderWidth}px solid ${rc.accent};border-radius:${design.borderRadius}px;`;

        if (dims.landscape) {
          return `
            <div class="card-slot">
              ${cropMarksHtml}
              <div class="card card-land" style="${cardStyleAttr}">
                ${lanyardHtml}
                <div class="c-head-land" style="${headStyleAttr}">
                  <div class="c-head-left">
                    ${logoUrls.map((u) => `<img class="c-logo-sm" src="${u}" alt="Logo" />`).join('')}
                    <div>
                      ${design.orgName ? `<div class="c-org">${escapeHtml(design.orgName)}</div>` : ''}
                      <div class="c-conf" style="${rc.isHeaderLight ? `color:${rc.primary};` : ''}">${escapeHtml(conference.name)}</div>
                    </div>
                  </div>
                  ${design.badgeTitle ? `<div class="c-badge-pill">${escapeHtml(design.badgeTitle)}</div>` : ''}
                </div>
                <div class="c-land-body">
                  ${
                    design.showPhoto && photoAbs
                      ? `<img class="c-photo-land" style="border-color:${rc.accent}" src="${photoAbs}" alt="" onerror="this.style.display='none'" />`
                      : ''
                  }
                  <div class="c-land-info">
                    ${design.showRole ? `<div class="c-role role-${role.toLowerCase()}">${escapeHtml(roleMeta.label)}</div>` : ''}
                    <div class="c-name" style="color:${rc.primary}">${escapeHtml(name)}</div>
                    ${design.showPosition && pos ? `<div class="c-pos" style="color:${rc.accent}">${escapeHtml(pos)}</div>` : ''}
                    ${design.showDepartment && dept ? `<div class="c-dept">${escapeHtml(dept)}</div>` : ''}
                    ${
                      design.showCode || (design.showMeta && metaLine)
                        ? `<div class="c-code">${design.showCode ? `Mã: ${escapeHtml(code)}` : ''}${
                            design.showCode && design.showMeta && metaLine ? ' • ' : ''
                          }${design.showMeta && metaLine ? escapeHtml(metaLine) : ''}</div>`
                        : ''
                    }
                  </div>
                  ${
                    design.showSeat || qrUrl
                      ? `<div class="c-land-right">
                          ${
                            design.showSeat
                              ? `<div class="c-seat-lbl">VỊ TRÍ GHẾ</div><div class="c-seat-val" style="color:${rc.accent}">${escapeHtml(seat || 'TỰ DO')}</div>`
                              : ''
                          }
                          ${qrUrl ? `<img class="c-qr-land" src="${qrUrl}" alt="QR" />` : ''}
                        </div>`
                      : ''
                  }
                </div>
                ${design.footerNote ? `<div class="c-foot-note">${escapeHtml(design.footerNote)}</div>` : ''}
              </div>
            </div>`;
        }

        return `
          <div class="card-slot">
            ${cropMarksHtml}
            <div class="card card-port" style="${cardStyleAttr}">
              ${lanyardHtml}
              <div class="c-head-port" style="${headStyleAttr}">
                ${logosHtml}
                ${design.orgName ? `<div class="c-org">${escapeHtml(design.orgName)}</div>` : ''}
                <div class="c-conf" style="${rc.isHeaderLight ? `color:${rc.primary};` : ''}">${escapeHtml(conference.name)}</div>
                ${design.subtitle ? `<div class="c-sub-title">${escapeHtml(design.subtitle)}</div>` : ''}
                ${design.showMeta && metaLine ? `<div class="c-meta">${escapeHtml(metaLine)}</div>` : ''}
              </div>
              <div class="c-port-body align-body-${design.textAlign}">
                ${design.badgeTitle ? `<div class="c-title-tag" style="color:${rc.accent}">${escapeHtml(design.badgeTitle)}</div>` : ''}
                ${
                  design.showPhoto && photoAbs
                    ? `<img class="c-photo-port" style="border-color:${rc.accent}" src="${photoAbs}" alt="" onerror="this.style.display='none'" />`
                    : ''
                }
                ${design.showRole ? `<div class="c-role role-${role.toLowerCase()}">${escapeHtml(roleMeta.label)}</div>` : ''}
                <div class="c-name" style="color:${rc.primary}">${escapeHtml(name)}</div>
                ${design.showPosition && pos ? `<div class="c-pos" style="color:${rc.accent}">${escapeHtml(pos)}</div>` : ''}
                ${design.showDepartment && dept ? `<div class="c-dept">${escapeHtml(dept)}</div>` : ''}
              </div>
              ${
                design.showSeat || qrUrl || design.showCode || design.footerNote
                  ? `<div class="c-port-foot" style="border-top:1.5px solid ${rc.accent}">
                      <div class="c-foot-row">
                        <div>
                          ${
                            design.showSeat
                              ? `<div class="c-seat-lbl">GHẾ NGỒI</div><div class="c-seat-val" style="color:${rc.accent}">${escapeHtml(seat || 'TỰ DO')}</div>`
                              : ''
                          }
                          ${design.showCode ? `<div class="c-code">${escapeHtml(code)}</div>` : ''}
                        </div>
                        ${qrUrl ? `<img class="c-qr-port" src="${qrUrl}" alt="QR" />` : ''}
                      </div>
                      ${design.footerNote ? `<div class="c-foot-note-port">${escapeHtml(design.footerNote)}</div>` : ''}
                    </div>`
                  : ''
              }
            </div>
          </div>`;
      };

      const renderBackCard = (p: BadgeParticipant | null) => {
        if (!p) return `<div class="card-slot"></div>`;
        const rc = getColorsForRole(p.delegateRole);
        const linesHtml = String(design.backContent || '')
          .split(/\r?\n/)
          .map((ln) => `<p>${escapeHtml(ln) || '&nbsp;'}</p>`)
          .join('');
        return `
          <div class="card-slot">
            ${cropMarksHtml}
            <div class="card card-back" style="border:${design.borderWidth}px solid ${rc.accent};border-radius:${design.borderRadius}px;">
              ${lanyardHtml}
              <div class="c-back-panel">
                <div class="c-back-title" style="color:${rc.accent};border-bottom:1.5px solid ${rc.accent}">${escapeHtml(design.backTitle || 'CHƯƠNG TRÌNH & LƯU Ý')}</div>
                <div class="c-back-content">${linesHtml}</div>
                ${
                  backLookupQrData
                    ? `<div class="c-back-qr-wrap">
                        <img class="c-back-qr" src="${backLookupQrData}" alt="QR" />
                        <div class="c-back-qr-lbl">Quét QR tra cứu sơ đồ chỗ ngồi</div>
                      </div>`
                    : ''
                }
              </div>
            </div>
          </div>`;
      };

      // Build A4 sheets (interleave front & column-mirrored back sheets when 2-sided printing is enabled)
      const pagesHtml: string[] = [];
      for (let i = 0; i < targetList.length; i += perPage) {
        const chunk = targetList.slice(i, i + perPage);
        pagesHtml.push(`<section class="sheet">${chunk.map(renderFrontCard).join('\n')}</section>`);
        if (design.enableBackSide) {
          // Mirror left-right within each row so duplex flip aligns back to exact front card
          const padded: Array<BadgeParticipant | null> = [...chunk];
          while (padded.length % cols !== 0) padded.push(null);
          const mirrored: Array<BadgeParticipant | null> = [];
          for (let r = 0; r < padded.length; r += cols) {
            const rowSlice = padded.slice(r, r + cols).reverse();
            mirrored.push(...rowSlice);
          }
          pagesHtml.push(`<section class="sheet sheet-back">${mirrored.map(renderBackCard).join('\n')}</section>`);
        }
      }

      const win = window.open('', '_blank', 'width=1120,height=860');
      if (!win) {
        await appAlert({
          title: 'Trình duyệt đang chặn cửa sổ in',
          message: 'Vui lòng cho phép mở cửa sổ mới (popup) cho trang web này rồi bấm In lại.',
          tone: 'warning',
        });
        return;
      }

      const cardBgCss = absBgUrl ? `url('${absBgUrl}') center/cover no-repeat, #ffffff` : theme.cssBackground;

      win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>In thẻ đại biểu - ${escapeHtml(conference.code)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: ${fontCss}; background: #e2e8f0; color: ${effectiveText}; padding: 14px; }
  .toolbar { max-width: 210mm; margin: 0 auto 14px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; background: #fff; padding: 10px 14px; border-radius: 10px; border: 1px solid #cbd5e1; }
  .toolbar button { background: #1e3a5f; color: #fff; border: none; padding: 8px 18px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 13px; }
  .sheet { width: 210mm; min-height: 297mm; margin: 0 auto 14px; padding: ${design.printMarginMm}mm; background: #fff; box-shadow: 0 4px 18px rgba(15,23,42,0.12); display: grid; grid-template-columns: repeat(${cols}, ${dims.widthMm}mm); grid-auto-rows: ${dims.heightMm}mm; gap: ${design.printGapMm}mm; justify-content: center; align-content: start; page-break-after: always; break-after: page; }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .card-slot { position: relative; width: ${dims.widthMm}mm; height: ${dims.heightMm}mm; }
  .cm { position: absolute; width: 3.5mm; height: 3.5mm; pointer-events: none; }
  .cm-tl { top: -1.8mm; left: -1.8mm; border-top: 0.35mm solid #64748b; border-left: 0.35mm solid #64748b; }
  .cm-tr { top: -1.8mm; right: -1.8mm; border-top: 0.35mm solid #64748b; border-right: 0.35mm solid #64748b; }
  .cm-bl { bottom: -1.8mm; left: -1.8mm; border-bottom: 0.35mm solid #64748b; border-left: 0.35mm solid #64748b; }
  .cm-br { bottom: -1.8mm; right: -1.8mm; border-bottom: 0.35mm solid #64748b; border-right: 0.35mm solid #64748b; }

  .card { position: relative; width: 100%; height: 100%; background: ${cardBgCss}; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; }
  .lanyard-slot { position: absolute; top: 2.8mm; left: 50%; transform: translateX(-50%); width: 14mm; height: 2.8mm; border-radius: 999px; border: 0.35mm dashed rgba(100,116,139,0.55); background: rgba(255,255,255,0.45); z-index: 5; }

  .c-head-port { padding: ${design.showLanyardSlot ? '7mm' : '3mm'} 3.5mm 2.5mm; text-align: center; }
  .logo-row { display: flex; align-items: center; gap: 2mm; margin-bottom: 1.5mm; }
  .logo-row.align-left { justify-content: flex-start; }
  .logo-row.align-center { justify-content: center; }
  .logo-row.align-right { justify-content: flex-end; }
  .c-logo-item { width: ${Math.round(design.logoSize * 0.29)}mm; height: ${Math.round(design.logoSize * 0.29)}mm; object-fit: contain; background: #fff; border-radius: 1.4mm; padding: 0.5mm; }
  .c-org { font-size: 8px; font-weight: 800; letter-spacing: 0.6px; opacity: 0.92; }
  .c-conf { font-size: 10.5px; font-weight: 800; margin-top: 1.5px; line-height: 1.2; }
  .c-sub-title { font-size: 8.5px; font-weight: 700; margin-top: 1.5px; opacity: 0.9; }
  .c-meta { font-size: 7.8px; opacity: 0.85; margin-top: 2px; }

  .c-port-body { flex: 1; margin: 2mm 2.5mm; padding: 2.5mm 3mm; border-radius: 2.2mm; background: rgba(255,255,255,${overlayAlpha}); display: flex; flex-direction: column; justify-content: center; gap: 1.3mm; }
  .c-port-body.align-body-center { text-align: center; align-items: center; }
  .c-port-body.align-body-left { text-align: left; align-items: flex-start; }
  .c-title-tag { font-size: 8.5px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; }
  .c-photo-port { width: ${photoDimsPort.w}mm; height: ${photoDimsPort.h}mm; object-fit: cover; border-radius: ${photoRadiusCss}; border: 0.6mm solid; background: #fff; }
  .c-role { display: inline-block; padding: 1.5px 8px; border-radius: 999px; font-size: 8.5px; font-weight: 800; text-transform: uppercase; background: #e0f2fe; color: #0369a1; }
  .c-role.role-vip { background: #fef3c7; color: #b45309; border: 1px solid #f59e0b; }
  .c-role.role-speaker { background: #ede9fe; color: #6d28d9; border: 1px solid #8b5cf6; }
  .c-role.role-organizer { background: #d1fae5; color: #047857; border: 1px solid #10b981; }
  .c-name { font-size: ${design.nameFontSize}px; font-weight: 900; line-height: 1.16; }
  .c-pos { font-size: 10.5px; font-weight: 700; }
  .c-dept { font-size: 10.5px; font-weight: 600; color: ${effectiveText}; }

  .c-port-foot { background: rgba(255,255,255,0.95); padding: 2mm 3mm; }
  .c-foot-row { display: flex; align-items: center; justify-content: space-between; gap: 2.5mm; }
  .c-seat-lbl { font-size: 7.5px; font-weight: 800; color: #64748b; letter-spacing: 0.6px; }
  .c-seat-val { font-family: monospace; font-size: ${design.seatFontSize}px; font-weight: 900; line-height: 1.05; }
  .c-code { font-family: monospace; font-size: 9px; color: #475569; margin-top: 1.5px; }
  .c-qr-port { width: 17mm; height: 17mm; border-radius: 1.2mm; border: 0.3mm solid #e2e8f0; background: #fff; }
  .c-foot-note-port { font-size: 7.5px; color: #64748b; text-align: center; margin-top: 1.2mm; border-top: 0.3mm dashed #cbd5e1; padding-top: 1mm; }

  .c-head-land { padding: ${design.showLanyardSlot ? '6mm' : '2.2mm'} 3mm 2mm; display: flex; align-items: center; justify-content: space-between; gap: 2.5mm; }
  .c-head-left { display: flex; align-items: center; gap: 2mm; min-width: 0; }
  .c-logo-sm { width: ${Math.max(6, Math.round(design.logoSize * 0.22))}mm; height: ${Math.max(6, Math.round(design.logoSize * 0.22))}mm; object-fit: contain; background: #fff; border-radius: 1.2mm; padding: 0.4mm; flex-shrink: 0; }
  .c-badge-pill { font-size: 8px; font-weight: 900; padding: 1.5px 6px; border-radius: 999px; background: rgba(255,255,255,0.22); border: 1px solid currentColor; white-space: nowrap; }
  .c-land-body { flex: 1; margin: 1.5mm 2mm; padding: 2mm 3mm; border-radius: 2mm; background: rgba(255,255,255,${overlayAlpha}); display: flex; align-items: center; justify-content: space-between; gap: 3mm; }
  .c-photo-land { width: ${photoDimsLand.w}mm; height: ${photoDimsLand.h}mm; object-fit: cover; border-radius: ${photoRadiusCss}; border: 0.5mm solid; background: #fff; flex-shrink: 0; }
  .c-land-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1mm; }
  .c-land-right { text-align: center; border-left: 0.35mm solid #cbd5e1; padding-left: 2.5mm; flex-shrink: 0; min-width: 22mm; }
  .c-qr-land { width: 14mm; height: 14mm; margin-top: 1mm; background: #fff; border-radius: 1mm; }
  .c-foot-note { background: rgba(255,255,255,0.94); text-align: center; font-size: 7.5px; color: #475569; padding: 1mm 2.5mm; border-top: 0.3mm solid #e2e8f0; }

  .c-back-panel { flex: 1; margin: ${design.showLanyardSlot ? '7mm' : '3mm'} 3mm 3mm; padding: 3.5mm; border-radius: 2.5mm; background: rgba(255,255,255,0.94); display: flex; flex-direction: column; justify-content: space-between; gap: 2mm; }
  .c-back-title { font-size: 10px; font-weight: 900; text-align: center; padding-bottom: 1.5mm; text-transform: uppercase; letter-spacing: 0.6px; }
  .c-back-content { flex: 1; font-size: 9px; line-height: 1.48; color: #1e293b; }
  .c-back-content p { margin-bottom: 1.2mm; }
  .c-back-qr-wrap { text-align: center; border-top: 0.3mm dashed #cbd5e1; padding-top: 2mm; }
  .c-back-qr { width: 20mm; height: 20mm; background: #fff; border-radius: 1.5mm; }
  .c-back-qr-lbl { font-size: 7.8px; font-weight: 700; color: #475569; margin-top: 1mm; }

  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none; }
    .sheet { margin: 0; box-shadow: none; width: auto; min-height: auto; }
    @page { size: A4 portrait; margin: 0; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>${escapeHtml(conference.name)}</strong> — ${targetList.length} thẻ (${escapeHtml(dims.label)}, ${pagesHtml.length} trang A4${design.enableBackSide ? ', in 2 mặt tự đảo cột' : ''})
    </div>
    <button id="hcmue-print-btn" type="button">In ngay (${targetList.length} thẻ)</button>
  </div>
  ${pagesHtml.join('\n')}
</body>
</html>`);
      win.document.close();
      win.document.getElementById('hcmue-print-btn')?.addEventListener('click', () => win.print());
      setTimeout(() => win.print(), 450);
    } finally {
      setPrinting(false);
    }
  };

  const sampleRole = sample ? normalizeDelegateRole(sample.delegateRole) : 'DELEGATE';
  const sampleStaff = sample ? isStaffType(sample.student?.personType) : false;
  const samplePos = sample?.positionSnapshot || (sampleStaff ? sample?.student?.position : '') || '';
  const sampleDept = sample?.departmentSnapshot || sample?.student?.department || '';
  const sampleRawName = sample?.fullNameSnapshot || sample?.student?.fullName || 'Nguyễn Văn A';
  const sampleName = design.uppercaseName ? sampleRawName.toUpperCase() : sampleRawName;
  const sampleCode = sample?.employeeCodeSnapshot || sample?.student?.studentNo || 'K001';
  const previewColors = getColorsForRole(sampleRole);
  const previewLogos = [
    ...(design.showLogo ? ['/logo_hcmue.png'] : []),
    ...(design.extraLogos || []),
  ];
  const photoPreviewCls =
    design.photoShape === 'circle'
      ? design.photoSize === 'lg'
        ? 'w-16 h-16'
        : design.photoSize === 'sm'
        ? 'w-11 h-11'
        : 'w-14 h-14'
      : design.photoSize === 'lg'
      ? 'w-16 h-20'
      : design.photoSize === 'sm'
      ? 'w-11 h-14'
      : 'w-14 h-[70px]';
  const photoPreviewRadius =
    design.photoShape === 'circle'
      ? 'rounded-full'
      : design.photoShape === 'square'
      ? 'rounded-none'
      : 'rounded-lg';
  const rolePreviewBadgeCls =
    sampleRole === 'VIP'
      ? 'bg-amber-100 text-amber-800 border border-amber-400'
      : sampleRole === 'SPEAKER'
      ? 'bg-violet-100 text-violet-800 border border-violet-300'
      : sampleRole === 'ORGANIZER'
      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
      : 'bg-sky-100 text-sky-700';

  const usableHPreview = Math.max(80, 297 - design.printMarginMm * 2);
  const rowsPerPagePreview = Math.max(
    1,
    Math.floor((usableHPreview + design.printGapMm) / (dims.heightMm + design.printGapMm))
  );
  const cardsPerA4Preview = Math.max(1, dims.cols * rowsPerPagePreview);
  const frontPagesPreview = Math.max(1, Math.ceil(Math.max(1, targetList.length) / cardsPerA4Preview));
  const totalPagesPreview = design.enableBackSide ? frontPagesPreview * 2 : frontPagesPreview;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
      onClick={() => !printing && !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[95vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Printer className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400 shrink-0" />
              Studio Thiết kế &amp; In Thẻ Đại biểu — <span className="truncate text-sky-700 dark:text-sky-400">{conference.name}</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tùy biến toàn diện (đa logo, ảnh nền, màu theo vai trò, in 2 mặt, vạch cắt, xuất PNG 300 DPI) và lưu riêng cho Hội nghị này.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5">
          {/* LEFT 7 COLS: 4 Organized Tabs */}
          <div className="lg:col-span-7 space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              {[
                { key: 'TEMPLATE' as const, label: 'Mẫu & Khổ in', Icon: LayoutTemplate },
                { key: 'STYLE' as const, label: 'Nền, Logo & Màu', Icon: Palette },
                { key: 'TEXT' as const, label: 'Chữ & Ảnh', Icon: Type },
                { key: 'FIELDS' as const, label: 'Trường & Mặt sau', Icon: Sliders },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setEditorTab(key)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg font-semibold transition ${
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

            {/* TAB 1: TEMPLATES, SIZE & PRINT PRODUCTION */}
            {editorTab === 'TEMPLATE' && (
              <div key="badge-tab-tpl" className="space-y-3.5 hcmue-tab-enter">
                <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-200">Mẫu dựng sẵn (1-Click áp dụng nhanh)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={jsonInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleImportPresetJson(f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleExportPresetJson}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      <FileDown className="h-3 w-3" /> Xuất mẫu JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      <FileUp className="h-3 w-3" /> Nhập JSON
                    </button>
                  </div>
                </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {BADGE_DESIGN_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          patchDesign(tpl.patch);
                          toast.success(`Đã áp dụng mẫu "${tpl.name}"`);
                        }}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0b67b3] hover:bg-sky-50/40 dark:hover:bg-slate-800 text-left flex items-center gap-2.5 transition"
                      >
                        <span className="w-9 h-9 rounded-lg border border-slate-300 shrink-0" style={{ background: tpl.swatch }} />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white truncate">{tpl.name}</div>
                          <div className="text-[10.5px] text-slate-500 truncate">{tpl.summary}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Kích thước thẻ (mm)</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(Object.keys(BADGE_SIZE_PRESETS) as Array<Exclude<BadgePresetSize, 'CUSTOM'>>).map((k) => {
                      const sp = BADGE_SIZE_PRESETS[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => patchDesign({ sizePreset: k, customWidthMm: sp.widthMm, customHeightMm: sp.heightMm })}
                          className={`p-2 rounded-xl border text-left transition ${
                            design.sizePreset === k
                              ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="font-bold text-[11.5px]">{sp.label}</div>
                          <div className="text-[10px] opacity-80 mt-0.5">{sp.desc}</div>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => patchDesign({ sizePreset: 'CUSTOM' })}
                      className={`p-2 rounded-xl border text-left transition ${
                        design.sizePreset === 'CUSTOM'
                          ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-bold text-[11.5px]">Tự nhập kích thước</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{design.customWidthMm}×{design.customHeightMm} mm</div>
                    </button>
                  </div>

                  {design.sizePreset === 'CUSTOM' && (
                    <div className="mt-2 grid grid-cols-2 gap-2.5 rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30 p-3">
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">Chiều rộng (mm: 50–200)</label>
                        <input
                          type="number"
                          min={50}
                          max={200}
                          value={design.customWidthMm}
                          onChange={(e) => patchDesign({ customWidthMm: Number(e.target.value) })}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">Chiều cao (mm: 45–270)</label>
                        <input
                          type="number"
                          min={45}
                          max={270}
                          value={design.customHeightMm}
                          onChange={(e) => patchDesign({ customHeightMm: Number(e.target.value) })}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Print Production Controls */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-800 dark:text-slate-200">Cài đặt xuất bản in A4 (chuẩn nhà in)</div>
                    <span className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-[#0b67b3] dark:text-sky-300 font-semibold text-[10.5px]">
                      {dims.cols} cột × {rowsPerPagePreview} hàng = {cardsPerA4Preview} thẻ/A4 · {totalPagesPreview} trang{design.enableBackSide ? ' (2 mặt)' : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Khoảng cách thẻ (mm): {design.printGapMm}</label>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        value={design.printGapMm}
                        onChange={(e) => patchDesign({ printGapMm: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Lề trang A4 (mm): {design.printMarginMm}</label>
                      <input
                        type="range"
                        min={4}
                        max={18}
                        value={design.printMarginMm}
                        onChange={(e) => patchDesign({ printMarginMm: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-2 pt-0.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={design.showCropMarks}
                        onChange={(e) => patchDesign({ showCropMarks: e.target.checked })}
                      />
                      <span>Hiện vạch cắt 4 góc (Crop Marks)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={design.showLanyardSlot}
                        onChange={(e) => patchDesign({ showLanyardSlot: e.target.checked })}
                      />
                      <span>Chừa khe lỗ bấm dây đeo phía trên</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: BACKGROUND, MULTI-LOGO & COLORS */}
            {editorTab === 'STYLE' && (
              <div key="badge-tab-style" className="space-y-3.5 hcmue-tab-enter">
                {/* Multi-logo manager */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      Hàng Logo trên thẻ (Logo Trường + tối đa 3 logo đơn vị)
                    </div>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUploadExtraLogo(f);
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo || (design.extraLogos || []).length >= 3}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1e3a5f] text-white font-semibold disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" /> {uploadingLogo ? 'Đang tải...' : 'Thêm logo đơn vị'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={design.showLogo}
                        onChange={(e) => patchDesign({ showLogo: e.target.checked })}
                      />
                      <img src="/logo_hcmue.png" alt="HCMUE" className="w-5 h-5 object-contain" />
                      <span className="font-semibold">Logo Trường</span>
                    </label>
                    {(design.extraLogos || []).map((u, idx) => (
                      <div
                        key={u}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900"
                      >
                        <img src={u} alt={`Logo ${idx + 1}`} className="w-6 h-6 object-contain" />
                        <button
                          type="button"
                          onClick={() => void handleRemoveExtraLogo(u)}
                          className="text-rose-500 hover:text-rose-700 p-0.5"
                          title="Xóa logo này"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cỡ logo: {design.logoSize}px</label>
                      <input
                        type="range"
                        min={20}
                        max={52}
                        value={design.logoSize}
                        onChange={(e) => patchDesign({ logoSize: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Căn hàng logo</label>
                      <div className="grid grid-cols-3 gap-1">
                        {(['left', 'center', 'right'] as BadgeLogoAlign[]).map((al) => (
                          <button
                            key={al}
                            type="button"
                            onClick={() => patchDesign({ logoAlign: al })}
                            className={`py-1 rounded-lg border font-semibold ${
                              design.logoAlign === al
                                ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {al === 'left' ? 'Trái' : al === 'center' ? 'Giữa' : 'Phải'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Preset Theme & Custom Background */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-800 dark:text-slate-200">Nền thẻ &amp; Kiểu đầu thẻ</div>
                    <button
                      type="button"
                      onClick={handleSyncFromPortal}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-[#0b67b3] dark:text-sky-300 font-semibold text-[11px]"
                    >
                      <RefreshCw className="h-3 w-3" /> Đồng bộ từ Cổng Tra cứu
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {CONFERENCE_THEME_LIST.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => applyThemePreset(t.id)}
                        className={`p-2 rounded-xl border text-left transition flex items-center gap-2 ${
                          design.themeId === t.id && !design.customBgUrl
                            ? 'border-[#0b67b3] bg-sky-50/80 dark:bg-sky-950/40 ring-1 ring-[#0b67b3]'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-md border border-slate-300 shrink-0 bg-cover bg-center"
                          style={t.bgImage ? { backgroundImage: `url(${t.bgImage})` } : { background: t.printHeaderBg }}
                        />
                        <span className="font-bold text-[11px] truncate">{t.shortName}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500">
                      {design.customBgUrl ? 'Đang dùng ảnh nền tải riêng' : 'Hoặc tải ảnh nền thiết kế riêng (tối đa 50MB)'}
                    </span>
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1e3a5f] text-white font-semibold"
                      >
                        <ImagePlus className="h-3.5 w-3.5" /> {uploadingBg ? 'Đang tải...' : 'Tải ảnh nền riêng'}
                      </button>
                      {design.customBgUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveCustomBg}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 text-rose-600 font-semibold"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Xóa
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    {(
                      [
                        ['gradient', 'Header Gradient'],
                        ['solid', 'Header Đơn sắc'],
                        ['transparent', 'Header Nền sáng'],
                      ] as Array<[BadgeHeaderStyle, string]>
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => patchDesign({ headerStyle: k })}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold ${
                          design.headerStyle === k
                            ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Colors, Border & Role Coding */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer font-bold">
                      <input
                        type="checkbox"
                        checked={design.useCustomColors}
                        onChange={(e) => patchDesign({ useCustomColors: e.target.checked })}
                      />
                      <span>Tự chọn 4 màu chi tiết</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-amber-700 dark:text-amber-400">
                      <input
                        type="checkbox"
                        checked={design.roleColorCoding}
                        onChange={(e) => patchDesign({ roleColorCoding: e.target.checked })}
                      />
                      <span>Đổi màu tự động theo vai trò (VIP/BTC/Khách mời)</span>
                    </label>
                  </div>

                  {design.useCustomColors && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { key: 'headerBg' as const, label: 'Header' },
                        { key: 'primaryColor' as const, label: 'Tên đại biểu' },
                        { key: 'accentColor' as const, label: 'Số ghế / Viền' },
                        { key: 'textColor' as const, label: 'Chữ phụ' },
                      ].map((c) => (
                        <label key={c.key} className="flex flex-col gap-1">
                          <span className="text-[11px] text-slate-500 font-semibold">{c.label}</span>
                          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-1">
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

                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Lớp phủ: {design.overlayOpacity}%</div>
                      <input
                        type="range"
                        min={0}
                        max={98}
                        value={design.overlayOpacity}
                        onChange={(e) => patchDesign({ overlayOpacity: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Bo góc: {design.borderRadius}px</div>
                      <input
                        type="range"
                        min={0}
                        max={18}
                        value={design.borderRadius}
                        onChange={(e) => patchDesign({ borderRadius: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">Viền: {design.borderWidth}px</div>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.5}
                        value={design.borderWidth}
                        onChange={(e) => patchDesign({ borderWidth: Number(e.target.value) })}
                        className="w-full accent-[#1e3a5f]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: TYPOGRAPHY, TEXTS & PORTRAIT STYLE */}
            {editorTab === 'TEXT' && (
              <div key="badge-tab-text" className="space-y-3 hcmue-tab-enter">
                <div>
                  <label className="block font-semibold mb-1">Đơn vị tổ chức (dòng trên cùng)</label>
                  <input
                    value={design.orgName}
                    onChange={(e) => patchDesign({ orgName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">Nhãn loại thẻ</label>
                    <input
                      value={design.badgeTitle}
                      onChange={(e) => patchDesign({ badgeTitle: e.target.value })}
                      placeholder="THẺ ĐẠI BIỂU"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Tiêu đề phụ / Nhiệm kỳ</label>
                    <input
                      value={design.subtitle}
                      onChange={(e) => patchDesign({ subtitle: e.target.value })}
                      placeholder="VD: NHIỆM KỲ 2026 – 2027"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ghi chú chân thẻ</label>
                  <input
                    value={design.footerNote}
                    onChange={(e) => patchDesign({ footerNote: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">Kiểu chữ (Font)</label>
                    <select
                      value={design.fontFamily}
                      onChange={(e) => patchDesign({ fontFamily: e.target.value as BadgeFontFamily })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2"
                    >
                      {(Object.keys(BADGE_FONT_OPTIONS) as BadgeFontFamily[]).map((fk) => (
                        <option key={fk} value={fk}>
                          {BADGE_FONT_OPTIONS[fk].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col justify-between">
                    <label className="block font-semibold mb-1">Căn lề &amp; Kiểu tên</label>
                    <div className="flex items-center gap-2">
                      {(['center', 'left'] as BadgeAlign[]).map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => patchDesign({ textAlign: a })}
                          className={`flex-1 py-2 rounded-lg border font-semibold ${
                            design.textAlign === a ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {a === 'center' ? 'Căn giữa' : 'Căn trái'}
                        </button>
                      ))}
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={design.uppercaseName}
                          onChange={(e) => patchDesign({ uppercaseName: e.target.checked })}
                        />
                        <span className="font-semibold">IN HOA</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
                    <div className="flex justify-between font-semibold mb-1">
                      <span>Cỡ chữ Tên</span>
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
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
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

                {/* Portrait photo styling */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={design.showPhoto}
                      onChange={(e) => patchDesign({ showPhoto: e.target.checked })}
                    />
                    <span>Hiển thị Ảnh chân dung đại biểu trên thẻ</span>
                  </label>
                  {design.showPhoto && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-500 mb-1">Hình dạng khung ảnh</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['rounded', 'Bo góc'],
                              ['circle', 'Tròn'],
                              ['square', 'Vuông'],
                            ] as Array<[BadgePhotoShape, string]>
                          ).map(([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => patchDesign({ photoShape: k })}
                              className={`py-1 rounded-lg border font-semibold ${
                                design.photoShape === k ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-500 mb-1">Kích thước ảnh</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['sm', 'Nhỏ'],
                              ['md', 'Vừa'],
                              ['lg', 'Lớn'],
                            ] as Array<[BadgePhotoSize, string]>
                          ).map(([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => patchDesign({ photoSize: k })}
                              className={`py-1 rounded-lg border font-semibold ${
                                design.photoSize === k ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white' : 'border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: FIELDS, BACK SIDE (2-SIDED) & SCOPE */}
            {editorTab === 'FIELDS' && (
              <div key="badge-tab-fields" className="space-y-3.5 hcmue-tab-enter">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Thành phần hiển thị trên mặt trước</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {[
                      { key: 'showLogo' as const, label: 'Logo Trường' },
                      { key: 'showPhoto' as const, label: 'Ảnh chân dung' },
                      { key: 'showRole' as const, label: 'Vai trò đại biểu' },
                      { key: 'showPosition' as const, label: 'Chức vụ' },
                      { key: 'showDepartment' as const, label: 'Đơn vị / Khoa' },
                      { key: 'showCode' as const, label: 'Mã số (MSSV/CB)' },
                      { key: 'showSeat' as const, label: 'Vị trí ghế' },
                      { key: 'showQr' as const, label: 'Mã QR check-in' },
                      { key: 'showMeta' as const, label: 'Ngày giờ & Địa điểm' },
                    ].map((f) => (
                      <label
                        key={f.key}
                        className="flex items-center gap-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={design[f.key]}
                          onChange={(e) => patchDesign({ [f.key]: e.target.checked })}
                        />
                        <span className="font-medium truncate">{f.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Back Side 2-Sided Card Config */}
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-bold text-indigo-900 dark:text-indigo-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={design.enableBackSide}
                        onChange={(e) => {
                          patchDesign({ enableBackSide: e.target.checked });
                          if (e.target.checked) setPreviewSide('back');
                          else setPreviewSide('front');
                        }}
                      />
                      <span>Bật Mặt sau thẻ (In 2 mặt A4 tự động khớp đối xứng)</span>
                    </label>
                  </div>
                  {design.enableBackSide && (
                    <div className="space-y-2">
                      <input
                        value={design.backTitle}
                        onChange={(e) => patchDesign({ backTitle: e.target.value })}
                        placeholder="Tiêu đề mặt sau (VD: CHƯƠNG TRÌNH & LƯU Ý)"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold"
                      />
                      <textarea
                        rows={4}
                        value={design.backContent}
                        onChange={(e) => patchDesign({ backContent: e.target.value })}
                        placeholder="Nhập chương trình làm việc, nội quy, hướng dẫn Wi-Fi..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                      />
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={design.backShowLookupQr}
                          onChange={(e) => patchDesign({ backShowLookupQr: e.target.checked })}
                        />
                        <span>Nhúng mã QR tra cứu sơ đồ chỗ ngồi ở mặt sau</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Print Scope */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">Phạm vi đại biểu xuất in</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {[
                      ...(preselectedIds.length > 0
                        ? [{ key: 'SELECTED' as const, label: `Đang chọn (${preselectedIds.length})` }]
                        : []),
                      { key: 'ALL' as const, label: `Toàn bộ danh sách (${participants.length})` },
                      {
                        key: 'VIP_SPEAKER' as const,
                        label: `VIP & Khách mời (${participants.filter((p) => ['VIP', 'SPEAKER'].includes(normalizeDelegateRole(p.delegateRole))).length})`,
                      },
                      {
                        key: 'SEATED' as const,
                        label: `Đã gán ghế (${participants.filter((p) => Boolean(p.seatCode?.trim())).length})`,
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

          {/* RIGHT 5 COLS: Sticky Interactive Live Preview Studio */}
          <div className="lg:col-span-5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-4 flex flex-col items-center justify-between gap-3">
            {/* Preview Top Controls */}
            <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewSide('front')}
                  className={`px-2 py-1 rounded-md font-bold ${
                    previewSide === 'front' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Mặt trước
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!design.enableBackSide) patchDesign({ enableBackSide: true });
                    setPreviewSide('back');
                  }}
                  className={`px-2 py-1 rounded-md font-bold inline-flex items-center gap-1 ${
                    previewSide === 'back' ? 'bg-[#1e3a5f] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <FlipHorizontal2 className="h-3 w-3" /> Mặt sau
                </button>
              </div>

              <div className="flex items-center gap-1">
                {([85, 100, 115] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setPreviewZoom(z)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                      previewZoom === z
                        ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {z}%
                  </button>
                ))}
              </div>
            </div>

            {/* Live Card Stage */}
            <div className="flex-1 w-full flex items-center justify-center py-2 overflow-hidden">
              {sample ? (
                <div
                  key={previewSide}
                  style={{
                    transform: `scale(${previewZoom / 100})`,
                    transformOrigin: 'center',
                    fontFamily: fontCss,
                  }}
                  className="transition-transform duration-200 w-full flex justify-center hcmue-card-flip"
                >
                  {previewSide === 'back' ? (
                    <div
                      className={`relative w-full ${dims.landscape ? 'max-w-[360px] min-h-[210px]' : 'max-w-[270px] min-h-[365px]'} text-slate-900 shadow-xl overflow-hidden bg-cover bg-center flex flex-col`}
                      style={{
                        border: `${design.borderWidth}px solid ${previewColors.accent}`,
                        borderRadius: `${design.borderRadius}px`,
                        ...(effectiveBgUrl ? { backgroundImage: `url(${effectiveBgUrl})` } : { background: theme.cssBackground }),
                      }}
                    >
                      {design.showLanyardSlot && (
                        <div className="mx-auto mt-2 w-12 h-2 rounded-full border border-dashed border-slate-500/60 bg-white/60" />
                      )}
                      <div className="flex-1 m-2.5 p-3 rounded-lg bg-white/94 flex flex-col justify-between gap-2">
                        <div
                          className="text-center text-[11px] font-black uppercase pb-1.5 border-b"
                          style={{ color: previewColors.accent, borderColor: previewColors.accent }}
                        >
                          {design.backTitle || 'CHƯƠNG TRÌNH & LƯU Ý'}
                        </div>
                        <div className="flex-1 text-[10px] leading-relaxed text-slate-700 whitespace-pre-line">
                          {design.backContent || 'Chưa có nội dung mặt sau.'}
                        </div>
                        {design.backShowLookupQr && lookupQr && (
                          <div className="text-center pt-2 border-t border-dashed border-slate-200">
                            <img src={lookupQr} alt="QR tra cứu" className="w-16 h-16 mx-auto rounded bg-white p-0.5 border border-slate-200" />
                            <div className="text-[9px] font-bold text-slate-500 mt-1">Quét QR tra cứu sơ đồ chỗ ngồi</div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`relative w-full ${dims.landscape ? 'max-w-[360px]' : 'max-w-[270px]'} text-slate-900 shadow-xl overflow-hidden bg-cover bg-center flex flex-col justify-between`}
                      style={{
                        border: `${design.borderWidth}px solid ${previewColors.accent}`,
                        borderRadius: `${design.borderRadius}px`,
                        ...(effectiveBgUrl ? { backgroundImage: `url(${effectiveBgUrl})` } : { background: theme.cssBackground }),
                      }}
                    >
                      {design.showLanyardSlot && (
                        <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-11 h-2 rounded-full border border-dashed border-slate-500/60 bg-white/60 z-10" />
                      )}

                      {/* Header */}
                      <div
                        className={`px-3 pb-2 ${design.showLanyardSlot ? 'pt-5' : 'pt-2.5'} ${
                          dims.landscape ? 'flex items-center justify-between gap-2 text-left' : 'text-center'
                        }`}
                        style={{
                          background: previewColors.headerBg,
                          color: previewColors.isHeaderLight ? previewColors.accent : '#ffffff',
                          ...(previewColors.isHeaderLight ? { borderBottom: `2px solid ${previewColors.accent}` } : {}),
                        }}
                      >
                        <div className={dims.landscape ? 'flex items-center gap-2 min-w-0' : ''}>
                          {previewLogos.length > 0 && (
                            <div
                              className={`flex items-center gap-1.5 ${
                                dims.landscape
                                  ? 'shrink-0'
                                  : design.logoAlign === 'left'
                                  ? 'justify-start mb-1'
                                  : design.logoAlign === 'right'
                                  ? 'justify-end mb-1'
                                  : 'justify-center mb-1'
                              }`}
                            >
                              {previewLogos.map((u, idx) => (
                                <img
                                  key={`${u}-${idx}`}
                                  src={u}
                                  alt="Logo"
                                  style={{
                                    width: `${Math.round(design.logoSize * (dims.landscape ? 0.72 : 0.85))}px`,
                                    height: `${Math.round(design.logoSize * (dims.landscape ? 0.72 : 0.85))}px`,
                                  }}
                                  className="object-contain rounded bg-white p-0.5 shadow-xs"
                                />
                              ))}
                            </div>
                          )}
                          <div className="min-w-0">
                            {design.orgName && <div className="text-[8px] font-bold tracking-wider opacity-90 truncate">{design.orgName}</div>}
                            <div
                              className="text-[11px] font-extrabold leading-tight line-clamp-2"
                              style={previewColors.isHeaderLight ? { color: previewColors.primary } : undefined}
                            >
                              {conference.name}
                            </div>
                            {design.subtitle && !dims.landscape && <div className="text-[8.5px] font-bold opacity-90 mt-0.5">{design.subtitle}</div>}
                          </div>
                        </div>
                        {dims.landscape && design.badgeTitle && (
                          <span className="text-[8px] font-black px-2 py-0.5 rounded-full border border-current shrink-0">
                            {design.badgeTitle}
                          </span>
                        )}
                      </div>

                      {/* Body */}
                      <div
                        className={`m-2 rounded-lg p-3 ${
                          dims.landscape
                            ? 'flex items-center justify-between gap-2.5 text-left'
                            : design.textAlign === 'left'
                            ? 'text-left space-y-1'
                            : 'text-center space-y-1'
                        }`}
                        style={{ backgroundColor: `rgba(255,255,255,${overlayAlpha})` }}
                      >
                        {design.showPhoto && (
                          <div className={dims.landscape ? 'shrink-0' : design.textAlign === 'left' ? '' : 'flex justify-center'}>
                            {samplePhotoSrc && previewPhotoOk ? (
                              <img
                                src={samplePhotoSrc}
                                alt={sampleName}
                                onError={() => setPreviewPhotoOk(false)}
                                className={`${photoPreviewCls} ${photoPreviewRadius} object-cover border-2 bg-white`}
                                style={{ borderColor: previewColors.accent }}
                              />
                            ) : (
                              <div className={`${photoPreviewCls} ${photoPreviewRadius} bg-[#1e3a5f] text-white font-bold flex items-center justify-center text-sm`}>
                                {getInitials(sampleName)}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex-1 min-w-0 space-y-0.5">
                          {!dims.landscape && design.badgeTitle && (
                            <div className="text-[8.5px] font-black uppercase tracking-widest" style={{ color: previewColors.accent }}>
                              {design.badgeTitle}
                            </div>
                          )}
                          {design.showRole && (
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[8.5px] font-bold uppercase ${rolePreviewBadgeCls}`}>
                              {DELEGATE_ROLE_META[sampleRole].label}
                            </span>
                          )}
                          <div
                            className="font-black leading-tight pt-0.5 break-words"
                            style={{ color: previewColors.primary, fontSize: `${Math.max(13, Math.round(design.nameFontSize * 0.85))}px` }}
                          >
                            {sampleName}
                          </div>
                          {design.showPosition && samplePos && (
                            <div className="text-[10.5px] font-bold" style={{ color: previewColors.accent }}>
                              {samplePos}
                            </div>
                          )}
                          {design.showDepartment && sampleDept && (
                            <div className="text-[10.5px] font-medium" style={{ color: effectiveText }}>
                              {sampleDept}
                            </div>
                          )}
                          {dims.landscape && design.showCode && (
                            <div className="font-mono text-[9px] text-slate-500">Mã: {sampleCode}</div>
                          )}
                        </div>

                        {dims.landscape && (design.showSeat || (design.showQr && previewQr)) && (
                          <div className="text-center border-l border-slate-300 pl-2.5 shrink-0">
                            {design.showSeat && (
                              <>
                                <div className="text-[7.5px] font-bold text-slate-500">GHẾ</div>
                                <div
                                  className="font-mono font-black leading-none"
                                  style={{ color: previewColors.accent, fontSize: `${Math.max(15, Math.round(design.seatFontSize * 0.78))}px` }}
                                >
                                  {sample.seatCode || 'TỰ DO'}
                                </div>
                              </>
                            )}
                            {design.showQr && previewQr && <img src={previewQr} alt="QR" className="w-11 h-11 rounded border border-slate-200 bg-white mx-auto mt-1" />}
                          </div>
                        )}
                      </div>

                      {/* Portrait Footer */}
                      {!dims.landscape && (design.showSeat || design.showQr || design.showCode || design.footerNote) && (
                        <div className="px-3 py-2 bg-white/95 border-t" style={{ borderColor: previewColors.accent }}>
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              {design.showSeat && (
                                <>
                                  <div className="text-[7.5px] font-bold text-slate-400">GHẾ NGỒI</div>
                                  <div
                                    className="font-mono font-black leading-none"
                                    style={{ color: previewColors.accent, fontSize: `${Math.max(15, Math.round(design.seatFontSize * 0.82))}px` }}
                                  >
                                    {sample.seatCode || 'TỰ DO'}
                                  </div>
                                </>
                              )}
                              {design.showCode && <div className="font-mono text-[9px] text-slate-500 mt-0.5">{sampleCode}</div>}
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

                      {dims.landscape && design.footerNote && (
                        <div className="bg-white/95 text-center text-[8.5px] text-slate-500 py-1 px-2 border-t border-slate-200">
                          {design.footerNote}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-slate-400 py-10">Không có đại biểu nào trong phạm vi đã chọn</div>
              )}
            </div>

            {/* Preview Bottom Bar: Cycle / Pick Delegate + Export 300 DPI PNG */}
            <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {targetList.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPreviewIdx((i) => (i - 1 + targetList.length) % targetList.length)}
                      className="p-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 shrink-0"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <select
                      aria-label="Chọn đại biểu xem trước"
                      value={previewIdx % targetList.length}
                      onChange={(e) => setPreviewIdx(Number(e.target.value))}
                      className="max-w-[165px] rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold truncate"
                    >
                      {targetList.slice(0, 120).map((p, i) => (
                        <option key={p.id} value={i}>
                          {i + 1}. {p.fullNameSnapshot || p.student?.fullName} {p.seatCode ? `(${p.seatCode})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setPreviewIdx((i) => (i + 1) % targetList.length)}
                      className="p-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 shrink-0"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                <span className="text-slate-500 font-mono shrink-0">
                  {dims.widthMm}×{dims.heightMm}mm
                </span>
              </div>

              <button
                type="button"
                disabled={!sample || exportingPng}
                onClick={handleExportSamplePng}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" /> {exportingPng ? 'Đang xuất...' : 'Tải PNG (300 DPI)'}
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setDesign(getDefaultBadgeDesign(design.themeId))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Khôi phục mặc định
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
              disabled={exportingZip || targetList.length === 0}
              onClick={() => void handleExportBatchZip()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-100 disabled:opacity-50"
            >
              <FolderArchive className="h-3.5 w-3.5" />{' '}
              {exportingZip ? `Đang đóng gói (${zipProgress})...` : `Xuất ${targetList.length} PNG (.ZIP)`}
            </button>
            <button
              type="button"
              disabled={printing || targetList.length === 0}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" /> {printing ? 'Đang tạo...' : `In ${targetList.length} thẻ${design.enableBackSide ? ' (2 mặt)' : ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
