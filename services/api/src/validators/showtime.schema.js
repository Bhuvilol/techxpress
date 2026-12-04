import { z } from 'zod';
import { COUNTDOWN_MAX } from '../services/showtime.service.js';

export const updateShowtimeSchema = z
  .object({
    enabled: z.boolean().optional(),
    countdownSeconds: z.coerce.number().int().positive().max(COUNTDOWN_MAX).optional(),
  })
  .refine((v) => v.enabled !== undefined || v.countdownSeconds !== undefined, {
    message: 'Nothing to update',
  });
