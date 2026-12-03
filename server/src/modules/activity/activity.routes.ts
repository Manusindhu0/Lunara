import type { ActivityEventType } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/errors';
import {
  activityBus,
  activityService,
  type ActivityCategory,
  type ActivityEventDTO,
} from './activity.service';

export const activityRouter = Router();

const VALID_CATEGORIES = new Set<ActivityCategory>([
  'ALL',
  'MISSIONS',
  'RECRUITMENT',
  'CONTRIBUTIONS',
  'PROJECTS',
  'ACHIEVEMENTS',
  'EVENTS',
]);

activityRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const cursor =
      typeof req.query.cursor === 'string' && req.query.cursor.trim()
        ? req.query.cursor.trim()
        : undefined;
    const rawCategory =
      typeof req.query.category === 'string' ? req.query.category.toUpperCase() : undefined;
    const category =
      rawCategory && VALID_CATEGORIES.has(rawCategory as ActivityCategory)
        ? (rawCategory as ActivityCategory)
        : undefined;
    const eventType =
      typeof req.query.eventType === 'string' && req.query.eventType !== 'ALL'
        ? (req.query.eventType as ActivityEventType)
        : undefined;
    const districtId =
      typeof req.query.districtId === 'string' && req.query.districtId !== 'ALL'
        ? req.query.districtId
        : undefined;
    const citizenId =
      typeof req.query.citizenId === 'string' && req.query.citizenId.trim()
        ? req.query.citizenId.trim()
        : undefined;

    const result = await activityService.listEvents({
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 25,
      cursor,
      category,
      eventType,
      districtId,
      citizenId,
    });
    res.json(result);
  })
);

// Server-Sent Events (SSE) stream for live civilization updates
activityRouter.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);

  const onActivity = (event: ActivityEventDTO) => {
    res.write(`event: activity\ndata: ${JSON.stringify(event)}\n\n`);
  };

  activityBus.on('activity', onActivity);

  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    activityBus.off('activity', onActivity);
    res.end();
  });
});

export default activityRouter;
