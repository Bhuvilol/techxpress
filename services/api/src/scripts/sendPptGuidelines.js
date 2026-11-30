// One-off: email the PPT template & submission guidelines to the LEADER of
// every FINALIZED team (one email per team; the leader submits the PPT). Runs as a Cloud Run job on the API image (same env
// and secrets as the service), see docs/RUNBOOK.md.
//
//   MODE=dry-run  (default) list who would get it; sends nothing
//   MODE=test     send one copy to TEST_TO only (to check how it looks)
//   MODE=send     send to everyone not already sent
//
// Re-runnable: each delivered email is recorded in the audit log
// (BROADCAST_SENT, details.kind = PPT_GUIDELINES_EMAIL), and anyone already recorded is
// skipped, so a run that stops halfway can simply be started again.

import { prisma } from '../config/db.js';
import { sendPptGuidelinesMail } from '../utils/mail.js';

import { PPT_GUIDELINES_EMAIL, sendPptGuidelinesOnce } from '../services/pptGuidelines.service.js';
const MODE = process.env.MODE ?? 'dry-run';
const TEST_TO = process.env.TEST_TO;
const DELAY_MS = Number(process.env.DELAY_MS ?? 300); // ~3 emails/second

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (msg, extra) => console.log(JSON.stringify({ msg, ...extra }));

const loadRecipients = async () => {
  const teams = await prisma.team.findMany({
    where: { status: 'FINALIZED' },
    select: {
      id: true,
      name: true,
      leader: { select: { id: true, email: true, fullName: true, role: true } },
    },
  });
  const members = teams
    .filter((t) => t.leader?.role === 'STUDENT')
    .map((t) => ({ user: t.leader, team: { id: t.id, name: t.name } }));
  const sent = await prisma.auditLog.findMany({
    where: { action: 'BROADCAST_SENT', entityType: 'User', details: { path: ['kind'], equals: PPT_GUIDELINES_EMAIL } },
    select: { entityId: true },
  });
  const done = new Set(sent.map((s) => s.entityId));
  const seen = new Set();
  const todo = [];
  for (const m of members) {
    const key = m.user.email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (!done.has(m.user.id)) todo.push(m);
  }
  return { todo, total: seen.size, alreadySent: seen.size - todo.length, teams: teams.length };
};

const main = async () => {
  if (!['dry-run', 'test', 'send'].includes(MODE)) throw new Error(`Unknown MODE ${MODE}`);

  if (MODE === 'test') {
    if (!TEST_TO) throw new Error('MODE=test needs TEST_TO');
    const out = await sendPptGuidelinesMail({ to: TEST_TO });
    say('test.sent', { to: TEST_TO, delivered: out.delivered, error: out.error ?? out.reason });
    if (!out.delivered) process.exitCode = 1;
    return;
  }

  const { todo, total, alreadySent, teams } = await loadRecipients();
  say('recipients', { finalizedTeams: teams, leaders: total, alreadySent, toSend: todo.length });

  if (MODE === 'dry-run') {
    for (const m of todo) say('would.send', { team: m.team.name, name: m.user.fullName, email: m.user.email });
    return;
  }

  let delivered = 0;
  const failed = [];
  for (const [i, m] of todo.entries()) {
    const out = await sendPptGuidelinesOnce({ teamId: m.team.id, leaderId: m.user.id });
    if (out.delivered) {
      delivered += 1;
    } else if (!out.skipped) {
      failed.push({ email: m.user.email, error: out.error ?? out.reason });
    }
    if ((i + 1) % 25 === 0) say('progress', { done: i + 1, of: todo.length, delivered, failed: failed.length });
    await sleep(DELAY_MS);
  }
  say('done', { delivered, failed: failed.length, failedList: failed });
  if (failed.length) process.exitCode = 1;
};

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
