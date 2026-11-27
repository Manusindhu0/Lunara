import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../../config/env';
import { prisma } from '../../../config/prisma';
import {
  csrfMiddleware,
  ensureCsrfCookie,
  errorHandler,
  notFoundHandler,
} from '../../../middleware';
import { generateRandomToken, sha256 } from '../../../utils/crypto';
import { achievementsRouter } from '../../achievements/achievements.routes';
import { activityRouter } from '../../activity/activity.routes';
import { adminRouter } from '../../admin/admin.routes';
import { citizensRouter } from '../../citizens/citizens.routes';
import { civilizationRouter } from '../../civilization/civilization.routes';
import { civilizationService } from '../../civilization/civilization.service';
import { contributionsRouter } from '../../contributions/contributions.routes';
import { departmentsRouter } from '../../departments/departments.routes';
import { leaderboardRouter } from '../../leaderboard/leaderboard.routes';
import { projectsRouter } from '../../projects/projects.routes';
import { missionsRouter } from '../missions.routes';

function createPhase4TestApp() {
  const testApp = express();
  testApp.use(express.json());
  testApp.use(cookieParser());
  testApp.use(ensureCsrfCookie);
  testApp.get('/api/csrf', (req, res) => {
    res.json({ csrfToken: req.cookies?.[env.CSRF_COOKIE_NAME] });
  });
  testApp.use('/api', csrfMiddleware);
  testApp.use('/api/missions', missionsRouter);
  testApp.use('/api/citizens', citizensRouter);
  testApp.use('/api/contributions', contributionsRouter);
  testApp.use('/api/projects', projectsRouter);
  testApp.use('/api/leaderboard', leaderboardRouter);
  testApp.use('/api/achievements', achievementsRouter);
  testApp.use('/api/civilization', civilizationRouter);
  testApp.use('/api/activity', activityRouter);
  testApp.use('/api/departments', departmentsRouter);
  testApp.use('/api/admin', adminRouter);
  testApp.use('/api', notFoundHandler);
  testApp.use(errorHandler);
  return testApp;
}

describe('Phase 4 Civilization Progression integration', () => {
  const app = createPhase4TestApp();
  const suffix = Date.now();
  const createdUserIds: string[] = [];
  const createdMissionIds: string[] = [];
  const createdProjectIds: string[] = [];

  let userToken = '';
  let citizenAId = '';
  let citizenBToken = '';
  let citizenBId = '';
  let adminToken = '';
  let adminUserId = '';
  let csrfToken = '';
  let initialCitizenSeq = 0;
  let initialMissionSeq = 0;

  async function seedCitizen(opts: {
    email: string;
    role: 'USER' | 'ADMIN';
    departmentSlug: string;
    citizenId: string;
    username: string;
    colonyCredits?: number;
  }) {
    const user = await prisma.user.create({
      data: {
        email: opts.email,
        passwordHash: '$2a$12$dummyhashfortestingonly1234567890123456789012',
        emailVerified: true,
        role: opts.role,
      },
    });
    createdUserIds.push(user.id);

    const rawToken = generateRandomToken(24);
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const dept = await prisma.department.findUniqueOrThrow({
      where: { slug: opts.departmentSlug },
    });

    const citizen = await prisma.citizen.create({
      data: {
        citizenId: opts.citizenId,
        userId: user.id,
        username: opts.username,
        displayName: `Test ${opts.username}`,
        astronautType: 'engineer',
        suitColor: '#38bdf8',
        bio: 'Phase 4 integration test citizen.',
        departmentId: dept.id,
        profession: dept.professions[0],
        districtId: dept.districtId,
        buildingId: 'forge-fusion-reactor',
        positionX: 1,
        positionY: 0,
        positionZ: 1,
        currentActivity: 'Testing colony systems',
        colonyCredits: opts.colonyCredits ?? 150,
        isFoundingCitizen: true,
      },
    });

    return { user, citizen, rawToken };
  }

  beforeAll(async () => {
    const cSeq = await prisma.citizenSequence.findUnique({ where: { id: 1 } });
    initialCitizenSeq = cSeq?.lastValue ?? 0;
    const mSeq = await prisma.missionSequence.findUnique({ where: { id: 1 } });
    initialMissionSeq = mSeq?.lastValue ?? 8;

    const csrfRes = await request(app).get('/api/csrf');
    csrfToken = csrfRes.body.csrfToken;

    const a = await seedCitizen({
      email: `p4-eng-${suffix}@lunar.local`,
      role: 'USER',
      departmentSlug: 'ENGINEERING',
      citizenId: `LUN-${String(90001 + (suffix % 900)).padStart(5, '0')}`,
      username: `p4_eng_${suffix % 100000}`,
      colonyCredits: 100,
    });
    userToken = a.rawToken;
    citizenAId = a.citizen.citizenId;

    const b = await seedCitizen({
      email: `p4-bio-${suffix}@lunar.local`,
      role: 'USER',
      departmentSlug: 'BIOSCIENCE',
      citizenId: `LUN-${String(91001 + (suffix % 900)).padStart(5, '0')}`,
      username: `p4_bio_${suffix % 100000}`,
      colonyCredits: 100,
    });
    citizenBToken = b.rawToken;
    citizenBId = b.citizen.citizenId;

    const admin = await seedCitizen({
      email: `p4-admin-${suffix}@lunar.local`,
      role: 'ADMIN',
      departmentSlug: 'SECURITY',
      citizenId: `LUN-${String(92001 + (suffix % 900)).padStart(5, '0')}`,
      username: `p4_adm_${suffix % 100000}`,
      colonyCredits: 200,
    });
    adminToken = admin.rawToken;
    adminUserId = admin.user.id;
  });

  afterAll(async () => {
    const testStart = new Date(suffix - 5000);
    if (createdMissionIds.length > 0) {
      await prisma.mission.deleteMany({ where: { id: { in: createdMissionIds } } });
    }
    if (createdProjectIds.length > 0) {
      await prisma.colonyProject.deleteMany({ where: { id: { in: createdProjectIds } } });
    }
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.activityEvent.deleteMany({
      where: {
        OR: [
          { missionId: { in: createdMissionIds } },
          { projectId: { in: createdProjectIds } },
          { createdAt: { gte: testStart }, citizenId: null },
        ],
      },
    });
    await prisma.citizenSequence.upsert({
      where: { id: 1 },
      update: { lastValue: initialCitizenSeq },
      create: { id: 1, lastValue: initialCitizenSeq },
    });
    await prisma.missionSequence.upsert({
      where: { id: 1 },
      update: { lastValue: initialMissionSeq },
      create: { id: 1, lastValue: initialMissionSeq },
    });
    await prisma.$transaction((tx) => civilizationService.recalculateProgress(tx));
    await prisma.$disconnect();
  });

  function cookieHeader(sessionToken: string) {
    return `${env.SESSION_COOKIE_NAME}=${sessionToken}; ${env.CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  it('Enforces admin authorization on /api/admin/* and creates missions + projects cleanly', async () => {
    const nonAdminRes = await request(app)
      .post('/api/admin/missions')
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: 'Unauthorized Mission',
        description: 'Should be blocked with 403 for standard USER role.',
        category: 'ENGINEERING',
        districtId: 'FORGE',
        objectives: [{ title: 'Check array' }],
      });
    expect(nonAdminRes.status).toBe(403);

    const adminMissionRes = await request(app)
      .post('/api/admin/missions')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Test Individual Array Audit ${suffix}`,
        description: 'Verify Forge solar array voltage and log sensor calibration metrics.',
        category: 'ENGINEERING',
        missionType: 'INDIVIDUAL',
        difficulty: 'MEDIUM',
        departmentSlug: 'ENGINEERING',
        districtId: 'FORGE',
        buildingId: 'forge-fusion-reactor',
        maxParticipants: 1,
        objectives: [{ title: 'Verify power bus' }, { title: 'Log thermal reading' }],
      });
    expect(adminMissionRes.status).toBe(201);
    const createdMission = adminMissionRes.body.mission;
    createdMissionIds.push(createdMission.id);
    expect(createdMission.xpReward).toBe(150);
    expect(createdMission.ccReward).toBe(75);
  });

  it('Handles mission accept, department restriction, duplicate prevention, objective check, completion & rewards', async () => {
    const missionId = createdMissionIds[0];

    // Bioscience citizen B cannot accept Engineering-restricted mission
    const deptMismatch = await request(app)
      .post(`/api/missions/${missionId}/accept`)
      .set('Cookie', cookieHeader(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(deptMismatch.status).toBe(403);
    expect(deptMismatch.body.error.code).toBe('DEPARTMENT_MISMATCH');

    // Citizen A accepts mission
    const acceptRes = await request(app)
      .post(`/api/missions/${missionId}/accept`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.mission.myParticipation.status).toBe('ACTIVE');

    // Duplicate accept fails with 409
    const dupAccept = await request(app)
      .post(`/api/missions/${missionId}/accept`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(dupAccept.status).toBe(409);

    // Submitting without completing objectives fails with 400 OBJECTIVES_INCOMPLETE
    const incompleteSubmit = await request(app)
      .post(`/api/missions/${missionId}/submit`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'Trying to skip objectives.' });
    expect(incompleteSubmit.status).toBe(400);
    expect(incompleteSubmit.body.error.code).toBe('OBJECTIVES_INCOMPLETE');

    // Complete both objectives
    const objectives = acceptRes.body.mission.objectives as Array<{ id: string }>;
    for (const obj of objectives) {
      const progRes = await request(app)
        .post(`/api/missions/${missionId}/progress`)
        .set('Cookie', cookieHeader(userToken))
        .set('X-CSRF-Token', csrfToken)
        .send({ objectiveId: obj.id, completed: true });
      expect(progRes.status).toBe(200);
    }

    // Submit completion (even if client tries to sneak xpReward, strict schema rejects or ignores)
    const tamperedSubmit = await request(app)
      .post(`/api/missions/${missionId}/submit`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'All checks nominal.', xpReward: 999999 });
    expect(tamperedSubmit.status).toBe(400);

    const submitRes = await request(app)
      .post(`/api/missions/${missionId}/submit`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'Verified bus output at 482 kV and calibrated thermal sensors.' });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.outcome).toBe('COMPLETED');
    expect(submitRes.body.rewardsGranted).toEqual({ xp: 150, cc: 75 });
    expect(submitRes.body.unlockedAchievements.some((a: { id: string }) => a.id === 'FIRST_MISSION')).toBe(
      true
    );

    // Verify Citizen A progression updated in DB + User role stays USER
    const progRes = await request(app).get(`/api/citizens/${citizenAId}/progression`);
    expect(progRes.status).toBe(200);
    expect(progRes.body.progress.xp).toBe(150);
    expect(progRes.body.progress.level).toBeGreaterThanOrEqual(2);
    expect(progRes.body.colonyCredits).toBe(175);

    const userRow = await prisma.user.findFirst({
      where: { citizen: { citizenId: citizenAId } },
    });
    expect(userRow?.role).toBe('USER');
  });

  it('Enforces mission review workflow and blocks admin self-approval', async () => {
    const reviewMissionRes = await request(app)
      .post('/api/admin/missions')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Admin Review Security Audit ${suffix}`,
        description: 'Requires manual command approval before rewards release.',
        category: 'SECURITY',
        missionType: 'INDIVIDUAL',
        difficulty: 'HARD',
        districtId: 'NEXUS',
        requiresReview: true,
        objectives: [{ title: 'Submit perimeter report' }],
      });
    expect(reviewMissionRes.status).toBe(201);
    const reviewMission = reviewMissionRes.body.mission;
    createdMissionIds.push(reviewMission.id);

    // Admin participates and submits
    await request(app)
      .post(`/api/missions/${reviewMission.id}/accept`)
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({});

    await request(app)
      .post(`/api/missions/${reviewMission.id}/progress`)
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ objectiveId: reviewMission.objectives[0].id, completed: true });

    const submitRes = await request(app)
      .post(`/api/missions/${reviewMission.id}/submit`)
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'Security perimeter sweep complete.' });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.outcome).toBe('PENDING_REVIEW');
    expect(submitRes.body.rewardsGranted).toEqual({ xp: 0, cc: 0 });

    const submissionId = submitRes.body.mission.recentSubmissions[0].id;

    // Same admin cannot self-approve
    const selfReview = await request(app)
      .post(`/api/admin/missions/${reviewMission.id}/review`)
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ submissionId, decision: 'APPROVED' });
    expect(selfReview.status).toBe(403);
    expect(selfReview.body.error.code).toBe('SELF_REVIEW_FORBIDDEN');
    expect(adminUserId).toBeDefined();
  });

  it('Supports collaborative missions and project contributions with atomic district & civilization upgrades', async () => {
    const collabRes = await request(app)
      .post('/api/admin/missions')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Collab Relay Build ${suffix}`,
        description: 'Collaborative mission to reach 500 points together.',
        category: 'COMMUNICATIONS',
        missionType: 'COLLABORATIVE',
        difficulty: 'MEDIUM',
        districtId: 'BEACON',
        requiredContribution: 500,
        objectives: [{ title: 'Install relay module' }],
      });
    expect(collabRes.status).toBe(201);
    const collab = collabRes.body.mission;
    createdMissionIds.push(collab.id);

    // Citizen A & B both accept
    for (const tok of [userToken, citizenBToken]) {
      const a = await request(app)
        .post(`/api/missions/${collab.id}/accept`)
        .set('Cookie', cookieHeader(tok))
        .set('X-CSRF-Token', csrfToken)
        .send({});
      expect(a.status).toBe(200);

      await request(app)
        .post(`/api/missions/${collab.id}/progress`)
        .set('Cookie', cookieHeader(tok))
        .set('X-CSRF-Token', csrfToken)
        .send({ objectiveId: collab.objectives[0].id, completed: true });
    }

    // Citizen A logs batch (250 pts), Citizen B completes target (remaining 250 -> 500/500)
    const logA = await request(app)
      .post(`/api/missions/${collab.id}/submit`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'Mounted first transceiver wing.' });
    expect(logA.status).toBe(200);
    expect(logA.body.outcome).toBe('PROGRESS_LOGGED');

    const logB = await request(app)
      .post(`/api/missions/${collab.id}/submit`)
      .set('Cookie', cookieHeader(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'Completed secondary dish synchronization.' });
    expect(logB.status).toBe(200);
    expect(logB.body.outcome).toBe('COMPLETED');
    expect(logB.body.mission.status).toBe('COMPLETED');

    // Create a 500-pt Development Project and fulfill it using Citizen A's Colony Credits (50 CC -> 500 pts)
    const projCreate = await request(app)
      .post('/api/admin/projects')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Test Expansion Pod ${suffix}`,
        description: 'Build an auxiliary expansion node in Forge District.',
        districtId: 'FORGE',
        buildingId: 'forge-assembly-hangar',
        departmentSlug: 'ENGINEERING',
        contributionType: 'INFRASTRUCTURE',
        requiredContribution: 500,
        xpRewardPool: 200,
        ccRewardPool: 100,
      });
    expect(projCreate.status).toBe(201);
    const project = projCreate.body.project;
    createdProjectIds.push(project.id);

    // Contributing on a 3000-pt project with more CC than balance fails with 400 INSUFFICIENT_CREDITS
    const largeProjCreate = await request(app)
      .post('/api/admin/projects')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Large Test Reactor ${suffix}`,
        description: 'Large test project to verify CC balance guard.',
        districtId: 'FORGE',
        buildingId: 'forge-fusion-reactor',
        departmentSlug: 'ENGINEERING',
        requiredContribution: 5000,
      });
    expect(largeProjCreate.status).toBe(201);
    createdProjectIds.push(largeProjCreate.body.project.id);

    const tooMuchRes = await request(app)
      .post(`/api/projects/${largeProjCreate.body.project.id}/contribute`)
      .set('Cookie', cookieHeader(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ ccSpend: 250 });
    expect(tooMuchRes.status).toBe(400);
    expect(tooMuchRes.body.error.code).toBe('INSUFFICIENT_CREDITS');

    // Citizen A spends 50 CC (500 pts) to complete the 500-pt project and earn completion pool rewards
    const completeProjRes = await request(app)
      .post(`/api/projects/${project.id}/contribute`)
      .set('Cookie', cookieHeader(userToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ ccSpend: 50, note: 'Final hangar bay module delivery' });
    expect(completeProjRes.status).toBe(200);
    expect(completeProjRes.body.completedProject).toBe(true);
    expect(completeProjRes.body.project.status).toBe('COMPLETED');
    expect(completeProjRes.body.ccBonus).toBe(100);

    // Verify public endpoints: leaderboard, activity feed, civilization overview, departments
    const [lbRes, deptLbRes, civRes, actRes, deptOvRes, contribRes] = await Promise.all([
      request(app).get('/api/leaderboard?category=xp'),
      request(app).get('/api/leaderboard/departments'),
      request(app).get('/api/civilization/overview'),
      request(app).get('/api/activity'),
      request(app).get('/api/departments/ENGINEERING/overview'),
      request(app).get(`/api/contributions/citizen/${citizenAId}`),
    ]);

    expect(lbRes.status).toBe(200);
    expect(lbRes.body.entries.some((e: { citizenId: string }) => e.citizenId === citizenAId)).toBe(true);
    expect(lbRes.body.entries.every((e: { isDemo: boolean }) => e.isDemo === false)).toBe(true);
    expect(deptLbRes.status).toBe(200);
    expect(deptLbRes.body.departments).toHaveLength(6);
    expect(civRes.status).toBe(200);
    expect(civRes.body.stage).toBeGreaterThanOrEqual(1);
    expect(actRes.status).toBe(200);
    expect(actRes.body.events.length).toBeGreaterThan(0);
    expect(deptOvRes.status).toBe(200);
    expect(deptOvRes.body.overview.slug).toBe('ENGINEERING');
    expect(contribRes.status).toBe(200);
    expect(contribRes.body.contributions.length).toBeGreaterThan(0);
  });

  it('Allows admin to appoint department head and suspend mission participation', async () => {
    const headRes = await request(app)
      .post('/api/admin/departments/ENGINEERING/head')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ citizenId: citizenAId });
    expect(headRes.status).toBe(200);
    expect(headRes.body.headCitizen.citizenId).toBe(citizenAId);

    // Clear head cleanly for teardown
    await request(app)
      .post('/api/admin/departments/ENGINEERING/head')
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ citizenId: null });

    // Suspend Citizen B missions
    const suspRes = await request(app)
      .post(`/api/admin/citizens/${citizenBId}/suspend-missions`)
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ suspended: true, reason: 'Testing admin suspension guardrail' });
    expect(suspRes.status).toBe(200);
    expect(suspRes.body.missionSuspended).toBe(true);

    const blockedAccept = await request(app)
      .post('/api/missions/MSN-0002/accept')
      .set('Cookie', cookieHeader(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(blockedAccept.status).toBe(403);
    expect(blockedAccept.body.error.code).toBe('MISSION_SUSPENDED');
  });
});
