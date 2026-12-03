import type { PresenceStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../utils/errors';
import { sseManager } from '../sse/sse.manager';

const STALE_PRESENCE_THRESHOLD_MS = 10 * 60 * 1000;
const RECENTLY_ACTIVE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface PublicPresenceCitizenDTO {
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  department: string | null;
  departmentName: string | null;
  status: PresenceStatus | string;
  lastSeenAt: string;
}

const CITIZEN_PUBLIC_PRESENCE_SELECT = {
  citizenId: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  suitColor: true,
  department: {
    select: {
      id: true,
      slug: true,
      name: true,
    },
  },
} as const;

async function broadcastPresenceUpdate(
  citizenInternalId: string,
  status: PresenceStatus
): Promise<void> {
  const [citizen, onlineCount] = await Promise.all([
    prisma.citizen.findUnique({
      where: { id: citizenInternalId },
      select: CITIZEN_PUBLIC_PRESENCE_SELECT,
    }),
    prisma.citizenPresence.count({
      where: { status: 'ONLINE' },
    }),
  ]);

  if (!citizen) {
    return;
  }

  sseManager.broadcast({
    event: 'presence_update',
    data: {
      citizenId: citizen.citizenId,
      username: citizen.username,
      displayName: citizen.displayName,
      avatarUrl: citizen.avatarUrl,
      suitColor: citizen.suitColor,
      department: citizen.department?.slug ?? null,
      status,
      onlineCount,
      timestamp: new Date().toISOString(),
    },
  });
}

function buildDepartmentFilter(departmentId?: string): Prisma.CitizenWhereInput | undefined {
  if (!departmentId) {
    return undefined;
  }
  return {
    OR: [
      { departmentId },
      { department: { slug: departmentId.toUpperCase() } },
    ],
  };
}

export const presenceService = {
  async getOnlineCount(): Promise<number> {
    return prisma.citizenPresence.count({ where: { status: 'ONLINE' } });
  },

  async recordConnect(citizenId: string): Promise<void> {
    const now = new Date();
    const existing = await prisma.citizenPresence.findUnique({
      where: { citizenId },
      select: { status: true },
    });
    const wasOnline = existing?.status === 'ONLINE';

    await prisma.citizenPresence.upsert({
      where: { citizenId },
      update: {
        sessionCount: { increment: 1 },
        status: 'ONLINE',
        lastSeenAt: now,
        updatedAt: now,
      },
      create: {
        citizenId,
        status: 'ONLINE',
        lastSeenAt: now,
        sessionCount: 1,
      },
    });

    if (!wasOnline) {
      await broadcastPresenceUpdate(citizenId, 'ONLINE');
    }
  },

  async recordDisconnect(citizenId: string): Promise<void> {
    const now = new Date();
    const transitionedToOffline = await prisma.$transaction(async (tx) => {
      const existing = await tx.citizenPresence.findUnique({
        where: { citizenId },
        select: { status: true, sessionCount: true },
      });

      if (!existing) {
        await tx.citizenPresence.create({
          data: {
            citizenId,
            status: 'OFFLINE',
            sessionCount: 0,
            lastSeenAt: now,
          },
        });
        return false;
      }

      const nextCount = Math.max(0, existing.sessionCount - 1);
      const nextStatus: PresenceStatus = nextCount <= 0 ? 'OFFLINE' : 'ONLINE';

      await tx.citizenPresence.update({
        where: { citizenId },
        data: {
          sessionCount: nextCount,
          status: nextStatus,
          lastSeenAt: now,
        },
      });

      return existing.status !== 'OFFLINE' && nextStatus === 'OFFLINE';
    });

    if (transitionedToOffline) {
      await broadcastPresenceUpdate(citizenId, 'OFFLINE');
    }
  },

  async recordHeartbeat(citizenId: string): Promise<{
    citizenId: string;
    status: PresenceStatus;
    lastSeenAt: string;
  }> {
    const now = new Date();
    const existing = await prisma.citizenPresence.findUnique({
      where: { citizenId },
      select: { status: true },
    });
    const wasOnline = existing?.status === 'ONLINE';

    const updated = await prisma.citizenPresence.upsert({
      where: { citizenId },
      update: {
        status: 'ONLINE',
        lastSeenAt: now,
        updatedAt: now,
      },
      create: {
        citizenId,
        status: 'ONLINE',
        lastSeenAt: now,
        sessionCount: 0,
      },
      include: {
        citizen: {
          select: { citizenId: true },
        },
      },
    });

    if (!wasOnline) {
      await broadcastPresenceUpdate(citizenId, 'ONLINE');
    }

    return {
      citizenId: updated.citizen.citizenId,
      status: updated.status,
      lastSeenAt: updated.lastSeenAt.toISOString(),
    };
  },

  async expireStalePresence(): Promise<void> {
    const cutoff = new Date(Date.now() - STALE_PRESENCE_THRESHOLD_MS);
    const staleRows = await prisma.citizenPresence.findMany({
      where: {
        status: { not: 'OFFLINE' },
        lastSeenAt: { lt: cutoff },
      },
      select: { id: true, citizenId: true },
    });

    if (staleRows.length === 0) {
      return;
    }

    await prisma.citizenPresence.updateMany({
      where: {
        id: { in: staleRows.map((row) => row.id) },
      },
      data: {
        status: 'OFFLINE',
        sessionCount: 0,
      },
    });

    for (const row of staleRows) {
      await broadcastPresenceUpdate(row.citizenId, 'OFFLINE');
    }
  },

  async getOnlineCitizens(
    params: { departmentId?: string; limit?: number } = {}
  ): Promise<PublicPresenceCitizenDTO[]> {
    const limit = Math.min(100, Math.max(1, params.limit ?? 50));
    const citizenFilter = buildDepartmentFilter(params.departmentId);

    const rows = await prisma.citizenPresence.findMany({
      where: {
        status: 'ONLINE',
        ...(citizenFilter ? { citizen: citizenFilter } : {}),
      },
      include: {
        citizen: {
          select: CITIZEN_PUBLIC_PRESENCE_SELECT,
        },
      },
      orderBy: { lastSeenAt: 'desc' },
      take: limit,
    });

    return rows.map((row) => ({
      citizenId: row.citizen.citizenId,
      username: row.citizen.username,
      displayName: row.citizen.displayName,
      avatarUrl: row.citizen.avatarUrl,
      suitColor: row.citizen.suitColor,
      department: row.citizen.department?.slug ?? null,
      departmentName: row.citizen.department?.name ?? null,
      status: row.status,
      lastSeenAt: row.lastSeenAt.toISOString(),
    }));
  },

  async getRecentlyActiveCitizens(
    params: { departmentId?: string; limit?: number } = {}
  ): Promise<PublicPresenceCitizenDTO[]> {
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const since = new Date(Date.now() - RECENTLY_ACTIVE_WINDOW_MS);
    const citizenFilter = buildDepartmentFilter(params.departmentId);

    const rows = await prisma.citizenPresence.findMany({
      where: {
        status: { not: 'ONLINE' },
        lastSeenAt: { gte: since },
        ...(citizenFilter ? { citizen: citizenFilter } : {}),
      },
      include: {
        citizen: {
          select: CITIZEN_PUBLIC_PRESENCE_SELECT,
        },
      },
      orderBy: { lastSeenAt: 'desc' },
      take: limit,
    });

    return rows.map((row) => ({
      citizenId: row.citizen.citizenId,
      username: row.citizen.username,
      displayName: row.citizen.displayName,
      avatarUrl: row.citizen.avatarUrl,
      suitColor: row.citizen.suitColor,
      department: row.citizen.department?.slug ?? null,
      departmentName: row.citizen.department?.name ?? null,
      status: row.status,
      lastSeenAt: row.lastSeenAt.toISOString(),
    }));
  },

  async getDepartmentOnlineCount(departmentId: string): Promise<number> {
    const citizenFilter = buildDepartmentFilter(departmentId);
    return prisma.citizenPresence.count({
      where: {
        status: 'ONLINE',
        ...(citizenFilter ? { citizen: citizenFilter } : {}),
      },
    });
  },

  async getDepartmentOnlineCounts(): Promise<Record<string, number>> {
    const [departments, onlineRows] = await Promise.all([
      prisma.department.findMany({
        select: { id: true, slug: true },
      }),
      prisma.citizenPresence.findMany({
        where: { status: 'ONLINE' },
        select: {
          citizen: {
            select: {
              department: {
                select: { slug: true },
              },
            },
          },
        },
      }),
    ]);

    const counts: Record<string, number> = {};
    for (const dept of departments) {
      counts[dept.slug] = 0;
    }

    for (const row of onlineRows) {
      const slug = row.citizen.department?.slug;
      if (slug) {
        counts[slug] = (counts[slug] ?? 0) + 1;
      }
    }

    return counts;
  },

  async getCitizenPresence(publicOrInternalId: string): Promise<{
    citizenId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    suitColor: string;
    department: string | null;
    departmentName: string | null;
    status: PresenceStatus;
    lastSeenAt: string | null;
  }> {
    const normalized = publicOrInternalId.trim();
    const citizen = await prisma.citizen.findFirst({
      where: {
        OR: [
          { citizenId: normalized.toUpperCase() },
          { id: normalized },
        ],
      },
      select: {
        ...CITIZEN_PUBLIC_PRESENCE_SELECT,
        presence: {
          select: {
            status: true,
            lastSeenAt: true,
          },
        },
      },
    });

    if (!citizen) {
      throw new NotFoundError(`Citizen not found: ${publicOrInternalId}`, 'CITIZEN_NOT_FOUND');
    }

    return {
      citizenId: citizen.citizenId,
      username: citizen.username,
      displayName: citizen.displayName,
      avatarUrl: citizen.avatarUrl,
      suitColor: citizen.suitColor,
      department: citizen.department?.slug ?? null,
      departmentName: citizen.department?.name ?? null,
      status: citizen.presence?.status ?? 'OFFLINE',
      lastSeenAt: citizen.presence?.lastSeenAt ? citizen.presence.lastSeenAt.toISOString() : null,
    };
  },
};
