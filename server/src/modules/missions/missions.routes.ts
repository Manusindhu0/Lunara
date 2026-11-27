import { Router } from 'express';
import {
  authMiddleware,
  optionalAuthMiddleware,
  requireVerifiedEmail,
} from '../../middleware';
import { asyncHandler, ForbiddenError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import {
  listMissionsQuerySchema,
  submitMissionSchema,
  toggleObjectiveSchema,
} from './missions.schemas';
import { missionsService } from './missions.service';

export const missionsRouter = Router();

async function getViewerCitizenInternalId(userId?: string): Promise<string | null> {
  if (!userId) return null;
  const c = await citizensRepository.findByUserId(userId);
  return c?.id ?? null;
}

missionsRouter.get(
  '/',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const query = listMissionsQuerySchema.parse(req.query);
    const viewerCitizenId = await getViewerCitizenInternalId(req.user?.id);
    const result = await missionsService.listMissions(query, viewerCitizenId);
    res.json(result);
  })
);

missionsRouter.get(
  '/my',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const result = await missionsService.getMyMissions(citizen.id);
    res.json(result);
  })
);

missionsRouter.get(
  '/:id',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const viewerCitizenId = await getViewerCitizenInternalId(req.user?.id);
    const mission = await missionsService.getMissionById(String(req.params.id), viewerCitizenId);
    res.json({ mission });
  })
);

missionsRouter.get(
  '/:id/progress',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const viewerCitizenId = await getViewerCitizenInternalId(req.user?.id);
    const mission = await missionsService.getMissionById(String(req.params.id), viewerCitizenId);
    res.json({
      missionCode: mission.missionCode,
      status: mission.status,
      missionType: mission.missionType,
      requiredContribution: mission.requiredContribution,
      currentContribution: mission.currentContribution,
      remainingContribution: mission.remainingContribution,
      progressPercent: mission.progressPercent,
      participantCount: mission.participantCount,
      participants: mission.participants,
      objectives: mission.objectives,
      myParticipation: mission.myParticipation,
    });
  })
);

missionsRouter.post(
  '/:id/accept',
  authMiddleware,
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required to accept missions', 'CITIZENSHIP_REQUIRED');
    }
    const mission = await missionsService.acceptMission(String(req.params.id), citizen.id);
    res.json({ mission });
  })
);

missionsRouter.post(
  '/:id/abandon',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const mission = await missionsService.abandonMission(String(req.params.id), citizen.id);
    res.json({ mission });
  })
);

missionsRouter.post(
  '/:id/progress',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const body = toggleObjectiveSchema.parse(req.body);
    const mission = await missionsService.toggleObjectiveProgress(
      String(req.params.id),
      citizen.id,
      body.objectiveId,
      body.completed
    );
    res.json({ mission });
  })
);

missionsRouter.post(
  '/:id/submit',
  authMiddleware,
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError('LUNAR citizenship required', 'CITIZENSHIP_REQUIRED');
    }
    const body = submitMissionSchema.parse(req.body);
    const result = await missionsService.submitMission(String(req.params.id), citizen.id, body);
    res.json(result);
  })
);

export default missionsRouter;
