import { z } from 'zod';

export const referralCodeParamSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Referral code is too short')
    .max(24, 'Referral code is too long')
    .transform((v) => v.toUpperCase()),
});

export const trackReferralVisitSchema = z.object({
  code: z
    .string({ required_error: 'Referral code is required' })
    .trim()
    .min(3)
    .max(24)
    .transform((v) => v.toUpperCase()),
  landingPath: z.string().trim().max(255).optional(),
});

export const listRecruitsQuerySchema = z.object({
  status: z
    .enum([
      'ALL',
      'REGISTERED',
      'VERIFICATION_PENDING',
      'QUALIFIED',
      'REWARDED',
      'REJECTED',
    ])
    .default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const recruitmentLeaderboardQuerySchema = z.object({
  period: z.enum(['all', 'monthly', 'weekly']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const reviewReferralSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().min(5).max(500),
});
