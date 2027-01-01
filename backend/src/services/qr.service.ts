import { VinaIdService } from './vinaid.service';

export interface ParsedQrResult {
  type: 'DIRECT_MSSV' | 'BASE64_MSSV' | 'VINAID_URL' | 'FIXED_QR' | 'INVALID';
  studentNo?: string;
  source?: 'QR_DIRECT' | 'QR_BASE64' | 'VINAID_API' | 'QR_FIXED' | 'QR_CCCD';
  rawParam?: string;
  error?: string;
}

/**
 * Parse QR content strictly following usb_qr.py logic (without legacy wifiQr feature):
 * 1. Split by '-' -> if length >= 5, take index 4 -> URL decode -> Base64 decode -> UTF-8
 * 2. If URL with '?q=' -> safely parse URL, extract 'q' param once -> call VinaID getInternalCodeByQrLink
 * 3. If single token without '-' and looks like MSSV -> direct MSSV
 * 4. Otherwise, return FIXED_QR candidate for database qr_cards lookup
 */
export async function parseQrContent(
  rawInput: string,
  options?: { skipVinaId?: boolean }
): Promise<ParsedQrResult> {
  // Strip control characters (STX/ETX/CR/LF/NUL) sometimes emitted by KAW 2D USB/COM scanners
  const input = String(rawInput ?? '')
    .replace(/[\x00-\x1F\x7F]+/g, '')
    .trim();
  if (!input) {
    return { type: 'INVALID', error: 'Nội dung QR trống' };
  }

  // Never allow legacy wifiQr trigger
  if (input.toLowerCase() === 'vinaidwifi') {
    return { type: 'INVALID', error: 'Mã QR không hợp lệ' };
  }

  const lower = input.toLowerCase();

  // 1. Check dash-separated Base64 format (from usb_qr.py lines 119-126)
  const dashParts = input.split('-');
  if (dashParts.length >= 5 && !lower.includes('?q=') && !lower.includes('&q=')) {
    try {
      let part4 = decodeURIComponent(dashParts[4]).replace(/-/g, '+').replace(/_/g, '/');
      while (part4.length % 4 !== 0) part4 += '=';
      const decoded = Buffer.from(part4, 'base64').toString('utf-8').trim();
      if (decoded && /^[0-9A-Za-z.]{3,24}$/.test(decoded)) {
        return {
          type: 'BASE64_MSSV',
          studentNo: decoded,
          source: 'QR_BASE64',
        };
      }
    } catch {
      // Fall through to other parsers
    }
  }

  // 1.5. Embedded Base64-encoded HCMUE MSSV or Staff code (e.g. NTIuMDEuMTA0LjA0MA -> 52.01.104.040, SzE4OQ -> K189, MDYzNg -> 0636)
  // Handles both clean mycitypay QR URLs AND Unikey/IME-mangled KAW scanner output (e.g. ino.htmlq...A63DA63D or http...3D)
  const b64Matches = input.match(/(?:ND|NT)[A-Za-z0-9+/]{14,20}/g);
  if (b64Matches) {
    for (const candidate of b64Matches) {
      for (const len of [18, 16, 20, candidate.length]) {
        if (candidate.length < len) continue;
        try {
          let slice = candidate.slice(0, len);
          while (slice.length % 4 !== 0) slice += '=';
          const decoded = Buffer.from(slice, 'base64').toString('utf-8').trim();
          if (/^\d{2}\.\d{2}\.\d{3}\.\d{3}$/.test(decoded)) {
            return {
              type: 'BASE64_MSSV',
              studentNo: decoded,
              source: 'QR_BASE64',
            };
          }
        } catch {
          // try next slice
        }
      }
    }
  }

  // 1.6. Unikey/IME-mangled URL fallback for Staff & Student Base64 codes (e.g. http...info.htmlq...-<b64>...3D without '?q=')
  if ((lower.startsWith('http') || lower.includes('vinaid') || lower.includes('mycitypay') || lower.includes('info.html')) && !lower.includes('?q=') && !lower.includes('&q=')) {
    const cleanedUrl = input.replace(/(?:%3D|A63D|3D)+$/i, '');
    const segs = cleanedUrl.split(/[-/&=?]+/).filter((s) => /^[A-Za-z0-9+/_]{4,24}$/.test(s));
    for (let i = segs.length - 1; i >= 0; i--) {
      try {
        let seg = segs[i].replace(/_/g, '/');
        while (seg.length % 4 !== 0) seg += '=';
        const decoded = Buffer.from(seg, 'base64').toString('utf-8').trim();
        if (/^(?:\d{2}\.\d{2}\.\d{3}\.\d{3}|[A-Za-z]\d{2,6}|\d{4,6})$/.test(decoded)) {
          return {
            type: 'BASE64_MSSV',
            studentNo: decoded,
            source: 'QR_BASE64',
          };
        }
      } catch {
        // try next segment
      }
    }
  }

  // 2. Check URL with ?q= or ?Q= parameter (case-insensitive for Caps Lock on KAW HID scanners)
  if (lower.includes('?q=') || lower.includes('&q=')) {
    try {
      const url = new URL(
        lower.startsWith('http://') || lower.startsWith('https://')
          ? input
          : `https://placeholder.local/${input.replace(/^\//, '')}`
      );
      const qParam = (url.searchParams.get('q') || url.searchParams.get('Q') || '').trim();
      if (!qParam) {
        return { type: 'INVALID', error: 'Tham số q trong QR không hợp lệ' };
      }

      // 2a. Direct HCMUE portal/badge URL (e.g. /conference-seat/CODE?q=K189 or ?q=52.01.104.040)
      if (
        lower.includes('/conference-seat/') ||
        /^(?:[0-9]{2}\.[0-9]{2}\.[0-9]{3}\.[0-9]{3}|[0-9]{10}|[A-Za-z]\d{2,6}|\d{3,6})$/.test(qParam)
      ) {
        return {
          type: 'DIRECT_MSSV',
          studentNo: qParam,
          source: 'QR_DIRECT',
          rawParam: qParam,
        };
      }

      // 2b. Check if qParam itself contains dash-separated Base64 segment (works for both Student & Staff VinaID QR)
      const qDashParts = qParam.split('-');
      if (qDashParts.length >= 5) {
        try {
          let p4 = qDashParts[4].replace(/-/g, '+').replace(/_/g, '/');
          while (p4.length % 4 !== 0) p4 += '=';
          const decoded = Buffer.from(p4, 'base64').toString('utf-8').trim();
          if (decoded && /^(?:[0-9]{2}\.[0-9]{2}\.[0-9]{3}\.[0-9]{3}|[A-Za-z0-9]{3,16})$/.test(decoded)) {
            return {
              type: 'BASE64_MSSV',
              studentNo: decoded,
              source: 'QR_BASE64',
              rawParam: qParam,
            };
          }
        } catch {
          // fall through to VinaID API
        }
      }

      if (options?.skipVinaId) {
        return { type: 'VINAID_URL', rawParam: qParam, source: 'VINAID_API' };
      }
      // Note: URL.searchParams.get() already URL-decodes once; do NOT decode twice
      const vinaRes = await VinaIdService.lookupByQrParam(qParam);
      if (vinaRes.success && vinaRes.studentNo) {
        return {
          type: 'VINAID_URL',
          studentNo: vinaRes.studentNo,
          source: 'VINAID_API',
          rawParam: qParam,
        };
      }
      return {
        type: 'INVALID',
        error: vinaRes.error || 'Không thể tra cứu mã QR qua VinaID',
      };
    } catch {
      return { type: 'INVALID', error: 'Định dạng URL QR không hợp lệ' };
    }
  }

  // 3. Direct or embedded HCMUE MSSV (e.g. 50.01.104.093 or 5001104093) or Staff code (e.g. K189, 0636)
  if (/^[0-9]{2}(\.[0-9]{2}\.[0-9]{3}\.[0-9]{3}|[0-9]{8,10})$/.test(input)) {
    return {
      type: 'DIRECT_MSSV',
      studentNo: input,
      source: 'QR_DIRECT',
    };
  }
  if (/^(?:[A-Za-z]\d{2,6}|\d{3,6})$/.test(input)) {
    return {
      type: 'DIRECT_MSSV',
      studentNo: input,
      source: 'QR_DIRECT',
    };
  }
  const embeddedMssv = input.match(/\b([0-9]{2}\.[0-9]{2}\.[0-9]{3}\.[0-9]{3})\b/);
  if (embeddedMssv) {
    return {
      type: 'DIRECT_MSSV',
      studentNo: embeddedMssv[1],
      source: 'QR_DIRECT',
    };
  }

  // 4. Vietnamese CCCD QR code (e.g. 079204012345|...|Name|DOB|Gender|Address|IssueDate)
  const cccdMatch = input.match(/^(\d{12})\|/);
  if (cccdMatch) {
    return {
      type: 'FIXED_QR',
      rawParam: cccdMatch[1],
      source: 'QR_CCCD',
    };
  }

  // 5. Candidate for fixed QR/Barcode in database
  return {
    type: 'FIXED_QR',
    rawParam: input,
    source: 'QR_FIXED',
  };
}
