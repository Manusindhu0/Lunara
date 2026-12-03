import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Hammer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Target,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { BUILDINGS } from '../data/buildings';
import { DEPARTMENTS } from '../data/departments';
import { DISTRICTS } from '../data/districts';
import { isApiError } from '../lib/apiClient';
import { phase4Api } from '../lib/phase4Api';
import { phase5Api } from '../lib/phase5Api';
import type { HeldReferralAdminDTO } from '../types/phase5';

type AdminTab = 'MISSIONS' | 'PROJECTS' | 'GOVERNANCE' | 'LEDGER' | 'REFERRALS';

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState<AdminTab>('MISSIONS');
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof phase4Api.getAdminOverview>
  > | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Mission create form
  const [mTitle, setMTitle] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mCategory, setMCategory] = useState('ENGINEERING');
  const [mType, setMType] = useState('INDIVIDUAL');
  const [mDiff, setMDiff] = useState('MEDIUM');
  const [mDept, setMDept] = useState<string>('ALL');
  const [mDistrict, setMDistrict] = useState('FORGE');
  const [mBuilding, setMBuilding] = useState('');
  const [mReqContrib, setMReqContrib] = useState(5000);
  const [mRequiresReview, setMRequiresReview] = useState(false);
  const [mObj1, setMObj1] = useState('');
  const [mObj2, setMObj2] = useState('');

  // Project create form
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pDistrict, setPDistrict] = useState('FORGE');
  const [pDept, setPDept] = useState('ENGINEERING');
  const [pType, setPType] = useState('INFRASTRUCTURE');
  const [pRequired, setPRequired] = useState(10000);

  // Governance forms
  const [headDept, setHeadDept] = useState('ENGINEERING');
  const [headCitizenId, setHeadCitizenId] = useState('');

  // Referral admin state
  const [heldReferrals, setHeldReferrals] = useState<HeldReferralAdminDTO[]>([]);
  const [heldFilter, setHeldFilter] = useState<'HELD' | 'ALL_SUSPICIOUS'>('HELD');
  const [heldLoading, setHeldLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState('');

  const loadHeldReferrals = useCallback(async (filter: 'HELD' | 'ALL_SUSPICIOUS') => {
    setHeldLoading(true);
    try {
      const data = await phase5Api.adminListHeldReferrals({ limit: 50, statusFilter: filter });
      setHeldReferrals(data.referrals);
    } catch {
      // silently ignore — main error state covers auth failures
    } finally {
      setHeldLoading(false);
    }
  }, []);

  const handleReview = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    if (!reviewReason.trim()) {
      setError('Please provide a reason before approving or rejecting.');
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      const res = await phase5Api.adminReviewReferral(id, { decision, reason: reviewReason.trim() });
      setSuccess(`Referral ${res.referralId} → ${res.status}`);
      setReviewingId(null);
      setReviewReason('');
      void loadHeldReferrals(heldFilter);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Review failed.');
    }
  };

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await phase4Api.getAdminOverview();
      setOverview(data);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Admin clearance required.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      void loadAdmin();
    } else {
      setLoading(false);
    }
  }, [user?.role, loadAdmin]);

  useEffect(() => {
    if (tab === 'REFERRALS' && user?.role === 'ADMIN') {
      void loadHeldReferrals(heldFilter);
    }
  }, [tab, heldFilter, user?.role, loadHeldReferrals]);

  if (user?.role !== 'ADMIN') {
    return (
      <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
        <ColonySubpageNav titleBadge="RESTRICTED // COMMAND" />
        <main className="max-w-xl mx-auto px-6 py-20 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-950/70 border border-rose-800 flex items-center justify-center mx-auto text-rose-400">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h1 className="font-chakra text-2xl font-bold text-white">
            Administrator Clearance Required
          </h1>
          <p className="text-xs font-mono text-slate-400">
            Only accounts with authorized ADMIN role may manage missions, expansion projects, department leadership, and moderation logs.
          </p>
        </main>
      </div>
    );
  }

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const objectives = [mObj1, mObj2]
        .map((t) => t.trim())
        .filter(Boolean)
        .map((title) => ({ title }));

      const res = await phase4Api.adminCreateMission({
        title: mTitle,
        description: mDesc,
        category: mCategory,
        missionType: mType,
        difficulty: mDiff,
        departmentSlug: mDept === 'ALL' ? null : mDept,
        districtId: mDistrict,
        buildingId: mBuilding || null,
        requiredContribution: mType === 'COLLABORATIVE' ? mReqContrib : 0,
        requiresReview: mRequiresReview,
        objectives: objectives.length > 0 ? objectives : [{ title: 'Complete field objective' }],
      });
      setSuccess(`Mission ${res.mission.missionCode} published.`);
      setMTitle('');
      setMDesc('');
      setMObj1('');
      setMObj2('');
      await loadAdmin();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Failed to create mission.');
    }
  };

  const handleReviewSubmission = async (
    missionId: string,
    submissionId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    setError(null);
    setSuccess(null);
    try {
      await phase4Api.adminReviewSubmission(missionId, { submissionId, decision });
      setSuccess(`Submission ${decision}.`);
      await loadAdmin();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Review failed.');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await phase4Api.adminCreateProject({
        title: pTitle,
        description: pDesc,
        districtId: pDistrict,
        departmentSlug: pDept,
        contributionType: pType,
        requiredContribution: pRequired,
      });
      setSuccess(`Development project ${res.project.projectCode} created.`);
      setPTitle('');
      setPDesc('');
      await loadAdmin();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Failed to create project.');
    }
  };

  const handleAssignHead = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await phase4Api.adminAssignDepartmentHead(
        headDept,
        headCitizenId.trim() ? headCitizenId.trim().toUpperCase() : null
      );
      setSuccess(`Updated leadership for ${headDept}.`);
      setHeadCitizenId('');
      await loadAdmin();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Failed to assign department head.');
    }
  };

  const handleToggleSuspend = async (citizenId: string, currentlySuspended: boolean) => {
    setError(null);
    setSuccess(null);
    try {
      await phase4Api.adminSuspendCitizenMissions(
        citizenId,
        !currentlySuspended,
        !currentlySuspended ? 'Admin moderation review' : 'Clearance restored'
      );
      setSuccess(`Updated mission privileges for ${citizenId}.`);
      await loadAdmin();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Failed to update citizen status.');
    }
  };

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans">
      <ColonySubpageNav titleBadge="PHASE 4 // COMMAND ADMIN" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-amber-400 mb-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Authorized Colony Command Console</span>
            </div>
            <h1 className="font-chakra text-3xl font-bold text-white">
              Mission, Expansion & Governance Control
            </h1>
          </div>

          <button
            type="button"
            onClick={() => void loadAdmin()}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync Console</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['MISSIONS', 'Missions & Reviews', Target],
              ['PROJECTS', 'Development Projects', Hammer],
              ['GOVERNANCE', 'Dept Heads & Moderation', Users],
              ['LEDGER', 'Rewards & Audit Log', ShieldCheck],
              ['REFERRALS', 'Referral Review', UserCheck],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono flex items-center gap-1.5 border ${
                tab === key
                  ? 'bg-amber-950/70 border-amber-500/70 text-amber-200 font-bold'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-800 text-xs font-mono text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-700 text-xs font-mono text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {tab === 'MISSIONS' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateMission}
              className="lg:col-span-6 bg-slate-950 border border-slate-800 rounded-2xl p-6 space-y-3 font-mono text-xs"
            >
              <h2 className="font-chakra text-lg font-bold text-white uppercase">
                Publish New Mission
              </h2>
              <input
                required
                minLength={4}
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="Mission title"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
              />
              <textarea
                required
                minLength={12}
                rows={3}
                value={mDesc}
                onChange={(e) => setMDesc(e.target.value)}
                placeholder="Mission operational briefing..."
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={mCategory}
                  onChange={(e) => setMCategory(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                >
                  {[
                    'EXPLORATION',
                    'ENGINEERING',
                    'BIOSCIENCE',
                    'RESEARCH',
                    'SECURITY',
                    'COMMUNICATIONS',
                    'COMMUNITY',
                  ].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={mDiff}
                  onChange={(e) => setMDiff(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                >
                  <option value="EASY">EASY (50 XP / 25 CC)</option>
                  <option value="MEDIUM">MEDIUM (150 XP / 75 CC)</option>
                  <option value="HARD">HARD (300 XP / 150 CC)</option>
                  <option value="ELITE">ELITE (600 XP / 300 CC)</option>
                </select>
                <select
                  value={mType}
                  onChange={(e) => setMType(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                >
                  <option value="INDIVIDUAL">INDIVIDUAL</option>
                  <option value="COLLABORATIVE">COLLABORATIVE</option>
                </select>
                <select
                  value={mDept}
                  onChange={(e) => setMDept(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                >
                  <option value="ALL">Open (Any Department)</option>
                  {Object.values(DEPARTMENTS).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={mDistrict}
                  onChange={(e) => setMDistrict(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                >
                  {Object.keys(DISTRICTS).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={mBuilding}
                  onChange={(e) => setMBuilding(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                >
                  <option value="">District-wide</option>
                  {BUILDINGS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              {mType === 'COLLABORATIVE' && (
                <input
                  type="number"
                  min={500}
                  value={mReqContrib}
                  onChange={(e) => setMReqContrib(Number(e.target.value) || 5000)}
                  placeholder="Required collective contribution"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
                />
              )}
              <input
                required
                value={mObj1}
                onChange={(e) => setMObj1(e.target.value)}
                placeholder="Objective 1 (e.g. Inspect solar bus)"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
              />
              <input
                value={mObj2}
                onChange={(e) => setMObj2(e.target.value)}
                placeholder="Objective 2 (optional)"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
              />
              <label className="flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={mRequiresReview}
                  onChange={(e) => setMRequiresReview(e.target.checked)}
                />
                <span>Require manual Command submission review</span>
              </label>
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-chakra font-bold uppercase"
              >
                Publish Mission
              </button>
            </form>

            <div className="lg:col-span-6 bg-slate-950 border border-slate-800 rounded-2xl p-6 space-y-3 font-mono text-xs">
              <h2 className="font-chakra text-lg font-bold text-white uppercase">
                Pending Submission Reviews ({overview?.pendingSubmissions.length ?? 0})
              </h2>
              {(overview?.pendingSubmissions.length ?? 0) === 0 ? (
                <div className="text-slate-500 py-6 text-center">
                  No mission submissions awaiting review.
                </div>
              ) : (
                overview?.pendingSubmissions.map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2"
                  >
                    <div className="flex justify-between">
                      <span className="text-cyan-300 font-bold">
                        {s.mission.missionCode} — {s.citizen.displayName} ({s.citizen.citizenId})
                      </span>
                      <span className="text-amber-300">{s.mission.difficulty}</span>
                    </div>
                    <p className="text-slate-300">{s.summary}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewSubmission(s.mission.id, s.id, 'APPROVED')}
                        className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewSubmission(s.mission.id, s.id, 'REJECTED')}
                        className="px-3 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 text-white font-bold"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'PROJECTS' && (
          <form
            onSubmit={handleCreateProject}
            className="max-w-xl bg-slate-950 border border-slate-800 rounded-2xl p-6 space-y-3 font-mono text-xs"
          >
            <h2 className="font-chakra text-lg font-bold text-white uppercase">
              Create Colony Development Project
            </h2>
            <input
              required
              minLength={4}
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Project title"
              className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
            />
            <textarea
              required
              minLength={12}
              rows={3}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              placeholder="Infrastructure expansion scope..."
              className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={pDistrict}
                onChange={(e) => setPDistrict(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
              >
                {Object.keys(DISTRICTS).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={pDept}
                onChange={(e) => setPDept(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
              >
                {Object.values(DEPARTMENTS).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={pType}
                onChange={(e) => setPType(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
              >
                {[
                  'INFRASTRUCTURE',
                  'ENERGY',
                  'AGRICULTURE',
                  'RESEARCH',
                  'SECURITY',
                  'COMMUNICATIONS',
                  'COMMUNITY',
                ].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={500}
                value={pRequired}
                onChange={(e) => setPRequired(Number(e.target.value) || 5000)}
                placeholder="Required pts"
                className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-chakra font-bold uppercase"
            >
              Launch Development Project
            </button>
          </form>
        )}

        {tab === 'GOVERNANCE' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 font-mono text-xs">
            <form
              onSubmit={handleAssignHead}
              className="bg-slate-950 border border-slate-800 rounded-2xl p-6 space-y-3"
            >
              <h2 className="font-chakra text-lg font-bold text-white uppercase">
                Appoint Department Lead
              </h2>
              <select
                value={headDept}
                onChange={(e) => setHeadDept(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
              >
                {Object.values(DEPARTMENTS).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <input
                value={headCitizenId}
                onChange={(e) => setHeadCitizenId(e.target.value)}
                placeholder="Citizen ID (e.g. LUN-00001) or blank to clear"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-white"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-chakra font-bold uppercase"
              >
                Save Department Appointment
              </button>
            </form>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 space-y-2">
              <h2 className="font-chakra text-lg font-bold text-white uppercase">
                Citizen Moderation ({overview?.citizens.length ?? 0})
              </h2>
              <div className="max-h-72 overflow-y-auto space-y-2">
                {(overview?.citizens ?? []).map((c) => (
                  <div
                    key={c.citizenId}
                    className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-white font-bold">
                        {c.displayName} ({c.citizenId})
                      </div>
                      <div className="text-slate-400">
                        {c.department} • LVL {c.level} • {c.colonyCredits} CC
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleSuspend(c.citizenId, c.missionSuspended)}
                      className={`px-2.5 py-1 rounded-lg border font-bold ${
                        c.missionSuspended
                          ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                          : 'bg-rose-950/70 border-rose-700 text-rose-300'
                      }`}
                    >
                      {c.missionSuspended ? 'Restore' : 'Suspend'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'LEDGER' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 font-mono text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-2">
              <h3 className="font-chakra text-base font-bold text-white uppercase">
                Recent Reward Ledger
              </h3>
              <div className="max-h-96 overflow-y-auto space-y-2">
                {(overview?.recentRewards ?? []).map((r) => (
                  <div key={r.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="flex justify-between">
                      <span className="text-white font-bold">{r.citizenId}</span>
                      <span className={r.amount >= 0 ? 'text-emerald-300' : 'text-amber-300'}>
                        {r.amount >= 0 ? `+${r.amount}` : r.amount} {r.transactionType}
                      </span>
                    </div>
                    <div className="text-slate-400 text-[11px]">{r.reason}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-2">
              <h3 className="font-chakra text-base font-bold text-white uppercase">
                Admin Audit Trail
              </h3>
              <div className="max-h-96 overflow-y-auto space-y-2">
                {(overview?.auditLogs ?? []).map((a) => (
                  <div key={a.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="flex justify-between">
                      <span className="text-amber-300 font-bold">{a.action}</span>
                      <span className="text-slate-500">
                        {new Date(a.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      Actor: {a.actorEmail} • Target: {a.targetType}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── REFERRALS TAB ─────────────────────────────────────────────── */}
        {tab === 'REFERRALS' && (
          <div className="space-y-6">
            {/* Header + filter */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-chakra text-lg font-bold text-white uppercase tracking-wider">
                  Referral Anti-Fraud Review
                </h2>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  Approve legitimate held referrals or permanently reject fraudulent ones.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={heldFilter}
                  onChange={(e) => setHeldFilter(e.target.value as 'HELD' | 'ALL_SUSPICIOUS')}
                  className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-slate-200"
                >
                  <option value="HELD">Reward-Held</option>
                  <option value="ALL_SUSPICIOUS">All Suspicious</option>
                </select>
                <button
                  type="button"
                  onClick={() => loadHeldReferrals(heldFilter)}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-white"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {heldLoading ? (
              <div className="text-center py-16 text-slate-500 font-mono text-sm">
                Loading flagged referrals…
              </div>
            ) : heldReferrals.length === 0 ? (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center">
                <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
                <p className="text-emerald-300 font-chakra font-bold uppercase text-sm">
                  No referrals require review
                </p>
                <p className="text-slate-500 text-xs font-mono mt-1">
                  All referrals are clean or already processed.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {heldReferrals.map((r) => (
                  <div
                    key={r.id}
                    className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3"
                  >
                    {/* Row 1 — identities */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider">
                          Referrer
                        </div>
                        <div className="text-white font-bold font-chakra">
                          {r.referrer.displayName}{' '}
                          <span className="text-slate-400 font-normal text-xs">
                            ({r.referrer.citizenId})
                          </span>
                        </div>
                        <div className="text-slate-400 text-xs font-mono">
                          {r.referrer.department ?? '—'}
                        </div>
                      </div>

                      <div className="space-y-0.5 text-right">
                        <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider">
                          Referred
                        </div>
                        {r.referred ? (
                          <>
                            <div className="text-white font-bold font-chakra">
                              {r.referred.displayName ?? r.referred.email}
                              {r.referred.citizenId && (
                                <span className="text-slate-400 font-normal text-xs ml-1">
                                  ({r.referred.citizenId})
                                </span>
                              )}
                            </div>
                            <div className="text-slate-400 text-xs font-mono">
                              {r.referred.department ?? 'No citizenship yet'}
                            </div>
                          </>
                        ) : (
                          <div className="text-slate-500 text-xs font-mono">Not registered</div>
                        )}
                      </div>
                    </div>

                    {/* Row 2 — status badges + fraud flags */}
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-300">
                        STATUS: {r.status}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-mono ${
                          r.rewardStatus === 'HELD'
                            ? 'bg-amber-950/50 border-amber-700 text-amber-300'
                            : r.rewardStatus === 'REVOKED'
                              ? 'bg-rose-950/50 border-rose-700 text-rose-300'
                              : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        REWARD: {r.rewardStatus}
                      </span>
                      {r.fraudFlags.map((flag) => (
                        <span
                          key={flag}
                          className="px-2 py-0.5 rounded bg-rose-950/40 border border-rose-800/70 text-[10px] font-mono text-rose-300"
                        >
                          ⚑ {flag}
                        </span>
                      ))}
                      <span className="text-slate-500 text-[11px] font-mono ml-auto">
                        Code: {r.referralCode} ·{' '}
                        {new Date(r.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    {/* Row 3 — review panel (expanded for selected) */}
                    {r.status !== 'REJECTED' && r.rewardStatus !== 'REVOKED' && (
                      <div>
                        {reviewingId !== r.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setReviewingId(r.id);
                              setReviewReason('');
                              setError(null);
                              setSuccess(null);
                            }}
                            className="px-3 py-1.5 rounded-xl border border-amber-700/70 bg-amber-950/40 text-amber-300 text-xs font-mono hover:bg-amber-900/60 transition-colors"
                          >
                            Review this referral
                          </button>
                        ) : (
                          <div className="space-y-2 pt-1 border-t border-slate-800">
                            <input
                              type="text"
                              value={reviewReason}
                              onChange={(e) => setReviewReason(e.target.value)}
                              placeholder="Reason for decision (required)"
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-white placeholder:text-slate-600"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleReview(r.id, 'APPROVE')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-900/60 border border-emerald-600 text-emerald-200 text-xs font-mono hover:bg-emerald-800/60 transition-colors"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReview(r.id, 'REJECT')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-950/60 border border-rose-700 text-rose-200 text-xs font-mono hover:bg-rose-900/60 transition-colors"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewingId(null)}
                                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 text-xs font-mono hover:text-white transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Rejection note */}
                    {r.rejectionReason && (
                      <div className="text-xs font-mono text-rose-400 border-t border-slate-800 pt-2">
                        Rejected: {r.rejectionReason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminPage;
