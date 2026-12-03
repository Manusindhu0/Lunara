import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { env } from '../../../config/env';
import { prisma } from '../../../config/prisma';
import {
  csrfMiddleware,
  ensureCsrfCookie,
  errorHandler,
  notFoundHandler,
} from '../../../middleware';
import { generateRandomToken, sha256 } from '../../../utils/crypto';
import { sseManager } from '../../sse/sse.manager';
import { eventsRouter } from '../events.routes';
import { eventsService } from '../events.service';

function createEventsTestApp() {
  const testApp = express();
  testApp.use(express.json());
  testApp.use(cookieParser());
  testApp.use(ensureCsrfCookie);
  testApp.get('/api/csrf', (req, res) => {
    res.json({ csrfToken: req.cookies?.[env.CSRF_COOKIE_NAME] });
  });
  testApp.use('/api', csrfMiddleware);
  testApp.use('/api/events', eventsRouter);
  testApp.use('/api', notFoundHandler);
  testApp.use(errorHandler);
  return testApp;
}

describe('Phase 6 Events Backend integration', () => {
  const app = createEventsTestApp();
  const suffix = Date.now();
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let adminUserId = '';
  let adminToken = '';
  let citizenAId = '';
  let citizenAUserId = '';
  let citizenAToken = '';
  let citizenBId = '';
  let citizenBUserId = '';
  let citizenBToken = '';
  let citizenCId = '';
  let citizenCToken = '';
  let csrfToken = '';

  async function seedUserWithCitizen(opts: {
    email: string;
    role: 'USER' | 'ADMIN';
    departmentSlug: string;
    citizenId: string;
    username: string;
    online?: boolean;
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

    const dept = await prisma.department.findUniqueOrThrow({
      where: { slug: opts.departmentSlug },
    });

    const citizen = await prisma.citizen.create({
      data: {
        citizenId: opts.citizenId,
        userId: user.id,
        username: opts.username,
        displayName: `Test ${opts.username}`,
        astronautType: 'Explorer',
        suitColor: '#38bdf8',
        bio: 'Phase 6 event test citizen.',
        departmentId: dept.id,
        profession: dept.professions[0] ?? 'Engineer',
        districtId: dept.districtId,
        buildingId: 'COMMAND_HUB',
        positionX: 0,
        positionY: 0,
        positionZ: 0,
        rotationY: 0,
        currentActivity: 'Testing',
        xp: 0,
        level: 1,
        colonyCredits: 100,
      },
    });

    if (opts.online) {
      await prisma.citizenPresence.create({
        data: {
          citizenId: citizen.id,
          status: 'ONLINE',
          sessionCount: 1,
          lastSeenAt: new Date(),
        },
      });
    }

    const rawToken = generateRandomToken(24);
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    return { user, citizen, rawToken };
  }

  beforeAll(async () => {
    const csrfRes = await request(app).get('/api/csrf');
    const setCookies = csrfRes.headers['set-cookie'] as string[] | undefined;
    const csrfPair = setCookies?.find((c) => c.startsWith(`${env.CSRF_COOKIE_NAME}=`));
    csrfToken = csrfPair ? csrfPair.split(';')[0].split('=')[1] : csrfRes.body.csrfToken;

    const admin = await seedUserWithCitizen({
      email: `evt-admin-${suffix}@lunar.test`,
      role: 'ADMIN',
      departmentSlug: 'ENGINEERING',
      citizenId: `LUN-9${String(suffix).slice(-4)}1`,
      username: `evtadmin_${String(suffix).slice(-5)}`,
    });
    adminUserId = admin.user.id;
    adminToken = admin.rawToken;

    const a = await seedUserWithCitizen({
      email: `evt-a-${suffix}@lunar.test`,
      role: 'USER',
      departmentSlug: 'ENGINEERING',
      citizenId: `LUN-9${String(suffix).slice(-4)}2`,
      username: `evta_${String(suffix).slice(-5)}`,
      online: true,
    });
    citizenAId = a.citizen.id;
    citizenAUserId = a.user.id;
    citizenAToken = a.rawToken;

    const b = await seedUserWithCitizen({
      email: `evt-b-${suffix}@lunar.test`,
      role: 'USER',
      departmentSlug: 'RESEARCH',
      citizenId: `LUN-9${String(suffix).slice(-4)}3`,
      username: `evtb_${String(suffix).slice(-5)}`,
    });
    citizenBId = b.citizen.id;
    citizenBUserId = b.user.id;
    citizenBToken = b.rawToken;

    const c = await seedUserWithCitizen({
      email: `evt-c-${suffix}@lunar.test`,
      role: 'USER',
      departmentSlug: 'BIOSCIENCE',
      citizenId: `LUN-9${String(suffix).slice(-4)}4`,
      username: `evtc_${String(suffix).slice(-5)}`,
    });
    citizenCId = c.citizen.id;
    citizenCToken = c.rawToken;
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await prisma.rewardTransaction.deleteMany({
        where: { civilizationEventId: { in: createdEventIds } },
      });
      await prisma.activityEvent.deleteMany({
        where: { civilizationEventId: { in: createdEventIds } },
      });
      await prisma.eventReward.deleteMany({
        where: { eventId: { in: createdEventIds } },
      });
      await prisma.eventContribution.deleteMany({
        where: { eventId: { in: createdEventIds } },
      });
      await prisma.eventDiscussionMessage.deleteMany({
        where: { eventId: { in: createdEventIds } },
      });
      await prisma.eventRegistration.deleteMany({
        where: { eventId: { in: createdEventIds } },
      });
      await prisma.eventObjective.deleteMany({
        where: { eventId: { in: createdEventIds } },
      });
      await prisma.civilizationEvent.deleteMany({
        where: { id: { in: createdEventIds } },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.adminAuditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  function authedHeaders(token: string) {
    return {
      Cookie: `${env.SESSION_COOKIE_NAME}=${token}; ${env.CSRF_COOKIE_NAME}=${csrfToken}`,
      'X-CSRF-Token': csrfToken,
    };
  }

  it('enforces ADMIN role on createEvent and strict status transitions', async () => {
    const startsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();

    const payload = {
      title: `Helium-3 Harvest ${suffix}`,
      description: 'Colony-wide helium-3 extraction and storage initiative.',
      category: 'ENGINEERING',
      startsAt,
      endsAt,
      maxParticipants: 2,
      xpReward: 150,
      ccReward: 75,
      objectives: [
        {
          title: 'Extract Regolith Canisters',
          objectiveType: 'EXTRACTION',
          targetCount: 10,
        },
      ],
    };

    const nonAdminRes = await request(app)
      .post('/api/events')
      .set(authedHeaders(citizenAToken))
      .send(payload);
    expect(nonAdminRes.status).toBe(403);

    const createRes = await request(app)
      .post('/api/events')
      .set(authedHeaders(adminToken))
      .send(payload);
    expect(createRes.status).toBe(201);
    const created = createRes.body.event;
    createdEventIds.push(created.id);

    expect(created.slug).toBe(`helium-3-harvest-${suffix}`);
    expect(created.status).toBe('DRAFT');
    expect(created.objectives).toHaveLength(1);

    // Invalid jump: DRAFT -> LIVE
    const badJump = await request(app)
      .patch(`/api/events/${created.id}/status`)
      .set(authedHeaders(adminToken))
      .send({ status: 'LIVE' });
    expect(badJump.status).toBe(400);

    // Valid transition: DRAFT -> SCHEDULED -> REGISTRATION_OPEN
    const s1 = await request(app)
      .patch(`/api/events/${created.id}/status`)
      .set(authedHeaders(adminToken))
      .send({ status: 'SCHEDULED' });
    expect(s1.status).toBe(200);
    expect(s1.body.event.status).toBe('SCHEDULED');

    const s2 = await request(app)
      .patch(`/api/events/${created.id}/status`)
      .set(authedHeaders(adminToken))
      .send({ status: 'REGISTRATION_OPEN' });
    expect(s2.status).toBe(200);
    expect(s2.body.event.status).toBe('REGISTRATION_OPEN');

    const audit = await prisma.adminAuditLog.findFirst({
      where: { targetId: created.id, action: 'EVENT_STATUS_UPDATED' },
    });
    expect(audit).not.toBeNull();
  });

  it('handles registration capacity, waitlist promotion on cancellation, and mine filter', async () => {
    const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    const createRes = await request(app)
      .post('/api/events')
      .set(authedHeaders(adminToken))
      .send({
        title: `Waitlist Drill ${suffix}`,
        description: 'Testing strict capacity and automatic waitlist promotion.',
        category: 'SECURITY',
        status: 'REGISTRATION_OPEN',
        startsAt,
        endsAt,
        maxParticipants: 1,
        xpReward: 50,
        ccReward: 25,
        objectives: [{ title: 'Perimeter Check', objectiveType: 'PATROL', targetCount: 5 }],
      });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.event.id;
    createdEventIds.push(eventId);

    const regA = await request(app)
      .post(`/api/events/${eventId}/register`)
      .set(authedHeaders(citizenAToken));
    expect(regA.status).toBe(201);
    expect(regA.body.waitlisted).toBe(false);
    expect(regA.body.registration.status).toBe('REGISTERED');

    // Duplicate blocked
    const dupA = await request(app)
      .post(`/api/events/${eventId}/register`)
      .set(authedHeaders(citizenAToken));
    expect(dupA.status).toBe(409);

    // Citizen B gets waitlisted because maxParticipants=1
    const regB = await request(app)
      .post(`/api/events/${eventId}/register`)
      .set(authedHeaders(citizenBToken));
    expect(regB.status).toBe(201);
    expect(regB.body.waitlisted).toBe(true);
    expect(regB.body.registration.status).toBe('WAITLISTED');

    // ?mine=true returns this event for Citizen A
    const mineRes = await request(app)
      .get(`/api/events?mine=true&search=${encodeURIComponent(`Waitlist Drill ${suffix}`)}`)
      .set(authedHeaders(citizenAToken));
    expect(mineRes.status).toBe(200);
    expect(mineRes.body.events).toHaveLength(1);
    expect(mineRes.body.events[0].isRegistered).toBe(true);

    // Citizen A cancels -> Citizen B promoted to REGISTERED
    const cancelA = await request(app)
      .delete(`/api/events/${eventId}/register`)
      .set(authedHeaders(citizenAToken));
    expect(cancelA.status).toBe(200);
    expect(cancelA.body.cancelled).toBe(true);

    const bReg = await prisma.eventRegistration.findUnique({
      where: { eventId_citizenId: { eventId, citizenId: citizenBId } },
    });
    expect(bReg?.status).toBe('REGISTERED');

    const promoNotif = await prisma.notification.findFirst({
      where: {
        userId: citizenBUserId,
        type: 'EVENT_REGISTRATION',
        title: { contains: 'Spot Confirmed' },
      },
    });
    expect(promoNotif).not.toBeNull();
  });

  it('runs full live event lifecycle: discussion, contributions, SSE broadcasts, auto-finalization, idempotent rewards, leaderboard & hub', async () => {
    const startsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const endsAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();

    const createRes = await request(app)
      .post('/api/events')
      .set(authedHeaders(adminToken))
      .send({
        title: `Lunar Dome Assembly ${suffix}`,
        description: 'Joint engineering and research push to complete Dome Sector 4.',
        category: 'CIVILIZATION',
        status: 'REGISTRATION_OPEN',
        startsAt,
        endsAt,
        xpReward: 200,
        ccReward: 100,
        objectives: [
          {
            title: 'Deploy Structural Trusses',
            objectiveType: 'CONSTRUCTION',
            targetCount: 10,
            sortOrder: 0,
          },
          {
            title: 'Calibrate Atmospheric Sensors',
            objectiveType: 'CALIBRATION',
            targetCount: 5,
            sortOrder: 1,
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const event = createRes.body.event;
    createdEventIds.push(event.id);
    const obj1 = event.objectives[0];
    const obj2 = event.objectives[1];

    // Register Citizen A (online) and Citizen B
    await request(app).post(`/api/events/${event.id}/register`).set(authedHeaders(citizenAToken));
    await request(app).post(`/api/events/${event.id}/register`).set(authedHeaders(citizenBToken));

    // Citizen C is NOT registered -> blocked from discussion & contributing
    const unregDisc = await request(app)
      .get(`/api/events/${event.id}/discussion`)
      .set(authedHeaders(citizenCToken));
    expect(unregDisc.status).toBe(403);

    // Transition UPCOMING -> LIVE
    await request(app)
      .patch(`/api/events/${event.id}/status`)
      .set(authedHeaders(adminToken))
      .send({ status: 'UPCOMING' });
    const goLive = await request(app)
      .patch(`/api/events/${event.id}/status`)
      .set(authedHeaders(adminToken))
      .send({ status: 'LIVE' });
    expect(goLive.status).toBe(200);
    expect(goLive.body.event.status).toBe('LIVE');
    expect(new Date(goLive.body.event.startsAt).getTime()).toBeLessThanOrEqual(Date.now());

    // Discussion post by registered Citizen A
    const postMsg = await request(app)
      .post(`/api/events/${event.id}/discussion`)
      .set(authedHeaders(citizenAToken))
      .send({ content: 'Starting structural truss deployment at Sector 4!' });
    expect(postMsg.status).toBe(201);
    expect(postMsg.body.message.content).toContain('Sector 4');

    const getDisc = await request(app)
      .get(`/api/events/${event.id}/discussion`)
      .set(authedHeaders(citizenBToken));
    expect(getDisc.status).toBe(200);
    expect(getDisc.body.messages).toHaveLength(1);

    // getEvent includes onlineParticipantsCount >= 1 for Citizen A
    const detailRes = await request(app)
      .get(`/api/events/${event.slug}`)
      .set(authedHeaders(citizenAToken));
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.event.isRegistered).toBe(true);
    expect(detailRes.body.event.onlineParticipantsCount).toBeGreaterThanOrEqual(1);

    // Hub includes live event and aggregate fields
    const hubRes = await request(app).get('/api/events/hub');
    expect(hubRes.status).toBe(200);
    expect(hubRes.body.totalCitizens).toBeGreaterThanOrEqual(4);
    expect(typeof hubRes.body.completedEventsCount).toBe('number');
    expect(typeof hubRes.body.upcomingEventsCount).toBe('number');
    expect(typeof hubRes.body.totalCollectiveContributions).toBe('number');
    expect(Array.isArray(hubRes.body.recentContributions)).toBe(true);
    expect(hubRes.body.liveEvents.some((e: { id: string }) => e.id === event.id)).toBe(true);

    // Spy on SSE broadcasts
    const broadcastSpy = vi.spyOn(sseManager, 'broadcast');

    // Citizen A contributes 10 to obj1 (completes obj1)
    const c1 = await request(app)
      .post(`/api/events/${event.id}/contribute`)
      .set(authedHeaders(citizenAToken))
      .send({
        objectiveId: obj1.id,
        quantity: 10,
        contributionType: 'CONSTRUCTION',
        notes: 'All trusses bolted.',
      });
    expect(c1.status).toBe(201);
    expect(c1.body.objectiveProgress.currentCount).toBe(10);
    expect(c1.body.objectiveProgress.isCompleted).toBe(true);
    expect(c1.body.allObjectivesCompleted).toBe(false);

    // Citizen B contributes 5 to obj2 (completes ALL objectives -> auto-finalizes event!)
    const c2 = await request(app)
      .post(`/api/events/${event.id}/contribute`)
      .set(authedHeaders(citizenBToken))
      .send({
        objectiveId: obj2.id,
        quantity: 5,
        contributionType: 'CALIBRATION',
      });
    expect(c2.status).toBe(201);
    expect(c2.body.objectiveProgress.isCompleted).toBe(true);
    expect(c2.body.allObjectivesCompleted).toBe(true);

    const emittedEvents = broadcastSpy.mock.calls.map((call) => call[0].event);
    expect(emittedEvents).toContain('objective_progress');
    expect(emittedEvents).toContain('event_completed');
    broadcastSpy.mockRestore();

    // Verify event status is COMPLETED and rewards granted once
    const afterEvent = await prisma.civilizationEvent.findUniqueOrThrow({
      where: { id: event.id },
    });
    expect(afterEvent.status).toBe('COMPLETED');

    const [citizenAAfter, citizenBAfter, eventRewards, rewardTxs] = await Promise.all([
      prisma.citizen.findUniqueOrThrow({ where: { id: citizenAId } }),
      prisma.citizen.findUniqueOrThrow({ where: { id: citizenBId } }),
      prisma.eventReward.findMany({ where: { eventId: event.id } }),
      prisma.rewardTransaction.findMany({ where: { civilizationEventId: event.id } }),
    ]);

    expect(citizenAAfter.xp).toBe(200);
    expect(citizenAAfter.colonyCredits).toBe(200);
    expect(citizenBAfter.xp).toBe(200);
    expect(citizenBAfter.colonyCredits).toBe(200);
    expect(eventRewards).toHaveLength(2);
    expect(rewardTxs).toHaveLength(4); // 2 XP + 2 CC

    // Idempotent finalizeEvent call grants 0 extra rewards
    const secondFinalize = await eventsService.finalizeEvent(event.id, adminUserId);
    expect(secondFinalize.alreadyCompleted).toBe(true);
    expect(secondFinalize.rewardsGranted).toBe(0);

    // Leaderboard & Results
    const lbRes = await request(app).get(`/api/events/${event.id}/leaderboard`);
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.citizenRankings).toHaveLength(2);
    expect(lbRes.body.citizenRankings[0].citizenId).toContain('LUN-');
    expect(lbRes.body.citizenRankings[0].totalQuantity).toBe(10);
    expect(lbRes.body.departmentRankings).toHaveLength(2);
    expect(lbRes.body.departmentRankings[0].department.slug).toBe('ENGINEERING');

    const resultsRes = await request(app).get(`/api/events/${event.id}/results`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.winningDepartment.department.slug).toBe('ENGINEERING');
    expect(resultsRes.body.completedObjectivesCount).toBe(2);
    expect(resultsRes.body.rewardsDistributed.count).toBe(2);
    expect(resultsRes.body.rewardsDistributed.totalXpGranted).toBe(400);
    expect(resultsRes.body.rewardsDistributed.totalCcGranted).toBe(200);

    const hubAfterRes = await request(app).get('/api/events/hub');
    expect(hubAfterRes.status).toBe(200);
    expect(hubAfterRes.body.completedEventsCount).toBeGreaterThanOrEqual(1);
    expect(hubAfterRes.body.totalCollectiveContributions).toBeGreaterThanOrEqual(15);
  });
});
