import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware, optionalAuthMiddleware, requireRole } from '../../middleware';
import { asyncHandler } from '../../utils/errors';
import {
  announcementsService,
  createAnnouncementSchema,
  listAnnouncementsQuerySchema,
  updateAnnouncementSchema,
} from './announcements.service';

export const announcementsRouter = Router();

const idParamSchema = z.object({
  id: z.string().uuid('Invalid announcement ID'),
});

announcementsRouter.get('/ping', (_req, res) => {
  res.json({ ok: true });
});

announcementsRouter.get(
  '/',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const query = listAnnouncementsQuerySchema.parse(req.query);
    const isAdmin = req.user?.role === 'ADMIN';

    const result = await announcementsService.list({
      includeExpired: query.includeExpired,
      includeDrafts: isAdmin ? query.includeDrafts : false,
      category: query.category,
      page: query.page,
      limit: query.limit,
    });

    res.json(result);
  })
);

announcementsRouter.post(
  '/',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const input = createAnnouncementSchema.parse(req.body);
    const announcement = await announcementsService.create(req.user!.id, input);
    res.status(201).json({ announcement });
  })
);

announcementsRouter.patch(
  '/:id/publish',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const announcement = await announcementsService.publish(id);
    res.json({ announcement });
  })
);

announcementsRouter.patch(
  '/:id',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = updateAnnouncementSchema.parse(req.body);
    const announcement = await announcementsService.update(id, input);
    res.json({ announcement });
  })
);

announcementsRouter.delete(
  '/:id',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    await announcementsService.delete(id);
    res.json({ ok: true });
  })
);

announcementsRouter.get(
  '/:id',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const isAdmin = req.user?.role === 'ADMIN';
    const announcement = await announcementsService.getById(id, {
      allowUnpublished: isAdmin,
    });
    res.json({ announcement });
  })
);
