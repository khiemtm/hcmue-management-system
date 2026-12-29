import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  Activity,
  Armchair,
  ArrowLeft,
  Award,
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
  Repeat,
  Search,
  Sun,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import {
  buildHallBPreset,
  compareSeatRows,
  expandRowSlots,
  getDefaultSeatMapForLocation,
  getInitials,
  getShortDisplayName,
  isHallBLocation,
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
  photoUrl?: string | null;
  cohort: string | null;
  personType: string;
  delegateRole?: string;
  seatCode: string | null;
  checkedInAt: string | null;
  notes?: string | null;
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
  honorees?: LiveDelegate[];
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
  const [searchParams] = useSearchParams();
  const isTokenMode = Boolean(token);
  const navigate = useNavigate();

  // Commendation / Photo-Backdrop Mode ("Chế độ Tuyên dương / Chụp ảnh": 30s on tap -> auto-rotate all honorees, zero UI clutter)
  const [honorMode, setHonorMode] = useState(() => searchParams.get('mode') === 'honor');
  const [honorOrientation, setHonorOrientation] = useState<'auto' | 'landscape' | 'portrait'>(() => {
    const o = searchParams.get('orientation');
    return o === 'portrait' || o === 'landscape' ? o : 'auto';
  });
  const [honorPinned, setHonorPinned] = useState<LiveDelegate | null>(null);
  const [honorRotateIdx, setHonorRotateIdx] = useState(0);
  const [honorPhotoOk, setHonorPhotoOk] = useState(true);
  const honorHoldTimerRef = useRef<number | null>(null);
  const honorModeRef = useRef(honorMode);
  honorModeRef.current = honorMode;

  const [board, setBoard] = useState<LiveBoardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [spotlight, setSpotlight] = useState<LiveDelegate | null>(null);
  const [spotlightPulse, setSpotlightPulse] = useState(false);
  const [spotlightPhotoOk, setSpotlightPhotoOk] = useState(true);
  const [welcomePhotoOk, setWelcomePhotoOk] = useState(true);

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
  const [fullMapMode, setFullMapMode] = useState(false);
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
  const activeAnimDelegateIdRef = useRef<string | null>(null);
  const seenLiveCheckInsRef = useRef<Set<string>>(new Set());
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
      if (honorHoldTimerRef.current) window.clearTimeout(honorHoldTimerRef.current);
    };
  }, []);

  // Pin delegate on Honor Photo-Backdrop for 30 seconds, then resume auto-rotation through all honorees
  const triggerHonorPin = useCallback((delegate: LiveDelegate) => {
    setHonorPhotoOk(true);
    setHonorPinned(delegate);
    if (honorHoldTimerRef.current) window.clearTimeout(honorHoldTimerRef.current);
    honorHoldTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setHonorPinned(null);
    }, 30000);
  }, []);

  // Auto-rotate through all honorees every 8 seconds whenever Honor Mode is active and no delegate is pinned (30s idle elapsed)
  const honoreesList = useMemo(() => {
    if (board?.honorees && board.honorees.length > 0) return board.honorees;
    if (board?.recentCheckIns && board.recentCheckIns.length > 0) return board.recentCheckIns;
    return [] as LiveDelegate[];
  }, [board?.honorees, board?.recentCheckIns]);

  useEffect(() => {
    if (!honorMode || honorPinned || honoreesList.length <= 1) return;
    const iv = window.setInterval(() => {
      setHonorPhotoOk(true);
      setHonorRotateIdx((prev) => (prev + 1) % honoreesList.length);
    }, 8000);
    return () => window.clearInterval(iv);
  }, [honorMode, honorPinned, honoreesList.length]);

  useEffect(() => {
    if (!honorMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        setHonorMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [honorMode]);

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
        setWelcomePhotoOk(true);
        if (!isDemo) setSpotlight(delegate);
        setSpotlightPulse(true);
        if (soundRef.current) playBeep('success');

        if (seatKey) {
          setViewTab('SEATS');
          setSectionFilter('ALL');
        }

        // BEAT 1: Welcome overlay (strictly 5 seconds, once per check-in)
        activeAnimDelegateIdRef.current = delegate.id || delegate.personCode || delegate.fullName;
        setWelcomeOverlay({ delegate, phase: 'SHOW' });
        await sleep(5000);
        if (!mountedRef.current) break;

        const wRect = welcomeCardRef.current?.getBoundingClientRect();
        const startX = wRect ? wRect.left + wRect.width / 2 : window.innerWidth * 0.48;
        const startY = wRect ? wRect.top + wRect.height * 0.45 : window.innerHeight * 0.45;

        setWelcomeOverlay({ delegate, phase: 'EXIT' });
        await sleep(270);
        if (!mountedRef.current) break;
        setWelcomeOverlay(null);

        // BEAT 2: Scroll target seat into view and launch parabolic jump
        if (seatKey) {
          const seatEl = seatRefs.current.get(seatKey);
          if (seatEl) {
            seatEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            await sleep(140);
            if (!mountedRef.current) break;
            await flyNameIntoSeat(delegate, startX, startY, seatEl, fast);
            if (!mountedRef.current) break;
          }

          // BEAT 3: Light up target seat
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
          await sleep(fast ? 300 : 600);
          if (mountedRef.current) setImpactSeatCode((cur) => (cur === seatKey ? null : cur));
        }

        await sleep(120);
        if (mountedRef.current) setSpotlightPulse(false);
        activeAnimDelegateIdRef.current = null;
      }
    } finally {
      activeAnimDelegateIdRef.current = null;
      animRunningRef.current = false;
    }
  }, [flyNameIntoSeat]);

  const enqueueCheckInAnimation = useCallback(
    (delegate: LiveDelegate, opts?: { isDemo?: boolean }) => {
      const delegateId = delegate.id || delegate.personCode || delegate.fullName;
      if (
        activeAnimDelegateIdRef.current === delegateId ||
        animQueueRef.current.some((q) => (q.delegate.id || q.delegate.personCode || q.delegate.fullName) === delegateId)
      ) {
        return;
      }
      if (!opts?.isDemo) {
        const liveKey = `${delegateId}:${delegate.checkedInAt || ''}`;
        if (seenLiveCheckInsRef.current.has(liveKey)) return;
        seenLiveCheckInsRef.current.add(liveKey);
        if (seenLiveCheckInsRef.current.size > 500) {
          const first = seenLiveCheckInsRef.current.values().next().value;
          if (first) seenLiveCheckInsRef.current.delete(first);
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
          photoUrl: payload.participant.photoUrl || null,
          cohort: payload.participant.cohort || null,
          personType: payload.participant.personType || 'SINH_VIEN',
          delegateRole: payload.participant.delegateRole || 'DELEGATE',
          seatCode: payload.participant.seatCode || null,
          checkedInAt: payload.checkedInAt || new Date().toISOString(),
          notes: payload.participant.notes || null,
          source: payload.source || 'NFC',
        };
        if (honorModeRef.current) {
          triggerHonorPin(incoming);
        } else {
          enqueueCheckInAnimation(incoming, { isDemo: isReplay });
        }
      }
      if (!isReplay) scheduleBoardRefresh();
    };

    const onCheckedIn = (payload: any) => handleIncomingHighlight(payload, false);
    const onReplay = (payload: any) => handleIncomingHighlight(payload, true);
    const onHonorTap = (payload: any) => {
      if (!isTokenMode && payload?.conferenceId && payload.conferenceId !== id) return;
      if (honorModeRef.current && payload?.participant) {
        handleIncomingHighlight(payload, true);
      }
    };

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
    activeSocket.on('conference:honor_tap', onHonorTap);
    activeSocket.on('conference:participant_checkin_cancelled', onCancelled);
    activeSocket.on('conference:participants_updated', onAnyUpdate);
    activeSocket.on('conference:seats_updated', onAnyUpdate);
    activeSocket.on('conference:opened', onAnyUpdate);
    activeSocket.on('conference:closed', onAnyUpdate);
    activeSocket.on('conference:updated', onAnyUpdate);
    activeSocket.on('conference:deleted', onDeleted);

    const pollIv = window.setInterval(() => void loadBoard(true), 12000);

    return () => {
      animQueueRef.current = [];
      if (!isTokenMode && id) activeSocket.emit('leave:conference', id);
      activeSocket.off('connect', joinRoom);
      activeSocket.off('disconnect', onDisconnect);
      activeSocket.off('conference:participant_checked_in', onCheckedIn);
      activeSocket.off('conference:spotlight_replay', onReplay);
      activeSocket.off('conference:honor_tap', onHonorTap);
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
    const raw = board?.conference?.seatMapConfig;
    const isSavedHallB =
      isValidSeatMapConfig(raw) &&
      raw.sections.some((s) => s.id === 'hall-b-ground' || s.id === 'hall-b-balcony');
    if (isSavedHallB || isHallBLocation(board?.conference?.location)) {
      return buildHallBPreset(board?.conference?.settings?.stageLabel || 'SÂN KHẤU — HỘI TRƯỜNG B');
    }
    if (isValidSeatMapConfig(raw)) {
      return raw as SeatMapConfig;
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
    ? 'bg-slate-900/90 border-slate-800'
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
  const seatHeightClass = compactSeats ? 'h-full min-h-0' : 'h-[42px]';
  const minSeatWidth = compactSeats ? '0px' : '64px';

  // =========================================================================
  // HONOR / PHOTO-BACKDROP MODE (Clean 100vw x 100vh poster for taking photos)
  // - Tap NFC/QR -> holds delegate for 30s
  // - After 30s -> auto-rotates continuously through all honorees
  // - Supports Landscape (ngang) & Portrait (dọc) automatically or manually
  // =========================================================================
  if (honorMode) {
    const activeHonoree: LiveDelegate | null =
      honorPinned || (honoreesList.length > 0 ? honoreesList[honorRotateIdx % honoreesList.length] : null);
    const isPortrait =
      honorOrientation === 'portrait' ||
      (honorOrientation === 'auto' && typeof window !== 'undefined' && window.innerHeight > window.innerWidth);
    const honorTitle =
      confSettings.welcomeTitle && confSettings.welcomeTitle.trim()
        ? confSettings.welcomeTitle.trim()
        : 'Trân trọng chúc mừng và tuyên dương';
    const rawHonorPos = (activeHonoree?.position || '').trim();
    const displayHonorPos = rawHonorPos && !/^sinh\s+viên\s+k\d+$/i.test(rawHonorPos) ? rawHonorPos : null;
    const honorPortraitSrc = activeHonoree
      ? activeHonoree.photoUrl || (activeHonoree.personCode ? `/api/students/photo/${encodeURIComponent(activeHonoree.personCode)}` : null)
      : null;
    const isCustomPngCutout = Boolean(activeHonoree?.photoUrl && /\.png(\?|$)/i.test(activeHonoree.photoUrl));
    const honorBgUrl = typeof confSettings.honorBackgroundUrl === 'string' && confSettings.honorBackgroundUrl ? confSettings.honorBackgroundUrl : null;
    const honorAchievements = (activeHonoree?.notes || '')
      .split(/\r?\n|;/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((line) => {
        const sepIdx = line.indexOf('|');
        if (sepIdx > 0) {
          return {
            title: line.slice(0, sepIdx).trim(),
            detail: line.slice(sepIdx + 1).trim(),
          };
        }
        return { title: null as string | null, detail: line };
      });

    return (
      <div
        className="relative w-screen h-screen overflow-hidden select-none flex flex-col"
        style={
          honorBgUrl
            ? {
                backgroundImage: `url(${honorBgUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {
                background:
                  'linear-gradient(125deg, #ffd27d 0%, #fff4d6 28%, #ffffff 56%, #d9f3ff 82%, #9fe5ff 100%)',
              }
        }
      >
        {/* Subtle Ceremonial Corner Accents (only when using default built-in backdrop) */}
        {!honorBgUrl && (
          <>
            <div
              className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-35"
              style={{ background: 'radial-gradient(circle, #f59e0b 0%, transparent 70%)' }}
            />
            <div
              className="pointer-events-none absolute -bottom-28 -right-24 w-[28rem] h-[28rem] rounded-full opacity-35"
              style={{ background: 'radial-gradient(circle, #0ea5e9 0%, transparent 70%)' }}
            />
          </>
        )}

        {/* Invisible Hover-Only Operator Controls (ZERO visual clutter for taking photos) */}
        <div className="fixed top-3 right-3 z-50 flex items-center gap-1.5 opacity-0 hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 bg-slate-900/80 backdrop-blur-xs text-white px-2.5 py-1.5 rounded-xl text-xs shadow-lg">
          <button
            type="button"
            onClick={() =>
              setHonorOrientation((cur) => (cur === 'portrait' ? 'landscape' : 'portrait'))
            }
            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold"
          >
            {isPortrait ? 'Chuyển Ngang' : 'Chuyển Dọc'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold"
          >
            {isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
          </button>
          <button
            type="button"
            onClick={() => setHonorMode(false)}
            className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 font-semibold"
          >
            Thoát
          </button>
        </div>

        {/* Main Poster Frame */}
        <div
          key={activeHonoree?.id || 'empty-honor'}
          className={`relative z-10 flex-1 min-h-0 w-full max-w-[1600px] mx-auto flex flex-col justify-between animate-hcmue-welcome-in ${
            isPortrait ? 'px-8 py-10 sm:px-14 sm:py-14' : 'px-10 py-8 lg:px-20 lg:py-12'
          }`}
        >
          {/* TOP: Official HCMUE Logo + Ceremonial Title */}
          <div className="shrink-0 flex flex-col items-center text-center gap-3">
            <div className="flex items-center justify-center gap-4">
              <img
                src="/logo_hcmue.png"
                alt="Trường Đại học Sư phạm TP.HCM"
                className={isPortrait ? 'h-20 sm:h-24 w-auto object-contain drop-shadow-xs' : 'h-16 lg:h-20 w-auto object-contain drop-shadow-xs'}
              />
            </div>
            <div
              className={`font-extrabold tracking-wide text-[#0b5fa5] drop-shadow-[0_1px_0_rgba(255,255,255,0.9)] ${
                isPortrait ? 'text-2xl sm:text-4xl' : 'text-2xl lg:text-4xl'
              }`}
            >
              {honorTitle}
            </div>
            {conference.name && (
              <div className="text-sm sm:text-base lg:text-lg font-bold uppercase tracking-[0.14em] text-[#1e3a5f]/85">
                {conference.name}
              </div>
            )}
          </div>

          {/* CENTER BODY */}
          {!activeHonoree ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
              <Award className="w-16 h-16 text-[#1e3a5f]/50" />
              <div className="text-2xl font-bold text-[#1e3a5f]">Đang sẵn sàng trình chiếu tuyên dương</div>
            </div>
          ) : isPortrait ? (
            /* PORTRAIT (DỌC) LAYOUT */
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-7 py-6 text-center">
              <div className="shrink-0">
                {honorPortraitSrc && honorPhotoOk ? (
                  <img
                    src={honorPortraitSrc}
                    alt={activeHonoree.fullName}
                    onError={() => setHonorPhotoOk(false)}
                    className="w-64 h-80 sm:w-80 sm:h-[26rem] rounded-3xl object-cover object-top border-4 border-white shadow-2xl bg-white"
                  />
                ) : (
                  <div className="w-64 h-80 sm:w-80 sm:h-[26rem] rounded-3xl border-4 border-white bg-[#1e3a5f] text-white shadow-2xl flex flex-col items-center justify-center gap-3">
                    <span className="text-7xl font-extrabold">{getInitials(activeHonoree.fullName)}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 max-w-3xl">
                <div className="text-2xl sm:text-3xl font-bold italic text-[#1e3a5f]">
                  {isStaffType(activeHonoree.personType) ? 'Đồng chí' : 'Sinh viên'}
                </div>
                <h1 className="text-4xl sm:text-6xl font-black uppercase tracking-tight text-[#c81e1e] leading-tight">
                  {activeHonoree.fullName}
                </h1>
                {(displayHonorPos || activeHonoree.department) && (
                  <div className="text-xl sm:text-3xl font-extrabold text-[#1e3a5f] leading-snug">
                    {[displayHonorPos, activeHonoree.department].filter(Boolean).join(' — ')}
                  </div>
                )}
              </div>

              {honorAchievements.length > 0 && (
                <div className="w-full max-w-3xl space-y-4 pt-2">
                  {honorAchievements.map((item, i) => (
                    <div key={i} className="space-y-0.5">
                      {item.title && (
                        <div className="text-lg sm:text-2xl font-bold italic text-[#c47a08] leading-snug">
                          {item.title}
                        </div>
                      )}
                      <div className="text-base sm:text-xl font-extrabold text-[#c81e1e] leading-snug uppercase tracking-wide">
                        {item.detail}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* LANDSCAPE (NGANG) LAYOUT — Matches Reference Poster */
            <div className="flex-1 min-h-0 grid grid-cols-12 items-center gap-8 lg:gap-12 py-4">
              {/* LEFT 7 COLS: Salutation, Huge Crimson Name, Position/Dept, Commendations */}
              <div className="col-span-7 flex flex-col justify-center space-y-4 lg:space-y-5 text-left">
                <div className="space-y-1.5">
                  <div className="text-2xl lg:text-3xl font-bold italic text-[#1e3a5f]">
                    {isStaffType(activeHonoree.personType) ? 'Đồng chí' : 'Sinh viên'}
                  </div>
                  <h1 className="text-4xl lg:text-6xl xl:text-7xl font-black uppercase tracking-tight text-[#c81e1e] leading-[1.08]">
                    {activeHonoree.fullName}
                  </h1>
                  {(displayHonorPos || activeHonoree.department) && (
                    <div className="text-xl lg:text-3xl font-extrabold text-[#1e3a5f] leading-snug pt-1">
                      {[displayHonorPos, activeHonoree.department].filter(Boolean).join(' • ')}
                    </div>
                  )}
                </div>

                {honorAchievements.length > 0 && (
                  <div className="space-y-4 pt-2">
                    {honorAchievements.map((item, i) => (
                      <div key={i} className="space-y-0.5">
                        {item.title && (
                          <div className="text-lg lg:text-2xl font-bold italic text-[#c47a08] leading-snug">
                            {item.title}
                          </div>
                        )}
                        <div className="text-base lg:text-xl xl:text-2xl font-extrabold text-[#c81e1e] leading-snug uppercase">
                          {item.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* RIGHT 5 COLS: Large Crisp Portrait (seamless if PNG cutout, framed if ID photo) */}
              <div className="col-span-5 flex items-end justify-center h-full">
                {honorPortraitSrc && honorPhotoOk ? (
                  <img
                    src={honorPortraitSrc}
                    alt={activeHonoree.fullName}
                    onError={() => setHonorPhotoOk(false)}
                    className={
                      isCustomPngCutout
                        ? 'max-h-[72vh] w-auto max-w-full object-contain object-bottom drop-shadow-[0_14px_28px_rgba(15,36,66,0.22)]'
                        : 'max-h-[68vh] w-auto max-w-full rounded-3xl object-cover object-top border-4 border-white shadow-2xl bg-white'
                    }
                  />
                ) : (
                  <div className="w-72 h-96 lg:w-80 lg:h-[28rem] rounded-3xl border-4 border-white bg-[#1e3a5f] text-white shadow-2xl flex flex-col items-center justify-center gap-3">
                    <span className="text-7xl font-extrabold">{getInitials(activeHonoree.fullName)}</span>
                    <span className="text-sm uppercase tracking-widest text-sky-200">
                      {activeHonoree.personCode}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Subtle bottom spacer so vertical rhythm stays balanced */}
          <div className="shrink-0 h-2" />
        </div>
      </div>
    );
  }

  const renderSeatButton = (cell: SeatCell, _isVipZone = false) => {
    const seatKey = normalizeSeatCode(cell.seatCode);
    const litInfo = localLitSeats[seatKey];
    const checked = Boolean(cell.checkedInAt || litInfo);
    const isPreviewing = previewLitSeat === seatKey;
    const isImpacting = impactSeatCode === seatKey;
    const isRecentGlow = Boolean(recentGlowSeats[seatKey] && Date.now() - recentGlowSeats[seatKey] < 35000);
    const isVip = normalizeDelegateRole(cell.delegateRole) === 'VIP';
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
              checked && isVip && !isImpacting && !isPreviewing
                ? 'text-slate-950 font-bold'
                : isImpacting || isPreviewing || checked
                ? 'text-white'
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
      {/* Compact Single-Row Broadcast Header */}
      <header
        className={`shrink-0 border-b px-3 lg:px-5 py-1.5 flex items-center justify-between gap-2.5 ${
          dark ? 'bg-[#0a142d] border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {!isTokenMode && (
            <Link
              to={`/admin/conferences/${id}`}
              className={`p-1.5 rounded-lg border transition shrink-0 ${
                dark
                  ? 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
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
            className="w-8 h-8 object-contain rounded-lg bg-white p-0.5 shrink-0 border border-slate-200/80"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base lg:text-lg font-extrabold tracking-tight truncate">
                {conference.name}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold tracking-wide shrink-0 ${
                  isOpen
                    ? dark
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : dark
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isOpen ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {isOpen ? 'TRỰC TIẾP' : vnLabel(conference.status).toUpperCase()}
              </span>
              {!socketOnline && (
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold text-amber-500 shrink-0">
                  <WifiOff className="w-3 h-3" /> Đang đồng bộ
                </span>
              )}
            </div>
            <div className={`text-[11px] flex flex-wrap items-center gap-x-2.5 gap-y-0 ${mutedText}`}>
              <span className="font-mono font-semibold">{conference.code}</span>
              {conference.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> {conference.location}
                </span>
              )}
              {conference.eventDate && <span>{formatDateVN(conference.eventDate)}</span>}
              {conference.startTime && (
                <span>
                  {conference.startTime}
                  {conference.endTime ? ` – ${conference.endTime}` : ''}
                </span>
              )}
              <span className="hidden md:inline">Trường Đại học Sư phạm TP.HCM</span>
            </div>
          </div>
        </div>

        {/* Right: Digital Clock + Essential Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {fullMapMode && (
            <div
              className={`hidden sm:flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-bold tabular-nums ${
                dark ? 'bg-[#0f2442] border-slate-700 text-white' : 'bg-[#1e3a5f] border-[#1e3a5f] text-white'
              }`}
            >
              <span className="text-emerald-400">{stats.checkedIn.toLocaleString('vi-VN')}</span>
              <span className="text-sky-200/80">/ {stats.total.toLocaleString('vi-VN')}</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[11px]">{stats.percent}%</span>
            </div>
          )}
          <div
            className={`hidden md:flex items-baseline gap-2 px-3 py-1 rounded-lg border ${
              dark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <span className={`font-mono text-base font-bold tracking-wider tabular-nums ${dark ? 'text-sky-400' : 'text-[#1e3a5f]'}`}>
              {clockText}
            </span>
            <span className={`text-[10px] ${mutedText}`}>{dateText}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setHonorPhotoOk(true);
                setHonorMode(true);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition ${
                dark
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
              title="Chế độ Tuyên dương / Chụp ảnh (chạm thẻ hiện 30s, hết 30s tự xoay vòng, không hiện nút thừa)"
            >
              <Award className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tuyên dương</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFullMapMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setViewTab('SEATS');
                    setCompactSeats(true);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition ${
                fullMapMode
                  ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-500'
                  : dark
                  ? 'border-slate-700 bg-slate-800 text-sky-300 hover:bg-slate-700'
                  : 'border-slate-300 bg-white text-[#1e3a5f] hover:bg-slate-100'
              }`}
              title={fullMapMode ? 'Quay lại giao diện đầy đủ (có danh sách vừa check-in)' : 'Phóng toàn bộ sơ đồ ghế kín màn hình'}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{fullMapMode ? 'Thoát Full sơ đồ' : 'Full sơ đồ'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoCycle((v) => !v)}
              className={`p-1.5 rounded-lg border transition ${
                autoCycle
                  ? dark
                    ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
                    : 'border-[#1e3a5f] bg-[#1e3a5f]/10 text-[#1e3a5f]'
                  : dark
                  ? 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
              title={autoCycle ? 'Tắt tự động chuyển tab' : 'Bật tự động luân phiên Sơ đồ / Đơn vị / Nhịp độ'}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className={`p-1.5 rounded-lg border transition ${
                soundEnabled
                  ? dark
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : dark
                  ? 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
              }`}
              title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setStageDark((d) => !d)}
              className={`p-1.5 rounded-lg border transition ${
                dark
                  ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title={dark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Sân khấu (Tối)'}
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-white text-xs font-bold transition ${
                dark ? 'bg-sky-600 hover:bg-sky-500' : 'bg-[#1e3a5f] hover:bg-[#162d4a]'
              }`}
              title="Toàn màn hình (Trình chiếu TV / LED)"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Thu nhỏ' : 'Trình chiếu'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Dashboard Content (Tight chrome for 100% Fit-to-Screen) */}
      <main className="flex-1 min-h-0 p-2 lg:p-2.5 flex flex-col gap-2 overflow-y-auto lg:overflow-hidden">
        {/* Slim Single-Row Executive KPI Strip (hidden in Full Map Mode) */}
        {!fullMapMode && (
        <section className="shrink-0 grid grid-cols-2 lg:grid-cols-12 gap-2">
          <div
            className={`col-span-2 lg:col-span-4 rounded-xl border px-3 py-2 flex flex-col justify-between ${
              dark
                ? 'bg-[#0f2442] border-slate-700'
                : 'bg-[#1e3a5f] border-[#1e3a5f] text-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-200 shrink-0">Tiến độ</span>
                <span className="text-xl font-extrabold text-white tabular-nums">
                  {stats.checkedIn.toLocaleString('vi-VN')}
                </span>
                <span className="text-xs font-medium text-sky-200/80 tabular-nums">
                  / {stats.total.toLocaleString('vi-VN')}
                </span>
              </div>
              <span className="text-lg font-extrabold text-emerald-400 tabular-nums">{stats.percent}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-950/50 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                style={{ width: `${Math.min(100, stats.percent)}%` }}
              />
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-xl border px-3 py-2 flex flex-col justify-between ${cardBg}`}>
            <div className="flex items-center justify-between gap-1">
              <span className={`text-[11px] font-semibold ${mutedText}`}>Cán bộ / GV</span>
              <span className={`text-[11px] font-bold tabular-nums ${dark ? 'text-indigo-400' : 'text-indigo-700'}`}>{staffPct}%</span>
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-lg font-bold tabular-nums ${dark ? 'text-indigo-400' : 'text-indigo-700'}`}>
                {stats.staffCheckedIn.toLocaleString('vi-VN')}
              </span>
              <span className={`text-xs tabular-nums ${mutedText}`}>
                / {stats.staffTotal.toLocaleString('vi-VN')}
              </span>
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-xl border px-3 py-2 flex flex-col justify-between ${cardBg}`}>
            <div className="flex items-center justify-between gap-1">
              <span className={`text-[11px] font-semibold ${mutedText}`}>Sinh viên</span>
              <span className={`text-[11px] font-bold tabular-nums ${dark ? 'text-sky-400' : 'text-[#1e3a5f]'}`}>{studentPct}%</span>
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-lg font-bold tabular-nums ${dark ? 'text-sky-400' : 'text-[#1e3a5f]'}`}>
                {stats.studentCheckedIn.toLocaleString('vi-VN')}
              </span>
              <span className={`text-xs tabular-nums ${mutedText}`}>
                / {stats.studentTotal.toLocaleString('vi-VN')}
              </span>
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-xl border px-3 py-2 flex flex-col justify-between ${cardBg}`}>
            <div className={`flex items-center justify-between text-[11px] font-semibold ${mutedText}`}>
              <span>Chưa check-in</span>
              <Clock className={`w-3.5 h-3.5 ${dark ? 'text-amber-400' : 'text-amber-700'}`} />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-0.5">
              <span className={`text-lg font-bold tabular-nums ${dark ? 'text-amber-400' : 'text-amber-700'}`}>
                {stats.pending.toLocaleString('vi-VN')}
              </span>
              {stats.excusedCount ? (
                <span className={`text-[10px] ${mutedText}`}>{stats.excusedCount} phép</span>
              ) : null}
            </div>
          </div>

          <div className={`lg:col-span-2 rounded-xl border px-3 py-2 flex flex-col justify-between ${cardBg}`}>
            <div className={`flex items-center justify-between text-[11px] font-semibold ${mutedText}`}>
              <span>Ghế đã sáng</span>
              <Armchair className={`w-3.5 h-3.5 ${dark ? 'text-emerald-400' : 'text-emerald-700'}`} />
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-lg font-bold tabular-nums ${dark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {stats.seatedCheckedIn.toLocaleString('vi-VN')}
              </span>
              <span className={`text-xs tabular-nums ${mutedText}`}>
                / {stats.assignedSeats.toLocaleString('vi-VN')}
              </span>
            </div>
          </div>
        </section>
        )}

        {/* Main 12-Column Live Stage (3/9 cols normal, or 12 cols Full Map Mode) */}
        <section className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          {/* LEFT 3 COLS: Spotlight + Live Ticker + Optional QR Card (hidden in Full Map Mode) */}
          {!fullMapMode && (
          <div className="lg:col-span-3 flex flex-col gap-2.5 min-h-0">
            <div
              className={`shrink-0 rounded-xl border p-3 flex flex-col gap-2.5 transition-colors duration-300 ${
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
                <div
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${
                    spotlightIsVip
                      ? dark
                        ? 'text-amber-400'
                        : 'text-amber-700'
                      : dark
                      ? 'text-emerald-400'
                      : 'text-emerald-700'
                  }`}
                >
                  {spotlightIsVip ? <Crown className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  {spotlightIsVip ? 'Đại biểu VIP' : 'Vừa check-in'}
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
                    {((activeSpotlight.photoUrl || activeSpotlight.personCode) && spotlightPhotoOk) ? (
                      <img
                        src={activeSpotlight.photoUrl || `/api/students/photo/${encodeURIComponent(activeSpotlight.personCode)}`}
                        alt={activeSpotlight.fullName}
                        onError={() => setSpotlightPhotoOk(false)}
                        className="w-14 h-16 rounded-xl object-cover border border-emerald-500/60 shrink-0 bg-slate-800"
                      />
                    ) : (
                      <div
                        className={`w-12 h-12 rounded-xl shrink-0 flex items-center justify-center text-base font-bold ${
                          spotlightIsVip
                            ? 'bg-amber-500 text-slate-950'
                            : spotlightIsStaff
                            ? 'bg-[#1e3a5f] text-white'
                            : 'bg-sky-600 text-white'
                        }`}
                      >
                        {getInitials(activeSpotlight.fullName)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!spotlightIsVip && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              spotlightIsStaff
                                ? dark
                                  ? 'bg-indigo-500/20 text-indigo-300'
                                  : 'bg-indigo-100 text-indigo-800'
                                : dark
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {spotlightIsStaff ? 'Cán bộ / GV' : 'Sinh viên'}
                          </span>
                        )}
                        <span className={`font-mono text-[11px] font-semibold ${mutedText}`}>
                          {activeSpotlight.personCode}
                        </span>
                      </div>
                      <h2 className="text-base xl:text-lg font-extrabold tracking-tight leading-tight break-words">
                        {activeSpotlight.fullName}
                      </h2>
                      <div className={`text-xs font-medium truncate ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {activeSpotlight.department || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Seat Display Callout */}
                  <div
                    className={`rounded-lg px-3 py-2 flex items-center justify-between gap-2 border ${
                      activeSpotlight.seatCode
                        ? dark
                          ? 'bg-emerald-500/15 border-emerald-500/40'
                          : 'bg-emerald-50 border-emerald-300'
                        : dark
                        ? 'bg-slate-800/60 border-slate-700'
                        : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Armchair className={`w-4 h-4 shrink-0 ${activeSpotlight.seatCode ? (dark ? 'text-emerald-400' : 'text-emerald-700') : mutedText}`} />
                      <div className="min-w-0">
                        <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>Vị trí chỗ ngồi</div>
                      </div>
                    </div>
                    <div
                      className={`font-mono text-xl font-bold tracking-wider px-2.5 py-0.5 rounded-md shrink-0 ${
                        activeSpotlight.seatCode
                          ? 'bg-emerald-600 text-white'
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
            <div className={`flex-1 min-h-[160px] rounded-xl border flex flex-col overflow-hidden ${cardBg}`}>
              <div className={`shrink-0 px-3 py-2 border-b flex items-center justify-between text-xs font-bold ${dark ? 'border-slate-800' : 'border-slate-200'}`}>
                <span className="inline-flex items-center gap-1.5">
                  <Users className={`w-3.5 h-3.5 ${dark ? 'text-emerald-400' : 'text-emerald-700'}`} />
                  Vừa Check-in ({recentCheckIns.length})
                </span>
                <span className={`text-[10px] font-normal ${mutedText}`}>Bấm để chiếu lại</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {recentCheckIns.length === 0 ? (
                  <div className={`py-8 text-center text-xs ${mutedText}`}>Chưa có đại biểu nào điểm danh</div>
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
                        className={`w-full text-left rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 transition ${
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
                              className={`px-1 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                                isVip
                                  ? dark
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-amber-100 text-amber-800'
                                  : staff
                                  ? dark
                                    ? 'bg-indigo-500/20 text-indigo-300'
                                    : 'bg-indigo-100 text-indigo-800'
                                  : dark
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {isVip ? 'VIP' : staff ? 'CB' : 'SV'}
                            </span>
                            <span className="font-bold text-xs truncate">{p.fullName}</span>
                          </div>
                          <div className={`text-[10px] truncate mt-0.5 ${mutedText}`}>{p.department || '—'}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.seatCode && (
                            <span
                              className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                                dark
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              }`}
                            >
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
              <div className={`shrink-0 rounded-xl border p-2.5 flex items-center gap-2.5 ${cardBg}`}>
                <img src={lookupQrUrl} alt="QR tra cứu ghế" className="w-14 h-14 rounded-lg bg-white p-1 shrink-0" />
                <div className="min-w-0">
                  <div className={`text-xs font-bold flex items-center gap-1 ${dark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    <QrCode className="w-3.5 h-3.5" /> Quét QR tìm vị trí ngồi
                  </div>
                  <div className={`text-[10px] mt-0.5 ${mutedText}`}>
                    Đại biểu quét mã để xem số ghế và đường đi vào hội trường.
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {/* RIGHT 9 COLS (or FULL 12 COLS in Full Map Mode) */}
          <div className={`${fullMapMode ? 'lg:col-span-12' : 'lg:col-span-9'} rounded-xl border flex flex-col min-h-[420px] lg:min-h-0 overflow-hidden ${cardBg}`}>
            <div
              className={`shrink-0 px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                dark ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className={`inline-flex p-0.5 rounded-lg gap-0.5 ${dark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  {(
                    [
                      ['SEATS', `Sơ đồ (${board.seats.length.toLocaleString('vi-VN')})`, LayoutGrid],
                      ['DEPARTMENTS', `Đơn vị (${board.departments.length.toLocaleString('vi-VN')})`, Building2],
                      ['TIMELINE', 'Nhịp độ', Activity],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setViewTab(key)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition ${
                        viewTab === key
                          ? dark
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#1e3a5f] text-white'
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

                {/* Merged Section Filter Pills (saves full row of vertical height) */}
                {viewTab === 'SEATS' && hallConfig && hallConfig.sections.length > 1 && (
                  <div className={`inline-flex p-0.5 rounded-lg gap-0.5 text-[11px] ${dark ? 'bg-slate-800/80' : 'bg-slate-100'}`}>
                    <button
                      type="button"
                      onClick={() => setSectionFilter('ALL')}
                      className={`px-2 py-1 rounded-md font-bold ${
                        sectionFilter === 'ALL'
                          ? dark
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#1e3a5f] text-white'
                          : mutedText
                      }`}
                    >
                      Tất cả
                    </button>
                    {hallConfig.sections.map((sec) => {
                      const shortName = sec.id === 'hall-b-ground' ? 'Tầng trệt' : sec.id === 'hall-b-balcony' ? 'Khu D' : sec.name;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setSectionFilter(sec.id)}
                          className={`px-2 py-1 rounded-md font-bold ${
                            sectionFilter === sec.id
                              ? dark
                                ? 'bg-sky-600 text-white'
                                : 'bg-[#1e3a5f] text-white'
                              : mutedText
                          }`}
                        >
                          {shortName}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {viewTab === 'SEATS' && (
                <div className="flex items-center gap-2">
                  <div className="relative w-36">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      value={seatSearch}
                      onChange={(e) => setSeatSearch(e.target.value)}
                      placeholder="Tìm ghế / tên..."
                      className={`w-full pl-7 pr-2 py-1 rounded-lg border text-xs outline-none ${
                        dark
                          ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-400 focus:border-sky-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#1e3a5f]'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompactSeats((c) => !c)}
                    className={`p-1 rounded-lg border text-xs ${
                      dark
                        ? 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                    title={compactSeats ? 'Phóng to ô ghế' : 'Thu gọn vừa màn hình'}
                  >
                    {compactSeats ? <ZoomIn className="w-3.5 h-3.5" /> : <ZoomOut className="w-3.5 h-3.5" />}
                  </button>
                  <div className="hidden xl:flex items-center gap-2.5 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> Có mặt
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> VIP
                    </span>
                  </div>
                </div>
              )}

              {viewTab === 'DEPARTMENTS' && (
                <div className="relative w-48">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={deptSearch}
                    onChange={(e) => setDeptSearch(e.target.value)}
                    placeholder="Lọc đơn vị..."
                    className={`w-full pl-8 pr-2.5 py-1 rounded-lg border text-xs outline-none ${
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
                <div className={`flex-1 min-h-0 ${compactSeats && hallConfig ? 'overflow-hidden px-2.5 py-1 flex flex-col' : 'overflow-auto px-4 py-3'}`}>
                  {/* Stage / Podium Banner */}
                  <div className={`mx-auto w-full max-w-xl shrink-0 ${compactSeats ? 'mb-1' : 'mb-3'}`}>
                    <div
                      className={`${compactSeats ? 'py-0.5 px-4 rounded-md text-[10px]' : 'py-2 px-6 rounded-xl text-xs'} text-center font-bold tracking-[0.22em] uppercase border ${
                        dark
                          ? 'bg-[#0f2442] border-sky-400/35 text-sky-200'
                          : 'bg-[#1e3a5f]/10 border-[#1e3a5f]/30 text-[#1e3a5f]'
                      }`}
                    >
                      {stageBannerText}
                    </div>
                  </div>

                  {/* MODE A: CONFIGURED PHYSICAL HALL LAYOUT (Flattened 34 rows, equal height, 10:7:10 ratio) */}
                  {hallConfig ? (
                    <div className={compactSeats ? 'w-full flex-1 min-h-0 flex flex-col gap-[1px]' : 'w-max min-w-full flex flex-col items-center space-y-5'}>
                      {hallConfig.sections
                        .filter((sec) => sectionFilter === 'ALL' || sec.id === sectionFilter)
                        .map((section, secIdx) => {
                          const maxPerBlock = section.rows.reduce<number[]>((acc, r) => {
                            r.blocks.forEach((cnt, bi) => {
                              acc[bi] = Math.max(acc[bi] || 1, cnt);
                            });
                            return acc;
                          }, []);
                          const cleanSectionTitle =
                            section.id === 'hall-b-ground'
                              ? 'Tầng trệt'
                              : section.id === 'hall-b-balcony'
                              ? 'Khu D'
                              : section.name;

                          const showSectionTitle = hallConfig.sections.length > 1 && section.id !== 'hall-b-ground';
                          const hasWingHeaders = Array.isArray(section.wingLabels) && section.wingLabels.length > 0;

                          const sectionContent = (
                            <>
                              {showSectionTitle && (
                                <div
                                  className={`shrink-0 text-center font-bold uppercase tracking-[0.22em] ${
                                    dark ? 'text-sky-300' : 'text-[#1e3a5f]'
                                  } ${
                                    compactSeats
                                      ? `text-[9px] leading-tight py-0.5 ${
                                          secIdx > 0
                                            ? `mt-1.5 border-t pt-1 ${dark ? 'border-slate-800' : 'border-slate-300'}`
                                            : ''
                                        }`
                                      : 'text-xs pb-1'
                                  }`}
                                >
                                  {cleanSectionTitle}
                                </div>
                              )}
                              {/* Wing Headers (Proportional 10:7:10, omitted for Khu D to match Excel) */}
                              {hasWingHeaders && (
                                <div className={`shrink-0 flex items-center ${compactSeats ? 'gap-1.5 mb-[1px]' : 'gap-3 mb-1.5'}`}>
                                  <div className={compactSeats ? 'w-5 shrink-0' : 'w-8 shrink-0'} />
                                  {maxPerBlock.map((colCount, bi) => (
                                    <React.Fragment key={bi}>
                                      {bi > 0 && (
                                        <div className={`${compactSeats ? 'w-2.5' : 'w-10'} shrink-0 text-center text-[8px] font-bold uppercase text-amber-500/70`}>
                                          {compactSeats ? '' : section.aisleLabels?.[bi - 1] || 'Lối đi'}
                                        </div>
                                      )}
                                      <div
                                        style={{ flexGrow: colCount, flexBasis: 0 }}
                                        className={`text-center font-bold uppercase tracking-[0.16em] rounded ${
                                          compactSeats ? 'text-[8.5px] py-0.5' : 'text-[10px] py-1 rounded-lg'
                                        } ${dark ? 'bg-slate-800/70 text-sky-300/90' : 'bg-slate-200/85 text-slate-800'}`}
                                      >
                                        {section.wingLabels?.[bi] || `Khu ${bi + 1}`}
                                      </div>
                                    </React.Fragment>
                                  ))}
                                  <div className={compactSeats ? 'w-5 shrink-0' : 'w-8 shrink-0'} />
                                </div>
                              )}

                              {section.rows.map((rowCfg) => {
                                const blocks = expandRowSlots(rowCfg);
                                const isVipRow = rowCfg.zone === 'VIP';
                                return (
                                  <React.Fragment key={`${section.id}-${rowCfg.row}`}>
                                    <div className={`flex items-center ${compactSeats ? 'flex-1 min-h-0 gap-1.5' : 'gap-3'}`}>
                                      <div
                                        className={`${compactSeats ? 'w-5 h-full min-h-0 rounded-[3px] text-[7.5px]' : `w-8 ${seatHeightClass} rounded-lg text-xs`} flex items-center justify-center font-mono font-bold shrink-0 border ${
                                          dark
                                            ? 'bg-slate-800/90 border-slate-700 text-sky-300'
                                            : 'bg-slate-200 border-slate-300 text-slate-800'
                                        }`}
                                      >
                                        {rowCfg.row}
                                      </div>

                                      {blocks.map((slots, bi) => (
                                        <React.Fragment key={bi}>
                                          {bi > 0 && (
                                            <div className={`${compactSeats ? 'w-2.5' : 'w-10'} shrink-0 flex justify-center self-stretch`}>
                                              <div className={`h-full w-px border-l border-dashed ${dark ? 'border-slate-700/70' : 'border-slate-300'}`} />
                                            </div>
                                          )}
                                          <div
                                            className={`grid h-full ${compactSeats ? 'gap-[1.5px]' : 'gap-1.5'}`}
                                            style={{
                                              flexGrow: maxPerBlock[bi] || slots.length,
                                              flexBasis: 0,
                                              gridTemplateColumns: `repeat(${Math.max(1, maxPerBlock[bi] || slots.length)}, minmax(${minSeatWidth}, 1fr))`,
                                            }}
                                          >
                                            {slots.map((slot) => {
                                              if (slot.areaLabel) {
                                                const spanStyle = slot.colSpan && slot.colSpan > 1 ? { gridColumn: `span ${slot.colSpan} / span ${slot.colSpan}` } : undefined;
                                                if (slot.watermark) {
                                                  return (
                                                    <div
                                                      key={slot.seatCode}
                                                      style={spanStyle}
                                                      className={`w-full ${seatHeightClass} flex items-center justify-center font-bold uppercase tracking-[0.2em] select-none ${
                                                        compactSeats ? 'text-[9px]' : 'text-xs'
                                                      } ${dark ? 'text-slate-400/80' : 'text-slate-500'}`}
                                                    >
                                                      {slot.areaLabel}
                                                    </div>
                                                  );
                                                }
                                                return (
                                                  <div
                                                    key={slot.seatCode}
                                                    style={spanStyle}
                                                    className={`w-full ${seatHeightClass} ${compactSeats ? 'rounded-[3px] text-[8px] px-1' : 'rounded-lg text-[10px] px-2'} border border-dashed flex items-center justify-center font-bold tracking-[0.16em] text-center overflow-hidden ${
                                                      dark
                                                        ? 'border-sky-500/40 bg-slate-800/80 text-sky-200'
                                                        : 'border-slate-400 bg-slate-100 text-slate-700'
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
                                                  className={`w-full ${seatHeightClass} ${compactSeats ? 'rounded-[3px] text-[7px] xl:text-[8px]' : 'rounded-lg text-[10px]'} border flex items-center justify-center font-mono font-semibold leading-none ${
                                                    dark
                                                      ? 'border-slate-700/80 bg-slate-900/60 text-slate-400'
                                                      : 'border-slate-300 bg-slate-100/90 text-slate-700'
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
                                        className={`${compactSeats ? 'w-5 h-full min-h-0 rounded-[3px] text-[7.5px]' : `w-8 ${seatHeightClass} rounded-lg text-xs`} flex items-center justify-center font-mono font-bold shrink-0 border ${
                                          dark
                                            ? 'bg-slate-800/90 border-slate-700 text-sky-300'
                                            : 'bg-slate-200 border-slate-300 text-slate-800'
                                        }`}
                                      >
                                        {rowCfg.row}
                                      </div>
                                    </div>
                                    {rowCfg.aisleAfter && (
                                      <div className={`shrink-0 ${compactSeats ? 'my-[2px] py-0 text-[7.5px] leading-tight' : 'my-2 py-1 text-[10px]'} rounded border border-dashed text-center font-semibold uppercase tracking-[0.22em] ${dark ? 'border-slate-700/80 bg-slate-900/60 text-slate-400' : 'border-slate-300 bg-slate-100/80 text-slate-500'}`}>
                                        {rowCfg.aisleAfter}
                                      </div>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </>
                          );

                          if (compactSeats) {
                            return <React.Fragment key={section.id}>{sectionContent}</React.Fragment>;
                          }
                          return (
                            <div key={section.id} className="w-full space-y-1.5 px-1">
                              {sectionContent}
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
                  className={`shrink-0 px-3 py-1 border-t text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                    dark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  {hoveredSeat ? (
                    <>
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                            dark ? 'bg-sky-500/20 text-sky-300' : 'bg-[#1e3a5f]/10 text-[#1e3a5f]'
                          }`}
                        >
                          {hoveredSeat.seatCode}
                        </span>
                        <span className="font-bold truncate">{hoveredSeat.fullName}</span>
                        <span className={`truncate ${mutedText}`}>
                          ({hoveredSeat.personCode} • {hoveredSeat.department})
                        </span>
                      </div>
                      <span
                        className={`font-bold ${
                          hoveredSeat.checkedInAt || localLitSeats[normalizeSeatCode(hoveredSeat.seatCode)]
                            ? dark
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : dark
                            ? 'text-amber-400'
                            : 'text-amber-700'
                        }`}
                      >
                        {hoveredSeat.checkedInAt || localLitSeats[normalizeSeatCode(hoveredSeat.seatCode)]
                          ? `✓ Đã có mặt lúc ${formatTimeOnlyVN(
                              hoveredSeat.checkedInAt || localLitSeats[normalizeSeatCode(hoveredSeat.seatCode)]?.checkedInAt
                            )}`
                          : 'Chưa check-in'}
                      </span>
                    </>
                  ) : (
                    <span className={mutedText}>
                      Di chuột hoặc bấm vào ghế để xem thông tin đại biểu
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
                          <div className="font-mono text-sm font-bold tabular-nums">
                            <span className={dark ? 'text-emerald-400' : 'text-emerald-700'}>{d.checkedIn}</span>
                            <span className={mutedText}>/{d.total}</span>
                          </div>
                          <div className={`text-[11px] font-bold ${d.percent >= 100 ? (dark ? 'text-emerald-400' : 'text-emerald-700') : dark ? 'text-sky-400' : 'text-[#1e3a5f]'}`}>
                            {d.percent}%
                          </div>
                        </div>
                      </div>
                      <div className={`h-2 rounded-full overflow-hidden ${dark ? 'bg-slate-900' : 'bg-slate-200'}`}>
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            d.percent >= 100 ? 'bg-emerald-500' : dark ? 'bg-sky-500' : 'bg-[#1e3a5f]'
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
                          <span className={`text-xs font-bold tabular-nums ${dark ? 'text-emerald-400' : 'text-emerald-700'}`}>{bucket.count}</span>
                          <div className="w-full flex-1 flex items-end max-w-[46px]">
                            <div
                              className={`w-full rounded-t-lg transition-all duration-500 ${dark ? 'bg-emerald-500' : 'bg-[#1e3a5f]'}`}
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

      {/* BEAT 1: 5-SECOND INSTITUTIONAL WELCOME POPUP (CENTERED TOP HEADER + LEFT PORTRAIT + RIGHT DETAILS) */}
      {welcomeOverlay && (() => {
        const d = welcomeOverlay.delegate;
        const isVip = normalizeDelegateRole(d.delegateRole) === 'VIP';
        const isStaff = isStaffType(d.personType);
        const portraitSrc = d.photoUrl || (d.personCode ? `/api/students/photo/${encodeURIComponent(d.personCode)}` : null);
        const rawPos = (d.position || '').trim();
        const displayPosition = rawPos && !/^sinh\s+viên\s+k\d+$/i.test(rawPos) ? rawPos : null;
        const progressKey = `${d.id}-${d.checkedInAt || ''}`;
        return (
          <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80">
            <div
              ref={welcomeCardRef}
              className={`relative w-full max-w-4xl xl:max-w-5xl rounded-2xl border-2 px-7 py-7 sm:px-10 sm:py-9 text-white shadow-2xl overflow-hidden ${
                isVip
                  ? 'border-amber-400 bg-[#17253d]'
                  : 'border-sky-400/70 bg-[#0f2442]'
              } ${welcomeOverlay.phase === 'EXIT' ? 'animate-hcmue-welcome-out' : 'animate-hcmue-welcome-in'}`}
            >
              {/* Centered Institutional Header: Logo + School Name + Conference Name + Welcome Title */}
              <div className="flex flex-col items-center text-center gap-2 pb-5 border-b border-white/15">
                <div className="animate-hcmue-logo-in w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-2 ring-2 ring-amber-400/80 shadow-lg flex items-center justify-center">
                  <img
                    src="/logo_hcmue.png"
                    alt="Trường Đại học Sư phạm TP.HCM"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-sky-200 mt-1">
                  Trường Đại học Sư phạm Thành phố Hồ Chí Minh
                </div>
                <div className="text-lg sm:text-2xl font-extrabold tracking-tight text-white leading-snug max-w-3xl">
                  {conference.name}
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

              {/* 2-Column Body: Portrait Left | Delegate Details Right */}
              <div className="mt-6 flex flex-col sm:flex-row items-center sm:items-stretch gap-6 sm:gap-8">
                {/* LEFT: Delegate Portrait */}
                <div className="shrink-0 flex items-center justify-center">
                  {portraitSrc && welcomePhotoOk ? (
                    <img
                      src={portraitSrc}
                      alt={d.fullName}
                      onError={() => setWelcomePhotoOk(false)}
                      className={`w-44 h-56 sm:w-52 sm:h-64 rounded-2xl object-cover border-2 bg-slate-900 shadow-xl ${
                        isVip ? 'border-amber-400' : 'border-sky-300/60'
                      }`}
                    />
                  ) : (
                    <div
                      className={`w-44 h-56 sm:w-52 sm:h-64 rounded-2xl border-2 flex flex-col items-center justify-center gap-3 shadow-xl ${
                        isVip
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-sky-400/40 bg-slate-800/80 text-sky-100'
                      }`}
                    >
                      <span className="text-5xl sm:text-6xl font-extrabold tracking-tight">
                        {getInitials(d.fullName)}
                      </span>
                      <span className="text-xs uppercase tracking-widest opacity-75">
                        {isStaff ? 'Cán bộ / GV' : 'Sinh viên'}
                      </span>
                    </div>
                  )}
                </div>

                {/* RIGHT: Name, Custom Conference Position, Department, Code, Seat */}
                <div className="flex-1 min-w-0 flex flex-col justify-between text-center sm:text-left gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm font-semibold bg-white/10 text-sky-100 border border-white/15">
                        {isStaff ? <Briefcase className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
                        {isStaff ? 'Cán bộ / Giảng viên' : 'Sinh viên'}
                      </span>
                      <span className="font-mono text-sm sm:text-base font-bold px-3 py-1 rounded-md bg-slate-950/50 text-sky-200 border border-white/10">
                        Mã số: {d.personCode}
                      </span>
                    </div>

                    <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
                      {d.fullName}
                    </h2>

                    {displayPosition && (
                      <div className={`text-lg sm:text-2xl font-bold ${isVip ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {displayPosition}
                      </div>
                    )}

                    <div className="text-base sm:text-xl font-medium text-sky-100/90 flex items-center justify-center sm:justify-start gap-2">
                      <Building2 className="w-5 h-5 text-sky-300 shrink-0 hidden sm:inline" />
                      <span>{d.department || 'Trường ĐH Sư phạm TP.HCM'}</span>
                    </div>
                  </div>

                  {/* Seat Callout */}
                  <div className="flex justify-center sm:justify-start">
                    <div
                      className={`inline-flex items-center gap-4 rounded-xl border px-6 py-3 ${
                        isVip
                          ? 'bg-amber-400/15 border-amber-400/75'
                          : 'bg-emerald-500/15 border-emerald-400/65'
                      }`}
                    >
                      <Armchair className={`w-7 h-7 ${isVip ? 'text-amber-300' : 'text-emerald-300'}`} />
                      <div className="text-left">
                        <div className="text-[11px] font-semibold uppercase tracking-widest text-sky-200/90">
                          Vị trí chỗ ngồi
                        </div>
                        <div className="font-mono text-3xl sm:text-4xl font-extrabold text-amber-300 tracking-wider leading-none mt-0.5">
                          {d.seatCode || 'TỰ DO'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5-Second Live Progress Bar */}
              {welcomeOverlay.phase === 'SHOW' && (
                <div className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10">
                  <div
                    key={progressKey}
                    className={`h-full w-full animate-hcmue-welcome-progress ${
                      isVip ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  />
                </div>
              )}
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
