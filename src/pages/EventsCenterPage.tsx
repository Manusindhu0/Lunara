import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Filter,
  Globe,
  Loader2,
  Lock,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { useAuth } from '../context/AuthContext';
import { useOptionalRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { isApiError } from '../lib/apiClient';
import { buildAuthRedirectUrl } from '../lib/authRedirect';
import { phase6Api } from '../lib/phase6Api';
import type {
  CivilizationEventDTO,
  EventCategory,
  EventStatus,
  RegistrationStatus,
  SseObjectiveProgressPayload,
} from '../types/phase6';

type DiscoveryView = 'UPCOMING' | 'LIVE' | 'MINE' | 'COMPLETED' | 'ALL';
type CalendarMode = 'MONTHLY' | 'WEEKLY';

const VIEW_TABS: Array<{ id: DiscoveryView; label: string }> = [
  { id: 'UPCOMING', label: 'UPCOMING' },
  { id: 'LIVE', label: 'LIVE NOW' },
  { id: 'MINE', label: 'MY EVENTS' },
  { id: 'COMPLETED', label: 'COMPLETED' },
  { id: 'ALL', label: 'ALL' },
];

const EVENT_CATEGORIES: EventCategory[] = [
  'EXPLORATION',
  'ENGINEERING',
  'BIOSCIENCE',
  'RESEARCH',
  'SECURITY',
  'COMMUNICATIONS',
  'COMMUNITY',
  'CIVILIZATION',
];

const CATEGORY_STYLES: Record<EventCategory, string> = {
  EXPLORATION: 'bg-cyan-950/70 text-cyan-300 border-cyan-800/70',
  ENGINEERING: 'bg-amber-950/70 text-amber-300 border-amber-800/70',
  BIOSCIENCE: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70',
  RESEARCH: 'bg-indigo-950/70 text-indigo-300 border-indigo-800/70',
  SECURITY: 'bg-rose-950/70 text-rose-300 border-rose-800/70',
  COMMUNICATIONS: 'bg-sky-950/70 text-sky-300 border-sky-800/70',
  COMMUNITY: 'bg-violet-950/70 text-violet-300 border-violet-800/70',
  CIVILIZATION: 'bg-teal-950/70 text-teal-300 border-teal-800/70',
};

const STATUS_STYLES: Record<
  EventStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  LIVE: {
    label: 'LIVE',
    badgeClass: 'bg-emerald-950/85 text-emerald-300 border-emerald-600/80 shadow-[0_0_16px_rgba(16,185,129,0.2)]',
    dotClass: 'bg-emerald-400',
  },
  REGISTRATION_OPEN: {
    label: 'REGISTRATION OPEN',
    badgeClass: 'bg-cyan-950/80 text-cyan-300 border-cyan-700/70',
    dotClass: 'bg-cyan-400',
  },
  UPCOMING: {
    label: 'UPCOMING',
    badgeClass: 'bg-sky-950/80 text-sky-300 border-sky-700/70',
    dotClass: 'bg-sky-400',
  },
  SCHEDULED: {
    label: 'SCHEDULED',
    badgeClass: 'bg-indigo-950/80 text-indigo-300 border-indigo-700/70',
    dotClass: 'bg-indigo-400',
  },
  COMPLETED: {
    label: 'COMPLETED',
    badgeClass: 'bg-amber-950/70 text-amber-200 border-amber-700/60',
    dotClass: 'bg-amber-400',
  },
  CANCELLED: {
    label: 'CANCELLED',
    badgeClass: 'bg-rose-950/70 text-rose-300 border-rose-800/60',
    dotClass: 'bg-rose-400',
  },
  DRAFT: {
    label: 'DRAFT',
    badgeClass: 'bg-slate-900 text-slate-400 border-slate-700',
    dotClass: 'bg-slate-400',
  },
};

const REGISTRATION_BADGE: Record<RegistrationStatus, { label: string; className: string }> = {
  REGISTERED: {
    label: 'REGISTERED',
    className: 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70',
  },
  WAITLISTED: {
    label: 'WAITLISTED',
    className: 'bg-amber-950/70 text-amber-300 border-amber-700/70',
  },
  ATTENDED: {
    label: 'ATTENDED',
    className: 'bg-indigo-950/70 text-indigo-300 border-indigo-700/70',
  },
  CANCELLED: {
    label: 'CANCELLED',
    className: 'bg-slate-900 text-slate-400 border-slate-700',
  },
};

function getLocalTimeZoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(
      new Date()
    );
    const shortName = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (tz && shortName) return `${tz} (${shortName})`;
    return tz || shortName || 'Local Time';
  } catch {
    return 'Local Time';
  }
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function startOfWeekSunday(date: Date): Date {
  const d = startOfLocalDay(date);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function eventTouchesLocalDay(event: CivilizationEventDTO, dayDate: Date): boolean {
  const dayStart = startOfLocalDay(dayDate).getTime();
  const dayEnd = endOfLocalDay(dayDate).getTime();
  const evStart = new Date(event.startsAt).getTime();
  const evEnd = new Date(event.endsAt).getTime();
  if (Number.isNaN(evStart) || Number.isNaN(evEnd)) return false;
  return evStart <= dayEnd && evEnd >= dayStart;
}

function formatLocalDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLocalTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function applyObjectiveProgress(
  list: CivilizationEventDTO[],
  payload: SseObjectiveProgressPayload
): CivilizationEventDTO[] {
  let changed = false;
  const next = list.map((ev) => {
    if (ev.id !== payload.eventId) return ev;
    let objChanged = false;
    const objectives = ev.objectives.map((obj) => {
      if (obj.id !== payload.objectiveId) return obj;
      objChanged = true;
      return {
        ...obj,
        currentCount: payload.currentCount,
        targetCount: payload.targetCount,
        progressPercent: payload.progressPercent,
        isCompleted: payload.isCompleted,
        completedAt:
          payload.isCompleted && !obj.completedAt ? new Date().toISOString() : obj.completedAt,
      };
    });
    if (!objChanged) return ev;
    changed = true;
    return { ...ev, objectives };
  });
  return changed ? next : list;
}

function applyStatusUpdate(
  list: CivilizationEventDTO[],
  eventId: string,
  status: EventStatus
): CivilizationEventDTO[] {
  let changed = false;
  const next = list.map((ev) => {
    if (ev.id !== eventId || ev.status === status) return ev;
    changed = true;
    return { ...ev, status };
  });
  return changed ? next : list;
}

export const EventsCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const realtime = useOptionalRealtime();

  const [view, setView] = useState<DiscoveryView>('UPCOMING');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState<EventCategory | 'ALL'>('ALL');

  const [events, setEvents] = useState<CivilizationEventDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [calendarMode, setCalendarMode] = useState<CalendarMode>('MONTHLY');
  const [calendarCursor, setCalendarCursor] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => toLocalDateKey(new Date()));
  const [calendarEvents, setCalendarEvents] = useState<CivilizationEventDTO[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(true);

  const [actionEventId, setActionEventId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const listReqIdRef = useRef(0);
  const calendarReqIdRef = useRef(0);

  const timezoneLabel = useMemo(() => getLocalTimeZoneLabel(), []);
  const todayKey = toLocalDateKey(new Date());
  const hasCitizen = Boolean(isAuthenticated && user?.citizen);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!isAuthenticated && view === 'MINE') {
      setView('UPCOMING');
    }
  }, [isAuthenticated, view]);

  const loadEvents = useCallback(
    async (silent = false) => {
      const reqId = ++listReqIdRef.current;
      if (!silent) {
        setLoading(true);
        setListError(null);
      }
      try {
        if (view === 'MINE' && !isAuthenticated) {
          if (reqId === listReqIdRef.current) {
            setEvents([]);
            setLoading(false);
          }
          return;
        }
        const res = await phase6Api.listEvents({
          search: debouncedSearch || undefined,
          category,
          status:
            view === 'LIVE' ? 'LIVE' : view === 'COMPLETED' ? 'COMPLETED' : 'ALL',
          upcoming: view === 'UPCOMING',
          mine: view === 'MINE' ? true : undefined,
          limit: 50,
        });
        if (reqId !== listReqIdRef.current) return;
        setEvents(res.events);
      } catch (err) {
        if (reqId !== listReqIdRef.current) return;
        setListError(isApiError(err) ? err.message : 'Unable to load events registry.');
      } finally {
        if (reqId === listReqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [view, debouncedSearch, category, isAuthenticated]
  );

  // Compute visible calendar date range & cells
  const calendarGrid = useMemo(() => {
    if (calendarMode === 'MONTHLY') {
      const monthStart = new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth(),
        1,
        0,
        0,
        0,
        0
      );
      const monthEnd = new Date(
        calendarCursor.getFullYear(),
        calendarCursor.getMonth() + 1,
        0,
        23,
        59,
        59,
        999
      );
      const gridStart = startOfWeekSunday(monthStart);
      const lastDayDow = monthEnd.getDay();
      const gridEnd = endOfLocalDay(
        new Date(
          monthEnd.getFullYear(),
          monthEnd.getMonth(),
          monthEnd.getDate() + (6 - lastDayDow)
        )
      );

      const days: Date[] = [];
      const cur = new Date(gridStart);
      while (cur.getTime() <= gridEnd.getTime()) {
        days.push(new Date(cur));
        cur.setDate(cur.getDate() + 1);
      }

      return {
        from: gridStart,
        to: gridEnd,
        days,
        title: monthStart.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        activeMonth: calendarCursor.getMonth(),
      };
    }

    const weekStart = startOfWeekSunday(calendarCursor);
    const weekEnd = endOfLocalDay(
      new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6)
    );
    const days: Date[] = [];
    for (let i = 0; i < 7; i += 1) {
      days.push(
        new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i)
      );
    }
    const startLabel = weekStart.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
    const endLabel = weekEnd.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    return {
      from: weekStart,
      to: weekEnd,
      days,
      title: `${startLabel} – ${endLabel}`,
      activeMonth: calendarCursor.getMonth(),
    };
  }, [calendarMode, calendarCursor]);

  const loadCalendarEvents = useCallback(
    async (silent = false) => {
      const reqId = ++calendarReqIdRef.current;
      if (!silent) setCalendarLoading(true);
      try {
        const res = await phase6Api.listEvents({
          from: calendarGrid.from.toISOString(),
          to: calendarGrid.to.toISOString(),
          category,
          search: debouncedSearch || undefined,
          limit: 50,
        });
        if (reqId !== calendarReqIdRef.current) return;
        setCalendarEvents(res.events);
      } catch {
        // Fallback silently to avoid disrupting the page if range request fails
      } finally {
        if (reqId === calendarReqIdRef.current) {
          setCalendarLoading(false);
        }
      }
    },
    [calendarGrid.from, calendarGrid.to, category, debouncedSearch]
  );

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    void loadCalendarEvents();
  }, [loadCalendarEvents]);

  // Real-time SSE updates
  useRealtimeEvent('event_started', (payload) => {
    setEvents((prev) => applyStatusUpdate(prev, payload.eventId, 'LIVE'));
    setCalendarEvents((prev) => applyStatusUpdate(prev, payload.eventId, 'LIVE'));
    void loadEvents(true);
    void loadCalendarEvents(true);
  });

  useRealtimeEvent('event_completed', (payload) => {
    setEvents((prev) => applyStatusUpdate(prev, payload.eventId, 'COMPLETED'));
    setCalendarEvents((prev) => applyStatusUpdate(prev, payload.eventId, 'COMPLETED'));
    void loadEvents(true);
    void loadCalendarEvents(true);
  });

  useRealtimeEvent('objective_progress', (payload) => {
    setEvents((prev) => applyObjectiveProgress(prev, payload));
    setCalendarEvents((prev) => applyObjectiveProgress(prev, payload));
  });

  const handleRegister = async (event: CivilizationEventDTO) => {
    setActionEventId(event.id);
    setFeedback(null);
    try {
      const res = await phase6Api.registerForEvent(event.slug);
      setFeedback({
        type: 'success',
        message: res.waitlisted
          ? `Added to waitlist for "${event.title}".`
          : `Registration confirmed for "${event.title}".`,
      });
      await Promise.all([loadEvents(true), loadCalendarEvents(true)]);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: isApiError(err) ? err.message : 'Unable to register for event.',
      });
    } finally {
      setActionEventId(null);
    }
  };

  const handleCancelRegistration = async (event: CivilizationEventDTO) => {
    setActionEventId(event.id);
    setFeedback(null);
    try {
      await phase6Api.cancelEventRegistration(event.slug);
      setFeedback({
        type: 'success',
        message: `Cancelled registration for "${event.title}".`,
      });
      await Promise.all([loadEvents(true), loadCalendarEvents(true)]);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: isApiError(err) ? err.message : 'Unable to cancel registration.',
      });
    } finally {
      setActionEventId(null);
    }
  };

  const moveCalendarPeriod = (delta: number) => {
    setCalendarCursor((prev) => {
      if (calendarMode === 'MONTHLY') {
        return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      }
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7);
    });
  };

  const jumpToToday = () => {
    const now = new Date();
    setCalendarCursor(now);
    setSelectedDateKey(toLocalDateKey(now));
  };

  const eventsByDayKey = useMemo(() => {
    const map = new Map<string, CivilizationEventDTO[]>();
    for (const day of calendarGrid.days) {
      const key = toLocalDateKey(day);
      const hits = calendarEvents.filter((ev) => eventTouchesLocalDay(ev, day));
      map.set(key, hits);
    }
    return map;
  }, [calendarGrid.days, calendarEvents]);

  const selectedDateObj = useMemo(() => parseLocalDateKey(selectedDateKey), [selectedDateKey]);

  const selectedDayEvents = useMemo(() => {
    const inMap = eventsByDayKey.get(selectedDateKey);
    if (inMap) return inMap;
    return calendarEvents.filter((ev) => eventTouchesLocalDay(ev, selectedDateObj));
  }, [eventsByDayKey, selectedDateKey, calendarEvents, selectedDateObj]);

  const liveCount = useMemo(
    () => calendarEvents.filter((e) => e.status === 'LIVE').length,
    [calendarEvents]
  );

  const registeredCount = useMemo(
    () =>
      calendarEvents.filter(
        (e) =>
          e.myRegistration?.status === 'REGISTERED' ||
          e.myRegistration?.status === 'ATTENDED' ||
          e.myRegistration?.status === 'WAITLISTED'
      ).length,
    [calendarEvents]
  );

  const loginUrl = buildAuthRedirectUrl('/login', '/events');
  const registerUrl = buildAuthRedirectUrl('/register', '/events');

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200">
      <ColonySubpageNav titleBadge="PHASE 6 // EVENTS CENTER" />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Hero Header */}
        <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-slate-950 via-[#070b12] to-cyan-950/20 p-4 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.24em] text-cyan-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Colony Operations / Civilization Events</span>
              </div>
              <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white mt-1.5 break-words">
                Events Command Center
              </h1>
              <p className="text-sm text-slate-400 mt-1.5 max-w-2xl">
                Coordinate live colony-wide operations, track collective objectives in real time,
                and schedule upcoming deployments across LUNAR sectors.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-800 bg-slate-950/90 text-[11px] font-mono text-slate-300">
                <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{timezoneLabel}</span>
              </div>
              {liveCount > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-700/70 bg-emerald-950/50 text-[11px] font-mono text-emerald-300">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  <span>{liveCount} LIVE</span>
                </div>
              )}
              {hasCitizen && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-cyan-800/70 bg-cyan-950/40 text-[11px] font-mono text-cyan-300">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{registeredCount} IN RANGE</span>
                </div>
              )}
              {realtime && (
                <div
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[10px] font-mono ${
                    realtime.isConnected
                      ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-300'
                      : 'border-slate-800 bg-slate-950 text-slate-500'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      realtime.isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                    }`}
                  />
                  <span>{realtime.isConnected ? 'SSE LIVE' : 'SSE STANDBY'}</span>
                </div>
              )}
            </div>
          </div>

          {!isAuthenticated && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-900/60 bg-cyan-950/20 px-4 py-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-300">
                <Lock className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  Sign in as a verified LUNAR citizen to register for events, unlock{' '}
                  <span className="font-mono text-cyan-300">MY EVENTS</span>, and contribute live.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(loginUrl)}
                  className="px-3 py-1.5 rounded-lg border border-cyan-600/80 bg-cyan-950/70 hover:bg-cyan-900/70 text-cyan-200 font-mono text-[11px] transition-colors"
                >
                  SIGN IN
                </button>
                <button
                  type="button"
                  onClick={() => navigate(registerUrl)}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-mono text-[11px] transition-colors"
                >
                  JOIN LUNAR
                </button>
              </div>
            </div>
          )}

          {isAuthenticated && !user?.citizen && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-800/60 bg-amber-950/20 px-4 py-3">
              <div className="text-xs text-amber-200">
                Complete your LUNAR citizenship dossier to register for civilization events and earn
                event rewards.
              </div>
              <button
                type="button"
                onClick={() => navigate('/citizenship')}
                className="px-3 py-1.5 rounded-lg border border-amber-600/80 bg-amber-950/60 hover:bg-amber-900/60 text-amber-200 font-mono text-[11px] transition-colors"
              >
                COMPLETE CITIZENSHIP
              </button>
            </div>
          )}
        </section>

        {/* Main Workspace Grid */}
        <div className="grid xl:grid-cols-[1fr_410px] lg:grid-cols-[1fr_360px] gap-6 items-start">
          {/* Left: Discovery, Filters & Event Cards */}
          <section className="space-y-4">
            {/* View Tabs + Refresh */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {VIEW_TABS.map((tab) => {
                  const isMineBlocked = tab.id === 'MINE' && !isAuthenticated;
                  const active = view === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      disabled={isMineBlocked}
                      title={
                        isMineBlocked ? 'Sign in to view your registered events' : undefined
                      }
                      onClick={() => setView(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border font-mono text-[11px] tracking-wider transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                        active
                          ? 'border-cyan-500/80 bg-cyan-950/60 text-cyan-200 font-bold shadow-[0_0_15px_rgba(34,211,238,0.12)]'
                          : 'border-slate-800 bg-slate-950/90 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {tab.id === 'LIVE' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      )}
                      {isMineBlocked && <Lock className="w-3 h-3 text-slate-500" />}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  void loadEvents();
                  void loadCalendarEvents();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-900 text-slate-400 hover:text-cyan-300 font-mono text-[11px] transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>SYNC</span>
              </button>
            </div>

            {/* Search & Category Controls */}
            <div className="flex flex-wrap gap-2.5">
              <label className="flex-1 min-w-0 sm:min-w-[230px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 focus-within:border-cyan-600/80 transition-colors">
                <Search className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search colony events by title..."
                  className="w-full bg-transparent text-sm text-slate-200 placeholder:text-slate-600 outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="text-slate-500 hover:text-slate-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </label>

              <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-800 bg-slate-950">
                <Filter className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory | 'ALL')}
                  aria-label="Filter by category"
                  className="bg-transparent text-xs font-mono text-slate-200 outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-slate-950">
                    ALL CATEGORIES
                  </option>
                  {EVENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} className="bg-slate-950">
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Feedback Banner */}
            {feedback && (
              <div
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                  feedback.type === 'success'
                    ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200'
                    : 'border-rose-800/70 bg-rose-950/30 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span>{feedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {listError && (
              <div className="flex items-center gap-2.5 rounded-xl border border-rose-800/70 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{listError}</span>
              </div>
            )}

            {/* Event Cards */}
            {loading ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-12 text-center font-mono text-xs text-slate-500 flex flex-col items-center gap-3">
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                <span>Scanning colony event registry...</span>
              </div>
            ) : events.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-12 text-center space-y-3">
                <CalendarDays className="w-8 h-8 text-slate-600 mx-auto" />
                <div className="text-sm text-slate-300 font-medium">
                  No events match this view
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {view === 'MINE'
                    ? 'You have not registered for any events yet. Browse Upcoming or Live events to join an operation.'
                    : 'Try switching view tabs, clearing your search query, or inspecting another date on the calendar.'}
                </p>
                {(search || category !== 'ALL' || view !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setCategory('ALL');
                      setView('ALL');
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-cyan-300"
                  >
                    SHOW ALL EVENTS
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {events.map((event) => {
                  const statusCfg = STATUS_STYLES[event.status] ?? STATUS_STYLES.UPCOMING;
                  const regStatus = event.myRegistration?.status ?? null;
                  const regCfg = regStatus ? REGISTRATION_BADGE[regStatus] : null;

                  const nowMs = Date.now();
                  const deadlineMs = event.registrationDeadline
                    ? new Date(event.registrationDeadline).getTime()
                    : null;
                  const deadlinePassed = deadlineMs !== null && deadlineMs <= nowMs;
                  const isFull =
                    event.maxParticipants !== null &&
                    event.registrationsCount >= event.maxParticipants;

                  const canRegister =
                    hasCitizen &&
                    (event.status === 'REGISTRATION_OPEN' || event.status === 'UPCOMING') &&
                    (!regStatus || regStatus === 'CANCELLED') &&
                    !deadlinePassed;

                  const canCancel =
                    hasCitizen &&
                    (regStatus === 'REGISTERED' || regStatus === 'WAITLISTED') &&
                    event.status !== 'COMPLETED' &&
                    event.status !== 'CANCELLED';

                  const totalObjectives = event.objectives.length;
                  const completedObjectives = event.objectives.filter((o) => o.isCompleted).length;
                  const avgProgress =
                    totalObjectives > 0
                      ? Math.round(
                          event.objectives.reduce((acc, o) => acc + o.progressPercent, 0) /
                            totalObjectives
                        )
                      : 0;

                  const capacityPercent =
                    event.maxParticipants && event.maxParticipants > 0
                      ? Math.min(
                          100,
                          Math.round((event.registrationsCount / event.maxParticipants) * 100)
                        )
                      : null;

                  const isActionLoading = actionEventId === event.id;

                  return (
                    <article
                      key={event.id}
                      className={`rounded-2xl border bg-slate-950/90 p-5 transition-all ${
                        event.status === 'LIVE'
                          ? 'border-emerald-700/70 shadow-[0_0_24px_rgba(16,185,129,0.08)]'
                          : event.isRegistered
                            ? 'border-cyan-800/70'
                            : 'border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {/* Top Badges Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full border font-mono text-[10px] tracking-wider ${
                              CATEGORY_STYLES[event.category]
                            }`}
                          >
                            {event.category}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[10px] font-bold tracking-wider ${statusCfg.badgeClass}`}
                          >
                            {event.status === 'LIVE' ? (
                              <Radio className="w-3 h-3 animate-pulse" />
                            ) : (
                              <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dotClass}`} />
                            )}
                            <span>{statusCfg.label}</span>
                          </span>

                          {regCfg && regStatus !== 'CANCELLED' && (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-mono text-[10px] font-bold tracking-wider ${regCfg.className}`}
                            >
                              <UserCheck className="w-3 h-3" />
                              <span>{regCfg.label}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span className="px-2 py-0.5 rounded-md border border-cyan-900/70 bg-cyan-950/40 text-cyan-300">
                            +{event.xpReward} XP
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-900/70 bg-amber-950/40 text-amber-300">
                            <Coins className="w-3 h-3" />
                            <span>+{event.ccReward} CC</span>
                          </span>
                        </div>
                      </div>

                      {/* Title & Description */}
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/events/${event.slug}`)}
                          className="text-left group"
                        >
                          <h2 className="font-chakra text-xl sm:text-2xl font-bold text-white group-hover:text-cyan-300 transition-colors">
                            {event.title}
                          </h2>
                        </button>
                        <p className="text-sm text-slate-400 mt-1.5 line-clamp-2">
                          {event.description}
                        </p>
                      </div>

                      {/* Schedule & Capacity Telemetry */}
                      <div className="grid sm:grid-cols-3 gap-3 mt-4 rounded-xl border border-slate-800/80 bg-slate-900/40 p-3 text-[11px] font-mono">
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-500 uppercase">Window (Local)</div>
                          <div className="text-slate-200 flex items-center gap-1.5">
                            <CalendarDays className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span>{formatLocalDateTime(event.startsAt)}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 pl-5">
                            to {formatLocalDateTime(event.endsAt)}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-500 uppercase">
                            Registration Deadline
                          </div>
                          <div className="text-slate-200 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>
                              {event.registrationDeadline
                                ? formatLocalDateTime(event.registrationDeadline)
                                : 'Open until start'}
                            </span>
                          </div>
                          {deadlinePassed && (
                            <div className="text-[10px] text-rose-400 pl-5">Deadline passed</div>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-500 uppercase">Participants</span>
                            {isFull && (
                              <span className="text-amber-300 font-bold">FULL · WAITLIST</span>
                            )}
                          </div>
                          <div className="text-slate-200 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>
                              {event.registrationsCount}
                              {event.maxParticipants !== null
                                ? ` / ${event.maxParticipants}`
                                : ' registered'}
                            </span>
                          </div>
                          {capacityPercent !== null && (
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full transition-all ${
                                  isFull ? 'bg-amber-400' : 'bg-cyan-400'
                                }`}
                                style={{ width: `${capacityPercent}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Objective Progress Summary Bars */}
                      {totalObjectives > 0 && (
                        <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-900/25 p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className="inline-flex items-center gap-1.5 text-slate-400 uppercase tracking-wider">
                              <Target className="w-3.5 h-3.5 text-cyan-400" />
                              <span>
                                Objectives ({completedObjectives}/{totalObjectives} complete)
                              </span>
                            </span>
                            <span className="text-cyan-300 font-bold">{avgProgress}% AVG</span>
                          </div>

                          <div className="space-y-2">
                            {event.objectives.slice(0, 3).map((obj) => (
                              <div key={obj.id} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="text-slate-300 truncate flex items-center gap-1.5">
                                    {obj.isCompleted && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                    )}
                                    <span className="truncate">{obj.title}</span>
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                    {obj.currentCount}/{obj.targetCount} ({obj.progressPercent}%)
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                                  <div
                                    className={`h-full transition-all ${
                                      obj.isCompleted ? 'bg-emerald-400' : 'bg-cyan-500'
                                    }`}
                                    style={{ width: `${obj.progressPercent}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                            {totalObjectives > 3 && (
                              <div className="text-[10px] font-mono text-slate-500">
                                +{totalObjectives - 3} more objective
                                {totalObjectives - 3 === 1 ? '' : 's'} inside event dossier
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Footer Actions */}
                      <div className="mt-4 pt-3.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-[11px] font-mono text-slate-500">
                          {event.hostCitizen ? (
                            <span>
                              Host:{' '}
                              <button
                                type="button"
                                onClick={() => navigate(`/citizen/${event.hostCitizen!.citizenId}`)}
                                className="text-slate-300 hover:text-cyan-300 underline decoration-slate-700"
                              >
                                {event.hostCitizen.displayName}
                              </button>
                            </span>
                          ) : (
                            <span>Colony Command Operation</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canRegister && (
                            <button
                              type="button"
                              disabled={isActionLoading}
                              onClick={() => void handleRegister(event)}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border font-mono text-xs font-bold transition-colors disabled:opacity-50 ${
                                isFull
                                  ? 'border-amber-600/80 bg-amber-950/50 hover:bg-amber-900/60 text-amber-200'
                                  : 'border-emerald-600/80 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200'
                              }`}
                            >
                              {isActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{isFull ? 'JOIN WAITLIST' : 'REGISTER'}</span>
                            </button>
                          )}

                          {canCancel && (
                            <button
                              type="button"
                              disabled={isActionLoading}
                              onClick={() => void handleCancelRegistration(event)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-mono text-xs transition-colors disabled:opacity-50"
                            >
                              {isActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>CANCEL REGISTRATION</span>
                            </button>
                          )}

                          {!isAuthenticated &&
                            (event.status === 'REGISTRATION_OPEN' ||
                              event.status === 'UPCOMING') &&
                            !deadlinePassed && (
                              <button
                                type="button"
                                onClick={() => navigate(loginUrl)}
                                className="px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-mono text-[11px] transition-colors"
                              >
                                SIGN IN TO REGISTER
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => navigate(`/events/${event.slug}`)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-cyan-600/80 bg-cyan-950/60 hover:bg-cyan-900/70 text-cyan-200 font-mono text-xs font-bold transition-colors"
                          >
                            {event.status === 'COMPLETED' ? (
                              <>
                                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                                <span>VIEW RESULTS</span>
                              </>
                            ) : (
                              <>
                                <span>ENTER EVENT</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Sidebar: Interactive Monthly + Weekly Calendar */}
          <aside className="rounded-2xl border border-slate-800 bg-slate-950/95 p-4 sm:p-5 space-y-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-400">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Mission Schedule</span>
                </div>
                <h2 className="font-chakra text-lg font-bold text-white">Event Calendar</h2>
              </div>

              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/80 p-0.5 font-mono text-[10px]">
                {(['MONTHLY', 'WEEKLY'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCalendarMode(mode)}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      calendarMode === mode
                        ? 'bg-cyan-950 text-cyan-200 border border-cyan-700/70 font-bold'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Period Navigation */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/40 px-2.5 py-2">
              <button
                type="button"
                onClick={() => moveCalendarPeriod(-1)}
                aria-label="Previous period"
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="text-center">
                <div className="font-chakra text-sm font-bold text-white">
                  {calendarGrid.title}
                </div>
                <div className="text-[9px] font-mono text-slate-500 flex items-center justify-center gap-1">
                  <Globe className="w-2.5 h-2.5" />
                  <span>{timezoneLabel}</span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={jumpToToday}
                  className="px-2 py-1 rounded-lg border border-slate-700 hover:border-cyan-700 text-[9px] font-mono text-slate-300 hover:text-cyan-200"
                >
                  TODAY
                </button>
                <button
                  type="button"
                  onClick={() => moveCalendarPeriod(1)}
                  aria-label="Next period"
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Calendar Grid */}
            {calendarMode === 'MONTHLY' ? (
              <div>
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono text-slate-500 mb-1.5">
                  {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {calendarGrid.days.map((day) => {
                    const key = toLocalDateKey(day);
                    const inActiveMonth = day.getMonth() === calendarGrid.activeMonth;
                    const dayEvents = eventsByDayKey.get(key) ?? [];
                    const isToday = key === todayKey;
                    const isSelected = key === selectedDateKey;

                    const hasLive = dayEvents.some((e) => e.status === 'LIVE');
                    const hasRegistered = dayEvents.some(
                      (e) =>
                        e.myRegistration?.status === 'REGISTERED' ||
                        e.myRegistration?.status === 'ATTENDED' ||
                        e.myRegistration?.status === 'WAITLISTED'
                    );
                    const hasOpenOrUpcoming = dayEvents.some(
                      (e) =>
                        e.status === 'REGISTRATION_OPEN' ||
                        e.status === 'UPCOMING' ||
                        e.status === 'SCHEDULED'
                    );
                    const hasCompleted = dayEvents.some((e) => e.status === 'COMPLETED');
                    const hasCancelled = dayEvents.some((e) => e.status === 'CANCELLED');

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedDateKey(key)}
                        className={`relative min-h-[48px] rounded-xl p-1 flex flex-col items-center justify-between border transition-all ${
                          isSelected
                            ? 'border-cyan-400 bg-cyan-950/60 ring-1 ring-cyan-400/50'
                            : hasLive
                              ? 'border-emerald-700/70 bg-emerald-950/30 hover:bg-emerald-950/50'
                              : dayEvents.length > 0
                                ? 'border-slate-700/90 bg-slate-900/70 hover:border-cyan-700/60'
                                : 'border-transparent hover:bg-slate-900/60'
                        } ${!inActiveMonth ? 'opacity-40' : ''}`}
                      >
                        <div className="w-full flex items-center justify-between px-0.5">
                          <span
                            className={`text-[11px] font-mono leading-none ${
                              isToday
                                ? 'text-cyan-300 font-bold underline'
                                : dayEvents.length > 0
                                  ? 'text-white font-semibold'
                                  : 'text-slate-400'
                            }`}
                          >
                            {day.getDate()}
                          </span>
                          {dayEvents.length > 1 && (
                            <span className="text-[8px] font-mono px-1 rounded bg-slate-800 text-cyan-300">
                              {dayEvents.length}
                            </span>
                          )}
                        </div>

                        {dayEvents.length > 0 && (
                          <div className="flex flex-wrap items-center justify-center gap-0.5 mt-1">
                            {hasLive && (
                              <span
                                title="Live event"
                                className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"
                              />
                            )}
                            {hasOpenOrUpcoming && (
                              <span
                                title="Upcoming / Registration open"
                                className="w-1.5 h-1.5 rounded-full bg-cyan-400"
                              />
                            )}
                            {hasCompleted && (
                              <span
                                title="Completed event"
                                className="w-1.5 h-1.5 rounded-full bg-amber-400"
                              />
                            )}
                            {hasCancelled && (
                              <span
                                title="Cancelled event"
                                className="w-1.5 h-1.5 rounded-full bg-rose-400"
                              />
                            )}
                            {hasRegistered && (
                              <span
                                title="You are registered"
                                className="w-1.5 h-1.5 rounded-full ring-1 ring-white bg-indigo-400"
                              />
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Weekly View */
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {calendarGrid.days.map((day) => {
                  const key = toLocalDateKey(day);
                  const dayEvents = eventsByDayKey.get(key) ?? [];
                  const isToday = key === todayKey;
                  const isSelected = key === selectedDateKey;

                  return (
                    <div
                      key={key}
                      className={`rounded-xl border p-2.5 transition-colors ${
                        isSelected
                          ? 'border-cyan-600/80 bg-cyan-950/20'
                          : 'border-slate-800/90 bg-slate-900/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDateKey(key)}
                        className="w-full flex items-center justify-between text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-slate-200">
                            {day.toLocaleDateString(undefined, {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                          {isToday && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-700/70 font-mono text-[8px] text-cyan-300">
                              TODAY
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">
                          {dayEvents.length} {dayEvents.length === 1 ? 'event' : 'events'}
                        </span>
                      </button>

                      {dayEvents.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {dayEvents.map((ev) => {
                            const st = STATUS_STYLES[ev.status] ?? STATUS_STYLES.UPCOMING;
                            const reg = ev.myRegistration?.status;
                            return (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => navigate(`/events/${ev.slug}`)}
                                className="w-full text-left rounded-lg border border-slate-800 bg-slate-950/90 hover:border-cyan-600/70 px-2.5 py-2 transition-colors flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${st.dotClass} ${
                                      ev.status === 'LIVE' ? 'animate-pulse' : ''
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-white truncate">
                                      {ev.title}
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-500">
                                      {formatLocalTime(ev.startsAt)} · {ev.status}
                                    </div>
                                  </div>
                                </div>
                                {reg && reg !== 'CANCELLED' && (
                                  <span
                                    className={`shrink-0 px-1.5 py-0.5 rounded border font-mono text-[8px] ${REGISTRATION_BADGE[reg].className}`}
                                  >
                                    {reg}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Status Color Legend */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 border-t border-slate-800/80 text-[9px] font-mono text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                LIVE
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                OPEN / UPCOMING
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                COMPLETED
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-rose-400" />
                CANCELLED
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full ring-1 ring-white bg-indigo-400" />
                REGISTERED
              </span>
            </div>

            {/* Selected Day Events Agenda (supports clicking ANY event on that day) */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                  {selectedDateObj.toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
                {calendarLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                ) : (
                  <span className="font-mono text-[10px] text-slate-500">
                    {selectedDayEvents.length}{' '}
                    {selectedDayEvents.length === 1 ? 'event' : 'events'}
                  </span>
                )}
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="text-xs text-slate-500 py-2">
                  No scheduled events on this local date.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {selectedDayEvents.map((ev) => {
                    const st = STATUS_STYLES[ev.status] ?? STATUS_STYLES.UPCOMING;
                    const reg = ev.myRegistration?.status;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => navigate(`/events/${ev.slug}`)}
                        className="w-full text-left rounded-xl border border-slate-800 bg-slate-950/90 hover:border-cyan-600/80 p-2.5 transition-colors group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[9px] ${st.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                            <span>{st.label}</span>
                          </span>
                          {reg && reg !== 'CANCELLED' && (
                            <span
                              className={`px-1.5 py-0.5 rounded border font-mono text-[9px] ${REGISTRATION_BADGE[reg].className}`}
                            >
                              {reg}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-bold text-white group-hover:text-cyan-300 mt-1.5 flex items-center justify-between gap-2">
                          <span className="truncate">{ev.title}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 shrink-0" />
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-1">
                          {ev.category} · {formatLocalTime(ev.startsAt)} –{' '}
                          {formatLocalTime(ev.endsAt)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};

export default EventsCenterPage;
