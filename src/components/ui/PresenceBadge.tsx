import React from 'react';

export type CitizenPresenceStatus = 'ONLINE' | 'RECENTLY_ACTIVE' | 'OFFLINE' | 'AWAY';

export interface PresenceBadgeProps {
  status?: CitizenPresenceStatus | string | null;
  lastSeenAt?: string | null;
  size?: 'xs' | 'sm';
  showLabel?: boolean;
  className?: string;
}

function formatLastSeen(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export const PresenceBadge: React.FC<PresenceBadgeProps> = ({
  status,
  lastSeenAt,
  size = 'xs',
  showLabel = true,
  className = '',
}) => {
  const normalized: 'ONLINE' | 'RECENTLY_ACTIVE' | 'OFFLINE' =
    status === 'ONLINE'
      ? 'ONLINE'
      : status === 'RECENTLY_ACTIVE' || status === 'AWAY'
        ? 'RECENTLY_ACTIVE'
        : 'OFFLINE';

  const lastSeenLabel = formatLastSeen(lastSeenAt);

  const config = {
    ONLINE: {
      label: 'ONLINE',
      pill: 'bg-emerald-950/80 border-emerald-700/70 text-emerald-300',
      dot: 'bg-emerald-400',
      pulse: true,
    },
    RECENTLY_ACTIVE: {
      label: 'RECENTLY ACTIVE',
      pill: 'bg-amber-950/75 border-amber-700/60 text-amber-300',
      dot: 'bg-amber-400',
      pulse: false,
    },
    OFFLINE: {
      label: 'OFFLINE',
      pill: 'bg-slate-900/85 border-slate-700/70 text-slate-400',
      dot: 'bg-slate-500',
      pulse: false,
    },
  }[normalized];

  const sizeClasses =
    size === 'sm'
      ? 'px-2.5 py-1 text-[11px] gap-1.5'
      : 'px-2 py-0.5 text-[9px] gap-1.5';

  const dotSize = size === 'sm' ? 'w-2 h-2' : 'w-1.5 h-1.5';

  const title =
    normalized === 'ONLINE'
      ? 'Citizen is currently online'
      : lastSeenLabel
        ? `${config.label} • Last seen ${lastSeenLabel}`
        : config.label;

  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full border font-mono font-bold tracking-wider uppercase select-none ${sizeClasses} ${config.pill} ${className}`}
    >
      <span className={`relative inline-flex shrink-0 ${dotSize}`}>
        {config.pulse && (
          <span
            className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ${config.dot}`}
          />
        )}
        <span className={`relative inline-flex rounded-full ${dotSize} ${config.dot}`} />
      </span>
      {showLabel && <span>{config.label}</span>}
    </span>
  );
};

export default PresenceBadge;
