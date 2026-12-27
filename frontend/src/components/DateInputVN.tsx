import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface DateInputVNProps {
  value: string;
  onChange: (isoDate: string) => void;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  max?: string;
  placeholder?: string;
  className?: string;
  wrapperClassName?: string;
  id?: string;
  name?: string;
  title?: string;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const MONTHS_VN = [
  'Tháng 1',
  'Tháng 2',
  'Tháng 3',
  'Tháng 4',
  'Tháng 5',
  'Tháng 6',
  'Tháng 7',
  'Tháng 8',
  'Tháng 9',
  'Tháng 10',
  'Tháng 11',
  'Tháng 12',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function isoToDisplayVN(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!isValidCalendarDate(y, mo, d)) return '';
  return `${pad2(d)}/${pad2(mo)}/${y}`;
}

export function parseDisplayVNToIso(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';
  // Accept ISO paste YYYY-MM-DD
  const isoM = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoM) {
    const y = Number(isoM[1]);
    const mo = Number(isoM[2]);
    const d = Number(isoM[3]);
    if (isValidCalendarDate(y, mo, d)) return `${y}-${pad2(mo)}-${pad2(d)}`;
    return null;
  }
  // Accept dd/mm/yyyy, d/m/yyyy, dd-mm-yyyy, dd.mm.yyyy
  const vnM = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (vnM) {
    const d = Number(vnM[1]);
    const mo = Number(vnM[2]);
    const y = Number(vnM[3]);
    if (isValidCalendarDate(y, mo, d)) return `${y}-${pad2(mo)}-${pad2(d)}`;
    return null;
  }
  return null;
}

function getTodayIsoVN(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value || '01';
  return `${g('year')}-${g('month')}-${g('day')}`;
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
}

export default function DateInputVN({
  value,
  onChange,
  required,
  disabled,
  min,
  max,
  placeholder = 'dd/mm/yyyy',
  className = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100',
  wrapperClassName = '',
  id,
  name,
  title,
}: DateInputVNProps) {
  const [text, setText] = useState(() => isoToDisplayVN(value));
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const todayIso = useMemo(() => getTodayIsoVN(), []);
  const initParts = parseIsoParts(value) || parseIsoParts(todayIso) || { year: 2026, month: 1, day: 1 };
  const [viewYear, setViewYear] = useState(initParts.year);
  const [viewMonth, setViewMonth] = useState(initParts.month); // 1-12

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // Keep text synced when parent `value` changes externally
  useEffect(() => {
    const formatted = isoToDisplayVN(value);
    setText(formatted);
    setInvalid(false);
    inputRef.current?.setCustomValidity('');
  }, [value]);

  const updatePopupPosition = () => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popupW = 280;
    const popupH = 315;
    let left = rect.left;
    if (left + popupW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popupW - 12);
    }
    let top = rect.bottom + 6;
    if (top + popupH > window.innerHeight - 12 && rect.top - popupH - 6 > 12) {
      top = rect.top - popupH - 6;
    }
    setPopupPos({ top, left });
  };

  const openCalendar = () => {
    if (disabled) return;
    const p = parseIsoParts(value) || parseIsoParts(todayIso);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
    updatePopupPosition();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapperRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePopupPosition();

    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  const isInRange = (iso: string): boolean => {
    if (min && iso < min) return false;
    if (max && iso > max) return false;
    return true;
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const prev = text;
    let next = raw;

    // Auto-insert slashes when typing forward with pure digits
    if (raw.length > prev.length && /^[\d/]+$/.test(raw)) {
      const digits = raw.replace(/\D/g, '').slice(0, 8);
      if (digits.length >= 5) {
        next = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
      } else if (digits.length >= 3) {
        next = `${digits.slice(0, 2)}/${digits.slice(2)}`;
      } else {
        next = digits;
      }
    }

    setText(next);
    if (!next.trim()) {
      setInvalid(false);
      inputRef.current?.setCustomValidity('');
      if (value !== '') onChange('');
      return;
    }

    const parsed = parseDisplayVNToIso(next);
    if (parsed && isInRange(parsed)) {
      setInvalid(false);
      inputRef.current?.setCustomValidity('');
      if (parsed !== value) onChange(parsed);
    } else if (next.length >= 10) {
      setInvalid(true);
      inputRef.current?.setCustomValidity(
        parsed && !isInRange(parsed)
          ? 'Ngày nằm ngoài khoảng cho phép'
          : 'Vui lòng nhập ngày hợp lệ theo định dạng dd/mm/yyyy'
      );
    } else {
      setInvalid(false);
      inputRef.current?.setCustomValidity('Vui lòng nhập đủ ngày theo định dạng dd/mm/yyyy');
    }
  };

  const handleBlur = () => {
    const s = text.trim();
    if (!s) {
      setInvalid(false);
      inputRef.current?.setCustomValidity('');
      if (value !== '') onChange('');
      return;
    }
    const parsed = parseDisplayVNToIso(s);
    if (parsed && isInRange(parsed)) {
      setText(isoToDisplayVN(parsed));
      setInvalid(false);
      inputRef.current?.setCustomValidity('');
      if (parsed !== value) onChange(parsed);
    } else {
      setInvalid(true);
      inputRef.current?.setCustomValidity(
        parsed && !isInRange(parsed)
          ? 'Ngày nằm ngoài khoảng cho phép'
          : 'Vui lòng nhập ngày hợp lệ theo định dạng dd/mm/yyyy'
      );
    }
  };

  const pickDate = (iso: string) => {
    if (iso && !isInRange(iso)) return;
    setText(isoToDisplayVN(iso));
    setInvalid(false);
    inputRef.current?.setCustomValidity('');
    onChange(iso);
    setOpen(false);
  };

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => Math.max(1900, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => Math.min(2100, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Build 6-row calendar grid (Monday-first)
  const calendarDays = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
    const mondayOffset = (firstDow + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < mondayOffset; i++) cells.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: `${viewYear}-${pad2(viewMonth)}-${pad2(d)}`, day: d });
    }
    while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
    return cells;
  }, [viewYear, viewMonth]);

  const yearOptions = useMemo(() => {
    const arr: number[] = [];
    for (let y = 2040; y >= 1940; y--) arr.push(y);
    return arr;
  }, []);

  const showClear = Boolean(!disabled && !required && text);

  return (
    <div ref={wrapperRef} className={`relative ${wrapperClassName || 'w-full'}`}>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        disabled={disabled}
        value={text}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        title={title || 'Định dạng ngày/tháng/năm (dd/mm/yyyy)'}
        maxLength={10}
        className={`${className} ${showClear ? 'pr-14' : 'pr-9'} font-mono ${
          invalid ? '!border-rose-500 ring-1 ring-rose-400/50' : ''
        }`}
      />
      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
        {showClear && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => pickDate('')}
            title="Xóa ngày"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => (open ? setOpen(false) : openCalendar())}
          title="Chọn ngày trên lịch (dd/mm/yyyy)"
          className="p-1 rounded-md text-slate-500 hover:text-[#1e3a5f] dark:text-slate-400 dark:hover:text-sky-400 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-40"
        >
          <Calendar className="h-3.5 w-3.5" />
        </button>
      </div>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            style={{ top: popupPos.top, left: popupPos.left }}
            className="fixed z-[9999] w-[280px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 text-xs select-none"
          >
            {/* Header: Prev | Month & Year selects | Next */}
            <div className="flex items-center justify-between gap-1 mb-2.5">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                title="Tháng trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1">
                <select
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {MONTHS_VN.map((lbl, idx) => (
                    <option key={lbl} value={idx + 1}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <select
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-1 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={nextMonth}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                title="Tháng sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekdays */}
            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold text-slate-400 mb-1">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.iso || !cell.day) {
                  return <div key={`empty-${idx}`} className="h-8" />;
                }
                const isSelected = cell.iso === value;
                const isToday = cell.iso === todayIso;
                const outOfRange = !isInRange(cell.iso);
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={outOfRange}
                    onClick={() => pickDate(cell.iso!)}
                    className={`h-8 rounded-lg text-xs font-semibold transition flex items-center justify-center ${
                      isSelected
                        ? 'bg-[#1e3a5f] text-white shadow-sm'
                        : isToday
                        ? 'border border-[#1e3a5f] dark:border-sky-400 text-[#1e3a5f] dark:text-sky-400 font-bold hover:bg-sky-50 dark:hover:bg-sky-950/40'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    } disabled:opacity-25 disabled:cursor-not-allowed`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
              <button
                type="button"
                disabled={!isInRange(todayIso)}
                onClick={() => pickDate(todayIso)}
                className="font-semibold text-[#1e3a5f] dark:text-sky-400 hover:underline disabled:opacity-40"
              >
                Hôm nay ({isoToDisplayVN(todayIso)})
              </button>
              {!required && (
                <button
                  type="button"
                  onClick={() => pickDate('')}
                  className="font-medium text-slate-400 hover:text-rose-600"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
