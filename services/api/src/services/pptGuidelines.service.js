import { prisma } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { sendPptGuidelinesMail } from '../utils/mail.js';

export const PPT_GUIDELINES_EMAIL = 'PPT_GUIDELINES_EMAIL';
const SUBMISSION_DEADLINE = Date.parse('2026-12-01T12:00:00+05:30');
const sentFilter = {
  action: 'BROADCAST_SENT',
  entityType: 'User',
  details: { path: ['kind'], equals: PPT_GUIDELINES_EMAIL },
};

export const sendPptGuidelinesOnce = ({ teamId, leaderId, before = Infinity }) =>
  prisma.$transaction(async (tx) => {
    // Serialize the bulk job and finalization requests for the same leader.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${PPT_GUIDELINES_EMAIL}), hashtext(${leaderId}))`;
    if (Date.now() >= before) return { skipped: true };

    const team = await tx.team.findFirst({
      where: { id: teamId, status: 'FINALIZED', leaderId, leader: { role: 'STUDENT' } },
      select: { publicId: true, leader: { select: { email: true } } },
    });
    if (!team) return { skipped: true };

    const sent = await tx.auditLog.findFirst({
      where: { ...sentFilter, entityId: leaderId },
      select: { id: true },
    });
    if (sent) return { skipped: true };

    const email = team.leader.email;
    const result = await sendPptGuidelinesMail({ to: email });
    if (result.delivered) {
      await tx.auditLog.create({
        data: {
          action: 'BROADCAST_SENT',
          entityType: 'User',
          entityId: leaderId,
          details: { kind: PPT_GUIDELINES_EMAIL, email, team: team.publicId, messageId: result.id ?? null },
        },
      });
    }
    return result;
  }, { timeout: 25_000 });

export const notifyFinalizedTeamLeader = async ({ id, leaderId }) => {
  if (Date.now() >= SUBMISSION_DEADLINE) return;
  try {
    await sendPptGuidelinesOnce({ teamId: id, leaderId, before: SUBMISSION_DEADLINE });
  } catch (error) {
    // Finalization has already committed. Keep the response successful.
    logger.error('ppt-guidelines.notification-failed', { teamId: id, leaderId, error: error.message });
  }
};
