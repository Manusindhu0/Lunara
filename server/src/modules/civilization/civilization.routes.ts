import { Router } from 'express';
import { asyncHandler } from '../../utils/errors';
import { civilizationService } from './civilization.service';

export const civilizationRouter = Router();

civilizationRouter.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const overview = await civilizationService.getOverview();
    res.json(overview);
  })
);

civilizationRouter.get(
  '/districts',
  asyncHandler(async (_req, res) => {
    const districts = await civilizationService.listDistrictDevelopments();
    res.json({ districts });
  })
);

civilizationRouter.get(
  '/history',
  asyncHandler(async (req, res) => {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
    const history = await civilizationService.getHistory(Number.isFinite(limit) ? limit : 30);
    res.json(history);
  })
);

export default civilizationRouter;
