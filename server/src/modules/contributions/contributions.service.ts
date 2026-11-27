import type { ContributionType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../utils/errors';

const CONTRIBUTION_INCLUDE = {
  citizen: {
    select: {
      citizenId: true,
      username: true,
      displayName: true,
      suitColor: true,
    },
  },
  department: {
    select: {
      slug: true,
      name: true,
      accentColor: true,
    },
  },
  mission: {
    select: {
      id: true,
      missionCode: true,
      title: true,
    },
  },
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
    },
  },
} as const;

type ContributionRow = Prisma.ContributionGetPayload<{ include: typeof CONTRIBUTION_INCLUDE }>;

export function toContributionDTO(row: ContributionRow) {
  return {
    id: row.id,
    citizenId: row.citizen.citizenId,
    citizenName: row.citizen.displayName,
    citizenUsername: row.citizen.username,
    suitColor: row.citizen.suitColor,
    department: row.department.slug,
    departmentName: row.department.name,
    departmentAccent: row.department.accentColor,
    districtId: row.districtId,
    buildingId: row.buildingId,
    contributionType: row.contributionType,
    sourceType: row.sourceType,
    mission: row.mission ?? null,
    project: row.project ?? null,
    amount: row.amount,
    description: row.description,
    verificationStatus: row.verificationStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export const contributionsService = {
  async listContributions(options: {
    page?: number;
    limit?: number;
    department?: string;
    districtId?: string;
    contributionType?: ContributionType;
    citizenId?: string;
  }) {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 20));

    const where: Prisma.ContributionWhereInput = {
      verificationStatus: 'VERIFIED',
    };

    if (options.department && options.department !== 'ALL') {
      where.department = { slug: options.department.toUpperCase() };
    }
    if (options.districtId && options.districtId !== 'ALL') {
      where.districtId = options.districtId.toUpperCase();
    }
    if (options.contributionType) {
      where.contributionType = options.contributionType;
    }
    if (options.citizenId) {
      where.citizen = { citizenId: options.citizenId.toUpperCase() };
    }

    const [total, rows] = await Promise.all([
      prisma.contribution.count({ where }),
      prisma.contribution.findMany({
        where,
        include: CONTRIBUTION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      contributions: rows.map(toContributionDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getCitizenContributionHistory(publicCitizenId: string, page = 1, limit = 20) {
    const citizen = await prisma.citizen.findUnique({
      where: { citizenId: publicCitizenId.toUpperCase() },
      select: {
        id: true,
        citizenId: true,
        displayName: true,
        totalContribution: true,
        missionsCompleted: true,
        structuresContributed: true,
      },
    });

    if (!citizen) {
      throw new NotFoundError(`Citizen "${publicCitizenId}" not found`, 'CITIZEN_NOT_FOUND');
    }

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));

    const [total, rows, byDeptRows, byTypeRows] = await Promise.all([
      prisma.contribution.count({
        where: { citizenId: citizen.id, verificationStatus: 'VERIFIED' },
      }),
      prisma.contribution.findMany({
        where: { citizenId: citizen.id, verificationStatus: 'VERIFIED' },
        include: CONTRIBUTION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      prisma.contribution.groupBy({
        by: ['departmentId'],
        where: { citizenId: citizen.id, verificationStatus: 'VERIFIED' },
        _sum: { amount: true },
        _count: { id: true },
      }),
      prisma.contribution.groupBy({
        by: ['contributionType'],
        where: { citizenId: citizen.id, verificationStatus: 'VERIFIED' },
        _sum: { amount: true },
        _count: { id: true },
      }),
    ]);

    const depts = await prisma.department.findMany({
      select: { id: true, slug: true, name: true, accentColor: true },
    });
    const deptMap = new Map(depts.map((d) => [d.id, d]));

    return {
      citizenId: citizen.citizenId,
      summary: {
        totalContribution: citizen.totalContribution,
        missionsCompleted: citizen.missionsCompleted,
        structuresContributed: citizen.structuresContributed,
        byDepartment: byDeptRows.map((row) => {
          const dept = deptMap.get(row.departmentId);
          return {
            department: dept?.slug ?? 'UNKNOWN',
            name: dept?.name ?? 'Unknown',
            accentColor: dept?.accentColor ?? '#38bdf8',
            amount: row._sum.amount ?? 0,
            count: row._count.id,
          };
        }),
        byType: byTypeRows.map((row) => ({
          contributionType: row.contributionType,
          amount: row._sum.amount ?? 0,
          count: row._count.id,
        })),
      },
      contributions: rows.map(toContributionDTO),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },
};
