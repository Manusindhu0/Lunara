import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { phase6Api } from '../lib/phase6Api';
import type {
  RealtimeStreamEvent,
  SseConnectionState,
  SseEventPayloads,
  SseEventType,
} from '../types/phase6';

export type RealtimeEventCallback<K extends SseEventType = SseEventType> = (
  data: SseEventPayloads[K]
) => void;

export interface RealtimeContextValue {
  connectionState: SseConnectionState;
  isConnected: boolean;
  onlineCount: number;
  departmentOnlineCounts: Record<string, number>;
  unreadNotificationsDelta: number;
  resetUnreadNotificationsDelta: () => void;
  latestEvents: RealtimeStreamEvent[];
  refreshOnlinePresence: () => Promise<void>;
  subscribe: <K extends SseEventType>(
    eventType: K,
    callback: RealtimeEventCallback<K>
  ) => () => void;
}

const STREAM_EVENT_TYPES: SseEventType[] = [
  'connected',
  'presence_update',
  'activity_feed',
  'notification',
  'project_progress',
  'project_milestone',
  'mission_update',
  'announcement',
  'objective_progress',
  'event_started',
  'event_completed',
  'event_message',
];

const MAX_LATEST_EVENTS = 30;
const HEARTBEAT_INTERVAL_MS = 60_000;

const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

export const RealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const hasCitizen = Boolean(isAuthenticated && user?.citizen);

  const [connectionState, setConnectionState] = useState<SseConnectionState>('offline');
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [departmentOnlineCounts, setDepartmentOnlineCounts] = useState<Record<string, number>>({});
  const [unreadNotificationsDelta, setUnreadNotificationsDelta] = useState<number>(0);
  const [latestEvents, setLatestEvents] = useState<RealtimeStreamEvent[]>([]);

  const subscribersRef = useRef<Map<SseEventType, Set<(data: unknown) => void>>>(new Map());
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const lastHeartbeatAtRef = useRef<number>(0);

  const resetUnreadNotificationsDelta = useCallback(() => {
    setUnreadNotificationsDelta(0);
  }, []);

  const refreshOnlinePresence = useCallback(async () => {
    try {
      const res = await phase6Api.getOnlinePresence({ limit: 1 });
      setOnlineCount(res.onlineCount);
      setDepartmentOnlineCounts(res.byDepartment ?? {});
    } catch {
      // Keep last known counts if backend is temporarily unreachable
    }
  }, []);

  const dispatchEvent = useCallback(
    <K extends SseEventType>(eventType: K, data: SseEventPayloads[K]) => {
      const listeners = subscribersRef.current.get(eventType);
      if (listeners) {
        for (const cb of listeners) {
          try {
            cb(data);
          } catch {
            // Isolate listener errors so one consumer cannot break others
          }
        }
      }
    },
    []
  );

  const subscribe = useCallback(
    <K extends SseEventType>(eventType: K, callback: RealtimeEventCallback<K>): (() => void) => {
      let set = subscribersRef.current.get(eventType);
      if (!set) {
        set = new Set();
        subscribersRef.current.set(eventType, set);
      }
      const wrapped = callback as (data: unknown) => void;
      set.add(wrapped);
      return () => {
        const current = subscribersRef.current.get(eventType);
        if (current) {
          current.delete(wrapped);
          if (current.size === 0) {
            subscribersRef.current.delete(eventType);
          }
        }
      };
    },
    []
  );

  // Initial presence count fetch (works for guests and authenticated users)
  useEffect(() => {
    void refreshOnlinePresence();
  }, [refreshOnlinePresence]);

  // Reset delta on logout
  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadNotificationsDelta(0);
    }
  }, [isAuthenticated]);

  // SSE stream lifecycle for authenticated citizens
  useEffect(() => {
    if (!hasCitizen) {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      retryAttemptRef.current = 0;
      setConnectionState('offline');
      return;
    }

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      setConnectionState((prev) => (prev === 'connected' ? 'connected' : 'reconnecting'));

      const url = phase6Api.getSseStreamUrl();
      const es = new EventSource(url, { withCredentials: true });
      eventSourceRef.current = es;

      es.onopen = () => {
        if (cancelled) return;
        retryAttemptRef.current = 0;
        setConnectionState('connected');
      };

      for (const eventType of STREAM_EVENT_TYPES) {
        es.addEventListener(eventType, (msg: MessageEvent) => {
          if (cancelled) return;
          let parsed: unknown;
          try {
            parsed = JSON.parse(msg.data);
          } catch {
            return;
          }

          if (eventType === 'connected') {
            retryAttemptRef.current = 0;
            setConnectionState('connected');
            void refreshOnlinePresence();
          } else {
            const entry: RealtimeStreamEvent = {
              type: eventType,
              data: parsed as SseEventPayloads[typeof eventType],
              receivedAt: new Date().toISOString(),
            };
            setLatestEvents((prev) => [entry, ...prev].slice(0, MAX_LATEST_EVENTS));
          }

          if (eventType === 'presence_update') {
            const payload = parsed as SseEventPayloads['presence_update'];
            if (typeof payload.onlineCount === 'number') {
              setOnlineCount(payload.onlineCount);
            }
          }

          if (eventType === 'notification') {
            setUnreadNotificationsDelta((c) => c + 1);
          }

          dispatchEvent(eventType, parsed as SseEventPayloads[typeof eventType]);
        });
      }

      es.onerror = () => {
        if (cancelled) return;
        if (es.readyState === EventSource.CLOSED) {
          es.close();
          if (eventSourceRef.current === es) {
            eventSourceRef.current = null;
          }
          setConnectionState('reconnecting');
          const delayMs = Math.min(30_000, 2000 * 2 ** retryAttemptRef.current);
          retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, 5);
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null;
              connect();
            }, delayMs);
          }
        } else {
          setConnectionState('reconnecting');
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setConnectionState('offline');
    };
  }, [hasCitizen, dispatchEvent, refreshOnlinePresence]);

  // Fallback & keep-alive presence heartbeat (every 60s while tab is visible)
  useEffect(() => {
    if (!hasCitizen) return;

    const sendHeartbeat = () => {
      lastHeartbeatAtRef.current = Date.now();
      void phase6Api
        .sendPresenceHeartbeat()
        .then(() => {
          void refreshOnlinePresence();
        })
        .catch(() => {
          // Graceful degradation if network is offline
        });
    };

    // Mark the connection fresh immediately; do not wait for the first
    // interval tick, which is especially important after reconnecting.
    sendHeartbeat();
    const intervalId = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastHeartbeatAtRef.current > 30_000) {
          sendHeartbeat();
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [hasCitizen, refreshOnlinePresence]);

  const value = useMemo<RealtimeContextValue>(
    () => ({
      connectionState,
      isConnected: connectionState === 'connected',
      onlineCount,
      departmentOnlineCounts,
      unreadNotificationsDelta,
      resetUnreadNotificationsDelta,
      latestEvents,
      refreshOnlinePresence,
      subscribe,
    }),
    [
      connectionState,
      onlineCount,
      departmentOnlineCounts,
      unreadNotificationsDelta,
      resetUnreadNotificationsDelta,
      latestEvents,
      refreshOnlinePresence,
      subscribe,
    ]
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
};

export function useOptionalRealtime(): RealtimeContextValue | null {
  return useContext(RealtimeContext) ?? null;
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used within a RealtimeProvider');
  }
  return ctx;
}

export function useRealtimeEvent<K extends SseEventType>(
  eventType: K,
  handler: RealtimeEventCallback<K>
): void {
  const ctx = useContext(RealtimeContext);
  const handlerRef = useRef<RealtimeEventCallback<K>>(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!ctx) return;
    return ctx.subscribe(eventType, (payload) => {
      handlerRef.current(payload);
    });
  }, [ctx, eventType]);
}

export default RealtimeContext;
