import QRCode from 'qrcode';
import { DELEGATE_ROLE_META, getInitials, normalizeDelegateRole } from './conferenceHall';
import {
  BADGE_FONT_OPTIONS,
  BadgeDesignConfig,
  resolveBadgeDimensions,
  resolveConferenceTheme,
  resolveRoleColors,
} from './conferenceTheme';
import { formatDateVN } from './format';

export interface BadgeExportConference {
  code: string;
  name: string;
  eventDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
}

export interface BadgeExportDelegate {
  personCode: string;
  fullName: string;
  department?: string | null;
  position?: string | null;
  photoUrl?: string | null;
  personType?: string | null;
  delegateRole?: string | null;
  seatCode?: string | null;
}

function loadImg(src?: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/**
 * Renders a crisp ~300-DPI PNG Blob of a single delegate badge matching the exact saved BadgeDesignConfig.
 */
export async function renderBadgeCardBlob(
  conference: BadgeExportConference,
  delegate: BadgeExportDelegate,
  design: BadgeDesignConfig,
  side: 'front' | 'back' = 'front'
): Promise<Blob | null> {
  const dims = resolveBadgeDimensions(design);
  const scalePxPerMm = 11;
  const W = Math.round(dims.widthMm * scalePxPerMm);
  const H = Math.round(dims.heightMm * scalePxPerMm);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const theme = resolveConferenceTheme(design.themeId);
  const role = normalizeDelegateRole(delegate.delegateRole);
  const isDoan = theme.id === 'DOAN_2026' && !design.customBgUrl;
  const baseIsHeaderLight =
    design.headerStyle === 'transparent' || (isDoan && !design.useCustomColors);

  const basePalette = {
    headerBg: design.useCustomColors ? design.headerBg : isDoan ? '#ffffff' : theme.primaryHex,
    primary: design.useCustomColors
      ? design.primaryColor
      : theme.id === 'HCMUE_NAVY'
      ? '#0f172a'
      : theme.primaryHex,
    accent: design.useCustomColors ? design.accentColor : theme.accentHex,
    isHeaderLight: baseIsHeaderLight,
  };
  const roleColors = resolveRoleColors(role, design, basePalette);
  const fontStack = BADGE_FONT_OPTIONS[design.fontFamily]?.css || "'Segoe UI', Arial, sans-serif";
  const textColor = design.useCustomColors ? design.textColor : '#334155';

  // 1. Background
  const bgUrl = design.customBgUrl || theme.bgImage || null;
  if (theme.id === 'DOAN_2026') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#a8e1fc');
    g.addColorStop(0.45, '#eef9ff');
    g.addColorStop(0.65, '#ffffff');
    g.addColorStop(1, '#f7bf8b');
    ctx.fillStyle = g;
  } else if (theme.id === 'CEREMONIAL_GOLD') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#7f1d1d');
    g.addColorStop(0.55, '#991b1b');
    g.addColorStop(1, '#d97706');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1f3f');
    g.addColorStop(0.5, '#1e3a5f');
    g.addColorStop(1, '#0f2442');
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, W, H);

  if (bgUrl) {
    const bgImg = await loadImg(bgUrl);
    if (bgImg) drawCoverImage(ctx, bgImg, 0, 0, W, H);
  }

  // Border
  if (design.borderWidth > 0) {
    ctx.strokeStyle = roleColors.accent;
    ctx.lineWidth = design.borderWidth * 3;
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
  }

  const overlayAlpha = Math.max(0, Math.min(0.98, design.overlayOpacity / 100));

  // =========================================================================
  // BACK SIDE PNG
  // =========================================================================
  if (side === 'back') {
    const pad = Math.round(W * 0.06);
    ctx.fillStyle = `rgba(255,255,255,${Math.max(0.88, overlayAlpha)})`;
    ctx.beginPath();
    ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, 26);
    ctx.fill();
    ctx.strokeStyle = roleColors.accent;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = roleColors.accent;
    ctx.font = `800 ${Math.round(W * 0.038)}px ${fontStack}`;
    ctx.fillText((design.backTitle || 'CHƯƠNG TRÌNH & LƯU Ý ĐẠI BIỂU').toUpperCase(), W / 2, pad + Math.round(H * 0.08));

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad + 36, pad + Math.round(H * 0.105));
    ctx.lineTo(W - pad - 36, pad + Math.round(H * 0.105));
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1e293b';
    const bodyFont = Math.round(Math.min(W, H) * 0.028);
    ctx.font = `500 ${bodyFont}px ${fontStack}`;
    let cy = pad + Math.round(H * 0.155);
    const maxW = W - pad * 2 - 72;
    for (const para of String(design.backContent || '').split(/\r?\n/)) {
      const lns = wrapLines(ctx, para, maxW);
      if (lns.length === 0) {
        cy += bodyFont * 0.8;
        continue;
      }
      for (const ln of lns) {
        ctx.fillText(ln, pad + 36, cy);
        cy += bodyFont * 1.48;
      }
      cy += bodyFont * 0.35;
    }

    if (design.backShowLookupQr) {
      const lookupUrl = `${window.location.origin}/conference-seat/${encodeURIComponent(conference.code)}`;
      const qrData = await QRCode.toDataURL(lookupUrl, { width: 260, margin: 1 }).catch(() => '');
      const qrImg = await loadImg(qrData);
      if (qrImg) {
        const qSize = Math.round(Math.min(W, H) * 0.24);
        const qx = Math.round((W - qSize) / 2);
        const qy = H - pad - qSize - Math.round(H * 0.08);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(qx - 10, qy - 10, qSize + 20, qSize + 20, 14);
        ctx.fill();
        ctx.drawImage(qrImg, qx, qy, qSize, qSize);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#475569';
        ctx.font = `700 ${Math.round(bodyFont * 0.82)}px ${fontStack}`;
        ctx.fillText('Quét QR để tra cứu sơ đồ chỗ ngồi Hội nghị', W / 2, qy + qSize + Math.round(bodyFont * 1.3));
      }
    }

    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  }

  // =========================================================================
  // FRONT SIDE PNG (Portrait & Landscape)
  // =========================================================================
  const logoSources = [
    ...(design.showLogo ? ['/logo_hcmue.png'] : []),
    ...(design.extraLogos || []),
  ];
  const loadedLogos = (await Promise.all(logoSources.map((s) => loadImg(s)))).filter(Boolean) as HTMLImageElement[];
  const qrData = design.showQr
    ? await QRCode.toDataURL(delegate.personCode || conference.code, { width: 260, margin: 1 }).catch(() => '')
    : '';
  const qrImg = qrData ? await loadImg(qrData) : null;
  const photoSrc = delegate.photoUrl || (delegate.personCode ? `/api/students/photo/${encodeURIComponent(delegate.personCode)}` : null);
  const photoImg = design.showPhoto ? await loadImg(photoSrc) : null;

  const dateStr = conference.eventDate ? formatDateVN(conference.eventDate) : '';
  const timeStr = conference.startTime
    ? `${conference.startTime}${conference.endTime ? ` – ${conference.endTime}` : ''}`
    : '';
  const metaLine = [dateStr, timeStr, conference.location || ''].filter(Boolean).join(' • ');

  // Header band
  const headH = dims.landscape ? Math.round(H * 0.25) : Math.round(H * 0.245);
  if (roleColors.isHeaderLight) {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(0, 0, W, headH);
    ctx.fillStyle = roleColors.accent;
    ctx.fillRect(0, headH - 6, W, 6);
  } else if (design.headerStyle === 'solid') {
    const useRoleOverride =
      design.roleColorCoding && ['VIP', 'SPEAKER', 'ORGANIZER'].includes(role);
    ctx.fillStyle = useRoleOverride
      ? roleColors.primary
      : design.useCustomColors
      ? design.headerBg
      : theme.primaryHex;
    ctx.fillRect(0, 0, W, headH);
  } else {
    const hg = ctx.createLinearGradient(0, 0, W, headH);
    const useRoleOverride =
      design.roleColorCoding && ['VIP', 'SPEAKER', 'ORGANIZER'].includes(role);
    if (design.useCustomColors && !useRoleOverride) {
      hg.addColorStop(0, design.headerBg);
      hg.addColorStop(1, design.accentColor);
    } else {
      hg.addColorStop(0, roleColors.accent);
      hg.addColorStop(1, roleColors.primary);
    }
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, headH);
  }

  // Logos row inside header
  const lSize = Math.round(design.logoSize * (dims.landscape ? 2.1 : 2.6));
  const lGap = 18;
  let headTextTop = Math.round(headH * 0.26);

  if (loadedLogos.length > 0 && !dims.landscape) {
    const totalW = loadedLogos.length * (lSize + 14) + (loadedLogos.length - 1) * lGap;
    let startX =
      design.logoAlign === 'left'
        ? 44
        : design.logoAlign === 'right'
        ? W - 44 - totalW
        : Math.round((W - totalW) / 2);
    const ly = 24;
    for (const lg of loadedLogos) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(startX, ly, lSize + 14, lSize + 14, 14);
      ctx.fill();
      const r = Math.min(lSize / lg.width, lSize / lg.height);
      const dw = lg.width * r;
      const dh = lg.height * r;
      ctx.drawImage(lg, startX + 7 + (lSize - dw) / 2, ly + 7 + (lSize - dh) / 2, dw, dh);
      startX += lSize + 14 + lGap;
    }
    headTextTop = ly + lSize + 44;
  }

  // Header text
  ctx.textAlign = dims.landscape ? 'left' : 'center';
  const hx = dims.landscape ? (loadedLogos.length > 0 ? 48 + loadedLogos.length * (lSize + 16) : 44) : W / 2;

  if (dims.landscape && loadedLogos.length > 0) {
    let lx = 34;
    const ly = Math.round((headH - (lSize + 10)) / 2);
    for (const lg of loadedLogos) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(lx, ly, lSize + 10, lSize + 10, 12);
      ctx.fill();
      const r = Math.min(lSize / lg.width, lSize / lg.height);
      ctx.drawImage(lg, lx + 5 + (lSize - lg.width * r) / 2, ly + 5 + (lSize - lg.height * r) / 2, lg.width * r, lg.height * r);
      lx += lSize + 18;
    }
  }

  if (design.orgName) {
    ctx.fillStyle = roleColors.isHeaderLight ? roleColors.accent : 'rgba(255,255,255,0.92)';
    ctx.font = `700 ${Math.round(H * (dims.landscape ? 0.032 : 0.019))}px ${fontStack}`;
    ctx.fillText(design.orgName, hx, dims.landscape ? Math.round(headH * 0.38) : headTextTop);
  }
  ctx.fillStyle = roleColors.isHeaderLight ? roleColors.primary : '#ffffff';
  ctx.font = `900 ${Math.round(H * (dims.landscape ? 0.044 : 0.025))}px ${fontStack}`;
  const confLines = wrapLines(ctx, conference.name, dims.landscape ? W - hx - 40 : W - 88);
  const confBaseY = dims.landscape ? Math.round(headH * 0.72) : headTextTop + Math.round(H * 0.032);
  confLines.slice(0, 2).forEach((ln, idx) => {
    ctx.fillText(ln, hx, confBaseY + idx * Math.round(H * 0.029));
  });

  if (!dims.landscape && design.subtitle) {
    const subY = confBaseY + Math.min(2, confLines.length) * Math.round(H * 0.029) + 2;
    ctx.fillStyle = roleColors.isHeaderLight ? roleColors.accent : 'rgba(255,255,255,0.92)';
    ctx.font = `700 ${Math.round(H * 0.0175)}px ${fontStack}`;
    ctx.fillText(design.subtitle, W / 2, subY);
  }

  if (!dims.landscape && design.showMeta && metaLine) {
    ctx.fillStyle = roleColors.isHeaderLight ? '#475569' : 'rgba(255,255,255,0.85)';
    ctx.font = `600 ${Math.round(H * 0.0155)}px ${fontStack}`;
    ctx.fillText(metaLine, W / 2, headH - 16);
  }

  // Body Panel
  const footH = !dims.landscape && (design.showSeat || qrImg || design.footerNote) ? Math.round(H * 0.23) : 0;
  const padX = Math.round(W * 0.05);
  const bodyY = headH + Math.round(H * 0.025);
  const bodyH = H - headH - footH - Math.round(H * 0.05);

  ctx.fillStyle = `rgba(255,255,255,${overlayAlpha})`;
  ctx.beginPath();
  ctx.roundRect(padX, bodyY, W - padX * 2, bodyH, 24);
  ctx.fill();

  const displayName = design.uppercaseName ? delegate.fullName.toUpperCase() : delegate.fullName;

  if (!dims.landscape) {
    // Portrait Body
    ctx.textAlign = design.textAlign === 'left' ? 'left' : 'center';
    const tx = design.textAlign === 'left' ? padX + 44 : W / 2;
    let cy = bodyY + Math.round(bodyH * 0.11);

    if (design.badgeTitle) {
      ctx.fillStyle = roleColors.accent;
      ctx.font = `900 ${Math.round(H * 0.02)}px ${fontStack}`;
      ctx.fillText(design.badgeTitle.toUpperCase(), tx, cy);
      cy += Math.round(H * 0.036);
    }

    if (design.showPhoto) {
      const pMult = design.photoSize === 'lg' ? 0.22 : design.photoSize === 'sm' ? 0.15 : 0.185;
      const isCircle = design.photoShape === 'circle';
      const ph = Math.round(H * (isCircle ? pMult * 0.9 : pMult));
      const pw = isCircle ? ph : Math.round(ph * 0.82);
      const px = design.textAlign === 'left' ? padX + 44 : Math.round((W - pw) / 2);
      ctx.save();
      ctx.beginPath();
      if (isCircle) {
        const rad = pw / 2;
        ctx.arc(px + rad, cy + rad, rad, 0, Math.PI * 2);
      } else if (design.photoShape === 'square') {
        ctx.rect(px, cy, pw, ph);
      } else {
        ctx.roundRect(px, cy, pw, ph, 18);
      }
      ctx.clip();
      if (photoImg) {
        drawCoverImage(ctx, photoImg, px, cy, pw, ph);
      } else {
        ctx.fillStyle = roleColors.primary;
        ctx.fillRect(px, cy, pw, ph);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(pw * 0.36)}px ${fontStack}`;
        ctx.fillText(getInitials(delegate.fullName), px + pw / 2, cy + ph / 2);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = design.textAlign === 'left' ? 'left' : 'center';
      }
      ctx.restore();
      ctx.strokeStyle = roleColors.accent;
      ctx.lineWidth = 5;
      ctx.stroke();
      cy += ph + Math.round(H * 0.036);
    }

    if (design.showRole) {
      const label = DELEGATE_ROLE_META[role].label.toUpperCase();
      ctx.font = `800 ${Math.round(H * 0.017)}px ${fontStack}`;
      const rw = ctx.measureText(label).width + 44;
      const rx = design.textAlign === 'left' ? tx : tx - rw / 2;
      const rolePillBg =
        role === 'VIP'
          ? '#fef3c7'
          : role === 'SPEAKER'
          ? '#ede9fe'
          : role === 'ORGANIZER'
          ? '#d1fae5'
          : '#e0f2fe';
      const rolePillFg =
        role === 'VIP'
          ? '#b45309'
          : role === 'SPEAKER'
          ? '#6d28d9'
          : role === 'ORGANIZER'
          ? '#047857'
          : '#0369a1';
      ctx.fillStyle = rolePillBg;
      ctx.beginPath();
      ctx.roundRect(rx, cy - Math.round(H * 0.022), rw, Math.round(H * 0.034), 999);
      ctx.fill();
      ctx.fillStyle = rolePillFg;
      ctx.fillText(label, rx + rw / 2, cy + Math.round(H * 0.002));
      cy += Math.round(H * 0.048);
    }

    const namePx = Math.round(design.nameFontSize * 2.55);
    ctx.fillStyle = roleColors.primary;
    ctx.font = `900 ${namePx}px ${fontStack}`;
    const nLines = wrapLines(ctx, displayName, W - padX * 2 - 72);
    for (const ln of nLines.slice(0, 2)) {
      ctx.fillText(ln, tx, cy);
      cy += Math.round(namePx * 1.18);
    }

    if (design.showPosition && delegate.position) {
      ctx.fillStyle = roleColors.accent;
      ctx.font = `700 ${Math.round(H * 0.021)}px ${fontStack}`;
      ctx.fillText(delegate.position, tx, cy + 4);
      cy += Math.round(H * 0.034);
    }

    if (design.showDepartment && delegate.department) {
      ctx.fillStyle = textColor;
      ctx.font = `600 ${Math.round(H * 0.021)}px ${fontStack}`;
      const dLines = wrapLines(ctx, delegate.department, W - padX * 2 - 72);
      for (const dl of dLines.slice(0, 2)) {
        ctx.fillText(dl, tx, cy + 4);
        cy += Math.round(H * 0.03);
      }
    }

    // Portrait Footer
    if (footH > 0) {
      const fy = H - footH;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fillRect(0, fy, W, footH);
      ctx.fillStyle = roleColors.accent;
      ctx.fillRect(0, fy, W, 5);

      ctx.textAlign = 'left';
      const seatX = padX + 24;
      if (design.showSeat) {
        ctx.fillStyle = '#64748b';
        ctx.font = `800 ${Math.round(H * 0.015)}px ${fontStack}`;
        ctx.fillText('VỊ TRÍ CHỖ NGỒI', seatX, fy + Math.round(footH * 0.28));
        ctx.fillStyle = roleColors.accent;
        ctx.font = `900 ${Math.round(design.seatFontSize * 2.7)}px Consolas, monospace`;
        ctx.fillText(delegate.seatCode || 'TỰ DO', seatX, fy + Math.round(footH * 0.62));
      }
      if (design.showCode) {
        ctx.fillStyle = '#475569';
        ctx.font = `700 ${Math.round(H * 0.017)}px Consolas, monospace`;
        ctx.fillText(delegate.personCode, seatX, fy + Math.round(footH * 0.8));
      }
      if (qrImg) {
        const qs = Math.round(footH * 0.68);
        ctx.drawImage(qrImg, W - padX - qs - 16, fy + Math.round((footH - qs) * 0.35), qs, qs);
      }
      if (design.footerNote) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#64748b';
        ctx.font = `500 ${Math.round(H * 0.0145)}px ${fontStack}`;
        ctx.fillText(design.footerNote, W / 2, H - 18);
      }
    }
  } else {
    // Landscape Body
    let leftX = padX + 32;
    const rightReserve = design.showSeat || qrImg ? Math.round(W * 0.26) : 32;

    if (design.showPhoto) {
      const isCircle = design.photoShape === 'circle';
      const ph = Math.round(bodyH * (isCircle ? 0.72 : 0.78));
      const pw = isCircle ? ph : Math.round(ph * 0.8);
      const py = Math.round(bodyY + (bodyH - ph) / 2);
      ctx.save();
      ctx.beginPath();
      if (isCircle) {
        const rad = pw / 2;
        ctx.arc(leftX + rad, py + rad, rad, 0, Math.PI * 2);
      } else {
        ctx.roundRect(leftX, py, pw, ph, design.photoShape === 'square' ? 0 : 14);
      }
      ctx.clip();
      if (photoImg) {
        drawCoverImage(ctx, photoImg, leftX, py, pw, ph);
      } else {
        ctx.fillStyle = roleColors.primary;
        ctx.fillRect(leftX, py, pw, ph);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(pw * 0.36)}px ${fontStack}`;
        ctx.fillText(getInitials(delegate.fullName), leftX + pw / 2, py + ph / 2);
        ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();
      ctx.strokeStyle = roleColors.accent;
      ctx.lineWidth = 4;
      ctx.stroke();
      leftX += pw + 28;
    }

    ctx.textAlign = 'left';
    let cy = bodyY + Math.round(bodyH * 0.26);
    if (design.showRole) {
      ctx.fillStyle = role === 'VIP' ? '#b45309' : roleColors.accent;
      ctx.font = `800 ${Math.round(H * 0.032)}px ${fontStack}`;
      ctx.fillText(DELEGATE_ROLE_META[role].label.toUpperCase(), leftX, cy);
      cy += Math.round(H * 0.085);
    }

    const namePx = Math.round(design.nameFontSize * 2.4);
    ctx.fillStyle = roleColors.primary;
    ctx.font = `900 ${namePx}px ${fontStack}`;
    const maxNameW = W - leftX - rightReserve - 24;
    for (const ln of wrapLines(ctx, displayName, maxNameW).slice(0, 2)) {
      ctx.fillText(ln, leftX, cy);
      cy += Math.round(namePx * 1.15);
    }

    if (design.showPosition && delegate.position) {
      ctx.fillStyle = roleColors.accent;
      ctx.font = `700 ${Math.round(H * 0.036)}px ${fontStack}`;
      ctx.fillText(delegate.position, leftX, cy + 4);
      cy += Math.round(H * 0.055);
    }
    if (design.showDepartment && delegate.department) {
      ctx.fillStyle = textColor;
      ctx.font = `600 ${Math.round(H * 0.036)}px ${fontStack}`;
      ctx.fillText(delegate.department, leftX, cy + 4);
      cy += Math.round(H * 0.055);
    }
    if (design.showCode || (design.showMeta && metaLine)) {
      ctx.fillStyle = '#64748b';
      ctx.font = `700 ${Math.round(H * 0.028)}px Consolas, monospace`;
      const parts = [
        design.showCode ? `Mã: ${delegate.personCode}` : '',
        design.showMeta && metaLine ? metaLine : '',
      ].filter(Boolean);
      ctx.fillText(parts.join(' • '), leftX, cy + 6);
    }

    if (design.showSeat || qrImg) {
      const rxCenter = W - padX - Math.round(rightReserve * 0.5);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W - padX - rightReserve, bodyY + 24);
      ctx.lineTo(W - padX - rightReserve, bodyY + bodyH - 24);
      ctx.stroke();

      ctx.textAlign = 'center';
      let ry = bodyY + Math.round(bodyH * 0.22);
      if (design.showSeat) {
        ctx.fillStyle = '#64748b';
        ctx.font = `800 ${Math.round(H * 0.026)}px ${fontStack}`;
        ctx.fillText('VỊ TRÍ GHẾ', rxCenter, ry);
        ry += Math.round(design.seatFontSize * 2.4);
        ctx.fillStyle = roleColors.accent;
        ctx.font = `900 ${Math.round(design.seatFontSize * 2.4)}px Consolas, monospace`;
        ctx.fillText(delegate.seatCode || 'TỰ DO', rxCenter, ry);
        ry += 20;
      }
      if (qrImg) {
        const qs = Math.min(Math.round(rightReserve * 0.65), Math.round(bodyH * 0.44));
        ctx.drawImage(qrImg, rxCenter - qs / 2, ry, qs, qs);
      }
    }
  }

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

/**
 * Exports a crisp ~300-DPI PNG of a single delegate badge matching the exact saved BadgeDesignConfig.
 */
export async function exportBadgeCardPng(
  conference: BadgeExportConference,
  delegate: BadgeExportDelegate,
  design: BadgeDesignConfig,
  side: 'front' | 'back' = 'front'
): Promise<void> {
  const blob = await renderBadgeCardBlob(conference, delegate, design, side);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download =
    side === 'back'
      ? `the-dai-bieu-mat-sau-${conference.code}.png`
      : `the-dai-bieu-${delegate.personCode || 'sample'}.png`;
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// Lightweight zero-dependency Store-mode ZIP builder (PNGs are already DEFLATE-compressed!)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoreZip(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Store (uncompressed)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], { type: 'application/zip' });
}

function safeFileSegment(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

/**
 * Batch exports 300-DPI PNG delegate cards for a list of delegates into a single downloadable .ZIP archive.
 */
export async function exportBadgeCardsZip(
  conference: BadgeExportConference,
  delegates: BadgeExportDelegate[],
  design: BadgeDesignConfig,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const entries: Array<{ name: string; data: Uint8Array }> = [];
  const total = delegates.length + (design.enableBackSide ? 1 : 0);
  let done = 0;

  for (let i = 0; i < delegates.length; i++) {
    const d = delegates[i];
    const blob = await renderBadgeCardBlob(conference, d, design, 'front');
    if (blob) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const seatPart = d.seatCode ? `${safeFileSegment(d.seatCode)}_` : '';
      const codePart = safeFileSegment(d.personCode) || `DB${i + 1}`;
      const namePart = safeFileSegment(d.fullName);
      entries.push({ name: `${seatPart}${codePart}${namePart ? `_${namePart}` : ''}.png`, data: buf });
    }
    done++;
    onProgress?.(done, total);
  }

  if (design.enableBackSide && delegates[0]) {
    const backBlob = await renderBadgeCardBlob(conference, delegates[0], design, 'back');
    if (backBlob) {
      entries.push({ name: `00_MAT_SAU_${safeFileSegment(conference.code)}.png`, data: new Uint8Array(await backBlob.arrayBuffer()) });
    }
    done++;
    onProgress?.(done, total);
  }

  if (!entries.length) return 0;
  const zipBlob = buildStoreZip(entries);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bo-the-dai-bieu-${safeFileSegment(conference.code) || 'hcmue'}.zip`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  return entries.length;
}
