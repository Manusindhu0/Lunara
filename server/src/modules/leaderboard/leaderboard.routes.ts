import { Router } from 'express';
import { asyncHandler } from '../../utils/errors';
import { recruitmentLeaderboardQuerySchema } from '../referrals/referrals.schemas';
import { referralsService } from '../referrals/referrals.service';
import { type LeaderboardCategory, leaderboardService } from './leaderboard.service';

export const leaderboardRouter = Router();

const VALID_CATEGORIES = new Set<LeaderboardCategory>([
  'xp',
  'contribution',
  'missions',
  'infrastructure',
  'monthly',
]);

leaderboardRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const rawCat = typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'xp';
    const category: LeaderboardCategory = VALID_CATEGORIES.has(rawCat as LeaderboardCategory)
      ? (rawCat as LeaderboardCategory)
      : 'xp';
    const department =
      typeof req.query.department === 'string' ? req.query.department : undefined;
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;

    const result = await leaderboardService.getCitizenLeaderboard({
      category,
      department,
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 20,
    });
    res.json(result);
  })
);

leaderboardRouter.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const result = await leaderboardService.getDepartmentRankings();
    res.json(result);
  })
);

leaderboardRouter.get(
  '/districts',
  asyncHandler(async (_req, res) => {
    const result = await leaderboardService.getDistrictRankings();
    res.json(result);
  })
);

leaderboardRouter.get(
  '/recruitment',
  asyncHandler(async (req, res) => {
    const query = recruitmentLeaderboardQuerySchema.parse(req.query);
    const result = await referralsService.getRecruitmentLeaderboard(query);
    res.json(result);
  })
);

export default leaderboardRouter;
