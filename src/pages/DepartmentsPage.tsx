import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Building2,
  Compass,
  Hammer,
  RefreshCw,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { phase4Api } from '../lib/phase4Api';
import type { DepartmentOverviewDTO } from '../types/phase4';

export const DepartmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const [overviews, setOverviews] = useState<DepartmentOverviewDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    phase4Api
      .getDepartmentOverviews()
      .then((res) => setOverviews(res.overviews))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="h-screen overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 4 // DEPARTMENTS" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-1.5">
            <Building2 className="w-3.5 h-3.5" />
            <span>Six Official Colony Divisions</span>
          </div>
          <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white">
            Department Development
          </h1>
          <p className="text-xs font-mono text-slate-400 mt-1">
            Inspect active personnel, appointed leads, development tiers, collaborative projects, and department operations.
          </p>
        </div>

        {loading ? (
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400 mx-auto mb-2" />
            Loading department divisions...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {overviews.map((dept) => (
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

                  <span className="px-3 py-1 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-cyan-300 font-bold">
                    TIER {dept.developmentLevel}
                  </span>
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
                            className="h-full bg-amber-400"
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
                <div className="flex gap-2.5 pt-2">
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
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default DepartmentsPage;
