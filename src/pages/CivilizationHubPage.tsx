import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Award,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Globe2,
  Hammer,
  Layers,
  Megaphone,
  Pin,
  Radio,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { PresenceBadge } from '../components/ui/PresenceBadge';
import { useOptionalRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { DEPARTMENTS } from '../data/departments';
import { DISTRICTS } from '../data/districts';
import { isApiError } from '../lib/apiClient';
import { phase4Api } from '../lib/phase4Api';
import { phase6Api } from '../lib/phase6Api';
import type { ColonyProjectDTO } from '../types/phase4';
import type {
  AnnouncementDTO,
  CivilizationEventDTO,
  CivilizationHubDTO,
  OnlinePresenceResponseDTO,
  Phase6ActivityCategory,
  Phase6ActivityEventDTO,
  Phase6ActivityPaginationDTO,
  PublicPresenceCitizenDTO,
  SseConnectionState,
} from '../types/phase6';

interface HubRecentContributionDTO {
  id: string;
  amount: number;
  contributionType: string;
  createdAt: string;
  citizen: {
    citizenId: string;
    displayName: string;
    avatarUrl: string | null;
    department: string | null;
  };
  project: {
    projectCode: string;
    title: string;
  } | null;
  mission: {
    missionCode: string;
    title: string;
  } | null;
}

type CivilizationHubExtendedDTO = CivilizationHubDTO & {
  upcomingEventsCount?: number;
  completedEventsCount?: number;
  totalCollectiveContributions?: number;
  recentContributions?: HubRecentContributionDTO[];
};

const ACTIVITY_CATEGORIES: Array<{ id: Phase6ActivityCategory; label: string }> = [
  { id: 'ALL', label: 'ALL' },
  { id: 'MISSIONS', label: 'MISSIONS' },
  { id: 'RECRUITMENT', label: 'RECRUITMENT' },
  { id: 'CONTRIBUTIONS', label: 'CONTRIBUTIONS' },
  { id: 'PROJECTS', label: 'PROJECTS' },
  { id: 'ACHIEVEMENTS', label: 'ACHIEVEMENTS' },
  { id: 'EVENTS', label: 'EVENTS' },
];

const CATEGORY_EVENT_TYPES: Record<Exclude<Phase6ActivityCategory, 'ALL'>, string[]> = {
  MISSIONS: ['MISSION_ACCEPTED', 'MISSION_COMPLETED'],
  RECRUITMENT: [
    'REFERRAL_REGISTERED',
    'REFERRAL_QUALIFIED',
    'RECRUITMENT_MILESTONE',
    'RECRUITMENT_LEVEL_UP',
  ],
  CONTRIBUTIONS: ['PROJECT_CONTRIBUTION', 'EVENT_CONTRIBUTION'],
  PROJECTS: [
    'PROJECT_CONTRIBUTION',
    'PROJECT_COMPLETED',
    'DISTRICT_UPGRADED',
    'COLONY_STAGE_UPGRADED',
  ],
  ACHIEVEMENTS: ['ACHIEVEMENT_UNLOCKED'],
  EVENTS: [
    'EVENT_CREATED',
    'EVENT_STARTED',
    'EVENT_REGISTERED',
    'EVENT_CONTRIBUTION',
    'EVENT_OBJECTIVE_COMPLETED',
    'EVENT_COMPLETED',
    'ANNOUNCEMENT_PUBLISHED',
  ],
};

const EVENT_STATUS_STYLES: Record<string, string> = {
  LIVE: 'bg-emerald-950/80 border-emerald-600/70 text-emerald-300',
  REGISTRATION_OPEN: 'bg-cyan-950/80 border-cyan-700/70 text-cyan-300',
  UPCOMING: 'bg-indigo-950/80 border-indigo-700/70 text-indigo-300',
  SCHEDULED: 'bg-slate-900 border-slate-700 text-slate-300',
  COMPLETED: 'bg-slate-900 border-slate-700 text-slate-400',
  CANCELLED: 'bg-rose-950/70 border-rose-800/70 text-rose-300',
};

const ANNOUNCEMENT_CATEGORY_STYLES: Record<string, string> = {
  EMERGENCY: 'bg-rose-950/80 border-rose-700/70 text-rose-300',
  EVENT: 'bg-cyan-950/80 border-cyan-700/70 text-cyan-300',
  COLONY: 'bg-amber-950/80 border-amber-700/70 text-amber-300',
  SYSTEM: 'bg-indigo-950/80 border-indigo-700/70 text-indigo-300',
  GENERAL: 'bg-slate-900 border-slate-700 text-slate-300',
};

function formatLocalTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTelemetryBadge(state: SseConnectionState | undefined) {
  if (state === 'connected') {
    return {
      label: 'LIVE TELEMETRY',
      pill: 'bg-emerald-950/70 border-emerald-700/70 text-emerald-300',
      dot: 'bg-emerald-400',
      pulse: true,
    };
  }
  if (state === 'reconnecting') {
    return {
      label: 'RECONNECTING',
      pill: 'bg-amber-950/70 border-amber-700/70 text-amber-300',
      dot: 'bg-amber-400',
      pulse: true,
    };
  }
  return {
    label: 'OFFLINE',
    pill: 'bg-slate-900 border-slate-700 text-slate-400',
    dot: 'bg-slate-500',
    pulse: false,
  };
}

function getActivityDestination(item: Phase6ActivityEventDTO): {
  label: string;
  path: string;
} | null {
  if (item.civilizationEventId) {
    return { label: 'Open Event', path: `/events/${encodeURIComponent(item.civilizationEventId)}` };
  }
  if (item.mission) {
    return {
      label: `Mission ${item.mission.missionCode}`,
      path: `/missions?mission=${encodeURIComponent(item.mission.missionCode)}`,
    };
  }
  if (item.project) {
    return {
      label: `Project ${item.project.projectCode}`,
      path: item.districtId
        ? `/projects?district=${encodeURIComponent(item.districtId)}`
        : '/projects',
    };
  }
  if (item.department) {
    return { label: item.department.name, path: '/departments' };
  }
  return null;
}

function getActivityIcon(eventType: string): React.FC<{ className?: string }> {
  if (eventType.startsWith('MISSION')) return Target;
  if (eventType.startsWith('PROJECT') || eventType.startsWith('DISTRICT')) return Hammer;
  if (eventType.startsWith('EVENT')) return CalendarDays;
  if (eventType.startsWith('REFERRAL') || eventType.startsWith('RECRUITMENT')) return UserPlus;
  if (eventType === 'ACHIEVEMENT_UNLOCKED') return Award;
  if (eventType === 'ANNOUNCEMENT_PUBLISHED') return Megaphone;
  if (eventType === 'COLONY_STAGE_UPGRADED') return Rocket;
  return Activity;
}

const CitizenAvatar: React.FC<{
  avatarUrl?: string | null;
  suitColor?: string | null;
  displayName: string;
  size?: 'sm' | 'md';
}> = ({ avatarUrl, suitColor, displayName, size = 'md' }) => {
  const boxSize = size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';
  const dotSize = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        className={`${boxSize} rounded-xl object-cover border border-slate-700 shrink-0 bg-slate-900`}
      />
    );
  }

  return (
    <div
      className={`${boxSize} rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0`}
    >
      <div
        className={`${dotSize} rounded-full border-2 border-slate-300/80 flex items-center justify-center`}
        style={{ backgroundColor: suitColor || '#00f0ff' }}
      >
        <div className="w-2.5 h-2.5 rounded-full bg-amber-300/90" />
      </div>
    </div>
  );
};

const PresenceCitizenRow: React.FC<{
  citizen: PublicPresenceCitizenDTO;
  onSelect: (citizenId: string) => void;
}> = ({ citizen, onSelect }) => {
  const deptInfo = citizen.department
    ? DEPARTMENTS[citizen.department as keyof typeof DEPARTMENTS]
    : undefined;

  return (
    <button
      type="button"
      onClick={() => onSelect(citizen.citizenId)}
      className="w-full text-left rounded-xl border border-slate-800/90 bg-slate-900/50 hover:bg-slate-900 hover:border-cyan-700/60 p-2.5 transition-colors flex items-center justify-between gap-2.5 group"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <CitizenAvatar
          avatarUrl={citizen.avatarUrl}
          suitColor={citizen.suitColor}
          displayName={citizen.displayName}
          size="sm"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold text-white group-hover:text-cyan-300 transition-colors truncate">
              {citizen.displayName}
            </span>
            <span className="text-[10px] font-mono text-slate-500 shrink-0">
              @{citizen.username}
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-mono text-slate-400">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: deptInfo?.accentColor ?? '#38bdf8' }}
            />
            <span className="truncate">
              {citizen.departmentName ?? deptInfo?.name ?? citizen.department ?? 'Unassigned'}
            </span>
          </div>
        </div>
      </div>

      <PresenceBadge
        status={citizen.status}
        lastSeenAt={citizen.lastSeenAt}
        size="xs"
        className="shrink-0"
      />
    </button>
  );
};

export const CivilizationHubPage: React.FC = () => {
  const navigate = useNavigate();
  const realtime = useOptionalRealtime();

  const [hub, setHub] = useState<CivilizationHubExtendedDTO | null>(null);
  const [presence, setPresence] = useState<OnlinePresenceResponseDTO | null>(null);
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [announcements, setAnnouncements] = useState<AnnouncementDTO[]>([]);
  const [expandedAnnouncementIds, setExpandedAnnouncementIds] = useState<Record<string, boolean>>({});
  const [projects, setProjects] = useState<ColonyProjectDTO[]>([]);

  const [activityCategory, setActivityCategory] = useState<Phase6ActivityCategory>('ALL');
  const [activityItems, setActivityItems] = useState<Phase6ActivityEventDTO[]>([]);
  const [activityPagination, setActivityPagination] =
    useState<Phase6ActivityPaginationDTO | null>(null);
  const [fallbackContributions, setFallbackContributions] = useState<Phase6ActivityEventDTO[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [presenceLoading, setPresenceLoading] = useState(false);
  const [activityLoading, setActivityLoading] = useState(true);
  const [loadingMoreActivity, setLoadingMoreActivity] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const activityCategoryRef = useRef(activityCategory);
  activityCategoryRef.current = activityCategory;

  const loadHub = useCallback(async () => {
    const data = (await phase6Api.getCivilizationHub()) as CivilizationHubExtendedDTO;
    setHub(data);
    setLastSyncedAt(new Date().toISOString());
    if (!data.recentContributions) {
      const contribFeed = await phase6Api
        .getActivity({ category: 'CONTRIBUTIONS', limit: 5 })
        .catch(() => null);
      if (contribFeed) {
        setFallbackContributions(contribFeed.events);
      }
    }
  }, []);

  const loadPresence = useCallback(
    async (department = deptFilter, silent = false) => {
      if (!silent) setPresenceLoading(true);
      try {
        const res = await phase6Api.getOnlinePresence({
          department: department !== 'ALL' ? department : undefined,
          limit: 24,
        });
        setPresence(res);
      } finally {
        if (!silent) setPresenceLoading(false);
      }
    },
    [deptFilter]
  );

  const loadAnnouncements = useCallback(async () => {
    const res = await phase6Api.listAnnouncements({ limit: 5 });
    setAnnouncements(res.announcements);
  }, []);

  const loadProjects = useCallback(async () => {
    const res = await phase4Api.listProjects({ status: 'ACTIVE' });
    setProjects(res.projects.slice(0, 4));
  }, []);

  const loadActivity = useCallback(
    async (category: Phase6ActivityCategory, cursor?: string | null) => {
      const isLoadMore = Boolean(cursor);
      if (isLoadMore) {
        setLoadingMoreActivity(true);
      } else {
        setActivityLoading(true);
      }

      try {
        const res = await phase6Api.getActivity({
          category,
          limit: 12,
          cursor: cursor ?? undefined,
        });
        setActivityPagination(res.pagination);
        if (isLoadMore) {
          setActivityItems((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const appended = res.events.filter((item) => !seen.has(item.id));
            return [...prev, ...appended];
          });
        } else {
          setActivityItems(res.events);
        }
      } finally {
        if (isLoadMore) {
          setLoadingMoreActivity(false);
        } else {
          setActivityLoading(false);
        }
      }
    },
    []
  );

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) {
        setRefreshing(true);
      }
      setError(null);
      try {
        await Promise.all([
          loadHub(),
          loadPresence(deptFilter, silent),
          loadAnnouncements(),
          loadProjects(),
        ]);
      } catch (err) {
        setError(isApiError(err) ? err.message : 'Unable to synchronize Civilization Hub telemetry.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [deptFilter, loadAnnouncements, loadHub, loadPresence, loadProjects]
  );

  useEffect(() => {
    void loadAll(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadPresence(deptFilter, false);
  }, [deptFilter, loadPresence]);

  useEffect(() => {
    void loadActivity(activityCategory, null);
  }, [activityCategory, loadActivity]);

  // Live SSE subscriptions
  useRealtimeEvent('presence_update', () => {
    void loadPresence(deptFilter, true);
    void loadHub();
  });

  useRealtimeEvent('announcement', () => {
    void loadAnnouncements();
  });

  useRealtimeEvent('activity_feed', (incoming) => {
    const activeCat = activityCategoryRef.current;
    const matchesCategory =
      activeCat === 'ALL' || CATEGORY_EVENT_TYPES[activeCat].includes(incoming.eventType);

    if (matchesCategory) {
      setActivityItems((prev) => {
        if (prev.some((item) => item.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
      setActivityPagination((prev) =>
        prev ? { ...prev, total: prev.total + 1 } : prev
      );
    }

    if (CATEGORY_EVENT_TYPES.CONTRIBUTIONS.includes(incoming.eventType)) {
      setFallbackContributions((prev) => {
        if (prev.some((item) => item.id === incoming.id)) return prev;
        return [incoming, ...prev].slice(0, 5);
      });
    }

    void loadHub();
  });

  useRealtimeEvent('objective_progress', (payload) => {
    const patchEvents = (events: CivilizationEventDTO[]): CivilizationEventDTO[] =>
      events.map((ev) =>
        ev.id !== payload.eventId
          ? ev
          : {
              ...ev,
              objectives: ev.objectives.map((obj) =>
                obj.id === payload.objectiveId
                  ? {
                      ...obj,
                      currentCount: payload.currentCount,
                      targetCount: payload.targetCount,
                      progressPercent: payload.progressPercent,
                      isCompleted: payload.isCompleted,
                    }
                  : obj
              ),
            }
      );

    setHub((prev) =>
      prev
        ? {
            ...prev,
            liveEvents: patchEvents(prev.liveEvents),
            upcomingEvents: patchEvents(prev.upcomingEvents),
          }
        : prev
    );
    void loadHub();
  });

  useRealtimeEvent('event_started', () => {
    void loadHub();
  });

  useRealtimeEvent('event_completed', () => {
    void loadHub();
  });

  useRealtimeEvent('project_progress', (payload) => {
    setProjects((prev) =>
      prev.map((proj) =>
        proj.id === payload.projectId
          ? {
              ...proj,
              currentContribution: payload.currentProgress,
              requiredContribution: payload.targetProgress,
              remainingContribution: Math.max(0, payload.targetProgress - payload.currentProgress),
              progressPercent: payload.percentage,
            }
          : proj
      )
    );
    void loadProjects();
    void loadHub();
  });

  useRealtimeEvent('project_milestone', (payload) => {
    setProjects((prev) =>
      prev.map((proj) =>
        proj.id === payload.projectId
          ? {
              ...proj,
              currentContribution: payload.currentProgress,
              requiredContribution: payload.targetProgress,
              remainingContribution: Math.max(0, payload.targetProgress - payload.currentProgress),
              progressPercent: payload.percentage,
            }
          : proj
      )
    );
    void loadProjects();
    void loadHub();
  });

  const telemetryBadge = getTelemetryBadge(realtime?.connectionState);

  const combinedEvents = useMemo(() => {
    if (!hub) return [];
    const seen = new Set<string>();
    const list: CivilizationEventDTO[] = [];
    for (const ev of [...hub.liveEvents, ...hub.upcomingEvents]) {
      if (!seen.has(ev.id)) {
        seen.add(ev.id);
        list.push(ev);
      }
    }
    return list;
  }, [hub]);

  const kpiCards = useMemo(() => {
    if (!hub) return [];
    const onlineCount = realtime?.onlineCount ?? hub.onlineCitizens;
    const upcomingCount = hub.upcomingEventsCount ?? hub.upcomingEvents.length;
    const completedCount = hub.completedEventsCount ?? 0;
    const collectiveContributions =
      hub.totalCollectiveContributions ?? hub.civilizationProgress?.totalContribution ?? 0;

    return [
      {
        label: 'REGISTERED CITIZENS',
        sublabel: 'Total Colony Roster',
        value: hub.totalCitizens.toLocaleString(),
        icon: Users,
        accent: 'text-cyan-400',
        border: 'border-slate-800 hover:border-cyan-800/70',
        path: '/citizens',
      },
      {
        label: 'CURRENTLY ONLINE',
        sublabel: 'Live Active Sessions',
        value: onlineCount.toLocaleString(),
        icon: Radio,
        accent: 'text-emerald-400',
        border: 'border-emerald-900/60 hover:border-emerald-700/70',
        livePulse: true,
        path: null,
      },
      {
        label: 'ACTIVE TODAY',
        sublabel: '24h Citizen Activity',
        value: hub.activeTodayCitizens.toLocaleString(),
        icon: Activity,
        accent: 'text-sky-400',
        border: 'border-slate-800 hover:border-sky-800/70',
        path: '/activity',
      },
      {
        label: 'ACTIVE MISSIONS',
        sublabel: 'Open Operations',
        value: hub.activeMissions.toLocaleString(),
        icon: Target,
        accent: 'text-amber-400',
        border: 'border-slate-800 hover:border-amber-800/70',
        path: '/missions',
      },
      {
        label: 'ONGOING PROJECTS',
        sublabel: 'Colony Infrastructure',
        value: hub.ongoingProjects.toLocaleString(),
        icon: Building2,
        accent: 'text-orange-400',
        border: 'border-slate-800 hover:border-orange-800/70',
        path: '/projects',
      },
      {
        label: 'UPCOMING EVENTS',
        sublabel: `${hub.liveEvents.length} Live Now`,
        value: upcomingCount.toLocaleString(),
        icon: CalendarDays,
        accent: 'text-indigo-400',
        border: 'border-slate-800 hover:border-indigo-800/70',
        path: '/events',
      },
      {
        label: 'COMPLETED EVENTS',
        sublabel: 'Archived Operations',
        value: completedCount.toLocaleString(),
        icon: CheckCircle2,
        accent: 'text-teal-400',
        border: 'border-slate-800 hover:border-teal-800/70',
        path: '/events',
      },
      {
        label: 'COLLECTIVE CONTRIBUTIONS',
        sublabel: 'Verified Colony Output',
        value: collectiveContributions.toLocaleString(),
        icon: Trophy,
        accent: 'text-yellow-400',
        border: 'border-slate-800 hover:border-yellow-800/70',
        path: '/leaderboard',
      },
    ];
  }, [hub, realtime?.onlineCount]);

  const deptCounts = presence?.byDepartment ?? realtime?.departmentOnlineCounts ?? {};

  const toggleAnnouncement = (id: string) => {
    setExpandedAnnouncementIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 6 // CIVILIZATION HUB" />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-7">
        {/* 1. Live Telemetry Header */}
        <section className="rounded-2xl sm:rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-950 via-[#080d14] to-cyan-950/20 p-4 sm:p-7 shadow-2xl">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[11px] font-mono uppercase tracking-[0.24em] text-cyan-400">
                  Lunar Command / Live Civilization
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold tracking-wider ${telemetryBadge.pill}`}
                >
                  <span className="relative inline-flex w-2 h-2 shrink-0">
                    {telemetryBadge.pulse && (
                      <span
                        className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${telemetryBadge.dot}`}
                      />
                    )}
                    <span className={`relative inline-flex w-2 h-2 rounded-full ${telemetryBadge.dot}`} />
                  </span>
                  {telemetryBadge.label}
                </span>
                {lastSyncedAt && (
                  <span className="text-[10px] font-mono text-slate-500">
                    Synced {new Date(lastSyncedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>

              <h1 className="font-chakra text-3xl sm:text-5xl font-bold text-white tracking-tight break-words">
                Civilization Command Hub
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
                Real-time telemetry across colony presence, collective infrastructure expansion,
                active events, and live citizen operations.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/world')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold tracking-wider transition-colors shadow-lg shadow-cyan-500/20"
              >
                <Compass className="w-4 h-4" />
                ENTER 3D MOON WORLD
              </button>
              <button
                type="button"
                onClick={() => navigate('/events')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-cyan-700/70 bg-cyan-950/40 hover:bg-cyan-950/70 text-cyan-200 font-mono text-xs transition-colors"
              >
                <CalendarDays className="w-4 h-4" />
                EVENTS CENTER
              </button>
              <button
                type="button"
                onClick={() => navigate('/missions')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 text-slate-200 font-mono text-xs transition-colors"
              >
                <Target className="w-4 h-4 text-amber-400" />
                MISSIONS
              </button>
              <button
                type="button"
                onClick={() => navigate('/projects')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 text-slate-200 font-mono text-xs transition-colors"
              >
                <Hammer className="w-4 h-4 text-orange-400" />
                EXPANSION
              </button>
              <button
                type="button"
                onClick={() => void loadAll(false)}
                disabled={refreshing}
                title="Refresh Telemetry"
                className="p-2.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-rose-800/70 bg-rose-950/40 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs font-mono text-rose-200">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAll(false)}
              className="px-3 py-1.5 rounded-lg bg-rose-900/70 hover:bg-rose-800 text-xs font-mono text-white shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {loading && !hub ? (
          <div className="border border-slate-800 rounded-2xl bg-slate-950/70 p-14 text-center font-mono text-xs text-slate-400">
            Synchronizing live civilization telemetry...
          </div>
        ) : null}

        {hub && (
          <>
            {/* 2. Live Civilization Overview KPI Grid */}
            <section className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
              {kpiCards.map((card) => {
                const Icon = card.icon;
                const inner = (
                  <>
                    <div className="flex items-center justify-between mb-3">
                      <Icon className={`w-4 h-4 ${card.accent}`} />
                      {card.livePulse ? (
                        <span className="inline-flex items-center gap-1 text-[9px] font-mono text-emerald-300 px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-800/70">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                          LIVE
                        </span>
                      ) : card.path ? (
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-cyan-400 transition-colors" />
                      ) : null}
                    </div>
                    <div className="text-2xl sm:text-3xl font-chakra font-bold text-white">
                      {card.value}
                    </div>
                    <div className="text-[10px] font-mono font-bold tracking-wider text-slate-300 mt-1">
                      {card.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                      {card.sublabel}
                    </div>
                  </>
                );

                if (card.path) {
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={() => navigate(card.path!)}
                      className={`group text-left rounded-2xl border bg-slate-950/85 p-4 transition-colors ${card.border}`}
                    >
                      {inner}
                    </button>
                  );
                }

                return (
                  <div
                    key={card.label}
                    className={`rounded-2xl border bg-slate-950/85 p-4 ${card.border}`}
                  >
                    {inner}
                  </div>
                );
              })}
            </section>

            {/* Civilization Progression Stage Banner */}
            {hub.civilizationProgress ? (
              <section className="rounded-2xl border border-cyan-900/60 bg-gradient-to-r from-cyan-950/35 via-slate-950 to-slate-950 p-5 sm:p-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300">
                      <Globe2 className="w-3.5 h-3.5" />
                      <span>CIVILIZATION STAGE {hub.civilizationProgress.stage}</span>
                    </div>
                    <h2 className="font-chakra text-2xl font-bold text-white mt-1">
                      {hub.civilizationProgress.stageName}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
                    <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <div className="text-[10px] text-slate-500">DEVELOPMENT SCORE</div>
                      <div className="text-base font-bold text-cyan-300">
                        {hub.civilizationProgress.developmentScore}%
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <div className="text-[10px] text-slate-500">COMPLETED PROJECTS</div>
                      <div className="text-base font-bold text-white">
                        {hub.civilizationProgress.completedProjects}
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <div className="text-[10px] text-slate-500">COMPLETED MISSIONS</div>
                      <div className="text-base font-bold text-white">
                        {hub.civilizationProgress.completedMissions}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/projects')}
                      className="px-3.5 py-2.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/80 border border-cyan-700/70 text-cyan-200 inline-flex items-center gap-1.5"
                    >
                      <span>Expansion Index</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="h-2.5 mt-4 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(0, hub.civilizationProgress.developmentScore))}%`,
                    }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    {hub.civilizationProgress.totalContribution.toLocaleString()} cumulative colony
                    contribution points recorded
                  </span>
                  <span>
                    Updated {formatLocalTimestamp(hub.civilizationProgress.updatedAt)}
                  </span>
                </div>
              </section>
            ) : (
              <section className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Globe2 className="w-5 h-5 text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-chakra text-base font-bold text-white">
                      Civilization Progression Index
                    </div>
                    <div className="text-xs font-mono text-slate-400">
                      Awaiting initial civilization milestone record from colony operations.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-slate-200 shrink-0"
                >
                  Open Expansion
                </button>
              </section>
            )}

            {/* Main Two-Column Telemetry Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Primary Column (8/12) */}
              <div className="lg:col-span-8 space-y-6">
                {/* 5A. Live & Upcoming Events */}
                <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400">
                        Colony Operations Calendar
                      </div>
                      <h2 className="font-chakra text-xl font-bold text-white">
                        Live & Upcoming Events
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/events')}
                      className="text-xs font-mono text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                    >
                      All Events <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {combinedEvents.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs font-mono text-slate-500">
                      No active or upcoming civilization events scheduled.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {combinedEvents.slice(0, 6).map((event) => {
                        const statusStyle =
                          EVENT_STATUS_STYLES[event.status] ??
                          'bg-slate-900 border-slate-700 text-slate-300';
                        const isLive = event.status === 'LIVE';
                        return (
                          <button
                            key={event.id}
                            type="button"
                            onClick={() => navigate(`/events/${event.slug}`)}
                            className={`text-left rounded-2xl border p-4 transition-colors flex flex-col justify-between gap-3 ${
                              isLive
                                ? 'border-emerald-800/70 bg-emerald-950/15 hover:border-emerald-600/80'
                                : 'border-slate-800 bg-slate-900/50 hover:border-cyan-700/70'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                  {event.category}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {event.isRegistered && event.myRegistration && (
                                    <span className="text-[9px] font-mono px-2 py-0.5 rounded border border-cyan-800/70 bg-cyan-950/70 text-cyan-300">
                                      {event.myRegistration.status}
                                    </span>
                                  )}
                                  <span
                                    className={`inline-flex items-center gap-1.5 text-[9px] font-mono font-bold px-2 py-0.5 rounded border ${statusStyle}`}
                                  >
                                    {isLive && (
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                                    )}
                                    {event.status}
                                  </span>
                                </div>
                              </div>

                              <div className="font-chakra text-base font-bold text-white leading-snug">
                                {event.title}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-400">
                                <span>{formatLocalTimestamp(event.startsAt)}</span>
                                <span>
                                  {event.registrationsCount}
                                  {event.maxParticipants ? ` / ${event.maxParticipants}` : ''} registered
                                </span>
                              </div>
                            </div>

                            {event.objectives.length > 0 && (
                              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                                {event.objectives.slice(0, 2).map((obj) => (
                                  <div key={obj.id} className="space-y-1">
                                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                                      <span className="text-slate-300 truncate">{obj.title}</span>
                                      <span className="text-cyan-300 shrink-0">
                                        {obj.currentCount}/{obj.targetCount} ({obj.progressPercent}%)
                                      </span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                                      <div
                                        className={`h-full transition-all duration-300 ${
                                          obj.isCompleted ? 'bg-emerald-400' : 'bg-cyan-500'
                                        }`}
                                        style={{
                                          width: `${Math.min(100, Math.max(0, obj.progressPercent))}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 5B. Ongoing Colony Projects Snapshot */}
                <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-orange-400">
                        Colony Infrastructure Buildout
                      </div>
                      <h2 className="font-chakra text-xl font-bold text-white">
                        Ongoing Colony Projects
                      </h2>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono">
                      <button
                        type="button"
                        onClick={() => navigate('/world')}
                        className="text-slate-400 hover:text-cyan-300 inline-flex items-center gap-1"
                      >
                        3D Surface <Compass className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/projects')}
                        className="text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                      >
                        All Projects <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {projects.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs font-mono text-slate-500">
                      No active colony expansion projects right now.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {projects.map((project) => {
                        const district = DISTRICTS[project.districtId];
                        return (
                          <div
                            key={project.id}
                            className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
                                    {project.projectCode}
                                  </span>
                                  <span
                                    className="text-[10px] font-mono px-2 py-0.5 rounded border font-bold"
                                    style={{
                                      borderColor: `${district?.color ?? '#38bdf8'}55`,
                                      color: district?.accentColor ?? '#38bdf8',
                                      backgroundColor: `${district?.color ?? '#38bdf8'}15`,
                                    }}
                                  >
                                    {project.districtId}
                                  </span>
                                </div>
                                <h3 className="font-chakra text-base font-bold text-white truncate">
                                  {project.title}
                                </h3>
                              </div>
                              <span className="text-xs font-mono font-bold text-cyan-300 shrink-0">
                                {project.progressPercent}%
                              </span>
                            </div>

                            <div className="space-y-1.5">
                              <div className="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-orange-500 to-cyan-400 transition-all duration-300"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, project.progressPercent))}%`,
                                  }}
                                />
                              </div>
                              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                                <span>
                                  {project.currentContribution.toLocaleString()} /{' '}
                                  {project.requiredContribution.toLocaleString()} pts
                                </span>
                                <span>{project.participantCount} contributors</span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-[11px] font-mono">
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(`/world?district=${encodeURIComponent(project.districtId)}`)
                                }
                                className="text-slate-400 hover:text-cyan-300 inline-flex items-center gap-1"
                              >
                                <Compass className="w-3 h-3" /> Inspect {project.districtId}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(`/projects?district=${encodeURIComponent(project.districtId)}`)
                                }
                                className="text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                              >
                                Contribute <ArrowUpRight className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 6. Live Civilization Activity Feed */}
                <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400">
                        Live Colony Event Stream
                      </div>
                      <h2 className="font-chakra text-xl font-bold text-white">
                        Civilization Activity Feed
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/activity')}
                      className="text-xs font-mono text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 self-start sm:self-auto"
                    >
                      Full Stream <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Category Filter Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {ACTIVITY_CATEGORIES.map((cat) => {
                      const active = activityCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActivityCategory(cat.id)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold tracking-wider border transition-colors ${
                            active
                              ? 'bg-cyan-950/90 border-cyan-600/80 text-cyan-200'
                              : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  {activityLoading && activityItems.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-10 text-center text-xs font-mono text-slate-500">
                      Loading live activity stream...
                    </div>
                  ) : activityItems.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-10 text-center text-xs font-mono text-slate-500">
                      No activity recorded for {activityCategory} yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activityItems.map((item) => {
                        const Icon = getActivityIcon(item.eventType);
                        const destination = getActivityDestination(item);
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-slate-800/90 bg-slate-900/45 p-3.5 flex items-start justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 text-cyan-400 mt-0.5">
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-300 font-semibold">
                                    {item.eventType}
                                  </span>
                                  {item.districtId && (
                                    <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
                                      {item.districtId}
                                    </span>
                                  )}
                                  {item.department && (
                                    <span
                                      className="px-2 py-0.5 rounded border text-[10px]"
                                      style={{
                                        borderColor: `${item.department.accentColor}55`,
                                        color: item.department.accentColor,
                                        backgroundColor: `${item.department.accentColor}12`,
                                      }}
                                    >
                                      {item.department.name}
                                    </span>
                                  )}
                                </div>

                                <div className="text-sm font-semibold text-white">
                                  {item.title}
                                </div>
                                {item.description && (
                                  <p className="text-xs text-slate-400 leading-relaxed">
                                    {item.description}
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono">
                                  {item.citizen && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(`/citizen/${encodeURIComponent(item.citizen!.citizenId)}`)
                                      }
                                      className="inline-flex items-center gap-1.5 text-cyan-300 hover:text-cyan-200"
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: item.citizen.suitColor || '#22d3ee' }}
                                      />
                                      <span>{item.citizen.displayName}</span>
                                      <span className="text-slate-500">({item.citizen.citizenId})</span>
                                    </button>
                                  )}
                                  {destination && (
                                    <button
                                      type="button"
                                      onClick={() => navigate(destination.path)}
                                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white underline decoration-slate-700 underline-offset-2"
                                    >
                                      <span>{destination.label}</span>
                                      <ArrowUpRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="text-[10px] font-mono text-slate-500 shrink-0 text-right">
                              {formatLocalTimestamp(item.createdAt)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {activityPagination && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                      <span className="text-[11px] font-mono text-slate-500">
                        Showing {activityItems.length} of {activityPagination.total.toLocaleString()} events
                      </span>
                      {activityPagination.nextCursor && (
                        <button
                          type="button"
                          disabled={loadingMoreActivity}
                          onClick={() =>
                            void loadActivity(activityCategory, activityPagination.nextCursor)
                          }
                          className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-cyan-200 disabled:opacity-50 transition-colors"
                        >
                          {loadingMoreActivity ? 'Loading more...' : 'Load More Activity'}
                        </button>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* Telemetry Sidebar (4/12) */}
              <div className="lg:col-span-4 space-y-6">
                {/* 3. Live Online Citizens Panel */}
                <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-400">
                        Real-Time Presence
                      </div>
                      <h2 className="font-chakra text-xl font-bold text-white">
                        Live Online Citizens
                      </h2>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-950/70 border border-emerald-700/60 text-emerald-300 text-xs font-mono font-bold">
                      {presence?.onlineCount ?? realtime?.onlineCount ?? hub.onlineCitizens} online
                    </span>
                  </div>

                  {/* Department Filter Selector */}
                  <div className="flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <select
                      aria-label="Filter online citizens by department"
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-700"
                    >
                      <option value="ALL">
                        All Departments ({presence?.onlineCount ?? realtime?.onlineCount ?? 0} online)
                      </option>
                      {Object.values(DEPARTMENTS).map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name} ({deptCounts[dept.id] ?? 0} online)
                        </option>
                      ))}
                    </select>
                  </div>

                  {presenceLoading && !presence ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-center text-xs font-mono text-slate-500">
                      Scanning citizen beacons...
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Online Now */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-emerald-300">
                          <span>Online Now</span>
                          <span>{presence?.onlineCitizens.length ?? 0}</span>
                        </div>
                        {presence && presence.onlineCitizens.length > 0 ? (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {presence.onlineCitizens.map((c) => (
                              <PresenceCitizenRow
                                key={c.citizenId}
                                citizen={c}
                                onSelect={(id) => navigate(`/citizen/${encodeURIComponent(id)}`)}
                              />
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-xl border border-slate-800/80 bg-slate-900/30 p-3 text-[11px] font-mono text-slate-500">
                            No citizens currently connected in this filter.
                          </div>
                        )}
                      </div>

                      {/* Recently Active */}
                      <div className="space-y-2 pt-3 border-t border-slate-800/80">
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-amber-300">
                          <span>Recently Active (24h)</span>
                          <span>{presence?.recentlyActiveCitizens.length ?? 0}</span>
                        </div>
                        {presence && presence.recentlyActiveCitizens.length > 0 ? (
                          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                            {presence.recentlyActiveCitizens.map((c) => (
                              <PresenceCitizenRow
                                key={c.citizenId}
                                citizen={c}
                                onSelect={(id) => navigate(`/citizen/${encodeURIComponent(id)}`)}
                              />
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-xl border border-slate-800/80 bg-slate-900/30 p-3 text-[11px] font-mono text-slate-500">
                            No recently active citizens recorded.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                {/* 4. Civilization Announcements Panel */}
                <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400">
                        Command Broadcasts
                      </div>
                      <h2 className="font-chakra text-xl font-bold text-white">
                        Announcements
                      </h2>
                    </div>
                    <Megaphone className="w-4 h-4 text-amber-400" />
                  </div>

                  {announcements.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-center text-xs font-mono text-slate-500">
                      No active colony announcements.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {announcements.map((ann) => {
                        const isExpanded = Boolean(expandedAnnouncementIds[ann.id]);
                        const catStyle =
                          ANNOUNCEMENT_CATEGORY_STYLES[ann.category.toUpperCase()] ??
                          ANNOUNCEMENT_CATEGORY_STYLES.GENERAL;
                        const isLong = ann.body.length > 140;

                        return (
                          <div
                            key={ann.id}
                            className={`rounded-xl border p-3.5 space-y-2 ${
                              ann.isPinned
                                ? 'border-amber-700/70 bg-amber-950/15'
                                : 'border-slate-800 bg-slate-900/45'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5">
                                {ann.isPinned && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-700/70 text-amber-300 text-[9px] font-mono font-bold">
                                    <Pin className="w-2.5 h-2.5" /> PINNED
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded border text-[9px] font-mono font-bold ${catStyle}`}
                                >
                                  {ann.category}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-slate-500">
                                {formatLocalTimestamp(ann.publishedAt ?? ann.createdAt)}
                              </span>
                            </div>

                            <h3 className="text-sm font-bold text-white leading-snug">
                              {ann.title}
                            </h3>

                            <p
                              className={`text-xs text-slate-300 leading-relaxed whitespace-pre-line ${
                                !isExpanded && isLong ? 'line-clamp-3' : ''
                              }`}
                            >
                              {ann.body}
                            </p>

                            <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-slate-500">
                              <span>
                                {ann.author ? `By ${ann.author.displayName}` : 'Colony Command'}
                              </span>
                              {isLong && (
                                <button
                                  type="button"
                                  onClick={() => toggleAnnouncement(ann.id)}
                                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
                                >
                                  {isExpanded ? (
                                    <>
                                      Collapse <ChevronUp className="w-3 h-3" />
                                    </>
                                  ) : (
                                    <>
                                      Read Full <ChevronDown className="w-3 h-3" />
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 5C. Recent Contributions */}
                <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-yellow-400">
                        Verified Output
                      </div>
                      <h2 className="font-chakra text-xl font-bold text-white">
                        Recent Contributions
                      </h2>
                    </div>
                    <Coins className="w-4 h-4 text-yellow-400" />
                  </div>

                  {hub.recentContributions && hub.recentContributions.length > 0 ? (
                    <div className="space-y-2.5">
                      {hub.recentContributions.map((contrib) => (
                        <div
                          key={contrib.id}
                          className="rounded-xl border border-slate-800 bg-slate-900/45 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/citizen/${encodeURIComponent(contrib.citizen.citizenId)}`
                                )
                              }
                              className="flex items-center gap-2 min-w-0 text-left group"
                            >
                              <CitizenAvatar
                                avatarUrl={contrib.citizen.avatarUrl}
                                displayName={contrib.citizen.displayName}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white group-hover:text-cyan-300 truncate">
                                  {contrib.citizen.displayName}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500 truncate">
                                  {contrib.citizen.department ?? contrib.citizen.citizenId}
                                </div>
                              </div>
                            </button>
                            <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 text-[10px] font-mono font-bold shrink-0">
                              +{contrib.amount.toLocaleString()}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                            <span className="truncate">
                              {contrib.project
                                ? `${contrib.project.projectCode} · ${contrib.project.title}`
                                : contrib.mission
                                  ? `${contrib.mission.missionCode} · ${contrib.mission.title}`
                                  : contrib.contributionType}
                            </span>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {formatLocalTimestamp(contrib.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : fallbackContributions.length > 0 ? (
                    <div className="space-y-2.5">
                      {fallbackContributions.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-slate-800 bg-slate-900/45 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white truncate">
                              {item.title}
                            </span>
                            <Sparkles className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                            {item.citizen ? (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/citizen/${encodeURIComponent(item.citizen!.citizenId)}`
                                  )
                                }
                                className="text-cyan-300 hover:text-cyan-200 truncate"
                              >
                                {item.citizen.displayName}
                              </button>
                            ) : (
                              <span>Colony Contributor</span>
                            )}
                            <span className="text-slate-500 shrink-0">
                              {formatLocalTimestamp(item.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-center text-xs font-mono text-slate-500">
                      No verified contributions recorded yet.
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default CivilizationHubPage;
