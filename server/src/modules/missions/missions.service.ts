import { MissionStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  CATEGORY_TO_CONTRIBUTION_TYPE,
  MISSION_DIFFICULTY_CONTRIBUTION_POINTS,
  MISSION_REWARD_RULES,
} from '../../config/progression';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import { achievementService } from '../achievements/achievements.service';
import { activityService } from '../activity/activity.service';
import { civilizationService } from '../civilization/civilization.service';
import { rewardService } from '../progression/reward.service';
import { sseManager } from '../sse/sse.manager';
import {
  evaluateRecruitmentObjectivesFromMetrics,
  getCitizenRecruitmentMetrics,
} from '../referrals/referrals.service';
import type { z } from 'zod';
import type {
  adminCreateMissionSchema,
  adminReviewSubmissionSchema,
  adminUpdateMissionSchema,
  listMissionsQuerySchema,
  submitMissionSchema,
} from './missions.schemas';

const MISSION_INCLUDE = {
  department: {
    select: {
      id: true,
      slug: true,
      name: true,
      accentColor: true,
      districtId: true,
    },
  },
  objectives: {
    orderBy: { sortOrder: 'asc' as const },
  },
  participations: {
    include: {
      citizen: {
        select: {
          id: true,
          citizenId: true,
          username: true,
          displayName: true,
          suitColor: true,
          department: { select: { slug: true, name: true } },
        },
      },
    },
    orderBy: { acceptedAt: 'desc' as const },
  },
  submissions: {
    include: {
      citizen: {
        select: {
          citizenId: true,
          username: true,
          displayName: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' as const },
    take: 20,
  },
} as const;

type MissionWithRelations = Prisma.MissionGetPayload<{ include: typeof MISSION_INCLUDE }>;

function computeEffectiveStatus(mission: {
  status: MissionStatus;
  startsAt: Date;
  expiresAt: Date | null;
}): MissionStatus {
  const now = new Date();
  if (mission.status === 'CANCELLED' || mission.status === 'COMPLETED' || mission.status === 'EXPIRED') {
    return mission.status;
  }
  if (mission.expiresAt && mission.expiresAt <= now) {
    return 'EXPIRED';
  }
  if (mission.status === 'UPCOMING' && mission.startsAt <= now) {
    return 'AVAILABLE';
  }
  return mission.status;
}

export function toMissionDTO(mission: MissionWithRelations, viewerCitizenInternalId?: string | null) {
  const effectiveStatus = computeEffectiveStatus(mission);
  const activeOrCompletedParticipants = mission.participations.filter(
    (p) => p.status === 'ACTIVE' || p.status === 'COMPLETED'
  );
  const myParticipation = viewerCitizenInternalId
    ? mission.participations.find((p) => p.citizenId === viewerCitizenInternalId) ?? null
    : null;

  const progressPercent =
    mission.missionType === 'COLLABORATIVE' && mission.requiredContribution > 0
      ? Math.min(100, Math.round((mission.currentContribution / mission.requiredContribution) * 100))
      : myParticipation
        ? myParticipation.status === 'COMPLETED'
          ? 100
          : mission.objectives.length > 0
            ? Math.round(
                (myParticipation.completedObjectiveIds.length / mission.objectives.length) * 100
              )
            : 0
        : 0;

  return {
    id: mission.id,
    missionCode: mission.missionCode,
    title: mission.title,
    description: mission.description,
    category: mission.category,
    missionType: mission.missionType,
    difficulty: mission.difficulty,
    status: effectiveStatus,
    department: mission.department
      ? {
          slug: mission.department.slug,
          name: mission.department.name,
          accentColor: mission.department.accentColor,
        }
      : null,
    districtId: mission.districtId,
    buildingId: mission.buildingId,
    xpReward: mission.xpReward,
    ccReward: mission.ccReward,
    requiredContribution: mission.requiredContribution,
    currentContribution: mission.currentContribution,
    remainingContribution: Math.max(0, mission.requiredContribution - mission.currentContribution),
    progressPercent,
    maxParticipants: mission.maxParticipants,
    participantCount: activeOrCompletedParticipants.length,
    requiresReview: mission.requiresReview,
    completionCondition: mission.completionCondition,
    startsAt: mission.startsAt.toISOString(),
    expiresAt: mission.expiresAt ? mission.expiresAt.toISOString() : null,
    completedAt: mission.completedAt ? mission.completedAt.toISOString() : null,
    objectives: mission.objectives.map((o) => ({
      id: o.id,
      sortOrder: o.sortOrder,
      title: o.title,
      description: o.description,
      objectiveType: o.objectiveType,
      targetCount: o.targetCount,
    })),
    participants: activeOrCompletedParticipants.map((p) => ({
      citizenId: p.citizen.citizenId,
      username: p.citizen.username,
      displayName: p.citizen.displayName,
      suitColor: p.citizen.suitColor,
      department: p.citizen.department.slug,
      status: p.status,
      contributedAmount: p.contributedAmount,
      acceptedAt: p.acceptedAt.toISOString(),
      completedAt: p.completedAt ? p.completedAt.toISOString() : null,
    })),
    myParticipation: myParticipation
      ? {
          id: myParticipation.id,
          status: myParticipation.status,
          completedObjectiveIds: myParticipation.completedObjectiveIds,
          contributedAmount: myParticipation.contributedAmount,
          acceptedAt: myParticipation.acceptedAt.toISOString(),
          completedAt: myParticipation.completedAt ? myParticipation.completedAt.toISOString() : null,
        }
      : null,
    recentSubmissions: mission.submissions.map((s) => ({
      id: s.id,
      citizenId: s.citizen.citizenId,
      displayName: s.citizen.displayName,
      summary: s.summary,
      contributedAmount: s.contributedAmount,
      status: s.status,
      reviewNote: s.reviewNote,
      createdAt: s.createdAt.toISOString(),
    })),
  };
}

async function resolveMissionIdentifier(idOrCode: string, tx?: Prisma.TransactionClient) {
  const client = tx ?? prisma;
  const trimmed = idOrCode.trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
  return client.mission.findFirst({
    where: isUuid ? { id: trimmed } : { missionCode: trimmed.toUpperCase() },
    include: MISSION_INCLUDE,
  });
}

async function syncExpiredMissions() {
  const now = new Date();
  await prisma.mission.updateMany({
    where: {
      status: { in: ['AVAILABLE', 'ACTIVE', 'UPCOMING'] },
      expiresAt: { lte: now },
    },
    data: { status: 'EXPIRED' },
  });
  await prisma.mission.updateMany({
    where: {
      status: 'UPCOMING',
      startsAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    data: { status: 'AVAILABLE' },
  });
}

export const missionsService = {
  async listMissions(
    query: z.infer<typeof listMissionsQuerySchema>,
    viewerCitizenInternalId?: string | null
  ) {
    await syncExpiredMissions();

    const where: Prisma.MissionWhereInput = { archivedAt: null };

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
        { missionCode: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.category !== 'ALL') where.category = query.category;
    if (query.difficulty !== 'ALL') where.difficulty = query.difficulty;
    if (query.districtId !== 'ALL') where.districtId = query.districtId;
    if (query.missionType !== 'ALL') where.missionType = query.missionType;

    if (query.department === 'OPEN') {
      where.departmentId = null;
    } else if (query.department !== 'ALL') {
      where.department = { slug: query.department };
    }

    if (query.status === 'EXPIRING') {
      const soon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      where.status = { in: ['AVAILABLE', 'ACTIVE'] };
      where.expiresAt = { not: null, lte: soon, gt: new Date() };
    } else if (query.status !== 'ALL') {
      where.status = query.status;
    }

    let orderBy: Prisma.MissionOrderByWithRelationInput[];
    switch (query.sort) {
      case 'rewards':
        orderBy = [{ xpReward: 'desc' }, { ccReward: 'desc' }];
        break;
      case 'expiring':
        orderBy = [{ expiresAt: 'asc' }, { createdAt: 'desc' }];
        break;
      case 'newest':
      default:
        orderBy = [{ createdAt: 'desc' }];
        break;
    }

    const [total, rows] = await Promise.all([
      prisma.mission.count({ where }),
      prisma.mission.findMany({
        where,
        include: MISSION_INCLUDE,
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return {
      missions: rows.map((m) => toMissionDTO(m, viewerCitizenInternalId)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getMissionById(idOrCode: string, viewerCitizenInternalId?: string | null) {
    await syncExpiredMissions();
    const mission = await resolveMissionIdentifier(idOrCode);
    if (!mission || mission.archivedAt) {
      throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
    }
    return toMissionDTO(mission, viewerCitizenInternalId);
  },

  async getMyMissions(citizenInternalId: string) {
    await syncExpiredMissions();
    const participations = await prisma.missionParticipation.findMany({
      where: { citizenId: citizenInternalId },
      include: {
        mission: {
          include: MISSION_INCLUDE,
        },
      },
      orderBy: { acceptedAt: 'desc' },
    });

    const items = participations
      .filter((p) => !p.mission.archivedAt)
      .map((p) => toMissionDTO(p.mission, citizenInternalId));

    const stats = {
      activeCount: participations.filter((p) => p.status === 'ACTIVE').length,
      completedCount: participations.filter((p) => p.status === 'COMPLETED').length,
      abandonedCount: participations.filter((p) => p.status === 'ABANDONED').length,
      totalCollaborativePoints: participations.reduce((acc, p) => acc + p.contributedAmount, 0),
    };

    return { missions: items, stats };
  },

  async acceptMission(idOrCode: string, citizenInternalId: string) {
    await syncExpiredMissions();

    const updatedMission = await prisma.$transaction(async (tx) => {
      const citizen = await tx.citizen.findUnique({
        where: { id: citizenInternalId },
        include: { department: true },
      });
      if (!citizen) {
        throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
      }
      if (citizen.status === 'SUSPENDED' || citizen.missionSuspended) {
        throw new ForbiddenError(
          'Your mission participation privileges are currently suspended',
          'MISSION_SUSPENDED'
        );
      }

      const mission = await resolveMissionIdentifier(idOrCode, tx);
      if (!mission || mission.archivedAt) {
        throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
      }

      const effectiveStatus = computeEffectiveStatus(mission);
      if (effectiveStatus !== 'AVAILABLE' && effectiveStatus !== 'ACTIVE') {
        throw new BadRequestError(
          `Mission cannot be accepted while status is ${effectiveStatus}`,
          'MISSION_UNAVAILABLE'
        );
      }

      if (mission.departmentId && mission.departmentId !== citizen.departmentId) {
        throw new ForbiddenError(
          `This mission requires ${mission.department?.name ?? 'assigned department'} affiliation`,
          'DEPARTMENT_MISMATCH'
        );
      }

      const existingPart = await tx.missionParticipation.findUnique({
        where: {
          missionId_citizenId: {
            missionId: mission.id,
            citizenId: citizen.id,
          },
        },
      });

      if (existingPart && (existingPart.status === 'ACTIVE' || existingPart.status === 'COMPLETED')) {
        throw new ConflictError(
          existingPart.status === 'COMPLETED'
            ? 'You have already completed this mission'
            : 'You have already accepted this mission',
          'ALREADY_PARTICIPATING'
        );
      }

      if (existingPart && existingPart.status === 'SUSPENDED') {
        throw new ForbiddenError('Participation on this mission was suspended', 'MISSION_SUSPENDED');
      }

      const activeSeats = mission.participations.filter(
        (p) => p.status === 'ACTIVE' || p.status === 'COMPLETED'
      ).length;
      if (mission.maxParticipants !== null && activeSeats >= mission.maxParticipants) {
        throw new ConflictError(
          'This mission has reached its maximum participant capacity',
          'MISSION_FULL'
        );
      }

      const hasAutoRecruitment = mission.objectives.some((o) =>
        o.objectiveType.startsWith('RECRUITMENT_')
      );
      const initialAutoCompleted = hasAutoRecruitment
        ? evaluateRecruitmentObjectivesFromMetrics(
            mission.objectives,
            await getCitizenRecruitmentMetrics(tx, citizen.id)
          )
        : [];

      if (existingPart) {
        await tx.missionParticipation.update({
          where: { id: existingPart.id },
          data: {
            status: 'ACTIVE',
            completedObjectiveIds: initialAutoCompleted,
            abandonedAt: null,
            acceptedAt: new Date(),
          },
        });
      } else {
        await tx.missionParticipation.create({
          data: {
            missionId: mission.id,
            citizenId: citizen.id,
            status: 'ACTIVE',
            completedObjectiveIds: initialAutoCompleted,
          },
        });
      }

      if (mission.status === 'AVAILABLE') {
        await tx.mission.update({
          where: { id: mission.id },
          data: { status: 'ACTIVE' },
        });
      }

      await activityService.recordEvent(tx, {
        eventType: 'MISSION_ACCEPTED',
        citizenId: citizen.id,
        missionId: mission.id,
        departmentId: mission.departmentId ?? citizen.departmentId,
        districtId: mission.districtId,
        title: `${citizen.displayName} accepted ${mission.missionCode}: ${mission.title}`,
        description: `Deployed to ${mission.districtId} District (${mission.difficulty} ${mission.missionType}).`,
      });

      const refreshed = await resolveMissionIdentifier(mission.id, tx);
      return refreshed!;
    });

    return toMissionDTO(updatedMission, citizenInternalId);
  },

  async abandonMission(idOrCode: string, citizenInternalId: string) {
    const updatedMission = await prisma.$transaction(async (tx) => {
      const mission = await resolveMissionIdentifier(idOrCode, tx);
      if (!mission || mission.archivedAt) {
        throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
      }

      const participation = await tx.missionParticipation.findUnique({
        where: {
          missionId_citizenId: {
            missionId: mission.id,
            citizenId: citizenInternalId,
          },
        },
      });

      if (!participation || participation.status !== 'ACTIVE') {
        throw new BadRequestError(
          'You do not have an active participation in this mission',
          'NOT_PARTICIPATING'
        );
      }

      await tx.missionParticipation.update({
        where: { id: participation.id },
        data: {
          status: 'ABANDONED',
          abandonedAt: new Date(),
        },
      });

      return (await resolveMissionIdentifier(mission.id, tx))!;
    });

    return toMissionDTO(updatedMission, citizenInternalId);
  },

  async toggleObjectiveProgress(
    idOrCode: string,
    citizenInternalId: string,
    objectiveId: string,
    completed: boolean
  ) {
    const updatedMission = await prisma.$transaction(async (tx) => {
      const mission = await resolveMissionIdentifier(idOrCode, tx);
      if (!mission || mission.archivedAt) {
        throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
      }

      const targetObjective = mission.objectives.find((o) => o.id === objectiveId);
      if (!targetObjective) {
        throw new BadRequestError('Objective does not belong to this mission', 'INVALID_OBJECTIVE');
      }
      if (targetObjective.objectiveType.startsWith('RECRUITMENT_')) {
        throw new BadRequestError(
          'Recruitment mission objectives update automatically from verified referrals',
          'AUTO_TRACKED_OBJECTIVE'
        );
      }

      const participation = await tx.missionParticipation.findUnique({
        where: {
          missionId_citizenId: {
            missionId: mission.id,
            citizenId: citizenInternalId,
          },
        },
      });

      if (!participation || participation.status !== 'ACTIVE') {
        throw new BadRequestError('Accept the mission before logging objective progress', 'NOT_PARTICIPATING');
      }

      const nextSet = new Set(participation.completedObjectiveIds);
      if (completed) {
        nextSet.add(objectiveId);
      } else {
        nextSet.delete(objectiveId);
      }

      await tx.missionParticipation.update({
        where: { id: participation.id },
        data: {
          completedObjectiveIds: Array.from(nextSet),
        },
      });

      return (await resolveMissionIdentifier(mission.id, tx))!;
    });

    return toMissionDTO(updatedMission, citizenInternalId);
  },

  async submitMission(
    idOrCode: string,
    citizenInternalId: string,
    input: z.infer<typeof submitMissionSchema>
  ) {
    await syncExpiredMissions();

    let citizenPublicId = '';
    const result = await prisma.$transaction(async (tx) => {
      const citizen = await tx.citizen.findUnique({
        where: { id: citizenInternalId },
      });
      if (!citizen) {
        throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
      }
      citizenPublicId = citizen.citizenId;
      if (citizen.status === 'SUSPENDED' || citizen.missionSuspended) {
        throw new ForbiddenError(
          'Your mission participation privileges are currently suspended',
          'MISSION_SUSPENDED'
        );
      }

      const mission = await resolveMissionIdentifier(idOrCode, tx);
      if (!mission || mission.archivedAt) {
        throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
      }

      const effectiveStatus = computeEffectiveStatus(mission);
      if (effectiveStatus === 'EXPIRED' || effectiveStatus === 'CANCELLED') {
        throw new BadRequestError(`Mission is ${effectiveStatus} and no longer accepts submissions`, 'MISSION_CLOSED');
      }
      if (effectiveStatus === 'COMPLETED' && mission.missionType === 'COLLABORATIVE') {
        throw new ConflictError('Collaborative mission target has already been fulfilled', 'MISSION_ALREADY_COMPLETED');
      }

      const participation = await tx.missionParticipation.findUnique({
        where: {
          missionId_citizenId: {
            missionId: mission.id,
            citizenId: citizen.id,
          },
        },
      });

      if (!participation || participation.status !== 'ACTIVE') {
        throw new BadRequestError(
          'You must hold an active participation to submit mission completion',
          'NOT_PARTICIPATING'
        );
      }

      // Re-evaluate automatic recruitment objectives server-side before submission validation
      const hasAutoRecruitment = mission.objectives.some((o) =>
        o.objectiveType.startsWith('RECRUITMENT_')
      );
      let effectiveCompletedIds = participation.completedObjectiveIds;
      if (hasAutoRecruitment) {
        const metrics = await getCitizenRecruitmentMetrics(tx, citizen.id);
        const autoIds = evaluateRecruitmentObjectivesFromMetrics(mission.objectives, metrics);
        const manualIds = participation.completedObjectiveIds.filter((id) => {
          const obj = mission.objectives.find((o) => o.id === id);
          return obj ? !obj.objectiveType.startsWith('RECRUITMENT_') : false;
        });
        effectiveCompletedIds = Array.from(new Set([...manualIds, ...autoIds]));
        await tx.missionParticipation.update({
          where: { id: participation.id },
          data: { completedObjectiveIds: effectiveCompletedIds },
        });
      }

      // Enforce objective completion server-side
      const missingObjectives = mission.objectives.filter(
        (o) => !effectiveCompletedIds.includes(o.id)
      );
      if (missingObjectives.length > 0) {
        throw new BadRequestError(
          `Complete all ${mission.objectives.length} mission objectives before submitting (${missingObjectives.length} remaining)`,
          'OBJECTIVES_INCOMPLETE'
        );
      }

      if (mission.missionType === 'INDIVIDUAL') {
        if (mission.requiresReview) {
          const existingPending = await tx.missionSubmission.findFirst({
            where: {
              participationId: participation.id,
              status: 'PENDING',
            },
          });
          if (existingPending) {
            throw new ConflictError(
              'You already have a pending submission awaiting admin review',
              'SUBMISSION_PENDING'
            );
          }

          await tx.missionSubmission.create({
            data: {
              missionId: mission.id,
              participationId: participation.id,
              citizenId: citizen.id,
              summary: input.summary,
              evidenceNotes: input.evidenceNotes ?? null,
              contributedAmount: MISSION_DIFFICULTY_CONTRIBUTION_POINTS[mission.difficulty],
              status: 'PENDING',
            },
          });

          const hydrated = (await resolveMissionIdentifier(mission.id, tx))!;
          return {
            mission: toMissionDTO(hydrated, citizen.id),
            outcome: 'PENDING_REVIEW' as const,
            rewardsGranted: { xp: 0, cc: 0 },
            unlockedAchievements: [],
          };
        }

        // Immediate verified completion for individual mission
        const contributionPoints = MISSION_DIFFICULTY_CONTRIBUTION_POINTS[mission.difficulty];
        const submission = await tx.missionSubmission.create({
          data: {
            missionId: mission.id,
            participationId: participation.id,
            citizenId: citizen.id,
            summary: input.summary,
            evidenceNotes: input.evidenceNotes ?? null,
            contributedAmount: contributionPoints,
            status: 'APPROVED',
            reviewedAt: new Date(),
          },
        });

        const completionOutcome = await finalizeIndividualCompletion(tx, {
          mission,
          participationId: participation.id,
          citizen,
          submissionId: submission.id,
          contributionPoints,
          summary: input.summary,
        });

        const hydrated = (await resolveMissionIdentifier(mission.id, tx))!;
        return {
          mission: toMissionDTO(hydrated, citizen.id),
          outcome: 'COMPLETED' as const,
          ...completionOutcome,
        };
      }

      // COLLABORATIVE MISSION: Server computes validated work batch
      const remaining = Math.max(0, mission.requiredContribution - mission.currentContribution);
      if (remaining === 0) {
        throw new ConflictError('Collaborative mission target already reached', 'MISSION_ALREADY_COMPLETED');
      }

      const defaultBatch = Math.max(250, Math.min(1000, Math.ceil(mission.requiredContribution * 0.1)));
      const batchAmount = Math.min(remaining, defaultBatch);

      const submission = await tx.missionSubmission.create({
        data: {
          missionId: mission.id,
          participationId: participation.id,
          citizenId: citizen.id,
          summary: input.summary,
          evidenceNotes: input.evidenceNotes ?? null,
          contributedAmount: batchAmount,
          status: 'APPROVED',
          reviewedAt: new Date(),
        },
      });

      const contributionDeptId = mission.departmentId ?? citizen.departmentId;
      const contribution = await tx.contribution.create({
        data: {
          citizenId: citizen.id,
          userId: citizen.userId,
          departmentId: contributionDeptId,
          districtId: mission.districtId,
          buildingId: mission.buildingId,
          contributionType: CATEGORY_TO_CONTRIBUTION_TYPE[mission.category],
          sourceType: 'MISSION',
          missionId: mission.id,
          amount: batchAmount,
          description: `${mission.missionCode}: ${input.summary}`,
          verificationStatus: 'VERIFIED',
        },
      });

      await tx.missionParticipation.update({
        where: { id: participation.id },
        data: {
          contributedAmount: { increment: batchAmount },
        },
      });

      const nextCurrent = mission.currentContribution + batchAmount;
      const reachedTarget = nextCurrent >= mission.requiredContribution;

      await tx.mission.update({
        where: { id: mission.id },
        data: {
          currentContribution: nextCurrent,
          status: reachedTarget ? 'COMPLETED' : 'ACTIVE',
          completedAt: reachedTarget ? new Date() : null,
        },
      });

      await tx.citizen.update({
        where: { id: citizen.id },
        data: {
          totalContribution: { increment: batchAmount },
          currentActivity: `Contributed to ${mission.missionCode}: ${mission.title}`,
        },
      });

      // Grant immediate batch progress reward (idempotent by submission ID)
      const batchReward = await rewardService.grantRewards(tx, {
        citizenId: citizen.id,
        xpDelta: 40,
        ccDelta: 20,
        reason: `Collaborative work batch on ${mission.missionCode}`,
        idempotencyKeyBase: `mission-collab-batch:${submission.id}`,
        missionId: mission.id,
        contributionId: contribution.id,
      });

      let totalXpForCaller = batchReward.xpGranted;
      let totalCcForCaller = batchReward.ccDelta;
      const unlockedForCaller: Array<{ id: string; name: string }> = [];

      if (reachedTarget) {
        const allParticipants = await tx.missionParticipation.findMany({
          where: { missionId: mission.id, status: 'ACTIVE' },
          include: { citizen: true },
        });

        for (const p of allParticipants) {
          await tx.missionParticipation.update({
            where: { id: p.id },
            data: { status: 'COMPLETED', completedAt: new Date() },
          });
          await tx.citizen.update({
            where: { id: p.citizenId },
            data: { missionsCompleted: { increment: 1 } },
          });

          const finalReward = await rewardService.grantRewards(tx, {
            citizenId: p.citizenId,
            xpDelta: mission.xpReward,
            ccDelta: mission.ccReward,
            reason: `Collaborative mission completion: ${mission.missionCode} (${mission.title})`,
            idempotencyKeyBase: `mission-collab-complete:${mission.id}:citizen:${p.citizenId}`,
            missionId: mission.id,
          });

          const unlocked = await achievementService.evaluateAndUnlockForCitizen(tx, p.citizenId);
          if (p.citizenId === citizen.id) {
            totalXpForCaller += finalReward.xpGranted;
            totalCcForCaller += finalReward.ccDelta;
            unlockedForCaller.push(...unlocked.map((a) => ({ id: a.id, name: a.name })));
          }
        }

        await activityService.recordEvent(tx, {
          eventType: 'MISSION_COMPLETED',
          citizenId: citizen.id,
          missionId: mission.id,
          departmentId: contributionDeptId,
          districtId: mission.districtId,
          title: `Collaborative mission ${mission.missionCode} completed!`,
          description: `${allParticipants.length} citizens collectively delivered ${nextCurrent.toLocaleString()} points for "${mission.title}".`,
          metadata: {
            participants: allParticipants.length,
            totalContributed: nextCurrent,
          },
        });
      } else {
        const unlocked = await achievementService.evaluateAndUnlockForCitizen(tx, citizen.id);
        unlockedForCaller.push(...unlocked.map((a) => ({ id: a.id, name: a.name })));
      }

      await civilizationService.recalculateProgress(tx);

      const hydrated = (await resolveMissionIdentifier(mission.id, tx))!;
      return {
        mission: toMissionDTO(hydrated, citizen.id),
        outcome: reachedTarget ? ('COMPLETED' as const) : ('PROGRESS_LOGGED' as const),
        rewardsGranted: { xp: totalXpForCaller, cc: totalCcForCaller },
        unlockedAchievements: unlockedForCaller,
      };
    });

    if (result.outcome === 'COMPLETED') {
      sseManager.broadcast({
        event: 'mission_update',
        data: {
          missionId: result.mission.id,
          missionCode: result.mission.missionCode,
          title: result.mission.title,
          citizenId: citizenPublicId,
        },
      });
    }

    return result;
  },

  async createMissionAsAdmin(
    adminUserId: string,
    input: z.infer<typeof adminCreateMissionSchema>
  ) {
    const rule = MISSION_REWARD_RULES[input.difficulty];
    const xpReward = input.xpReward ?? rule.xp;
    const ccReward = input.ccReward ?? rule.cc;

    const created = await prisma.$transaction(async (tx) => {
      let departmentId: string | null = null;
      if (input.departmentSlug) {
        const dept = await tx.department.findUnique({ where: { slug: input.departmentSlug } });
        if (!dept) {
          throw new BadRequestError(`Unknown department: ${input.departmentSlug}`, 'INVALID_DEPARTMENT');
        }
        departmentId = dept.id;
      }

      const seq = await tx.missionSequence.upsert({
        where: { id: 1 },
        update: { lastValue: { increment: 1 } },
        create: { id: 1, lastValue: 1 },
      });

      const missionCode = `MSN-${String(seq.lastValue).padStart(4, '0')}`;
      const requiredContribution =
        input.missionType === 'COLLABORATIVE'
          ? Math.max(500, input.requiredContribution || 5000)
          : input.requiredContribution;

      const mission = await tx.mission.create({
        data: {
          missionCode,
          title: input.title,
          description: input.description,
          category: input.category,
          missionType: input.missionType,
          difficulty: input.difficulty,
          status: input.status,
          departmentId,
          districtId: input.districtId,
          buildingId: input.buildingId ?? null,
          xpReward,
          ccReward,
          requiredContribution,
          maxParticipants: input.maxParticipants ?? null,
          requiresReview: input.requiresReview,
          startsAt: input.startsAt ? new Date(input.startsAt) : new Date(),
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          createdByUserId: adminUserId,
          objectives: {
            create: input.objectives.map((obj, idx) => ({
              sortOrder: idx + 1,
              title: obj.title,
              description: obj.description ?? null,
            })),
          },
        },
        include: MISSION_INCLUDE,
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'MISSION_CREATED',
          targetType: 'Mission',
          targetId: mission.id,
          details: { missionCode, title: mission.title, difficulty: mission.difficulty },
        },
      });

      return mission;
    });

    return toMissionDTO(created, null);
  },

  async updateMissionAsAdmin(
    adminUserId: string,
    idOrCode: string,
    input: z.infer<typeof adminUpdateMissionSchema>
  ) {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await resolveMissionIdentifier(idOrCode, tx);
      if (!existing) {
        throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
      }

      const data: Prisma.MissionUpdateInput = {};
      if (input.title !== undefined) data.title = input.title;
      if (input.description !== undefined) data.description = input.description;
      if (input.difficulty !== undefined) data.difficulty = input.difficulty;
      if (input.status !== undefined) data.status = input.status;
      if (input.xpReward !== undefined) data.xpReward = input.xpReward;
      if (input.ccReward !== undefined) data.ccReward = input.ccReward;
      if (input.requiredContribution !== undefined) {
        data.requiredContribution = input.requiredContribution;
      }
      if (input.maxParticipants !== undefined) data.maxParticipants = input.maxParticipants;
      if (input.requiresReview !== undefined) data.requiresReview = input.requiresReview;
      if (input.expiresAt !== undefined) {
        data.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
      }

      const next = await tx.mission.update({
        where: { id: existing.id },
        data,
        include: MISSION_INCLUDE,
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'MISSION_UPDATED',
          targetType: 'Mission',
          targetId: existing.id,
          details: { changes: input },
        },
      });

      return next;
    });

    return toMissionDTO(updated, null);
  },

  async reviewSubmissionAsAdmin(
    adminUserId: string,
    idOrCode: string,
    input: z.infer<typeof adminReviewSubmissionSchema>
  ) {
    let approvedCitizenPublicId = '';
    const result = await prisma.$transaction(async (tx) => {
      const mission = await resolveMissionIdentifier(idOrCode, tx);
      if (!mission) {
        throw new NotFoundError(`Mission "${idOrCode}" not found`, 'MISSION_NOT_FOUND');
      }

      const submission = await tx.missionSubmission.findUnique({
        where: { id: input.submissionId },
        include: {
          citizen: true,
        },
      });

      if (!submission || submission.missionId !== mission.id) {
        throw new NotFoundError('Mission submission not found', 'SUBMISSION_NOT_FOUND');
      }

      if (submission.citizen.userId === adminUserId) {
        throw new ForbiddenError(
          'Administrators cannot review or approve their own mission submissions',
          'SELF_REVIEW_FORBIDDEN'
        );
      }

      if (submission.status !== 'PENDING') {
        throw new ConflictError(
          `Submission has already been reviewed (${submission.status})`,
          'SUBMISSION_ALREADY_REVIEWED'
        );
      }

      await tx.missionSubmission.update({
        where: { id: submission.id },
        data: {
          status: input.decision,
          reviewedByUserId: adminUserId,
          reviewNote: input.reviewNote ?? null,
          reviewedAt: new Date(),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: `MISSION_SUBMISSION_${input.decision}`,
          targetType: 'MissionSubmission',
          targetId: submission.id,
          details: { missionCode: mission.missionCode, citizenId: submission.citizen.citizenId },
        },
      });

      if (input.decision === 'REJECTED') {
        const refreshed = (await resolveMissionIdentifier(mission.id, tx))!;
        return { mission: toMissionDTO(refreshed, null), decision: 'REJECTED' as const };
      }

      const contributionPoints = MISSION_DIFFICULTY_CONTRIBUTION_POINTS[mission.difficulty];
      approvedCitizenPublicId = submission.citizen.citizenId;
      await finalizeIndividualCompletion(tx, {
        mission,
        participationId: submission.participationId,
        citizen: submission.citizen,
        submissionId: submission.id,
        contributionPoints,
        summary: submission.summary,
        reviewedByUserId: adminUserId,
      });

      await civilizationService.recalculateProgress(tx);
      const refreshed = (await resolveMissionIdentifier(mission.id, tx))!;
      return { mission: toMissionDTO(refreshed, null), decision: 'APPROVED' as const };
    });

    if (result.decision === 'APPROVED') {
      sseManager.broadcast({
        event: 'mission_update',
        data: {
          missionId: result.mission.id,
          missionCode: result.mission.missionCode,
          title: result.mission.title,
          citizenId: approvedCitizenPublicId,
        },
      });
    }

    return result;
  },
};

async function finalizeIndividualCompletion(
  tx: Prisma.TransactionClient,
  params: {
    mission: MissionWithRelations;
    participationId: string;
    citizen: {
      id: string;
      userId: string;
      citizenId: string;
      displayName: string;
      departmentId: string;
    };
    submissionId: string;
    contributionPoints: number;
    summary: string;
    reviewedByUserId?: string;
  }
) {
  const { mission, citizen } = params;
  const contributionDeptId = mission.departmentId ?? citizen.departmentId;

  await tx.missionParticipation.update({
    where: { id: params.participationId },
    data: {
      status: 'COMPLETED',
      completedAt: new Date(),
      contributedAmount: { increment: params.contributionPoints },
    },
  });

  const contribution = await tx.contribution.create({
    data: {
      citizenId: citizen.id,
      userId: citizen.userId,
      departmentId: contributionDeptId,
      districtId: mission.districtId,
      buildingId: mission.buildingId,
      contributionType: CATEGORY_TO_CONTRIBUTION_TYPE[mission.category],
      sourceType: 'MISSION',
      missionId: mission.id,
      amount: params.contributionPoints,
      description: `${mission.missionCode}: ${params.summary}`,
      verificationStatus: 'VERIFIED',
    },
  });

  await tx.citizen.update({
    where: { id: citizen.id },
    data: {
      missionsCompleted: { increment: 1 },
      totalContribution: { increment: params.contributionPoints },
      ...(mission.category === 'EXPLORATION' ? { evaSessions: { increment: 1 } } : {}),
      ...(mission.category === 'RESEARCH' ? { discoveryCount: { increment: 1 } } : {}),
      currentActivity: `Completed ${mission.missionCode}: ${mission.title}`,
    },
  });

  const rewardOutcome = await rewardService.grantRewards(tx, {
    citizenId: citizen.id,
    xpDelta: mission.xpReward,
    ccDelta: mission.ccReward,
    reason: `Completed mission ${mission.missionCode}: ${mission.title}`,
    idempotencyKeyBase: `mission-complete:${mission.id}:citizen:${citizen.id}`,
    missionId: mission.id,
    contributionId: contribution.id,
    createdByUserId: params.reviewedByUserId ?? null,
  });

  const unlocked = await achievementService.evaluateAndUnlockForCitizen(tx, citizen.id);

  await activityService.recordEvent(tx, {
    eventType: 'MISSION_COMPLETED',
    citizenId: citizen.id,
    missionId: mission.id,
    departmentId: contributionDeptId,
    districtId: mission.districtId,
    title: `${citizen.displayName} completed ${mission.missionCode}: ${mission.title}`,
    description: `Earned +${rewardOutcome.xpGranted} XP and +${rewardOutcome.ccDelta} CC in ${mission.districtId} District.`,
    metadata: {
      xpGranted: rewardOutcome.xpGranted,
      ccGranted: rewardOutcome.ccDelta,
      contributionPoints: params.contributionPoints,
    },
  });

  await civilizationService.recalculateProgress(tx);

  return {
    rewardsGranted: { xp: rewardOutcome.xpGranted, cc: rewardOutcome.ccDelta },
    unlockedAchievements: unlocked.map((a) => ({ id: a.id, name: a.name })),
  };
}
