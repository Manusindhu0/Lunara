import { ContributionType, Prisma, ProjectStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import {
  CANONICAL_BUILDING_IDS,
  DEPARTMENT_IDS,
  DISTRICT_IDS,
} from '../../utils/citizenPlacement';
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

export const CONTRIBUTION_POINTS_PER_CC = 10;

export const contributeProjectSchema = z
  .object({
    ccSpend: z.coerce
      .number()
      .int('Colony Credits investment must be a whole number')
      .min(10, 'Minimum project contribution is 10 CC')
      .max(250, 'Maximum single contribution batch is 250 CC'),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const adminCreateProjectSchema = z
  .object({
    title: z.string().trim().min(4).max(120),
    description: z.string().trim().min(12).max(1500),
    districtId: z.enum(DISTRICT_IDS),
    buildingId: z.enum(CANONICAL_BUILDING_IDS).nullable().optional(),
    departmentSlug: z.enum(DEPARTMENT_IDS),
    contributionType: z
      .enum([
        'INFRASTRUCTURE',
        'RESEARCH',
        'EXPLORATION',
        'ENERGY',
        'AGRICULTURE',
        'SECURITY',
        'COMMUNICATIONS',
        'COMMUNITY',
      ])
      .default('INFRASTRUCTURE'),
    status: z.enum(['UPCOMING', 'ACTIVE', 'PAUSED']).default('ACTIVE'),
    requiredContribution: z.coerce.number().int().min(500).max(500000),
    xpRewardPool: z.coerce.number().int().min(50).max(5000).default(350),
    ccRewardPool: z.coerce.number().int().min(25).max(5000).default(200),
    developmentBoost: z.coerce.number().int().min(1).max(5).default(2),
    visualStateLabel: z.string().trim().min(3).max(80).default('Construction Phase Active'),
  })
  .strict();

export const adminUpdateProjectSchema = z
  .object({
    title: z.string().trim().min(4).max(120).optional(),
    description: z.string().trim().min(12).max(1500).optional(),
    status: z.enum(['UPCOMING', 'ACTIVE', 'COMPLETED', 'PAUSED', 'CANCELLED']).optional(),
    requiredContribution: z.coerce.number().int().min(500).max(500000).optional(),
    visualStateLabel: z.string().trim().min(3).max(80).optional(),
  })
  .strict();

const PROJECT_INCLUDE = {
  department: {
    select: {
      id: true,
      slug: true,
      name: true,
      accentColor: true,
    },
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
    orderBy: { totalContributed: 'desc' as const },
  },
} as const;

type ProjectWithRelations = Prisma.ColonyProjectGetPayload<{ include: typeof PROJECT_INCLUDE }>;

export function toProjectDTO(project: ProjectWithRelations, viewerCitizenInternalId?: string | null) {
  const remaining = Math.max(0, project.requiredContribution - project.currentContribution);
  const progressPercent =
    project.requiredContribution > 0
      ? Math.min(100, Math.round((project.currentContribution / project.requiredContribution) * 100))
      : 100;
  const myParticipation = viewerCitizenInternalId
    ? project.participations.find((p) => p.citizenId === viewerCitizenInternalId) ?? null
    : null;

  return {
    id: project.id,
    projectCode: project.projectCode,
    title: project.title,
    description: project.description,
    districtId: project.districtId,
    buildingId: project.buildingId,
    department: {
      slug: project.department.slug,
      name: project.department.name,
      accentColor: project.department.accentColor,
    },
    contributionType: project.contributionType,
    status: project.status,
    requiredContribution: project.requiredContribution,
    currentContribution: project.currentContribution,
    remainingContribution: remaining,
    progressPercent,
    xpRewardPool: project.xpRewardPool,
    ccRewardPool: project.ccRewardPool,
    developmentBoost: project.developmentBoost,
    visualStateLabel: project.visualStateLabel,
    participantCount: project.participations.length,
    participants: project.participations.map((p) => ({
      citizenId: p.citizen.citizenId,
      username: p.citizen.username,
      displayName: p.citizen.displayName,
      suitColor: p.citizen.suitColor,
      department: p.citizen.department.slug,
      totalContributed: p.totalContributed,
      rewardGranted: p.rewardGranted,
      joinedAt: p.joinedAt.toISOString(),
    })),
    myParticipation: myParticipation
      ? {
          totalContributed: myParticipation.totalContributed,
          rewardGranted: myParticipation.rewardGranted,
        }
      : null,
    completedAt: project.completedAt ? project.completedAt.toISOString() : null,
    createdAt: project.createdAt.toISOString(),
  };
}

async function resolveProjectIdentifier(idOrCode: string, tx?: Prisma.TransactionClient) {
  const client = tx ?? prisma;
  const trimmed = idOrCode.trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
  return client.colonyProject.findFirst({
    where: isUuid ? { id: trimmed } : { projectCode: trimmed.toUpperCase() },
    include: PROJECT_INCLUDE,
  });
}

export const projectsService = {
  async listProjects(
    options: { districtId?: string; department?: string; status?: string },
    viewerCitizenInternalId?: string | null
  ) {
    const where: Prisma.ColonyProjectWhereInput = { archivedAt: null };
    if (options.districtId && options.districtId !== 'ALL') {
      where.districtId = options.districtId.toUpperCase();
    }
    if (options.department && options.department !== 'ALL') {
      where.department = { slug: options.department.toUpperCase() };
    }
    if (options.status && options.status !== 'ALL') {
      where.status = options.status.toUpperCase() as ProjectStatus;
    }

    const rows = await prisma.colonyProject.findMany({
      where,
      include: PROJECT_INCLUDE,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });

    return {
      projects: rows.map((p) => toProjectDTO(p, viewerCitizenInternalId)),
    };
  },

  async getProjectById(idOrCode: string, viewerCitizenInternalId?: string | null) {
    const project = await resolveProjectIdentifier(idOrCode);
    if (!project || project.archivedAt) {
      throw new NotFoundError(`Project "${idOrCode}" not found`, 'PROJECT_NOT_FOUND');
    }
    return toProjectDTO(project, viewerCitizenInternalId);
  },

  async getParticipants(idOrCode: string) {
    const dto = await this.getProjectById(idOrCode);
    return {
      projectCode: dto.projectCode,
      participantCount: dto.participantCount,
      participants: dto.participants,
    };
  },

  async contributeToProject(
    idOrCode: string,
    citizenInternalId: string,
    input: z.infer<typeof contributeProjectSchema>
  ) {
    let crossedMilestones: number[] = [];

    const result = await prisma.$transaction(async (tx) => {
      const citizen = await tx.citizen.findUnique({ where: { id: citizenInternalId } });
      if (!citizen) {
        throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
      }
      if (citizen.status === 'SUSPENDED' || citizen.missionSuspended) {
        throw new ForbiddenError(
          'Your contribution privileges are currently suspended',
          'CONTRIBUTION_SUSPENDED'
        );
      }

      const project = await resolveProjectIdentifier(idOrCode, tx);
      if (!project || project.archivedAt) {
        throw new NotFoundError(`Project "${idOrCode}" not found`, 'PROJECT_NOT_FOUND');
      }

      if (project.status !== 'ACTIVE') {
        throw new ConflictError(
          `Project "${project.projectCode}" is ${project.status} and cannot accept contributions`,
          'PROJECT_NOT_ACTIVE'
        );
      }

      const remaining = Math.max(0, project.requiredContribution - project.currentContribution);
      if (remaining === 0) {
        throw new ConflictError('Project funding target is already fulfilled', 'PROJECT_ALREADY_COMPLETED');
      }

      // Compute effective CC needed so citizen never overpays beyond remaining requirement
      const maxCcNeeded = Math.max(1, Math.ceil(remaining / CONTRIBUTION_POINTS_PER_CC));
      const actualCcSpend = Math.min(input.ccSpend, maxCcNeeded);
      const addedPoints = Math.min(remaining, actualCcSpend * CONTRIBUTION_POINTS_PER_CC);

      if (citizen.colonyCredits < actualCcSpend) {
        throw new BadRequestError(
          `Insufficient Colony Credits: need ${actualCcSpend} CC, available ${citizen.colonyCredits} CC`,
          'INSUFFICIENT_CREDITS'
        );
      }

      const existingPart = await tx.projectParticipation.findUnique({
        where: {
          projectId_citizenId: {
            projectId: project.id,
            citizenId: citizen.id,
          },
        },
      });
      const isFirstTimeOnProject = !existingPart;

      const contribution = await tx.contribution.create({
        data: {
          citizenId: citizen.id,
          userId: citizen.userId,
          departmentId: project.departmentId,
          districtId: project.districtId,
          buildingId: project.buildingId,
          contributionType: project.contributionType,
          sourceType: 'PROJECT',
          projectId: project.id,
          amount: addedPoints,
          description: input.note?.trim()
            ? `${project.projectCode}: ${input.note.trim()}`
            : `Allocated ${actualCcSpend} CC toward ${project.title}`,
          verificationStatus: 'VERIFIED',
        },
      });

      // Deduct CC and award XP (100% server-computed)
      const xpEarned = actualCcSpend * 2;
      const spendOutcome = await rewardService.grantRewards(tx, {
        citizenId: citizen.id,
        xpDelta: xpEarned,
        ccDelta: -actualCcSpend,
        reason: `Contributed to project ${project.projectCode}: ${project.title}`,
        idempotencyKeyBase: `project-contrib:${contribution.id}`,
        projectId: project.id,
        contributionId: contribution.id,
      });

      await tx.projectParticipation.upsert({
        where: {
          projectId_citizenId: {
            projectId: project.id,
            citizenId: citizen.id,
          },
        },
        update: {
          totalContributed: { increment: addedPoints },
        },
        create: {
          projectId: project.id,
          citizenId: citizen.id,
          totalContributed: addedPoints,
        },
      });

      await tx.citizen.update({
        where: { id: citizen.id },
        data: {
          totalContribution: { increment: addedPoints },
          ...(isFirstTimeOnProject ? { structuresContributed: { increment: 1 } } : {}),
          currentActivity: `Expanding ${project.districtId}: ${project.title}`,
        },
      });

      const nextCurrent = project.currentContribution + addedPoints;
      const completedNow = nextCurrent >= project.requiredContribution;
      const prevPct =
        project.requiredContribution > 0
          ? Math.floor((project.currentContribution / project.requiredContribution) * 100)
          : 100;
      const nextPct =
        project.requiredContribution > 0
          ? Math.min(100, Math.floor((nextCurrent / project.requiredContribution) * 100))
          : 100;
      crossedMilestones = [25, 50, 75, 100].filter((m) => prevPct < m && nextPct >= m);

      await tx.colonyProject.update({
        where: { id: project.id },
        data: {
          currentContribution: nextCurrent,
          status: completedNow ? 'COMPLETED' : 'ACTIVE',
          completedAt: completedNow ? new Date() : null,
          visualStateLabel: completedNow
            ? 'Operational Upgrade Complete'
            : `${Math.round((nextCurrent / project.requiredContribution) * 100)}% Constructed`,
        },
      });

      await activityService.recordEvent(tx, {
        eventType: 'PROJECT_CONTRIBUTION',
        citizenId: citizen.id,
        projectId: project.id,
        departmentId: project.departmentId,
        districtId: project.districtId,
        title: `${citizen.displayName} contributed ${addedPoints} pts to ${project.projectCode}`,
        description: `Invested ${actualCcSpend} CC into ${project.title} (+${xpEarned} XP).`,
        metadata: { addedPoints, ccSpent: actualCcSpend, xpEarned },
      });

      for (const milestone of crossedMilestones.filter((m) => m < 100)) {
        await activityService.recordEvent(tx, {
          eventType: 'PROJECT_CONTRIBUTION',
          citizenId: citizen.id,
          projectId: project.id,
          departmentId: project.departmentId,
          districtId: project.districtId,
          title: `${project.projectCode} reached ${milestone}% completion`,
          description: `${project.title} in ${project.districtId} District crossed the ${milestone}% construction milestone.`,
          metadata: { milestone, currentProgress: nextCurrent, targetProgress: project.requiredContribution },
        });
      }

      let completionBonusXp = 0;
      let completionBonusCc = 0;

      if (completedNow) {
        const allContributors = await tx.projectParticipation.findMany({
          where: { projectId: project.id },
        });

        for (const p of allContributors) {
          if (p.rewardGranted) continue;
          const bonus = await rewardService.grantRewards(tx, {
            citizenId: p.citizenId,
            xpDelta: project.xpRewardPool,
            ccDelta: project.ccRewardPool,
            reason: `Completion milestone bonus for ${project.projectCode}: ${project.title}`,
            idempotencyKeyBase: `project-complete:${project.id}:citizen:${p.citizenId}`,
            projectId: project.id,
          });
          await tx.projectParticipation.update({
            where: { id: p.id },
            data: { rewardGranted: true },
          });
          await achievementService.evaluateAndUnlockForCitizen(tx, p.citizenId);
          if (p.citizenId === citizen.id) {
            completionBonusXp = bonus.xpGranted;
            completionBonusCc = bonus.ccDelta;
          }
        }

        await activityService.recordEvent(tx, {
          eventType: 'PROJECT_COMPLETED',
          citizenId: citizen.id,
          projectId: project.id,
          departmentId: project.departmentId,
          districtId: project.districtId,
          title: `Infrastructure Project ${project.projectCode} Completed!`,
          description: `${project.title} in ${project.districtId} District reached 100% completion and expanded colony infrastructure.`,
          metadata: {
            contributors: allContributors.length,
            totalPoints: nextCurrent,
          },
        });
      }

      const unlocked = await achievementService.evaluateAndUnlockForCitizen(tx, citizen.id);
      await civilizationService.recalculateProgress(tx);

      const refreshed = (await resolveProjectIdentifier(project.id, tx))!;
      return {
        project: toProjectDTO(refreshed, citizen.id),
        contributionAmount: addedPoints,
        ccSpent: actualCcSpend,
        xpEarned: spendOutcome.xpGranted + completionBonusXp,
        ccBonus: completionBonusCc,
        completedProject: completedNow,
        unlockedAchievements: unlocked.map((a) => ({ id: a.id, name: a.name })),
      };
    });

    const p = result.project;
    sseManager.broadcast({
      event: 'project_progress',
      data: {
        projectId: p.id,
        projectCode: p.projectCode,
        title: p.title,
        districtId: p.districtId,
        currentProgress: p.currentContribution,
        targetProgress: p.requiredContribution,
        percentage: p.progressPercent,
      },
    });

    for (const milestone of crossedMilestones) {
      sseManager.broadcast({
        event: 'project_milestone',
        data: {
          projectId: p.id,
          projectCode: p.projectCode,
          title: p.title,
          districtId: p.districtId,
          milestone,
          currentProgress: p.currentContribution,
          targetProgress: p.requiredContribution,
          percentage: p.progressPercent,
        },
      });
    }

    return result;
  },

  async createProjectAsAdmin(
    adminUserId: string,
    input: z.infer<typeof adminCreateProjectSchema>
  ) {
    return prisma.$transaction(async (tx) => {
      const dept = await tx.department.findUnique({ where: { slug: input.departmentSlug } });
      if (!dept) {
        throw new BadRequestError(`Unknown department: ${input.departmentSlug}`, 'INVALID_DEPARTMENT');
      }

      const count = await tx.colonyProject.count();
      const projectCode = `PRJ-${input.districtId}-${String(count + 1).padStart(2, '0')}`;

      const created = await tx.colonyProject.create({
        data: {
          projectCode,
          title: input.title,
          description: input.description,
          districtId: input.districtId,
          buildingId: input.buildingId ?? null,
          departmentId: dept.id,
          contributionType: input.contributionType as ContributionType,
          status: input.status,
          requiredContribution: input.requiredContribution,
          xpRewardPool: input.xpRewardPool,
          ccRewardPool: input.ccRewardPool,
          developmentBoost: input.developmentBoost,
          visualStateLabel: input.visualStateLabel,
          createdByUserId: adminUserId,
        },
        include: PROJECT_INCLUDE,
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'PROJECT_CREATED',
          targetType: 'ColonyProject',
          targetId: created.id,
          details: { projectCode, title: created.title, districtId: created.districtId },
        },
      });

      await civilizationService.recalculateProgress(tx);
      return toProjectDTO(created, null);
    });
  },

  async updateProjectAsAdmin(
    adminUserId: string,
    idOrCode: string,
    input: z.infer<typeof adminUpdateProjectSchema>
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await resolveProjectIdentifier(idOrCode, tx);
      if (!existing) {
        throw new NotFoundError(`Project "${idOrCode}" not found`, 'PROJECT_NOT_FOUND');
      }

      const data: Prisma.ColonyProjectUpdateInput = {};
      if (input.title !== undefined) data.title = input.title;
      if (input.description !== undefined) data.description = input.description;
      if (input.status !== undefined) {
        data.status = input.status;
        if (input.status === 'COMPLETED' && !existing.completedAt) {
          data.completedAt = new Date();
        }
      }
      if (input.requiredContribution !== undefined) {
        data.requiredContribution = input.requiredContribution;
      }
      if (input.visualStateLabel !== undefined) data.visualStateLabel = input.visualStateLabel;

      const updated = await tx.colonyProject.update({
        where: { id: existing.id },
        data,
        include: PROJECT_INCLUDE,
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'PROJECT_UPDATED',
          targetType: 'ColonyProject',
          targetId: existing.id,
          details: { changes: input },
        },
      });

      await civilizationService.recalculateProgress(tx);
      return toProjectDTO(updated, null);
    });
  },
};
