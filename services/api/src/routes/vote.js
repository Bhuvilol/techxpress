import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { voteLimiter } from '../middleware/rateLimit.js';
import { ah } from '../utils/asyncHandler.js';
import { castVoteSchema } from '../validators/vote.schema.js';
import * as vote from '../controllers/vote.controller.js';

// Public audience vote (no login). Mounted at /api/vote.
const router = Router();

router.get('/', ah(vote.getForVoter));
router.get('/attestation/challenge', ah(vote.getAttestationChallenge));
router.post('/', voteLimiter, validate({ body: castVoteSchema }), ah(vote.cast));

export default router;
