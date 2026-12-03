import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Building2,
  Calendar,
  Compass,
  Flame,
  Hammer,
  Megaphone,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  UserPlus,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { useOptionalRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { DISTRICTS } from '../data/districts';
import { phase4Api } from '../lib/phase4Api';
import { phase6Api } from '../lib/phase6Api';
import type {
  Phase6ActivityCategory,
  Phase6ActivityEventDTO,
} from '../types/phase6';

const CATEGORY_TABS: Array<{ id: Phase6ActivityCategory; label: string }> = [
  { id: 'ALL', label: 'ALL' },
  { id: 'EVENTS', label: 'EVENTS' },
  { id: 'MISSIONS', label: 'MISSIONS' },
  { id: 'PROJECTS', label: 'PROJECTS' },
  { id: 'CONTRIBUTIONS', label: 'CONTRIBUTIONS' },
  { id: 'RECRUITMENT', label: 'RECRUITMENT' },
  { id: 'ACHIEVEMENTS', label: 'ACHIEVEMENTS' },
];

const EVENT_TYPE_MATCHES_CATEGORY: Record<
  Exclude<Phase6ActivityCategory, 'ALL'>,
  Set<string>
> = {
  MISSIONS: new Set(['MISSION_ACCEPTED', 'MISSION_COMPLETED']),
  RECRUITMENT: new Set([
    'REFERRAL_REGISTERED',
    'REFERRAL_QUALIFIED',
    'RECRUITMENT_MILESTONE',
    'RECRUITMENT_LEVEL_UP',
  ]),
  CONTRIBUTIONS: new Set(['PROJECT_CONTRIBUTION', 'EVENT_CONTRIBUTION']),
  PROJECTS: new Set([
    'PROJECT_CONTRIBUTION',
    'PROJECT_COMPLETED',
    'DISTRICT_UPGRADED',
    'COLONY_STAGE_UPGRADED',
  ]),
  ACHIEVEMENTS: new Set(['ACHIEVEMENT_UNLOCKED']),
  EVENTS: new Set([
    'EVENT_CREATED',
    'EVENT_STARTED',
    'EVENT_REGISTERED',
    'EVENT_CONTRIBUTION',
    'EVENT_OBJECTIVE_COMPLETED',
    'EVENT_COMPLETED',
    'ANNOUNCEMENT_PUBLISHED',
  ]),
};

const EVENT_ICONS: Record<string, React.FC<{ className?: string }>> = {
  CITIZEN_JOINED: UserPlus,
  MISSION_ACCEPTED: Target,
  MISSION_COMPLETED: ShieldCheck,
  PROJECT_CONTRIBUTION: Hammer,
  PROJECT_COMPLETED: Building2,
  ACHIEVEMENT_UNLOCKED: Award,
  DEPARTMENT_MILESTONE: Building2,
  DISTRICT_UPGRADED: Building2,
  COLONY_STAGE_UPGRADED: Activity,
  DEPARTMENT_HEAD_ASSIGNED: ShieldCheck,
  REFERRAL_REGISTERED: UserPlus,
  REFERRAL_QUALIFIED: UserPlus,
  RECRUITMENT_MILESTONE: Award,
  RECRUITMENT_LEVEL_UP: Sparkles,
  EVENT_CREATED: Calendar,
  EVENT_STARTED: Flame,
  EVENT_REGISTERED: Calendar,
  EVENT_CONTRIBUTION: Sparkles,
  EVENT_OBJECTIVE_COMPLETED: ShieldCheck,
  EVENT_COMPLETED: Award,
  ANNOUNCEMENT_PUBLISHED: Megaphone,
};

export const ActivityPage: React.FC = () => {
  const navigate = useNavigate();
  const realtime = useOptionalRealtime();

  const [events, setEvents] = useState<Phase6ActivityEventDTO[]>([]);
  const [category, setCategory] = useState<Phase6ActivityCategory>('ALL');
  const [eventType, setEventType] = useState('ALL');
  const [districtId, setDistrictId] = useState('ALL');
  const [page, setPage] = useState(1);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [cursorHistory, setCursorHistory] = useState<Array<string | undefined>>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [liveIncomingCount, setLiveIncomingCount] = useState(0);
  const [fallbackConnected, setFallbackConnected] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await phase6Api.getActivity({
        page,
        limit: 25,
        cursor,
        category,
        eventType,
        districtId,
      });
      setEvents(res.events);
      setTotalPages(res.pagination.totalPages);
      setTotalCount(res.pagination.total);
      setNextCursor(res.pagination.nextCursor);
    } finally {
      setLoading(false);
    }
  }, [page, cursor, category, eventType, districtId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleIncomingActivity = useCallback(
    (incoming: Phase6ActivityEventDTO) => {
      if (page !== 1 || cursor !== undefined) return;
      if (eventType !== 'ALL' && incoming.eventType !== eventType) return;
      if (
        category !== 'ALL' &&
        !EVENT_TYPE_MATCHES_CATEGORY[category]?.has(incoming.eventType)
      ) {
        return;
      }
      if (districtId !== 'ALL' && incoming.districtId !== districtId) return;

      setEvents((prev) => {
        if (prev.some((e) => e.id === incoming.id)) return prev;
        setLiveIncomingCount((c) => c + 1);
        setTotalCount((t) => t + 1);
        return [incoming, ...prev].slice(0, 25);
      });
    },
    [page, cursor, category, eventType, districtId]
  );

  // Primary live updates from RealtimeProvider (/api/sse/stream)
  useRealtimeEvent('activity_feed', handleIncomingActivity);

  // Guest fallback stream (/api/activity/stream) when main SSE stream is offline
  useEffect(() => {
    if (realtime?.isConnected) {
      setFallbackConnected(false);
      return;
    }

    const streamUrl = phase4Api.getActivityStreamUrl();
    const es = new EventSource(streamUrl, { withCredentials: true });

    es.addEventListener('connected', () => {
      setFallbackConnected(true);
    });

    es.addEventListener('activity', (msg) => {
      try {
        const incoming = JSON.parse(msg.data) as Phase6ActivityEventDTO;
        handleIncomingActivity(incoming);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.onerror = () => {
      setFallbackConnected(false);
    };

    return () => {
      es.close();
      setFallbackConnected(false);
    };
  }, [realtime?.isConnected, handleIncomingActivity]);

  const streamLive = Boolean(realtime?.isConnected || fallbackConnected);

  const resetPagination = () => {
    setPage(1);
    setCursor(undefined);
    setCursorHistory([]);
    setLiveIncomingCount(0);
  };

  const handleNextPage = () => {
    if (nextCursor) {
      setCursorHistory((prev) => [...prev, cursor]);
      setCursor(nextCursor);
      setPage((p) => p + 1);
    } else if (page < totalPages) {
      setPage((p) => Math.min(totalPages, p + 1));
    }
  };

  const handlePrevPage = () => {
    if (cursorHistory.length > 0) {
      const prevCursor = cursorHistory[cursorHistory.length - 1];
      setCursorHistory((prev) => prev.slice(0, -1));
      setCursor(prevCursor);
      setPage((p) => Math.max(1, p - 1));
    } else if (page > 1) {
      setCursor(undefined);
      setPage((p) => Math.max(1, p - 1));
    }
  };

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 6 // LIVE ACTIVITY STREAM" />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-1.5">
              <Radio className="w-3.5 h-3.5" />
              <span>Real Database Event Telemetry</span>
            </div>
            <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white">
              Civilization Activity Feed
            </h1>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${
                streamLive
                  ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  streamLive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
              {streamLive ? 'LIVE SSE STREAM' : 'POLLING STANDBY'}
            </span>

            <button
              type="button"
              onClick={() => {
                setLiveIncomingCount(0);
                void loadEvents();
              }}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
              title="Refresh Feed"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Category Filter Pills (including EVENTS) */}
        <div className="flex flex-wrap gap-2 font-mono text-xs">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategory(tab.id);
                  setEventType('ALL');
                  resetPagination();
                }}
                className={`px-3 py-1.5 rounded-xl border transition-colors ${
                  active
                    ? 'bg-cyan-950/90 border-cyan-600/80 text-cyan-200 font-bold'
                    : 'bg-slate-950/80 hover:bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Fine-Grained Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs bg-slate-950/80 border border-slate-800 rounded-2xl p-4">
          <div className="flex flex-wrap gap-3">
            <select
              value={eventType}
              onChange={(e) => {
                setEventType(e.target.value);
                resetPagination();
              }}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
            >
              <option value="ALL">All Event Types</option>
              <option value="CITIZEN_JOINED">Citizen Joined</option>
              <option value="MISSION_ACCEPTED">Mission Accepted</option>
              <option value="MISSION_COMPLETED">Mission Completed</option>
              <option value="PROJECT_CONTRIBUTION">Project Contribution</option>
              <option value="PROJECT_COMPLETED">Project Completed</option>
              <option value="EVENT_CREATED">Event Created</option>
              <option value="EVENT_STARTED">Event Started</option>
              <option value="EVENT_REGISTERED">Event Registered</option>
              <option value="EVENT_CONTRIBUTION">Event Contribution</option>
              <option value="EVENT_OBJECTIVE_COMPLETED">Event Objective Completed</option>
              <option value="EVENT_COMPLETED">Event Completed</option>
              <option value="ANNOUNCEMENT_PUBLISHED">Announcement Published</option>
              <option value="ACHIEVEMENT_UNLOCKED">Achievement Unlocked</option>
              <option value="DISTRICT_UPGRADED">District Upgraded</option>
              <option value="COLONY_STAGE_UPGRADED">Colony Stage Upgraded</option>
            </select>

            <select
              value={districtId}
              onChange={(e) => {
                setDistrictId(e.target.value);
                resetPagination();
              }}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
            >
              <option value="ALL">All Districts</option>
              {Object.keys(DISTRICTS).map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>

          <div className="text-[11px] text-slate-400 flex items-center gap-3">
            {liveIncomingCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 font-bold">
                +{liveIncomingCount} LIVE
              </span>
            )}
            <span>{totalCount.toLocaleString()} total events</span>
          </div>
        </div>

        {/* Event Stream */}
        <div className="space-y-3">
          {loading && events.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
              Loading civilization activity log...
            </div>
          ) : events.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
              No recorded civilization events match the selected filters yet.
            </div>
          ) : (
            events.map((ev) => {
              const Icon = EVENT_ICONS[ev.eventType] ?? Activity;
              const meta =
                ev.metadata && typeof ev.metadata === 'object'
                  ? (ev.metadata as Record<string, unknown>)
                  : null;
              const eventLinkTarget =
                ev.civilizationEventId ??
                (typeof meta?.slug === 'string'
                  ? meta.slug
                  : typeof meta?.eventId === 'string'
                    ? meta.eventId
                    : null);

              return (
                <div
                  key={ev.id}
                  className="bg-slate-950/90 border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 text-cyan-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono mb-1">
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300 font-semibold">
                          {ev.eventType}
                        </span>
                        {ev.districtId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/world?district=${ev.districtId}`)}
                            className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center gap-1"
                          >
                            <Compass className="w-2.5 h-2.5 text-cyan-400" />
                            {ev.districtId}
                          </button>
                        )}
                        {ev.department && (
                          <span
                            className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-semibold"
                            style={{ color: ev.department.accentColor }}
                          >
                            {ev.department.slug}
                          </span>
                        )}
                      </div>

                      <div className="font-chakra text-base font-bold text-white">
                        {ev.title}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{ev.description}</p>

                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        {ev.citizen && (
                          <button
                            type="button"
                            onClick={() => navigate(`/citizen/${ev.citizen!.citizenId}`)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-mono text-cyan-400 hover:text-cyan-300"
                          >
                            <span>Inspect {ev.citizen.citizenId}</span>
                          </button>
                        )}

                        {eventLinkTarget && (
                          <button
                            type="button"
                            onClick={() => navigate(`/events/${eventLinkTarget}`)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-800/60 text-[11px] font-mono text-indigo-300"
                          >
                            <Calendar className="w-3 h-3" />
                            <span>Open Event →</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-[10px] font-mono text-slate-500 shrink-0 text-right">
                    {new Date(ev.createdAt).toLocaleString()}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {(totalPages > 1 || Boolean(nextCursor) || page > 1) && (
          <div className="flex items-center justify-center gap-3 font-mono text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={handlePrevPage}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-slate-400">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages && !nextCursor}
              onClick={handleNextPage}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </main>
    </div>
  );
};

export default ActivityPage;
