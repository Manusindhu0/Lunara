import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Building2,
  Calendar,
  Compass,
  Flame,
  Hammer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { useOptionalRealtime, useRealtimeEvent } from '../context/RealtimeContext';
import { phase4Api } from '../lib/phase4Api';
import { phase6Api } from '../lib/phase6Api';
import type { DepartmentOverviewDTO } from '../types/phase4';
import type {
  DepartmentActivityDTO,
  DepartmentCompetitionEntryDTO,
} from '../types/phase6';

export const DepartmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const realtime = useOptionalRealtime();

  const [overviews, setOverviews] = useState<DepartmentOverviewDTO[]>([]);
  const [competition, setCompetition] = useState<DepartmentCompetitionEntryDTO[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('ENGINEERING');
  const [deptActivity, setDeptActivity] = useState<DepartmentActivityDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [activityLoading, setActivityLoading] = useState(false);

  const loadBaseData = useCallback(async () => {
    try {
      const [ovRes, compRes] = await Promise.all([
        phase4Api.getDepartmentOverviews(),
        phase6Api.getDepartmentCompetition().catch(() => ({ departments: [] })),
      ]);
      setOverviews(ovRes.overviews);
      setCompetition(compRes.departments);
      if (compRes.departments.length > 0 && !selectedSlug) {
        setSelectedSlug(compRes.departments[0].slug);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedSlug]);

  const loadDepartmentActivity = useCallback(async (slug: string) => {
    if (!slug) return;
    setActivityLoading(true);
    try {
      const res = await phase6Api.getDepartmentActivity(slug);
      setDeptActivity(res.activity);
    } catch {
      setDeptActivity(null);
    } finally {
      setActivityLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    if (selectedSlug) {
      void loadDepartmentActivity(selectedSlug);
    }
  }, [selectedSlug, loadDepartmentActivity]);

  // Auto-refresh on live SSE events
  useRealtimeEvent('project_progress', (payload) => {
    setOverviews((prev) =>
      prev.map((dept) => ({
        ...dept,
        projects: dept.projects.map((p) =>
          p.id === payload.projectId
            ? {
                ...p,
                currentContribution: payload.currentProgress,
                requiredContribution: payload.targetProgress,
                progressPercent: payload.percentage,
              }
            : p
        ),
      }))
    );
    void phase6Api
      .getDepartmentCompetition()
      .then((res) => setCompetition(res.departments))
      .catch(() => {});
    if (selectedSlug) {
      void loadDepartmentActivity(selectedSlug);
    }
  });

  useRealtimeEvent('objective_progress', () => {
    void phase6Api
      .getDepartmentCompetition()
      .then((res) => setCompetition(res.departments))
      .catch(() => {});
    if (selectedSlug) {
      void loadDepartmentActivity(selectedSlug);
    }
  });

  useRealtimeEvent('presence_update', () => {
    void phase6Api
      .getDepartmentCompetition()
      .then((res) => setCompetition(res.departments))
      .catch(() => {});
    if (selectedSlug) {
      void loadDepartmentActivity(selectedSlug);
    }
  });

  useRealtimeEvent('mission_update', () => {
    if (selectedSlug) {
      void loadDepartmentActivity(selectedSlug);
    }
  });

  const competitionBySlug = useMemo(
    () => new Map(competition.map((c) => [c.slug, c])),
    [competition]
  );

  const maxWeeklyContributions = useMemo(
    () => Math.max(1, ...competition.map((c) => c.weeklyContributions)),
    [competition]
  );

  const selectedOverview = useMemo(
    () => overviews.find((o) => o.slug === selectedSlug) ?? overviews[0] ?? null,
    [overviews, selectedSlug]
  );

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 6 // DEPARTMENTS & COMPETITION" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-1.5">
              <Building2 className="w-3.5 h-3.5" />
              <span>Six Official Colony Divisions</span>
            </div>
            <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white">
              Department Development & Competition
            </h1>
            <p className="text-xs font-mono text-slate-400 mt-1">
              Live division presence, weekly interdepartmental standings, active operations, and recent contributions.
            </p>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>
                {realtime?.onlineCount ??
                  competition.reduce((sum, d) => sum + d.onlineCount, 0)}{' '}
                CITIZENS ONLINE
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                void loadBaseData();
                if (selectedSlug) void loadDepartmentActivity(selectedSlug);
              }}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
              title="Refresh Department Telemetry"
            >
              <RefreshCw className={`w-4 h-4 ${loading || activityLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Interdepartmental Competition Leaderboard & Live Department Activity Feed */}
        {!loading && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Interdepartmental Competition Leaderboard */}
            <section className="lg:col-span-5 bg-slate-950/90 border border-slate-800/90 rounded-3xl p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Weekly Standings (7 Days)</span>
                  </div>
                  <h2 className="font-chakra text-xl font-bold text-white mt-0.5">
                    Interdepartmental Competition
                  </h2>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                  LIVE RANKING
                </span>
              </div>

              {competition.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 text-xs font-mono text-slate-500">
                  Competition standings unavailable.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {competition.map((entry) => {
                    const isSelected = entry.slug === selectedSlug;
                    const pct =
                      entry.weeklyContributions > 0
                        ? Math.max(
                            6,
                            Math.round((entry.weeklyContributions / maxWeeklyContributions) * 100)
                          )
                        : 0;
                    const rankColor =
                      entry.rank === 1
                        ? 'text-amber-300 border-amber-700/70 bg-amber-950/50'
                        : entry.rank === 2
                          ? 'text-slate-200 border-slate-600 bg-slate-800/60'
                          : entry.rank === 3
                            ? 'text-orange-300 border-orange-800/70 bg-orange-950/40'
                            : 'text-slate-400 border-slate-800 bg-slate-900';

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setSelectedSlug(entry.slug)}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all space-y-2 ${
                          isSelected
                            ? 'bg-slate-900/95 border-cyan-500/70 shadow-lg shadow-cyan-950/30'
                            : 'bg-slate-900/50 hover:bg-slate-900 border-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg border text-xs font-mono font-bold flex items-center justify-center shrink-0 ${rankColor}`}
                            >
                              #{entry.rank}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: entry.color }}
                                />
                                <span className="font-chakra font-bold text-sm text-white truncate">
                                  {entry.name}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {entry.memberCount} members
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-mono">
                            <div className="text-xs font-bold text-amber-300">
                              {entry.weeklyContributions.toLocaleString()} pts
                            </div>
                            <div className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  entry.onlineCount > 0
                                    ? 'bg-emerald-400 animate-pulse'
                                    : 'bg-slate-600'
                                }`}
                              />
                              <span>{entry.onlineCount} online</span>
                            </div>
                          </div>
                        </div>

                        <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800/80">
                          <div
                            className="h-full transition-all duration-500"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: entry.color || '#38bdf8',
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Live Department Activity Feed Panel */}
            <section className="lg:col-span-7 bg-slate-950/90 border border-slate-800/90 rounded-3xl p-6 space-y-5 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5" />
                    <span>Division Live Telemetry</span>
                  </div>
                  <h2
                    className="font-chakra text-xl font-bold mt-0.5"
                    style={{ color: selectedOverview?.accentColor ?? '#38bdf8' }}
                  >
                    {selectedOverview?.name ?? selectedSlug} Activity Feed
                  </h2>
                </div>

                {deptActivity && (
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-800/70 text-emerald-300 font-bold">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          deptActivity.onlineCount > 0
                            ? 'bg-emerald-400 animate-pulse'
                            : 'bg-slate-500'
                        }`}
                      />
                      {deptActivity.onlineCount} / {deptActivity.totalMembers} ONLINE
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-800/60 text-amber-300 font-bold">
                      +{deptActivity.weeklyContributionTotal.toLocaleString()} PTS (7D)
                    </span>
                  </div>
                )}
              </div>

              {/* Department Tabs */}
              <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                {overviews.map((dept) => {
                  const active = dept.slug === selectedSlug;
                  return (
                    <button
                      key={dept.slug}
                      type="button"
                      onClick={() => setSelectedSlug(dept.slug)}
                      className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
                        active
                          ? 'bg-cyan-950/80 border-cyan-600/70 text-cyan-200 font-bold'
                          : 'bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-400'
                      }`}
                    >
                      {dept.slug}
                    </button>
                  );
                })}
              </div>

              {activityLoading && !deptActivity ? (
                <div className="py-10 text-center text-xs font-mono text-slate-400">
                  <RefreshCw className="w-5 h-5 animate-spin text-cyan-400 mx-auto mb-2" />
                  Syncing {selectedSlug} activity telemetry...
                </div>
              ) : !deptActivity ? (
                <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800 text-xs font-mono text-slate-500 text-center">
                  No division activity feed available.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                  {/* Recent Contributions */}
                  <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-2.5">
                    <div className="text-[11px] uppercase text-amber-300 font-bold flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5" />
                      <span>Recent Contributions ({deptActivity.recentContributions.length})</span>
                    </div>
                    {deptActivity.recentContributions.length === 0 ? (
                      <div className="text-[11px] text-slate-500">No verified contributions yet.</div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {deptActivity.recentContributions.slice(0, 5).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => navigate(`/citizen/${c.citizenId}`)}
                            className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-800/80 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-white font-bold truncate">{c.citizenName}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {c.description}
                              </div>
                            </div>
                            <span className="text-emerald-300 font-bold shrink-0">
                              +{c.amount}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Active Missions */}
                  <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-2.5">
                    <div className="text-[11px] uppercase text-cyan-300 font-bold flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5" />
                      <span>Active Missions ({deptActivity.activeMissions.length})</span>
                    </div>
                    {deptActivity.activeMissions.length === 0 ? (
                      <div className="text-[11px] text-slate-500">No active division missions.</div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {deptActivity.activeMissions.slice(0, 5).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => navigate(`/missions?mission=${m.missionCode}`)}
                            className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-800/80"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-cyan-400 font-bold">{m.missionCode}</span>
                              <span className="text-[10px] text-amber-300">
                                +{m.xpReward} XP
                              </span>
                            </div>
                            <div className="text-white truncate mt-0.5">{m.title}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Upcoming Events */}
                  <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-2.5">
                    <div className="text-[11px] uppercase text-indigo-300 font-bold flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Upcoming Events ({deptActivity.upcomingEvents.length})</span>
                    </div>
                    {deptActivity.upcomingEvents.length === 0 ? (
                      <div className="text-[11px] text-slate-500">
                        No upcoming division events scheduled.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {deptActivity.upcomingEvents.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => navigate(`/events/${ev.slug}`)}
                            className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-800/80"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-950 border border-indigo-800 text-indigo-300">
                                {ev.status}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(ev.startsAt).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="text-white font-bold truncate mt-1">{ev.title}</div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {ev.registrationsCount} registered · +{ev.xpReward} XP / +{ev.ccReward} CC
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent Achievements */}
                  <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-2.5">
                    <div className="text-[11px] uppercase text-emerald-300 font-bold flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Recent Commendations ({deptActivity.recentAchievements.length})</span>
                    </div>
                    {deptActivity.recentAchievements.length === 0 ? (
                      <div className="text-[11px] text-slate-500">
                        No recent commendations unlocked.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {deptActivity.recentAchievements.map((ach) => (
                          <button
                            key={`${ach.id}-${ach.citizen.citizenId}-${ach.unlockedAt}`}
                            type="button"
                            onClick={() => navigate(`/citizen/${ach.citizen.citizenId}`)}
                            className="w-full text-left p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-slate-800/80"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-amber-300 font-bold truncate">{ach.name}</span>
                              <span className="text-[10px] text-slate-500 uppercase">
                                {ach.rarity}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 truncate mt-0.5">
                              Unlocked by {ach.citizen.displayName} ({ach.citizen.citizenId})
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {loading ? (
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400 mx-auto mb-2" />
            Loading department divisions...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {overviews.map((dept) => {
              const comp = competitionBySlug.get(dept.slug);
              const liveOnlineCount =
                comp?.onlineCount ?? realtime?.departmentOnlineCounts[dept.slug] ?? 0;

              return (
                <section
                  key={dept.slug}
                  className="bg-slate-950/90 border border-slate-800/90 rounded-3xl p-6 space-y-5 shadow-2xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: dept.accentColor }}
                        />
                        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                          {dept.districtId} DISTRICT
                        </span>
                      </div>
                      <h2
                        className="font-chakra text-2xl font-bold mt-0.5"
                        style={{ color: dept.accentColor }}
                      >
                        {dept.name}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-mono font-bold ${
                          liveOnlineCount > 0
                            ? 'bg-emerald-950/75 border-emerald-700/70 text-emerald-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            liveOnlineCount > 0
                              ? 'bg-emerald-400 animate-pulse'
                              : 'bg-slate-500'
                          }`}
                        />
                        {liveOnlineCount} ONLINE
                      </span>

                      <span className="px-3 py-1 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-cyan-300 font-bold">
                        TIER {dept.developmentLevel}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {dept.description}
                  </p>

                  {/* Department Head */}
                  <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-400" />
                      Department Lead:
                    </span>
                    {dept.headCitizen ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/citizen/${dept.headCitizen!.citizenId}`)}
                        className="text-white font-bold hover:text-cyan-300"
                      >
                        {dept.headCitizen.displayName} ({dept.headCitizen.citizenId})
                      </button>
                    ) : (
                      <span className="text-slate-500">Unassigned (Command Appointment)</span>
                    )}
                  </div>

                  {/* Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                      <div className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Users className="w-3 h-3 text-indigo-400" /> Citizens
                      </div>
                      <div className="text-lg font-bold text-white mt-0.5">{dept.citizenCount}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Contribution</div>
                      <div className="text-lg font-bold text-amber-300 mt-0.5">
                        {dept.totalContribution.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Missions Done</div>
                      <div className="text-lg font-bold text-emerald-400 mt-0.5">
                        {dept.completedMissionsCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                      <div className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Award className="w-3 h-3 text-amber-400" /> Commendations
                      </div>
                      <div className="text-lg font-bold text-cyan-300 mt-0.5">
                        {dept.unlockedAchievementsCount}
                      </div>
                    </div>
                  </div>

                  {/* Projects */}
                  {dept.projects.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono uppercase text-slate-400 font-semibold flex items-center gap-1.5">
                        <Hammer className="w-3.5 h-3.5 text-amber-400" />
                        <span>Development Projects ({dept.projects.length})</span>
                      </div>
                      {dept.projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => navigate(`/projects?district=${dept.districtId}`)}
                          className="w-full text-left p-3 rounded-xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800 space-y-1.5"
                        >
                          <div className="flex justify-between text-xs font-mono">
                            <span className="font-bold text-white">{p.title}</span>
                            <span className="text-cyan-300">{p.progressPercent}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-amber-400 transition-all duration-500"
                              style={{ width: `${p.progressPercent}%` }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Active Missions */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase text-slate-400 font-semibold flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Available Operations ({dept.activeMissions.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dept.activeMissions.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => navigate(`/missions?mission=${m.missionCode}`)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-mono text-slate-200"
                        >
                          <span className="text-cyan-400 font-bold">{m.missionCode}</span> {m.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Recent Activity */}
                  {dept.recentActivity.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <div className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
                        <Activity className="w-3 h-3" /> Recent Division Telemetry
                      </div>
                      {dept.recentActivity.slice(0, 2).map((ev) => (
                        <div key={ev.id} className="text-[11px] font-mono text-slate-400 truncate">
                          • {ev.title}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSlug(dept.slug);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="py-2 px-3 rounded-xl bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-800/60 text-xs font-mono text-indigo-200"
                    >
                      Inspect Activity
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/missions?department=${dept.slug}`)}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-white"
                    >
                      Department Missions
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/world?district=${dept.districtId}`)}
                      className="py-2 px-3.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-800/60 text-xs font-mono text-cyan-300 flex items-center gap-1.5"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Fly to {dept.districtId}</span>
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};

export default DepartmentsPage;
