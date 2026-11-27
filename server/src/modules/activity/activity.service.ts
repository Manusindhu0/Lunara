import { EventEmitter } from 'node:events';
import type { ActivityEventType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';

export interface CreateActivityEventInput {
  eventType: ActivityEventType;
  citizenId?: string | null;
  missionId?: string | null;
  projectId?: string | null;
  departmentId?: string | null;
  districtId?: string | null;
  title: string;
  description: string;
  metadata?: Prisma.InputJsonValue;
}

export interface ActivityEventDTO {
  id: string;
  eventType: ActivityEventType;
  title: string;
  description: string;
  districtId: string | null;
  metadata: unknown;
  createdAt: string;
  citizen: {
    citizenId: string;
    username: string;
    displayName: string;
    suitColor: string;
  } | null;
  mission: {
    id: string;
    missionCode: string;
    title: string;
  } | null;
  project: {
    id: string;
    projectCode: string;
    title: string;
  } | null;
  department: {
    slug: string;
    name: string;
    accentColor: string;
  } | null;
}

class ActivityEventBus extends EventEmitter {}

export const activityBus = new ActivityEventBus();
activityBus.setMaxListeners(100);

const ACTIVITY_INCLUDE = {
  citizen: {
    select: {
      citizenId: true,
      username: true,
      displayName: true,
      suitColor: true,
    },
  },
  mission: {
    select: {
      id: true,
      missionCode: true,
      title: true,
    },
  },
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
    },
  },
  department: {
    select: {
      slug: true,
      name: true,
      accentColor: true,
    },
  },
} as const;

type ActivityRow = Prisma.ActivityEventGetPayload<{ include: typeof ACTIVITY_INCLUDE }>;

export function toActivityEventDTO(row: ActivityRow): ActivityEventDTO {
  return {
    id: row.id,
    eventType: row.eventType,
    title: row.title,
    description: row.description,
    districtId: row.districtId,
    metadata: row.metadata ?? null,
    createdAt: row.createdAt.toISOString(),
    citizen: row.citizen ?? null,
    mission: row.mission ?? null,
    project: row.project ?? null,
    department: row.department ?? null,
  };
}

export const activityService = {
  async recordEvent(
    tx: Prisma.TransactionClient | typeof prisma,
    input: CreateActivityEventInput
  ): Promise<ActivityEventDTO> {
    const created = await tx.activityEvent.create({
      data: {
        eventType: input.eventType,
        citizenId: input.citizenId ?? null,
        missionId: input.missionId ?? null,
        projectId: input.projectId ?? null,
        departmentId: input.departmentId ?? null,
        districtId: input.districtId ?? null,
        title: input.title,
        description: input.description,
        metadata: input.metadata,
      },
      include: ACTIVITY_INCLUDE,
    });

    const dto = toActivityEventDTO(created);
    activityBus.emit('activity', dto);
    return dto;
  },

  async listEvents(options: {
    page?: number;
    limit?: number;
    eventType?: ActivityEventType;
    districtId?: string;
    citizenId?: string;
  }) {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 25));

    const where: Prisma.ActivityEventWhereInput = {};
    if (options.eventType) where.eventType = options.eventType;
    if (options.districtId) where.districtId = options.districtId.toUpperCase();
    if (options.citizenId) {
      where.citizen = { citizenId: options.citizenId.toUpperCase() };
    }

    const [total, rows] = await Promise.all([
      prisma.activityEvent.count({ where }),
      prisma.activityEvent.findMany({
        where,
        include: ACTIVITY_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      events: rows.map(toActivityEventDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },
};
