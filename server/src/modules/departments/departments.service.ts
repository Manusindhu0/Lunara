import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../utils/errors';
import { departmentsRepository } from './departments.repository';
import { type DepartmentDTO, toDepartmentDTO } from './departments.schemas';

const CANONICAL_ORDER = [
  'ENGINEERING',
  'BIOSCIENCE',
  'RESEARCH',
  'SECURITY',
  'COMMUNICATIONS',
  'CULTURE',
];

export class DepartmentsService {
  async listDepartments(): Promise<DepartmentDTO[]> {
    const rows = await departmentsRepository.findAll();
    const sorted = [...rows].sort((a, b) => {
      const idxA = CANONICAL_ORDER.indexOf(a.slug);
      const idxB = CANONICAL_ORDER.indexOf(b.slug);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
    return sorted.map(toDepartmentDTO);
  }

  async getDepartmentBySlug(slug: string): Promise<DepartmentDTO> {
    const dept = await departmentsRepository.findBySlug(slug);
    if (!dept) {
      throw new NotFoundError(`Department not found: ${slug}`, 'DEPARTMENT_NOT_FOUND');
    }
    return toDepartmentDTO(dept);
  }

  async getAllDepartmentOverviews() {
    const depts = await this.listDepartments();
    return Promise.all(depts.map((d) => this.getDepartmentOverview(d.slug)));
  }

  async getDepartmentOverview(slug: string) {
    const normalized = slug.toUpperCase();
    const dept = await prisma.department.findUnique({
      where: { slug: normalized },
      include: {
        headCitizen: {
          select: {
            citizenId: true,
            username: true,
            displayName: true,
            suitColor: true,
            careerRank: true,
          },
        },
        _count: {
          select: { citizens: true },
        },
      },
    });

    if (!dept) {
      throw new NotFoundError(`Department not found: ${slug}`, 'DEPARTMENT_NOT_FOUND');
    }

    const [
      activeMissions,
      completedMissionsCount,
      projects,
      recentActivity,
      achievementCounts,
    ] = await Promise.all([
      prisma.mission.findMany({
        where: {
          OR: [{ departmentId: dept.id }, { departmentId: null }],
          status: { in: ['AVAILABLE', 'ACTIVE'] },
          archivedAt: null,
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          missionCode: true,
          title: true,
          category: true,
          missionType: true,
          difficulty: true,
          status: true,
          xpReward: true,
          ccReward: true,
          districtId: true,
          departmentId: true,
        },
      }),
      prisma.missionParticipation.count({
        where: {
          status: 'COMPLETED',
          mission: { departmentId: dept.id },
        },
      }),
      prisma.colonyProject.findMany({
        where: { departmentId: dept.id, archivedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          projectCode: true,
          title: true,
          districtId: true,
          buildingId: true,
          status: true,
          requiredContribution: true,
          currentContribution: true,
          visualStateLabel: true,
        },
      }),
      prisma.activityEvent.findMany({
        where: { departmentId: dept.id },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          citizen: { select: { citizenId: true, username: true, displayName: true, suitColor: true } },
          mission: { select: { id: true, missionCode: true, title: true } },
          project: { select: { id: true, projectCode: true, title: true } },
          department: { select: { slug: true, name: true, accentColor: true } },
        },
      }),
      prisma.citizenAchievement.count({
        where: { citizen: { departmentId: dept.id } },
      }),
    ]);

    return {
      ...toDepartmentDTO(dept),
      headCitizen: dept.headCitizen ?? null,
      citizenCount: dept._count.citizens,
      totalContribution: dept.totalContribution,
      developmentLevel: dept.developmentLevel,
      completedMissionsCount,
      unlockedAchievementsCount: achievementCounts,
      activeMissions: activeMissions.map((m) => ({
        ...m,
        isDepartmentSpecific: m.departmentId === dept.id,
      })),
      projects: projects.map((p) => ({
        ...p,
        progressPercent:
          p.requiredContribution > 0
            ? Math.min(100, Math.round((p.currentContribution / p.requiredContribution) * 100))
            : 100,
      })),
      recentActivity: recentActivity.map((ev) => ({
        id: ev.id,
        eventType: ev.eventType,
        title: ev.title,
        description: ev.description,
        districtId: ev.districtId,
        createdAt: ev.createdAt.toISOString(),
        citizen: ev.citizen ?? null,
      })),
    };
  }
}

export const departmentsService = new DepartmentsService();
