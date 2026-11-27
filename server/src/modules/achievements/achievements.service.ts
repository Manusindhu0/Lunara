import { MissionCategory, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../utils/errors';
import { activityService } from '../activity/activity.service';

export interface AchievementDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  rarity: string;
  category: string;
  conditionType: string;
  conditionTarget: number;
  unlockedAt?: string;
}

export const achievementService = {
  async evaluateAndUnlockForCitizen(
    tx: Prisma.TransactionClient,
    citizenInternalId: string
  ): Promise<AchievementDTO[]> {
    const citizen = await tx.citizen.findUnique({
      where: { id: citizenInternalId },
      include: {
        headedDepartment: { select: { id: true } },
        achievements: { select: { achievementId: true } },
      },
    });

    if (!citizen) return [];

    const unlockedSet = new Set(citizen.achievements.map((a) => a.achievementId));

    const [allAchievements, completedParticipations, qualifiedReferrals] = await Promise.all([
      tx.achievement.findMany(),
      tx.missionParticipation.findMany({
        where: { citizenId: citizenInternalId, status: 'COMPLETED' },
        include: { mission: { select: { category: true } } },
      }),
      tx.referral.findMany({
        where: {
          referrerCitizenId: citizenInternalId,
          status: { in: ['QUALIFIED', 'REWARDED'] },
          isSuspicious: false,
        },
        include: {
          referredCitizen: {
            select: { departmentId: true },
          },
        },
      }),
    ]);

    const categoryCounts = new Map<MissionCategory, number>();
    for (const part of completedParticipations) {
      const cat = part.mission.category;
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    }

    const qualifiedReferralCount = Math.max(
      citizen.qualifiedReferralsCount,
      qualifiedReferrals.length
    );
    const distinctRecruitDepartments = new Set(
      qualifiedReferrals
        .map((r) => r.referredCitizen?.departmentId)
        .filter((d): d is string => Boolean(d))
    ).size;

    const newlyUnlocked: AchievementDTO[] = [];

    for (const ach of allAchievements) {
      if (unlockedSet.has(ach.id)) continue;

      let qualifies = false;
      switch (ach.conditionType) {
        case 'FOUNDING_CITIZEN':
          qualifies = citizen.isFoundingCitizen;
          break;
        case 'MISSIONS_COMPLETED':
          qualifies = citizen.missionsCompleted >= ach.conditionTarget;
          break;
        case 'STRUCTURES_CONTRIBUTED':
          qualifies = citizen.structuresContributed >= ach.conditionTarget;
          break;
        case 'TOTAL_CONTRIBUTION':
          qualifies =
            citizen.totalContribution >= ach.conditionTarget &&
            (ach.slug !== 'FOUNDING_LEGACY' || citizen.isFoundingCitizen);
          break;
        case 'LEVEL_REACHED':
          qualifies = citizen.level >= ach.conditionTarget;
          break;
        case 'DEPARTMENT_HEAD':
          qualifies = Boolean(citizen.headedDepartment);
          break;
        case 'EXPLORATION_MISSIONS':
          qualifies = (categoryCounts.get('EXPLORATION') ?? 0) >= ach.conditionTarget;
          break;
        case 'ENGINEERING_MISSIONS':
          qualifies = (categoryCounts.get('ENGINEERING') ?? 0) >= ach.conditionTarget;
          break;
        case 'BIOSCIENCE_MISSIONS':
          qualifies = (categoryCounts.get('BIOSCIENCE') ?? 0) >= ach.conditionTarget;
          break;
        case 'RESEARCH_MISSIONS':
          qualifies = (categoryCounts.get('RESEARCH') ?? 0) >= ach.conditionTarget;
          break;
        case 'SECURITY_MISSIONS':
          qualifies = (categoryCounts.get('SECURITY') ?? 0) >= ach.conditionTarget;
          break;
        case 'COMMUNICATIONS_MISSIONS':
          qualifies = (categoryCounts.get('COMMUNICATIONS') ?? 0) >= ach.conditionTarget;
          break;
        case 'COMMUNITY_MISSIONS':
          qualifies = (categoryCounts.get('COMMUNITY') ?? 0) >= ach.conditionTarget;
          break;
        case 'QUALIFIED_REFERRALS':
          qualifies = qualifiedReferralCount >= ach.conditionTarget;
          break;
        case 'RECRUITMENT_DEPARTMENTS':
          qualifies = distinctRecruitDepartments >= ach.conditionTarget;
          break;
        default:
          qualifies = false;
      }

      if (!qualifies) continue;

      try {
        const record = await tx.citizenAchievement.create({
          data: {
            citizenId: citizen.id,
            achievementId: ach.id,
          },
        });
        unlockedSet.add(ach.id);

        await activityService.recordEvent(tx, {
          eventType: 'ACHIEVEMENT_UNLOCKED',
          citizenId: citizen.id,
          departmentId: citizen.departmentId,
          districtId: citizen.districtId,
          title: `${citizen.displayName} unlocked ${ach.name}`,
          description: ach.description,
          metadata: {
            achievementSlug: ach.slug,
            rarity: ach.rarity,
            category: ach.category,
          },
        });

        newlyUnlocked.push({
          id: ach.slug,
          slug: ach.slug,
          name: ach.name,
          description: ach.description,
          icon: ach.icon,
          rarity: ach.rarity,
          category: ach.category,
          conditionType: ach.conditionType,
          conditionTarget: ach.conditionTarget,
          unlockedAt: record.unlockedAt.toISOString(),
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
          throw err;
        }
      }
    }

    return newlyUnlocked;
  },

  async listAllAchievements(): Promise<AchievementDTO[]> {
    const rows = await prisma.achievement.findMany({
      orderBy: [{ category: 'asc' }, { rarity: 'asc' }, { name: 'asc' }],
    });
    return rows.map((ach) => ({
      id: ach.slug,
      slug: ach.slug,
      name: ach.name,
      description: ach.description,
      icon: ach.icon,
      rarity: ach.rarity,
      category: ach.category,
      conditionType: ach.conditionType,
      conditionTarget: ach.conditionTarget,
    }));
  },

  async getCitizenAchievements(publicCitizenId: string) {
    const citizen = await prisma.citizen.findUnique({
      where: { citizenId: publicCitizenId.toUpperCase() },
      include: {
        achievements: {
          include: { achievement: true },
          orderBy: { unlockedAt: 'desc' },
        },
      },
    });

    if (!citizen) {
      throw new NotFoundError(`Citizen "${publicCitizenId}" not found`, 'CITIZEN_NOT_FOUND');
    }

    const all = await this.listAllAchievements();
    const unlockedMap = new Map(
      citizen.achievements.map((entry) => [
        entry.achievement.slug,
        entry.unlockedAt.toISOString(),
      ])
    );

    return {
      citizenId: citizen.citizenId,
      unlockedCount: unlockedMap.size,
      totalCount: all.length,
      unlocked: citizen.achievements.map((entry) => ({
        id: entry.achievement.slug,
        slug: entry.achievement.slug,
        name: entry.achievement.name,
        description: entry.achievement.description,
        icon: entry.achievement.icon,
        rarity: entry.achievement.rarity,
        category: entry.achievement.category,
        conditionType: entry.achievement.conditionType,
        conditionTarget: entry.achievement.conditionTarget,
        unlockedAt: entry.unlockedAt.toISOString(),
      })),
      catalog: all.map((ach) => ({
        ...ach,
        unlocked: unlockedMap.has(ach.slug),
        unlockedAt: unlockedMap.get(ach.slug),
      })),
    };
  },
};
