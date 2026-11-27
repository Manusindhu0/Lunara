import { Router } from 'express';
import { authMiddleware } from '../../middleware';
import { asyncHandler, ForbiddenError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import { achievementService } from './achievements.service';

export const achievementsRouter = Router();

achievementsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const achievements = await achievementService.listAllAchievements();
    res.json({ achievements });
  })
);

achievementsRouter.get(
  '/me',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const result = await achievementService.getCitizenAchievements(citizen.citizenId);
    res.json(result);
  })
);

achievementsRouter.get(
  '/citizen/:citizenId',
  asyncHandler(async (req, res) => {
    const result = await achievementService.getCitizenAchievements(String(req.params.citizenId));
    res.json(result);
  })
);

export default achievementsRouter;
