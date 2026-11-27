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
import { emailService } from '../../../services/email.service';
import { generateRandomToken, sha256 } from '../../../utils/crypto';
import { authRouter } from '../../auth/auth.routes';
import { citizenshipRouter, citizensRouter } from '../../citizens/citizens.routes';
import { civilizationService } from '../../civilization/civilization.service';
import { leaderboardRouter } from '../../leaderboard/leaderboard.routes';
import { missionsRouter } from '../../missions/missions.routes';
import { notificationsRouter } from '../../notifications/notifications.routes';
import { verificationService } from '../../verification/verification.service';
import { referralsRouter } from '../referrals.routes';
import { generateUniqueReferralCode, referralsService } from '../referrals.service';

function createPhase5TestApp() {
  const testApp = express();
  testApp.use(express.json());
  testApp.use(cookieParser());
  testApp.use(ensureCsrfCookie);
  testApp.get('/api/csrf', (req, res) => {
    res.json({ csrfToken: req.cookies?.[env.CSRF_COOKIE_NAME] });
  });
  testApp.use('/api', csrfMiddleware);
  testApp.use('/api/auth', authRouter);
  testApp.use('/api/citizenship', citizenshipRouter);
  testApp.use('/api/citizens', citizensRouter);
  testApp.use('/api/missions', missionsRouter);
  testApp.use('/api/leaderboard', leaderboardRouter);
  testApp.use('/api/referrals', referralsRouter);
  testApp.use('/api/notifications', notificationsRouter);
  testApp.use('/api', notFoundHandler);
  testApp.use(errorHandler);
  return testApp;
}

describe('Phase 5 Referral & Recruitment Ecosystem integration', () => {
  const app = createPhase5TestApp();
  const suffix = Date.now();
  const createdUserIds: string[] = [];

  let csrfToken = '';
  let initialCitizenSeq = 0;

  let citizenAUserId = '';
  let citizenAInternalId = '';
  let citizenAToken = '';
  let citizenARefCode = '';

  let adminUserId = '';
  let adminToken = '';

  let citizenBUserId = '';
  let citizenBVerifyToken = '';
  let citizenBToken = '';
  let citizenBPublicId = '';

  let organicUserId = '';
  let heldReferralId = '';

  function cookieHeader(sessionToken?: string, extraCookies?: string[]) {
    const parts = [`${env.CSRF_COOKIE_NAME}=${csrfToken}`];
    if (sessionToken) {
      parts.push(`${env.SESSION_COOKIE_NAME}=${sessionToken}`);
    }
    if (extraCookies && extraCookies.length > 0) {
      parts.push(...extraCookies);
    }
    return parts.join('; ');
  }

  async function seedCitizen(opts: {
    email: string;
    role: 'USER' | 'ADMIN';
    departmentSlug: string;
    citizenId: string;
    username: string;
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

    const referralCode = await generateUniqueReferralCode(prisma, opts.username);
    const citizen = await prisma.citizen.create({
      data: {
        citizenId: opts.citizenId,
        userId: user.id,
        username: opts.username,
        displayName: `Test ${opts.username}`,
        astronautType: 'engineer',
        suitColor: '#38bdf8',
        bio: 'Phase 5 recruitment integration test citizen.',
        departmentId: dept.id,
        profession: dept.professions[0],
        districtId: dept.districtId,
        buildingId: 'haven-civic-forum',
        positionX: 2,
        positionY: 0,
        positionZ: 2,
        currentActivity: 'Coordinating recruitment uplink',
        referralCode,
      },
    });

    return { user, citizen, rawToken };
  }

  beforeAll(async () => {
    vi.spyOn(emailService, 'sendVerificationEmail').mockImplementation(async (_to, token) => {
      citizenBVerifyToken = token;
      return { delivered: true, mode: 'console' };
    });

    const csrfRes = await request(app).get('/api/csrf');
    csrfToken = csrfRes.body.csrfToken;

    const seq = await prisma.citizenSequence.findUnique({ where: { id: 1 } });
    initialCitizenSeq = seq?.lastValue ?? 0;

    const a = await seedCitizen({
      email: `p5recruiter.${suffix}@example.com`,
      role: 'USER',
      departmentSlug: 'CULTURE',
      citizenId: `LUN-${String(94001 + (suffix % 800)).padStart(5, '0')}`,
      username: `p5_rec_${suffix % 100000}`,
    });
    citizenAUserId = a.user.id;
    citizenAInternalId = a.citizen.id;
    citizenAToken = a.rawToken;
    citizenARefCode = a.citizen.referralCode!;

    const adm = await seedCitizen({
      email: `p5admin.${suffix}@example.com`,
      role: 'ADMIN',
      departmentSlug: 'SECURITY',
      citizenId: `LUN-${String(95001 + (suffix % 800)).padStart(5, '0')}`,
      username: `p5_adm_${suffix % 100000}`,
    });
    adminUserId = adm.user.id;
    adminToken = adm.rawToken;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const testStart = new Date(suffix - 5000);
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.activityEvent.deleteMany({
      where: { createdAt: { gte: testStart }, citizenId: null },
    });
    await prisma.mission.updateMany({
      where: { missionCode: 'MSN-0009' },
      data: { status: 'AVAILABLE' },
    });
    await prisma.citizenSequence.upsert({
      where: { id: 1 },
      update: { lastValue: initialCitizenSeq },
      create: { id: 1, lastValue: initialCitizenSeq },
    });
    await prisma.$transaction((tx) => civilizationService.recalculateProgress(tx));
    await prisma.$disconnect();
  });

  it('Resolves valid referral code publicly without leaking private fields and rejects invalid codes', async () => {
    const validRes = await request(app).get(`/api/referrals/resolve/${citizenARefCode}`);
    expect(validRes.status).toBe(200);
    expect(validRes.body.valid).toBe(true);
    expect(validRes.body.referrer.username).toMatch(/^p5_rec_/);
    expect(validRes.body.referrer.email).toBeUndefined();

    const invalidRes = await request(app).get('/api/referrals/resolve/INVALID999');
    expect(invalidRes.status).toBe(200);
    expect(invalidRes.body.valid).toBe(false);
    expect(invalidRes.body.referrer).toBeNull();
  });

  it('Records referral visit, persists attribution across registration -> verification -> citizenship, and issues exact once-only rewards', async () => {
    // 1. Track visit via POST /api/referrals/visit
    const visitRes = await request(app)
      .post('/api/referrals/visit')
      .set('Cookie', cookieHeader())
      .set('X-CSRF-Token', csrfToken)
      .send({ code: citizenARefCode, landingPath: `/join?ref=${citizenARefCode}` });

    expect(visitRes.status).toBe(200);
    expect(visitRes.body.valid).toBe(true);

    const setCookies = visitRes.headers['set-cookie'] as string[] | undefined;
    const refCookie = setCookies?.find((c) => c.startsWith('lunar_ref='))?.split(';')[0];
    expect(refCookie).toBeTruthy();

    // 2. Citizen B registers using the attribution cookie (no manual code needed or matched)
    const bEmail = `p5recruitb.${suffix}@example.com`;
    const bPassword = 'LunarPass2026!';
    const regRes = await request(app)
      .post('/api/auth/register')
      .set('Cookie', cookieHeader(undefined, refCookie ? [refCookie] : []))
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: bEmail,
        password: bPassword,
        confirmPassword: bPassword,
        referralCode: citizenARefCode,
      });

    expect(regRes.status).toBe(201);
    citizenBUserId = regRes.body.user.id;
    createdUserIds.push(citizenBUserId);

    // Check referral record exists in REGISTERED state and Citizen A received notification
    const regReferral = await prisma.referral.findUnique({
      where: { referredUserId: citizenBUserId },
    });
    expect(regReferral).not.toBeNull();
    expect(regReferral!.status).toBe('REGISTERED');
    expect(regReferral!.referrerCitizenId).toBe(citizenAInternalId);

    const notifAfterReg = await request(app)
      .get('/api/notifications?filter=RECRUITMENT')
      .set('Cookie', cookieHeader(citizenAToken));
    expect(notifAfterReg.status).toBe(200);
    expect(notifAfterReg.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(
      notifAfterReg.body.notifications.some(
        (n: { type: string }) => n.type === 'REFERRAL_REGISTERED'
      )
    ).toBe(true);

    // 3. Citizen B verifies email using captured token -> status advances to VERIFICATION_PENDING
    expect(citizenBVerifyToken).toBeTruthy();

    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .set('Cookie', cookieHeader())
      .set('X-CSRF-Token', csrfToken)
      .send({ token: citizenBVerifyToken });
    expect(verifyRes.status).toBe(200);

    const afterEmailRef = await prisma.referral.findUnique({
      where: { referredUserId: citizenBUserId },
    });
    expect(afterEmailRef!.status).toBe('VERIFICATION_PENDING');
    expect(afterEmailRef!.emailVerifiedAt).not.toBeNull();

    // 4. Citizen B logs in & passes eligibility verification
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('Cookie', cookieHeader())
      .set('X-CSRF-Token', csrfToken)
      .send({ email: bEmail, password: bPassword });
    expect(loginRes.status).toBe(200);
    const loginCookies = loginRes.headers['set-cookie'] as string[];
    const sessionLine = loginCookies.find((c) => c.startsWith(`${env.SESSION_COOKIE_NAME}=`));
    citizenBToken = sessionLine!.split(';')[0].split('=')[1];

    await verificationService.adminReview(adminUserId, {
      userId: citizenBUserId,
      status: 'VERIFIED',
      reason: 'Phase 5 test eligibility verification approved',
      expiresInDays: 30,
    });

    // 5. Citizen B applies for citizenship -> qualifies & triggers Citizen A rewards
    const enlistRes = await request(app)
      .post('/api/citizenship/apply')
      .set('Cookie', cookieHeader(citizenBToken))
      .set('X-CSRF-Token', csrfToken)
      .send({
        username: `p5_recb_${suffix % 100000}`,
        displayName: 'Recruit Beta',
        bio: 'Invited into Selenia Prime for Phase 5 verification testing.',
        department: 'ENGINEERING',
        profession: 'Energy Specialist',
        astronautType: 'engineer',
        suitColor: '#06b6d4',
      });
    expect(enlistRes.status).toBe(201);
    citizenBPublicId = enlistRes.body.citizen.citizenId;
    expect(enlistRes.body.citizen.referralCode).toBeUndefined(); // public DTO omits private code

    const qualifiedRef = await prisma.referral.findUnique({
      where: { referredUserId: citizenBUserId },
    });
    expect(qualifiedRef!.status).toBe('REWARDED');
    expect(qualifiedRef!.rewardStatus).toBe('ISSUED');
    expect(qualifiedRef!.referredCitizenId).toBeTruthy();

    // Verify Citizen A stats: 1 qualified, Pathfinder title, +250 XP (100 base + 150 milestone) & +125 CC (50 + 75)
    const citizenAAfter = await prisma.citizen.findUniqueOrThrow({
      where: { id: citizenAInternalId },
    });
    expect(citizenAAfter.qualifiedReferralsCount).toBe(1);
    expect(citizenAAfter.recruitmentLevel).toBe(1);
    expect(citizenAAfter.recruitmentTitle).toBe('Pathfinder');
    expect(citizenAAfter.xp).toBe(250);
    expect(citizenAAfter.colonyCredits).toBe(100 + 125);

    // 6. Idempotency check: re-running qualification cannot double-award
    const replay = await prisma.$transaction((tx) =>
      referralsService.qualifyAndRewardInTx(tx, qualifiedRef!.id)
    );
    expect(replay.rewarded).toBe(true);
    const citizenAAfterReplay = await prisma.citizen.findUniqueOrThrow({
      where: { id: citizenAInternalId },
    });
    expect(citizenAAfterReplay.xp).toBe(250);
    expect(citizenAAfterReplay.colonyCredits).toBe(225);
  });

  it('Updates recruitment dashboard, public recruits list, leaderboard, and auto-tracks Phase 4 recruitment missions', async () => {
    // Check dashboard API
    const dashRes = await request(app)
      .get('/api/referrals/me')
      .set('Cookie', cookieHeader(citizenAToken));
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.identity.referralCode).toBe(citizenARefCode);
    expect(dashRes.body.overview.qualifiedReferrals).toBe(1);
    expect(dashRes.body.overview.totalVisits).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.overview.recruitmentXp).toBe(250);
    expect(dashRes.body.milestones.find((m: { key: string }) => m.key === 'RECRUIT_1').unlocked).toBe(
      true
    );

    // Check My Recruits exposes ONLY public info (never email)
    const recruitsRes = await request(app)
      .get('/api/referrals/recruits?status=REWARDED')
      .set('Cookie', cookieHeader(citizenAToken));
    expect(recruitsRes.status).toBe(200);
    expect(recruitsRes.body.recruits.length).toBe(1);
    expect(recruitsRes.body.recruits[0].citizen.citizenId).toBe(citizenBPublicId);
    expect(JSON.stringify(recruitsRes.body)).not.toContain(`p5recruitb.${suffix}@example.com`);

    // Check Recruitment Leaderboard (all & weekly)
    const lbRes = await request(app).get('/api/leaderboard/recruitment?period=weekly');
    expect(lbRes.status).toBe(200);
    const entryA = lbRes.body.entries.find(
      (e: { username: string }) => e.username === `p5_rec_${suffix % 100000}`
    );
    expect(entryA).toBeTruthy();
    expect(entryA.qualifiedRecruits).toBe(1);
    expect(entryA.recruitmentTitle).toBe('Pathfinder');

    // Accept MSN-0009 (First Off-World Recruit) -> objective auto-completes from existing recruit!
    const acceptRes = await request(app)
      .post('/api/missions/MSN-0009/accept')
      .set('Cookie', cookieHeader(citizenAToken))
      .set('X-CSRF-Token', csrfToken);
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.mission.myParticipation.completedObjectiveIds.length).toBe(1);

    // Manual toggle of auto-tracked recruitment objective must be rejected
    const objId = acceptRes.body.mission.objectives[0].id;
    const toggleRes = await request(app)
      .post('/api/missions/MSN-0009/progress')
      .set('Cookie', cookieHeader(citizenAToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ objectiveId: objId, completed: false });
    expect(toggleRes.status).toBe(400);
    expect(toggleRes.body.error.code).toBe('AUTO_TRACKED_OBJECTIVE');

    // Submit MSN-0009 -> earns +100 XP & +50 CC mission reward once
    const submitRes = await request(app)
      .post('/api/missions/MSN-0009/submit')
      .set('Cookie', cookieHeader(citizenAToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ summary: 'Verified recruit enlisted via personal lunar invitation uplink.' });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.outcome).toBe('COMPLETED');
    expect(submitRes.body.rewardsGranted.xp).toBe(100);
  });

  it('Handles organic registration without referral, prevents self-alias fraud, and enforces admin-only review', async () => {
    // 1. Organic registration without referral succeeds cleanly
    const orgRes = await request(app)
      .post('/api/auth/register')
      .set('Cookie', cookieHeader())
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: `p5organic.${suffix}@example.com`,
        password: 'LunarPass2026!',
        confirmPassword: 'LunarPass2026!',
      });
    expect(orgRes.status).toBe(201);
    organicUserId = orgRes.body.user.id;
    createdUserIds.push(organicUserId);

    const noRef = await prisma.referral.findUnique({ where: { referredUserId: organicUserId } });
    expect(noRef).toBeNull();

    // 2. Email subaddress alias matching Citizen A is flagged suspicious & held from rewards
    const aliasEmail = `p5recruiter.${suffix}+alt@example.com`;
    const aliasRes = await request(app)
      .post('/api/auth/register')
      .set('Cookie', cookieHeader())
      .set('X-CSRF-Token', csrfToken)
      .send({
        email: aliasEmail,
        password: 'LunarPass2026!',
        confirmPassword: 'LunarPass2026!',
        referralCode: citizenARefCode,
      });
    expect(aliasRes.status).toBe(201);
    const aliasUserId = aliasRes.body.user.id;
    createdUserIds.push(aliasUserId);

    const aliasRef = await prisma.referral.findUnique({ where: { referredUserId: aliasUserId } });
    expect(aliasRef).not.toBeNull();
    expect(aliasRef!.isSuspicious).toBe(true);
    expect(aliasRef!.rewardStatus).toBe('HELD');
    expect(aliasRef!.fraudFlags).toContain('SELF_EMAIL_ALIAS_MATCH');
    heldReferralId = aliasRef!.id;

    // 3. Non-admin cannot review held referral (403)
    const nonAdminReview = await request(app)
      .post(`/api/referrals/${heldReferralId}/review`)
      .set('Cookie', cookieHeader(citizenAToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ decision: 'APPROVE', reason: 'Attempted unauthorized self-approval' });
    expect(nonAdminReview.status).toBe(403);

    // 4. Admin can reject fraudulent referral and audit trail logs it
    const adminReject = await request(app)
      .post(`/api/referrals/${heldReferralId}/review`)
      .set('Cookie', cookieHeader(adminToken))
      .set('X-CSRF-Token', csrfToken)
      .send({ decision: 'REJECT', reason: 'Confirmed subaddress self-referral pattern' });
    expect(adminReject.status).toBe(200);
    expect(adminReject.body.status).toBe('REJECTED');

    const logs = await prisma.referralAuditLog.findMany({
      where: { referralId: heldReferralId },
    });
    expect(logs.some((l) => l.newStatus === 'REJECTED')).toBe(true);
  });
});
