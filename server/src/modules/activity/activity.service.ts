import { EventEmitter } from 'node:events';
import type { ActivityEventType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { sseManager } from '../sse/sse.manager';

export type ActivityCategory =
  | 'ALL'
  | 'MISSIONS'
  | 'RECRUITMENT'
  | 'CONTRIBUTIONS'
  | 'PROJECTS'
  | 'ACHIEVEMENTS'
  | 'EVENTS';

const CATEGORY_EVENT_TYPES: Record<Exclude<ActivityCategory, 'ALL'>, ActivityEventType[]> = {
  MISSIONS: ['MISSION_ACCEPTED', 'MISSION_COMPLETED'],
  RECRUITMENT: [
    'REFERRAL_REGISTERED',
    'REFERRAL_QUALIFIED',
    'RECRUITMENT_MILESTONE',
    'RECRUITMENT_LEVEL_UP',
  ],
  CONTRIBUTIONS: ['PROJECT_CONTRIBUTION', 'EVENT_CONTRIBUTION'],
  PROJECTS: [
    'PROJECT_CONTRIBUTION',
    'PROJECT_COMPLETED',
    'DISTRICT_UPGRADED',
    'COLONY_STAGE_UPGRADED',
  ],
  ACHIEVEMENTS: ['ACHIEVEMENT_UNLOCKED'],
  EVENTS: [
    'EVENT_CREATED',
    'EVENT_STARTED',
    'EVENT_REGISTERED',
    'EVENT_CONTRIBUTION',
    'EVENT_OBJECTIVE_COMPLETED',
    'EVENT_COMPLETED',
    'ANNOUNCEMENT_PUBLISHED',
  ],
};

export interface CreateActivityEventInput {
  eventType: ActivityEventType;
  citizenId?: string | null;
  missionId?: string | null;
  projectId?: string | null;
  departmentId?: string | null;
  districtId?: string | null;
  civilizationEventId?: string | null;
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
  civilizationEventId: string | null;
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
    civilizationEventId: row.civilizationEventId ?? null,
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
        civilizationEventId: input.civilizationEventId ?? null,
        title: input.title,
        description: input.description,
        metadata: input.metadata,
      },
      include: ACTIVITY_INCLUDE,
    });

    const dto = toActivityEventDTO(created);
    activityBus.emit('activity', dto);
    sseManager.broadcast({ event: 'activity_feed', data: dto });
    return dto;
  },

  async listEvents(options: {
    page?: number;
    limit?: number;
    cursor?: string;
    category?: ActivityCategory;
    eventType?: ActivityEventType;
    districtId?: string;
    citizenId?: string;
  }) {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 25));

    const where: Prisma.ActivityEventWhereInput = {};
    if (options.eventType) {
      where.eventType = options.eventType;
    } else if (options.category && options.category !== 'ALL') {
      const types = CATEGORY_EVENT_TYPES[options.category];
      if (types) {
        where.eventType = { in: types };
      }
    }
    if (options.districtId) where.districtId = options.districtId.toUpperCase();
    if (options.citizenId) {
      where.citizen = { citizenId: options.citizenId.toUpperCase() };
    }

    const [total, rows] = await Promise.all([
      prisma.activityEvent.count({ where }),
      prisma.activityEvent.findMany({
        where,
        include: ACTIVITY_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(options.cursor
          ? { cursor: { id: options.cursor }, skip: 1 }
          : { skip: (page - 1) * limit }),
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
        nextCursor: rows.length === limit ? rows[rows.length - 1].id : null,
      },
    };
  },
};
