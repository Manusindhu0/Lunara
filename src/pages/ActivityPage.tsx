import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Building2,
  Compass,
  Hammer,
  Radio,
  RefreshCw,
  ShieldCheck,
  Target,
  UserPlus,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { DISTRICTS } from '../data/districts';
import { phase4Api } from '../lib/phase4Api';
import type { ActivityEventDTO } from '../types/phase4';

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
};

export const ActivityPage: React.FC = () => {
  const navigate = useNavigate();
  const [events, setEvents] = useState<ActivityEventDTO[]>([]);
  const [eventType, setEventType] = useState('ALL');
  const [districtId, setDistrictId] = useState('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [streamConnected, setStreamConnected] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await phase4Api.getActivity({
        page,
        limit: 25,
        eventType,
        districtId,
      });
      setEvents(res.events);
      setTotalPages(res.pagination.totalPages);
    } finally {
      setLoading(false);
    }
  }, [page, eventType, districtId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  // Live Server-Sent Events (SSE) subscription for real database events
  useEffect(() => {
    const streamUrl = phase4Api.getActivityStreamUrl();
    const es = new EventSource(streamUrl, { withCredentials: true });

    es.addEventListener('connected', () => {
      setStreamConnected(true);
    });

    es.addEventListener('activity', (msg) => {
      try {
        const incoming = JSON.parse(msg.data) as ActivityEventDTO;
        if (page === 1) {
          if (eventType !== 'ALL' && incoming.eventType !== eventType) return;
          if (districtId !== 'ALL' && incoming.districtId !== districtId) return;
          setEvents((prev) => {
            if (prev.some((e) => e.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 25);
          });
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.onerror = () => {
      setStreamConnected(false);
    };

    return () => {
      es.close();
      setStreamConnected(false);
    };
  }, [page, eventType, districtId]);

  return (
    <div className="h-screen overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 4 // ACTIVITY STREAM" />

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
                streamConnected
                  ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  streamConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
              {streamConnected ? 'LIVE SSE STREAM' : 'POLLING STANDBY'}
            </span>

            <button
              type="button"
              onClick={() => void loadEvents()}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
              title="Refresh Feed"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 font-mono text-xs bg-slate-950/80 border border-slate-800 rounded-2xl p-4">
          <select
            value={eventType}
            onChange={(e) => {
              setEventType(e.target.value);
              setPage(1);
            }}
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
          >
            <option value="ALL">All Event Types</option>
            <option value="CITIZEN_JOINED">Citizen Joined</option>
            <option value="MISSION_ACCEPTED">Mission Accepted</option>
            <option value="MISSION_COMPLETED">Mission Completed</option>
            <option value="PROJECT_CONTRIBUTION">Project Contribution</option>
            <option value="PROJECT_COMPLETED">Project Completed</option>
            <option value="ACHIEVEMENT_UNLOCKED">Achievement Unlocked</option>
            <option value="DISTRICT_UPGRADED">District Upgraded</option>
            <option value="COLONY_STAGE_UPGRADED">Colony Stage Upgraded</option>
          </select>

          <select
            value={districtId}
            onChange={(e) => {
              setDistrictId(e.target.value);
              setPage(1);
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

        {/* Event Stream */}
        <div className="space-y-3">
          {loading && events.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
              Loading civilization activity log...
            </div>
          ) : events.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
              No recorded civilization events yet. Commission a citizen, complete a mission, or contribute to a colony project to generate real events.
            </div>
          ) : (
            events.map((ev) => {
              const Icon = EVENT_ICONS[ev.eventType] ?? Activity;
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
                      </div>

                      <div className="font-chakra text-base font-bold text-white">
                        {ev.title}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{ev.description}</p>

                      {ev.citizen && (
                        <button
                          type="button"
                          onClick={() => navigate(`/citizen/${ev.citizen!.citizenId}`)}
                          className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-mono text-cyan-400 hover:text-cyan-300"
                        >
                          <span>Inspect {ev.citizen.citizenId}</span>
                        </button>
                      )}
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

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 font-mono text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-slate-400">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-40"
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
