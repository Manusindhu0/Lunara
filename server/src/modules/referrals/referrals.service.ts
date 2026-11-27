import crypto from 'node:crypto';
import { Prisma, type ReferralStatus } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import {
  BASE_QUALIFIED_REFERRAL_REWARD,
  RECRUITMENT_INVITATION_MESSAGE,
  RECRUITMENT_LEVELS,
  RECRUITMENT_MILESTONES,
  REFERRAL_ATTRIBUTION_TTL_DAYS,
  REFERRAL_ATTRIBUTION_TTL_MS,
  canonicalizeEmailForFraudCheck,
  getNextRecruitmentLevel,
  resolveRecruitmentLevel,
} from '../../config/recruitment';
import { sha256 } from '../../utils/crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import { achievementService } from '../achievements/achievements.service';
import { activityService } from '../activity/activity.service';
import { notificationsService } from '../notifications/notifications.service';
import { rewardService } from '../progression/reward.service';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function hashPrivacyValue(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  return crypto
    .createHmac('sha256', env.ENCRYPTION_KEY)
    .update(raw.trim())
    .digest('hex')
    .slice(0, 32);
}

function buildCandidateReferralCode(username: string): string {
  const cleanPrefix = username
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(3, 'L');

  let suffix = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${cleanPrefix}${suffix}`;
}

export async function generateUniqueReferralCode(
  tx: Prisma.TransactionClient | typeof prisma,
  username: string
): Promise<string> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = buildCandidateReferralCode(username);
    const existing = await tx.citizen.findUnique({
      where: { referralCode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }
  const fallback = `LNR${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  return fallback;
}

export async function ensureCitizenReferralCode(
  citizenInternalId: string,
  username: string,
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<string> {
  const existing = await tx.citizen.findUnique({
    where: { id: citizenInternalId },
    select: { referralCode: true },
  });
  if (existing?.referralCode) {
    return existing.referralCode;
  }

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = await generateUniqueReferralCode(tx, username);
    try {
      const updated = await tx.citizen.update({
        where: { id: citizenInternalId },
        data: { referralCode: code },
        select: { referralCode: true },
      });
      return updated.referralCode ?? code;
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
        throw err;
      }
    }
  }
  throw new ConflictError('Unable to assign unique referral code', 'REFERRAL_CODE_COLLISION');
}

export interface SignedVisitCookiePayload {
  visitId: string;
  referralCode: string;
  visitorTokenHash: string;
  exp: number;
}

export function signReferralCookie(payload: SignedVisitCookiePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.ENCRYPTION_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyReferralCookie(rawCookie?: string | null): SignedVisitCookiePayload | null {
  if (!rawCookie || typeof rawCookie !== 'string') return null;
  const parts = rawCookie.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', env.ENCRYPTION_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedVisitCookiePayload;
    if (!parsed.visitId || !parsed.referralCode || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface PublicReferrerCardDTO {
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  department: string;
  departmentName: string;
  districtId: string;
  recruitmentLevel: number;
  recruitmentTitle: string;
}

function toPublicReferrerCard(citizen: {
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  districtId: string;
  recruitmentLevel: number;
  recruitmentTitle: string;
  department: { slug: string; name: string };
}): PublicReferrerCardDTO {
  return {
    citizenId: citizen.citizenId,
    username: citizen.username,
    displayName: citizen.displayName,
    avatarUrl: citizen.avatarUrl,
    suitColor: citizen.suitColor,
    department: citizen.department.slug,
    departmentName: citizen.department.name,
    districtId: citizen.districtId,
    recruitmentLevel: citizen.recruitmentLevel,
    recruitmentTitle: citizen.recruitmentTitle,
  };
}

export const referralsService = {
  async resolvePublicCode(rawCode: string): Promise<{
    valid: boolean;
    code: string;
    referrer: PublicReferrerCardDTO | null;
    reason?: string;
  }> {
    const code = rawCode.trim().toUpperCase();
    const citizen = await prisma.citizen.findUnique({
      where: { referralCode: code },
      include: {
        department: { select: { slug: true, name: true } },
      },
    });

    if (!citizen) {
      return { valid: false, code, referrer: null, reason: 'INVALID_CODE' };
    }
    if (citizen.status === 'SUSPENDED') {
      return { valid: false, code, referrer: null, reason: 'REFERRER_SUSPENDED' };
    }

    return {
      valid: true,
      code,
      referrer: toPublicReferrerCard(citizen),
    };
  },

  async recordVisit(input: {
    code: string;
    landingPath?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    existingCookie?: string | null;
  }) {
    const normalizedCode = input.code.trim().toUpperCase();
    const citizen = await prisma.citizen.findUnique({
      where: { referralCode: normalizedCode },
      include: { department: { select: { slug: true, name: true } } },
    });

    if (!citizen || citizen.status === 'SUSPENDED') {
      throw new NotFoundError('Referral code is invalid or inactive', 'INVALID_REFERRAL_CODE');
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + REFERRAL_ATTRIBUTION_TTL_MS);
    const existingPayload = verifyReferralCookie(input.existingCookie);
    const visitorToken =
      existingPayload?.visitorTokenHash ?? sha256(crypto.randomBytes(24).toString('hex'));

    const visit = await prisma.referralVisit.create({
      data: {
        referrerCitizenId: citizen.id,
        referralCode: normalizedCode,
        visitorTokenHash: visitorToken,
        ipHash: hashPrivacyValue(input.ipAddress),
        userAgentHash: hashPrivacyValue(input.userAgent),
        landingPath: input.landingPath ?? '/join',
        expiresAt,
      },
    });

    const cookiePayload: SignedVisitCookiePayload = {
      visitId: visit.id,
      referralCode: normalizedCode,
      visitorTokenHash: visitorToken,
      exp: expiresAt.getTime(),
    };

    return {
      valid: true,
      code: normalizedCode,
      visitId: visit.id,
      expiresAt: expiresAt.toISOString(),
      signedCookieValue: signReferralCookie(cookiePayload),
      referrer: toPublicReferrerCard(citizen),
    };
  },

  async attachReferralOnRegister(
    tx: Prisma.TransactionClient,
    input: {
      newUserId: string;
      newUserEmail: string;
      referralCode?: string | null;
      signedCookie?: string | null;
      ipAddress?: string | null;
      userAgent?: string | null;
    }
  ) {
    const cookiePayload = verifyReferralCookie(input.signedCookie);
    const rawCode = (input.referralCode?.trim() || cookiePayload?.referralCode || '').toUpperCase();
    if (!rawCode) {
      return null;
    }

    const existingAttribution = await tx.referral.findUnique({
      where: { referredUserId: input.newUserId },
      select: { id: true },
    });
    if (existingAttribution) {
      throw new ConflictError(
        'This account already has a referral attribution',
        'REFERRAL_ALREADY_ATTRIBUTED'
      );
    }

    const referrer = await tx.citizen.findUnique({
      where: { referralCode: rawCode },
      include: {
        user: { select: { id: true, email: true } },
      },
    });

    if (!referrer || referrer.status === 'SUSPENDED') {
      // Do not block legitimate registration if an old referral code is invalid,
      // unless explicitly passed? Rejecting attribution cleanly keeps registration reliable.
      if (input.referralCode?.trim()) {
        throw new BadRequestError(
          'The provided referral code is invalid or inactive',
          'INVALID_REFERRAL_CODE'
        );
      }
      return null;
    }

    if (referrer.userId === input.newUserId) {
      throw new BadRequestError('Citizens cannot refer themselves', 'SELF_REFERRAL_FORBIDDEN');
    }

    const now = new Date();
    let linkedVisitId: string | null = null;
    let clickedAt: Date | null = null;
    let attributionSource: 'LINK' | 'MANUAL_CODE' = input.referralCode?.trim()
      ? cookiePayload?.referralCode === rawCode
        ? 'LINK'
        : 'MANUAL_CODE'
      : 'LINK';

    if (cookiePayload && cookiePayload.referralCode === rawCode) {
      const visit = await tx.referralVisit.findUnique({
        where: { id: cookiePayload.visitId },
      });
      if (visit && visit.referrerCitizenId === referrer.id) {
        if (visit.expiresAt <= now) {
          // Attribution window expired — cannot attribute via expired link visit
          return null;
        }
        linkedVisitId = visit.id;
        clickedAt = visit.createdAt;
        attributionSource = 'LINK';
      }
    }

    const ipHash = hashPrivacyValue(input.ipAddress);
    const deviceHash = hashPrivacyValue(input.userAgent);
    const fraudFlags: string[] = [];

    if (
      canonicalizeEmailForFraudCheck(input.newUserEmail) ===
      canonicalizeEmailForFraudCheck(referrer.user.email)
    ) {
      fraudFlags.push('SELF_EMAIL_ALIAS_MATCH');
    }

    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);

    if (ipHash) {
      const sameIpCount = await tx.referral.count({
        where: {
          referrerCitizenId: referrer.id,
          ipHash,
          createdAt: { gte: twentyFourHoursAgo },
        },
      });
      if (sameIpCount >= 3) {
        fraudFlags.push('IP_CLUSTER_VELOCITY');
      }
    }

    if (deviceHash) {
      const sameDeviceCount = await tx.referral.count({
        where: {
          referrerCitizenId: referrer.id,
          deviceHash,
          createdAt: { gte: twentyFourHoursAgo },
        },
      });
      if (sameDeviceCount >= 3) {
        fraudFlags.push('DEVICE_CLUSTER_VELOCITY');
      }
    }

    const recentBurst = await tx.referral.count({
      where: {
        referrerCitizenId: referrer.id,
        createdAt: { gte: tenMinutesAgo },
      },
    });
    if (recentBurst >= 5) {
      fraudFlags.push('BURST_REGISTRATION_PATTERN');
    }

    const isSuspicious = fraudFlags.length > 0;
    const expiresAt = new Date(now.getTime() + REFERRAL_ATTRIBUTION_TTL_MS);

    const referral = await tx.referral.create({
      data: {
        referrerCitizenId: referrer.id,
        referredUserId: input.newUserId,
        referralCode: rawCode,
        visitId: linkedVisitId,
        status: 'REGISTERED',
        rewardStatus: isSuspicious ? 'HELD' : 'PENDING',
        isSuspicious,
        fraudFlags,
        attributionSource,
        ipHash,
        deviceHash,
        clickedAt,
        registeredAt: now,
        expiresAt,
      },
    });

    if (linkedVisitId) {
      await tx.referralVisit.update({
        where: { id: linkedVisitId },
        data: { convertedUserId: input.newUserId },
      });
    }

    await tx.referralAuditLog.create({
      data: {
        referralId: referral.id,
        previousStatus: null,
        newStatus: 'REGISTERED',
        actorType: 'SYSTEM',
        reason: isSuspicious
          ? `Attributed registration flagged for anti-fraud review (${fraudFlags.join(', ')})`
          : `New user registered via referral code ${rawCode}`,
        metadata: {
          attributionSource,
          isSuspicious,
          fraudFlags,
        },
      },
    });

    await activityService.recordEvent(tx, {
      eventType: 'REFERRAL_REGISTERED',
      citizenId: referrer.id,
      departmentId: referrer.departmentId,
      districtId: referrer.districtId,
      title: `${referrer.displayName} invited a new prospect to LUNAR`,
      description: `A new colonist prospect opened an account using invitation code ${rawCode}.`,
      metadata: { referralCode: rawCode },
    });

    await notificationsService.create(tx, {
      userId: referrer.userId,
      citizenId: referrer.id,
      type: 'REFERRAL_REGISTERED',
      title: 'New Prospect Registered',
      message: `Someone registered for LUNAR using your invitation code (${rawCode}). They will become a qualified recruit once verification and enlistment are complete.`,
      actionUrl: '/recruitment',
      metadata: { referralId: referral.id },
    });

    return referral;
  },

  async handleEmailVerified(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const referral = await tx.referral.findUnique({
      where: { referredUserId: userId },
    });
    if (!referral || referral.status !== 'REGISTERED') {
      return;
    }

    const now = new Date();
    await tx.referral.update({
      where: { id: referral.id },
      data: {
        status: 'VERIFICATION_PENDING',
        emailVerifiedAt: referral.emailVerifiedAt ?? now,
      },
    });

    await tx.referralAuditLog.create({
      data: {
        referralId: referral.id,
        previousStatus: 'REGISTERED',
        newStatus: 'VERIFICATION_PENDING',
        actorType: 'SYSTEM',
        reason: 'Referred user verified email address; awaiting citizenship eligibility & enlistment.',
      },
    });
  },

  async handleEligibilityUpdated(
    userId: string,
    verificationStatus: string
  ): Promise<void> {
    if (verificationStatus !== 'VERIFIED') return;

    await prisma.$transaction(async (tx) => {
      const referral = await tx.referral.findUnique({
        where: { referredUserId: userId },
        include: {
          referrerCitizen: true,
        },
      });
      if (!referral) return;
      if (referral.status === 'REJECTED' || referral.status === 'REWARDED') return;

      const now = new Date();
      if (referral.expiresAt <= now && referral.status !== 'QUALIFIED') {
        await tx.referral.update({
          where: { id: referral.id },
          data: {
            status: 'REJECTED',
            rewardStatus: 'REVOKED',
            rejectedAt: now,
            rejectionReason: 'Referral attribution window expired before qualification.',
          },
        });
        await tx.referralAuditLog.create({
          data: {
            referralId: referral.id,
            previousStatus: referral.status,
            newStatus: 'REJECTED',
            actorType: 'SYSTEM',
            reason: 'Referral attribution expired before eligibility verification completed.',
          },
        });
        return;
      }

      const prevStatus = referral.status;
      const nextStatus: ReferralStatus =
        prevStatus === 'REGISTERED' ? 'VERIFICATION_PENDING' : prevStatus;

      await tx.referral.update({
        where: { id: referral.id },
        data: {
          status: nextStatus,
          eligibilityVerifiedAt: referral.eligibilityVerifiedAt ?? now,
        },
      });

      await tx.referralAuditLog.create({
        data: {
          referralId: referral.id,
          previousStatus: prevStatus,
          newStatus: nextStatus,
          actorType: 'SYSTEM',
          reason: 'Referred user passed citizenship eligibility verification.',
        },
      });

      await notificationsService.create(tx, {
        userId: referral.referrerCitizen.userId,
        citizenId: referral.referrerCitizen.id,
        type: 'REFERRAL_VERIFIED',
        title: 'Recruit Passed Verification',
        message:
          'A prospect you invited completed citizenship eligibility verification and is ready for colony enlistment.',
        actionUrl: '/recruitment',
        metadata: { referralId: referral.id },
      });

      if (referral.referredCitizenId) {
        await this.qualifyAndRewardInTx(tx, referral.id);
      }
    });
  },

  async handleCitizenCreated(
    tx: Prisma.TransactionClient,
    input: {
      userId: string;
      citizenInternalId: string;
      publicCitizenId: string;
      username: string;
      displayName: string;
      departmentId: string;
    }
  ): Promise<void> {
    const referral = await tx.referral.findUnique({
      where: { referredUserId: input.userId },
    });
    if (!referral) {
      return;
    }

    if (referral.referrerCitizenId === input.citizenInternalId) {
      throw new BadRequestError('Citizens cannot refer themselves', 'SELF_REFERRAL_FORBIDDEN');
    }

    if (referral.status === 'REJECTED') {
      return;
    }

    const now = new Date();
    await tx.referral.update({
      where: { id: referral.id },
      data: {
        referredCitizenId: input.citizenInternalId,
        emailVerifiedAt: referral.emailVerifiedAt ?? now,
        eligibilityVerifiedAt: referral.eligibilityVerifiedAt ?? now,
      },
    });

    await this.qualifyAndRewardInTx(tx, referral.id);
  },

  async qualifyAndRewardInTx(
    tx: Prisma.TransactionClient,
    referralId: string
  ): Promise<{ qualified: boolean; rewarded: boolean; held: boolean }> {
    const referral = await tx.referral.findUnique({
      where: { id: referralId },
      include: {
        referrerCitizen: true,
        referredCitizen: {
          select: {
            id: true,
            citizenId: true,
            username: true,
            displayName: true,
            departmentId: true,
            districtId: true,
          },
        },
        referredUser: {
          select: { emailVerified: true },
        },
      },
    });

    if (!referral || !referral.referredCitizen || !referral.referredUser.emailVerified) {
      return { qualified: false, rewarded: false, held: false };
    }
    if (referral.status === 'REJECTED' || referral.status === 'REWARDED') {
      return {
        qualified: referral.status === 'REWARDED',
        rewarded: referral.status === 'REWARDED',
        held: false,
      };
    }

    const now = new Date();
    if (referral.expiresAt <= now && referral.status !== 'QUALIFIED') {
      await tx.referral.update({
        where: { id: referral.id },
        data: {
          status: 'REJECTED',
          rewardStatus: 'REVOKED',
          rejectedAt: now,
          rejectionReason: 'Referral attribution window expired prior to qualification.',
        },
      });
      await tx.referralAuditLog.create({
        data: {
          referralId: referral.id,
          previousStatus: referral.status,
          newStatus: 'REJECTED',
          actorType: 'SYSTEM',
          reason: 'Attribution window expired prior to citizenship qualification.',
        },
      });
      return { qualified: false, rewarded: false, held: false };
    }

    if (referral.referrerCitizen.status === 'SUSPENDED') {
      await tx.referral.update({
        where: { id: referral.id },
        data: {
          status: 'QUALIFIED',
          qualifiedAt: referral.qualifiedAt ?? now,
          rewardStatus: 'HELD',
          isSuspicious: true,
          fraudFlags: Array.from(new Set([...referral.fraudFlags, 'REFERRER_SUSPENDED'])),
        },
      });
      return { qualified: true, rewarded: false, held: true };
    }

    const previousStatus = referral.status;

    if (referral.isSuspicious) {
      if (referral.status !== 'QUALIFIED') {
        await tx.referral.update({
          where: { id: referral.id },
          data: {
            status: 'QUALIFIED',
            qualifiedAt: referral.qualifiedAt ?? now,
            rewardStatus: 'HELD',
          },
        });
        await tx.referralAuditLog.create({
          data: {
            referralId: referral.id,
            previousStatus,
            newStatus: 'QUALIFIED',
            actorType: 'SYSTEM',
            reason: `Referral qualified under anti-fraud hold (${referral.fraudFlags.join(', ')}); reward withheld pending review.`,
          },
        });
      }
      return { qualified: true, rewarded: false, held: true };
    }

    // Legitimate qualified referral: transition and issue idempotent rewards
    await tx.referral.update({
      where: { id: referral.id },
      data: {
        status: 'QUALIFIED',
        qualifiedAt: referral.qualifiedAt ?? now,
      },
    });

    await tx.referralAuditLog.create({
      data: {
        referralId: referral.id,
        previousStatus,
        newStatus: 'QUALIFIED',
        actorType: 'SYSTEM',
        reason: `Referred citizen ${referral.referredCitizen.citizenId} completed verification & enlistment.`,
      },
    });

    let totalXpEarnedThisEvent = 0;
    let totalCcEarnedThisEvent = 0;

    const baseReward = await rewardService.grantRewards(tx, {
      citizenId: referral.referrerCitizen.id,
      xpDelta: BASE_QUALIFIED_REFERRAL_REWARD.xp,
      ccDelta: BASE_QUALIFIED_REFERRAL_REWARD.cc,
      reason: `Qualified citizen recruitment: ${referral.referredCitizen.citizenId} (@${referral.referredCitizen.username})`,
      idempotencyKeyBase: `referral-qualify:${referral.id}`,
      referralId: referral.id,
    });
    totalXpEarnedThisEvent += baseReward.xpGranted;
    totalCcEarnedThisEvent += baseReward.ccDelta;

    const qualifiedCount = await tx.referral.count({
      where: {
        referrerCitizenId: referral.referrerCitizen.id,
        status: { in: ['QUALIFIED', 'REWARDED'] },
        isSuspicious: false,
      },
    });

    const prevLevel = referral.referrerCitizen.recruitmentLevel;
    const resolvedTier = resolveRecruitmentLevel(qualifiedCount);

    for (const milestone of RECRUITMENT_MILESTONES) {
      if (qualifiedCount < milestone.targetCount) continue;

      const existingClaim = await tx.recruitmentMilestoneClaim.findUnique({
        where: {
          citizenId_milestoneKey: {
            citizenId: referral.referrerCitizen.id,
            milestoneKey: milestone.key,
          },
        },
      });
      if (existingClaim) continue;

      try {
        await tx.recruitmentMilestoneClaim.create({
          data: {
            citizenId: referral.referrerCitizen.id,
            milestoneKey: milestone.key,
            targetCount: milestone.targetCount,
            xpGranted: milestone.xp,
            ccGranted: milestone.cc,
            titleUnlocked: milestone.title,
          },
        });

        const milestoneReward = await rewardService.grantRewards(tx, {
          citizenId: referral.referrerCitizen.id,
          xpDelta: milestone.xp,
          ccDelta: milestone.cc,
          reason: `Recruitment milestone unlocked (${milestone.title} — ${milestone.targetCount} recruits)`,
          idempotencyKeyBase: `recruitment-milestone:${referral.referrerCitizen.id}:${milestone.key}`,
          referralId: referral.id,
        });

        totalXpEarnedThisEvent += milestoneReward.xpGranted;
        totalCcEarnedThisEvent += milestoneReward.ccDelta;

        await activityService.recordEvent(tx, {
          eventType: 'RECRUITMENT_MILESTONE',
          citizenId: referral.referrerCitizen.id,
          departmentId: referral.referrerCitizen.departmentId,
          districtId: referral.referrerCitizen.districtId,
          title: `${referral.referrerCitizen.displayName} reached ${milestone.title} (${milestone.targetCount} Recruits)`,
          description: `Claimed +${milestoneReward.xpGranted} XP and +${milestoneReward.ccDelta} CC recruitment milestone bonus.`,
          metadata: {
            milestoneKey: milestone.key,
            targetCount: milestone.targetCount,
            titleUnlocked: milestone.title,
          },
        });

        await notificationsService.create(tx, {
          userId: referral.referrerCitizen.userId,
          citizenId: referral.referrerCitizen.id,
          type: 'RECRUITMENT_REWARD',
          title: `Milestone Bonus: ${milestone.title}`,
          message: `You reached ${milestone.targetCount} qualified recruits and earned +${milestoneReward.xpGranted} XP and +${milestoneReward.ccDelta} CC!`,
          actionUrl: '/recruitment',
          metadata: { milestoneKey: milestone.key },
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
          throw err;
        }
      }
    }

    await tx.citizen.update({
      where: { id: referral.referrerCitizen.id },
      data: {
        qualifiedReferralsCount: qualifiedCount,
        recruitmentXp: { increment: totalXpEarnedThisEvent },
        recruitmentCc: { increment: totalCcEarnedThisEvent },
        recruitmentLevel: resolvedTier.level,
        recruitmentTitle: resolvedTier.title,
      },
    });

    if (resolvedTier.level > prevLevel) {
      await activityService.recordEvent(tx, {
        eventType: 'RECRUITMENT_LEVEL_UP',
        citizenId: referral.referrerCitizen.id,
        departmentId: referral.referrerCitizen.departmentId,
        districtId: referral.referrerCitizen.districtId,
        title: `${referral.referrerCitizen.displayName} promoted to Recruitment Tier ${resolvedTier.level}: ${resolvedTier.title}`,
        description: `Recognized for bringing ${qualifiedCount} qualified citizen(s) to Selenia Prime.`,
        metadata: {
          recruitmentLevel: resolvedTier.level,
          recruitmentTitle: resolvedTier.title,
          qualifiedCount,
        },
      });

      await notificationsService.create(tx, {
        userId: referral.referrerCitizen.userId,
        citizenId: referral.referrerCitizen.id,
        type: 'RECRUITMENT_LEVEL_UP',
        title: `Recruitment Rank Up: ${resolvedTier.title}`,
        message: `You reached Recruitment Level ${resolvedTier.level} (${resolvedTier.title}) with ${qualifiedCount} qualified citizens.`,
        actionUrl: '/recruitment',
        metadata: { level: resolvedTier.level, title: resolvedTier.title },
      });
    }

    await tx.referral.update({
      where: { id: referral.id },
      data: {
        status: 'REWARDED',
        rewardStatus: 'ISSUED',
        rewardedAt: now,
      },
    });

    await tx.referralAuditLog.create({
      data: {
        referralId: referral.id,
        previousStatus: 'QUALIFIED',
        newStatus: 'REWARDED',
        actorType: 'SYSTEM',
        reason: `Issued +${totalXpEarnedThisEvent} XP and +${totalCcEarnedThisEvent} CC for qualified recruit ${referral.referredCitizen.citizenId}.`,
        metadata: {
          xpGranted: totalXpEarnedThisEvent,
          ccGranted: totalCcEarnedThisEvent,
        },
      },
    });

    await activityService.recordEvent(tx, {
      eventType: 'REFERRAL_QUALIFIED',
      citizenId: referral.referrerCitizen.id,
      departmentId: referral.referrerCitizen.departmentId,
      districtId: referral.referrerCitizen.districtId,
      title: `${referral.referredCitizen.displayName} (${referral.referredCitizen.citizenId}) qualified via ${referral.referrerCitizen.displayName}`,
      description: `${referral.referrerCitizen.displayName} earned +${totalXpEarnedThisEvent} XP and +${totalCcEarnedThisEvent} CC.`,
      metadata: {
        referredCitizenId: referral.referredCitizen.citizenId,
        xpGranted: totalXpEarnedThisEvent,
        ccGranted: totalCcEarnedThisEvent,
      },
    });

    await notificationsService.create(tx, {
      userId: referral.referrerCitizen.userId,
      citizenId: referral.referrerCitizen.id,
      type: 'REFERRAL_QUALIFIED',
      title: `Recruit Enlisted: @${referral.referredCitizen.username}`,
      message: `${referral.referredCitizen.displayName} (${referral.referredCitizen.citizenId}) is now a qualified LUNAR citizen! You earned +${baseReward.xpGranted} XP and +${baseReward.ccDelta} CC.`,
      actionUrl: `/citizen/${referral.referredCitizen.citizenId}`,
      metadata: {
        referralId: referral.id,
        referredCitizenId: referral.referredCitizen.citizenId,
        xpGranted: baseReward.xpGranted,
        ccGranted: baseReward.ccDelta,
      },
    });

    const newlyUnlocked = await achievementService.evaluateAndUnlockForCitizen(
      tx,
      referral.referrerCitizen.id
    );

    for (const ach of newlyUnlocked) {
      if (ach.category === 'Recruitment' || ach.slug.startsWith('RECRUITMENT_')) {
        await notificationsService.create(tx, {
          userId: referral.referrerCitizen.userId,
          citizenId: referral.referrerCitizen.id,
          type: 'RECRUITMENT_ACHIEVEMENT',
          title: `Achievement Unlocked: ${ach.name}`,
          message: ach.description,
          actionUrl: '/recruitment',
          metadata: { achievementSlug: ach.slug, rarity: ach.rarity },
        });
      }
    }

    await syncRecruitmentMissionsTx(tx, referral.referrerCitizen.id);

    return { qualified: true, rewarded: true, held: false };
  },

  async getMyRecruitmentDashboard(citizenInternalId: string) {
    const citizen = await prisma.citizen.findUnique({
      where: { id: citizenInternalId },
      include: { department: { select: { slug: true, name: true, accentColor: true } } },
    });
    if (!citizen) {
      throw new NotFoundError('Citizen record not found', 'CITIZEN_NOT_FOUND');
    }

    const referralCode = await ensureCitizenReferralCode(citizen.id, citizen.username);
    const referralUrl = `${env.CLIENT_URL.replace(/\/+$/, '')}/join?ref=${referralCode}`;

    const [visits, referrals, claims, recentAudits] = await Promise.all([
      prisma.referralVisit.findMany({
        where: { referrerCitizenId: citizen.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          visitorTokenHash: true,
          createdAt: true,
        },
      }),
      prisma.referral.findMany({
        where: { referrerCitizenId: citizen.id },
        orderBy: { createdAt: 'desc' },
        include: {
          referredCitizen: {
            select: {
              citizenId: true,
              username: true,
              displayName: true,
            },
          },
        },
      }),
      prisma.recruitmentMilestoneClaim.findMany({
        where: { citizenId: citizen.id },
      }),
      prisma.referralAuditLog.findMany({
        where: { referral: { referrerCitizenId: citizen.id } },
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: {
          referral: {
            select: {
              id: true,
              referralCode: true,
              status: true,
              referredCitizen: {
                select: { citizenId: true, username: true, displayName: true },
              },
            },
          },
        },
      }),
    ]);

    const totalVisits = visits.length;
    const uniqueVisits = new Set(visits.map((v) => v.visitorTokenHash)).size;
    const registeredCount = referrals.length;
    const verificationPendingCount = referrals.filter(
      (r) => r.status === 'VERIFICATION_PENDING'
    ).length;
    const verifiedCount = referrals.filter(
      (r) =>
        r.eligibilityVerifiedAt !== null ||
        r.status === 'QUALIFIED' ||
        r.status === 'REWARDED'
    ).length;
    const qualifiedCount = referrals.filter(
      (r) => (r.status === 'QUALIFIED' || r.status === 'REWARDED') && !r.isSuspicious
    ).length;
    const rewardedCount = referrals.filter((r) => r.status === 'REWARDED').length;
    const rejectedCount = referrals.filter((r) => r.status === 'REJECTED').length;
    const heldCount = referrals.filter((r) => r.rewardStatus === 'HELD').length;

    const pendingRewards = referrals.filter(
      (r) =>
        r.rewardStatus === 'PENDING' &&
        (r.status === 'REGISTERED' || r.status === 'VERIFICATION_PENDING')
    ).length;

    const conversionRate =
      uniqueVisits > 0
        ? Math.round((qualifiedCount / uniqueVisits) * 1000) / 10
        : registeredCount > 0
          ? Math.round((qualifiedCount / registeredCount) * 1000) / 10
          : 0;

    // Build 14-day recruitment performance timeline from actual DB rows
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const timeline: Array<{
      date: string;
      visits: number;
      registrations: number;
      qualified: number;
    }> = [];
    const dayMap = new Map<string, { visits: number; registrations: number; qualified: number }>();

    for (let i = 13; i >= 0; i--) {
      const d = new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const bucket = { visits: 0, registrations: 0, qualified: 0 };
      dayMap.set(key, bucket);
      timeline.push({ date: key, ...bucket });
    }

    for (const v of visits) {
      const key = v.createdAt.toISOString().slice(0, 10);
      const b = dayMap.get(key);
      if (b) b.visits += 1;
    }
    for (const r of referrals) {
      const regKey = r.registeredAt.toISOString().slice(0, 10);
      const bReg = dayMap.get(regKey);
      if (bReg) bReg.registrations += 1;
      if (r.qualifiedAt && !r.isSuspicious) {
        const qualKey = r.qualifiedAt.toISOString().slice(0, 10);
        const bQual = dayMap.get(qualKey);
        if (bQual) bQual.qualified += 1;
      }
    }

    const timelineFormatted = Array.from(dayMap.entries()).map(([date, counts]) => ({
      date,
      ...counts,
    }));

    const claimedMap = new Map(claims.map((c) => [c.milestoneKey, c.claimedAt.toISOString()]));
    const currentTier = resolveRecruitmentLevel(qualifiedCount);
    const nextTier = getNextRecruitmentLevel(qualifiedCount);

    const statusDistribution = [
      { status: 'REGISTERED', count: referrals.filter((r) => r.status === 'REGISTERED').length },
      { status: 'VERIFICATION_PENDING', count: verificationPendingCount },
      { status: 'QUALIFIED', count: referrals.filter((r) => r.status === 'QUALIFIED').length },
      { status: 'REWARDED', count: rewardedCount },
      { status: 'REJECTED', count: rejectedCount },
    ];

    return {
      identity: {
        citizenId: citizen.citizenId,
        username: citizen.username,
        displayName: citizen.displayName,
        referralCode,
        referralUrl,
        invitationMessage: RECRUITMENT_INVITATION_MESSAGE,
        attributionWindowDays: REFERRAL_ATTRIBUTION_TTL_DAYS,
        recruitmentLevel: currentTier.level,
        recruitmentTitle: currentTier.title,
        nextLevel: nextTier,
      },
      overview: {
        totalInvitationsTracked: Math.max(uniqueVisits, registeredCount),
        totalVisits,
        uniqueVisits,
        totalRegistrations: registeredCount,
        verificationPending: verificationPendingCount,
        verifiedRecruits: verifiedCount,
        qualifiedReferrals: qualifiedCount,
        successfulRecruitments: rewardedCount,
        rejectedReferrals: rejectedCount,
        heldForReview: heldCount,
        pendingRewards,
        conversionRate,
        recruitmentXp: citizen.recruitmentXp,
        recruitmentCc: citizen.recruitmentCc,
        baseRewardPerRecruit: BASE_QUALIFIED_REFERRAL_REWARD,
      },
      funnel: [
        { stage: 'Visits', count: totalVisits },
        { stage: 'Unique Prospects', count: uniqueVisits },
        { stage: 'Registered', count: registeredCount },
        { stage: 'Verified', count: verifiedCount },
        { stage: 'Qualified Recruits', count: qualifiedCount },
      ],
      statusDistribution,
      timeline: timelineFormatted,
      levels: RECRUITMENT_LEVELS.map((lvl) => ({
        ...lvl,
        unlocked: qualifiedCount >= lvl.minQualified,
      })),
      milestones: RECRUITMENT_MILESTONES.map((m) => ({
        ...m,
        unlocked: claimedMap.has(m.key),
        claimedAt: claimedMap.get(m.key) ?? null,
        progressPercent: Math.min(100, Math.round((qualifiedCount / m.targetCount) * 100)),
      })),
      recentActivity: recentAudits.map((log) => ({
        id: log.id,
        referralId: log.referralId,
        previousStatus: log.previousStatus,
        newStatus: log.newStatus,
        reason: log.reason,
        createdAt: log.createdAt.toISOString(),
        recruitPublic: log.referral.referredCitizen
          ? {
              citizenId: log.referral.referredCitizen.citizenId,
              username: log.referral.referredCitizen.username,
              displayName: log.referral.referredCitizen.displayName,
            }
          : null,
      })),
    };
  },

  async getMyRecruits(
    citizenInternalId: string,
    query: { status: string; page: number; limit: number }
  ) {
    const where: Prisma.ReferralWhereInput = {
      referrerCitizenId: citizenInternalId,
    };
    if (query.status !== 'ALL') {
      where.status = query.status as ReferralStatus;
    }

    const [total, rows] = await Promise.all([
      prisma.referral.count({ where }),
      prisma.referral.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          referredCitizen: {
            select: {
              citizenId: true,
              username: true,
              displayName: true,
              avatarUrl: true,
              suitColor: true,
              districtId: true,
              profession: true,
              status: true,
              joinedAt: true,
              department: {
                select: { slug: true, name: true, accentColor: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      recruits: rows.map((r) => ({
        id: r.id,
        status: r.status,
        rewardStatus: r.rewardStatus,
        isSuspicious: r.isSuspicious,
        attributionSource: r.attributionSource,
        registeredAt: r.registeredAt.toISOString(),
        emailVerified: Boolean(r.emailVerifiedAt),
        eligibilityVerified: Boolean(r.eligibilityVerifiedAt),
        qualifiedAt: r.qualifiedAt ? r.qualifiedAt.toISOString() : null,
        rewardedAt: r.rewardedAt ? r.rewardedAt.toISOString() : null,
        expiresAt: r.expiresAt.toISOString(),
        citizen: r.referredCitizen
          ? {
              citizenId: r.referredCitizen.citizenId,
              username: r.referredCitizen.username,
              displayName: r.referredCitizen.displayName,
              avatarUrl: r.referredCitizen.avatarUrl,
              suitColor: r.referredCitizen.suitColor,
              districtId: r.referredCitizen.districtId,
              department: r.referredCitizen.department.slug,
              departmentName: r.referredCitizen.department.name,
              departmentAccent: r.referredCitizen.department.accentColor,
              profession: r.referredCitizen.profession,
              joinedAt: r.referredCitizen.joinedAt.toISOString(),
            }
          : null,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getRecruitmentLeaderboard(options: {
    period: 'all' | 'monthly' | 'weekly';
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 20));
    const now = Date.now();
    const sinceDate =
      options.period === 'weekly'
        ? new Date(now - 7 * 24 * 60 * 60 * 1000)
        : options.period === 'monthly'
          ? new Date(now - 30 * 24 * 60 * 60 * 1000)
          : null;

    if (!sinceDate) {
      const where: Prisma.CitizenWhereInput = {
        status: { not: 'SUSPENDED' },
        qualifiedReferralsCount: { gt: 0 },
      };

      const [total, rows] = await Promise.all([
        prisma.citizen.count({ where }),
        prisma.citizen.findMany({
          where,
          include: {
            department: { select: { slug: true, name: true, accentColor: true } },
          },
          orderBy: [
            { qualifiedReferralsCount: 'desc' },
            { recruitmentXp: 'desc' },
            { joinedAt: 'asc' },
            { citizenId: 'asc' },
          ],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return {
        period: options.period,
        entries: rows.map((c, idx) => ({
          rank: (page - 1) * limit + idx + 1,
          citizenId: c.citizenId,
          username: c.username,
          displayName: c.displayName,
          avatarUrl: c.avatarUrl,
          suitColor: c.suitColor,
          department: c.department.slug,
          departmentName: c.department.name,
          departmentAccent: c.department.accentColor,
          qualifiedRecruits: c.qualifiedReferralsCount,
          recruitmentXp: c.recruitmentXp,
          recruitmentLevel: c.recruitmentLevel,
          recruitmentTitle: c.recruitmentTitle,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    }

    // Period leaderboard (weekly / monthly) aggregated directly from qualified referrals
    const grouped = await prisma.referral.groupBy({
      by: ['referrerCitizenId'],
      where: {
        status: { in: ['QUALIFIED', 'REWARDED'] },
        isSuspicious: false,
        qualifiedAt: { gte: sinceDate },
        referrerCitizen: { status: { not: 'SUSPENDED' } },
      },
      _count: { id: true },
    });

    const citizenIds = grouped.map((g) => g.referrerCitizenId);
    const citizens = citizenIds.length
      ? await prisma.citizen.findMany({
          where: { id: { in: citizenIds }, status: { not: 'SUSPENDED' } },
          include: { department: { select: { slug: true, name: true, accentColor: true } } },
        })
      : [];

    const citizenMap = new Map(citizens.map((c) => [c.id, c]));
    const combined = grouped
      .map((row) => {
        const c = citizenMap.get(row.referrerCitizenId);
        if (!c) return null;
        return {
          citizen: c,
          periodCount: row._count.id,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => {
        if (b.periodCount !== a.periodCount) return b.periodCount - a.periodCount;
        if (b.citizen.recruitmentXp !== a.citizen.recruitmentXp) {
          return b.citizen.recruitmentXp - a.citizen.recruitmentXp;
        }
        const joinedDiff = a.citizen.joinedAt.getTime() - b.citizen.joinedAt.getTime();
        if (joinedDiff !== 0) return joinedDiff;
        return a.citizen.citizenId.localeCompare(b.citizen.citizenId);
      });

    const total = combined.length;
    const paged = combined.slice((page - 1) * limit, page * limit);

    return {
      period: options.period,
      entries: paged.map((item, idx) => ({
        rank: (page - 1) * limit + idx + 1,
        citizenId: item.citizen.citizenId,
        username: item.citizen.username,
        displayName: item.citizen.displayName,
        avatarUrl: item.citizen.avatarUrl,
        suitColor: item.citizen.suitColor,
        department: item.citizen.department.slug,
        departmentName: item.citizen.department.name,
        departmentAccent: item.citizen.department.accentColor,
        qualifiedRecruits: item.periodCount,
        totalQualifiedRecruits: item.citizen.qualifiedReferralsCount,
        recruitmentXp: item.citizen.recruitmentXp,
        recruitmentLevel: item.citizen.recruitmentLevel,
        recruitmentTitle: item.citizen.recruitmentTitle,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async listHeldReferralsForAdmin(params: {
    page: number;
    limit: number;
    statusFilter?: 'HELD' | 'ALL_SUSPICIOUS';
  }) {
    const { page, limit, statusFilter } = params;
    const skip = (page - 1) * limit;

    const where =
      statusFilter === 'ALL_SUSPICIOUS'
        ? { isSuspicious: true }
        : { rewardStatus: 'HELD' as const };

    const [referrals, total] = await Promise.all([
      prisma.referral.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          referralCode: true,
          status: true,
          rewardStatus: true,
          isSuspicious: true,
          fraudFlags: true,
          createdAt: true,
          qualifiedAt: true,
          rejectedAt: true,
          rejectionReason: true,
          referrerCitizen: {
            select: {
              citizenId: true,
              displayName: true,
              avatarUrl: true,
              department: { select: { name: true } },
            },
          },
          referredUser: {
            select: {
              email: true,
              citizen: {
                select: {
                  citizenId: true,
                  displayName: true,
                  department: { select: { name: true } },
                },
              },
            },
          },
        },
      }),
      prisma.referral.count({ where }),
    ]);

    return {
      referrals: referrals.map((r) => ({
        id: r.id,
        referralCode: r.referralCode,
        status: r.status,
        rewardStatus: r.rewardStatus,
        isSuspicious: r.isSuspicious,
        fraudFlags: r.fraudFlags as string[],
        createdAt: r.createdAt,
        qualifiedAt: r.qualifiedAt,
        rejectedAt: r.rejectedAt,
        rejectionReason: r.rejectionReason,
        referrer: {
          citizenId: r.referrerCitizen.citizenId,
          displayName: r.referrerCitizen.displayName,
          avatarUrl: r.referrerCitizen.avatarUrl,
          department: r.referrerCitizen.department?.name ?? null,
        },
        referred: r.referredUser
          ? {
              email: r.referredUser.email,
              citizenId: r.referredUser.citizen?.citizenId ?? null,
              displayName: r.referredUser.citizen?.displayName ?? null,
              department: r.referredUser.citizen?.department?.name ?? null,
            }
          : null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async reviewReferralAsAdmin(
    adminUserId: string,
    referralId: string,
    input: { decision: 'APPROVE' | 'REJECT'; reason: string }
  ) {
    return prisma.$transaction(async (tx) => {
      const referral = await tx.referral.findUnique({
        where: { id: referralId },
        include: { referrerCitizen: true },
      });
      if (!referral) {
        throw new NotFoundError('Referral record not found', 'REFERRAL_NOT_FOUND');
      }

      if (referral.referrerCitizen.userId === adminUserId) {
        throw new ForbiddenError(
          'Administrators cannot review referrals belonging to their own account',
          'SELF_REVIEW_FORBIDDEN'
        );
      }

      const prevStatus = referral.status;
      if (input.decision === 'REJECT') {
        await tx.referral.update({
          where: { id: referral.id },
          data: {
            status: 'REJECTED',
            rewardStatus: 'REVOKED',
            isSuspicious: true,
            rejectedAt: new Date(),
            rejectionReason: input.reason,
          },
        });
        await tx.referralAuditLog.create({
          data: {
            referralId: referral.id,
            previousStatus: prevStatus,
            newStatus: 'REJECTED',
            actorType: 'ADMIN',
            actorUserId: adminUserId,
            reason: input.reason,
          },
        });

        const qualifiedCount = await tx.referral.count({
          where: {
            referrerCitizenId: referral.referrerCitizenId,
            status: { in: ['QUALIFIED', 'REWARDED'] },
            isSuspicious: false,
          },
        });
        const tier = resolveRecruitmentLevel(qualifiedCount);
        await tx.citizen.update({
          where: { id: referral.referrerCitizenId },
          data: {
            qualifiedReferralsCount: qualifiedCount,
            recruitmentLevel: tier.level,
            recruitmentTitle: tier.title,
          },
        });
        await syncRecruitmentMissionsTx(tx, referral.referrerCitizenId);
        return { referralId: referral.id, status: 'REJECTED' as const };
      }

      // APPROVE suspicious/held referral
      await tx.referral.update({
        where: { id: referral.id },
        data: {
          isSuspicious: false,
          rewardStatus: 'PENDING',
        },
      });
      await tx.referralAuditLog.create({
        data: {
          referralId: referral.id,
          previousStatus: prevStatus,
          newStatus: prevStatus,
          actorType: 'ADMIN',
          actorUserId: adminUserId,
          reason: `Manual review approved: ${input.reason}`,
        },
      });

      const outcome = await this.qualifyAndRewardInTx(tx, referral.id);
      return { referralId: referral.id, status: outcome.rewarded ? 'REWARDED' : prevStatus, ...outcome };
    });
  },
};

export async function getCitizenRecruitmentMetrics(
  tx: Prisma.TransactionClient,
  citizenInternalId: string
): Promise<{
  qualifiedCount: number;
  verifiedCount: number;
  onboardedCount: number;
  distinctDepartments: number;
}> {
  const referrals = await tx.referral.findMany({
    where: {
      referrerCitizenId: citizenInternalId,
      isSuspicious: false,
      status: { not: 'REJECTED' },
    },
    include: {
      referredCitizen: {
        select: { id: true, departmentId: true },
      },
    },
  });

  const qualified = referrals.filter(
    (r) => r.status === 'QUALIFIED' || r.status === 'REWARDED'
  );
  const verified = referrals.filter(
    (r) =>
      r.eligibilityVerifiedAt !== null ||
      r.status === 'QUALIFIED' ||
      r.status === 'REWARDED'
  );
  const onboarded = qualified.filter((r) => Boolean(r.referredCitizen));
  const distinctDepartments = new Set(
    qualified
      .map((r) => r.referredCitizen?.departmentId)
      .filter((id): id is string => Boolean(id))
  ).size;

  return {
    qualifiedCount: qualified.length,
    verifiedCount: verified.length,
    onboardedCount: onboarded.length,
    distinctDepartments,
  };
}

export function evaluateRecruitmentObjectivesFromMetrics(
  objectives: Array<{ id: string; objectiveType: string; targetCount: number }>,
  metrics: {
    qualifiedCount: number;
    verifiedCount: number;
    onboardedCount: number;
    distinctDepartments: number;
  }
): string[] {
  const completedIds: string[] = [];
  for (const obj of objectives) {
    switch (obj.objectiveType) {
      case 'RECRUITMENT_QUALIFIED':
        if (metrics.qualifiedCount >= obj.targetCount) completedIds.push(obj.id);
        break;
      case 'RECRUITMENT_VERIFIED':
        if (metrics.verifiedCount >= obj.targetCount) completedIds.push(obj.id);
        break;
      case 'RECRUITMENT_ONBOARDED':
        if (metrics.onboardedCount >= obj.targetCount) completedIds.push(obj.id);
        break;
      case 'RECRUITMENT_DEPARTMENTS':
        if (metrics.distinctDepartments >= obj.targetCount) completedIds.push(obj.id);
        break;
      default:
        break;
    }
  }
  return completedIds;
}

export async function syncRecruitmentMissionsTx(
  tx: Prisma.TransactionClient,
  citizenInternalId: string
): Promise<void> {
  const participations = await tx.missionParticipation.findMany({
    where: {
      citizenId: citizenInternalId,
      status: 'ACTIVE',
    },
    include: {
      mission: {
        include: {
          objectives: true,
        },
      },
    },
  });

  const recruitmentParticipations = participations.filter((p) =>
    p.mission.objectives.some((o) => o.objectiveType.startsWith('RECRUITMENT_'))
  );
  if (recruitmentParticipations.length === 0) return;

  const metrics = await getCitizenRecruitmentMetrics(tx, citizenInternalId);

  for (const part of recruitmentParticipations) {
    const manualCompleted = part.completedObjectiveIds.filter((id) => {
      const obj = part.mission.objectives.find((o) => o.id === id);
      return obj ? !obj.objectiveType.startsWith('RECRUITMENT_') : false;
    });
    const autoCompleted = evaluateRecruitmentObjectivesFromMetrics(
      part.mission.objectives,
      metrics
    );
    const merged = Array.from(new Set([...manualCompleted, ...autoCompleted]));

    await tx.missionParticipation.update({
      where: { id: part.id },
      data: {
        completedObjectiveIds: merged,
      },
    });
  }
}
