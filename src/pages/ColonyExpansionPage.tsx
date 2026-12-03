import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Coins,
  Compass,
  Flame,
  Globe2,
  Hammer,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCitizen } from '../context/CitizenContext';
import { useRealtimeEvent } from '../context/RealtimeContext';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { BUILDINGS } from '../data/buildings';
import { DISTRICTS } from '../data/districts';
import { isApiError } from '../lib/apiClient';
import { phase4Api } from '../lib/phase4Api';
import type { CivilizationOverviewDTO, ColonyProjectDTO } from '../types/phase4';
import type { SseProjectMilestonePayload, SseProjectProgressPayload } from '../types/phase6';

export const ColonyExpansionPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, refreshUser } = useAuth();
  const { refreshCitizens } = useCitizen();

  const [overview, setOverview] = useState<CivilizationOverviewDTO | null>(null);
  const [projects, setProjects] = useState<ColonyProjectDTO[]>([]);
  const [districtFilter, setDistrictFilter] = useState<string>(
    searchParams.get('district') ?? 'ALL'
  );
  const [selectedProject, setSelectedProject] = useState<ColonyProjectDTO | null>(null);
  const [ccSpend, setCcSpend] = useState<number>(25);
  const [note, setNote] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [liveMilestoneBanner, setLiveMilestoneBanner] = useState<SseProjectMilestonePayload | null>(
    null
  );

  const buildingNameById = useMemo(
    () => new Map(BUILDINGS.map((b) => [b.id, b.name])),
    []
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [ov, projRes] = await Promise.all([
        phase4Api.getCivilizationOverview(),
        phase4Api.listProjects({
          districtId: districtFilter !== 'ALL' ? districtFilter : undefined,
        }),
      ]);
      setOverview(ov);
      setProjects(projRes.projects);
      setSelectedProject((prev) =>
        prev
          ? projRes.projects.find((p) => p.id === prev.id) ?? projRes.projects[0] ?? null
          : projRes.projects[0] ?? null
      );
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Unable to load colony expansion data.');
    } finally {
      setIsLoading(false);
    }
  }, [districtFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const applyLiveProjectPatch = useCallback((payload: SseProjectProgressPayload) => {
    const patchProject = (proj: ColonyProjectDTO): ColonyProjectDTO => {
      if (proj.id !== payload.projectId) return proj;
      const completed = payload.percentage >= 100 || payload.currentProgress >= payload.targetProgress;
      return {
        ...proj,
        currentContribution: payload.currentProgress,
        requiredContribution: payload.targetProgress,
        remainingContribution: Math.max(0, payload.targetProgress - payload.currentProgress),
        progressPercent: payload.percentage,
        status: completed ? 'COMPLETED' : proj.status,
        visualStateLabel: completed
          ? 'Operational Upgrade Complete'
          : `${payload.percentage}% Constructed`,
      };
    };

    setProjects((prev) => prev.map(patchProject));
    setSelectedProject((prev) => (prev ? patchProject(prev) : prev));
  }, []);

  useRealtimeEvent('project_progress', (payload) => {
    applyLiveProjectPatch(payload);
  });

  useRealtimeEvent('project_milestone', (payload) => {
    applyLiveProjectPatch(payload);
    setLiveMilestoneBanner(payload);
    void phase4Api
      .getCivilizationOverview()
      .then((ov) => setOverview(ov))
      .catch(() => {});
  });

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await phase4Api.contributeToProject(selectedProject.id, ccSpend, note);
      setNote('');
      setSuccessMsg(
        `Contributed ${res.contributionAmount} development points (${res.ccSpent} CC spent, +${res.xpEarned} XP earned)${
          res.completedProject ? ' — PROJECT COMPLETED!' : '.'
        }`
      );
      await Promise.all([refreshUser(), refreshCitizens(), loadData()]);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Contribution failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 4 // EXPANSION & CIVILIZATION" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Civilization Progression Overview */}
        <section className="bg-slate-950/90 border border-slate-800/90 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-amber-400 mb-1.5">
                <Globe2 className="w-3.5 h-3.5" />
                <span>Civilization Progression Index</span>
              </div>
              <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white">
                STAGE {overview?.stage ?? 1} — {overview?.stageName ?? 'INITIAL SETTLEMENT'}
              </h1>
              <p className="text-xs font-mono text-slate-400 mt-1 max-w-2xl">
                {overview?.stageDescription ??
                  'Collective missions, contributions, and infrastructure projects drive civilization advancement.'}
              </p>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl px-5 py-4 font-mono text-right">
              <div className="text-[10px] uppercase text-slate-400">Development Score</div>
              <div className="text-3xl font-bold text-cyan-400">
                {(overview?.developmentScore ?? 0).toLocaleString()}
              </div>
              {overview?.nextStage && (
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Next: Stage {overview.nextStage.stage} ({overview.nextStage.minScore.toLocaleString()} pts)
                </div>
              )}
            </div>
          </div>

          {/* 5-Stage Roadmap */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {(overview?.stages ?? []).map((st) => {
              const reached = (overview?.stage ?? 1) >= st.stage;
              const current = overview?.stage === st.stage;
              return (
                <div
                  key={st.stage}
                  className={`p-3 rounded-xl border font-mono text-xs ${
                    current
                      ? 'bg-cyan-950/60 border-cyan-500/70 text-white'
                      : reached
                        ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-200'
                        : 'bg-slate-900/50 border-slate-800/80 text-slate-500'
                  }`}
                >
                  <div className="text-[10px] uppercase font-bold">Stage 0{st.stage}</div>
                  <div className="font-chakra font-bold text-xs mt-0.5 truncate">{st.name}</div>
                  <div className="text-[10px] mt-1 opacity-80">
                    {st.minScore.toLocaleString()} pts · {st.minCompletedProjects} prj
                  </div>
                </div>
              );
            })}
          </div>

          {/* Key Civilization Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono">
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase">Verified Citizens</div>
              <div className="text-xl font-bold text-white mt-1">{overview?.totalCitizens ?? 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase">Active Missions</div>
              <div className="text-xl font-bold text-cyan-400 mt-1">{overview?.activeMissions ?? 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase">Missions Done</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">
                {overview?.completedMissions ?? 0}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase">Projects Built</div>
              <div className="text-xl font-bold text-amber-400 mt-1">
                {overview?.completedProjects ?? 0}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase">Total Contributions</div>
              <div className="text-xl font-bold text-indigo-400 mt-1">
                {(overview?.totalContributions ?? 0).toLocaleString()}
              </div>
            </div>
          </div>
        </section>

        {/* 6 Districts Development Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-chakra text-xl font-bold text-white uppercase tracking-wide flex items-center gap-2">
              <Building2 className="w-5 h-5 text-cyan-400" />
              <span>District Infrastructure & Development</span>
            </h2>
            {districtFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setDistrictFilter('ALL')}
                className="text-xs font-mono text-cyan-400 hover:underline"
              >
                Show All Districts
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(overview?.districts ?? []).map((dist) => {
              const staticDist = DISTRICTS[dist.districtId];
              return (
                <div
                  key={dist.districtId}
                  className="bg-slate-950/85 border border-slate-800/90 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: staticDist?.accentColor ?? '#38bdf8' }}
                      />
                      <span className="font-chakra text-lg font-bold text-white">
                        {dist.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 font-bold">
                      DEV LVL {dist.developmentLevel}
                    </span>
                  </div>

                  <div className="text-xs font-mono text-emerald-300">{dist.statusLabel}</div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-400 pt-2 border-t border-slate-800/70">
                    <div>
                      Citizens: <strong className="text-white">{dist.population}</strong>
                    </div>
                    <div>
                      Score: <strong className="text-cyan-300">{dist.infrastructureScore}</strong>
                    </div>
                    <div>
                      Contrib: <strong className="text-amber-300">{dist.totalContribution.toLocaleString()}</strong>
                    </div>
                    <div>
                      Built: <strong className="text-emerald-300">{dist.completedProjectsCount}</strong> / Active {dist.activeProjectsCount}
                    </div>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setDistrictFilter(dist.districtId)}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-mono text-slate-200"
                    >
                      Filter Projects
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/world?district=${dist.districtId}`)}
                      className="py-1.5 px-2.5 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-800/60 text-[11px] font-mono text-cyan-300 flex items-center gap-1"
                    >
                      <Compass className="w-3 h-3" />
                      <span>3D</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Development Projects & Contribution Terminal */}
        <section className="space-y-4">
          <h2 className="font-chakra text-xl font-bold text-white uppercase tracking-wide flex items-center gap-2">
            <Hammer className="w-5 h-5 text-amber-400" />
            <span>Colony Development Projects</span>
          </h2>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-800/70 text-xs font-mono text-rose-200">
              {error}
            </div>
          )}
          {liveMilestoneBanner && (
            <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-700/70 text-xs font-mono text-amber-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
                <span>
                  LIVE MILESTONE: <strong>{liveMilestoneBanner.projectCode}</strong> ({liveMilestoneBanner.title}) in {liveMilestoneBanner.districtId} reached{' '}
                  <strong className="text-emerald-300">{liveMilestoneBanner.milestone}%</strong> completion!
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLiveMilestoneBanner(null)}
                className="text-[10px] text-amber-300 hover:text-white underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-700/70 text-xs font-mono text-emerald-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {isLoading ? (
            <div className="p-8 text-center font-mono text-xs text-slate-400">
              <RefreshCw className="w-5 h-5 animate-spin text-cyan-400 mx-auto mb-2" />
              Loading development projects...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 space-y-3">
                {projects.map((proj) => {
                  const selected = selectedProject?.id === proj.id;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => {
                        setSelectedProject(proj);
                        setError(null);
                        setSuccessMsg(null);
                      }}
                      className={`w-full text-left rounded-2xl p-4 border transition-all ${
                        selected
                          ? 'bg-slate-900 border-amber-500/70'
                          : 'bg-slate-950/85 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono mb-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-bold">
                          {proj.projectCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${
                            proj.status === 'COMPLETED'
                              ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300'
                              : 'bg-cyan-950/70 border-cyan-800 text-cyan-300'
                          }`}
                        >
                          {proj.status} • {proj.districtId}
                        </span>
                      </div>
                      <h3 className="font-chakra text-base font-bold text-white">
                        {proj.title}
                      </h3>
                      <div className="mt-2.5 w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-emerald-400"
                          style={{ width: `${proj.progressPercent}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11px] font-mono text-slate-400">
                        <span>
                          {proj.currentContribution.toLocaleString()} /{' '}
                          {proj.requiredContribution.toLocaleString()} pts ({proj.progressPercent}%)
                        </span>
                        <span>{proj.participantCount} contributors</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-6">
                {selectedProject && (
                  <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-mono text-amber-300 font-bold">
                          {selectedProject.projectCode} • {selectedProject.districtId} DISTRICT
                        </div>
                        <h3 className="font-chakra text-2xl font-bold text-white mt-0.5">
                          {selectedProject.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            selectedProject.buildingId
                              ? `/world?building=${encodeURIComponent(selectedProject.buildingId)}`
                              : `/world?district=${encodeURIComponent(selectedProject.districtId)}`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-cyan-300 flex items-center gap-1.5"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>View in 3D</span>
                      </button>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {selectedProject.description}
                    </p>

                    <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                      <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase">Target Structure</div>
                        <div className="text-white font-bold mt-1">
                          {selectedProject.buildingId
                            ? buildingNameById.get(selectedProject.buildingId) ??
                              selectedProject.buildingId
                            : `${selectedProject.districtId} Grid`}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase">Development State</div>
                        <div className="text-cyan-300 font-bold mt-1">
                          {selectedProject.visualStateLabel}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase">Completion Bonus</div>
                        <div className="text-emerald-300 font-bold mt-1">
                          +{selectedProject.xpRewardPool} XP / +{selectedProject.ccRewardPool} CC
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400 uppercase">Remaining Target</div>
                        <div className="text-amber-300 font-bold mt-1">
                          {selectedProject.remainingContribution.toLocaleString()} pts
                        </div>
                      </div>
                    </div>

                    {selectedProject.status === 'ACTIVE' && user?.citizen ? (
                      <form
                        onSubmit={handleContribute}
                        className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3"
                      >
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-white font-bold flex items-center gap-1.5">
                            <Layers className="w-4 h-4 text-amber-400" />
                            Allocate Colony Credits (1 CC = 10 Dev Pts + 2 XP)
                          </span>
                          <span className="text-amber-300">
                            Available: {user.citizen.colonyCredits ?? 0} CC
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <input
                            type="number"
                            min={10}
                            max={250}
                            step={5}
                            value={ccSpend}
                            onChange={(e) => setCcSpend(Number(e.target.value) || 10)}
                            className="w-28 px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-sm font-mono text-white"
                          />
                          <span className="text-xs font-mono text-slate-400">
                            = <strong className="text-cyan-300">{ccSpend * 10}</strong> dev pts ·{' '}
                            <strong className="text-emerald-300">+{ccSpend * 2} XP</strong>
                          </span>
                        </div>

                        <input
                          type="text"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Optional engineering note..."
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-white placeholder-slate-600"
                        />

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 disabled:opacity-50 text-slate-950 font-chakra text-sm font-bold tracking-wider uppercase flex items-center justify-center gap-2"
                        >
                          <Coins className="w-4 h-4" />
                          <span>{submitting ? 'ALLOCATING...' : `CONTRIBUTE ${ccSpend} CC`}</span>
                        </button>
                      </form>
                    ) : selectedProject.status === 'COMPLETED' ? (
                      <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-800/70 text-xs font-mono text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>Project completed! District infrastructure level upgraded.</span>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono text-slate-400">
                        Sign in as a verified LUNAR citizen to invest Colony Credits into expansion projects.
                      </div>
                    )}

                    {/* Contributors */}
                    {selectedProject.participants.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-800">
                        <div className="text-[11px] font-mono uppercase text-slate-400 font-semibold flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Top Project Contributors</span>
                        </div>
                        <div className="space-y-1.5">
                          {selectedProject.participants.slice(0, 6).map((p) => (
                            <button
                              key={p.citizenId}
                              type="button"
                              onClick={() => navigate(`/citizen/${p.citizenId}`)}
                              className="w-full px-3 py-2 rounded-xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800 flex items-center justify-between text-xs font-mono"
                            >
                              <span className="text-white font-bold">
                                {p.displayName}{' '}
                                <span className="text-slate-400 font-normal">({p.citizenId})</span>
                              </span>
                              <span className="text-amber-300 font-bold">
                                {p.totalContributed.toLocaleString()} pts
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Recent Civilization Milestones */}
        {overview && overview.recentMilestones.length > 0 && (
          <section className="bg-slate-950/85 border border-slate-800/90 rounded-2xl p-6 space-y-3">
            <h3 className="font-chakra text-base font-bold text-white uppercase flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Recent Civilization Milestones</span>
            </h3>
            <div className="space-y-2 font-mono text-xs">
              {overview.recentMilestones.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-white font-bold">{m.title}</div>
                    <div className="text-slate-400 text-[11px]">{m.description}</div>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {new Date(m.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};

export default ColonyExpansionPage;
