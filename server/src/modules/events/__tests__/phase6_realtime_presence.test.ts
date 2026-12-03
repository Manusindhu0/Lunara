import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../../app';
import { env } from '../../../config/env';
import { prisma } from '../../../config/prisma';
import { generateRandomToken, sha256 } from '../../../utils/crypto';
import { presenceService } from '../../presence/presence.service';

interface ParsedSseEvent {
  id?: string;
  event: string;
  data: unknown;
}

class SseTestClient {
  public events: ParsedSseEvent[] = [];
  private req: http.ClientRequest | null = null;
  private res: http.IncomingMessage | null = null;
  private buffer = '';
  private waiters: Array<{
    eventName: string;
    predicate?: (data: unknown) => boolean;
    resolve: (ev: ParsedSseEvent) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  async connect(baseUrl: string, sessionToken: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const url = new URL('/api/sse/stream', baseUrl);
      const req = http.request(
        url,
        {
          method: 'GET',
          headers: {
            Cookie: `${env.SESSION_COOKIE_NAME}=${sessionToken}`,
            Accept: 'text/event-stream',
          },
        },
        (res) => {
          this.res = res;
          if (res.statusCode !== 200) {
            reject(new Error(`Expected 200 from SSE stream, got ${res.statusCode}`));
            return;
          }

          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            this.buffer += chunk;
            this.parseFrames();
          });

          this.waitForEvent('connected', undefined, 3000)
            .then(() => resolve())
            .catch(reject);
        }
      );

      req.on('error', (err) => {
        reject(err);
      });

      this.req = req;
      req.end();
    });
  }

  private parseFrames(): void {
    const frames = this.buffer.split('\n\n');
    this.buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const lines = frame.split('\n').filter((l) => l.trim().length > 0 && !l.startsWith(':'));
      if (lines.length === 0) continue;

      let id: string | undefined;
      let event = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith('id:')) {
          id = line.slice(3).trim();
        } else if (line.startsWith('event:')) {
          event = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) continue;
      const rawData = dataLines.join('\n');
      let parsed: unknown = rawData;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        // leave as raw string
      }

      const ev: ParsedSseEvent = { id, event, data: parsed };
      this.events.push(ev);

      for (let i = this.waiters.length - 1; i >= 0; i--) {
        const w = this.waiters[i];
        if (w.eventName === ev.event && (!w.predicate || w.predicate(ev.data))) {
          clearTimeout(w.timer);
          this.waiters.splice(i, 1);
          w.resolve(ev);
        }
      }
    }
  }

  waitForEvent(
    eventName: string,
    predicate?: (data: unknown) => boolean,
    timeoutMs = 5000
  ): Promise<ParsedSseEvent> {
    const existing = this.events.find(
      (ev) => ev.event === eventName && (!predicate || predicate(ev.data))
    );
    if (existing) {
      return Promise.resolve(existing);
    }

    return new Promise<ParsedSseEvent>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for SSE event "${eventName}" after ${timeoutMs}ms`));
      }, timeoutMs);

      this.waiters.push({ eventName, predicate, resolve, reject, timer });
    });
  }

  close(): void {
    for (const w of this.waiters) {
      clearTimeout(w.timer);
    }
    this.waiters = [];
    this.res?.destroy();
    this.req?.destroy();
    this.res = null;
    this.req = null;
  }
}

async function waitForCondition(
  check: () => Promise<boolean>,
  timeoutMs = 3000,
  intervalMs = 50
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

describe('Phase 6 Real-Time SSE, Presence, Announcements, Projects & Competition integration', () => {
  const suffix = Date.now();
  const createdUserIds: string[] = [];
  const createdCitizenIds: string[] = [];
  const createdEventIds: string[] = [];
  const createdAnnouncementIds: string[] = [];
  const createdProjectIds: string[] = [];
  const activeStreams: SseTestClient[] = [];

  let server: http.Server;
  let baseUrl = '';
  let csrfToken = '';

  let adminUserId = '';
  let adminToken = '';

  let citizenAId = '';
  let citizenAPublicId = '';
  let citizenAUserId = '';
  let citizenAToken = '';

  let citizenBId = '';
  let citizenAPartnerDeptSlug = '';
  let citizenBPublicId = '';
  let citizenBUserId = '';
  let citizenBToken = '';

  let citizenCId = '';
  let citizenCToken = '';

  async function seedUserWithCitizen(opts: {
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
        bio: 'Phase 6 realtime verifier citizen.',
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
        colonyCredits: opts.colonyCredits ?? 200,
      },
    });
    createdCitizenIds.push(citizen.id);

    const rawToken = generateRandomToken(24);
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    return { user, citizen, rawToken, dept };
  }

  function authCookies(token: string) {
    return `${env.SESSION_COOKIE_NAME}=${token}; ${env.CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral HTTP server');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const csrfRes = await request(app).get('/api/csrf');
    const setCookies = csrfRes.headers['set-cookie'] as string[] | undefined;
    const csrfPair = setCookies?.find((c) => c.startsWith(`${env.CSRF_COOKIE_NAME}=`));
    csrfToken = csrfPair ? csrfPair.split(';')[0].split('=')[1] : csrfRes.body.csrfToken;

    const short = String(suffix).slice(-4);
    const admin = await seedUserWithCitizen({
      email: `p6rt-admin-${suffix}@lunar.test`,
      role: 'ADMIN',
      departmentSlug: 'ENGINEERING',
      citizenId: `LUN-7${short}1`,
      username: `p6rtadmin_${short}`,
    });
    adminUserId = admin.user.id;
    adminToken = admin.rawToken;

    const a = await seedUserWithCitizen({
      email: `p6rt-a-${suffix}@lunar.test`,
      role: 'USER',
      departmentSlug: 'ENGINEERING',
      citizenId: `LUN-7${short}2`,
      username: `p6rta_${short}`,
      colonyCredits: 500,
    });
    citizenAId = a.citizen.id;
    citizenAPublicId = a.citizen.citizenId;
    citizenAUserId = a.user.id;
    citizenAToken = a.rawToken;
    citizenAPartnerDeptSlug = a.dept.slug;

    const b = await seedUserWithCitizen({
      email: `p6rt-b-${suffix}@lunar.test`,
      role: 'USER',
      departmentSlug: 'RESEARCH',
      citizenId: `LUN-7${short}3`,
      username: `p6rtb_${short}`,
      colonyCredits: 500,
    });
    citizenBId = b.citizen.id;
    citizenBPublicId = b.citizen.citizenId;
    citizenBUserId = b.user.id;
    citizenBToken = b.rawToken;

    const c = await seedUserWithCitizen({
      email: `p6rt-c-${suffix}@lunar.test`,
      role: 'USER',
      departmentSlug: 'SECURITY',
      citizenId: `LUN-7${short}4`,
      username: `p6rtc_${short}`,
    });
    citizenCId = c.citizen.id;
    citizenCToken = c.rawToken;
  });

  afterAll(async () => {
    for (const s of activeStreams) {
      s.close();
    }

    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    if (createdProjectIds.length > 0) {
      await prisma.rewardTransaction.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.activityEvent.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.contribution.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.projectParticipation.deleteMany({
        where: { projectId: { in: createdProjectIds } },
      });
      await prisma.colonyProject.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }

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

    if (createdAnnouncementIds.length > 0) {
      await prisma.activityEvent.deleteMany({
        where: {
          eventType: 'ANNOUNCEMENT_PUBLISHED',
          title: { contains: String(suffix) },
        },
      });
      await prisma.civilizationAnnouncement.deleteMany({
        where: { id: { in: createdAnnouncementIds } },
      });
    }

    if (createdCitizenIds.length > 0) {
      await prisma.contribution.deleteMany({
        where: { citizenId: { in: createdCitizenIds } },
      });
      await prisma.citizenPresence.deleteMany({
        where: { citizenId: { in: createdCitizenIds } },
      });
      await prisma.citizenAchievement.deleteMany({
        where: { citizenId: { in: createdCitizenIds } },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.adminAuditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  it('delivers real HTTP SSE objective_progress, event_completed, and notification across Citizen A and B', async () => {
    // 1. Unauthenticated SSE stream must return 401
    const unauthRes = await fetch(`${baseUrl}/api/sse/stream`);
    expect(unauthRes.status).toBe(401);

    // 2. Connect Citizen A and Citizen B over real HTTP SSE
    const streamA = new SseTestClient();
    const streamB = new SseTestClient();
    activeStreams.push(streamA, streamB);

    await streamA.connect(baseUrl, citizenAToken);
    await streamB.connect(baseUrl, citizenBToken);

    // 3. Create event and transition to REGISTRATION_OPEN
    const createRes = await request(app)
      .post('/api/events')
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Realtime SSE Relay ${suffix}`,
        description: 'Live multi-citizen SSE delivery verification event.',
        category: 'ENGINEERING',
        startsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
        endsAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
        registrationDeadline: new Date(Date.now() + 60 * 60_000).toISOString(),
        maxParticipants: 10,
        xpReward: 200,
        ccReward: 100,
        objectives: [
          {
            title: 'Deploy Relay Cells',
            objectiveType: 'INFRASTRUCTURE',
            targetCount: 10,
            sortOrder: 1,
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.event.id as string;
    const objectiveId = createRes.body.event.objectives[0].id as string;
    createdEventIds.push(eventId);

    for (const nextStatus of ['SCHEDULED', 'REGISTRATION_OPEN']) {
      const tr = await request(app)
        .patch(`/api/events/${eventId}/status`)
        .set('Cookie', authCookies(adminToken))
        .set('X-CSRF-Token', csrfToken)
        .send({ status: nextStatus });
      expect(tr.status).toBe(200);
    }

    // Register Citizen A and Citizen B
    const regA = await request(app)
      .post(`/api/events/${eventId}/register`)
      .set('Cookie', authCookies(citizenAToken))
      .set('X-CSRF-Token', csrfToken);
    expect(regA.status).toBe(201);

    const regB = await request(app)
      .post(`/api/events/${eventId}/register`)
      .set('Cookie', authCookies(citizenBToken))
      .set('X-CSRF-Token', csrfToken);
    expect(regB.status).toBe(201);

    // Transition to UPCOMING -> LIVE
    for (const nextStatus of ['UPCOMING', 'LIVE']) {
      const tr = await request(app)
        .patch(`/api/events/${eventId}/status`)
        .set('Cookie', authCookies(adminToken))
        .set('X-CSRF-Token', csrfToken)
        .send({ status: nextStatus });
      expect(tr.status).toBe(200);
    }

    // Citizen B submits partial contribution (4/10) -> Citizen A receives objective_progress in real time
    const contrib1 = await request(app)
      .post(`/api/events/${eventId}/contribute`)
      .set('Cookie', authCookies(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        objectiveId,
        quantity: 4,
        contributionType: 'INFRASTRUCTURE',
        notes: 'Batch 1',
      });
    expect(contrib1.status).toBe(201);

    const progressEv = await streamA.waitForEvent(
      'objective_progress',
      (data: any) => data?.eventId === eventId && data?.currentCount === 4
    );
    expect((progressEv.data as any).isCompleted).toBe(false);

    // Citizen B submits final contribution (6/10) -> completes objective & finalizes event ->
    // Citizen A receives objective_progress(isCompleted=true), event_completed, and notification SSE!
    const contrib2 = await request(app)
      .post(`/api/events/${eventId}/contribute`)
      .set('Cookie', authCookies(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        objectiveId,
        quantity: 6,
        contributionType: 'INFRASTRUCTURE',
        notes: 'Batch 2',
      });
    expect(contrib2.status).toBe(201);
    expect(contrib2.body.allObjectivesCompleted).toBe(true);

    const [progressDoneEv, completedEv, notifEv] = await Promise.all([
      streamA.waitForEvent(
        'objective_progress',
        (data: any) => data?.eventId === eventId && data?.currentCount === 10
      ),
      streamA.waitForEvent('event_completed', (data: any) => data?.eventId === eventId),
      streamA.waitForEvent(
        'notification',
        (data: any) => data?.type === 'EVENT_COMPLETED' && data?.metadata?.eventId === eventId
      ),
    ]);

    expect((progressDoneEv.data as any).isCompleted).toBe(true);
    expect((completedEv.data as any).eventId).toBe(eventId);
    expect((notifEv.data as any).type).toBe('EVENT_COMPLETED');

    streamA.close();
    streamB.close();
  });

  it('tracks multi-tab presence lifecycle, heartbeat fallback, public presence DTOs, and stale expiry', async () => {
    const tab1 = new SseTestClient();
    const tab2 = new SseTestClient();
    activeStreams.push(tab1, tab2);

    // Open Tab 1 -> sessionCount >= 1, ONLINE
    await tab1.connect(baseUrl, citizenAToken);

    await waitForCondition(async () => {
      const row = await prisma.citizenPresence.findUnique({ where: { citizenId: citizenAId } });
      return row?.status === 'ONLINE' && row.sessionCount >= 1;
    });
    const afterTab1 = await prisma.citizenPresence.findUniqueOrThrow({
      where: { citizenId: citizenAId },
    });
    const countAfterTab1 = afterTab1.sessionCount;

    // Open Tab 2 -> sessionCount increments, still ONLINE
    await tab2.connect(baseUrl, citizenAToken);
    await waitForCondition(async () => {
      const row = await prisma.citizenPresence.findUnique({ where: { citizenId: citizenAId } });
      return row?.sessionCount === countAfterTab1 + 1;
    });

    // Close Tab 1 -> sessionCount decrements, still ONLINE
    tab1.close();
    await waitForCondition(async () => {
      const row = await prisma.citizenPresence.findUnique({ where: { citizenId: citizenAId } });
      return row?.sessionCount === countAfterTab1 && row?.status === 'ONLINE';
    });

    // Public presence endpoint exposes counts and public citizen fields without sessionCount or tokens
    const onlineRes = await request(app).get('/api/presence/online');
    expect(onlineRes.status).toBe(200);
    expect(onlineRes.body.onlineCount).toBeGreaterThanOrEqual(1);
    expect(onlineRes.body.byDepartment[citizenAPartnerDeptSlug]).toBeGreaterThanOrEqual(1);
    const citizenAOnlineEntry = onlineRes.body.onlineCitizens.find(
      (c: any) => c.citizenId === citizenAPublicId
    );
    expect(citizenAOnlineEntry).toBeDefined();
    expect(citizenAOnlineEntry.sessionCount).toBeUndefined();
    expect(citizenAOnlineEntry.tokenHash).toBeUndefined();

    // Close Tab 2 -> sessionCount reaches 0 and status transitions to OFFLINE
    tab2.close();
    await waitForCondition(async () => {
      const row = await prisma.citizenPresence.findUnique({ where: { citizenId: citizenAId } });
      return row?.sessionCount === 0 && row?.status === 'OFFLINE';
    });

    // Citizen directory/profile public DTO maps OFFLINE within 15m as RECENTLY_ACTIVE without leaking sessionCount
    const profileRes = await request(app).get(`/api/citizens/${citizenAPublicId}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.citizen.presence.status).toBe('RECENTLY_ACTIVE');
    expect(profileRes.body.citizen.presence.sessionCount).toBeUndefined();

    // Heartbeat fallback sets Citizen C ONLINE
    const hbRes = await request(app)
      .post('/api/presence/heartbeat')
      .set('Cookie', authCookies(citizenCToken))
      .set('X-CSRF-Token', csrfToken);
    expect(hbRes.status).toBe(200);
    expect(hbRes.body.ok).toBe(true);
    expect(hbRes.body.presence.status).toBe('ONLINE');

    // Stale presence expiry: set Citizen C lastSeenAt > 10 minutes ago with sessionCount=0
    await prisma.citizenPresence.update({
      where: { citizenId: citizenCId },
      data: {
        lastSeenAt: new Date(Date.now() - 15 * 60 * 1000),
        sessionCount: 0,
        status: 'ONLINE',
      },
    });
    await presenceService.expireStalePresence();
    const expiredRow = await prisma.citizenPresence.findUniqueOrThrow({
      where: { citizenId: citizenCId },
    });
    expect(expiredRow.status).toBe('OFFLINE');
  });

  it('broadcasts announcement, project_progress/milestone, activity_feed, and filters /api/activity', async () => {
    const streamA = new SseTestClient();
    activeStreams.push(streamA);
    await streamA.connect(baseUrl, citizenAToken);

    // Non-admin blocked from creating announcement (403)
    const nonAdminAnn = await request(app)
      .post('/api/announcements')
      .set('Cookie', authCookies(citizenAToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Unauthorized Announcement ${suffix}`,
        body: 'Should be rejected by requireRole ADMIN.',
        publish: true,
      });
    expect(nonAdminAnn.status).toBe(403);

    // Admin creates draft announcement then publishes -> triggers SSE 'announcement' + activity event
    const createAnn = await request(app)
      .post('/api/announcements')
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Pinned Broadcast ${suffix}`,
        body: 'Emergency reactor telemetry calibration scheduled.',
        category: 'SYSTEM',
        isPinned: true,
        publish: false,
      });
    expect(createAnn.status).toBe(201);
    const announcementId = createAnn.body.announcement.id as string;
    createdAnnouncementIds.push(announcementId);

    const publishAnn = await request(app)
      .patch(`/api/announcements/${announcementId}/publish`)
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken);
    expect(publishAnn.status).toBe(200);

    const annEv = await streamA.waitForEvent(
      'announcement',
      (data: any) => data?.announcementId === announcementId
    );
    expect((annEv.data as any).title).toBe(`Pinned Broadcast ${suffix}`);

    const listAnn = await request(app).get('/api/announcements');
    expect(listAnn.status).toBe(200);
    const foundAnn = listAnn.body.announcements.find((a: any) => a.id === announcementId);
    expect(foundAnn).toBeDefined();
    expect(foundAnn.isPinned).toBe(true);

    // Project contribution crossing 25% and 50% milestones triggers SSE project_progress + project_milestone + ActivityEvent
    const dept = await prisma.department.findUniqueOrThrow({ where: { slug: 'ENGINEERING' } });
    const project = await prisma.colonyProject.create({
      data: {
        projectCode: `PRJ-P6-${String(suffix).slice(-5)}`,
        title: `Phase 6 SSE Solar Array ${suffix}`,
        description: 'Testing real-time project milestone SSE broadcasts.',
        districtId: 'SOLARIS',
        departmentId: dept.id,
        contributionType: 'ENERGY',
        status: 'ACTIVE',
        requiredContribution: 1000,
        currentContribution: 0,
        xpRewardPool: 200,
        ccRewardPool: 100,
      },
    });
    createdProjectIds.push(project.id);

    // 50 CC -> 500 points = 50% (crosses 25% and 50%!)
    const projContrib = await request(app)
      .post(`/api/projects/${project.projectCode}/contribute`)
      .set('Cookie', authCookies(citizenAToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ ccSpend: 50, note: 'Solar mirror batch' });
    expect(projContrib.status).toBe(200);

    const [projProgEv, projMile25, projMile50, actFeedEv] = await Promise.all([
      streamA.waitForEvent(
        'project_progress',
        (data: any) => data?.projectId === project.id && data?.percentage === 50
      ),
      streamA.waitForEvent(
        'project_milestone',
        (data: any) => data?.projectId === project.id && data?.milestone === 25
      ),
      streamA.waitForEvent(
        'project_milestone',
        (data: any) => data?.projectId === project.id && data?.milestone === 50
      ),
      streamA.waitForEvent(
        'activity_feed',
        (data: any) => data?.eventType === 'ANNOUNCEMENT_PUBLISHED'
      ),
    ]);
    expect((projProgEv.data as any).currentProgress).toBe(500);
    expect((projMile25.data as any).milestone).toBe(25);
    expect((projMile50.data as any).milestone).toBe(50);
    expect((actFeedEv.data as any).id).toBeDefined();

    // Check /api/activity?category=EVENTS + cursor pagination
    const actEventsPage1 = await request(app).get('/api/activity?category=EVENTS&limit=1');
    expect(actEventsPage1.status).toBe(200);
    expect(actEventsPage1.body.events.length).toBe(1);
    expect(actEventsPage1.body.events[0].eventType).toBe('ANNOUNCEMENT_PUBLISHED');
    expect(actEventsPage1.body.pagination.nextCursor).toBeTruthy();

    streamA.close();
  });

  it('computes accurate department competition rankings & activity and enforces event edge cases', async () => {
    // 1. Seed a verified DB contribution for Citizen B (RESEARCH) so competition reflects real DB totals
    const researchDept = await prisma.department.findUniqueOrThrow({ where: { slug: 'RESEARCH' } });
    await prisma.contribution.create({
      data: {
        citizenId: citizenBId,
        userId: citizenBUserId,
        departmentId: researchDept.id,
        districtId: researchDept.districtId,
        contributionType: 'RESEARCH',
        sourceType: 'MISSION',
        amount: 420,
        description: `Competition test contribution ${suffix}`,
        verificationStatus: 'VERIFIED',
      },
    });

    const compRes = await request(app).get('/api/departments/competition');
    expect(compRes.status).toBe(200);
    expect(Array.isArray(compRes.body.departments)).toBe(true);
    expect(compRes.body.departments.length).toBe(6);
    // Ranks must be 1..6 and weeklyContributions non-increasing
    for (let i = 0; i < compRes.body.departments.length; i++) {
      const d = compRes.body.departments[i];
      expect(d.rank).toBe(i + 1);
      if (i > 0) {
        const prev = compRes.body.departments[i - 1];
        expect(prev.weeklyContributions >= d.weeklyContributions).toBe(true);
        if (prev.weeklyContributions === d.weeklyContributions) {
          expect(prev.name.localeCompare(d.name)).toBeLessThanOrEqual(0);
        }
      }
    }

    const deptActRes = await request(app).get('/api/departments/RESEARCH/activity');
    expect(deptActRes.status).toBe(200);
    expect(deptActRes.body.activity.weeklyContributionTotal).toBeGreaterThanOrEqual(420);
    expect(Array.isArray(deptActRes.body.activity.recentContributions)).toBe(true);

    // 2. Edge cases: unauthorized status transition rejected (403)
    const pastDeadlineEvent = await request(app)
      .post('/api/events')
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: `Deadline Edge Case ${suffix}`,
        description: 'Testing registration deadline enforcement and discussion gating.',
        category: 'SECURITY',
        startsAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
        endsAt: new Date(Date.now() + 4 * 3600_000).toISOString(),
        registrationDeadline: new Date(Date.now() - 60_000).toISOString(),
        xpReward: 100,
        ccReward: 50,
        objectives: [
          {
            title: 'Perimeter Scan',
            objectiveType: 'SECURITY',
            targetCount: 5,
            sortOrder: 1,
          },
        ],
      });
    expect(pastDeadlineEvent.status).toBe(201);
    const edgeEventId = pastDeadlineEvent.body.event.id as string;
    createdEventIds.push(edgeEventId);

    const nonAdminStatus = await request(app)
      .patch(`/api/events/${edgeEventId}/status`)
      .set('Cookie', authCookies(citizenAToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'SCHEDULED' });
    expect(nonAdminStatus.status).toBe(403);

    // Invalid transition DRAFT -> LIVE rejected (400)
    const invalidTransition = await request(app)
      .patch(`/api/events/${edgeEventId}/status`)
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'LIVE' });
    expect(invalidTransition.status).toBe(400);

    // Move to REGISTRATION_OPEN -> expired deadline blocks registration (400)
    await request(app)
      .patch(`/api/events/${edgeEventId}/status`)
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'SCHEDULED' });
    await request(app)
      .patch(`/api/events/${edgeEventId}/status`)
      .set('Cookie', authCookies(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'REGISTRATION_OPEN' });

    const lateReg = await request(app)
      .post(`/api/events/${edgeEventId}/register`)
      .set('Cookie', authCookies(citizenAToken))
      .set('X-CSRF-Token', csrfToken);
    expect(lateReg.status).toBe(400);

    // Non-registered citizen blocked from discussion (403)
    const unregDiscussGet = await request(app)
      .get(`/api/events/${edgeEventId}/discussion`)
      .set('Cookie', authCookies(citizenCToken));
    expect(unregDiscussGet.status).toBe(403);

    const unregDiscussPost = await request(app)
      .post(`/api/events/${edgeEventId}/discussion`)
      .set('Cookie', authCookies(citizenCToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ content: 'Unauthorized chat attempt' });
    expect(unregDiscussPost.status).toBe(403);

    // Also verify results endpoint works cleanly
    const resultsRes = await request(app).get(`/api/events/${edgeEventId}/results`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.event.id).toBe(edgeEventId);
    expect(resultsRes.body.rewardsDistributed).toEqual({
      count: 0,
      totalXpGranted: 0,
      totalCcGranted: 0,
    });
  });
});
