import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { activityService } from '../activity/activity.service';
import { sseManager } from '../sse/sse.manager';

export const createAnnouncementSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
    body: z.string().trim().min(5, 'Body must be at least 5 characters').max(10000),
    category: z.string().trim().min(1).max(50).optional().default('GENERAL'),
    isPinned: z.boolean().optional().default(false),
    expiresAt: z.string().datetime().nullable().optional(),
    publish: z.boolean().optional().default(false),
  })
  .strict();

export const updateAnnouncementSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    body: z.string().trim().min(5).max(10000).optional(),
    category: z.string().trim().min(1).max(50).optional(),
    isPinned: z.boolean().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();

export const listAnnouncementsQuerySchema = z.object({
  includeExpired: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
  includeDrafts: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
  category: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export type CreateAnnouncementInput = z.input<typeof createAnnouncementSchema>;
export type UpdateAnnouncementInput = z.input<typeof updateAnnouncementSchema>;

export interface AnnouncementDTO {
  id: string;
  title: string;
  body: string;
  category: string;
  isPinned: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  isPublished: boolean;
  isExpired: boolean;
  author: {
    citizenId: string | null;
    displayName: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

const ANNOUNCEMENT_INCLUDE = {
  author: {
    select: {
      citizen: {
        select: {
          citizenId: true,
          displayName: true,
        },
      },
    },
  },
} as const;

type AnnouncementRow = Prisma.CivilizationAnnouncementGetPayload<{
  include: typeof ANNOUNCEMENT_INCLUDE;
}>;

export function toAnnouncementDTO(row: AnnouncementRow): AnnouncementDTO {
  const now = Date.now();
  const isPublished = row.publishedAt !== null;
  const isExpired = row.expiresAt !== null && row.expiresAt.getTime() <= now;

  return {
    id: row.id,
    title: row.title,
    body: row.body,
    category: row.category,
    isPinned: row.isPinned,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    isPublished,
    isExpired,
    author: row.author
      ? {
          citizenId: row.author.citizen?.citizenId ?? null,
          displayName: row.author.citizen?.displayName ?? 'Colony Command',
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseOptionalFutureDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError('Invalid expiresAt timestamp', 'INVALID_EXPIRES_AT');
  }
  if (parsed.getTime() <= Date.now()) {
    throw new BadRequestError('expiresAt must be in the future', 'INVALID_EXPIRES_AT');
  }
  return parsed;
}

async function notifyAnnouncementPublished(row: AnnouncementRow): Promise<void> {
  sseManager.broadcast({
    event: 'announcement',
    data: {
      announcementId: row.id,
      title: row.title,
      category: row.category,
      isPinned: row.isPinned,
      publishedAt: row.publishedAt?.toISOString() ?? new Date().toISOString(),
    },
  });

  await activityService.recordEvent(prisma, {
    eventType: 'ANNOUNCEMENT_PUBLISHED',
    citizenId: null,
    title: `Announcement: ${row.title}`,
    description: row.body.length > 180 ? `${row.body.slice(0, 177)}...` : row.body,
    metadata: {
      announcementId: row.id,
      category: row.category,
      isPinned: row.isPinned,
    },
  });
}

export const announcementsService = {
  async list(
    params: {
      includeExpired?: boolean;
      includeDrafts?: boolean;
      category?: string;
      limit?: number;
      page?: number;
    } = {}
  ): Promise<{
    announcements: AnnouncementDTO[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(50, Math.max(1, params.limit ?? 20));
    const now = new Date();

    const where: Prisma.CivilizationAnnouncementWhereInput = {};

    if (!params.includeDrafts) {
      where.publishedAt = { not: null };
    }

    if (!params.includeExpired) {
      where.OR = [{ expiresAt: null }, { expiresAt: { gt: now } }];
    }

    if (params.category && params.category.toUpperCase() !== 'ALL') {
      where.category = params.category.toUpperCase();
    }

    const [total, rows] = await Promise.all([
      prisma.civilizationAnnouncement.count({ where }),
      prisma.civilizationAnnouncement.findMany({
        where,
        include: ANNOUNCEMENT_INCLUDE,
        orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      announcements: rows.map(toAnnouncementDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getById(id: string, options?: { allowUnpublished?: boolean }): Promise<AnnouncementDTO> {
    const row = await prisma.civilizationAnnouncement.findUnique({
      where: { id },
      include: ANNOUNCEMENT_INCLUDE,
    });

    if (!row || (!options?.allowUnpublished && row.publishedAt === null)) {
      throw new NotFoundError(`Announcement not found: ${id}`, 'ANNOUNCEMENT_NOT_FOUND');
    }

    return toAnnouncementDTO(row);
  },

  async create(authorUserId: string, input: CreateAnnouncementInput): Promise<AnnouncementDTO> {
    const parsed = createAnnouncementSchema.parse(input);
    const expiresAt = parseOptionalFutureDate(parsed.expiresAt);
    const now = new Date();
    const publishedAt = parsed.publish ? now : null;

    const created = await prisma.civilizationAnnouncement.create({
      data: {
        title: parsed.title,
        body: parsed.body,
        category: parsed.category.toUpperCase(),
        isPinned: parsed.isPinned,
        expiresAt: expiresAt ?? null,
        publishedAt,
        authorUserId,
      },
      include: ANNOUNCEMENT_INCLUDE,
    });

    if (publishedAt) {
      await notifyAnnouncementPublished(created);
    }

    return toAnnouncementDTO(created);
  },

  async update(id: string, input: UpdateAnnouncementInput): Promise<AnnouncementDTO> {
    const parsed = updateAnnouncementSchema.parse(input);
    const existing = await prisma.civilizationAnnouncement.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError(`Announcement not found: ${id}`, 'ANNOUNCEMENT_NOT_FOUND');
    }

    const expiresAt = parseOptionalFutureDate(parsed.expiresAt);

    const updated = await prisma.civilizationAnnouncement.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.body !== undefined ? { body: parsed.body } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category.toUpperCase() } : {}),
        ...(parsed.isPinned !== undefined ? { isPinned: parsed.isPinned } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      },
      include: ANNOUNCEMENT_INCLUDE,
    });

    return toAnnouncementDTO(updated);
  },

  async publish(id: string): Promise<AnnouncementDTO> {
    const existing = await prisma.civilizationAnnouncement.findUnique({
      where: { id },
      select: { id: true, publishedAt: true },
    });

    if (!existing) {
      throw new NotFoundError(`Announcement not found: ${id}`, 'ANNOUNCEMENT_NOT_FOUND');
    }

    const updated = await prisma.civilizationAnnouncement.update({
      where: { id },
      data: {
        publishedAt: new Date(),
      },
      include: ANNOUNCEMENT_INCLUDE,
    });

    await notifyAnnouncementPublished(updated);

    return toAnnouncementDTO(updated);
  },

  async delete(id: string): Promise<void> {
    const existing = await prisma.civilizationAnnouncement.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError(`Announcement not found: ${id}`, 'ANNOUNCEMENT_NOT_FOUND');
    }

    await prisma.civilizationAnnouncement.delete({
      where: { id },
    });
  },
};
