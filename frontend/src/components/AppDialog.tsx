import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Eye, EyeOff, HelpCircle, Info, KeyRound, Trash2, X } from 'lucide-react';

export type DialogTone = 'danger' | 'warning' | 'primary' | 'info';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  tone?: DialogTone;
}

export interface AlertDialogOptions {
  title?: string;
  message: string;
  confirmText?: string;
  tone?: DialogTone;
}

export interface PromptDialogOptions {
  title?: string;
  message: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  inputType?: 'text' | 'password';
  minLength?: number;
  minLengthMessage?: string;
  tone?: DialogTone;
}

type ActiveDialog =
  | { kind: 'confirm'; options: ConfirmDialogOptions; resolve: (val: boolean) => void }
  | { kind: 'alert'; options: AlertDialogOptions; resolve: () => void }
  | { kind: 'prompt'; options: PromptDialogOptions; resolve: (val: string | null) => void };

type Listener = (dialog: ActiveDialog | null) => void;

const queue: ActiveDialog[] = [];
let currentDialog: ActiveDialog | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const fn of listeners) fn(currentDialog);
}

function enqueue(dialog: ActiveDialog) {
  queue.push(dialog);
  if (!currentDialog) {
    currentDialog = queue.shift() || null;
    notify();
  }
}

function finishCurrent() {
  currentDialog = queue.shift() || null;
  notify();
}

function inferTone(text: string): DialogTone {
  const lower = text.toLowerCase();
  if (lower.includes('xóa') || lower.includes('thu hồi') || lower.includes('khóa tài khoản') || lower.includes('hủy ')) {
    return 'danger';
  }
  if (lower.includes('hoán đổi') || lower.includes('đặt lại') || lower.includes('lưu trữ')) {
    return 'warning';
  }
  return 'primary';
}

function inferTitle(kind: 'confirm' | 'alert' | 'prompt', message: string, tone: DialogTone): string {
  if (kind === 'alert') return 'Thông báo';
  if (kind === 'prompt') return 'Nhập thông tin';
  const lower = message.toLowerCase();
  if (lower.includes('xóa')) return 'Xác nhận xóa';
  if (lower.includes('thu hồi')) return 'Xác nhận thu hồi';
  if (lower.includes('hủy')) return 'Xác nhận hủy';
  if (lower.includes('hoán đổi')) return 'Hoán đổi vị trí ghế';
  if (lower.includes('khóa')) return 'Thay đổi trạng thái tài khoản';
  if (lower.includes('đặt lại mật khẩu')) return 'Đặt lại mật khẩu';
  return tone === 'danger' ? 'Xác nhận thao tác' : 'Xác nhận';
}

function inferConfirmLabel(message: string, tone: DialogTone): string {
  const lower = message.toLowerCase();
  if (lower.includes('xóa')) return 'Xóa';
  if (lower.includes('thu hồi')) return 'Thu hồi';
  if (lower.includes('hoán đổi')) return 'Hoán đổi ngay';
  if (lower.includes('hủy')) return 'Xác nhận hủy';
  if (lower.includes('khóa tài khoản')) return 'Khóa tài khoản';
  if (lower.includes('mở khóa')) return 'Mở khóa';
  if (lower.includes('đặt lại')) return 'Đặt lại';
  return tone === 'danger' ? 'Xác nhận' : 'Đồng ý';
}

export function appConfirm(input: string | ConfirmDialogOptions): Promise<boolean> {
  const options: ConfirmDialogOptions = typeof input === 'string' ? { message: input } : input;
  return new Promise<boolean>((resolve) => {
    enqueue({ kind: 'confirm', options, resolve });
  });
}

export function appAlert(input: string | AlertDialogOptions): Promise<void> {
  const options: AlertDialogOptions = typeof input === 'string' ? { message: input } : input;
  return new Promise<void>((resolve) => {
    enqueue({ kind: 'alert', options, resolve });
  });
}

export function appPrompt(options: PromptDialogOptions): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    enqueue({ kind: 'prompt', options, resolve });
  });
}

export function AppDialogHost() {
  const [dialog, setDialog] = useState<ActiveDialog | null>(currentDialog);
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const fn: Listener = (next) => {
      setDialog(next);
      setPromptError('');
      setShowPassword(false);
      if (next?.kind === 'prompt') {
        setPromptValue(next.options.defaultValue || '');
      } else {
        setPromptValue('');
      }
    };
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const t = window.setTimeout(() => {
      if (dialog.kind === 'prompt') {
        inputRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 20);
    return () => window.clearTimeout(t);
  }, [dialog]);

  const handleCancel = () => {
    if (!dialog) return;
    const d = dialog;
    finishCurrent();
    if (d.kind === 'confirm') d.resolve(false);
    else if (d.kind === 'prompt') d.resolve(null);
    else d.resolve();
  };

  const handleConfirm = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!dialog) return;
    if (dialog.kind === 'prompt') {
      const val = promptValue;
      const minLen = dialog.options.minLength ?? 0;
      if (minLen > 0 && val.trim().length < minLen) {
        setPromptError(dialog.options.minLengthMessage || `Vui lòng nhập tối thiểu ${minLen} ký tự`);
        inputRef.current?.focus();
        return;
      }
      const d = dialog;
      finishCurrent();
      d.resolve(val);
      return;
    }
    const d = dialog;
    finishCurrent();
    if (d.kind === 'confirm') d.resolve(true);
    else d.resolve();
  };

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog]);

  if (!dialog) return null;

  const tone: DialogTone = dialog.options.tone || inferTone(dialog.options.message);
  const title = dialog.options.title || inferTitle(dialog.kind, dialog.options.message, tone);
  const confirmText =
    dialog.options.confirmText ||
    (dialog.kind === 'alert'
      ? 'Đã hiểu'
      : dialog.kind === 'prompt'
      ? 'Xác nhận'
      : inferConfirmLabel(dialog.options.message, tone));
  const cancelText = dialog.kind !== 'alert' ? dialog.options.cancelText || 'Hủy' : '';

  const iconBoxCls =
    tone === 'danger'
      ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400 ring-4 ring-rose-50 dark:ring-rose-950/30'
      : tone === 'warning'
      ? 'bg-amber-100 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400 ring-4 ring-amber-50 dark:ring-amber-950/30'
      : 'bg-[#1e3a5f]/10 text-[#1e3a5f] dark:bg-sky-500/15 dark:text-sky-400 ring-4 ring-slate-100 dark:ring-sky-950/30';

  const confirmBtnCls =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-600/20'
      : tone === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm shadow-amber-600/20'
      : 'bg-[#1e3a5f] hover:bg-[#162d4a] text-white shadow-sm shadow-[#1e3a5f]/20';

  const Icon =
    dialog.kind === 'prompt' && dialog.options.inputType === 'password'
      ? KeyRound
      : dialog.kind === 'alert'
      ? Info
      : tone === 'danger'
      ? dialog.options.message.toLowerCase().includes('xóa')
        ? Trash2
        : AlertTriangle
      : tone === 'warning'
      ? AlertTriangle
      : HelpCircle;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={handleCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hcmue-dialog-title"
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-hcmue-welcome-in"
      >
        <div className="p-5 flex items-start gap-3.5">
          <div className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center ${iconBoxCls}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h3 id="hcmue-dialog-title" className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                {title}
              </h3>
              <button
                type="button"
                onClick={handleCancel}
                className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">
              {dialog.options.message}
            </p>

            {dialog.kind === 'prompt' && (
              <div className="pt-2 space-y-1.5">
                <div className="relative">
                  <input
                    ref={inputRef}
                    type={dialog.options.inputType === 'password' && !showPassword ? 'password' : 'text'}
                    value={promptValue}
                    onChange={(e) => {
                      setPromptValue(e.target.value);
                      if (promptError) setPromptError('');
                    }}
                    placeholder={dialog.options.placeholder || 'Nhập nội dung...'}
                    className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none ${
                      dialog.options.inputType === 'password' ? 'pr-9' : ''
                    } ${promptError ? 'border-rose-500 ring-1 ring-rose-400/50' : 'border-slate-300 dark:border-slate-700 focus:border-[#1e3a5f]'}`}
                  />
                  {dialog.options.inputType === 'password' && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  )}
                </div>
                {promptError && <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{promptError}</div>}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          {dialog.kind !== 'alert' && (
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {cancelText}
            </button>
          )}
          <button
            ref={confirmBtnRef}
            type="submit"
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${confirmBtnCls}`}
          >
            {confirmText}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
