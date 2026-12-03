import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Calendar,
  Compass,
  Hammer,
  ShieldAlert,
  Target,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOptionalRealtime } from '../../context/RealtimeContext';
import { AccountMenu } from './AccountMenu';

interface NavTab {
  path: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_TABS: NavTab[] = [
  { path: '/hub', label: 'HUB', icon: Compass },
  { path: '/events', label: 'EVENTS', icon: Calendar },
  { path: '/missions', label: 'MISSIONS', icon: Target },
  { path: '/projects', label: 'EXPANSION', icon: Hammer },
  { path: '/recruitment', label: 'RECRUITMENT', icon: UserPlus },
  { path: '/departments', label: 'DEPARTMENTS', icon: Building2 },
  { path: '/leaderboard', label: 'LEADERBOARD', icon: Trophy },
  { path: '/activity', label: 'ACTIVITY', icon: Activity },
  { path: '/citizens', label: 'DIRECTORY', icon: Users },
  { path: '/admin', label: 'COMMAND', icon: ShieldAlert, adminOnly: true },
];

export const ColonySubpageNav: React.FC<{
  titleBadge?: string;
}> = ({ titleBadge }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const realtime = useOptionalRealtime();

  const visibleTabs = NAV_TABS.filter(
    (tab) => !tab.adminOnly || user?.role === 'ADMIN'
  );

  return (
    <header className="sticky top-0 z-30 bg-[#05070a]/90 backdrop-blur-xl border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/world')}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-mono text-slate-200 hover:text-cyan-300 transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>Return to Moon</span>
          </button>

          {titleBadge && (
            <span className="hidden sm:inline-block text-[10px] font-mono uppercase tracking-[0.2em] px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
              {titleBadge}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active =
              location.pathname.startsWith(tab.path) ||
              (tab.path === '/hub' && location.pathname.startsWith('/civilization'));
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => navigate(tab.path)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono tracking-wider whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-cyan-950/90 border border-cyan-700/70 text-cyan-200 font-bold'
                    : tab.adminOnly
                      ? 'bg-amber-950/40 hover:bg-amber-950/80 border border-amber-800/50 text-amber-300'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {realtime && (
            <div
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-slate-800 text-[10px] font-mono text-slate-300"
              title={`Realtime stream: ${realtime.connectionState}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  realtime.connectionState === 'connected'
                    ? 'bg-emerald-400 animate-pulse'
                    : realtime.connectionState === 'reconnecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-500'
                }`}
              />
              <span className="text-emerald-300 font-bold">{realtime.onlineCount}</span>
              <span className="text-slate-400">ONLINE</span>
            </div>
          )}
          <AccountMenu citizenshipPath="/citizenship" />
        </div>
      </div>
    </header>
  );
};

export default ColonySubpageNav;
