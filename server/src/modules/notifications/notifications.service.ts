import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../utils/errors';
import { sseManager } from '../sse/sse.manager';

export interface CreateNotificationInput {
  userId: string;
  citizenId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  actionUrl?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  actionUrl: string | null;
  metadata: unknown;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

function toNotificationDTO(row: {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  actionUrl: string | null;
  metadata: unknown;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDTO {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    actionUrl: row.actionUrl,
    metadata: row.metadata ?? null,
    isRead: row.isRead,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export const notificationsService = {
  async create(
    tx: Prisma.TransactionClient | typeof prisma,
    input: CreateNotificationInput
  ): Promise<NotificationDTO> {
    const created = await tx.notification.create({
      data: {
        userId: input.userId,
        citizenId: input.citizenId ?? null,
        type: input.type,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl ?? null,
        metadata: input.metadata,
      },
    });
    const dto = toNotificationDTO(created);
    if (created.citizenId) {
      sseManager.sendToUser(created.citizenId, {
        event: 'notification',
        data: dto,
      });
    }
    return dto;
  },

  async listForUser(
    userId: string,
    options?: { limit?: number; page?: number; type?: NotificationType | 'RECRUITMENT' }
  ) {
    const page = Math.max(1, options?.page ?? 1);
    const limit = Math.min(50, Math.max(1, options?.limit ?? 20));

    const where: Prisma.NotificationWhereInput = { userId };
    if (options?.type === 'RECRUITMENT') {
      where.type = {
        in: [
          'REFERRAL_REGISTERED',
          'REFERRAL_VERIFIED',
          'REFERRAL_QUALIFIED',
          'RECRUITMENT_REWARD',
          'RECRUITMENT_ACHIEVEMENT',
          'RECRUITMENT_LEVEL_UP',
          'RECRUITMENT_LEADERBOARD',
        ],
      };
    } else if (options?.type) {
      where.type = options.type;
    }

    const [total, unreadCount, rows] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, isRead: false } }),
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      notifications: rows.map(toNotificationDTO),
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async markRead(userId: string, notificationId: string): Promise<NotificationDTO> {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new NotFoundError('Notification not found', 'NOTIFICATION_NOT_FOUND');
    }
    if (existing.isRead) {
      return toNotificationDTO(existing);
    }
    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true, readAt: new Date() },
    });
    return toNotificationDTO(updated);
  },

  async markAllRead(userId: string): Promise<{ updatedCount: number }> {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updatedCount: result.count };
  },
};
