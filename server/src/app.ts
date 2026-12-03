import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './config/prisma';
import {
  csrfMiddleware,
  ensureCsrfCookie,
  errorHandler,
  generalRateLimiter,
  issueCsrfCookie,
  notFoundHandler,
} from './middleware';
import { achievementsRouter } from './modules/achievements/achievements.routes';
import { activityRouter } from './modules/activity/activity.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { announcementsRouter } from './modules/announcements/announcements.routes';
import { authRouter } from './modules/auth/auth.routes';
import { citizenshipRouter, citizensRouter } from './modules/citizens/citizens.routes';
import { civilizationRouter } from './modules/civilization/civilization.routes';
import { contributionsRouter } from './modules/contributions/contributions.routes';
import { departmentsRouter } from './modules/departments/departments.routes';
import { eventsRouter } from './modules/events/events.routes';
import { instagramRouter } from './modules/instagram/instagram.routes';
import { leaderboardRouter } from './modules/leaderboard/leaderboard.routes';
import { missionsRouter } from './modules/missions/missions.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { presenceRouter } from './modules/presence/presence.routes';
import { projectsRouter } from './modules/projects/projects.routes';
import { referralsRouter } from './modules/referrals/referrals.routes';
import { sseRouter } from './modules/sse/sse.routes';
import { verificationRouter } from './modules/verification/verification.routes';
import { asyncHandler } from './utils/errors';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS origin not allowed: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(ensureCsrfCookie);
  app.use('/api', generalRateLimiter);

  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        database: 'connected',
        environment: env.NODE_ENV,
        mockVerificationEnabled: env.DEV_MOCK_VERIFICATION && !env.isProduction,
        timestamp: new Date().toISOString(),
      });
    })
  );

  app.get('/api/csrf', (req, res) => {
    const existing = req.cookies?.[env.CSRF_COOKIE_NAME];
    const csrfToken =
      typeof existing === 'string' && existing.length > 0 ? existing : issueCsrfCookie(res);
    res.json({ csrfToken });
  });

  // Protect all mutating /api/* routes with Origin/Referer + double-submit CSRF verification
  app.use('/api', csrfMiddleware);

  // MOUNT_POINT: auth-api -> mount /api/auth, /api/instagram, /api/verification routers here
  app.use('/api/auth', authRouter);
  app.use('/api/instagram', instagramRouter);
  app.use('/api/verification', verificationRouter);

  // MOUNT_POINT: colony-api -> mount /api/citizenship, /api/citizens, /api/departments routers here
  app.use('/api/citizenship', citizenshipRouter);
  app.use('/api/citizens', citizensRouter);
  app.use('/api/departments', departmentsRouter);

  // MOUNT_POINT: phase4-civilization -> missions, contributions, projects, progression, activity, admin
  app.use('/api/missions', missionsRouter);
  app.use('/api/contributions', contributionsRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/leaderboard', leaderboardRouter);
  app.use('/api/achievements', achievementsRouter);
  app.use('/api/civilization', civilizationRouter);
  app.use('/api/activity', activityRouter);
  app.use('/api/admin', adminRouter);

  // MOUNT_POINT: phase5-referrals -> referral attribution, recruitment dashboard & notifications
  app.use('/api/referrals', referralsRouter);
  app.use('/api/notifications', notificationsRouter);

  // MOUNT_POINT: phase6-events-presence -> events, sse, announcements, presence
  app.use('/api/events', eventsRouter);
  app.use('/api/sse', sseRouter);
  app.use('/api/announcements', announcementsRouter);
  app.use('/api/presence', presenceRouter);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
