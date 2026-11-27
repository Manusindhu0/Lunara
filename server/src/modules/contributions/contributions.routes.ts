import type { ContributionType } from '@prisma/client';
import { Router } from 'express';
import { authMiddleware } from '../../middleware';
import { asyncHandler, ForbiddenError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import { contributionsService } from './contributions.service';

export const contributionsRouter = Router();

contributionsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;
    const department =
      typeof req.query.department === 'string' ? req.query.department : undefined;
    const districtId =
      typeof req.query.districtId === 'string' ? req.query.districtId : undefined;
    const contributionType =
      typeof req.query.contributionType === 'string' && req.query.contributionType !== 'ALL'
        ? (req.query.contributionType as ContributionType)
        : undefined;
    const citizenId =
      typeof req.query.citizenId === 'string' && req.query.citizenId.trim()
        ? req.query.citizenId.trim()
        : undefined;

    const result = await contributionsService.listContributions({
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 20,
      department,
      districtId,
      contributionType,
      citizenId,
    });
    res.json(result);
  })
);

contributionsRouter.get(
  '/me',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;
    const result = await contributionsService.getCitizenContributionHistory(
      citizen.citizenId,
      Number.isFinite(page) ? page : 1,
      Number.isFinite(limit) ? limit : 20
    );
    res.json(result);
  })
);

contributionsRouter.get(
  '/citizen/:citizenId',
  asyncHandler(async (req, res) => {
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;
    const result = await contributionsService.getCitizenContributionHistory(
      String(req.params.citizenId),
      Number.isFinite(page) ? page : 1,
      Number.isFinite(limit) ? limit : 20
    );
    res.json(result);
  })
);

export default contributionsRouter;
