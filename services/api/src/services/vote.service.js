import { createHash } from 'node:crypto';
import { prisma } from '../config/db.js';
import { BadRequest, Conflict, Forbidden, NotFound } from '../utils/errors.js';
import { deviceTrustService, parseClientDevice } from './deviceTrust.service.js';

// ─────────────────────────────────────────────────────────────────────────────
// AUDIENCE VOTE
//
// The audience votes for a favourite team on /vote. Rules:
//   - only up to MAX_VOTE_TEAMS teams are eligible (admin picks them), and
//     only while they are FINALIZED;
//   - one vote per browser: the browser keeps a random voter ID and sends it
//     as X-Voter-Id. We store SHA-256(voter ID), never the ID itself, under a
//     unique index, so a second vote from the same browser is refused;
//   - the poll is open or closed by the admin (HackathonRules.votingOpen).
//
// Clearing the browser's storage gives a new voter ID, so that browser can vote
// again. This is accepted as the trade-off for a simple, anonymous vote.
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_VOTE_TEAMS = 20;
const RULES_ID = 'rules';
const VOTER_ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

const hashVoter = (voterId) => createHash('sha256').update(voterId).digest('hex');

const isOpen = async () => {
  const rules = await prisma.hackathonRules.findUnique({ where: { id: RULES_ID }, select: { votingOpen: true } });
  return Boolean(rules?.votingOpen);
};

// Teams a voter may choose: admin-marked and still finalized.
const votableWhere = { voteEligible: true, status: 'FINALIZED' };

export const voteService = {
  parseVoterId(raw) {
    if (typeof raw !== 'string' || !VOTER_ID_PATTERN.test(raw)) {
      throw BadRequest('Missing or invalid voter ID');
    }
    return raw;
  },

  // Public: the open flag, the choices, and the team this browser voted for.
  async getForVoter(voterId, headers = {}) {
    const device = parseClientDevice(headers);
    const [open, teams, existing] = await Promise.all([
      isOpen(),
      prisma.team.findMany({
        where: votableWhere,
        select: { id: true, name: true, publicId: true },
        orderBy: { name: 'asc' },
      }),
      voterId
        ? prisma.vote.findUnique({ where: { voterHash: hashVoter(voterId) }, select: { teamId: true } })
        : null,
    ]);
    const votedTeamId = existing?.teamId ?? deviceTrustService.getRecordedTeamForDevice(device) ?? null;
    return { open, teams, votedTeamId };
  },

  async cast(voterId, teamId, { headers = {}, remoteIp } = {}) {
    if (!(await isOpen())) throw Forbidden('Voting is closed');

    const team = await prisma.team.findFirst({ where: { id: teamId, ...votableWhere }, select: { id: true } });
    if (!team) throw NotFound('This team is not open for voting');

    const trustCtx = await deviceTrustService.verifyBeforeCast({ headers, remoteIp });

    try {
      await prisma.vote.create({ data: { voterHash: hashVoter(voterId), teamId } });
    } catch (err) {
      // Unique voterHash: this browser has already voted.
      if (err?.code === 'P2002') throw Conflict('You have already voted from this browser');
      throw err;
    }

    deviceTrustService.recordVote(trustCtx, teamId);
    return { teamId };
  },

  // Admin: open flag, eligible teams, and vote counts. Results are not public.
  async getAdmin() {
    const [open, teams, grouped] = await Promise.all([
      isOpen(),
      prisma.team.findMany({
        where: { OR: [{ status: 'FINALIZED' }, { voteEligible: true }] },
        select: { id: true, name: true, publicId: true, status: true, voteEligible: true },
        // Chosen teams first, so they can be seen together in one block.
        orderBy: [{ voteEligible: 'desc' }, { name: 'asc' }],
      }),
      prisma.vote.groupBy({ by: ['teamId'], _count: { _all: true } }),
    ]);
    const counts = new Map(grouped.map((row) => [row.teamId, row._count._all]));
    const rows = teams.map((team) => ({ ...team, votes: counts.get(team.id) ?? 0 }));
    return {
      open,
      maxTeams: MAX_VOTE_TEAMS,
      eligibleCount: rows.filter((team) => team.voteEligible).length,
      totalVotes: grouped.reduce((sum, row) => sum + row._count._all, 0),
      teams: rows,
    };
  },

  // Admin: replace the eligible set. Only finalized teams, at most 20.
  async setEligible(teamIds) {
    const ids = [...new Set(teamIds)];
    if (ids.length > MAX_VOTE_TEAMS) throw BadRequest(`Choose at most ${MAX_VOTE_TEAMS} teams`);

    return prisma.$transaction(async (tx) => {
      if (ids.length) {
        const found = await tx.team.findMany({
          where: { id: { in: ids }, status: 'FINALIZED' },
          select: { id: true },
        });
        if (found.length !== ids.length) {
          const ok = new Set(found.map((team) => team.id));
          throw BadRequest('Only finalized teams can be chosen', { invalid: ids.filter((id) => !ok.has(id)) });
        }
      }
      await tx.team.updateMany({
        where: { voteEligible: true, id: { notIn: ids } },
        data: { voteEligible: false },
      });
      if (ids.length) {
        await tx.team.updateMany({ where: { id: { in: ids } }, data: { voteEligible: true } });
      }
      return { eligibleCount: ids.length };
    });
  },

  async setOpen(open) {
    if (open) {
      const eligible = await prisma.team.count({ where: votableWhere });
      if (eligible === 0) throw BadRequest('Choose the teams for voting before opening it');
    }
    await prisma.hackathonRules.upsert({
      where: { id: RULES_ID },
      update: { votingOpen: open },
      create: { id: RULES_ID, votingOpen: open },
    });
    return { open };
  },
};
