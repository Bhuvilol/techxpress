import { showtimeService, buildPublicState } from '../services/showtime.service.js';
import { auditService } from '../services/audit.service.js';
import { emitShowtimeState } from '../realtime/emitter.js';

// Public: what the train site needs to run (or skip) the show.
export const getPublic = async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await showtimeService.getPublicState());
};

// Admin: full row for the portal's Showtime page.
export const adminGet = async (_req, res) => {
  const row = await showtimeService.getRow();
  res.json({ showtime: { ...buildPublicState(row), updatedAt: row.updatedAt } });
};

const broadcast = async () => emitShowtimeState(await showtimeService.getPublicState());

export const update = async (req, res) => {
  const row = await showtimeService.update(req.body, req.user.id);
  auditService.record({
    actorId: req.user.id,
    action: 'SHOWTIME_UPDATED',
    entityType: 'ShowState',
    entityId: row.id,
    details: req.body,
  });
  await broadcast();
  res.json({ showtime: buildPublicState(row) });
};

export const go = async (req, res) => {
  const row = await showtimeService.go(req.user.id);
  auditService.record({
    actorId: req.user.id,
    action: 'SHOWTIME_STARTED',
    entityType: 'ShowState',
    entityId: row.id,
    details: { countdownSeconds: row.countdownSeconds, startedAt: row.startedAt },
  });
  await broadcast();
  res.json({ showtime: buildPublicState(row) });
};

export const reset = async (req, res) => {
  const row = await showtimeService.reset(req.user.id);
  auditService.record({
    actorId: req.user.id,
    action: 'SHOWTIME_RESET',
    entityType: 'ShowState',
    entityId: row.id,
    details: {},
  });
  await broadcast();
  res.json({ showtime: buildPublicState(row) });
};
