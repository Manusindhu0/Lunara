import { Router } from 'express';
import { authMiddleware } from '../../middleware';
import { asyncHandler, NotFoundError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import { presenceService } from '../presence/presence.service';
import { sseManager } from './sse.manager';

export const sseRouter = Router();

sseRouter.get(
  '/stream',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new NotFoundError('Citizen profile not found', 'CITIZEN_NOT_FOUND');
    }

    await presenceService.expireStalePresence().catch((err) => {
      console.error('Failed to expire stale CitizenPresence:', err);
    });
    await presenceService.recordConnect(citizen.id);

    sseManager.addClient(citizen.id, res);

    res.on('close', () => {
      void presenceService.recordDisconnect(citizen.id).catch((err) => {
        console.error('Failed to update CitizenPresence on SSE close:', err);
      });
    });
  })
);

sseRouter.get(
  '/online-count',
  asyncHandler(async (_req, res) => {
    // Presence is database-backed so this remains correct after a restart or
    // when requests are served by a different backend instance.
    await presenceService.expireStalePresence();
    res.json({ count: await presenceService.getOnlineCount() });
  })
);
