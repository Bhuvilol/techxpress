import { prisma } from '../config/db.js';
import { Conflict } from '../utils/errors.js';

// ─────────────────────────────────────────────────────────────────────────────
// SHOWTIME: the opening show on the train site.
//
// The admin presses GO on the portal. That stamps startedAt with the server's
// clock, and every site visitor counts down from that one moment, so all
// devices stay in step. Late joiners compute the phase from startedAt.
// reset() clears startedAt (back to the normal opening). enabled = false
// turns the whole show off, whatever startedAt says.
// ─────────────────────────────────────────────────────────────────────────────

export const SHOWTIME_ID = 'showtime';
export const COUNTDOWN_MAX = 7200;

// What visitors may see. No actor ids, no audit data.
export const buildPublicState = (row, now = new Date()) => ({
  enabled: row.enabled,
  countdownSeconds: row.countdownSeconds,
  startedAt: row.enabled && row.startedAt ? row.startedAt.toISOString() : null,
  serverNow: now.toISOString(),
});

const ensureRow = () =>
  prisma.showState.upsert({
    where: { id: SHOWTIME_ID },
    update: {},
    create: { id: SHOWTIME_ID },
  });

export const showtimeService = {
  async getRow() {
    return ensureRow();
  },

  async getPublicState() {
    return buildPublicState(await ensureRow());
  },

  async update({ enabled, countdownSeconds }, actorId) {
    await ensureRow();
    const data = { updatedById: actorId ?? null };
    if (enabled !== undefined) data.enabled = enabled;
    if (countdownSeconds !== undefined) data.countdownSeconds = countdownSeconds;
    return prisma.showState.update({ where: { id: SHOWTIME_ID }, data });
  },

  // GO: start the show now. Refuses while switched off, so the admin sees why.
  async go(actorId) {
    const row = await ensureRow();
    if (!row.enabled) throw Conflict('The showtime is switched off. Switch it on first.');
    return prisma.showState.update({
      where: { id: SHOWTIME_ID },
      data: { startedAt: new Date(), updatedById: actorId ?? null },
    });
  },

  // Back to idle. Visitors on the site drop out of the show immediately.
  async reset(actorId) {
    await ensureRow();
    return prisma.showState.update({
      where: { id: SHOWTIME_ID },
      data: { startedAt: null, updatedById: actorId ?? null },
    });
  },
};
