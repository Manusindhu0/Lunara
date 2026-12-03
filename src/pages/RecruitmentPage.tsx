import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Activity,
  AlertCircle,
  Award,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Flame,
  Gift,
  Lock,
  MessageCircle,
  QrCode,
  RefreshCw,
  Rocket,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { ColonySubpageNav } from '../components/ui/ColonySubpageNav';
import { useAuth } from '../context/AuthContext';
import { phase5Api } from '../lib/phase5Api';
import type {
  RecruitEntryDTO,
  RecruitmentDashboardDTO,
  RecruitmentLeaderboardEntryDTO,
  ReferralStatusFilter,
} from '../types/phase5';

const STATUS_BADGE: Record<string, string> = {
  REGISTERED: 'bg-slate-800 text-slate-200 border-slate-700',
  VERIFICATION_PENDING: 'bg-amber-950/70 text-amber-300 border-amber-800/70',
  QUALIFIED: 'bg-cyan-950/70 text-cyan-300 border-cyan-800/70',
  REWARDED: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70',
  REJECTED: 'bg-rose-950/70 text-rose-300 border-rose-800/70',
};

const LEVEL_ICONS: Record<string, React.FC<{ className?: string }>> = {
  Compass,
  Users,
  Award,
  Rocket,
  Building2,
  Crown,
};

export const RecruitmentPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [dashboard, setDashboard] = useState<RecruitmentDashboardDTO | null>(null);
  const [recruits, setRecruits] = useState<RecruitEntryDTO[]>([]);
  const [recruitFilter, setRecruitFilter] = useState<ReferralStatusFilter>('ALL');
  const [leaderboard, setLeaderboard] = useState<RecruitmentLeaderboardEntryDTO[]>([]);
  const [lbPeriod, setLbPeriod] = useState<'all' | 'monthly' | 'weekly'>('all');

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [shareHint, setShareHint] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [recruitsLoading, setRecruitsLoading] = useState(false);
  const [lbLoading, setLbLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!user?.citizen) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await phase5Api.getMyRecruitmentDashboard();
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recruitment command data.');
    } finally {
      setLoading(false);
    }
  }, [user?.citizen]);

  const loadRecruits = useCallback(async () => {
    if (!user?.citizen) return;
    setRecruitsLoading(true);
    try {
      const res = await phase5Api.getMyRecruits({
        status: recruitFilter,
        page: 1,
        limit: 25,
      });
      setRecruits(res.recruits);
    } finally {
      setRecruitsLoading(false);
    }
  }, [user?.citizen, recruitFilter]);

  const loadLeaderboard = useCallback(async () => {
    setLbLoading(true);
    try {
      const res = await phase5Api.getRecruitmentLeaderboard({
        period: lbPeriod,
        page: 1,
        limit: 15,
      });
      setLeaderboard(res.entries);
    } finally {
      setLbLoading(false);
    }
  }, [lbPeriod]);

  useEffect(() => {
    if (!authLoading) {
      void loadDashboard();
    }
  }, [authLoading, loadDashboard]);

  useEffect(() => {
    if (user?.citizen) {
      void loadRecruits();
    }
  }, [user?.citizen, loadRecruits]);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const personalReferralUrl = dashboard
    ? `${window.location.origin}/join?ref=${dashboard.identity.referralCode}`
    : '';

  useEffect(() => {
    if (!personalReferralUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(personalReferralUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#22d3ee',
        light: '#05070a',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [personalReferralUrl]);

  const showHint = (msg: string) => {
    setShareHint(msg);
    window.setTimeout(() => setShareHint(null), 3500);
  };

  const handleCopyLink = async () => {
    if (!personalReferralUrl) return;
    await navigator.clipboard.writeText(personalReferralUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = async () => {
    if (!dashboard) return;
    await navigator.clipboard.writeText(dashboard.identity.referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !dashboard) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `LUNAR-Invite-${dashboard.identity.referralCode}.png`;
    link.click();
  };

  const fullInviteText = dashboard
    ? `${dashboard.identity.invitationMessage} Join Selenia Prime with my invite code ${dashboard.identity.referralCode}: ${personalReferralUrl}`
    : '';

  const handleNativeShare = async () => {
    if (!dashboard) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join LUNAR — Selenia Prime',
          text: dashboard.identity.invitationMessage,
          url: personalReferralUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported fallback below
      }
    }
    await handleCopyLink();
    showHint('Invitation link copied to clipboard for sharing.');
  };

  const handleInstagramShare = async () => {
    if (!fullInviteText) return;
    await navigator.clipboard.writeText(fullInviteText);
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    showHint('Invitation caption + link copied! Paste into your Instagram story link or bio.');
  };

  const maxTimelineVal = dashboard
    ? Math.max(
        1,
        ...dashboard.timeline.map((d) => Math.max(d.visits, d.registrations, d.qualified))
      )
    : 1;

  const maxFunnelCount = dashboard
    ? Math.max(1, ...dashboard.funnel.map((f) => f.count))
    : 1;

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#05070a] text-slate-200 font-sans pb-16">
      <ColonySubpageNav titleBadge="PHASE 5 // RECRUITMENT COMMAND" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              <span>Civilization Growth & Citizen Enlistment</span>
            </div>
            <h1 className="font-chakra text-3xl sm:text-4xl font-bold text-white">
              Recruitment Command Center
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Invite trusted colonists into Selenia Prime, track verification progress in real time,
              and earn XP, Colony Credits, and recruitment ranks.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/missions')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Recruitment Missions</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void loadDashboard();
                void loadRecruits();
                void loadLeaderboard();
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Sync Telemetry</span>
            </button>
          </div>
        </div>

        {/* Non-citizen / Logged-out Notice */}
        {!authLoading && (!isAuthenticated || !user?.citizen) && (
          <div className="bg-gradient-to-br from-slate-950 via-cyan-950/20 to-slate-950 border border-cyan-800/50 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-cyan-950/80 border border-cyan-700/60 text-[11px] font-mono text-cyan-300">
                <Lock className="w-3.5 h-3.5" />
                <span>CITIZENSHIP REQUIRED FOR PERSONAL INVITE CODE</span>
              </div>
              <h2 className="font-chakra text-2xl font-bold text-white">
                Claim Your LUNAR Citizenship to Unlock Recruitment Uplink
              </h2>
              <p className="text-sm text-slate-300">
                Every verified LUNAR citizen receives a permanent personal referral code, scannable QR
                invitation badge, live conversion funnel, and XP/CC milestone rewards.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(isAuthenticated ? '/citizenship' : '/register')}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-xs font-mono font-bold text-white tracking-wider uppercase shrink-0"
            >
              {isAuthenticated ? 'Complete Citizenship' : 'Register & Enlist'}
            </button>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-800/70 text-xs font-mono text-rose-200 flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && user?.citizen && (
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-10 text-center font-mono text-xs text-slate-400">
            <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin mx-auto mb-2" />
            Initializing Recruitment Command Telemetry...
          </div>
        )}

        {dashboard && (
          <>
            {/* Personal Invitation Card + QR Panel */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-gradient-to-br from-slate-950 via-slate-900/70 to-cyan-950/20 border border-cyan-800/40 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-widest text-cyan-400 font-semibold">
                      Personal Invitation Uplink
                    </div>
                    <h2 className="font-chakra text-xl sm:text-2xl font-bold text-white mt-1">
                      “{dashboard.identity.invitationMessage}”
                    </h2>
                  </div>

                  <div className="px-3.5 py-2 rounded-2xl bg-slate-950/90 border border-cyan-700/50 text-right font-mono">
                    <div className="text-[10px] text-slate-400 uppercase">Recruitment Rank</div>
                    <div className="text-sm font-bold text-cyan-300">
                      Tier {dashboard.identity.recruitmentLevel} •{' '}
                      {dashboard.identity.recruitmentTitle}
                    </div>
                  </div>
                </div>

                {/* Referral Code + Link Boxes */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 font-mono">
                  <div className="sm:col-span-4 bg-slate-950/90 border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Referral Code</div>
                      <div className="text-lg font-bold text-amber-300 tracking-wider mt-0.5">
                        {dashboard.identity.referralCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                      title="Copy Referral Code"
                    >
                      {copiedCode ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="sm:col-span-8 bg-slate-950/90 border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-3 min-w-0">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-400 uppercase">
                        Personal Invitation Link ({dashboard.identity.attributionWindowDays}-Day
                        Attribution)
                      </div>
                      <div className="text-xs sm:text-sm text-cyan-300 truncate mt-0.5">
                        {personalReferralUrl}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'COPIED' : 'COPY LINK'}</span>
                    </button>
                  </div>
                </div>

                {/* Social Share Bar */}
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Dispatch Invitation Across Channels
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-mono font-bold transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Invite</span>
                    </button>

                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(fullInviteText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-700/60 text-emerald-200 text-xs font-mono font-semibold transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                      <span>WhatsApp</span>
                    </a>

                    <a
                      href={`https://t.me/share/url?url=${encodeURIComponent(personalReferralUrl)}&text=${encodeURIComponent(dashboard.identity.invitationMessage)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/60 text-sky-200 text-xs font-mono font-semibold transition-colors"
                    >
                      <Send className="w-3.5 h-3.5 text-sky-400" />
                      <span>Telegram</span>
                    </a>

                    <a
                      href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(fullInviteText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-mono font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Post on X</span>
                    </a>

                    <button
                      type="button"
                      onClick={handleInstagramShare}
                      className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-fuchsia-950/60 hover:bg-fuchsia-900/70 border border-fuchsia-700/60 text-fuchsia-200 text-xs font-mono font-semibold transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-fuchsia-400" />
                      <span>Instagram Copy & Open</span>
                    </button>
                  </div>

                  {shareHint && (
                    <div className="text-xs font-mono text-emerald-300 pt-1">{shareHint}</div>
                  )}
                </div>

                {/* Reward Rule Notice */}
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800/90 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                  <div className="flex items-center gap-2 text-slate-300">
                    <Gift className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Base reward per qualified recruit:{' '}
                      <strong className="text-cyan-300">
                        +{dashboard.overview.baseRewardPerRecruit.xp} XP
                      </strong>{' '}
                      &{' '}
                      <strong className="text-amber-300">
                        +{dashboard.overview.baseRewardPerRecruit.cc} CC
                      </strong>{' '}
                      + milestone bonuses.
                    </span>
                  </div>
                  {dashboard.identity.nextLevel && (
                    <span className="text-[11px] text-cyan-300">
                      {dashboard.identity.nextLevel.remaining} more to{' '}
                      <strong>{dashboard.identity.nextLevel.title}</strong>
                    </span>
                  )}
                </div>
              </div>

              {/* QR Invitation Panel */}
              <div className="lg:col-span-4 bg-slate-950/90 border border-slate-800/90 rounded-3xl p-6 flex flex-col items-center justify-between text-center shadow-2xl space-y-4">
                <div className="w-full flex items-center justify-between text-xs font-mono text-slate-400">
                  <span className="flex items-center gap-1.5 text-cyan-300 font-bold">
                    <QrCode className="w-4 h-4" />
                    QR INVITATION PASS
                  </span>
                  <span>{dashboard.identity.citizenId}</span>
                </div>

                <div className="p-3 rounded-2xl bg-[#05070a] border border-cyan-800/60 shadow-inner">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR Code for ${dashboard.identity.referralCode}`}
                      className="w-44 h-44 rounded-lg"
                    />
                  ) : (
                    <div className="w-44 h-44 flex items-center justify-center text-xs font-mono text-slate-500">
                      Generating QR...
                    </div>
                  )}
                </div>

                <div className="space-y-2 w-full">
                  <div className="text-[11px] font-mono text-slate-400">
                    Scan on mobile to open your personal LUNAR onboarding portal.
                  </div>
                  <button
                    type="button"
                    disabled={!qrDataUrl}
                    onClick={handleDownloadQr}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-mono font-bold text-slate-100 flex items-center justify-center gap-2 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Download QR Badge</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Recruitment Overview KPIs */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono">
              <div className="bg-slate-950/90 border border-slate-800/80 rounded-2xl p-4">
                <div className="text-[10px] text-slate-400 uppercase">Link Visits</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {dashboard.overview.totalVisits}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {dashboard.overview.uniqueVisits} unique prospects
                </div>
              </div>

              <div className="bg-slate-950/90 border border-slate-800/80 rounded-2xl p-4">
                <div className="text-[10px] text-slate-400 uppercase">Registered</div>
                <div className="text-2xl font-bold text-cyan-300 mt-1">
                  {dashboard.overview.totalRegistrations}
                </div>
                <div className="text-[10px] text-amber-300 mt-0.5">
                  {dashboard.overview.verificationPending} verification pending
                </div>
              </div>

              <div className="bg-slate-950/90 border border-slate-800/80 rounded-2xl p-4">
                <div className="text-[10px] text-slate-400 uppercase">Verified Recruits</div>
                <div className="text-2xl font-bold text-indigo-300 mt-1">
                  {dashboard.overview.verifiedRecruits}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {dashboard.overview.pendingRewards} pending reward
                </div>
              </div>

              <div className="bg-slate-950/90 border border-emerald-800/60 rounded-2xl p-4">
                <div className="text-[10px] text-emerald-400 uppercase">Qualified Recruits</div>
                <div className="text-2xl font-bold text-emerald-300 mt-1">
                  {dashboard.overview.qualifiedReferrals}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {dashboard.overview.successfulRecruitments} rewarded
                </div>
              </div>

              <div className="bg-slate-950/90 border border-slate-800/80 rounded-2xl p-4">
                <div className="text-[10px] text-slate-400 uppercase">Conversion Rate</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {dashboard.overview.conversionRate}%
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Qualified / Unique Visits
                </div>
              </div>

              <div className="bg-slate-950/90 border border-amber-800/50 rounded-2xl p-4">
                <div className="text-[10px] text-amber-400 uppercase">Recruitment Yield</div>
                <div className="text-lg font-bold text-cyan-300 mt-1 flex items-center gap-1">
                  <Flame className="w-4 h-4" />
                  {dashboard.overview.recruitmentXp} XP
                </div>
                <div className="text-xs font-bold text-amber-300 mt-0.5 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" />
                  {dashboard.overview.recruitmentCc} CC
                </div>
              </div>
            </section>

            {/* Funnel + Performance Timeline */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Visual Conversion Funnel */}
              <div className="lg:col-span-5 bg-slate-950/90 border border-slate-800/80 rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-chakra text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-cyan-400" />
                    Recruitment Funnel
                  </h3>
                  <span className="text-[10px] font-mono text-slate-500">LIVE DATABASE</span>
                </div>

                <div className="space-y-3 font-mono">
                  {dashboard.funnel.map((step, idx) => {
                    const widthPct = Math.max(8, Math.round((step.count / maxFunnelCount) * 100));
                    const colors = [
                      'from-slate-600 to-slate-500',
                      'from-blue-600 to-cyan-500',
                      'from-cyan-600 to-teal-500',
                      'from-indigo-600 to-purple-500',
                      'from-emerald-600 to-emerald-400',
                    ];
                    return (
                      <div key={step.stage} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">{step.stage}</span>
                          <span className="text-white font-bold">{step.count}</span>
                        </div>
                        <div className="w-full h-3 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${
                              colors[idx % colors.length]
                            } transition-all duration-700`}
                            style={{ width: step.count === 0 ? '0%' : `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Status Distribution */}
                <div className="pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="text-[10px] font-mono uppercase text-slate-400">
                    Attribution Status Breakdown
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {dashboard.statusDistribution.map((s) => (
                      <span
                        key={s.status}
                        className={`text-[10px] font-mono px-2.5 py-1 rounded-lg border ${
                          STATUS_BADGE[s.status] ?? 'bg-slate-900 border-slate-800 text-slate-300'
                        }`}
                      >
                        {s.status.replace('_', ' ')}: <strong>{s.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* 14-Day Activity Timeline */}
              <div className="lg:col-span-7 bg-slate-950/90 border border-slate-800/80 rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="font-chakra text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Activity className="w-4 h-4 text-emerald-400" />
                    14-Day Recruitment Telemetry
                  </h3>
                  <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-slate-600" /> Visits
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-cyan-500" /> Registered
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-sm bg-emerald-400" /> Qualified
                    </span>
                  </div>
                </div>

                <div className="h-44 flex items-end justify-between gap-1.5 pt-4 border-b border-slate-800 pb-2">
                  {dashboard.timeline.map((day) => {
                    const vH = Math.round((day.visits / maxTimelineVal) * 100);
                    const rH = Math.round((day.registrations / maxTimelineVal) * 100);
                    const qH = Math.round((day.qualified / maxTimelineVal) * 100);
                    return (
                      <div
                        key={day.date}
                        className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                        title={`${day.date}: ${day.visits} visits, ${day.registrations} registered, ${day.qualified} qualified`}
                      >
                        <div className="w-full h-full flex items-end justify-center gap-0.5">
                          <div
                            className="w-1.5 sm:w-2 bg-slate-700 rounded-t transition-all"
                            style={{ height: day.visits > 0 ? `${Math.max(8, vH)}%` : '2px' }}
                          />
                          <div
                            className="w-1.5 sm:w-2 bg-cyan-500 rounded-t transition-all"
                            style={{
                              height: day.registrations > 0 ? `${Math.max(8, rH)}%` : '2px',
                            }}
                          />
                          <div
                            className="w-1.5 sm:w-2 bg-emerald-400 rounded-t transition-all"
                            style={{ height: day.qualified > 0 ? `${Math.max(8, qH)}%` : '2px' }}
                          />
                        </div>
                        <span className="text-[9px] font-mono text-slate-500 hidden sm:block">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Recent Audit Activity */}
                <div className="space-y-2 pt-1">
                  <div className="text-[10px] font-mono uppercase text-slate-400">
                    Recent Recruitment Events
                  </div>
                  {dashboard.recentActivity.length === 0 ? (
                    <div className="text-xs font-mono text-slate-500 py-3">
                      No referral transitions recorded yet. Share your invitation link to begin.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {dashboard.recentActivity.slice(0, 6).map((act) => (
                        <div
                          key={act.id}
                          className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-2 text-xs font-mono"
                        >
                          <div className="min-w-0">
                            <div className="text-slate-200 truncate">{act.reason}</div>
                            <div className="text-[10px] text-slate-500">
                              {new Date(act.createdAt).toLocaleString()}
                              {act.recruitPublic
                                ? ` • ${act.recruitPublic.displayName} (@${act.recruitPublic.username})`
                                : ''}
                            </div>
                          </div>
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded border shrink-0 ${
                              STATUS_BADGE[act.newStatus] ??
                              'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            {act.newStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Recruitment Levels & Milestones */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Recruitment Ranks */}
              <div className="lg:col-span-5 bg-slate-950/90 border border-slate-800/80 rounded-3xl p-6 space-y-4">
                <h3 className="font-chakra text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  Recruitment Recognition Tiers
                </h3>
                <div className="space-y-2.5 font-mono">
                  {dashboard.levels.map((lvl) => {
                    const Icon = LEVEL_ICONS[lvl.badgeIcon] ?? Award;
                    return (
                      <div
                        key={lvl.level}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                          lvl.unlocked
                            ? 'bg-cyan-950/30 border-cyan-700/70'
                            : 'bg-slate-900/50 border-slate-800 opacity-75'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                              lvl.unlocked
                                ? 'bg-cyan-900/60 border-cyan-500/60 text-cyan-300'
                                : 'bg-slate-900 border-slate-800 text-slate-500'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-chakra font-bold text-white">
                              Tier {lvl.level} — {lvl.title}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Requires {lvl.minQualified} qualified{' '}
                              {lvl.minQualified === 1 ? 'recruit' : 'recruits'}
                            </div>
                          </div>
                        </div>
                        {lvl.unlocked ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-slate-600 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Milestone Rewards */}
              <div className="lg:col-span-7 bg-slate-950/90 border border-slate-800/80 rounded-3xl p-6 space-y-4">
                <h3 className="font-chakra text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Gift className="w-4 h-4 text-emerald-400" />
                  Milestone Rewards & Achievements
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono">
                  {dashboard.milestones.map((m) => (
                    <div
                      key={m.key}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        m.unlocked
                          ? 'bg-emerald-950/25 border-emerald-700/70'
                          : 'bg-slate-900/50 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-chakra text-sm font-bold text-white">
                          {m.title} ({m.targetCount})
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded border font-bold ${
                            m.unlocked
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                              : 'bg-slate-900 text-slate-400 border-slate-700'
                          }`}
                        >
                          {m.unlocked ? 'CLAIMED' : `${m.progressPercent}%`}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
                        {m.description}
                      </p>

                      <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className={`h-full ${
                            m.unlocked ? 'bg-emerald-400' : 'bg-cyan-500'
                          } transition-all duration-500`}
                          style={{ width: `${m.progressPercent}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] pt-0.5">
                        <span className="text-cyan-300 font-bold">+{m.xp} XP</span>
                        <span className="text-amber-300 font-bold">+{m.cc} CC</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* My Recruits */}
            <section className="bg-slate-950/90 border border-slate-800/80 rounded-3xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-chakra text-lg font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Users className="w-4 h-4 text-cyan-400" />
                    My Recruits
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Displays public citizen identity and onboarding milestones only. Private account
                    emails and verification credentials are never shared.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                  {(
                    [
                      ['ALL', 'All'],
                      ['REGISTERED', 'Registered'],
                      ['VERIFICATION_PENDING', 'Verification Pending'],
                      ['QUALIFIED', 'Qualified'],
                      ['REWARDED', 'Rewarded'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRecruitFilter(key)}
                      className={`px-3 py-1.5 rounded-xl border transition-colors ${
                        recruitFilter === key
                          ? 'bg-cyan-950 border-cyan-600 text-cyan-200 font-bold'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {recruitsLoading ? (
                <div className="py-8 text-center font-mono text-xs text-slate-400">
                  Loading recruited citizens...
                </div>
              ) : recruits.length === 0 ? (
                <div className="py-10 text-center font-mono text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
                  No recruits found for this status filter yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {recruits.map((entry) => (
                    <div
                      key={entry.id}
                      onClick={() => {
                        if (entry.citizen) {
                          navigate(`/citizen/${entry.citizen.citizenId}`);
                        }
                      }}
                      className={`p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between gap-3 ${
                        entry.citizen
                          ? 'cursor-pointer hover:border-cyan-600/70 transition-colors'
                          : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center shrink-0">
                            <div
                              className="w-4 h-4 rounded-full"
                              style={{
                                backgroundColor: entry.citizen?.suitColor ?? '#475569',
                              }}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-chakra text-sm font-bold text-white truncate">
                              {entry.citizen
                                ? entry.citizen.displayName
                                : 'Enlisting Colonist Prospect'}
                            </div>
                            <div className="text-[11px] font-mono text-cyan-300 truncate">
                              {entry.citizen
                                ? `@${entry.citizen.username} • ${entry.citizen.citizenId}`
                                : 'Awaiting citizen profile creation'}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`text-[9px] font-mono px-2 py-0.5 rounded border shrink-0 ${
                            STATUS_BADGE[entry.status] ??
                            'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {entry.status.replace('_', ' ')}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono pt-2 border-t border-slate-800/80">
                        <span
                          style={{
                            color: entry.citizen?.departmentAccent ?? '#94a3b8',
                          }}
                        >
                          {entry.citizen ? entry.citizen.departmentName : 'Pending Department'}
                        </span>
                        <span className="text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(entry.registeredAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>
                          Verification:{' '}
                          <strong
                            className={
                              entry.eligibilityVerified ? 'text-emerald-300' : 'text-amber-300'
                            }
                          >
                            {entry.eligibilityVerified
                              ? 'Verified'
                              : entry.emailVerified
                                ? 'Email Verified'
                                : 'Pending'}
                          </strong>
                        </span>
                        {entry.isSuspicious && (
                          <span className="text-amber-300 font-bold">REVIEW HOLD</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Recruitment Leaderboard */}
        <section className="bg-slate-950/90 border border-slate-800/80 rounded-3xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-chakra text-lg font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                Colony Recruitment Leaderboard
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Ranked strictly by verified qualified citizens recruited. Deterministic tie-break:
                qualified count → recruitment XP → enlistment seniority.
              </p>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-xs">
              {(
                [
                  ['all', 'Global'],
                  ['monthly', 'Monthly (30d)'],
                  ['weekly', 'Weekly (7d)'],
                ] as const
              ).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setLbPeriod(p)}
                  className={`px-3 py-1.5 rounded-xl border transition-colors ${
                    lbPeriod === p
                      ? 'bg-amber-950/60 border-amber-600 text-amber-200 font-bold'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {lbLoading ? (
            <div className="py-8 text-center font-mono text-xs text-slate-400">
              Calculating verified recruitment rankings...
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="py-8 text-center font-mono text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
              No qualified recruitments recorded in this period yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 pr-3">Rank</th>
                    <th className="py-2.5 pr-3">Citizen</th>
                    <th className="py-2.5 pr-3">Department</th>
                    <th className="py-2.5 pr-3">Title</th>
                    <th className="py-2.5 pr-3 text-right">Qualified Recruits</th>
                    <th className="py-2.5 text-right">Recruitment XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {leaderboard.map((row) => (
                    <tr
                      key={row.citizenId}
                      onClick={() => navigate(`/citizen/${row.citizenId}`)}
                      className="hover:bg-slate-900/60 cursor-pointer transition-colors"
                    >
                      <td className="py-3 pr-3 font-bold text-amber-300">#{row.rank}</td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: row.suitColor }}
                          />
                          <div>
                            <div className="font-chakra font-bold text-white">
                              {row.displayName}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              @{row.username} • {row.citizenId}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3" style={{ color: row.departmentAccent }}>
                        {row.departmentName}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-800/60 text-cyan-300 text-[10px]">
                          {row.recruitmentTitle}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-bold text-emerald-300">
                        {row.qualifiedRecruits}
                      </td>
                      <td className="py-3 text-right text-cyan-300 font-bold">
                        {row.recruitmentXp.toLocaleString()} XP
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default RecruitmentPage;
