import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { CIVILIZATION_STAGES, evaluateCivilizationStage } from '../../config/progression';
import { DISTRICT_IDS } from '../../utils/citizenPlacement';
import { activityService } from '../activity/activity.service';

function getDistrictStatusLabel(level: number, completedProjects: number): string {
  if (level >= 5 || completedProjects >= 3) return 'Advanced Expanded Infrastructure';
  if (level >= 3 || completedProjects >= 1) return 'Expanded Operational Grid';
  if (level >= 2) return 'Active Growth Phase';
  return 'Nominal Baseline';
}

export const civilizationService = {
  async recalculateProgress(tx: Prisma.TransactionClient): Promise<void> {
    const [
      contribByDistrict,
      contribByDepartment,
      projects,
      completedParticipationsCount,
      citizensCount,
      currentProgress,
      existingDistrictRows,
      departments,
    ] = await Promise.all([
      tx.contribution.groupBy({
        by: ['districtId'],
        where: { verificationStatus: 'VERIFIED' },
        _sum: { amount: true },
      }),
      tx.contribution.groupBy({
        by: ['departmentId'],
        where: { verificationStatus: 'VERIFIED' },
        _sum: { amount: true },
      }),
      tx.colonyProject.findMany({
        where: { archivedAt: null },
        select: { districtId: true, status: true },
      }),
      tx.missionParticipation.count({ where: { status: 'COMPLETED' } }),
      tx.citizen.count(),
      tx.civilizationProgress.findUnique({ where: { id: 1 } }),
      tx.districtDevelopment.findMany(),
      tx.department.findMany({ select: { id: true, slug: true, name: true, developmentLevel: true } }),
    ]);

    const distContribMap = new Map<string, number>();
    let totalVerifiedContribution = 0;
    for (const row of contribByDistrict) {
      const amt = row._sum.amount ?? 0;
      distContribMap.set(row.districtId, amt);
      totalVerifiedContribution += amt;
    }

    const deptContribMap = new Map<string, number>();
    for (const row of contribByDepartment) {
      deptContribMap.set(row.departmentId, row._sum.amount ?? 0);
    }

    for (const dept of departments) {
      const totalAmt = deptContribMap.get(dept.id) ?? 0;
      const nextDeptLevel = 1 + Math.floor(totalAmt / 2500);
      await tx.department.update({
        where: { id: dept.id },
        data: {
          totalContribution: totalAmt,
          developmentLevel: nextDeptLevel,
        },
      });
      if (nextDeptLevel > dept.developmentLevel) {
        await activityService.recordEvent(tx, {
          eventType: 'DEPARTMENT_MILESTONE',
          departmentId: dept.id,
          title: `${dept.name} reached Development Tier ${nextDeptLevel}`,
          description: `${dept.name} surpassed ${totalAmt.toLocaleString()} validated contribution points.`,
          metadata: { developmentLevel: nextDeptLevel, totalContribution: totalAmt },
        });
      }
    }

    const existingDistMap = new Map(existingDistrictRows.map((d) => [d.districtId, d]));
    let totalCompletedProjects = 0;

    for (const distId of DISTRICT_IDS) {
      const completedProjectsCount = projects.filter(
        (p) => p.districtId === distId && p.status === 'COMPLETED'
      ).length;
      const activeProjectsCount = projects.filter(
        (p) => p.districtId === distId && p.status === 'ACTIVE'
      ).length;
      totalCompletedProjects += completedProjectsCount;

      const totalDistContribution = distContribMap.get(distId) ?? 0;
      const nextLevel = 1 + Math.floor(totalDistContribution / 2500) + completedProjectsCount * 2;
      const infrastructureScore =
        100 + Math.floor(totalDistContribution / 100) + completedProjectsCount * 50;
      const statusLabel = getDistrictStatusLabel(nextLevel, completedProjectsCount);

      const prevRow = existingDistMap.get(distId);
      await tx.districtDevelopment.upsert({
        where: { districtId: distId },
        update: {
          developmentLevel: nextLevel,
          totalContribution: totalDistContribution,
          completedProjectsCount,
          activeProjectsCount,
          infrastructureScore,
          statusLabel,
        },
        create: {
          districtId: distId,
          name: distId,
          developmentLevel: nextLevel,
          totalContribution: totalDistContribution,
          completedProjectsCount,
          activeProjectsCount,
          infrastructureScore,
          statusLabel,
        },
      });

      if (prevRow && nextLevel > prevRow.developmentLevel) {
        await activityService.recordEvent(tx, {
          eventType: 'DISTRICT_UPGRADED',
          districtId: distId,
          title: `${distId} District upgraded to Level ${nextLevel}`,
          description: `Sustained engineering and citizen contributions raised ${distId} infrastructure status to "${statusLabel}".`,
          metadata: { previousLevel: prevRow.developmentLevel, nextLevel },
        });
      }
    }

    const developmentScore =
      totalVerifiedContribution +
      totalCompletedProjects * 1500 +
      completedParticipationsCount * 250 +
      citizensCount * 100;

    const evaluatedStage = evaluateCivilizationStage({
      developmentScore,
      completedProjects: totalCompletedProjects,
      completedMissions: completedParticipationsCount,
    });

    await tx.civilizationProgress.upsert({
      where: { id: 1 },
      update: {
        stage: evaluatedStage.stage,
        stageName: evaluatedStage.name,
        developmentScore,
        totalContribution: totalVerifiedContribution,
        completedProjects: totalCompletedProjects,
        completedMissions: completedParticipationsCount,
      },
      create: {
        id: 1,
        stage: evaluatedStage.stage,
        stageName: evaluatedStage.name,
        developmentScore,
        totalContribution: totalVerifiedContribution,
        completedProjects: totalCompletedProjects,
        completedMissions: completedParticipationsCount,
      },
    });

    if (currentProgress && evaluatedStage.stage > currentProgress.stage) {
      await activityService.recordEvent(tx, {
        eventType: 'COLONY_STAGE_UPGRADED',
        title: `Civilization advanced to Stage ${evaluatedStage.stage}: ${evaluatedStage.name}`,
        description: evaluatedStage.description,
        metadata: {
          previousStage: currentProgress.stage,
          newStage: evaluatedStage.stage,
          developmentScore,
        },
      });
    }
  },

  async getOverview() {
    const [progress, districts, citizenCounts, activeMissionsCount, recentMilestones] =
      await Promise.all([
        prisma.civilizationProgress.findUnique({ where: { id: 1 } }),
        this.listDistrictDevelopments(),
        prisma.citizen.count(),
        prisma.mission.count({ where: { status: { in: ['AVAILABLE', 'ACTIVE'] }, archivedAt: null } }),
        prisma.activityEvent.findMany({
          where: {
            eventType: {
              in: [
                'COLONY_STAGE_UPGRADED',
                'PROJECT_COMPLETED',
                'DISTRICT_UPGRADED',
                'DEPARTMENT_MILESTONE',
              ],
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            citizen: { select: { citizenId: true, displayName: true } },
            project: { select: { projectCode: true, title: true } },
          },
        }),
      ]);

    const current = progress ?? {
      stage: 1,
      stageName: CIVILIZATION_STAGES[0].name,
      developmentScore: 0,
      totalContribution: 0,
      completedProjects: 0,
      completedMissions: 0,
      updatedAt: new Date(),
    };

    const stageConfig =
      CIVILIZATION_STAGES.find((s) => s.stage === current.stage) ?? CIVILIZATION_STAGES[0];
    const nextStage = CIVILIZATION_STAGES.find((s) => s.stage === current.stage + 1) ?? null;

    let stageProgressPercent = 100;
    if (nextStage) {
      const scoreSpan = Math.max(1, nextStage.minScore - stageConfig.minScore);
      const scorePct = Math.min(
        1,
        Math.max(0, (current.developmentScore - stageConfig.minScore) / scoreSpan)
      );
      stageProgressPercent = Math.round(scorePct * 100);
    }

    return {
      stage: current.stage,
      stageName: current.stageName,
      stageDescription: stageConfig.description,
      developmentScore: current.developmentScore,
      totalCitizens: citizenCounts,
      activeMissions: activeMissionsCount,
      completedProjects: current.completedProjects,
      completedMissions: current.completedMissions,
      totalContributions: current.totalContribution,
      nextStage,
      stageProgressPercent,
      stages: CIVILIZATION_STAGES,
      districts,
      recentMilestones: recentMilestones.map((m) => ({
        id: m.id,
        eventType: m.eventType,
        title: m.title,
        description: m.description,
        districtId: m.districtId,
        citizen: m.citizen ?? null,
        project: m.project ?? null,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  },

  async listDistrictDevelopments() {
    const [rows, popGroups, activeProjects] = await Promise.all([
      prisma.districtDevelopment.findMany(),
      prisma.citizen.groupBy({ by: ['districtId'], _count: { id: true } }),
      prisma.colonyProject.findMany({
        where: { archivedAt: null },
        select: {
          id: true,
          projectCode: true,
          title: true,
          districtId: true,
          status: true,
          requiredContribution: true,
          currentContribution: true,
        },
      }),
    ]);

    const popMap = new Map(popGroups.map((g) => [g.districtId, g._count.id]));
    const rowMap = new Map(rows.map((r) => [r.districtId, r]));

    return DISTRICT_IDS.map((districtId) => {
      const r = rowMap.get(districtId);
      const distProjects = activeProjects.filter((p) => p.districtId === districtId);
      return {
        districtId,
        name: r?.name ?? districtId,
        population: popMap.get(districtId) ?? 0,
        developmentLevel: r?.developmentLevel ?? 1,
        totalContribution: r?.totalContribution ?? 0,
        completedProjectsCount: r?.completedProjectsCount ?? 0,
        activeProjectsCount: distProjects.filter((p) => p.status === 'ACTIVE').length,
        infrastructureScore: r?.infrastructureScore ?? 100,
        statusLabel: r?.statusLabel ?? 'Nominal Baseline',
        projects: distProjects,
      };
    });
  },

  async getHistory(limit = 30) {
    const safeLimit = Math.min(100, Math.max(1, limit));
    const events = await prisma.activityEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      include: {
        citizen: { select: { citizenId: true, username: true, displayName: true } },
        mission: { select: { missionCode: true, title: true } },
        project: { select: { projectCode: true, title: true } },
      },
    });

    return {
      history: events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        title: e.title,
        description: e.description,
        districtId: e.districtId,
        citizen: e.citizen ?? null,
        mission: e.mission ?? null,
        project: e.project ?? null,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  },
};
