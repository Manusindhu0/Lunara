import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Flame,
  Layers,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCitizen } from '../context/CitizenContext';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { BUILDINGS } from '../data/buildings';
import { DEPARTMENTS } from '../data/departments';
import { DISTRICTS } from '../data/districts';
import { isApiError } from '../lib/apiClient';
import { phase4Api } from '../lib/phase4Api';
import type { MissionDTO, MissionDifficulty, MissionStatus } from '../types/phase4';

type OverviewTab =
  | 'ALL'
  | 'AVAILABLE'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'UPCOMING'
  | 'EXPIRING'
  | 'MY';

const DIFFICULTY_BADGE: Record<MissionDifficulty, string> = {
  EASY: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60',
  MEDIUM: 'bg-cyan-950/70 text-cyan-300 border-cyan-800/60',
  HARD: 'bg-amber-950/70 text-amber-300 border-amber-800/60',
  ELITE: 'bg-rose-950/70 text-rose-300 border-rose-800/60',
};

const STATUS_BADGE: Record<MissionStatus, string> = {
  AVAILABLE: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60',
  ACTIVE: 'bg-cyan-950/70 text-cyan-300 border-cyan-800/60',
  COMPLETED: 'bg-indigo-950/70 text-indigo-300 border-indigo-800/60',
  UPCOMING: 'bg-amber-950/70 text-amber-300 border-amber-800/60',
  EXPIRED: 'bg-slate-900 text-slate-400 border-slate-700',
  CANCELLED: 'bg-rose-950/60 text-rose-300 border-rose-800/60',
};

export const MissionsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, refreshUser } = useAuth();
  const { refreshCitizens } = useCitizen();

  const [tab, setTab] = useState<OverviewTab>('ALL');
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState<string>(
    searchParams.get('department') ?? 'ALL'
  );
  const [difficultyFilter, setDifficultyFilter] = useState<string>('ALL');
  const [districtFilter, setDistrictFilter] = useState<string>(
    searchParams.get('district') ?? 'ALL'
  );
  const [sortBy, setSortBy] = useState<'newest' | 'rewards' | 'expiring'>('newest');

  const [missions, setMissions] = useState<MissionDTO[]>([]);
  const [myStats, setMyStats] = useState<{
    activeCount: number;
    completedCount: number;
    abandonedCount: number;
    totalCollaborativePoints: number;
  } | null>(null);
  const [selectedMission, setSelectedMission] = useState<MissionDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    title: string;
    xp?: number;
    cc?: number;
    achievements?: string[];
  } | null>(null);

  const [summaryInput, setSummaryInput] = useState('');
  const [evidenceInput, setEvidenceInput] = useState('');

  const buildingNameById = useMemo(
    () => new Map(BUILDINGS.map((b) => [b.id, b.name])),
    []
  );

  const loadMissions = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (tab === 'MY') {
        if (!user?.citizen) {
          setMissions([]);
          setMyStats(null);
          return;
        }
        const res = await phase4Api.getMyMissions();
        setMissions(res.missions);
        setMyStats(res.stats);
        setSelectedMission((prev) =>
          prev ? res.missions.find((m) => m.id === prev.id) ?? res.missions[0] ?? null : res.missions[0] ?? null
        );
        return;
      }

      const [listRes, myRes] = await Promise.all([
        phase4Api.listMissions({
          search: search.trim() || undefined,
          department: departmentFilter,
          difficulty: difficultyFilter,
          districtId: districtFilter,
          status: tab === 'ALL' ? 'ALL' : tab,
          sort: sortBy,
          limit: 40,
        }),
        user?.citizen ? phase4Api.getMyMissions().catch(() => null) : Promise.resolve(null),
      ]);

      setMissions(listRes.missions);
      if (myRes) setMyStats(myRes.stats);

      const requestedCode = searchParams.get('mission');
      setSelectedMission((prev) => {
        if (requestedCode) {
          const hit = listRes.missions.find(
            (m) => m.missionCode === requestedCode || m.id === requestedCode
          );
          if (hit) return hit;
        }
        if (prev) {
          return listRes.missions.find((m) => m.id === prev.id) ?? listRes.missions[0] ?? null;
        }
        return listRes.missions[0] ?? null;
      });
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Unable to load missions.');
    } finally {
      setIsLoading(false);
    }
  }, [
    tab,
    search,
    departmentFilter,
    difficultyFilter,
    districtFilter,
    sortBy,
    user?.citizen,
    searchParams,
  ]);

  useEffect(() => {
    void loadMissions();
  }, [loadMissions]);

  const syncSelected = (updated: MissionDTO) => {
    setSelectedMission(updated);
    setMissions((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleAccept = async () => {
    if (!selectedMission) return;
    setActionLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await phase4Api.acceptMission(selectedMission.id);
      syncSelected(res.mission);
      setFeedback({ title: `Mission ${res.mission.missionCode} accepted. Objectives active.` });
      await loadMissions();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Unable to accept mission.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAbandon = async () => {
    if (!selectedMission) return;
    setActionLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await phase4Api.abandonMission(selectedMission.id);
      syncSelected(res.mission);
      setFeedback({ title: `Mission ${res.mission.missionCode} abandoned.` });
      await loadMissions();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Unable to abandon mission.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleObjective = async (objectiveId: string, completed: boolean) => {
    if (!selectedMission) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await phase4Api.toggleObjective(selectedMission.id, objectiveId, completed);
      syncSelected(res.mission);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Unable to update objective.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitCompletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMission) return;
    setActionLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await phase4Api.submitMission(selectedMission.id, {
        summary: summaryInput,
        ...(evidenceInput.trim() ? { evidenceNotes: evidenceInput.trim() } : {}),
      });
      syncSelected(res.mission);
      setSummaryInput('');
      setEvidenceInput('');
      setFeedback({
        title:
          res.outcome === 'PENDING_REVIEW'
            ? 'Submission queued for Command approval.'
            : res.outcome === 'PROGRESS_LOGGED'
              ? 'Collaborative contribution batch verified!'
              : `Mission ${res.mission.missionCode} completed!`,
        xp: res.rewardsGranted.xp,
        cc: res.rewardsGranted.cc,
        achievements: res.unlockedAchievements.map((a) => a.name),
      });
      await Promise.all([refreshUser(), refreshCitizens(), loadMissions()]);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Submission failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const allObjectivesDone =
    selectedMission &&
    selectedMission.myParticipation &&
    selectedMission.objectives.every((o) =>
      selectedMission.myParticipation!.completedObjectiveIds.includes(o.id)
    );

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 4 // MISSION COMMAND" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header & Personal Mission Stats */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-1.5">
              <Target className="w-3.5 h-3.5" />
              <span>Selenia Prime Operations Center</span>
            </div>
            <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white tracking-wide">
              Colony Mission Terminal
            </h1>
            <p className="text-xs font-mono text-slate-400 mt-1">
              Execute individual EVA assignments and collaborative district projects to earn XP, Colony Credits, and unlock achievements.
            </p>
          </div>

          {user?.citizen ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
              <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Active</div>
                <div className="text-lg font-bold text-cyan-400">{myStats?.activeCount ?? 0}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Completed</div>
                <div className="text-lg font-bold text-emerald-400">{myStats?.completedCount ?? 0}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Collab Pts</div>
                <div className="text-lg font-bold text-amber-400">
                  {myStats?.totalCollaborativePoints ?? 0}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Citizen</div>
                <div className="text-sm font-bold text-white truncate">{user.citizen.citizenId}</div>
              </div>
            </div>
          ) : (
            <div className="bg-amber-950/40 border border-amber-800/60 rounded-xl px-4 py-3 text-xs font-mono text-amber-200 flex items-center gap-3">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Verify citizenship at{' '}
                <button
                  onClick={() => navigate('/citizenship')}
                  className="underline font-bold text-amber-300 hover:text-white"
                >
                  /citizenship
                </button>{' '}
                to accept and complete missions.
              </span>
            </div>
          )}
        </div>

        {/* Overview Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['ALL', 'All Missions'],
              ['AVAILABLE', 'Available'],
              ['ACTIVE', 'Active'],
              ['COMPLETED', 'Completed'],
              ['UPCOMING', 'Upcoming'],
              ['EXPIRING', 'Expiring Soon'],
              ['MY', 'My Missions'],
            ] as Array<[OverviewTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono uppercase tracking-wider whitespace-nowrap border transition-colors ${
                tab === key
                  ? 'bg-cyan-950/90 border-cyan-600/70 text-cyan-200 font-bold'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search & Filters */}
        {tab !== 'MY' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-950/80 border border-slate-800/90 rounded-2xl p-4 font-mono text-xs">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search mission code, title, or briefing..."
                className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="ALL">All Departments</option>
              <option value="OPEN">Open (Any Dept)</option>
              {Object.values(DEPARTMENTS).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="ALL">All Difficulties</option>
              <option value="EASY">EASY (50 XP / 25 CC)</option>
              <option value="MEDIUM">MEDIUM (150 XP / 75 CC)</option>
              <option value="HARD">HARD (300 XP / 150 CC)</option>
              <option value="ELITE">ELITE (600 XP / 300 CC)</option>
            </select>

            <div className="flex gap-2">
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                <option value="ALL">All Districts</option>
                {Object.keys(DISTRICTS).map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'rewards' | 'expiring')}
                className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-slate-200 focus:outline-none focus:border-cyan-500"
                title="Sort Missions"
              >
                <option value="newest">Newest</option>
                <option value="rewards">Top Rewards</option>
                <option value="expiring">Expiring</option>
              </select>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-800/70 text-xs font-mono text-rose-200 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-700/70 text-xs font-mono text-emerald-100 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-emerald-300">
              <ShieldCheck className="w-4 h-4" />
              <span>{feedback.title}</span>
            </div>
            {(feedback.xp || feedback.cc) ? (
              <div className="text-slate-200">
                Rewards credited: <strong className="text-cyan-300">+{feedback.xp ?? 0} XP</strong> ·{' '}
                <strong className="text-amber-300">+{feedback.cc ?? 0} CC</strong>
              </div>
            ) : null}
            {feedback.achievements && feedback.achievements.length > 0 && (
              <div className="text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Unlocked Achievements: {feedback.achievements.join(', ')}</span>
              </div>
            )}
          </div>
        )}

        {/* Mission Grid + Details Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Mission List */}
          <div className="lg:col-span-5 space-y-3">
            {isLoading ? (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-8 text-center font-mono text-xs text-slate-400">
                <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin mx-auto mb-2" />
                Loading mission registry...
              </div>
            ) : missions.length === 0 ? (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-8 text-center font-mono text-xs text-slate-400">
                No missions match the selected filters.
              </div>
            ) : (
              missions.map((mission) => {
                const isSelected = selectedMission?.id === mission.id;
                return (
                  <button
                    key={mission.id}
                    type="button"
                    onClick={() => {
                      setSelectedMission(mission);
                      setError(null);
                      setFeedback(null);
                    }}
                    className={`w-full text-left rounded-2xl p-4 border transition-all ${
                      isSelected
                        ? 'bg-slate-900/95 border-cyan-500/70 shadow-lg shadow-cyan-950/30'
                        : 'bg-slate-950/85 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 font-mono text-[10px]">
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 font-bold">
                          {mission.missionCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${
                            DIFFICULTY_BADGE[mission.difficulty]
                          }`}
                        >
                          {mission.difficulty}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                          {mission.missionType}
                        </span>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold ${
                          STATUS_BADGE[mission.status]
                        }`}
                      >
                        {mission.status}
                      </span>
                    </div>

                    <h3 className="font-chakra text-base font-bold text-white leading-snug">
                      {mission.title}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {mission.description}
                    </p>

                    <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex items-center justify-between text-[11px] font-mono">
                      <div className="flex items-center gap-3">
                        <span className="text-cyan-300 flex items-center gap-1">
                          <Flame className="w-3 h-3" />+{mission.xpReward} XP
                        </span>
                        <span className="text-amber-300 flex items-center gap-1">
                          <Coins className="w-3 h-3" />+{mission.ccReward} CC
                        </span>
                      </div>
                      <div className="text-slate-400">
                        {mission.districtId} •{' '}
                        {mission.department ? mission.department.name : 'All Depts'}
                      </div>
                    </div>

                    {mission.myParticipation && (
                      <div className="mt-2 text-[10px] font-mono text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>YOUR STATUS: {mission.myParticipation.status}</span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Right: Selected Mission Detail & Action Console */}
          <div className="lg:col-span-7">
            {!selectedMission ? (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-500">
                Select a mission to inspect objectives, rewards, and operational details.
              </div>
            ) : (
              <div className="bg-slate-950/90 border border-slate-800/90 rounded-2xl p-6 space-y-6 shadow-2xl">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] mb-2">
                      <span className="px-2.5 py-0.5 rounded bg-cyan-950/80 border border-cyan-800/70 text-cyan-300 font-bold">
                        {selectedMission.missionCode}
                      </span>
                      <span className="px-2.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                        {selectedMission.category}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded border font-semibold ${
                          DIFFICULTY_BADGE[selectedMission.difficulty]
                        }`}
                      >
                        {selectedMission.difficulty}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded border font-semibold ${
                          STATUS_BADGE[selectedMission.status]
                        }`}
                      >
                        {selectedMission.status}
                      </span>
                    </div>

                    <h2 className="font-chakra text-2xl font-bold text-white">
                      {selectedMission.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        selectedMission.buildingId
                          ? `/world?building=${encodeURIComponent(selectedMission.buildingId)}`
                          : `/world?district=${encodeURIComponent(selectedMission.districtId)}`
                      )
                    }
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-cyan-300 transition-colors"
                  >
                    <Compass className="w-4 h-4" />
                    <span>Locate in 3D World</span>
                  </button>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">
                  {selectedMission.description}
                </p>

                {/* Key Metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                  <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[10px] text-slate-400 uppercase">Rewards</div>
                    <div className="text-cyan-300 font-bold mt-1">
                      +{selectedMission.xpReward} XP / +{selectedMission.ccReward} CC
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[10px] text-slate-400 uppercase">Department</div>
                    <div className="text-white font-bold mt-1">
                      {selectedMission.department?.name ?? 'Open (All)'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[10px] text-slate-400 uppercase">Location</div>
                    <div className="text-white font-bold mt-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span className="truncate">
                        {selectedMission.buildingId
                          ? buildingNameById.get(selectedMission.buildingId) ??
                            selectedMission.districtId
                          : selectedMission.districtId}
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                    <div className="text-[10px] text-slate-400 uppercase">Participants</div>
                    <div className="text-white font-bold mt-1 flex items-center gap-1">
                      <Users className="w-3 h-3 text-indigo-400" />
                      <span>
                        {selectedMission.participantCount}
                        {selectedMission.maxParticipants
                          ? ` / ${selectedMission.maxParticipants}`
                          : ''}
                      </span>
                    </div>
                  </div>
                </div>

                {selectedMission.expiresAt && (
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Deadline: {new Date(selectedMission.expiresAt).toLocaleString()}
                    </span>
                  </div>
                )}

                {/* Collaborative Progress Bar */}
                {selectedMission.missionType === 'COLLABORATIVE' && (
                  <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2.5 font-mono">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-cyan-300 font-bold uppercase flex items-center gap-1.5">
                        <Layers className="w-4 h-4" />
                        Collective Mission Progress
                      </span>
                      <span className="text-white font-bold">
                        {selectedMission.progressPercent}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-500"
                        style={{ width: `${selectedMission.progressPercent}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>
                        Current: <strong className="text-white">{selectedMission.currentContribution.toLocaleString()}</strong> pts
                      </span>
                      <span>
                        Remaining: <strong className="text-amber-300">{selectedMission.remainingContribution.toLocaleString()}</strong> /{' '}
                        {selectedMission.requiredContribution.toLocaleString()} pts
                      </span>
                    </div>
                  </div>
                )}

                {/* Objectives Checklist */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-semibold">
                      Mission Objectives ({selectedMission.objectives.length})
                    </div>
                    {selectedMission.objectives.some((o) =>
                      o.objectiveType?.startsWith('RECRUITMENT_')
                    ) && (
                      <button
                        type="button"
                        onClick={() => navigate('/recruitment')}
                        className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 underline"
                      >
                        Open Recruitment Center →
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {selectedMission.objectives.map((obj) => {
                      const isDone =
                        selectedMission.myParticipation?.completedObjectiveIds.includes(
                          obj.id
                        ) ?? false;
                      const isAutoTracked = Boolean(obj.objectiveType?.startsWith('RECRUITMENT_'));
                      const canToggle =
                        selectedMission.myParticipation?.status === 'ACTIVE' &&
                        !isAutoTracked &&
                        !actionLoading;

                      return (
                        <div
                          key={obj.id}
                          onClick={() => {
                            if (canToggle) {
                              void handleToggleObjective(obj.id, !isDone);
                            }
                          }}
                          className={`p-3 rounded-xl border flex items-start gap-3 transition-colors ${
                            canToggle ? 'cursor-pointer hover:border-cyan-600/70' : ''
                          } ${
                            isDone
                              ? 'bg-emerald-950/30 border-emerald-800/70'
                              : 'bg-slate-900/60 border-slate-800'
                          }`}
                        >
                          <div
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                              isDone
                                ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                                : 'border-slate-600 bg-slate-950'
                            }`}
                          >
                            {isDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-chakra font-bold text-white">
                                {obj.title}
                              </span>
                              {isAutoTracked && (
                                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-950/80 border border-cyan-800/60 text-cyan-300">
                                  AUTO-TRACKED REFERRALS
                                </span>
                              )}
                            </div>
                            {obj.description && (
                              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                                {obj.description}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Action Bar */}
                {user?.citizen && (
                  <div className="pt-4 border-t border-slate-800 space-y-4">
                    {!selectedMission.myParticipation ||
                    selectedMission.myParticipation.status === 'ABANDONED' ? (
                      <button
                        type="button"
                        disabled={
                          actionLoading ||
                          (selectedMission.status !== 'AVAILABLE' &&
                            selectedMission.status !== 'ACTIVE')
                        }
                        onClick={handleAccept}
                        className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white font-chakra text-sm font-bold tracking-wider uppercase transition-all"
                      >
                        {actionLoading ? 'PROCESSING...' : 'ACCEPT MISSION'}
                      </button>
                    ) : selectedMission.myParticipation.status === 'ACTIVE' ? (
                      <form onSubmit={handleSubmitCompletion} className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-mono text-slate-300 uppercase mb-1">
                            Field Operation Log (Required to Submit)
                          </label>
                          <textarea
                            rows={2}
                            required
                            minLength={8}
                            value={summaryInput}
                            onChange={(e) => setSummaryInput(e.target.value)}
                            placeholder="Summarize measurements, repairs, or exploration telemetry..."
                            className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs font-mono text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                        <input
                          type="text"
                          value={evidenceInput}
                          onChange={(e) => setEvidenceInput(e.target.value)}
                          placeholder="Optional coordinates / sensor log notes"
                          className="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-mono text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                        />

                        <div className="flex flex-wrap gap-3">
                          <button
                            type="submit"
                            disabled={actionLoading || !allObjectivesDone}
                            className="flex-1 py-3 px-5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white font-chakra text-sm font-bold tracking-wider uppercase flex items-center justify-center gap-2 transition-all"
                          >
                            <Send className="w-4 h-4" />
                            <span>
                              {selectedMission.missionType === 'COLLABORATIVE'
                                ? 'SUBMIT WORK BATCH'
                                : 'SUBMIT COMPLETION'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={handleAbandon}
                            className="px-4 py-3 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-700 text-xs font-mono text-slate-300 hover:text-rose-200 transition-colors"
                          >
                            ABANDON
                          </button>
                        </div>

                        {!allObjectivesDone && (
                          <div className="text-[11px] font-mono text-amber-300">
                            Check off all objectives above before submitting completion.
                          </div>
                        )}
                      </form>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-indigo-950/40 border border-indigo-800/70 text-xs font-mono text-indigo-200 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-indigo-400" />
                        <span>
                          You completed this mission on{' '}
                          {selectedMission.myParticipation.completedAt
                            ? new Date(
                                selectedMission.myParticipation.completedAt
                              ).toLocaleDateString()
                            : 'record'}
                          .
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Participants List */}
                {selectedMission.participants.length > 0 && (
                  <div className="pt-4 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-mono uppercase text-slate-400 font-semibold">
                      Mission Participants ({selectedMission.participants.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedMission.participants.map((p) => (
                        <button
                          key={p.citizenId}
                          type="button"
                          onClick={() => navigate(`/citizen/${p.citizenId}`)}
                          className="p-2.5 rounded-xl bg-slate-900/70 hover:bg-slate-900 border border-slate-800 flex items-center justify-between text-left text-xs font-mono"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: p.suitColor }}
                            />
                            <span className="text-white font-bold truncate">
                              {p.displayName}
                            </span>
                          </div>
                          <span className="text-cyan-400 shrink-0">
                            {p.contributedAmount > 0 ? `${p.contributedAmount} pts` : p.status}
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
      </main>
    </div>
  );
};

export default MissionsPage;
