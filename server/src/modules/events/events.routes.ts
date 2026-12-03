import { Router } from 'express';
import {
  authMiddleware,
  optionalAuthMiddleware,
  requireRole,
} from '../../middleware';
import { asyncHandler, ForbiddenError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import {
  contributeSchema,
  createEventSchema,
  discussionQuerySchema,
  listEventsQuerySchema,
  postMessageSchema,
  updateEventStatusSchema,
} from './events.schemas';
import { eventsService } from './events.service';

export const eventsRouter = Router();

async function getViewerCitizenId(userId?: string): Promise<string | null> {
  if (!userId) return null;
  const citizen = await citizensRepository.findByUserId(userId);
  return citizen?.id ?? null;
}

// GET /api/events — list events (public + optional auth)
eventsRouter.get(
  '/',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const query = listEventsQuerySchema.parse(req.query);
    const viewerCitizenId = await getViewerCitizenId(req.user?.id);
    const result = await eventsService.listEvents(query, viewerCitizenId);
    res.json(result);
  })
);

// GET /api/events/hub — civilization hub stats (public + optional auth)
eventsRouter.get(
  '/hub',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const viewerCitizenId = await getViewerCitizenId(req.user?.id);
    const hub = await eventsService.getCivilizationHub(viewerCitizenId);
    res.json(hub);
  })
);

// POST /api/events — create event (ADMIN only)
eventsRouter.post(
  '/',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const input = createEventSchema.parse(req.body);
    const event = await eventsService.createEvent(req.user!.id, input);
    res.status(201).json({ event });
  })
);

// GET /api/events/:id — get single event (public + optional auth)
eventsRouter.get(
  '/:id',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const viewerCitizenId = await getViewerCitizenId(req.user?.id);
    const event = await eventsService.getEvent(String(req.params.id), viewerCitizenId);
    res.json({ event });
  })
);

// PATCH /api/events/:id/status — update event status (ADMIN only)
eventsRouter.patch(
  '/:id/status',
  authMiddleware,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { status, reason } = updateEventStatusSchema.parse(req.body);
    const event = await eventsService.updateEventStatus(
      String(req.params.id),
      status,
      req.user!.id,
      reason
    );
    res.json({ event });
  })
);

// POST /api/events/:id/register — register for event (auth required)
eventsRouter.post(
  '/:id/register',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required to register for events', 'CITIZENSHIP_REQUIRED');
    }
    const result = await eventsService.registerForEvent(String(req.params.id), citizen.id);
    res.status(201).json(result);
  })
);

// DELETE /api/events/:id/register — cancel registration (auth required)
eventsRouter.delete(
  '/:id/register',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const result = await eventsService.cancelRegistration(String(req.params.id), citizen.id);
    res.json(result);
  })
);

// POST /api/events/:id/contribute — submit contribution (auth required)
eventsRouter.post(
  '/:id/contribute',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required to contribute to events', 'CITIZENSHIP_REQUIRED');
    }
    const input = contributeSchema.parse(req.body);
    const result = await eventsService.submitContribution(String(req.params.id), citizen.id, input);
    res.status(201).json(result);
  })
);

// GET /api/events/:id/leaderboard — event leaderboard (public)
eventsRouter.get(
  '/:id/leaderboard',
  asyncHandler(async (req, res) => {
    const result = await eventsService.getEventLeaderboard(String(req.params.id));
    res.json(result);
  })
);

// GET /api/events/:id/results — event results summary (public)
eventsRouter.get(
  '/:id/results',
  asyncHandler(async (req, res) => {
    const result = await eventsService.getEventResults(String(req.params.id));
    res.json(result);
  })
);

// GET /api/events/:id/discussion — event discussion (auth + must be registered)
eventsRouter.get(
  '/:id/discussion',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const params = discussionQuerySchema.parse(req.query);
    const result = await eventsService.getEventDiscussion(
      String(req.params.id),
      citizen.id,
      params
    );
    res.json(result);
  })
);

// POST /api/events/:id/discussion — post discussion message (auth + must be registered)
eventsRouter.post(
  '/:id/discussion',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const { content } = postMessageSchema.parse(req.body);
    const message = await eventsService.postDiscussionMessage(
      String(req.params.id),
      citizen.id,
      content
    );
    res.status(201).json({ message });
  })
);
