import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ah } from '../utils/asyncHandler.js';
import { setVoteEligibleSchema, setVoteOpenSchema } from '../validators/vote.schema.js';
import * as vote from '../controllers/vote.controller.js';

// Admin audience vote. Mounted at /api/admin/vote.
const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/', ah(vote.getAdmin));
router.put('/eligible', validate({ body: setVoteEligibleSchema }), ah(vote.setEligible));
router.patch('/', validate({ body: setVoteOpenSchema }), ah(vote.setOpen));

export default router;
