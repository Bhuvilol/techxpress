import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ah } from '../utils/asyncHandler.js';
import { updateShowtimeSchema } from '../validators/showtime.schema.js';
import * as showtime from '../controllers/showtime.controller.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/', ah(showtime.adminGet));
router.put('/', validate({ body: updateShowtimeSchema }), ah(showtime.update));
router.post('/go', ah(showtime.go));
router.post('/reset', ah(showtime.reset));

export default router;
