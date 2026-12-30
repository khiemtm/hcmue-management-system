import React, { useCallback, useEffect, useState } from 'react';
import {
  Armchair,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Presentation,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { formatDateTimeVN, formatDateVN, vnLabel } from '../utils/format';

interface MyConferenceItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  eventDate: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  status: string;
  totalParticipants: number;
  myParticipant: {
    id: string;
    seatCode: string | null;
    delegateRole: string;
    status: string;
    checkedInAt: string | null;
    positionSnapshot: string | null;
    departmentSnapshot: string | null;
  } | null;
}

interface CurrentPerson {
  id: string;
  code: string;
  fullName: string;
  department: string | null;
  position: string | null;
  personType: string;
}

const STATUS_STYLE: Record<string, string> = {
  OPEN: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  DRAFT: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  CLOSED: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
};

export default function StaffConferencesPage() {
  const [items, setItems] = useState<MyConferenceItem[]>([]);
  const [person, setPerson] = useState<CurrentPerson | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get<{ data: MyConferenceItem[]; person: CurrentPerson | null }>('/conferences/my');
      setItems(res.data || []);
      setPerson(res.person || null);
    } catch (e: any) {
      if (!silent) toast.error(e?.message || 'Không thể tải danh sách Hội nghị');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const handleSelfCheckIn = async (conf: MyConferenceItem) => {
    if (busyId) return;
    setBusyId(conf.id);
    try {
      const res = await api.post(`/conferences/${conf.id}/self-check-in`);
      if (res.status === 'DUPLICATE') {
        toast.info('Bạn đã điểm danh Hội nghị này trước đó');
      } else {
        toast.success(`Đã điểm danh thành công: ${conf.name}`);
      }
      await load(true);
    } catch (e: any) {
      toast.error(e?.message || 'Không thể tự điểm danh lúc này');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Presentation className="w-5 h-5 text-[#1e3a5f] dark:text-sky-400" />
            Hội nghị &amp; Điểm danh
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {person
              ? `${person.fullName} (${person.code})${person.department ? ` · ${person.department}` : ''}`
              : 'Xem danh sách Hội nghị, vị trí chỗ ngồi và tự điểm danh khi Hội nghị đang mở.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(false)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-500">
          Đang tải danh sách Hội nghị…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <Presentation className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Hiện chưa có Hội nghị nào đang mở điểm danh
          </div>
          <p className="text-xs text-slate-500">
            Khi Nhà trường mở Hội nghị mới, thông tin và nút tự điểm danh sẽ hiển thị ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5 hcmue-stagger">
          {items.map((conf) => {
            const mp = conf.myParticipant;
            const isOpen = conf.status === 'OPEN';
            const isChecked = Boolean(mp?.checkedInAt);
            const seatLookupUrl = person?.code
              ? `/conference-seat/${encodeURIComponent(conf.code)}?q=${encodeURIComponent(person.code)}`
              : `/conference-seat/${encodeURIComponent(conf.code)}`;

            return (
              <div
                key={conf.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs hcmue-card-interactive space-y-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {conf.code}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          STATUS_STYLE[conf.status] || STATUS_STYLE.DRAFT
                        }`}
                      >
                        {isOpen ? 'Đang mở điểm danh' : vnLabel(conf.status)}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {conf.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {conf.eventDate && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="w-3.5 h-3.5 shrink-0" /> {formatDateVN(conf.eventDate)}
                        </span>
                      )}
                      {conf.startTime && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0" /> {conf.startTime}
                          {conf.endTime ? ` – ${conf.endTime}` : ''}
                        </span>
                      )}
                      {conf.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0" /> {conf.location}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Seat badge if assigned */}
                  {mp?.seatCode && (
                    <div className="rounded-xl bg-[#1e3a5f] text-white px-3.5 py-2 text-center shrink-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-200 flex items-center justify-center gap-1">
                        <Armchair className="w-3 h-3" /> Chỗ ngồi
                      </div>
                      <div className="font-mono text-xl font-black text-amber-300 leading-tight">
                        {mp.seatCode}
                      </div>
                    </div>
                  )}
                </div>

                {/* Status & Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    {isChecked ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Đã điểm danh lúc {formatDateTimeVN(mp?.checkedInAt)}
                      </span>
                    ) : isOpen ? (
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        Chưa điểm danh — bạn có thể tự điểm danh ngay bên dưới
                      </span>
                    ) : (
                      <span className="text-slate-500">Hội nghị hiện không mở điểm danh</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    {isOpen && !isChecked && (
                      <button
                        type="button"
                        disabled={busyId === conf.id}
                        onClick={() => void handleSelfCheckIn(conf)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50"
                      >
                        <UserCheck className="w-4 h-4" />
                        {busyId === conf.id ? 'Đang điểm danh...' : 'Tự điểm danh ngay'}
                      </button>
                    )}
                    <a
                      href={seatLookupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Thẻ đại biểu &amp; Sơ đồ ghế
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
