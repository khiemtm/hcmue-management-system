import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  Activity,
  Armchair,
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  GraduationCap,
  LayoutGrid,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  QrCode,
  Radio,
  RefreshCw,
  Repeat,
  Search,
  Sun,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import {
  compareSeatRows,
  DELEGATE_ROLE_META,
  expandRowSlots,
  getDefaultSeatMapForLocation,
  getInitials,
  getShortDisplayName,
  isStaffType,
  isValidSeatMapConfig,
  normalizeDelegateRole,
  normalizeSeatCode,
  SeatMapConfig,
  splitSeatRow,
} from '../utils/conferenceHall';
import { formatDateVN, playBeep, vnLabel } from '../utils/format';
import { toast } from 'sonner';

interface LiveDelegate {
  id: string;
  personId?: string;
  personCode: string;
  fullName: string;
  department: string | null;
  position: string | null;
  cohort: string | null;
  personType: string;
  delegateRole?: string;
  seatCode: string | null;
  checkedInAt: string | null;
  source?: string;
}

interface DeptProgress {
  department: string;
  total: number;
  checkedIn: number;
  excused?: number;
  staffTotal: number;
  staffCheckedIn: number;
  studentTotal: number;
  studentCheckedIn: number;
  percent: number;
}

interface SeatCell {
  id: string;
  seatCode: string;
  fullName: string;
  personCode: string;
  department: string;
  personType: string;
  delegateRole?: string;
  checkedInAt: string | null;
}

interface LiveBoardPayload {
  conference: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    eventDate: string | null;
    startTime?: string | null;
    endTime?: string | null;
    location: string | null;
    status: string;
    settings?: Record<string, any> | null;
    seatMapConfig?: SeatMapConfig | null;
  };
  serverTime: string;
  stats: {
    total: number;
    checkedIn: number;
    pending: number;
    excusedCount?: number;
    materialsReceivedCount?: number;
    percent: number;
    staffTotal: number;
    staffCheckedIn: number;
    studentTotal: number;
    studentCheckedIn: number;
    vipTotal?: number;
    vipCheckedIn?: number;
    assignedSeats: number;
    seatedCheckedIn: number;
  };
  recentCheckIns: LiveDelegate[];
  departments: DeptProgress[];
  timeline: Array<{ label: string; count: number }>;
  seats: SeatCell[];
}

interface QueuedAnimation {
  delegate: LiveDelegate;
  isDemo: boolean;
}

interface WelcomeOverlayState {
  delegate: LiveDelegate;
  phase: 'SHOW' | 'EXIT';
}

interface FlyingBadgeState {
  fullName: string;
  shortName: string;
  seatCode: string;
  isStaff: boolean;
  isVip: boolean;
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

function formatTimeOnlyVN(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return '—';
  }
}

export default function ConferenceLiveBoardPage() {
  const { id = '', token = '' } = useParams();
  const isTokenMode = Boolean(token);
  const navigate = useNavigate();

  const [board, setBoard] = useState<LiveBoardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [spotlight, setSpotlight] = useState<LiveDelegate | null>(null);
  const [spotlightPulse, setSpotlightPulse] = useState(false);
  const [spotlightPhotoOk, setSpotlightPhotoOk] = useState(true);

  // Welcome -> Jump-to-Seat -> Seat-Light-Up choreography states
  const [welcomeOverlay, setWelcomeOverlay] = useState<WelcomeOverlayState | null>(null);
  const [flyingBadge, setFlyingBadge] = useState<FlyingBadgeState | null>(null);
  const [impactSeatCode, setImpactSeatCode] = useState<string | null>(null);
  const [recentGlowSeats, setRecentGlowSeats] = useState<Record<string, number>>({});
  // Real check-in optimistic illumination (cleared immediately on cancel!)
  const [localLitSeats, setLocalLitSeats] = useState<Record<string, { fullName: string; checkedInAt: string }>>({});
  // Ephemeral demo/preview glow (NEVER corrupts real check-in state!)
  const [previewLitSeat, setPreviewLitSeat] = useState<string | null>(null);

  // View & operator controls
  const [viewTab, setViewTab] = useState<'SEATS' | 'DEPARTMENTS' | 'TIMELINE'>('SEATS');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [seatSearch, setSeatSearch] = useState('');
  const [compactSeats, setCompactSeats] = useState(true);
  const [autoCycle, setAutoCycle] = useState(false);
  const [deptSearch, setDeptSearch] = useState('');
  const [stageDark, setStageDark] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [socketOnline, setSocketOnline] = useState(false);
  const [clockText, setClockText] = useState('');
  const [dateText, setDateText] = useState('');
  const [hoveredSeat, setHoveredSeat] = useState<SeatCell | null>(null);
  const [lookupQrUrl, setLookupQrUrl] = useState('');

  const seatRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const welcomeCardRef = useRef<HTMLDivElement | null>(null);
  const animQueueRef = useRef<QueuedAnimation[]>([]);
  const animRunningRef = useRef(false);
  const recentAnimatedRef = useRef<Map<string, number>>(new Map());
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const refreshTimerRef = useRef<number | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = window.setTimeout(resolve, ms);
      timersRef.current.push(t);
    });

  // Live VN digital clock
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClockText(
        now.toLocaleTimeString('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
      setDateText(
        now.toLocaleDateString('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      );
    };
    tick();
    const iv = window.setInterval(tick, 1000);
    return () => window.clearInterval(iv);
  }, []);

  const loadBoard = useCallback(
    async (silent = false) => {
      if (!isTokenMode && !id) return;
      if (isTokenMode && !token) return;
      if (!silent) setLoading(true);
      try {
        const endpoint = isTokenMode
          ? `/conferences/public/live/${encodeURIComponent(token)}`
          : `/conferences/${id}/live`;
        const res = await api.get(endpoint);
        const data: LiveBoardPayload = res.data;
        if (!mountedRef.current) return;
        setAccessError(null);
        setBoard(data);
        setSpotlight((prev) => prev || data.recentCheckIns[0] || null);
        // Sync localLitSeats against truth from server so cancelled seats NEVER stay stuck lit!
        const serverCheckedSet = new Set(
          (data.seats || []).filter((s) => Boolean(s.checkedInAt)).map((s) => s.seatCode.trim().toUpperCase())
        );
        setLocalLitSeats((prev) => {
          const next: typeof prev = {};
          for (const [k, v] of Object.entries(prev)) {
            if (serverCheckedSet.has(k)) next[k] = v;
          }
          return next;
        });
      } catch (e: any) {
        if (!mountedRef.current) return;
        if (!silent) {
          const msg = e?.message || 'Không thể tải màn hình Live Hội nghị';
          setAccessError(msg);
          toast.error(msg);
        }
      } finally {
        if (!silent && mountedRef.current) setLoading(false);
      }
    },
    [id, token, isTokenMode]
  );

  const scheduleBoardRefresh = useCallback(() => {
    if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      void loadBoard(true);
    }, 350);
  }, [loadBoard]);

  // Auto-cycle tabs when enabled (snaps back to SEATS on incoming check-in)
  useEffect(() => {
    if (!autoCycle) return;
    const order: Array<'SEATS' | 'DEPARTMENTS' | 'TIMELINE'> = ['SEATS', 'DEPARTMENTS', 'TIMELINE'];
    const iv = window.setInterval(() => {
      if (animRunningRef.current) return;
      setViewTab((cur) => order[(order.indexOf(cur) + 1) % order.length]);
    }, 18000);
    return () => window.clearInterval(iv);
  }, [autoCycle]);

  // Generate QR for public seat lookup if enabled in settings
  useEffect(() => {
    const code = board?.conference?.code;
    const showQr = Boolean(board?.conference?.settings?.showLookupQrOnLive);
    if (!code || !showQr) {
      setLookupQrUrl('');
      return;
    }
    const url = `${window.location.origin}/conference-seat/${encodeURIComponent(code)}`;
    QRCode.toDataURL(url, { width: 140, margin: 1 })
      .then(setLookupQrUrl)
      .catch(() => setLookupQrUrl(''));
  }, [board?.conference?.code, board?.conference?.settings?.showLookupQrOnLive]);

  // Smooth parabolic jump animation from Welcome Banner -> exact Seat Element
  const flyNameIntoSeat = useCallback(
    (delegate: LiveDelegate, startX: number, startY: number, seatEl: HTMLButtonElement, fast: boolean) =>
      new Promise<void>((resolve) => {
        const rect = seatEl.getBoundingClientRect();
        const targetX = rect.left + rect.width / 2;
        const targetY = rect.top + rect.height / 2;
        const duration = fast ? 540 : 820;
        const dist = Math.hypot(targetX - startX, targetY - startY);
        const arcHeight = Math.min(180, Math.max(70, dist * 0.28));
        const startedAt = performance.now();
        const shortName = getShortDisplayName(delegate.fullName);
        const isStaff = isStaffType(delegate.personType);
        const isVip = normalizeDelegateRole(delegate.delegateRole) === 'VIP';
        const seatCode = (delegate.seatCode || '').trim().toUpperCase();

        const step = (now: number) => {
          if (!mountedRef.current) {
            resolve();
            return;
          }
          const rawT = Math.min(1, (now - startedAt) / duration);
          const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
          const x = startX + (targetX - startX) * ease;
          const y = startY + (targetY - startY) * ease - Math.sin(Math.PI * rawT) * arcHeight;
          const scale = 1.2 - 0.42 * ease;
          const opacity = rawT > 0.92 ? (1 - rawT) / 0.08 : 1;

          setFlyingBadge({
            fullName: delegate.fullName,
            shortName,
            seatCode,
            isStaff,
            isVip,
            x,
            y,
            scale,
            opacity,
          });

          if (rawT < 1) {
            rafRef.current = requestAnimationFrame(step);
          } else {
            setFlyingBadge(null);
            resolve();
          }
        };

        rafRef.current = requestAnimationFrame(step);
      }),
    []
  );

  // Process check-in animation queue sequentially
  const drainAnimationQueue = useCallback(async () => {
    if (animRunningRef.current) return;
    animRunningRef.current = true;
    try {
      while (animQueueRef.current.length > 0 && mountedRef.current) {
        const { delegate, isDemo } = animQueueRef.current.shift()!;
        const fast = animQueueRef.current.length > 0;
        const seatKey = delegate.seatCode ? normalizeSeatCode(delegate.seatCode) : '';

        setSpotlightPhotoOk(true);
        if (!isDemo) setSpotlight(delegate);
        setSpotlightPulse(true);
        if (soundRef.current) playBeep('success');

        if (seatKey) {
          setViewTab('SEATS');
          setSectionFilter('ALL');
        }

        // BEAT 1: Welcome overlay (single 5-second display)
        setWelcomeOverlay({ delegate, phase: 'SHOW' });
        await sleep(fast ? 2500 : 5000);
        if (!mountedRef.current) break;

        const wRect = welcomeCardRef.current?.getBoundingClientRect();
        const startX = wRect ? wRect.left + wRect.width / 2 : window.innerWidth * 0.48;
        const startY = wRect ? wRect.top + wRect.height * 0.45 : window.innerHeight * 0.45;

        setWelcomeOverlay({ delegate, phase: 'EXIT' });
        await sleep(220);
        if (!mountedRef.current) break;
        setWelcomeOverlay(null);

        // BEAT 2: Scroll target seat into view and launch parabolic jump
        if (seatKey) {
          const seatEl = seatRefs.current.get(seatKey);
          if (seatEl) {
            seatEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            await sleep(180);
            if (!mountedRef.current) break;
            await flyNameIntoSeat(delegate, startX, startY, seatEl, fast);
            if (!mountedRef.current) break;
          }

          // BEAT 3: Impact! Only real check-ins persist in localLitSeats
          if (!isDemo) {
            setLocalLitSeats((prev) => ({
              ...prev,
              [seatKey]: {
                fullName: delegate.fullName,
                checkedInAt: delegate.checkedInAt || new Date().toISOString(),
              },
            }));
            setRecentGlowSeats((prev) => ({ ...prev, [seatKey]: Date.now() }));
          } else {
            setPreviewLitSeat(seatKey);
            const t = window.setTimeout(() => {
              if (mountedRef.current) setPreviewLitSeat((cur) => (cur === seatKey ? null : cur));
            }, 3500);
            timersRef.current.push(t);
          }

          setImpactSeatCode(seatKey);
          await sleep(fast ? 350 : 700);
          if (mountedRef.current) setImpactSeatCode((cur) => (cur === seatKey ? null : cur));
        }

        await sleep(fast ? 150 : 300);
        if (mountedRef.current) setSpotlightPulse(false);
      }
    } finally {
      animRunningRef.current = false;
    }
  }, [flyNameIntoSeat]);

  const enqueueCheckInAnimation = useCallback(
    (delegate: LiveDelegate, opts?: { isDemo?: boolean }) => {
      const dedupeKey = `${delegate.id || delegate.personCode || delegate.fullName}:${opts?.isDemo ? 'demo' : 'live'}`;
      const now = Date.now();
      const prevAt = recentAnimatedRef.current.get(dedupeKey) || 0;
      if (now - prevAt < 7000) return;
      recentAnimatedRef.current.set(dedupeKey, now);
      // Keep map bounded
      if (recentAnimatedRef.current.size > 200) {
        for (const [k, ts] of recentAnimatedRef.current.entries()) {
          if (now - ts > 15000) recentAnimatedRef.current.delete(k);
        }
      }
      animQueueRef.current.push({ delegate, isDemo: Boolean(opts?.isDemo) });
      void drainAnimationQueue();
    },
    [drainAnimationQueue]
  );

  // Real-time Socket.IO subscription (supports BOTH authenticated admin/operator AND standalone liveDisplayToken!)
  useEffect(() => {
    void loadBoard(false);

    let activeSocket: Socket;
    let ownsSocket = false;
    if (isTokenMode) {
      activeSocket = io('/', {
        path: '/socket.io',
        auth: { conferenceLiveToken: token },
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 2000,
      });
      ownsSocket = true;
    } else {
      activeSocket = getSocket();
    }

    const joinRoom = () => {
      setSocketOnline(true);
      if (!isTokenMode && id) activeSocket.emit('join:conference', id);
    };
    const onDisconnect = () => setSocketOnline(false);

    if (activeSocket.connected) joinRoom();
    activeSocket.on('connect', joinRoom);
    activeSocket.on('disconnect', onDisconnect);

    const handleIncomingHighlight = (payload: any, isReplay = false) => {
      if (!isTokenMode && payload?.conferenceId && payload.conferenceId !== id) return;
      if (payload?.participant) {
        const incoming: LiveDelegate = {
          id: payload.participant.id || payload.participantId,
          personId: payload.participant.personId,
          personCode: payload.participant.personCode || '',
          fullName: payload.participant.fullName || '',
          department: payload.participant.department || null,
          position: payload.participant.position || null,
          cohort: payload.participant.cohort || null,
          personType: payload.participant.personType || 'SINH_VIEN',
          delegateRole: payload.participant.delegateRole || 'DELEGATE',
          seatCode: payload.participant.seatCode || null,
          checkedInAt: payload.checkedInAt || new Date().toISOString(),
          source: payload.source || 'NFC',
        };
        enqueueCheckInAnimation(incoming, { isDemo: isReplay });
      }
      if (!isReplay) scheduleBoardRefresh();
    };

    const onCheckedIn = (payload: any) => handleIncomingHighlight(payload, false);
    const onReplay = (payload: any) => handleIncomingHighlight(payload, true);

    const onCancelled = (payload: any) => {
      if (!isTokenMode && payload?.conferenceId && payload.conferenceId !== id) return;
      const seatKey = payload?.seatCode ? normalizeSeatCode(String(payload.seatCode)) : '';
      if (seatKey) {
        setLocalLitSeats((prev) => {
          const next = { ...prev };
          delete next[seatKey];
          return next;
        });
        setRecentGlowSeats((prev) => {
          const next = { ...prev };
          delete next[seatKey];
          return next;
        });
      }
      scheduleBoardRefresh();
    };

    const onAnyUpdate = (payload: any) => {
      if (!isTokenMode && payload?.conferenceId && payload.conferenceId !== id) return;
      scheduleBoardRefresh();
    };

    const onDeleted = (payload: any) => {
      if (!isTokenMode && payload?.conferenceId === id) {
        toast.warning('Hội nghị này đã bị xóa');
        navigate('/admin/conferences');
      }
    };

    activeSocket.on('conference:participant_checked_in', onCheckedIn);
    activeSocket.on('conference:spotlight_replay', onReplay);
    activeSocket.on('conference:participant_checkin_cancelled', onCancelled);
    activeSocket.on('conference:participants_updated', onAnyUpdate);
    activeSocket.on('conference:seats_updated', onAnyUpdate);
    activeSocket.on('conference:opened', onAnyUpdate);
    activeSocket.on('conference:closed', onAnyUpdate);
    activeSocket.on('conference:updated', onAnyUpdate);
    activeSocket.on('conference:deleted', onDeleted);

    const pollIv = window.setInterval(() => void loadBoard(true), 12000);

    return () => {
      if (!isTokenMode && id) activeSocket.emit('leave:conference', id);
      activeSocket.off('connect', joinRoom);
      activeSocket.off('disconnect', onDisconnect);
      activeSocket.off('conference:participant_checked_in', onCheckedIn);
      activeSocket.off('conference:spotlight_replay', onReplay);
      activeSocket.off('conference:participant_checkin_cancelled', onCancelled);
      activeSocket.off('conference:participants_updated', onAnyUpdate);
      activeSocket.off('conference:seats_updated', onAnyUpdate);
      activeSocket.off('conference:opened', onAnyUpdate);
      activeSocket.off('conference:closed', onAnyUpdate);
      activeSocket.off('conference:updated', onAnyUpdate);
      activeSocket.off('conference:deleted', onDeleted);
      if (ownsSocket) activeSocket.disconnect();
      window.clearInterval(pollIv);
    };
  }, [id, token, isTokenMode, loadBoard, navigate, scheduleBoardRefresh, enqueueCheckInAnimation]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // ignore
    }
  };

  // Lookup map from seatCode -> SeatCell
  const seatCellMap = useMemo(() => {
    const map = new Map<string, SeatCell>();
    for (const s of board?.seats || []) {
      const k = normalizeSeatCode(s.seatCode);
      if (k && !map.has(k)) map.set(k, s);
    }
    return map;
  }, [board?.seats]);

  const hallConfig: SeatMapConfig | null = useMemo(() => {
    if (isValidSeatMapConfig(board?.conference?.seatMapConfig)) {
      return board!.conference.seatMapConfig as SeatMapConfig;
    }
    return getDefaultSeatMapForLocation(board?.conference?.location, board?.conference?.settings?.stageLabel);
  }, [board?.conference?.seatMapConfig, board?.conference?.location, board?.conference?.settings?.stageLabel]);

  // Fallback auto symmetric 2-wing layout when no custom hallConfig is set
  const autoSeatLayout = useMemo(() => {
    if (!board?.seats?.length) {
      return {
        rows: [] as Array<{ row: string; left: Array<SeatCell & { num: number }>; right: Array<SeatCell & { num: number }> }>,
        maxLeft: 0,
        maxRight: 0,
      };
    }
    const grouped = new Map<string, Array<SeatCell & { num: number }>>();
    for (const s of board.seats) {
      const parsed = splitSeatRow(s.seatCode);
      const list = grouped.get(parsed.row) || [];
      list.push({ ...s, num: parsed.num });
      grouped.set(parsed.row, list);
    }
    let maxLeft = 0;
    let maxRight = 0;
    const rows = Array.from(grouped.entries())
      .sort(([a], [b]) => compareSeatRows(a, b))
      .map(([row, cells]) => {
        const sorted = cells.sort((x, y) => x.num - y.num || x.seatCode.localeCompare(y.seatCode));
        const splitIdx = Math.ceil(sorted.length / 2);
        const left = sorted.slice(0, splitIdx);
        const right = sorted.slice(splitIdx);
        if (left.length > maxLeft) maxLeft = left.length;
        if (right.length > maxRight) maxRight = right.length;
        return { row, left, right };
      });
    return { rows, maxLeft, maxRight };
  }, [board?.seats]);

  // Quick seat/name search on Live Map
  const matchedSearchSeats = useMemo(() => {
    const q = seatSearch.trim().toLowerCase();
    if (!q) return new Set<string>();
    const set = new Set<string>();
    for (const s of board?.seats || []) {
      if (
        s.seatCode.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.personCode.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q)
      ) {
        set.add(normalizeSeatCode(s.seatCode));
      }
    }
    return set;
  }, [board?.seats, seatSearch]);

  useEffect(() => {
    if (matchedSearchSeats.size === 1) {
      const onlyKey = Array.from(matchedSearchSeats)[0];
      const el = seatRefs.current.get(onlyKey);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  }, [matchedSearchSeats]);

  const filteredDepartments = useMemo(() => {
    const list = board?.departments || [];
    const q = deptSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => d.department.toLowerCase().includes(q));
  }, [board?.departments, deptSearch]);

  const maxTimelineCount = useMemo(() => {
    const tl = board?.timeline || [];
    return Math.max(1, ...tl.map((t) => t.count));
  }, [board?.timeline]);

  const dark = stageDark;
  const pageBg = dark ? 'bg-[#060d1f] text-slate-100' : 'bg-slate-50 text-slate-900';
  const cardBg = dark
    ? 'bg-slate-900/80 border-slate-800/90 backdrop-blur-md'
    : 'bg-white border-slate-200 shadow-xs';
  const mutedText = dark ? 'text-slate-400' : 'text-slate-500';

  if (loading && !board) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${pageBg}`}>
        <div className="text-center space-y-3">
          <Radio className="w-10 h-10 text-emerald-400 mx-auto animate-pulse" />
          <div className="text-sm font-semibold">Đang kết nối Màn hình Live Hội nghị...</div>
        </div>
      </div>
    );
  }

  if (!board) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center gap-4 p-6 ${pageBg}`}>
        <div className="text-base font-bold text-center">{accessError || 'Không tìm thấy Hội nghị hoặc bạn không có quyền xem'}</div>
        {!isTokenMode && (
          <Link
            to="/admin/conferences"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1e3a5f] text-white text-xs font-semibold"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại danh sách Hội nghị
          </Link>
        )}
      </div>
    );
  }

  const { conference, stats, recentCheckIns, timeline } = board;
  const confSettings = (conference.settings && typeof conference.settings === 'object' ? conference.settings : {}) as Record<string, any>;
  const stageBannerText = hallConfig?.stageLabel || confSettings.stageLabel || 'SÂN KHẤU / ĐOÀN CHỦ TỌA';
  const welcomeTitleText = confSettings.welcomeTitle || 'Chào mừng đại biểu tham dự Hội nghị';
  const activeSpotlight = spotlight || recentCheckIns[0] || null;
  const spotlightIsStaff = isStaffType(activeSpotlight?.personType);
  const spotlightIsVip = normalizeDelegateRole(activeSpotlight?.delegateRole) === 'VIP';
  const staffPct = stats.staffTotal > 0 ? Math.round((stats.staffCheckedIn / stats.staffTotal) * 100) : 0;
  const studentPct = stats.studentTotal > 0 ? Math.round((stats.studentCheckedIn / stats.studentTotal) * 100) : 0;
  const isOpen = conference.status === 'OPEN';
  const hasSearch = seatSearch.trim().length > 0;
  const seatHeightClass = compactSeats ? 'h-full min-h-[15px]' : 'h-[44px]';
  const minSeatWidth = compactSeats ? '0px' : '64px';

  const renderSeatButton = (cell: SeatCell, isVipZone = false) => {
    const seatKey = normalizeSeatCode(cell.seatCode);
    const litInfo = localLitSeats[seatKey];
    const checked = Boolean(cell.checkedInAt || litInfo);
    const isPreviewing = previewLitSeat === seatKey;
    const isImpacting = impactSeatCode === seatKey;
    const isRecentGlow = Boolean(recentGlowSeats[seatKey] && Date.now() - recentGlowSeats[seatKey] < 35000);
    const isVip = normalizeDelegateRole(cell.delegateRole) === 'VIP' || isVipZone;
    const isSearchHit = matchedSearchSeats.has(seatKey);
    const displayShortName = getShortDisplayName(litInfo?.fullName || cell.fullName);

    return (
      <button
        key={cell.id}
        ref={(el) => {
          if (el) seatRefs.current.set(seatKey, el);
          else seatRefs.current.delete(seatKey);
        }}
        type="button"
        onMouseEnter={() => setHoveredSeat(cell)}
        onClick={() => setHoveredSeat(cell)}
        className={`relative w-full ${seatHeightClass} ${
          compactSeats ? 'px-0 py-0 rounded-[3px]' : 'px-1 py-0.5 rounded-lg'
        } border flex flex-col items-center justify-center transition-colors duration-300 ${
          hasSearch && !isSearchHit ? 'opacity-20' : ''
        } ${
          isSearchHit
            ? 'ring-2 ring-sky-400 z-10'
            : ''
        } ${
          isImpacting
            ? 'z-20 bg-emerald-500 text-white border-amber-300 ring-2 ring-amber-300'
            : isPreviewing
            ? 'bg-emerald-500 text-white border-amber-300 ring-2 ring-amber-300'
            : isRecentGlow && checked
            ? 'bg-emerald-600 text-white border-emerald-300 ring-1 ring-emerald-300'
            : checked
            ? isVip
              ? 'bg-amber-500 text-slate-950 border-amber-300'
              : 'bg-emerald-600 text-white border-emerald-400/70 hover:bg-emerald-500'
            : isVip
            ? dark
              ? 'bg-amber-950/35 text-amber-200 border-amber-500/40 hover:border-amber-400'
              : 'bg-amber-50 text-amber-900 border-amber-300'
            : dark
            ? 'bg-slate-800/70 text-slate-300 border-slate-700/80 hover:border-sky-400/60 hover:bg-slate-800'
            : 'bg-slate-100 text-slate-600 border-slate-200 hover:border-slate-400'
        }`}
        title={`${cell.seatCode} — ${cell.fullName} (${cell.department})`}
      >
        <div
          className={`font-mono font-bold leading-none flex items-center gap-0.5 ${
            compactSeats ? 'text-[7.5px] xl:text-[8.5px]' : 'text-[10px] sm:text-[11px] font-black'
          }`}
        >
          {isVip && !compactSeats && <Crown className="w-2.5 h-2.5 shrink-0" />}
          <span>{cell.seatCode}</span>
        </div>
        {!compactSeats && (
          <div
            className={`text-[9.5px] font-medium truncate max-w-full leading-tight mt-0.5 ${
              isImpacting || isPreviewing || (checked && isVip)
                ? 'text-slate-950 font-bold'
                : checked
                ? 'text-emerald-50'
                : dark
                ? 'text-slate-400'
                : 'text-slate-500'
            }`}
          >
            {displayShortName}
          </div>
        )}
      </button>
    );
  };

  return (
    <div className={`min-h-screen lg:h-screen lg:overflow-hidden flex flex-col relative ${pageBg} transition-colors duration-200`}>
      {/* Top Broadcast Header */}
      <header
        className={`shrink-0 border-b px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
          dark ? 'bg-[#0a142d]/95 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {!isTokenMode && (
            <Link
              to={`/admin/conferences/${id}`}
              className={`p-2 rounded-xl border transition shrink-0 ${
                dark
                  ? 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
              title="Quay lại chi tiết Hội nghị"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
          )}
          <img
            src="/logo_hcmue.png"
            alt="Trường ĐH Sư phạm TP.HCM"
            className="w-10 h-10 sm:w-11 sm:h-11 object-contain rounded-lg bg-white/95 p-1 shrink-0 border border-slate-200/60"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide ${
                  isOpen
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isOpen ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                {isOpen ? 'TRỰC TIẾP' : vnLabel(conference.status).toUpperCase()}
              </span>
              <span
                className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                  dark ? 'bg-sky-500/15 text-sky-300' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {conference.code}
              </span>
              <span className={`hidden sm:inline-flex items-center gap-1 text-[11px] ${mutedText}`}>
                {socketOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" /> Đã kết nối
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-400" /> Đang đồng bộ
                  </>
                )}
              </span>
            </div>
            <h1 className="text-base sm:text-xl lg:text-2xl font-extrabold tracking-tight truncate mt-0.5">
              {conference.name}
            </h1>
            <div className={`text-[11px] sm:text-xs flex flex-wrap items-center gap-x-3 gap-y-0.5 ${mutedText}`}>
              {conference.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {conference.location}
                </span>
              )}
              {conference.eventDate && <span>Ngày: {formatDateVN(conference.eventDate)}</span>}
              {conference.startTime && (
                <span>
                  {conference.startTime}
                  {conference.endTime ? ` – ${conference.endTime}` : ''}
                </span>
              )}
              <span>Trường Đại học Sư phạm TP.HCM</span>
            </div>
          </div>
        </div>

        {/* Right: Digital Clock + Broadcast Controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div
            className={`hidden md:flex flex-col items-end px-3.5 py-1.5 rounded-xl border ${
              dark ? 'bg-slate-900/90 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="font-mono text-lg font-extrabold tracking-wider tabular-nums leading-none text-sky-400">
              {clockText}
            </div>
            <div className={`text-[10px] mt-0.5 ${mutedText}`}>{dateText}</div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAutoCycle((v) => !v)}
              className={`p-2 rounded-xl border transition ${
                autoCycle
                  ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
                  : dark
                  ? 'border-slate-700 bg-slate-800/80 text-slate-400 hover:text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
              title={autoCycle ? 'Tắt tự động chuyển tab' : 'Bật tự động luân phiên Sơ đồ / Đơn vị / Nhịp độ'}
            >
              <Repeat className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void loadBoard(true)}
              className={`p-2 rounded-xl border transition ${
                dark
                  ? 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
              title="Làm mới ngay"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className={`p-2 rounded-xl border transition ${
                soundEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                  : dark
                  ? 'border-slate-700 bg-slate-800/80 text-slate-400 hover:text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
              }`}
              title={soundEnabled ? 'Tắt âm thanh chào mừng' : 'Bật âm thanh chào mừng'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setStageDark((d) => !d)}
              className={`p-2 rounded-xl border transition ${
                dark
                  ? 'border-slate-700 bg-slate-800/80 text-amber-300 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title={dark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Sân khấu (Tối)'}
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition"
              title="Toàn màn hình (Trình chiếu TV / LED)"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Thu nhỏ' : 'Trình chiếu'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Dashboard Content */}
      <main className="flex-1 min-h-0 p-3.5 lg:p-4 flex flex-col gap-3.5 overflow-y-auto lg:overflow-hidden">
        {/* Top Executive KPI Strip */}
        <section className="shrink-0 grid grid-cols-2 lg:grid-cols-12 gap-3">
          <div
            className={`col-span-2 lg:col-span-4 rounded-xl border p-3.5 flex flex-col justify-between ${
              dark
                ? 'bg-[#0f2442] border-slate-700'
                : 'bg-[#1e3a5f] border-[#1e3a5f] text-white'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-sky-200">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> TỔNG TIẾN ĐỘ CHECK-IN
              </span>
              <span className="text-2xl font-bold text-emerald-400 tabular-nums">{stats.percent}%</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-white tabular-nums">
                {stats.checkedIn.toLocaleString('vi-VN')}
              </span>
              <span className="text-base font-medium text-sky-200/80 tabular-nums">
                / {stats.total.toLocaleString('vi-VN')} đại biểu
              </span>
            </div>
            <div className="mt-2 h-2 w-full rounded-full bg-slate-950/50 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                style={{ width: `${Math.min(100, stats.percent)}%` }}
              />
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-2xl border p-3.5 flex flex-col justify-between ${cardBg}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
              <span>Cán bộ / GV</span>
              <Briefcase className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-black text-indigo-400 tabular-nums">
                {stats.staffCheckedIn.toLocaleString('vi-VN')}
              </span>
              <span className={`text-sm font-semibold tabular-nums ${mutedText}`}>
                / {stats.staffTotal.toLocaleString('vi-VN')}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${dark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                <div className="h-full bg-indigo-500 rounded-full transition-all duration-500" style={{ width: `${staffPct}%` }} />
              </div>
              <span className="text-[11px] font-bold text-indigo-400 tabular-nums">{staffPct}%</span>
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-2xl border p-3.5 flex flex-col justify-between ${cardBg}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
              <span>Sinh viên</span>
              <GraduationCap className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-black text-sky-400 tabular-nums">
                {stats.studentCheckedIn.toLocaleString('vi-VN')}
              </span>
              <span className={`text-sm font-semibold tabular-nums ${mutedText}`}>
                / {stats.studentTotal.toLocaleString('vi-VN')}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${dark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                <div className="h-full bg-sky-500 rounded-full transition-all duration-500" style={{ width: `${studentPct}%` }} />
              </div>
              <span className="text-[11px] font-bold text-sky-400 tabular-nums">{studentPct}%</span>
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-2xl border p-3.5 flex flex-col justify-between ${cardBg}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
              <span>Chưa check-in</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-1 text-2xl font-black text-amber-400 tabular-nums">
              {stats.pending.toLocaleString('vi-VN')}
            </div>
            <div className={`mt-1.5 text-[11px] ${mutedText}`}>
              {stats.excusedCount ? `${stats.excusedCount} vắng có phép` : 'Đang chờ tiếp đón'}
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-2xl border p-3.5 flex flex-col justify-between ${cardBg}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${mutedText}`}>
              <span>Ghế đã sáng</span>
              <Armchair className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-black text-emerald-400 tabular-nums">
                {stats.seatedCheckedIn.toLocaleString('vi-VN')}
              </span>
              <span className={`text-sm font-semibold tabular-nums ${mutedText}`}>
                / {stats.assignedSeats.toLocaleString('vi-VN')}
              </span>
            </div>
            <div className={`mt-1.5 text-[11px] ${mutedText}`}>
              {(stats.vipTotal ?? 0) > 0 ? `VIP có mặt: ${stats.vipCheckedIn ?? 0}/${stats.vipTotal}` : 'Đã vào chỗ ngồi'}
            </div>
          </div>
        </section>

        {/* Main 12-Column Live Stage */}
        <section className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* LEFT 4 COLS: Spotlight + Live Ticker + Optional QR Card */}
          <div className="lg:col-span-4 flex flex-col gap-3.5 min-h-0">
            <div
              className={`shrink-0 rounded-xl border p-4 flex flex-col gap-3 transition-colors duration-300 ${
                spotlightPulse
                  ? spotlightIsVip
                    ? 'bg-[#1c1a12] border-amber-400/80'
                    : dark
                    ? 'bg-[#0d2238] border-emerald-500/70'
                    : 'bg-emerald-50 border-emerald-400'
                  : cardBg
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${spotlightIsVip ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {spotlightIsVip ? <Crown className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                  {spotlightIsVip ? 'Đại biểu VIP vừa check-in' : 'Đại biểu vừa check-in'}
                </div>
                {activeSpotlight?.checkedInAt && (
                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      dark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {formatTimeOnlyVN(activeSpotlight.checkedInAt)}
                  </span>
                )}
              </div>

              {!activeSpotlight ? (
                <div className="py-5 text-center space-y-2">
                  <div
                    className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
                      dark ? 'bg-slate-800/90 text-sky-400' : 'bg-slate-100 text-[#1e3a5f]'
                    }`}
                  >
                    <Radio className="w-6 h-6 animate-pulse" />
                  </div>
                  <div className="text-sm font-bold">Đang chờ đại biểu đầu tiên check-in…</div>
                  <p className={`text-xs ${mutedText}`}>
                    Hệ thống sẽ tự động chào mừng và đánh dấu sáng chỗ ngồi ngay khi đại biểu quét thẻ.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-3.5">
                    {!spotlightIsStaff && spotlightPhotoOk && activeSpotlight.personCode ? (
                      <img
                        src={`/api/students/photo/${encodeURIComponent(activeSpotlight.personCode)}`}
                        alt={activeSpotlight.fullName}
                        onError={() => setSpotlightPhotoOk(false)}
                        className="w-16 h-20 rounded-xl object-cover border-2 border-emerald-400/70 shrink-0 bg-slate-800"
                      />
                    ) : (
                      <div
                        className={`w-14 h-14 rounded-2xl shrink-0 flex items-center justify-center text-lg font-black shadow-lg ${
                          spotlightIsVip
                            ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950'
                            : spotlightIsStaff
                            ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white'
                            : 'bg-gradient-to-br from-sky-500 to-cyan-600 text-white'
                        }`}
                      >
                        {getInitials(activeSpotlight.fullName)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            spotlightIsVip
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                              : spotlightIsStaff
                              ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/40'
                              : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                          }`}
                        >
                          {spotlightIsVip
                            ? DELEGATE_ROLE_META.VIP.short
                            : spotlightIsStaff
                            ? 'Cán bộ / GV'
                            : 'Sinh viên'}
                        </span>
                        <span className={`font-mono text-[11px] font-bold ${mutedText}`}>
                          {activeSpotlight.personCode}
                        </span>
                      </div>
                      <h2 className="text-xl font-black tracking-tight leading-tight break-words">
                        {activeSpotlight.fullName}
                      </h2>
                      <div className={`text-xs font-medium truncate ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {activeSpotlight.department || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Seat Display Callout */}
                  <div
                    className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 border ${
                      activeSpotlight.seatCode
                        ? dark
                          ? 'bg-emerald-500/15 border-emerald-400/50'
                          : 'bg-emerald-100/80 border-emerald-300'
                        : dark
                        ? 'bg-slate-800/60 border-slate-700'
                        : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Armchair className={`w-5 h-5 shrink-0 ${activeSpotlight.seatCode ? 'text-emerald-400' : mutedText}`} />
                      <div className="min-w-0">
                        <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>Vị trí chỗ ngồi</div>
                        <div className="text-xs font-medium truncate">
                          {activeSpotlight.seatCode ? 'Ghế đã được đánh dấu sáng trên sơ đồ' : 'Chỗ ngồi tự do'}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-mono text-2xl font-black tracking-wider px-3 py-1 rounded-lg shrink-0 ${
                        activeSpotlight.seatCode
                          ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                          : dark
                          ? 'bg-slate-800 text-slate-400'
                          : 'bg-white text-slate-400'
                      }`}
                    >
                      {activeSpotlight.seatCode || '—'}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Live Recent Check-ins Ticker */}
            <div className={`flex-1 min-h-[200px] rounded-2xl border flex flex-col overflow-hidden ${cardBg}`}>
              <div className={`shrink-0 px-4 py-2.5 border-b flex items-center justify-between text-xs font-bold ${dark ? 'border-slate-800' : 'border-slate-200'}`}>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-400" />
                  Vừa Check-in ({recentCheckIns.length})
                </span>
                <span className={`text-[11px] font-normal ${mutedText}`}>Bấm để chiếu lại</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {recentCheckIns.length === 0 ? (
                  <div className={`py-10 text-center text-xs ${mutedText}`}>Chưa có đại biểu nào điểm danh</div>
                ) : (
                  recentCheckIns.map((p, idx) => {
                    const staff = isStaffType(p.personType);
                    const isVip = normalizeDelegateRole(p.delegateRole) === 'VIP';
                    const seatUpper = (p.seatCode || '').trim().toUpperCase();
                    const isFresh = idx === 0 || Boolean(seatUpper && recentGlowSeats[seatUpper] && Date.now() - recentGlowSeats[seatUpper] < 60000);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => enqueueCheckInAnimation(p, { isDemo: true })}
                        className={`w-full text-left rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${
                          isFresh
                            ? dark
                              ? 'bg-emerald-500/12 border-emerald-500/40 hover:bg-emerald-500/20'
                              : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70'
                            : dark
                            ? 'bg-slate-800/50 border-slate-800 hover:bg-slate-800'
                            : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-100'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                isVip
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : staff
                                  ? 'bg-indigo-500/20 text-indigo-300'
                                  : 'bg-sky-500/20 text-sky-400'
                              }`}
                            >
                              {isVip ? 'VIP' : staff ? 'CB' : 'SV'}
                            </span>
                            <span className="font-bold text-xs sm:text-sm truncate">{p.fullName}</span>
                          </div>
                          <div className={`text-[11px] truncate mt-0.5 ${mutedText}`}>{p.department || '—'}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.seatCode && (
                            <span className="font-mono text-xs font-black px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                              {p.seatCode}
                            </span>
                          )}
                          <span className={`font-mono text-[10px] tabular-nums ${mutedText}`}>
                            {formatTimeOnlyVN(p.checkedInAt)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Optional Public Seat Lookup QR Card */}
            {lookupQrUrl && (
              <div className={`shrink-0 rounded-2xl border p-3 flex items-center gap-3 ${cardBg}`}>
                <img src={lookupQrUrl} alt="QR tra cứu ghế" className="w-16 h-16 rounded-lg bg-white p-1 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold flex items-center gap-1 text-emerald-400">
                    <QrCode className="w-3.5 h-3.5" /> Quét QR tìm vị trí ngồi
                  </div>
                  <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                    Đại biểu quét mã bằng điện thoại để xem số ghế và đường đi vào hội trường.
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT 8 COLS: Live Illuminated Hall Seat Map | Department Progress | Check-in Velocity */}
          <div className={`lg:col-span-8 rounded-2xl border flex flex-col min-h-[420px] lg:min-h-0 overflow-hidden ${cardBg}`}>
            <div
              className={`shrink-0 px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                dark ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className={`inline-flex p-1 rounded-xl gap-1 ${dark ? 'bg-slate-800/90' : 'bg-slate-100'}`}>
                {(
                  [
                    ['SEATS', `Sơ đồ Chỗ ngồi Live (${board.seats.length.toLocaleString('vi-VN')})`, LayoutGrid],
                    ['DEPARTMENTS', `Tiến độ Đơn vị (${board.departments.length.toLocaleString('vi-VN')})`, Building2],
                    ['TIMELINE', 'Nhịp độ Check-in', Activity],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setViewTab(key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      viewTab === key
                        ? 'bg-sky-600 text-white shadow-sm'
                        : dark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {viewTab === 'SEATS' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-40">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={seatSearch}
                      onChange={(e) => setSeatSearch(e.target.value)}
                      placeholder="Tìm ghế / tên..."
                      className={`w-full pl-8 pr-2 py-1 rounded-lg border text-xs outline-none ${
                        dark
                          ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-400 focus:border-sky-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#1e3a5f]'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompactSeats((c) => !c)}
                    className={`p-1.5 rounded-lg border text-xs ${
                      dark
                        ? 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                    title={compactSeats ? 'Phóng to ô ghế' : 'Thu gọn sơ đồ để xem nhiều ghế hơn'}
                  >
                    {compactSeats ? <ZoomIn className="w-3.5 h-3.5" /> : <ZoomOut className="w-3.5 h-3.5" />}
                  </button>
                  <div className="hidden xl:flex items-center gap-2.5 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] inline-block" /> Đã có mặt
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded bg-amber-400 inline-block" /> VIP / Vừa quét
                    </span>
                  </div>
                </div>
              )}

              {viewTab === 'DEPARTMENTS' && (
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={deptSearch}
                    onChange={(e) => setDeptSearch(e.target.value)}
                    placeholder="Lọc đơn vị..."
                    className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                      dark
                        ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-400 focus:border-sky-500'
                        : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#1e3a5f]'
                    }`}
                  />
                </div>
              )}
            </div>

            {/* TAB 1: LIVE ILLUMINATED HALL SEAT MAP */}
            {viewTab === 'SEATS' && (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {hallConfig && hallConfig.sections.length > 1 && (
                  <div className={`shrink-0 px-4 py-1.5 border-b flex items-center gap-1.5 text-xs ${dark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'}`}>
                    <button
                      type="button"
                      onClick={() => setSectionFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg font-bold ${sectionFilter === 'ALL' ? 'bg-sky-600 text-white' : mutedText}`}
                    >
                      Tất cả khu vực ({hallConfig.sections.length})
                    </button>
                    {hallConfig.sections.map((sec) => {
                      const shortName = sec.id === 'hall-b-ground' ? 'Tầng trệt' : sec.id === 'hall-b-balcony' ? 'Khu D' : sec.name;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setSectionFilter(sec.id)}
                          className={`px-2.5 py-1 rounded-lg font-bold ${sectionFilter === sec.id ? 'bg-sky-600 text-white' : mutedText}`}
                        >
                          {shortName}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className={`flex-1 min-h-0 ${compactSeats && hallConfig ? 'overflow-hidden px-3 py-2 flex flex-col' : 'overflow-auto px-4 py-4'}`}>
                  {/* Stage / Podium Banner */}
                  <div className={`mx-auto w-full max-w-xl shrink-0 ${compactSeats ? 'mb-1.5' : 'mb-4'}`}>
                    <div
                      className={`${compactSeats ? 'py-1 px-4 rounded-lg text-[10px]' : 'py-2 px-6 rounded-xl text-xs'} text-center font-bold tracking-[0.22em] uppercase border ${
                        dark
                          ? 'bg-[#0f2442] border-sky-400/35 text-sky-200'
                          : 'bg-[#1e3a5f]/10 border-[#1e3a5f]/30 text-[#1e3a5f]'
                      }`}
                    >
                      {stageBannerText}
                    </div>
                  </div>

                  {/* MODE A: CONFIGURED PHYSICAL HALL LAYOUT (Proportional 10:7:10 fit-to-screen) */}
                  {hallConfig ? (
                    <div className={`w-full ${compactSeats ? 'flex-1 min-h-0 flex flex-col gap-1.5' : 'min-w-max flex flex-col items-center space-y-6'}`}>
                      {hallConfig.sections
                        .filter((sec) => sectionFilter === 'ALL' || sec.id === sectionFilter)
                        .map((section) => {
                          const maxPerBlock = section.rows.reduce<number[]>((acc, r) => {
                            r.blocks.forEach((cnt, bi) => {
                              acc[bi] = Math.max(acc[bi] || 1, cnt);
                            });
                            return acc;
                          }, []);
                          const cleanSectionTitle = section.id === 'hall-b-ground'
                            ? 'Tầng trệt'
                            : section.id === 'hall-b-balcony'
                            ? 'Khu D'
                            : section.name;
                          return (
                            <div
                              key={section.id}
                              style={compactSeats ? { flexGrow: section.rows.length, flexBasis: 0 } : undefined}
                              className={`w-full ${compactSeats ? 'min-h-0 flex flex-col gap-[2px]' : 'max-w-[1260px] space-y-1.5 px-1'}`}
                            >
                              {hallConfig.sections.length > 1 && (
                                <div className={`shrink-0 text-center font-bold uppercase tracking-[0.18em] text-sky-400 ${compactSeats ? 'text-[9px] leading-tight' : 'text-xs pb-1'}`}>
                                  {cleanSectionTitle}
                                </div>
                              )}
                              {/* Wing Headers (Proportional width matching seat counts) */}
                              <div className={`shrink-0 flex items-center ${compactSeats ? 'gap-1.5' : 'gap-3 mb-1.5'}`}>
                                <div className={compactSeats ? 'w-5 shrink-0' : 'w-8 shrink-0'} />
                                {maxPerBlock.map((colCount, bi) => (
                                  <React.Fragment key={bi}>
                                    {bi > 0 && (
                                      <div className={`${compactSeats ? 'w-3' : 'w-10'} shrink-0 text-center text-[8px] font-bold uppercase text-amber-400/70`}>
                                        {compactSeats ? '' : section.aisleLabels?.[bi - 1] || 'Lối đi'}
                                      </div>
                                    )}
                                    <div
                                      style={{ flexGrow: colCount, flexBasis: 0 }}
                                      className={`text-center font-bold uppercase tracking-[0.14em] rounded ${
                                        compactSeats ? 'text-[8.5px] py-0.5' : 'text-[10px] py-1 rounded-lg'
                                      } ${dark ? 'bg-slate-800/70 text-sky-300/90' : 'bg-slate-100 text-slate-600'}`}
                                    >
                                      {section.wingLabels?.[bi] || `Khu ${bi + 1}`}
                                    </div>
                                  </React.Fragment>
                                ))}
                                <div className={compactSeats ? 'w-5 shrink-0' : 'w-8 shrink-0'} />
                              </div>

                              {section.rows.map((rowCfg) => {
                                const blocks = expandRowSlots(rowCfg);
                                const isVipRow = rowCfg.zone === 'VIP';
                                return (
                                  <React.Fragment key={rowCfg.row}>
                                  <div className={`flex items-center ${compactSeats ? 'flex-1 min-h-0 gap-1.5' : 'gap-3'}`}>
                                    <div
                                      className={`${compactSeats ? 'w-5 h-full min-h-[14px] rounded text-[8px]' : `w-8 ${seatHeightClass} rounded-lg text-xs`} flex items-center justify-center font-mono font-bold shrink-0 border ${
                                        isVipRow
                                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                                          : dark
                                          ? 'bg-slate-800/90 border-slate-700 text-sky-300'
                                          : 'bg-slate-200 border-slate-300 text-slate-700'
                                      }`}
                                    >
                                      {rowCfg.row}
                                    </div>

                                    {blocks.map((slots, bi) => (
                                      <React.Fragment key={bi}>
                                        {bi > 0 && (
                                          <div className={`${compactSeats ? 'w-3' : 'w-10'} shrink-0 flex justify-center self-stretch`}>
                                            <div className={`h-full w-px border-l border-dashed ${dark ? 'border-slate-700/70' : 'border-slate-300'}`} />
                                          </div>
                                        )}
                                        <div
                                          className={`grid h-full ${compactSeats ? 'gap-[2px]' : 'gap-1.5'}`}
                                          style={{
                                            flexGrow: maxPerBlock[bi] || slots.length,
                                            flexBasis: 0,
                                            gridTemplateColumns: `repeat(${Math.max(1, maxPerBlock[bi] || slots.length)}, minmax(${minSeatWidth}, 1fr))`,
                                          }}
                                        >
                                          {slots.map((slot) => {
                                            if (slot.areaLabel) {
                                              return (
                                                <div
                                                  key={slot.seatCode}
                                                  className={`w-full ${seatHeightClass} ${compactSeats ? 'rounded-[3px] text-[6.5px] px-0' : 'rounded-lg text-[9px] px-1'} border border-dashed flex items-center justify-center font-bold tracking-wider text-center overflow-hidden ${
                                                    dark
                                                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                                      : 'border-amber-300 bg-amber-50 text-amber-800'
                                                  }`}
                                                >
                                                  {slot.areaLabel}
                                                </div>
                                              );
                                            }
                                            if (slot.disabled) {
                                              return <div key={slot.seatCode} className={seatHeightClass} />;
                                            }
                                            const normSlot = normalizeSeatCode(slot.seatCode);
                                            const cell = seatCellMap.get(normSlot);
                                            if (cell) return renderSeatButton(cell, isVipRow);
                                            return (
                                              <div
                                                key={slot.seatCode}
                                                ref={(el) => {
                                                  if (el) seatRefs.current.set(normSlot, el as any);
                                                  else seatRefs.current.delete(normSlot);
                                                }}
                                                className={`w-full ${seatHeightClass} ${compactSeats ? 'rounded-[3px] text-[7px] xl:text-[8px]' : 'rounded-lg text-[10px]'} border border-dashed flex items-center justify-center font-mono leading-none ${
                                                  dark
                                                    ? 'border-slate-800/90 bg-slate-900/40 text-slate-600'
                                                    : 'border-slate-200 bg-slate-50 text-slate-300'
                                                }`}
                                                title={`Ghế trống ${slot.seatCode}`}
                                              >
                                                {slot.seatCode}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </React.Fragment>
                                    ))}

                                    <div
                                      className={`${compactSeats ? 'w-5 h-full min-h-[14px] rounded text-[8px]' : `w-8 ${seatHeightClass} rounded-lg text-xs`} flex items-center justify-center font-mono font-bold shrink-0 border ${
                                        isVipRow
                                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                                          : dark
                                          ? 'bg-slate-800/90 border-slate-700 text-sky-300'
                                          : 'bg-slate-200 border-slate-300 text-slate-700'
                                      }`}
                                    >
                                      {rowCfg.row}
                                    </div>
                                  </div>
                                  {rowCfg.aisleAfter && (
                                    <div className={`shrink-0 ${compactSeats ? 'my-0.5 py-0 text-[8px]' : 'my-2 py-1 text-[10px]'} rounded border border-dashed text-center font-bold uppercase tracking-[0.2em] ${dark ? 'border-amber-500/30 bg-amber-500/5 text-amber-300/80' : 'border-amber-300 bg-amber-50/70 text-amber-700'}`}>
                                      {rowCfg.aisleAfter}
                                    </div>
                                  )}
                                  </React.Fragment>
                                );
                              })}
                            </div>
                          );
                        })}
                    </div>
                  ) : autoSeatLayout.rows.length === 0 ? (
                    <div className="py-16 text-center space-y-3">
                      <Armchair className={`w-10 h-10 mx-auto ${mutedText}`} />
                      <div className="text-sm font-bold">Chưa có sơ đồ chỗ ngồi cho Hội nghị này</div>
                      <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                        Hãy gán vị trí ghế ngồi hoặc thiết kế sơ đồ hội trường — khi đại biểu check-in, tên sẽ bay trực tiếp vào đúng vị trí ghế và làm sáng ghế đó.
                      </p>
                      {!isTokenMode && (
                        <Link
                          to={`/admin/conferences/${id}/seats`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
                        >
                          <Armchair className="w-4 h-4" /> Mở Sơ đồ chỗ ngồi
                        </Link>
                      )}
                    </div>
                  ) : (
                    /* MODE B: DEFAULT AUTO SYMMETRIC 2-WING LAYOUT */
                    <div className="w-full min-w-max flex flex-col items-center">
                      <div className="w-full max-w-[1180px] flex items-center gap-3 mb-2.5 px-1">
                        <div className="w-9 shrink-0" />
                        <div
                          className={`flex-1 text-center text-[10px] font-bold uppercase tracking-[0.18em] py-1 rounded-lg ${
                            dark ? 'bg-slate-800/60 text-sky-300/90' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Khu vực bên trái
                        </div>
                        <div className="w-14 shrink-0 text-center text-[9px] font-bold uppercase tracking-widest text-amber-400/80">
                          Lối đi
                        </div>
                        <div
                          className={`flex-1 text-center text-[10px] font-bold uppercase tracking-[0.18em] py-1 rounded-lg ${
                            dark ? 'bg-slate-800/60 text-sky-300/90' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Khu vực bên phải
                        </div>
                        <div className="w-9 shrink-0" />
                      </div>

                      <div className="w-full max-w-[1180px] space-y-2 px-1">
                        {autoSeatLayout.rows.map(({ row, left, right }) => (
                          <div key={row} className="flex items-center gap-3">
                            <div
                              className={`w-9 ${seatHeightClass} rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 border ${
                                dark
                                  ? 'bg-slate-800/90 border-slate-700 text-sky-300'
                                  : 'bg-slate-200 border-slate-300 text-slate-700'
                              }`}
                            >
                              {row}
                            </div>

                            <div
                              className="flex-1 grid gap-1.5"
                              style={{
                                gridTemplateColumns: `repeat(${Math.max(1, autoSeatLayout.maxLeft)}, minmax(${minSeatWidth}, 1fr))`,
                              }}
                            >
                              {left.map((cell) => renderSeatButton(cell))}
                            </div>

                            <div className="w-14 shrink-0 flex flex-col items-center justify-center self-stretch">
                              <div className={`h-full w-px border-l border-dashed ${dark ? 'border-slate-700/80' : 'border-slate-300'}`} />
                            </div>

                            <div
                              className="flex-1 grid gap-1.5"
                              style={{
                                gridTemplateColumns: `repeat(${Math.max(1, autoSeatLayout.maxRight)}, minmax(${minSeatWidth}, 1fr))`,
                              }}
                            >
                              {right.map((cell) => renderSeatButton(cell))}
                            </div>

                            <div
                              className={`w-9 ${seatHeightClass} rounded-xl flex items-center justify-center font-mono text-xs font-black shrink-0 border ${
                                dark
                                  ? 'bg-slate-800/90 border-slate-700 text-sky-300'
                                  : 'bg-slate-200 border-slate-300 text-slate-700'
                              }`}
                            >
                              {row}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Hovered Seat Info Strip */}
                <div
                  className={`shrink-0 px-4 py-2 border-t text-xs flex flex-wrap items-center justify-between gap-2 ${
                    dark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  {hoveredSeat ? (
                    <>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-black px-2 py-0.5 rounded bg-sky-500/20 text-sky-400">
                          {hoveredSeat.seatCode}
                        </span>
                        <span className="font-bold truncate">{hoveredSeat.fullName}</span>
                        <span className={`text-[11px] truncate ${mutedText}`}>
                          ({hoveredSeat.personCode} • {hoveredSeat.department})
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          hoveredSeat.checkedInAt || localLitSeats[hoveredSeat.seatCode.toUpperCase()]
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {hoveredSeat.checkedInAt || localLitSeats[hoveredSeat.seatCode.toUpperCase()]
                          ? `✓ Đã có mặt lúc ${formatTimeOnlyVN(
                              hoveredSeat.checkedInAt || localLitSeats[hoveredSeat.seatCode.toUpperCase()]?.checkedInAt
                            )}`
                          : 'Chưa check-in (bấm vào ghế để chạy thử hiệu ứng)'}
                      </span>
                    </>
                  ) : (
                    <span className={mutedText}>
                      Di chuột vào ghế để xem thông tin • Bấm vào ghế bất kỳ hoặc nút &quot;Thử hiệu ứng&quot; để xem tên nhảy vào chỗ ngồi
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: FULL DEPARTMENT LEADERBOARD */}
            {viewTab === 'DEPARTMENTS' && (
              <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                {filteredDepartments.length === 0 ? (
                  <div className={`col-span-full py-12 text-center text-xs ${mutedText}`}>
                    Không tìm thấy đơn vị phù hợp
                  </div>
                ) : (
                  filteredDepartments.map((d, idx) => (
                    <div
                      key={d.department}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        d.percent >= 100
                          ? dark
                            ? 'bg-emerald-500/10 border-emerald-500/40'
                            : 'bg-emerald-50 border-emerald-200'
                          : dark
                          ? 'bg-slate-800/45 border-slate-800'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate" title={d.department}>
                            #{idx + 1} {d.department}
                          </div>
                          <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                            {d.staffTotal > 0 && `CB: ${d.staffCheckedIn}/${d.staffTotal}`}
                            {d.staffTotal > 0 && d.studentTotal > 0 && ' • '}
                            {d.studentTotal > 0 && `SV: ${d.studentCheckedIn}/${d.studentTotal}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-black tabular-nums">
                            <span className="text-emerald-400">{d.checkedIn}</span>
                            <span className={mutedText}>/{d.total}</span>
                          </div>
                          <div className={`text-[11px] font-bold ${d.percent >= 100 ? 'text-emerald-400' : 'text-sky-400'}`}>
                            {d.percent}%
                          </div>
                        </div>
                      </div>
                      <div className={`h-2 rounded-full overflow-hidden ${dark ? 'bg-slate-900' : 'bg-slate-200'}`}>
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            d.percent >= 100 ? 'bg-emerald-400' : 'bg-gradient-to-r from-sky-500 to-emerald-400'
                          }`}
                          style={{ width: `${Math.min(100, d.percent)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: CHECK-IN VELOCITY TIMELINE */}
            {viewTab === 'TIMELINE' && (
              <div className="flex-1 p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold">Biểu đồ nhịp độ Check-in theo thời gian</div>
                    <div className={`text-xs ${mutedText}`}>Số lượng đại biểu check-in theo từng khung 5 phút</div>
                  </div>
                  <span className={`text-xs font-semibold ${mutedText}`}>{timeline.length} khung giờ</span>
                </div>
                {timeline.length === 0 ? (
                  <div className={`flex-1 flex items-center justify-center text-sm ${mutedText}`}>
                    Chưa có dữ liệu check-in theo thời gian
                  </div>
                ) : (
                  <div className="flex-1 flex items-end gap-2.5 pt-8 pb-2">
                    {timeline.map((bucket) => {
                      const heightPct = Math.max(10, Math.round((bucket.count / maxTimelineCount) * 100));
                      return (
                        <div key={bucket.label} className="flex-1 flex flex-col items-center gap-1.5 min-w-0 h-full justify-end">
                          <span className="text-xs font-black text-emerald-400 tabular-nums">{bucket.count}</span>
                          <div className="w-full flex-1 flex items-end max-w-[46px]">
                            <div
                              className="w-full rounded-t-xl bg-gradient-to-t from-sky-600 via-teal-400 to-emerald-300 transition-all duration-500 shadow-lg shadow-emerald-500/20"
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className={`text-[11px] font-mono ${mutedText}`}>{bucket.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* BEAT 1: CLEAN INSTITUTIONAL WELCOME OVERLAY (5 SECONDS, WITH HCMUE LOGO) */}
      {welcomeOverlay && (() => {
        const isVip = normalizeDelegateRole(welcomeOverlay.delegate.delegateRole) === 'VIP';
        return (
          <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
            <div
              ref={welcomeCardRef}
              className={`relative w-full max-w-2xl rounded-2xl border-2 px-8 py-8 sm:px-10 sm:py-9 text-center text-white shadow-2xl ${
                isVip
                  ? 'border-amber-400 bg-[#17253d]'
                  : 'border-sky-400/60 bg-[#0f2442]'
              } ${welcomeOverlay.phase === 'EXIT' ? 'animate-hcmue-welcome-out' : 'animate-hcmue-welcome-in'}`}
            >
              {/* School Logo & Institution Header */}
              <div className="flex flex-col items-center gap-2.5 pb-5 border-b border-white/15">
                <img
                  src="/logo_hcmue.png"
                  alt="Trường Đại học Sư phạm TP.HCM"
                  className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-2xl bg-white p-2 shadow-sm"
                />
                <div className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.18em] text-sky-200/90">
                  Trường Đại học Sư phạm Thành phố Hồ Chí Minh
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold uppercase tracking-wider ${
                    isVip ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {isVip && <Crown className="w-4 h-4" />}
                  {isVip ? 'Trân trọng chào đón Đại biểu VIP' : welcomeTitleText}
                </div>
              </div>

              {/* Delegate Identity */}
              <div className="mt-6 flex flex-col items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-sky-100 border border-white/15">
                  {isStaffType(welcomeOverlay.delegate.personType) ? (
                    <>
                      <Briefcase className="w-3.5 h-3.5" /> Cán bộ / Giảng viên
                    </>
                  ) : (
                    <>
                      <GraduationCap className="w-3.5 h-3.5" /> Sinh viên
                    </>
                  )}
                  <span className="font-mono opacity-80">• {welcomeOverlay.delegate.personCode}</span>
                </span>

                <h2 className="mt-1 text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
                  {welcomeOverlay.delegate.fullName}
                </h2>

                <p className="text-base sm:text-xl font-medium text-sky-200">
                  {welcomeOverlay.delegate.department || 'Trường ĐH Sư phạm TP.HCM'}
                </p>
              </div>

              {/* Seat Callout */}
              <div
                className={`mt-6 inline-flex items-center gap-4 rounded-xl border px-6 py-3 ${
                  isVip
                    ? 'bg-amber-400/15 border-amber-400/70'
                    : 'bg-emerald-500/15 border-emerald-400/60'
                }`}
              >
                <Armchair className={`w-7 h-7 ${isVip ? 'text-amber-300' : 'text-emerald-300'}`} />
                <div className="text-left">
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-sky-200/90">
                    Vị trí chỗ ngồi
                  </div>
                  <div className="font-mono text-3xl sm:text-4xl font-extrabold text-amber-300 tracking-wider leading-none mt-0.5">
                    {welcomeOverlay.delegate.seatCode || 'TỰ DO'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* BEAT 2: FLYING NAME PILL JUMPING ALONG ARC INTO THE EXACT SEAT */}
      {flyingBadge && (
        <div
          className="pointer-events-none fixed left-0 top-0 z-50 will-change-transform"
          style={{
            transform: `translate3d(${flyingBadge.x}px, ${flyingBadge.y}px, 0) translate(-50%, -50%) scale(${flyingBadge.scale})`,
            opacity: flyingBadge.opacity,
          }}
        >
          <div
            className={`flex items-center gap-2 rounded-xl px-4 py-2 font-bold text-sm sm:text-base border whitespace-nowrap shadow-xl ${
              flyingBadge.isVip
                ? 'bg-amber-400 text-slate-950 border-amber-200'
                : 'bg-emerald-500 text-white border-emerald-200'
            }`}
          >
            {flyingBadge.isVip && <Crown className="w-4 h-4 shrink-0" />}
            <span>{flyingBadge.fullName}</span>
            <span className="font-mono px-2 py-0.5 rounded-md bg-slate-950/85 text-amber-300 text-xs">
              {flyingBadge.seatCode}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
