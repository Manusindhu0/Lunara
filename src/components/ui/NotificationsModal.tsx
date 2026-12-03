import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  AlertTriangle,
  Award,
  Bell,
  Building2,
  CalendarCheck,
  CalendarPlus,
  CheckCheck,
  CheckCircle,
  Clock,
  ExternalLink,
  Flame,
  Hammer,
  Info,
  Megaphone,
  Radio,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useColony } from '../../context/ColonyContext';
import { useOptionalRealtime, useRealtimeEvent } from '../../context/RealtimeContext';
import { phase5Api } from '../../lib/phase5Api';
import type { NotificationDTO } from '../../types/phase5';
import type { Phase6NotificationDTO } from '../../types/phase6';

type AnyNotificationDTO = NotificationDTO | Phase6NotificationDTO;

interface NotificationVisualMeta {
  label: string;
  badgeClass: string;
  iconColor: string;
  Icon: React.FC<{ className?: string }>;
}

const NOTIFICATION_VISUALS: Record<string, NotificationVisualMeta> = {
  EVENT_INVITATION: {
    label: 'EVENT INVITE',
    badgeClass: 'bg-cyan-950/80 border-cyan-700/70 text-cyan-300',
    iconColor: 'text-cyan-400',
    Icon: CalendarPlus,
  },
  EVENT_REGISTRATION: {
    label: 'REGISTERED',
    badgeClass: 'bg-emerald-950/80 border-emerald-700/70 text-emerald-300',
    iconColor: 'text-emerald-400',
    Icon: CalendarCheck,
  },
  EVENT_STARTING_SOON: {
    label: 'STARTING SOON',
    badgeClass: 'bg-amber-950/80 border-amber-700/70 text-amber-300',
    iconColor: 'text-amber-400',
    Icon: Clock,
  },
  EVENT_STARTED: {
    label: 'EVENT LIVE',
    badgeClass: 'bg-emerald-950/90 border-emerald-600/80 text-emerald-300',
    iconColor: 'text-emerald-400',
    Icon: Flame,
  },
  EVENT_MILESTONE: {
    label: 'EVENT MILESTONE',
    badgeClass: 'bg-amber-950/80 border-amber-700/70 text-amber-300',
    iconColor: 'text-amber-400',
    Icon: Sparkles,
  },
  EVENT_COMPLETED: {
    label: 'EVENT COMPLETE',
    badgeClass: 'bg-indigo-950/80 border-indigo-700/70 text-indigo-300',
    iconColor: 'text-indigo-400',
    Icon: Trophy,
  },
  DEPARTMENT_ANNOUNCEMENT: {
    label: 'DEPARTMENT',
    badgeClass: 'bg-cyan-950/80 border-cyan-700/70 text-cyan-300',
    iconColor: 'text-cyan-400',
    Icon: Building2,
  },
  COLONY_PROJECT_MILESTONE: {
    label: 'PROJECT MILESTONE',
    badgeClass: 'bg-amber-950/80 border-amber-700/70 text-amber-300',
    iconColor: 'text-amber-400',
    Icon: Hammer,
  },
  CIVILIZATION_ANNOUNCEMENT: {
    label: 'CIV BROADCAST',
    badgeClass: 'bg-purple-950/80 border-purple-700/70 text-purple-300',
    iconColor: 'text-purple-400',
    Icon: Megaphone,
  },
  MISSION_UPDATE: {
    label: 'MISSION UPDATE',
    badgeClass: 'bg-cyan-950/80 border-cyan-700/70 text-cyan-300',
    iconColor: 'text-cyan-400',
    Icon: Target,
  },
  REFERRAL_REGISTERED: {
    label: 'RECRUITMENT',
    badgeClass: 'bg-emerald-950/80 border-emerald-800/70 text-emerald-300',
    iconColor: 'text-emerald-400',
    Icon: UserPlus,
  },
  REFERRAL_VERIFIED: {
    label: 'RECRUIT VERIFIED',
    badgeClass: 'bg-emerald-950/80 border-emerald-800/70 text-emerald-300',
    iconColor: 'text-emerald-400',
    Icon: UserPlus,
  },
  REFERRAL_QUALIFIED: {
    label: 'QUALIFIED RECRUIT',
    badgeClass: 'bg-emerald-950/80 border-emerald-800/70 text-emerald-300',
    iconColor: 'text-emerald-400',
    Icon: Award,
  },
  RECRUITMENT_REWARD: {
    label: 'REWARD',
    badgeClass: 'bg-amber-950/80 border-amber-800/70 text-amber-300',
    iconColor: 'text-amber-400',
    Icon: Award,
  },
  RECRUITMENT_ACHIEVEMENT: {
    label: 'ACHIEVEMENT',
    badgeClass: 'bg-amber-950/80 border-amber-800/70 text-amber-300',
    iconColor: 'text-amber-400',
    Icon: Trophy,
  },
  RECRUITMENT_LEVEL_UP: {
    label: 'RANK UP',
    badgeClass: 'bg-indigo-950/80 border-indigo-800/70 text-indigo-300',
    iconColor: 'text-indigo-400',
    Icon: Sparkles,
  },
  RECRUITMENT_LEADERBOARD: {
    label: 'LEADERBOARD',
    badgeClass: 'bg-indigo-950/80 border-indigo-800/70 text-indigo-300',
    iconColor: 'text-indigo-400',
    Icon: Trophy,
  },
  SYSTEM: {
    label: 'SYSTEM',
    badgeClass: 'bg-slate-900 border-slate-700 text-slate-300',
    iconColor: 'text-cyan-400',
    Icon: Bell,
  },
};

const TELEMETRY_ALERTS = [
  {
    id: 'tel-1',
    type: 'info',
    title: 'Earth Optical Downlink Online',
    desc: 'BEACON District locked coherent laser link with Goldstone Deep Space Station. Bandwidth: 120 Gbps.',
    time: 'LIVE',
  },
  {
    id: 'tel-2',
    type: 'success',
    title: 'Helium-3 Tokamak Generation Surge',
    desc: 'FORGE Reactor 01 output reached nominal +38.5 MW. Energy reserves at 99.8% capacity.',
    time: 'NOMINAL',
  },
  {
    id: 'tel-3',
    type: 'warning',
    title: 'Micrometeorite Advisory: Sector 4',
    desc: 'Low-density debris cloud passing Shackleton rim. Perimeter sensors indicate zero hull breaches.',
    time: 'MONITORING',
  },
];

export const NotificationsModal: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { isNotificationsOpen, setIsNotificationsOpen } = useColony();
  const realtime = useOptionalRealtime();

  const [notifications, setNotifications] = useState<AnyNotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoading(true);
    try {
      const res = await phase5Api.listNotifications({ limit: 25 });
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
      realtime?.resetUnreadNotificationsDelta();
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, realtime]);

  useEffect(() => {
    if (isNotificationsOpen) {
      void loadNotifications();
    }
  }, [isNotificationsOpen, loadNotifications]);

  // Live-prepend incoming SSE 'notification' events
  useRealtimeEvent('notification', (incoming) => {
    setNotifications((prev) => {
      if (prev.some((n) => n.id === incoming.id)) return prev;
      return [incoming, ...prev].slice(0, 30);
    });
    if (!incoming.isRead) {
      setUnreadCount((c) => c + 1);
    }
  });

  if (!isNotificationsOpen) return null;

  const handleMarkRead = async (item: AnyNotificationDTO) => {
    if (!item.isRead) {
      try {
        await phase5Api.markNotificationRead(item.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore
      }
    }
    if (item.actionUrl) {
      setIsNotificationsOpen(false);
      navigate(item.actionUrl);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await phase5Api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      realtime?.resetUnreadNotificationsDelta();
    } catch {
      // Ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-xl bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
          <div className="flex items-center gap-2.5">
            <Radio className="w-4 h-4 text-cyan-400 animate-pulse" />
            <h3 className="font-chakra text-base font-bold text-white tracking-wide">
              COLONY TELEMETRY & UPLINK ALERTS
            </h3>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-700 text-[10px] font-mono text-cyan-300 font-bold">
                {unreadCount} NEW
              </span>
            )}
            {realtime?.isConnected && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-800/60 text-[9px] font-mono text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE
              </span>
            )}
          </div>
          <button
            onClick={() => setIsNotificationsOpen(false)}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4 overflow-y-auto max-h-[65vh]">
          {isAuthenticated && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 uppercase">
                <span className="flex items-center gap-1.5 text-cyan-300 font-bold">
                  <Bell className="w-3.5 h-3.5" />
                  Personal Citizen, Event & Mission Alerts
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              {loading ? (
                <div className="py-4 text-center text-xs font-mono text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  Syncing personal notifications...
                </div>
              ) : notifications.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-900/40 border border-slate-800/80 text-xs font-mono text-slate-500">
                  No personal event, mission, or recruitment notifications yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((item) => {
                    const visual = NOTIFICATION_VISUALS[item.type] ?? {
                      label: item.type.replace(/_/g, ' '),
                      badgeClass: 'bg-slate-900 border-slate-700 text-slate-300',
                      iconColor: item.isRead ? 'text-slate-500' : 'text-cyan-400',
                      Icon: CheckCircle,
                    };
                    const ItemIcon = visual.Icon;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleMarkRead(item)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                          item.isRead
                            ? 'bg-slate-900/40 border-slate-800/80 opacity-75'
                            : 'bg-cyan-950/30 border-cyan-700/60 hover:border-cyan-500/80'
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          <ItemIcon
                            className={`w-4 h-4 ${
                              item.isRead ? 'text-slate-500' : visual.iconColor
                            }`}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold uppercase shrink-0 ${visual.badgeClass}`}
                              >
                                {visual.label}
                              </span>
                              <h4 className="text-xs font-mono font-bold text-white truncate">
                                {item.title}
                              </h4>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0">
                              {new Date(item.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-1 font-sans leading-relaxed">
                            {item.message}
                          </p>
                        </div>
                        {item.actionUrl && (
                          <ExternalLink className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[11px] font-mono text-slate-400 uppercase">
              Colony Orbital Telemetry
            </div>
            {TELEMETRY_ALERTS.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-slate-900/40 border border-slate-800 flex items-start gap-3"
              >
                <div className="mt-0.5">
                  {item.type === 'success' && <CheckCircle className="w-4 h-4 text-emerald-400" />}
                  {item.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400" />}
                  {item.type === 'info' && <Info className="w-4 h-4 text-cyan-400" />}
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-semibold text-slate-200">{item.title}</h4>
                    <span className="text-[10px] font-mono text-slate-500">{item.time}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-sans leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-900/30 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setIsNotificationsOpen(false);
              navigate('/recruitment');
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-mono text-cyan-300 hover:bg-slate-800 transition-colors"
          >
            Recruitment Command →
          </button>
          <button
            onClick={() => setIsNotificationsOpen(false)}
            className="px-4 py-1.5 rounded-lg text-xs font-mono font-semibold bg-slate-800 hover:bg-slate-700 text-white"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
