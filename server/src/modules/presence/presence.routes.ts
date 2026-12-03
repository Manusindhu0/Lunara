import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../middleware';
import { asyncHandler, NotFoundError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import { presenceService } from './presence.service';

export const presenceRouter = Router();

const onlineQuerySchema = z.object({
  departmentId: z.string().trim().min(1).optional(),
  department: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

presenceRouter.get('/ping', (_req, res) => {
  res.json({ ok: true });
});

presenceRouter.get(
  '/online',
  asyncHandler(async (req, res) => {
    const query = onlineQuerySchema.parse(req.query);
    const deptFilter = query.departmentId ?? query.department;

    await presenceService.expireStalePresence();

    const [onlineCitizens, recentlyActiveCitizens, byDepartment] = await Promise.all([
      presenceService.getOnlineCitizens({
        departmentId: deptFilter,
        limit: query.limit,
      }),
      presenceService.getRecentlyActiveCitizens({
        departmentId: deptFilter,
        limit: query.limit ?? 20,
      }),
      presenceService.getDepartmentOnlineCounts(),
    ]);

    const onlineCount = Object.values(byDepartment).reduce((sum, count) => sum + count, 0);

    res.json({
      onlineCount,
      byDepartment,
      onlineCitizens,
      recentlyActiveCitizens,
    });
  })
);

presenceRouter.post(
  '/heartbeat',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new NotFoundError('Citizen profile not found', 'CITIZEN_NOT_FOUND');
    }

    const presence = await presenceService.recordHeartbeat(citizen.id);
    res.json({ ok: true, presence });
  })
);

presenceRouter.get(
  '/citizen/:citizenId',
  asyncHandler(async (req, res) => {
    const presence = await presenceService.getCitizenPresence(String(req.params.citizenId));
    res.json({ presence });
  })
);
