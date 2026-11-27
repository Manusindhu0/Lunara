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
  '/:slug/overview',
  asyncHandler(async (req, res) => {
    const overview = await departmentsService.getDepartmentOverview(String(req.params.slug));
    res.json({ overview });
  })
);

departmentsRouter.get(
  '/:slug',
  asyncHandler((req, res) => departmentsController.getBySlug(req, res))
);

export default departmentsRouter;
