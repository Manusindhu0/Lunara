import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { CIVILIZATION_STAGES } from '../../config/progression';
import { authMiddleware, requireRole } from '../../middleware';
import { asyncHandler, BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { achievementService } from '../achievements/achievements.service';
import { activityService } from '../activity/activity.service';
import { civilizationService } from '../civilization/civilization.service';
import {
  adminCreateMissionSchema,
  adminReviewSubmissionSchema,
  adminUpdateMissionSchema,
} from '../missions/missions.schemas';
import { missionsService } from '../missions/missions.service';
import {
  adminCreateProjectSchema,
  adminUpdateProjectSchema,
  projectsService,
} from '../projects/projects.service';

export const adminRouter = Router();

// Every admin endpoint strictly requires authenticated ADMIN role
adminRouter.use(authMiddleware, requireRole('ADMIN'));

adminRouter.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const [
      pendingSubmissions,
      recentContributions,
      recentRewards,
      recentAuditLogs,
      departments,
      civilization,
      citizensSummary,
    ] = await Promise.all([
      prisma.missionSubmission.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        include: {
          mission: { select: { id: true, missionCode: true, title: true, difficulty: true } },
          citizen: { select: { citizenId: true, username: true, displayName: true } },
        },
      }),
      prisma.contribution.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          citizen: { select: { citizenId: true, displayName: true } },
          department: { select: { slug: true, name: true } },
          mission: { select: { missionCode: true } },
          project: { select: { projectCode: true } },
        },
      }),
      prisma.rewardTransaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          citizen: { select: { citizenId: true, displayName: true } },
          mission: { select: { missionCode: true } },
          project: { select: { projectCode: true } },
        },
      }),
      prisma.adminAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          actor: { select: { email: true } },
        },
      }),
      prisma.department.findMany({
        include: {
          headCitizen: { select: { citizenId: true, displayName: true } },
        },
        orderBy: { slug: 'asc' },
      }),
      civilizationService.getOverview(),
      prisma.citizen.findMany({
        orderBy: { joinedAt: 'desc' },
        take: 50,
        select: {
          citizenId: true,
          username: true,
          displayName: true,
          department: { select: { slug: true, name: true } },
          careerRank: true,
          level: true,
          xp: true,
          colonyCredits: true,
          status: true,
          missionSuspended: true,
        },
      }),
    ]);

    res.json({
      pendingSubmissions: pendingSubmissions.map((s) => ({
        id: s.id,
        mission: s.mission,
        citizen: s.citizen,
        summary: s.summary,
        evidenceNotes: s.evidenceNotes,
        contributedAmount: s.contributedAmount,
        status: s.status,
        createdAt: s.createdAt.toISOString(),
      })),
      recentContributions: recentContributions.map((c) => ({
        id: c.id,
        citizenId: c.citizen.citizenId,
        citizenName: c.citizen.displayName,
        department: c.department.slug,
        contributionType: c.contributionType,
        amount: c.amount,
        description: c.description,
        verificationStatus: c.verificationStatus,
        missionCode: c.mission?.missionCode ?? null,
        projectCode: c.project?.projectCode ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
      recentRewards: recentRewards.map((r) => ({
        id: r.id,
        citizenId: r.citizen.citizenId,
        citizenName: r.citizen.displayName,
        transactionType: r.transactionType,
        amount: r.amount,
        balanceAfter: r.balanceAfter,
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      })),
      auditLogs: recentAuditLogs.map((l) => ({
        id: l.id,
        actorEmail: l.actor.email,
        action: l.action,
        targetType: l.targetType,
        targetId: l.targetId,
        details: l.details,
        createdAt: l.createdAt.toISOString(),
      })),
      departments: departments.map((d) => ({
        slug: d.slug,
        name: d.name,
        districtId: d.districtId,
        developmentLevel: d.developmentLevel,
        totalContribution: d.totalContribution,
        headCitizen: d.headCitizen ?? null,
      })),
      citizens: citizensSummary.map((c) => ({
        ...c,
        department: c.department.slug,
      })),
      civilization,
      stageThresholds: CIVILIZATION_STAGES,
    });
  })
);

adminRouter.post(
  '/missions',
  asyncHandler(async (req, res) => {
    const body = adminCreateMissionSchema.parse(req.body);
    const mission = await missionsService.createMissionAsAdmin(req.user!.id, body);
    res.status(201).json({ mission });
  })
);

adminRouter.patch(
  '/missions/:id',
  asyncHandler(async (req, res) => {
    const body = adminUpdateMissionSchema.parse(req.body);
    const mission = await missionsService.updateMissionAsAdmin(
      req.user!.id,
      String(req.params.id),
      body
    );
    res.json({ mission });
  })
);

adminRouter.post(
  '/missions/:id/review',
  asyncHandler(async (req, res) => {
    const body = adminReviewSubmissionSchema.parse(req.body);
    const result = await missionsService.reviewSubmissionAsAdmin(
      req.user!.id,
      String(req.params.id),
      body
    );
    res.json(result);
  })
);

adminRouter.post(
  '/projects',
  asyncHandler(async (req, res) => {
    const body = adminCreateProjectSchema.parse(req.body);
    const project = await projectsService.createProjectAsAdmin(req.user!.id, body);
    res.status(201).json({ project });
  })
);

adminRouter.patch(
  '/projects/:id',
  asyncHandler(async (req, res) => {
    const body = adminUpdateProjectSchema.parse(req.body);
    const project = await projectsService.updateProjectAsAdmin(
      req.user!.id,
      String(req.params.id),
      body
    );
    res.json({ project });
  })
);

const assignHeadSchema = z
  .object({
    citizenId: z.string().trim().toUpperCase().nullable(),
  })
  .strict();

adminRouter.post(
  '/departments/:slug/head',
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug).toUpperCase();
    const body = assignHeadSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const dept = await tx.department.findUnique({ where: { slug } });
      if (!dept) {
        throw new NotFoundError(`Department not found: ${slug}`, 'DEPARTMENT_NOT_FOUND');
      }

      if (!body.citizenId) {
        const cleared = await tx.department.update({
          where: { id: dept.id },
          data: { headCitizenId: null },
        });
        await tx.adminAuditLog.create({
          data: {
            actorUserId: req.user!.id,
            action: 'DEPARTMENT_HEAD_CLEARED',
            targetType: 'Department',
            targetId: dept.id,
            details: { slug },
          },
        });
        return { slug: cleared.slug, headCitizen: null };
      }

      const citizen = await tx.citizen.findUnique({
        where: { citizenId: body.citizenId },
        include: { headedDepartment: true },
      });
      if (!citizen) {
        throw new NotFoundError(`Citizen "${body.citizenId}" not found`, 'CITIZEN_NOT_FOUND');
      }
      if (citizen.departmentId !== dept.id) {
        throw new BadRequestError(
          `Citizen ${citizen.citizenId} belongs to a different department`,
          'DEPARTMENT_MISMATCH'
        );
      }
      if (citizen.headedDepartment && citizen.headedDepartment.id !== dept.id) {
        throw new ConflictError(
          `${citizen.citizenId} already leads ${citizen.headedDepartment.name}`,
          'ALREADY_DEPARTMENT_HEAD'
        );
      }

      await tx.department.update({
        where: { id: dept.id },
        data: { headCitizenId: citizen.id },
      });
      await tx.citizen.update({
        where: { id: citizen.id },
        data: { careerRank: 'Department Lead' },
      });

      await achievementService.evaluateAndUnlockForCitizen(tx, citizen.id);
      await activityService.recordEvent(tx, {
        eventType: 'DEPARTMENT_HEAD_ASSIGNED',
        citizenId: citizen.id,
        departmentId: dept.id,
        districtId: dept.districtId,
        title: `${citizen.displayName} appointed ${dept.name} Department Lead`,
        description: `Authorized colony administration appointed ${citizen.citizenId} as ${dept.name} Department Head.`,
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: req.user!.id,
          action: 'DEPARTMENT_HEAD_ASSIGNED',
          targetType: 'Department',
          targetId: dept.id,
          details: { slug, citizenId: citizen.citizenId },
        },
      });

      return {
        slug: dept.slug,
        headCitizen: {
          citizenId: citizen.citizenId,
          displayName: citizen.displayName,
        },
      };
    });

    res.json(updated);
  })
);

const suspendSchema = z
  .object({
    suspended: z.boolean(),
    reason: z.string().trim().min(3).max(400),
  })
  .strict();

adminRouter.post(
  '/citizens/:citizenId/suspend-missions',
  asyncHandler(async (req, res) => {
    const publicId = String(req.params.citizenId).toUpperCase();
    const body = suspendSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const citizen = await tx.citizen.findUnique({ where: { citizenId: publicId } });
      if (!citizen) {
        throw new NotFoundError(`Citizen "${publicId}" not found`, 'CITIZEN_NOT_FOUND');
      }

      const next = await tx.citizen.update({
        where: { id: citizen.id },
        data: {
          missionSuspended: body.suspended,
          missionSuspendedUntil: body.suspended
            ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            : null,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: req.user!.id,
          action: body.suspended ? 'CITIZEN_MISSION_SUSPENDED' : 'CITIZEN_MISSION_RESTORED',
          targetType: 'Citizen',
          targetId: citizen.id,
          details: { citizenId: publicId, reason: body.reason },
        },
      });

      return {
        citizenId: next.citizenId,
        missionSuspended: next.missionSuspended,
      };
    });

    res.json(updated);
  })
);

const reviewContributionSchema = z
  .object({
    verificationStatus: z.enum(['VERIFIED', 'DISPUTED', 'REJECTED']),
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

adminRouter.post(
  '/contributions/:id/review',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const body = reviewContributionSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.contribution.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Contribution record not found', 'CONTRIBUTION_NOT_FOUND');
      }

      const next = await tx.contribution.update({
        where: { id: existing.id },
        data: { verificationStatus: body.verificationStatus },
      });

      // Keep citizen.totalContribution synchronized with VERIFIED contributions
      const verifiedSum = await tx.contribution.aggregate({
        where: { citizenId: existing.citizenId, verificationStatus: 'VERIFIED' },
        _sum: { amount: true },
      });
      await tx.citizen.update({
        where: { id: existing.citizenId },
        data: { totalContribution: verifiedSum._sum.amount ?? 0 },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: req.user!.id,
          action: 'CONTRIBUTION_REVIEWED',
          targetType: 'Contribution',
          targetId: existing.id,
          details: { status: body.verificationStatus, reason: body.reason },
        },
      });

      await civilizationService.recalculateProgress(tx);
      return { id: next.id, verificationStatus: next.verificationStatus };
    });

    res.json(updated);
  })
);

adminRouter.get(
  '/rewards/ledger',
  asyncHandler(async (_req, res) => {
    const entries = await prisma.rewardTransaction.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        citizen: { select: { citizenId: true, displayName: true } },
        mission: { select: { missionCode: true } },
        project: { select: { projectCode: true } },
      },
    });
    res.json({
      transactions: entries.map((e) => ({
        id: e.id,
        citizenId: e.citizen.citizenId,
        citizenName: e.citizen.displayName,
        transactionType: e.transactionType,
        amount: e.amount,
        balanceAfter: e.balanceAfter,
        reason: e.reason,
        missionCode: e.mission?.missionCode ?? null,
        projectCode: e.project?.projectCode ?? null,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  })
);

adminRouter.get(
  '/audit',
  asyncHandler(async (_req, res) => {
    const logs = await prisma.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { email: true } } },
    });
    res.json({
      logs: logs.map((l) => ({
        id: l.id,
        actorEmail: l.actor.email,
        action: l.action,
        targetType: l.targetType,
        targetId: l.targetId,
        details: l.details,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  })
);

export default adminRouter;
