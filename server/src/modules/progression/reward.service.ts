import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  CAREER_MILESTONES,
  calculateLevelFromXp,
  getLevelProgress,
  resolveCareerRankAfterLevelUp,
} from '../../config/progression';
import { BadRequestError, NotFoundError } from '../../utils/errors';

export interface GrantRewardsInput {
  citizenId: string;
  xpDelta?: number;
  ccDelta?: number;
  reason: string;
  idempotencyKeyBase: string;
  missionId?: string | null;
  projectId?: string | null;
  contributionId?: string | null;
  referralId?: string | null;
  civilizationEventId?: string | null;
  createdByUserId?: string | null;
}

export interface GrantRewardsOutcome {
  applied: boolean;
  xpGranted: number;
  ccDelta: number;
  newXp: number;
  newLevel: number;
  newRank: string;
  newColonyCredits: number;
}

export const rewardService = {
  async grantRewards(
    tx: Prisma.TransactionClient,
    input: GrantRewardsInput
  ): Promise<GrantRewardsOutcome> {
    const xpDelta = Math.trunc(input.xpDelta ?? 0);
    const ccDelta = Math.trunc(input.ccDelta ?? 0);

    if (xpDelta < 0) {
      throw new BadRequestError('XP adjustments cannot be negative', 'INVALID_XP_DELTA');
    }

    const citizen = await tx.citizen.findUnique({
      where: { id: input.citizenId },
    });

    if (!citizen) {
      throw new NotFoundError('Citizen not found for reward grant', 'CITIZEN_NOT_FOUND');
    }

    const nextXp = citizen.xp + xpDelta;
    const nextLevel = calculateLevelFromXp(nextXp);
    const nextRank = resolveCareerRankAfterLevelUp(citizen.careerRank, nextLevel);
    const nextCc = citizen.colonyCredits + ccDelta;

    if (nextCc < 0) {
      throw new BadRequestError(
        `Insufficient Colony Credits (available: ${citizen.colonyCredits} CC)`,
        'INSUFFICIENT_CREDITS'
      );
    }

    let applied = false;
    let actualXpDelta = 0;
    let actualCcDelta = 0;

    if (xpDelta > 0) {
      const xpKey = `${input.idempotencyKeyBase}:XP`;
      const existingXpTx = await tx.rewardTransaction.findUnique({
        where: { idempotencyKey: xpKey },
      });
      if (!existingXpTx) {
        try {
          await tx.rewardTransaction.create({
            data: {
              citizenId: citizen.id,
              transactionType: 'XP',
              amount: xpDelta,
              balanceAfter: nextXp,
              reason: input.reason,
              idempotencyKey: xpKey,
              missionId: input.missionId ?? null,
              projectId: input.projectId ?? null,
              contributionId: input.contributionId ?? null,
              referralId: input.referralId ?? null,
              civilizationEventId: input.civilizationEventId ?? null,
              createdByUserId: input.createdByUserId ?? null,
            },
          });
          actualXpDelta = xpDelta;
          applied = true;
        } catch (err) {
          if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
            throw err;
          }
        }
      }
    }

    if (ccDelta !== 0) {
      const ccKey = `${input.idempotencyKeyBase}:CC`;
      const existingCcTx = await tx.rewardTransaction.findUnique({
        where: { idempotencyKey: ccKey },
      });
      if (!existingCcTx) {
        try {
          await tx.rewardTransaction.create({
            data: {
              citizenId: citizen.id,
              transactionType: 'COLONY_CREDITS',
              amount: ccDelta,
              balanceAfter: nextCc,
              reason: input.reason,
              idempotencyKey: ccKey,
              missionId: input.missionId ?? null,
              projectId: input.projectId ?? null,
              contributionId: input.contributionId ?? null,
              referralId: input.referralId ?? null,
              civilizationEventId: input.civilizationEventId ?? null,
              createdByUserId: input.createdByUserId ?? null,
            },
          });
          actualCcDelta = ccDelta;
          applied = true;
        } catch (err) {
          if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
            throw err;
          }
        }
      }
    }

    if (!applied) {
      return {
        applied: false,
        xpGranted: 0,
        ccDelta: 0,
        newXp: citizen.xp,
        newLevel: citizen.level,
        newRank: citizen.careerRank,
        newColonyCredits: citizen.colonyCredits,
      };
    }

    const finalXp = citizen.xp + actualXpDelta;
    const finalLevel = calculateLevelFromXp(finalXp);
    const finalRank = resolveCareerRankAfterLevelUp(citizen.careerRank, finalLevel);
    const finalCc = citizen.colonyCredits + actualCcDelta;

    await tx.citizen.update({
      where: { id: citizen.id },
      data: {
        xp: finalXp,
        level: finalLevel,
        careerRank: finalRank,
        colonyCredits: finalCc,
      },
    });

    return {
      applied: true,
      xpGranted: actualXpDelta,
      ccDelta: actualCcDelta,
      newXp: finalXp,
      newLevel: finalLevel,
      newRank: finalRank,
      newColonyCredits: finalCc,
    };
  },

  async getCitizenProgression(publicCitizenId: string) {
    const citizen = await prisma.citizen.findUnique({
      where: { citizenId: publicCitizenId.toUpperCase() },
      select: {
        id: true,
        citizenId: true,
        xp: true,
        level: true,
        careerRank: true,
        colonyCredits: true,
        missionsCompleted: true,
        structuresContributed: true,
        totalContribution: true,
      },
    });

    if (!citizen) {
      throw new NotFoundError(`Citizen "${publicCitizenId}" not found`, 'CITIZEN_NOT_FOUND');
    }

    const ledger = await prisma.rewardTransaction.findMany({
      where: { citizenId: citizen.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        mission: { select: { missionCode: true, title: true } },
        project: { select: { projectCode: true, title: true } },
      },
    });

    const progress = getLevelProgress(citizen.xp);

    return {
      citizenId: citizen.citizenId,
      rank: citizen.careerRank,
      colonyCredits: citizen.colonyCredits,
      progress,
      milestones: CAREER_MILESTONES.map((m) => ({
        ...m,
        reached: progress.level >= m.level,
      })),
      recentTransactions: ledger.map((entry) => ({
        id: entry.id,
        transactionType: entry.transactionType,
        amount: entry.amount,
        balanceAfter: entry.balanceAfter,
        reason: entry.reason,
        mission: entry.mission ?? null,
        project: entry.project ?? null,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  },
};
