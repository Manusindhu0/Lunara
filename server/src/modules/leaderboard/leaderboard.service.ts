import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { civilizationService } from '../civilization/civilization.service';

export type LeaderboardCategory =
  | 'xp'
  | 'contribution'
  | 'missions'
  | 'infrastructure'
  | 'monthly';

export const leaderboardService = {
  async getCitizenLeaderboard(options: {
    category: LeaderboardCategory;
    department?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 20));

    if (options.category === 'monthly') {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const grouped = await prisma.contribution.groupBy({
        by: ['citizenId'],
        where: {
          verificationStatus: 'VERIFIED',
          createdAt: { gte: thirtyDaysAgo },
          ...(options.department && options.department !== 'ALL'
            ? { department: { slug: options.department.toUpperCase() } }
            : {}),
        },
        _sum: { amount: true },
        orderBy: { _sum: { amount: 'desc' } },
      });

      const total = grouped.length;
      const slice = grouped.slice((page - 1) * limit, page * limit);
      const citizenIds = slice.map((g) => g.citizenId);
      const citizens = await prisma.citizen.findMany({
        where: { id: { in: citizenIds } },
        include: { department: { select: { slug: true, name: true, accentColor: true } } },
      });
      const cMap = new Map(citizens.map((c) => [c.id, c]));

      const entries = slice
        .map((row, idx) => {
          const c = cMap.get(row.citizenId);
          if (!c) return null;
          return {
            rank: (page - 1) * limit + idx + 1,
            citizenId: c.citizenId,
            username: c.username,
            displayName: c.displayName,
            suitColor: c.suitColor,
            department: c.department.slug,
            departmentName: c.department.name,
            departmentAccent: c.department.accentColor,
            level: c.level,
            xp: c.xp,
            totalContribution: c.totalContribution,
            monthlyContribution: row._sum.amount ?? 0,
            missionsCompleted: c.missionsCompleted,
            structuresContributed: c.structuresContributed,
            metricValue: row._sum.amount ?? 0,
            metricLabel: '30d Contribution',
            isFoundingCitizen: c.isFoundingCitizen,
            isDemo: false as const,
          };
        })
        .filter((e): e is NonNullable<typeof e> => e !== null);

      return {
        category: options.category,
        entries,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    }

    const where: Prisma.CitizenWhereInput = {
      status: { not: 'SUSPENDED' },
    };
    if (options.department && options.department !== 'ALL') {
      where.department = { slug: options.department.toUpperCase() };
    }

    let orderBy: Prisma.CitizenOrderByWithRelationInput[];
    switch (options.category) {
      case 'contribution':
        orderBy = [{ totalContribution: 'desc' }, { xp: 'desc' }];
        break;
      case 'missions':
        orderBy = [{ missionsCompleted: 'desc' }, { xp: 'desc' }];
        break;
      case 'infrastructure':
        orderBy = [{ structuresContributed: 'desc' }, { totalContribution: 'desc' }];
        break;
      case 'xp':
      default:
        orderBy = [{ xp: 'desc' }, { level: 'desc' }];
        break;
    }

    const [total, rows] = await Promise.all([
      prisma.citizen.count({ where }),
      prisma.citizen.findMany({
        where,
        include: {
          department: { select: { slug: true, name: true, accentColor: true } },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const entries = rows.map((c, idx) => {
      const metric =
        options.category === 'contribution'
          ? { value: c.totalContribution, label: 'Total Contribution' }
          : options.category === 'missions'
            ? { value: c.missionsCompleted, label: 'Missions Completed' }
            : options.category === 'infrastructure'
              ? { value: c.structuresContributed, label: 'Projects Supported' }
              : { value: c.xp, label: 'XP' };

      return {
        rank: (page - 1) * limit + idx + 1,
        citizenId: c.citizenId,
        username: c.username,
        displayName: c.displayName,
        suitColor: c.suitColor,
        department: c.department.slug,
        departmentName: c.department.name,
        departmentAccent: c.department.accentColor,
        level: c.level,
        xp: c.xp,
        totalContribution: c.totalContribution,
        missionsCompleted: c.missionsCompleted,
        structuresContributed: c.structuresContributed,
        metricValue: metric.value,
        metricLabel: metric.label,
        isFoundingCitizen: c.isFoundingCitizen,
        isDemo: false as const,
      };
    });

    return {
      category: options.category,
      entries,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getDepartmentRankings() {
    const [departments, completedMissionsByDept] = await Promise.all([
      prisma.department.findMany({
        include: {
          headCitizen: { select: { citizenId: true, displayName: true } },
          _count: { select: { citizens: true, projects: true, missions: true } },
        },
        orderBy: [{ totalContribution: 'desc' }, { developmentLevel: 'desc' }],
      }),
      prisma.contribution.groupBy({
        by: ['departmentId'],
        where: { sourceType: 'MISSION', verificationStatus: 'VERIFIED' },
        _count: { id: true },
      }),
    ]);

    const missionCountMap = new Map(
      completedMissionsByDept.map((row) => [row.departmentId, row._count.id])
    );

    return {
      departments: departments.map((d, idx) => ({
        rank: idx + 1,
        slug: d.slug,
        name: d.name,
        districtId: d.districtId,
        accentColor: d.accentColor,
        developmentLevel: d.developmentLevel,
        totalContribution: d.totalContribution,
        citizenCount: d._count.citizens,
        completedMissionsCount: missionCountMap.get(d.id) ?? 0,
        projectCount: d._count.projects,
        headCitizen: d.headCitizen ?? null,
      })),
    };
  },

  async getDistrictRankings() {
    const districts = await civilizationService.listDistrictDevelopments();
    const sorted = [...districts].sort(
      (a, b) =>
        b.developmentLevel - a.developmentLevel ||
        b.totalContribution - a.totalContribution ||
        b.completedProjectsCount - a.completedProjectsCount
    );
    return {
      districts: sorted.map((d, idx) => ({
        rank: idx + 1,
        ...d,
      })),
    };
  },
};
