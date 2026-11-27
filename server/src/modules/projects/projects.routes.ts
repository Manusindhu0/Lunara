import { Router } from 'express';
import {
  authMiddleware,
  optionalAuthMiddleware,
  requireVerifiedEmail,
} from '../../middleware';
import { asyncHandler, ForbiddenError } from '../../utils/errors';
import { citizensRepository } from '../citizens/citizens.repository';
import { contributeProjectSchema, projectsService } from './projects.service';

export const projectsRouter = Router();

async function getViewerCitizenInternalId(userId?: string): Promise<string | null> {
  if (!userId) return null;
  const c = await citizensRepository.findByUserId(userId);
  return c?.id ?? null;
}

projectsRouter.get(
  '/',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const districtId = typeof req.query.districtId === 'string' ? req.query.districtId : undefined;
    const department = typeof req.query.department === 'string' ? req.query.department : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const viewerCitizenId = await getViewerCitizenInternalId(req.user?.id);
    const result = await projectsService.listProjects(
      { districtId, department, status },
      viewerCitizenId
    );
    res.json(result);
  })
);

projectsRouter.get(
  '/:id',
  optionalAuthMiddleware,
  asyncHandler(async (req, res) => {
    const viewerCitizenId = await getViewerCitizenInternalId(req.user?.id);
    const project = await projectsService.getProjectById(String(req.params.id), viewerCitizenId);
    res.json({ project });
  })
);

projectsRouter.get(
  '/:id/participants',
  asyncHandler(async (req, res) => {
    const result = await projectsService.getParticipants(String(req.params.id));
    res.json(result);
  })
);

projectsRouter.post(
  '/:id/contribute',
  authMiddleware,
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const citizen = await citizensRepository.findByUserId(req.user!.id);
    if (!citizen) {
      throw new ForbiddenError(
        'LUNAR citizenship is required to contribute to development projects',
        'CITIZENSHIP_REQUIRED'
      );
    }
    const body = contributeProjectSchema.parse(req.body);
    const result = await projectsService.contributeToProject(
      String(req.params.id),
      citizen.id,
      body
    );
    res.json(result);
  })
);

export default projectsRouter;
