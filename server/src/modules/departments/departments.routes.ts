import { Router } from 'express';
import { asyncHandler } from '../../utils/errors';
import { departmentsController } from './departments.controller';
import { departmentsService } from './departments.service';

export const departmentsRouter = Router();

departmentsRouter.get(
  '/',
  asyncHandler((req, res) => departmentsController.list(req, res))
);

departmentsRouter.get(
  '/overviews',
  asyncHandler(async (_req, res) => {
    const overviews = await departmentsService.getAllDepartmentOverviews();
    res.json({ overviews });
  })
);

departmentsRouter.get(
  '/competition',
  asyncHandler(async (_req, res) => {
    const competition = await departmentsService.getDepartmentCompetition();
    res.json(competition);
  })
);

departmentsRouter.get(
  '/:slug/overview',
  asyncHandler(async (req, res) => {
    const overview = await departmentsService.getDepartmentOverview(String(req.params.slug));
    res.json({ overview });
  })
);

departmentsRouter.get(
  '/:slug/activity',
  asyncHandler(async (req, res) => {
    const activity = await departmentsService.getDepartmentActivity(String(req.params.slug));
    res.json({ activity });
  })
);

departmentsRouter.get(
  '/:slug',
  asyncHandler((req, res) => departmentsController.getBySlug(req, res))
);

export default departmentsRouter;
