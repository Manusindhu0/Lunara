import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Coins,
  Compass,
  Flame,
  Info,
  Medal,
  RefreshCw,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { DEPARTMENTS } from '../data/departments';
import { phase4Api } from '../lib/phase4Api';
import { phase5Api } from '../lib/phase5Api';
import type { DistrictDevelopmentDTO, LeaderboardEntryDTO } from '../types/phase4';
import type { RecruitmentLeaderboardEntryDTO } from '../types/phase5';

type LeaderboardTab =
  | 'xp'
  | 'contribution'
  | 'missions'
  | 'infrastructure'
  | 'monthly'
  | 'recruitment'
  | 'departments'
  | 'districts';

export const LeaderboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<LeaderboardTab>('xp');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [recruitPeriod, setRecruitPeriod] = useState<'all' | 'monthly' | 'weekly'>('all');
  const [page, setPage] = useState(1);

  const [entries, setEntries] = useState<LeaderboardEntryDTO[]>([]);
  const [recruitmentEntries, setRecruitmentEntries] = useState<RecruitmentLeaderboardEntryDTO[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [deptRankings, setDeptRankings] = useState<
    Array<{
      rank: number;
      slug: string;
      name: string;
      districtId: string;
      accentColor: string;
      developmentLevel: number;
      totalContribution: number;
      citizenCount: number;
      completedMissionsCount: number;
      projectCount: number;
      headCitizen: { citizenId: string; displayName: string } | null;
    }>
  >([]);
  const [distRankings, setDistRankings] = useState<
    Array<DistrictDevelopmentDTO & { rank: number }>
  >([]);
  const [loading, setLoading] = useState(true);

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'departments') {
        const res = await phase4Api.getDepartmentLeaderboard();
        setDeptRankings(res.departments);
      } else if (tab === 'districts') {
        const res = await phase4Api.getDistrictLeaderboard();
        setDistRankings(res.districts);
      } else if (tab === 'recruitment') {
        const res = await phase5Api.getRecruitmentLeaderboard({
          period: recruitPeriod,
          page,
          limit: 20,
        });
        setRecruitmentEntries(res.entries);
        setTotalPages(res.pagination.totalPages);
      } else {
        const res = await phase4Api.getLeaderboard({
          category: tab,
          department: departmentFilter,
          page,
          limit: 20,
        });
        setEntries(res.entries);
        setTotalPages(res.pagination.totalPages);
      }
    } finally {
      setLoading(false);
    }
  }, [tab, departmentFilter, recruitPeriod, page]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 4 // LEADERBOARD" />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-amber-400 mb-1.5">
              <Trophy className="w-3.5 h-3.5" />
              <span>Verified Selenia Prime Rankings</span>
            </div>
            <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white">
              Colony Leaderboard
            </h1>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-[11px] font-mono text-slate-400 flex items-center gap-2 max-w-md">
            <Info className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              Rankings aggregate verified PostgreSQL citizens only. Simulation showcase crew (SIM-*) are excluded.
            </span>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                ['xp', 'Highest XP'],
                ['contribution', 'Highest Contribution'],
                ['missions', 'Most Missions'],
                ['infrastructure', 'Infrastructure'],
                ['monthly', 'Monthly (30d)'],
                ['recruitment', 'Recruitment'],
                ['departments', 'Departments'],
                ['districts', 'Districts'],
              ] as Array<[LeaderboardTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key);
                  setPage(1);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-mono uppercase tracking-wider whitespace-nowrap border transition-colors ${
                  tab === key
                    ? 'bg-amber-950/70 border-amber-500/70 text-amber-200 font-bold'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'recruitment' ? (
            <select
              value={recruitPeriod}
              onChange={(e) => {
                setRecruitPeriod(e.target.value as 'all' | 'monthly' | 'weekly');
                setPage(1);
              }}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-200"
            >
              <option value="all">Global (All-Time)</option>
              <option value="monthly">Monthly (30d)</option>
              <option value="weekly">Weekly (7d)</option>
            </select>
          ) : tab !== 'departments' && tab !== 'districts' && (
            <select
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-200"
            >
              <option value="ALL">All Departments</option>
              {Object.values(DEPARTMENTS).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Rankings Table */}
        <div className="bg-slate-950/90 border border-slate-800/90 rounded-2xl overflow-hidden shadow-2xl">
          {loading ? (
            <div className="p-10 text-center font-mono text-xs text-slate-400">
              <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin mx-auto mb-2" />
              Aggregating database rankings...
            </div>
          ) : tab === 'departments' ? (
            <div className="divide-y divide-slate-800/70">
              {deptRankings.map((d) => (
                <div
                  key={d.slug}
                  className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-900/50 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center font-chakra font-bold text-white">
                      #{d.rank}
                    </div>
                    <div>
                      <div className="font-chakra text-lg font-bold" style={{ color: d.accentColor }}>
                        {d.name}
                      </div>
                      <div className="text-xs font-mono text-slate-400">
                        {d.districtId} District •{' '}
                        {d.headCitizen
                          ? `Head: ${d.headCitizen.displayName} (${d.headCitizen.citizenId})`
                          : 'No Appointed Lead'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 font-mono text-xs">
                    <div>
                      <span className="text-slate-500 block text-[10px]">TIER</span>
                      <strong className="text-cyan-300">LVL {d.developmentLevel}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">CITIZENS</span>
                      <strong className="text-white">{d.citizenCount}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">CONTRIBUTION</span>
                      <strong className="text-amber-300">{d.totalContribution.toLocaleString()}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : tab === 'districts' ? (
            <div className="divide-y divide-slate-800/70">
              {distRankings.map((dist) => (
                <div
                  key={dist.districtId}
                  className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-900/50 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center font-chakra font-bold text-white">
                      #{dist.rank}
                    </div>
                    <div>
                      <div className="font-chakra text-lg font-bold text-white">
                        {dist.name} DISTRICT
                      </div>
                      <div className="text-xs font-mono text-emerald-300">{dist.statusLabel}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 font-mono text-xs">
                    <div>
                      <span className="text-slate-500 block text-[10px]">DEV LEVEL</span>
                      <strong className="text-cyan-300">LVL {dist.developmentLevel}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">INFRA SCORE</span>
                      <strong className="text-white">{dist.infrastructureScore}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">BUILT</span>
                      <strong className="text-emerald-300">{dist.completedProjectsCount}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/world?district=${dist.districtId}`)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 flex items-center gap-1"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>3D</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : tab === 'recruitment' ? (
            recruitmentEntries.length === 0 ? (
              <div className="p-10 text-center font-mono text-xs text-slate-400">
                No qualified recruitments recorded in this period yet. Invite colonists from /recruitment to rank!
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {recruitmentEntries.map((entry) => (
                  <button
                    key={entry.citizenId}
                    type="button"
                    onClick={() => navigate(`/citizen/${entry.citizenId}`)}
                    className="w-full text-left p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-900/60 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-9 h-9 rounded-xl border bg-slate-900 border-slate-800 text-amber-300 flex items-center justify-center font-chakra font-bold">
                        #{entry.rank}
                      </div>
                      <div
                        className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                        style={{ backgroundColor: entry.suitColor }}
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-chakra text-base font-bold text-white">
                            {entry.displayName}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                            {entry.citizenId}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-800/60 text-cyan-300">
                            {entry.recruitmentTitle}
                          </span>
                        </div>
                        <div className="text-xs font-mono text-slate-400">
                          @{entry.username} •{' '}
                          <span style={{ color: entry.departmentAccent }}>{entry.departmentName}</span>{' '}
                          • Recruitment Tier {entry.recruitmentLevel}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-6 font-mono text-xs">
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 uppercase block">
                          Qualified Recruits
                        </span>
                        <span className="text-base font-bold text-emerald-300">
                          {entry.qualifiedRecruits}
                        </span>
                      </div>
                      <div className="hidden sm:block text-right text-cyan-300">
                        <span className="text-[10px] text-slate-500 uppercase block">
                          Recruit XP
                        </span>
                        <span className="font-bold">{entry.recruitmentXp.toLocaleString()} XP</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : entries.length === 0 ? (
            <div className="p-10 text-center font-mono text-xs text-slate-400">
              No ranked citizen activity recorded yet for this category. Complete a mission to appear on the leaderboard!
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {entries.map((entry) => (
                <button
                  key={entry.citizenId}
                  type="button"
                  onClick={() => navigate(`/citizen/${entry.citizenId}`)}
                  className="w-full text-left p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-900/60 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center font-chakra font-bold ${
                        entry.rank === 1
                          ? 'bg-amber-950/80 border-amber-600 text-amber-300'
                          : entry.rank === 2
                            ? 'bg-slate-800 border-slate-500 text-slate-200'
                            : entry.rank === 3
                              ? 'bg-orange-950/60 border-orange-700 text-orange-300'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      #{entry.rank}
                    </div>

                    <div
                      className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: entry.suitColor }}
                    />

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-chakra text-base font-bold text-white">
                          {entry.displayName}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                          {entry.citizenId}
                        </span>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      </div>
                      <div className="text-xs font-mono text-slate-400">
                        @{entry.username} •{' '}
                        <span style={{ color: entry.departmentAccent }}>{entry.departmentName}</span> •
                        Level {entry.level}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 font-mono text-xs">
                    <div className="text-right">
                      <span className="text-[10px] text-slate-500 uppercase block">
                        {entry.metricLabel}
                      </span>
                      <span className="text-base font-bold text-amber-300">
                        {entry.metricValue.toLocaleString()}
                      </span>
                    </div>
                    <div className="hidden sm:block text-right text-slate-400">
                      <span className="text-[10px] text-slate-500 uppercase block">MISSIONS</span>
                      <span>{entry.missionsCompleted}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Pagination */}
        {tab !== 'departments' && tab !== 'districts' && totalPages > 1 && (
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

export default LeaderboardPage;
