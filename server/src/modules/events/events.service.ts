import crypto from 'node:crypto';
import type { EventStatus, Prisma, RegistrationStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import { activityService } from '../activity/activity.service';
import { notificationsService } from '../notifications/notifications.service';
import { rewardService } from '../progression/reward.service';
import { sseManager } from '../sse/sse.manager';
import type {
  ContributeInput,
  CreateEventInput,
  DiscussionQuery,
  ListEventsQuery,
} from './events.schemas';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_STATUS_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  DRAFT: ['SCHEDULED', 'CANCELLED'],
  SCHEDULED: ['REGISTRATION_OPEN', 'CANCELLED'],
  REGISTRATION_OPEN: ['UPCOMING', 'CANCELLED'],
  UPCOMING: ['LIVE', 'CANCELLED'],
  LIVE: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const ACTIVE_REGISTRATION_STATUSES: RegistrationStatus[] = ['REGISTERED', 'ATTENDED'];

const PUBLIC_CITIZEN_SELECT = {
  citizenId: true,
  username: true,
  displayName: true,
  suitColor: true,
  careerRank: true,
  level: true,
  department: {
    select: {
      id: true,
      slug: true,
      name: true,
      accentColor: true,
    },
  },
} as const;

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || 'lunar-event';
}

async function generateUniqueSlug(tx: Prisma.TransactionClient, title: string): Promise<string> {
  const base = slugifyTitle(title);
  const existing = await tx.civilizationEvent.findUnique({
    where: { slug: base },
    select: { id: true },
  });
  if (!existing) return base;

  for (let i = 2; i <= 20; i += 1) {
    const candidate = `${base}-${i}`;
    const hit = await tx.civilizationEvent.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!hit) return candidate;
  }

  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

async function resolveEventIdOrSlug(
  eventIdOrSlug: string,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? prisma;
  const trimmed = eventIdOrSlug.trim();
  const isUuid = UUID_REGEX.test(trimmed);
  const event = await client.civilizationEvent.findUnique({
    where: isUuid ? { id: trimmed } : { slug: trimmed.toLowerCase() },
  });
  if (!event) {
    throw new NotFoundError('Civilization event not found', 'EVENT_NOT_FOUND');
  }
  return event;
}

function toObjectiveDTO(obj: {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  objectiveType: string;
  targetCount: number;
  currentCount: number;
  isCompleted: boolean;
  completedAt: Date | null;
  sortOrder: number;
}) {
  return {
    id: obj.id,
    eventId: obj.eventId,
    title: obj.title,
    description: obj.description,
    objectiveType: obj.objectiveType,
    targetCount: obj.targetCount,
    currentCount: obj.currentCount,
    progressPercent:
      obj.targetCount > 0 ? Math.min(100, Math.round((obj.currentCount / obj.targetCount) * 100)) : 0,
    isCompleted: obj.isCompleted,
    completedAt: obj.completedAt ? obj.completedAt.toISOString() : null,
    sortOrder: obj.sortOrder,
  };
}

function buildEventSummaryInclude(viewerCitizenId?: string | null) {
  return {
    hostCitizen: {
      select: {
        citizenId: true,
        username: true,
        displayName: true,
        suitColor: true,
      },
    },
    objectives: {
      orderBy: { sortOrder: 'asc' as const },
    },
    _count: {
      select: {
        registrations: {
          where: { status: { in: ACTIVE_REGISTRATION_STATUSES } },
        },
        discussionMessages: {
          where: { isDeleted: false },
        },
      },
    },
    ...(viewerCitizenId
      ? {
          registrations: {
            where: { citizenId: viewerCitizenId },
            select: {
              id: true,
              status: true,
              registeredAt: true,
              cancelledAt: true,
            },
          },
        }
      : {}),
  };
}

function toEventSummaryDTO(
  row: {
    id: string;
    title: string;
    slug: string;
    description: string;
    coverImageUrl: string | null;
    category: string;
    status: EventStatus;
    startsAt: Date;
    endsAt: Date;
    registrationDeadline: Date | null;
    minParticipants: number | null;
    maxParticipants: number | null;
    participationRequirements: string | null;
    xpReward: number;
    ccReward: number;
    createdAt: Date;
    updatedAt: Date;
    hostCitizen: {
      citizenId: string;
      username: string;
      displayName: string;
      suitColor: string;
    } | null;
    objectives: Array<{
      id: string;
      eventId: string;
      title: string;
      description: string | null;
      objectiveType: string;
      targetCount: number;
      currentCount: number;
      isCompleted: boolean;
      completedAt: Date | null;
      sortOrder: number;
    }>;
    _count: {
      registrations: number;
      discussionMessages: number;
    };
    registrations?: Array<{
      id: string;
      status: RegistrationStatus;
      registeredAt: Date;
      cancelledAt: Date | null;
    }>;
  }
) {
  const viewerReg = row.registrations?.[0] ?? null;
  const isRegistered =
    viewerReg !== null &&
    (viewerReg.status === 'REGISTERED' || viewerReg.status === 'ATTENDED');

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    coverImageUrl: row.coverImageUrl,
    category: row.category,
    status: row.status,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    registrationDeadline: row.registrationDeadline ? row.registrationDeadline.toISOString() : null,
    minParticipants: row.minParticipants,
    maxParticipants: row.maxParticipants,
    participationRequirements: row.participationRequirements,
    xpReward: row.xpReward,
    ccReward: row.ccReward,
    hostCitizen: row.hostCitizen,
    objectives: row.objectives.map(toObjectiveDTO),
    registrationsCount: row._count.registrations,
    discussionCount: row._count.discussionMessages,
    _count: {
      registrations: row._count.registrations,
    },
    isRegistered,
    myRegistration: viewerReg
      ? {
          id: viewerReg.id,
          status: viewerReg.status,
          registeredAt: viewerReg.registeredAt.toISOString(),
          cancelledAt: viewerReg.cancelledAt ? viewerReg.cancelledAt.toISOString() : null,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function computeEventRankings(eventId: string) {
  const grouped = await prisma.eventContribution.groupBy({
    by: ['citizenId'],
    where: { eventId, validationStatus: 'ACCEPTED' },
    _sum: { quantity: true },
    _count: { id: true },
    _min: { createdAt: true },
  });

  if (grouped.length === 0) {
    return {
      citizenRankings: [],
      departmentRankings: [],
      totalContributionQuantity: 0,
      totalContributionCount: 0,
    };
  }

  const citizens = await prisma.citizen.findMany({
    where: { id: { in: grouped.map((g) => g.citizenId) } },
    select: {
      id: true,
      ...PUBLIC_CITIZEN_SELECT,
    },
  });
  const citizenMap = new Map(citizens.map((c) => [c.id, c]));

  let totalContributionQuantity = 0;
  let totalContributionCount = 0;

  const citizenEntries = grouped
    .map((g) => {
      const c = citizenMap.get(g.citizenId);
      if (!c) return null;
      const totalQuantity = g._sum.quantity ?? 0;
      const contributionCount = g._count.id ?? 0;
      const firstContributionAt = g._min.createdAt ?? new Date(0);
      totalContributionQuantity += totalQuantity;
      totalContributionCount += contributionCount;
      return {
        internalCitizenId: c.id,
        citizenId: c.citizenId,
        username: c.username,
        displayName: c.displayName,
        suitColor: c.suitColor,
        careerRank: c.careerRank,
        level: c.level,
        department: c.department,
        totalQuantity,
        contributionCount,
        firstContributionAt,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (b.totalQuantity !== a.totalQuantity) return b.totalQuantity - a.totalQuantity;
      const timeDiff = a.firstContributionAt.getTime() - b.firstContributionAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.citizenId.localeCompare(b.citizenId);
    });

  const deptBuckets = new Map<
    string,
    {
      department: { id: string; slug: string; name: string; accentColor: string };
      totalQuantity: number;
      contributionCount: number;
      contributorCount: number;
      firstContributionAt: Date;
    }
  >();

  for (const entry of citizenEntries) {
    const dept = entry.department;
    const existing = deptBuckets.get(dept.id);
    if (!existing) {
      deptBuckets.set(dept.id, {
        department: dept,
        totalQuantity: entry.totalQuantity,
        contributionCount: entry.contributionCount,
        contributorCount: 1,
        firstContributionAt: entry.firstContributionAt,
      });
    } else {
      existing.totalQuantity += entry.totalQuantity;
      existing.contributionCount += entry.contributionCount;
      existing.contributorCount += 1;
      if (entry.firstContributionAt < existing.firstContributionAt) {
        existing.firstContributionAt = entry.firstContributionAt;
      }
    }
  }

  const departmentRankings = Array.from(deptBuckets.values())
    .sort((a, b) => {
      if (b.totalQuantity !== a.totalQuantity) return b.totalQuantity - a.totalQuantity;
      const timeDiff = a.firstContributionAt.getTime() - b.firstContributionAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.department.name.localeCompare(b.department.name);
    })
    .map((d, idx) => ({
      rank: idx + 1,
      department: d.department,
      totalQuantity: d.totalQuantity,
      contributionCount: d.contributionCount,
      contributorCount: d.contributorCount,
    }));

  const citizenRankings = citizenEntries.slice(0, 50).map((c, idx) => ({
    rank: idx + 1,
    citizenId: c.citizenId,
    username: c.username,
    displayName: c.displayName,
    suitColor: c.suitColor,
    careerRank: c.careerRank,
    level: c.level,
    department: {
      slug: c.department.slug,
      name: c.department.name,
      accentColor: c.department.accentColor,
    },
    totalQuantity: c.totalQuantity,
    contributionCount: c.contributionCount,
    firstContributionAt: c.firstContributionAt.toISOString(),
  }));

  return {
    citizenRankings,
    departmentRankings,
    totalContributionQuantity,
    totalContributionCount,
  };
}

export const eventsService = {
  async listEvents(query: ListEventsQuery, viewerCitizenId?: string | null) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const now = new Date();

    if (query.mine && !viewerCitizenId) {
      return {
        events: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 1,
        },
      };
    }

    const where: Prisma.CivilizationEventWhereInput = {};
    const andConditions: Prisma.CivilizationEventWhereInput[] = [];

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.category && query.category !== 'ALL') {
      where.category = query.category;
    }
    if (query.search) {
      where.title = { contains: query.search, mode: 'insensitive' };
    }
    if (query.upcoming) {
      andConditions.push({ startsAt: { gt: now } });
    }
    if (query.past) {
      andConditions.push({
        OR: [{ endsAt: { lt: now } }, { status: 'COMPLETED' }],
      });
    }
    if (query.from) {
      andConditions.push({ endsAt: { gte: query.from } });
    }
    if (query.to) {
      andConditions.push({ startsAt: { lte: query.to } });
    }
    if (query.mine && viewerCitizenId) {
      andConditions.push({
        registrations: {
          some: {
            citizenId: viewerCitizenId,
            status: { in: ['REGISTERED', 'ATTENDED', 'WAITLISTED'] },
          },
        },
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const orderBy: Prisma.CivilizationEventOrderByWithRelationInput = query.past
      ? { startsAt: 'desc' }
      : { startsAt: 'asc' };

    const [total, rows] = await Promise.all([
      prisma.civilizationEvent.count({ where }),
      prisma.civilizationEvent.findMany({
        where,
        include: buildEventSummaryInclude(viewerCitizenId),
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      events: rows.map(toEventSummaryDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getEvent(eventIdOrSlug: string, viewerCitizenId?: string | null) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const [
      eventRow,
      waitlistCount,
      rankings,
      onlineRegistrations,
      onlineParticipantsCount,
    ] = await Promise.all([
      prisma.civilizationEvent.findUniqueOrThrow({
        where: { id: resolved.id },
        include: buildEventSummaryInclude(viewerCitizenId),
      }),
      prisma.eventRegistration.count({
        where: { eventId: resolved.id, status: 'WAITLISTED' },
      }),
      computeEventRankings(resolved.id),
      prisma.eventRegistration.findMany({
        where: {
          eventId: resolved.id,
          status: { in: ACTIVE_REGISTRATION_STATUSES },
          citizen: {
            presence: { status: 'ONLINE' },
          },
        },
        orderBy: { registeredAt: 'asc' },
        take: 50,
        select: {
          citizen: {
            select: {
              citizenId: true,
              username: true,
              displayName: true,
              suitColor: true,
              careerRank: true,
              department: {
                select: {
                  slug: true,
                  name: true,
                  accentColor: true,
                },
              },
            },
          },
        },
      }),
      prisma.eventRegistration.count({
        where: {
          eventId: resolved.id,
          status: { in: ACTIVE_REGISTRATION_STATUSES },
          citizen: {
            presence: { status: 'ONLINE' },
          },
        },
      }),
    ]);

    const summary = toEventSummaryDTO(eventRow);

    return {
      ...summary,
      waitlistCount,
      topContributors: rankings.citizenRankings.slice(0, 10),
      departmentRankings: rankings.departmentRankings,
      onlineParticipantsCount,
      onlineParticipants: onlineRegistrations.map((r) => r.citizen),
    };
  },

  async createEvent(adminUserId: string, input: CreateEventInput) {
    let hostCitizenInternalId: string | null = null;
    if (input.hostCitizenId) {
      const trimmedHost = input.hostCitizenId.trim();
      const host = await prisma.citizen.findFirst({
        where: UUID_REGEX.test(trimmedHost)
          ? { id: trimmedHost }
          : { citizenId: trimmedHost.toUpperCase() },
        select: { id: true },
      });
      if (!host) {
        throw new NotFoundError('Host citizen not found', 'HOST_CITIZEN_NOT_FOUND');
      }
      hostCitizenInternalId = host.id;
    }

    const createdId = await prisma.$transaction(async (tx) => {
      const slug = await generateUniqueSlug(tx, input.title);

      const event = await tx.civilizationEvent.create({
        data: {
          title: input.title,
          slug,
          description: input.description,
          coverImageUrl: input.coverImageUrl ?? null,
          category: input.category,
          hostCitizenId: hostCitizenInternalId,
          status: input.status ?? 'DRAFT',
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          registrationDeadline: input.registrationDeadline ?? null,
          minParticipants: input.minParticipants ?? null,
          maxParticipants: input.maxParticipants ?? null,
          participationRequirements: input.participationRequirements ?? null,
          xpReward: input.xpReward ?? 0,
          ccReward: input.ccReward ?? 0,
          createdByUserId: adminUserId,
          objectives: {
            create: input.objectives.map((obj, index) => ({
              title: obj.title,
              description: obj.description ?? null,
              objectiveType: obj.objectiveType,
              targetCount: obj.targetCount,
              sortOrder: obj.sortOrder ?? index,
            })),
          },
        },
      });

      await activityService.recordEvent(tx, {
        eventType: 'EVENT_CREATED',
        citizenId: hostCitizenInternalId,
        civilizationEventId: event.id,
        title: `New Event Scheduled: ${event.title}`,
        description: `${event.category} event "${event.title}" has been created.`,
        metadata: {
          eventId: event.id,
          slug: event.slug,
          category: event.category,
          status: event.status,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'EVENT_CREATED',
          targetType: 'CivilizationEvent',
          targetId: event.id,
          details: {
            title: event.title,
            slug: event.slug,
            status: event.status,
            category: event.category,
            objectivesCount: input.objectives.length,
          },
        },
      });

      return event.id;
    });

    return this.getEvent(createdId);
  },

  async updateEventStatus(
    eventIdOrSlug: string,
    newStatus: EventStatus,
    adminUserId: string,
    reason?: string
  ) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const allowed = VALID_STATUS_TRANSITIONS[resolved.status] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestError(
        `Invalid event status transition from ${resolved.status} to ${newStatus}`,
        'INVALID_STATUS_TRANSITION'
      );
    }

    if (newStatus === 'COMPLETED') {
      await this.finalizeEvent(resolved.id, adminUserId);
      await prisma.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'EVENT_STATUS_UPDATED',
          targetType: 'CivilizationEvent',
          targetId: resolved.id,
          details: {
            previousStatus: resolved.status,
            newStatus: 'COMPLETED',
            reason: reason ?? null,
          },
        },
      });
      return this.getEvent(resolved.id);
    }

    const now = new Date();
    let wentLive = false;

    await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string; status: EventStatus; startsAt: Date }>>`
        SELECT id, status, "startsAt"
        FROM "CivilizationEvent"
        WHERE id = ${resolved.id}
        FOR UPDATE
      `;
      const current = lockedRows[0];
      if (!current) {
        throw new NotFoundError('Civilization event not found', 'EVENT_NOT_FOUND');
      }

      const currentAllowed = VALID_STATUS_TRANSITIONS[current.status] ?? [];
      if (!currentAllowed.includes(newStatus)) {
        throw new BadRequestError(
          `Invalid event status transition from ${current.status} to ${newStatus}`,
          'INVALID_STATUS_TRANSITION'
        );
      }

      const updateData: Prisma.CivilizationEventUpdateInput = {
        status: newStatus,
      };
      if (newStatus === 'LIVE' && current.startsAt > now) {
        updateData.startsAt = now;
      }

      const updated = await tx.civilizationEvent.update({
        where: { id: current.id },
        data: updateData,
      });

      if (newStatus === 'LIVE') {
        wentLive = true;
        await activityService.recordEvent(tx, {
          eventType: 'EVENT_STARTED',
          civilizationEventId: updated.id,
          title: `Event Now Live: ${updated.title}`,
          description: `${updated.title} is now live and accepting citizen contributions.`,
          metadata: {
            eventId: updated.id,
            slug: updated.slug,
          },
        });

        const registered = await tx.eventRegistration.findMany({
          where: {
            eventId: updated.id,
            status: { in: ACTIVE_REGISTRATION_STATUSES },
          },
          select: {
            citizenId: true,
            citizen: { select: { userId: true } },
          },
        });

        for (const reg of registered) {
          await notificationsService.create(tx, {
            userId: reg.citizen.userId,
            citizenId: reg.citizenId,
            type: 'EVENT_STARTED',
            title: `Event Live: ${updated.title}`,
            message: `${updated.title} has started! Join the colony effort and contribute to objectives.`,
            actionUrl: `/events/${updated.slug}`,
            metadata: { eventId: updated.id, slug: updated.slug },
          });
        }
      }

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'EVENT_STATUS_UPDATED',
          targetType: 'CivilizationEvent',
          targetId: updated.id,
          details: {
            previousStatus: current.status,
            newStatus,
            reason: reason ?? null,
          },
        },
      });
    });

    if (wentLive) {
      sseManager.broadcast({
        event: 'event_started',
        data: {
          eventId: resolved.id,
          slug: resolved.slug,
          title: resolved.title,
        },
      });
    }

    return this.getEvent(resolved.id);
  },

  async registerForEvent(eventIdOrSlug: string, citizenId: string) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const result = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          title: string;
          slug: string;
          status: EventStatus;
          registrationDeadline: Date | null;
          maxParticipants: number | null;
        }>
      >`
        SELECT id, title, slug, status, "registrationDeadline", "maxParticipants"
        FROM "CivilizationEvent"
        WHERE id = ${resolved.id}
        FOR UPDATE
      `;

      const event = locked[0];
      if (!event) {
        throw new NotFoundError('Civilization event not found', 'EVENT_NOT_FOUND');
      }

      if (event.status !== 'REGISTRATION_OPEN' && event.status !== 'UPCOMING') {
        throw new BadRequestError(
          `Event is not open for registration (status: ${event.status})`,
          'REGISTRATION_CLOSED'
        );
      }

      const now = new Date();
      if (event.registrationDeadline && event.registrationDeadline <= now) {
        throw new BadRequestError(
          'Registration deadline for this event has passed',
          'REGISTRATION_DEADLINE_PASSED'
        );
      }

      const existing = await tx.eventRegistration.findUnique({
        where: {
          eventId_citizenId: {
            eventId: event.id,
            citizenId,
          },
        },
      });

      if (existing && existing.status !== 'CANCELLED') {
        throw new ConflictError(
          'Citizen is already registered or waitlisted for this event',
          'ALREADY_REGISTERED'
        );
      }

      const activeCount = await tx.eventRegistration.count({
        where: {
          eventId: event.id,
          status: { in: ACTIVE_REGISTRATION_STATUSES },
        },
      });

      const waitlisted =
        event.maxParticipants !== null && activeCount >= event.maxParticipants;
      const targetStatus: RegistrationStatus = waitlisted ? 'WAITLISTED' : 'REGISTERED';

      const registration = existing
        ? await tx.eventRegistration.update({
            where: { id: existing.id },
            data: {
              status: targetStatus,
              registeredAt: now,
              cancelledAt: null,
            },
          })
        : await tx.eventRegistration.create({
            data: {
              eventId: event.id,
              citizenId,
              status: targetStatus,
            },
          });

      const citizen = await tx.citizen.findUnique({
        where: { id: citizenId },
        select: { userId: true, displayName: true, citizenId: true },
      });

      if (citizen) {
        await notificationsService.create(tx, {
          userId: citizen.userId,
          citizenId,
          type: 'EVENT_REGISTRATION',
          title: waitlisted
            ? `Waitlisted: ${event.title}`
            : `Registered: ${event.title}`,
          message: waitlisted
            ? `Capacity is currently full for ${event.title}. You have been placed on the waitlist.`
            : `Your registration for ${event.title} is confirmed.`,
          actionUrl: `/events/${event.slug}`,
          metadata: { eventId: event.id, waitlisted },
        });

        await activityService.recordEvent(tx, {
          eventType: 'EVENT_REGISTERED',
          citizenId,
          civilizationEventId: event.id,
          title: waitlisted
            ? `${citizen.displayName} joined waitlist for ${event.title}`
            : `${citizen.displayName} registered for ${event.title}`,
          description: waitlisted
            ? `${citizen.citizenId} was placed on the waitlist for ${event.title}.`
            : `${citizen.citizenId} registered to participate in ${event.title}.`,
          metadata: { eventId: event.id, slug: event.slug, waitlisted },
        });
      }

      return {
        registration: {
          id: registration.id,
          eventId: registration.eventId,
          citizenId: registration.citizenId,
          status: registration.status,
          registeredAt: registration.registeredAt.toISOString(),
          cancelledAt: registration.cancelledAt ? registration.cancelledAt.toISOString() : null,
        },
        waitlisted,
      };
    });

    return result;
  },

  async cancelRegistration(eventIdOrSlug: string, citizenId: string) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; title: string; slug: string; status: EventStatus }>
      >`
        SELECT id, title, slug, status
        FROM "CivilizationEvent"
        WHERE id = ${resolved.id}
        FOR UPDATE
      `;
      const event = locked[0];
      if (!event) {
        throw new NotFoundError('Civilization event not found', 'EVENT_NOT_FOUND');
      }

      if (event.status === 'COMPLETED') {
        throw new BadRequestError(
          'Cannot cancel registration for a completed event',
          'EVENT_ALREADY_COMPLETED'
        );
      }

      const existing = await tx.eventRegistration.findUnique({
        where: {
          eventId_citizenId: {
            eventId: event.id,
            citizenId,
          },
        },
      });

      if (!existing || existing.status === 'CANCELLED') {
        throw new NotFoundError('Active event registration not found', 'REGISTRATION_NOT_FOUND');
      }

      const wasRegistered = existing.status === 'REGISTERED' || existing.status === 'ATTENDED';

      await tx.eventRegistration.update({
        where: { id: existing.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
      });

      let promotedCitizenId: string | null = null;

      if (wasRegistered) {
        const nextWaitlisted = await tx.eventRegistration.findFirst({
          where: {
            eventId: event.id,
            status: 'WAITLISTED',
          },
          orderBy: { registeredAt: 'asc' },
          include: {
            citizen: {
              select: { id: true, userId: true, citizenId: true },
            },
          },
        });

        if (nextWaitlisted) {
          await tx.eventRegistration.update({
            where: { id: nextWaitlisted.id },
            data: { status: 'REGISTERED' },
          });
          promotedCitizenId = nextWaitlisted.citizen.citizenId;

          await notificationsService.create(tx, {
            userId: nextWaitlisted.citizen.userId,
            citizenId: nextWaitlisted.citizen.id,
            type: 'EVENT_REGISTRATION',
            title: `Spot Confirmed: ${event.title}`,
            message: `A slot opened up and you have been promoted from the waitlist for ${event.title}.`,
            actionUrl: `/events/${event.slug}`,
            metadata: { eventId: event.id, promotedFromWaitlist: true },
          });
        }
      }

      return {
        cancelled: true,
        promotedCitizenId,
      };
    });
  },

  async submitContribution(
    eventIdOrSlug: string,
    citizenId: string,
    input: ContributeInput
  ) {
    if (input.quantity < 1 || input.quantity > 100) {
      throw new BadRequestError('Contribution quantity must be between 1 and 100', 'INVALID_QUANTITY');
    }

    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const txResult = await prisma.$transaction(async (tx) => {
      const lockedEvents = await tx.$queryRaw<
        Array<{ id: string; title: string; slug: string; status: EventStatus; startsAt: Date; endsAt: Date }>
      >`
        SELECT id, title, slug, status, "startsAt", "endsAt"
        FROM "CivilizationEvent"
        WHERE id = ${resolved.id}
        FOR UPDATE
      `;
      const event = lockedEvents[0];
      if (!event) {
        throw new NotFoundError('Civilization event not found', 'EVENT_NOT_FOUND');
      }

      if (event.status !== 'LIVE') {
        throw new BadRequestError(
          `Contributions are only accepted when event is LIVE (current status: ${event.status})`,
          'EVENT_NOT_LIVE'
        );
      }

      const now = new Date();
      if (now < event.startsAt) {
        throw new BadRequestError('Event has not started', 'EVENT_NOT_STARTED');
      }
      if (now > event.endsAt) {
        throw new BadRequestError('Event contribution window has ended', 'EVENT_ENDED');
      }

      const registration = await tx.eventRegistration.findUnique({
        where: {
          eventId_citizenId: {
            eventId: event.id,
            citizenId,
          },
        },
      });

      if (!registration || !ACTIVE_REGISTRATION_STATUSES.includes(registration.status)) {
        throw new ForbiddenError(
          'You must be registered for this event to submit contributions',
          'NOT_REGISTERED'
        );
      }

      const lockedObjectives = await tx.$queryRaw<
        Array<{
          id: string;
          eventId: string;
          title: string;
          targetCount: number;
          currentCount: number;
          isCompleted: boolean;
        }>
      >`
        SELECT id, "eventId", title, "targetCount", "currentCount", "isCompleted"
        FROM "EventObjective"
        WHERE id = ${input.objectiveId}
        FOR UPDATE
      `;
      const objective = lockedObjectives[0];
      if (!objective || objective.eventId !== event.id) {
        throw new NotFoundError('Objective not found for this event', 'OBJECTIVE_NOT_FOUND');
      }

      const contribution = await tx.eventContribution.create({
        data: {
          eventId: event.id,
          objectiveId: objective.id,
          citizenId,
          quantity: input.quantity,
          contributionType: input.contributionType,
          validationStatus: 'ACCEPTED',
          notes: input.notes ?? null,
        },
      });

      let updatedObjective = await tx.eventObjective.update({
        where: { id: objective.id },
        data: {
          currentCount: { increment: input.quantity },
        },
      });

      let objectiveJustCompleted = false;
      if (!updatedObjective.isCompleted && updatedObjective.currentCount >= updatedObjective.targetCount) {
        updatedObjective = await tx.eventObjective.update({
          where: { id: objective.id },
          data: {
            isCompleted: true,
            completedAt: new Date(),
          },
        });
        objectiveJustCompleted = true;
      }

      const citizen = await tx.citizen.findUnique({
        where: { id: citizenId },
        select: { citizenId: true, displayName: true, departmentId: true, districtId: true },
      });

      await activityService.recordEvent(tx, {
        eventType: 'EVENT_CONTRIBUTION',
        citizenId,
        departmentId: citizen?.departmentId ?? null,
        districtId: citizen?.districtId ?? null,
        civilizationEventId: event.id,
        title: `${citizen?.displayName ?? 'Citizen'} contributed +${input.quantity} to ${event.title}`,
        description: `Contributed ${input.quantity} (${input.contributionType}) toward objective "${objective.title}".`,
        metadata: {
          eventId: event.id,
          objectiveId: objective.id,
          contributionId: contribution.id,
          quantity: input.quantity,
          contributionType: input.contributionType,
        },
      });

      if (objectiveJustCompleted) {
        await activityService.recordEvent(tx, {
          eventType: 'EVENT_OBJECTIVE_COMPLETED',
          citizenId,
          departmentId: citizen?.departmentId ?? null,
          districtId: citizen?.districtId ?? null,
          civilizationEventId: event.id,
          title: `Objective Completed: ${objective.title}`,
          description: `Colony citizens reached ${updatedObjective.currentCount}/${updatedObjective.targetCount} on "${objective.title}" in ${event.title}.`,
          metadata: {
            eventId: event.id,
            objectiveId: objective.id,
          },
        });
      }

      const remainingIncomplete = await tx.eventObjective.count({
        where: {
          eventId: event.id,
          isCompleted: false,
        },
      });

      return {
        event,
        contribution,
        objective: updatedObjective,
        objectiveJustCompleted,
        allObjectivesCompleted: remainingIncomplete === 0,
      };
    });

    const objectiveProgress = toObjectiveDTO(txResult.objective);

    sseManager.broadcast({
      event: 'objective_progress',
      data: {
        eventId: txResult.event.id,
        slug: txResult.event.slug,
        objectiveId: objectiveProgress.id,
        currentCount: objectiveProgress.currentCount,
        targetCount: objectiveProgress.targetCount,
        progressPercent: objectiveProgress.progressPercent,
        isCompleted: objectiveProgress.isCompleted,
      },
    });

    if (txResult.allObjectivesCompleted) {
      await this.finalizeEvent(txResult.event.id);
    }

    const rankings = await computeEventRankings(txResult.event.id);

    return {
      contribution: {
        id: txResult.contribution.id,
        eventId: txResult.contribution.eventId,
        objectiveId: txResult.contribution.objectiveId,
        quantity: txResult.contribution.quantity,
        contributionType: txResult.contribution.contributionType,
        validationStatus: txResult.contribution.validationStatus,
        notes: txResult.contribution.notes,
        createdAt: txResult.contribution.createdAt.toISOString(),
      },
      objectiveProgress,
      allObjectivesCompleted: txResult.allObjectivesCompleted,
      departmentRankings: rankings.departmentRankings,
    };
  },

  async finalizeEvent(eventIdOrSlug: string, actorUserId?: string) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          title: string;
          slug: string;
          status: EventStatus;
          xpReward: number;
          ccReward: number;
        }>
      >`
        SELECT id, title, slug, status, "xpReward", "ccReward"
        FROM "CivilizationEvent"
        WHERE id = ${resolved.id}
        FOR UPDATE
      `;
      const event = locked[0];
      if (!event) {
        throw new NotFoundError('Civilization event not found', 'EVENT_NOT_FOUND');
      }

      if (event.status === 'COMPLETED') {
        return {
          alreadyCompleted: true,
          eventId: event.id,
          slug: event.slug,
          title: event.title,
          rewardsGranted: 0,
        };
      }

      if (event.status === 'CANCELLED') {
        throw new BadRequestError('Cannot finalize a cancelled event', 'EVENT_CANCELLED');
      }

      const incompleteObjectiveCount = await tx.eventObjective.count({
        where: { eventId: event.id, isCompleted: false },
      });
      if (incompleteObjectiveCount > 0) {
        throw new BadRequestError(
          'Event cannot be completed until all configured objectives are satisfied',
          'EVENT_OBJECTIVES_INCOMPLETE'
        );
      }

      await tx.civilizationEvent.update({
        where: { id: event.id },
        data: { status: 'COMPLETED' },
      });

      const participants = await tx.eventRegistration.findMany({
        where: {
          eventId: event.id,
          status: { in: ACTIVE_REGISTRATION_STATUSES },
        },
        include: {
          citizen: {
            select: {
              id: true,
              userId: true,
              citizenId: true,
              displayName: true,
            },
          },
        },
      });

      let rewardsGranted = 0;

      for (const participant of participants) {
        const idempotencyKey = `event_${event.id}_citizen_${participant.citizenId}`;
        const existingReward = await tx.eventReward.findUnique({
          where: { idempotencyKey },
          select: { id: true },
        });

        if (!existingReward) {
          await tx.eventReward.create({
            data: {
              eventId: event.id,
              citizenId: participant.citizenId,
              rewardType: 'COMPLETION',
              xpAmount: event.xpReward,
              ccAmount: event.ccReward,
              reason: `Completed Civilization Event: ${event.title}`,
              idempotencyKey,
            },
          });

          if (event.xpReward > 0 || event.ccReward > 0) {
            await rewardService.grantRewards(tx, {
              citizenId: participant.citizenId,
              xpDelta: event.xpReward,
              ccDelta: event.ccReward,
              reason: `Civilization Event Completed: ${event.title}`,
              idempotencyKeyBase: idempotencyKey,
              civilizationEventId: event.id,
              createdByUserId: actorUserId ?? null,
            });
          }

          rewardsGranted += 1;

          await notificationsService.create(tx, {
            userId: participant.citizen.userId,
            citizenId: participant.citizenId,
            type: 'EVENT_COMPLETED',
            title: `Event Completed: ${event.title}`,
            message:
              event.xpReward > 0 || event.ccReward > 0
                ? `${event.title} has concluded! You earned ${event.xpReward} XP and ${event.ccReward} CC.`
                : `${event.title} has concluded! Thank you for participating.`,
            actionUrl: `/events/${event.slug}`,
            metadata: {
              eventId: event.id,
              xpReward: event.xpReward,
              ccReward: event.ccReward,
            },
          });
        }
      }

      await activityService.recordEvent(tx, {
        eventType: 'EVENT_COMPLETED',
        civilizationEventId: event.id,
        title: `Event Completed: ${event.title}`,
        description: `${event.title} concluded with ${participants.length} participating citizen(s).`,
        metadata: {
          eventId: event.id,
          slug: event.slug,
          participantsCount: participants.length,
          rewardsGranted,
        },
      });

      return {
        alreadyCompleted: false,
        eventId: event.id,
        slug: event.slug,
        title: event.title,
        rewardsGranted,
      };
    });

    if (!outcome.alreadyCompleted) {
      sseManager.broadcast({
        event: 'event_completed',
        data: {
          eventId: outcome.eventId,
          slug: outcome.slug,
          title: outcome.title,
        },
      });
    }

    return outcome;
  },

  async getEventLeaderboard(eventIdOrSlug: string) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);
    const rankings = await computeEventRankings(resolved.id);

    return {
      eventId: resolved.id,
      slug: resolved.slug,
      leaderboard: rankings.citizenRankings,
      citizenRankings: rankings.citizenRankings,
      departmentRankings: rankings.departmentRankings,
    };
  },

  async getEventResults(eventIdOrSlug: string) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const [eventWithObjectives, participantCount, rankings, rewardAgg] = await Promise.all([
      prisma.civilizationEvent.findUniqueOrThrow({
        where: { id: resolved.id },
        include: {
          objectives: { orderBy: { sortOrder: 'asc' } },
        },
      }),
      prisma.eventRegistration.count({
        where: {
          eventId: resolved.id,
          status: { in: ACTIVE_REGISTRATION_STATUSES },
        },
      }),
      computeEventRankings(resolved.id),
      prisma.eventReward.aggregate({
        where: { eventId: resolved.id },
        _count: { id: true },
        _sum: { xpAmount: true, ccAmount: true },
      }),
    ]);

    const endReference =
      eventWithObjectives.status === 'COMPLETED'
        ? eventWithObjectives.updatedAt
        : new Date();
    const durationMs = Math.max(
      0,
      endReference.getTime() - eventWithObjectives.startsAt.getTime()
    );
    const objectives = eventWithObjectives.objectives.map(toObjectiveDTO);
    const completedObjectivesCount = objectives.filter((o) => o.isCompleted).length;

    return {
      event: {
        id: eventWithObjectives.id,
        title: eventWithObjectives.title,
        slug: eventWithObjectives.slug,
        category: eventWithObjectives.category,
        status: eventWithObjectives.status,
        startsAt: eventWithObjectives.startsAt.toISOString(),
        endsAt: eventWithObjectives.endsAt.toISOString(),
        xpReward: eventWithObjectives.xpReward,
        ccReward: eventWithObjectives.ccReward,
      },
      durationMs,
      durationMinutes: Math.round(durationMs / 60_000),
      participantCount,
      totalValidContributions: rankings.totalContributionCount,
      totalContributionQuantity: rankings.totalContributionQuantity,
      completedObjectivesCount,
      totalObjectivesCount: objectives.length,
      objectives,
      winningDepartment: rankings.departmentRankings[0] ?? null,
      departmentRankings: rankings.departmentRankings,
      topContributors: rankings.citizenRankings.slice(0, 10),
      rewardsDistributed: {
        count: rewardAgg._count.id ?? 0,
        totalXpGranted: rewardAgg._sum.xpAmount ?? 0,
        totalCcGranted: rewardAgg._sum.ccAmount ?? 0,
      },
    };
  },

  async getEventDiscussion(
    eventIdOrSlug: string,
    citizenId: string,
    params: DiscussionQuery
  ) {
    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const registration = await prisma.eventRegistration.findUnique({
      where: {
        eventId_citizenId: {
          eventId: resolved.id,
          citizenId,
        },
      },
      select: { status: true },
    });

    if (!registration || !ACTIVE_REGISTRATION_STATUSES.includes(registration.status)) {
      throw new ForbiddenError(
        'Only registered participants can access event discussion',
        'NOT_REGISTERED'
      );
    }

    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 30));

    const where: Prisma.EventDiscussionMessageWhereInput = {
      eventId: resolved.id,
      isDeleted: false,
    };

    const [total, rows] = await Promise.all([
      prisma.eventDiscussionMessage.count({ where }),
      prisma.eventDiscussionMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          citizen: {
            select: PUBLIC_CITIZEN_SELECT,
          },
        },
      }),
    ]);

    return {
      messages: rows.map((m) => ({
        id: m.id,
        eventId: m.eventId,
        content: m.content,
        isAnnouncement: m.isAnnouncement,
        isPinned: m.isPinned,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        citizen: m.citizen,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async postDiscussionMessage(
    eventIdOrSlug: string,
    citizenId: string,
    content: string
  ) {
    const trimmed = content.trim();
    if (trimmed.length < 1 || trimmed.length > 2000) {
      throw new BadRequestError(
        'Message content must be between 1 and 2000 characters',
        'INVALID_MESSAGE_CONTENT'
      );
    }

    const resolved = await resolveEventIdOrSlug(eventIdOrSlug);

    const registration = await prisma.eventRegistration.findUnique({
      where: {
        eventId_citizenId: {
          eventId: resolved.id,
          citizenId,
        },
      },
      select: { status: true },
    });

    if (!registration || !ACTIVE_REGISTRATION_STATUSES.includes(registration.status)) {
      throw new ForbiddenError(
        'Only registered participants can post in event discussion',
        'NOT_REGISTERED'
      );
    }

    const [created, participantRows] = await Promise.all([
      prisma.eventDiscussionMessage.create({
        data: {
          eventId: resolved.id,
          citizenId,
          content: trimmed,
        },
        include: {
          citizen: {
            select: PUBLIC_CITIZEN_SELECT,
          },
        },
      }),
      prisma.eventRegistration.findMany({
        where: {
          eventId: resolved.id,
          status: { in: ACTIVE_REGISTRATION_STATUSES },
        },
        select: { citizenId: true },
      }),
    ]);

    const messageDto = {
      id: created.id,
      eventId: created.eventId,
      content: created.content,
      isAnnouncement: created.isAnnouncement,
      isPinned: created.isPinned,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      citizen: created.citizen,
    };

    for (const p of participantRows) {
      sseManager.sendToUser(p.citizenId, {
        event: 'event_message',
        data: {
          eventId: resolved.id,
          messageId: created.id,
          message: messageDto,
        },
      });
    }

    return messageDto;
  },

  async reconcileEventLifecycle(): Promise<number> {
    const now = new Date();
    let reconciled = 0;

    const scheduled = await prisma.civilizationEvent.findMany({
      where: { status: 'SCHEDULED' },
      select: { id: true, title: true, slug: true },
    });
    for (const event of scheduled) {
      await prisma.civilizationEvent.update({
        where: { id: event.id },
        data: { status: 'REGISTRATION_OPEN', updatedAt: now },
      });
      reconciled += 1;
    }

    const opening = await prisma.civilizationEvent.findMany({
      where: { status: 'REGISTRATION_OPEN', startsAt: { lte: now } },
      select: { id: true, title: true, slug: true },
    });
    for (const event of opening) {
      await prisma.civilizationEvent.update({
        where: { id: event.id },
        data: { status: 'UPCOMING', updatedAt: now },
      });
      reconciled += 1;
    }

    const ready = await prisma.civilizationEvent.findMany({
      where: { status: 'UPCOMING', startsAt: { lte: now } },
      select: { id: true, title: true, slug: true },
    });
    for (const event of ready) {
      await prisma.civilizationEvent.update({
        where: { id: event.id },
        data: { status: 'LIVE', updatedAt: now },
      });
      await activityService.recordEvent(prisma, {
        eventType: 'EVENT_STARTED',
        civilizationEventId: event.id,
        title: `Event Now Live: ${event.title}`,
        description: `${event.title} is now live and accepting citizen contributions.`,
        metadata: { eventId: event.id, slug: event.slug },
      });
      sseManager.broadcast({ event: 'event_started', data: { eventId: event.id, slug: event.slug, title: event.title } });
      reconciled += 1;
    }

    const liveCompleted = await prisma.civilizationEvent.findMany({
      where: { status: 'LIVE', endsAt: { lte: now } },
      select: { id: true },
    });
    for (const event of liveCompleted) {
      const incomplete = await prisma.eventObjective.count({
        where: { eventId: event.id, isCompleted: false },
      });
      if (incomplete === 0) {
        await this.finalizeEvent(event.id);
        reconciled += 1;
      }
    }

    return reconciled;
  },

  async getCivilizationHub(viewerCitizenId?: string | null) {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      totalCitizens,
      onlineCitizens,
      activeTodayCitizens,
      activeMissions,
      ongoingProjects,
      upcomingEvents,
      liveEvents,
      completedEventsCount,
      upcomingEventsCount,
      verifiedContribAgg,
      acceptedEventContribAgg,
      recentContributionRows,
      recentActivityResult,
      civilizationProgress,
    ] = await Promise.all([
      prisma.citizen.count(),
      prisma.citizenPresence.count({ where: { status: 'ONLINE' } }),
      prisma.citizen.count({ where: { updatedAt: { gte: since24h } } }),
      prisma.mission.count({ where: { status: 'ACTIVE', archivedAt: null } }),
      prisma.colonyProject.count({ where: { status: 'ACTIVE', archivedAt: null } }),
      prisma.civilizationEvent.findMany({
        where: { status: { in: ['REGISTRATION_OPEN', 'UPCOMING'] } },
        include: buildEventSummaryInclude(viewerCitizenId),
        orderBy: { startsAt: 'asc' },
        take: 5,
      }),
      prisma.civilizationEvent.findMany({
        where: { status: 'LIVE' },
        include: buildEventSummaryInclude(viewerCitizenId),
        orderBy: { startsAt: 'asc' },
        take: 3,
      }),
      prisma.civilizationEvent.count({ where: { status: 'COMPLETED' } }),
      prisma.civilizationEvent.count({
        where: { status: { in: ['REGISTRATION_OPEN', 'UPCOMING'] } },
      }),
      prisma.contribution.aggregate({
        where: { verificationStatus: 'VERIFIED' },
        _sum: { amount: true },
      }),
      prisma.eventContribution.aggregate({
        where: { validationStatus: 'ACCEPTED' },
        _sum: { quantity: true },
      }),
      prisma.contribution.findMany({
        where: { verificationStatus: 'VERIFIED' },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          citizen: {
            select: {
              citizenId: true,
              displayName: true,
              avatarUrl: true,
              department: { select: { slug: true } },
            },
          },
          department: { select: { slug: true } },
          project: { select: { projectCode: true, title: true } },
          mission: { select: { missionCode: true, title: true } },
        },
      }),
      activityService.listEvents({ page: 1, limit: 10 }),
      prisma.civilizationProgress.findFirst({
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    const totalCollectiveContributions =
      (verifiedContribAgg._sum.amount ?? 0) + (acceptedEventContribAgg._sum.quantity ?? 0);

    return {
      totalCitizens,
      onlineCitizens,
      activeTodayCitizens,
      activeMissions,
      ongoingProjects,
      completedEventsCount,
      upcomingEventsCount,
      totalCollectiveContributions,
      upcomingEvents: upcomingEvents.map(toEventSummaryDTO),
      liveEvents: liveEvents.map(toEventSummaryDTO),
      recentContributions: recentContributionRows.map((c) => ({
        id: c.id,
        amount: c.amount,
        contributionType: c.contributionType,
        createdAt: c.createdAt.toISOString(),
        citizen: {
          citizenId: c.citizen.citizenId,
          displayName: c.citizen.displayName,
          avatarUrl: c.citizen.avatarUrl,
          department: c.department?.slug ?? c.citizen.department?.slug ?? null,
        },
        project: c.project ? { projectCode: c.project.projectCode, title: c.project.title } : null,
        mission: c.mission ? { missionCode: c.mission.missionCode, title: c.mission.title } : null,
      })),
      recentActivity: recentActivityResult.events,
      civilizationProgress: civilizationProgress
        ? {
            id: civilizationProgress.id,
            stage: civilizationProgress.stage,
            stageName: civilizationProgress.stageName,
            developmentScore: civilizationProgress.developmentScore,
            totalContribution: civilizationProgress.totalContribution,
            completedProjects: civilizationProgress.completedProjects,
            completedMissions: civilizationProgress.completedMissions,
            updatedAt: civilizationProgress.updatedAt.toISOString(),
          }
        : null,
    };
  },
};
