import { Router } from 'express';
import { env } from '../../config/env';
import {
  REFERRAL_ATTRIBUTION_TTL_MS,
  REFERRAL_COOKIE_NAME,
} from '../../config/recruitment';
import {
  authMiddleware,
  authRateLimiter,
  requireRole,
} from '../../middleware';
import { asyncHandler, ForbiddenError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import {
  listRecruitsQuerySchema,
  recruitmentLeaderboardQuerySchema,
  referralCodeParamSchema,
  reviewReferralSchema,
  trackReferralVisitSchema,
} from './referrals.schemas';
import { referralsService } from './referrals.service';

export const referralsRouter = Router();

referralsRouter.get(
  '/resolve/:code',
  asyncHandler(async (req, res) => {
    const { code } = referralCodeParamSchema.parse({ code: req.params.code });
    const result = await referralsService.resolvePublicCode(code);
    res.json(result);
  })
);

referralsRouter.post(
  '/visit',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = trackReferralVisitSchema.parse(req.body);
    const result = await referralsService.recordVisit({
      code: body.code,
      landingPath: body.landingPath,
      ipAddress: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
      existingCookie: req.cookies?.[REFERRAL_COOKIE_NAME] ?? null,
    });

    res.cookie(REFERRAL_COOKIE_NAME, result.signedCookieValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.cookieSecure,
      path: '/',
      maxAge: REFERRAL_ATTRIBUTION_TTL_MS,
    });

    res.status(200).json({
      valid: result.valid,
      code: result.code,
      expiresAt: result.expiresAt,
      referrer: result.referrer,
    });
  })
);

referralsRouter.get(
  '/me',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const dashboard = await referralsService.getMyRecruitmentDashboard(citizen.id);
    res.json(dashboard);
  })
);

referralsRouter.get(
  '/recruits',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const query = listRecruitsQuerySchema.parse(req.query);
    const result = await referralsService.getMyRecruits(citizen.id, query);
    res.json(result);
  })
);

referralsRouter.get(
  '/leaderboard',
  asyncHandler(async (req, res) => {
    const query = recruitmentLeaderboardQuerySchema.parse(req.query);
    const result = await referralsService.getRecruitmentLeaderboard(query);
    res.json(result);
  })
);

referralsRouter.get(
  '/admin/held',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10));
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10)));
    const statusFilter = req.query.statusFilter === 'ALL_SUSPICIOUS' ? 'ALL_SUSPICIOUS' : 'HELD';
    const result = await referralsService.listHeldReferralsForAdmin({ page, limit, statusFilter });
    res.json(result);
  })
);

referralsRouter.post(
  '/:referralId/review',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const body = reviewReferralSchema.parse(req.body);
    const result = await referralsService.reviewReferralAsAdmin(
      req.user!.id,
      String(req.params.referralId),
      body
    );
    res.json(result);
  })
);

export default referralsRouter;
