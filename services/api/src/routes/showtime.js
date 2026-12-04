import { Router } from 'express';
import { ah } from '../utils/asyncHandler.js';
import * as showtime from '../controllers/showtime.controller.js';

// Public, read-only. The train site polls this as a fallback and reads it
// on load. Changes go through /api/admin/showtime.
const router = Router();
router.get('/', ah(showtime.getPublic));
export default router;
