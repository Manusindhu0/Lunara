import type { EventCategory } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { NotFoundError } from '../../utils/errors';
import type { AchievementDTO } from '../achievements/achievements.service';
import { toContributionDTO } from '../contributions/contributions.service';
import { toMissionDTO } from '../missions/missions.service';
import { presenceService } from '../presence/presence.service';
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

  async getDepartmentActivity(departmentSlug: string) {
    const normalized = departmentSlug.toUpperCase();
    const dept = await prisma.department.findUnique({
      where: { slug: normalized },
    });

    if (!dept) {
      throw new NotFoundError(`Department not found: ${departmentSlug}`, 'DEPARTMENT_NOT_FOUND');
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const eventCategories = getEventCategoriesForDepartment(normalized);

    const [
      onlineCount,
      totalMembers,
      contributionRows,
      missionRows,
      eventRows,
      achievementRows,
      weeklyAgg,
    ] = await Promise.all([
      presenceService.getDepartmentOnlineCount(dept.id),
      prisma.citizen.count({ where: { departmentId: dept.id } }),
      prisma.contribution.findMany({
        where: {
          citizen: { department: { slug: normalized } },
          verificationStatus: 'VERIFIED',
        },
        include: {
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
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.mission.findMany({
        where: {
          departmentId: dept.id,
          status: 'ACTIVE',
          archivedAt: null,
        },
        include: {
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
            orderBy: { sortOrder: 'asc' },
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
            orderBy: { acceptedAt: 'desc' },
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
            orderBy: { createdAt: 'desc' },
            take: 20,
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.civilizationEvent.findMany({
        where: {
          category: { in: eventCategories },
          status: { in: ['REGISTRATION_OPEN', 'UPCOMING'] },
        },
        include: {
          _count: {
            select: { registrations: true },
          },
        },
        orderBy: { startsAt: 'asc' },
        take: 3,
      }),
      prisma.citizenAchievement.findMany({
        where: {
          citizen: { departmentId: dept.id },
        },
        include: {
          achievement: true,
          citizen: {
            select: {
              citizenId: true,
              username: true,
              displayName: true,
              suitColor: true,
            },
          },
        },
        orderBy: { unlockedAt: 'desc' },
        take: 5,
      }),
      prisma.contribution.aggregate({
        where: {
          citizen: { departmentId: dept.id },
          verificationStatus: 'VERIFIED',
          createdAt: { gt: sevenDaysAgo },
        },
        _sum: { amount: true },
      }),
    ]);

    const recentAchievements: Array<
      AchievementDTO & {
        citizen: {
          citizenId: string;
          username: string;
          displayName: string;
          suitColor: string;
        };
      }
    > = achievementRows.map((row) => ({
      id: row.achievement.id,
      slug: row.achievement.slug,
      name: row.achievement.name,
      description: row.achievement.description,
      icon: row.achievement.icon,
      rarity: row.achievement.rarity,
      category: row.achievement.category,
      conditionType: row.achievement.conditionType,
      conditionTarget: row.achievement.conditionTarget,
      unlockedAt: row.unlockedAt.toISOString(),
      citizen: {
        citizenId: row.citizen.citizenId,
        username: row.citizen.username,
        displayName: row.citizen.displayName,
        suitColor: row.citizen.suitColor,
      },
    }));

    return {
      onlineCount,
      totalMembers,
      recentContributions: contributionRows.map(toContributionDTO),
      activeMissions: missionRows.map((mission) => toMissionDTO(mission)),
      upcomingEvents: eventRows.map((ev) => ({
        id: ev.id,
        title: ev.title,
        slug: ev.slug,
        description: ev.description,
        coverImageUrl: ev.coverImageUrl,
        category: ev.category,
        status: ev.status,
        startsAt: ev.startsAt.toISOString(),
        endsAt: ev.endsAt.toISOString(),
        registrationDeadline: ev.registrationDeadline
          ? ev.registrationDeadline.toISOString()
          : null,
        maxParticipants: ev.maxParticipants,
        xpReward: ev.xpReward,
        ccReward: ev.ccReward,
        registrationsCount: ev._count.registrations,
      })),
      recentAchievements,
      weeklyContributionTotal: weeklyAgg._sum.amount ?? 0,
    };
  }

  async getDepartmentCompetition(): Promise<{
    departments: Array<{
      id: string;
      name: string;
      slug: string;
      color: string;
      weeklyContributions: number;
      memberCount: number;
      onlineCount: number;
      rank: number;
    }>;
  }> {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [departments, weeklyContributions, onlinePresences] = await Promise.all([
      prisma.department.findMany({
        include: {
          _count: {
            select: { citizens: true },
          },
        },
      }),
      prisma.contribution.findMany({
        where: {
          verificationStatus: 'VERIFIED',
          createdAt: { gt: sevenDaysAgo },
        },
        select: {
          amount: true,
          citizen: {
            select: { departmentId: true },
          },
        },
      }),
      prisma.citizenPresence.findMany({
        where: { status: 'ONLINE' },
        select: {
          citizen: {
            select: { departmentId: true },
          },
        },
      }),
    ]);

    const weeklyMap = new Map<string, number>();
    for (const c of weeklyContributions) {
      const deptId = c.citizen.departmentId;
      weeklyMap.set(deptId, (weeklyMap.get(deptId) ?? 0) + c.amount);
    }

    const onlineMap = new Map<string, number>();
    for (const p of onlinePresences) {
      const deptId = p.citizen.departmentId;
      onlineMap.set(deptId, (onlineMap.get(deptId) ?? 0) + 1);
    }

    const ranked = departments
      .map((dept) => ({
        id: dept.id,
        name: dept.name,
        slug: dept.slug,
        color: dept.accentColor,
        weeklyContributions: weeklyMap.get(dept.id) ?? 0,
        memberCount: dept._count.citizens,
        onlineCount: onlineMap.get(dept.id) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.weeklyContributions - a.weeklyContributions || a.name.localeCompare(b.name)
      )
      .map((entry, idx) => ({
        ...entry,
        rank: idx + 1,
      }));

    return { departments: ranked };
  }
}

function getEventCategoriesForDepartment(slug: string): EventCategory[] {
  switch (slug.toUpperCase()) {
    case 'ENGINEERING':
      return ['ENGINEERING'];
    case 'BIOSCIENCE':
      return ['BIOSCIENCE'];
    case 'RESEARCH':
      return ['RESEARCH'];
    case 'SECURITY':
      return ['SECURITY'];
    case 'COMMUNICATIONS':
      return ['COMMUNICATIONS'];
    case 'CULTURE':
      return ['COMMUNITY', 'CIVILIZATION'];
    default:
      return ['CIVILIZATION'];
  }
}

export const departmentsService = new DepartmentsService();
