import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../middleware';
import { asyncHandler } from '../../utils/errors';
import { notificationsService } from './notifications.service';

const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  filter: z.enum(['ALL', 'RECRUITMENT']).default('ALL'),
});

export const notificationsRouter = Router();

notificationsRouter.use(authMiddleware);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listNotificationsQuerySchema.parse(req.query);
    const result = await notificationsService.listForUser(req.user!.id, {
      page: query.page,
      limit: query.limit,
      type: query.filter === 'RECRUITMENT' ? 'RECRUITMENT' : undefined,
    });
    res.json(result);
  })
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const result = await notificationsService.markAllRead(req.user!.id);
    res.json(result);
  })
);

notificationsRouter.patch(
  '/:notificationId/read',
  asyncHandler(async (req, res) => {
    const notification = await notificationsService.markRead(
      req.user!.id,
      String(req.params.notificationId)
    );
    res.json({ notification });
  })
);

export default notificationsRouter;
