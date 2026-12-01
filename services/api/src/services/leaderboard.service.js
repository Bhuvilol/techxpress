import { prisma } from '../config/db.js';
import { rulesService } from './rules.service.js';
import { Conflict, NotFound } from '../utils/errors.js';

// ─────────────────────────────────────────────────────────────────────────────
// LEADERBOARD
//
// Sole owner of LeaderboardEntry writes. Two write paths:
//
//   applyScore(tx, ...)  — called by evaluation.service after a score is
//                          upserted. Patches the relevant r{n}Score column
//                          on this team's row, recomputes finalScore, then
//                          re-ranks all rows in the same transaction.
//
//   recomputeAll()       — admin-triggered full rebuild from Evaluation.
//                          Useful after a data fix or backfill.
//
// finalScore semantics:
//   - finalScore = sum of non-null round scores
//   - if every round is null, finalScore = null (team is unranked)
//
// rank semantics:
//   - rows with null finalScore get rank = null
//   - rows are ranked dense by finalScore DESC, ties get the same rank
//     (standard competition ranking would skip the next rank; we use
//     dense for prettier display — flip if the spec requires otherwise)
// ─────────────────────────────────────────────────────────────────────────────

const ROUND_FIELD = {
  ROUND_1: 'r1Score',
  ROUND_2: 'r2Score',
  ROUND_3: 'r3Score',
  BONUS: 'bonusScore',
};

const computeFinal = ({ r1Score, r2Score, r3Score, bonusScore }) => {
  const scores = [r1Score, r2Score, r3Score, bonusScore].filter((score) => score != null);
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) : null;
};

// Serialize score changes and rebuilds before reading the score columns.
const lockStandings = (tx) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vortex.leaderboard'))`;

// Single in-tx ranking sweep, executed as one SQL UPDATE-FROM. Uses
// DENSE_RANK so ties share a rank and the next score gets rank+1
// (matches the previous JS behavior). Rows with null finalScore stay
// null. `IS DISTINCT FROM` skips writes when the rank didn't change.
//
// Postgres folds unquoted identifiers to lowercase; Prisma keeps the
// model name as the table name with quoted camelCase columns, so all
// identifiers below are quoted.
//
// Only ELIGIBLE rows are ranked: a score exists AND the team is FINALIZED.
// Disqualified teams (or any team moved out of FINALIZED by an admin) keep
// their scores but get rank NULL, so they drop off the leaderboard and awards
// and come back automatically if reinstated.
const reRankAll = (tx) => tx.$executeRawUnsafe(`
  UPDATE "LeaderboardEntry" l
  SET "rank" = r.new_rank,
      "updatedAt" = NOW()
  FROM (
    SELECT e."teamId",
           CASE
             WHEN e."finalScore" IS NOT NULL AND t."status" = 'FINALIZED'
             THEN DENSE_RANK() OVER (
                    PARTITION BY (e."finalScore" IS NOT NULL AND t."status" = 'FINALIZED')
                    ORDER BY e."finalScore" DESC)
             ELSE NULL
           END AS new_rank
    FROM "LeaderboardEntry" e
    JOIN "Team" t ON t."id" = e."teamId"
  ) r
  WHERE l."teamId" = r."teamId"
    AND (l."rank" IS DISTINCT FROM r.new_rank)
`);

// Teams that may appear publicly (leaderboard + awards).
const ELIGIBLE_TEAM = { status: 'FINALIZED' };

export const leaderboardService = {
  /**
   * Patch one team's per-round score, recompute its finalScore, re-rank.
   * Caller MUST pass a transactional client so the upsert and the rank
   * sweep land in the same transaction as the triggering evaluation.
   */
  async applyScore(tx, { teamId, round, total }) {
    const field = ROUND_FIELD[round];
    if (!field) throw new Error(`Invalid round: ${round}`);
    await lockStandings(tx);

    const existing = await tx.leaderboardEntry.findUnique({
      where: { teamId },
      select: { r1Score: true, r2Score: true, r3Score: true, bonusScore: true },
    });

    const next = {
      r1Score: existing?.r1Score ?? null,
      r2Score: existing?.r2Score ?? null,
      r3Score: existing?.r3Score ?? null,
      bonusScore: existing?.bonusScore ?? null,
    };
    next[field] = total;
    const finalScore = computeFinal(next);

    await tx.leaderboardEntry.upsert({
      where: { teamId },
      update: { ...next, finalScore },
      create: { teamId, ...next, finalScore },
    });

    await reRankAll(tx);

    return tx.leaderboardEntry.findUnique({ where: { teamId } });
  },

  searchBonusTeams(query) {
    const name = query.replace(/[\\%_]/g, '\\$&');
    return prisma.team.findMany({
      where: { ...ELIGIBLE_TEAM, name: { contains: name, mode: 'insensitive' } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 15,
      select: { id: true, name: true, leaderboard: { select: { bonusScore: true } } },
    });
  },

  setBonusScore({ teamId, score }) {
    return prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({ where: { id: teamId }, select: { status: true } });
      if (!team) throw NotFound('Team not found');
      if (team.status !== 'FINALIZED') throw Conflict('Team must be finalized before receiving a bonus score');
      return leaderboardService.applyScore(tx, { teamId, round: 'BONUS', total: score });
    });
  },

  /**
   * Admin-triggered full rebuild. Reads every Evaluation, regenerates
   * LeaderboardEntry rows, then re-ranks. Single transaction.
   */
  /**
   * Re-rank after a team's status changes (disqualify / reinstate / disband)
   * so ranks close up immediately. Cheap: one UPDATE in its own transaction.
   */
  async rerank() {
    await prisma.$transaction(async (tx) => {
      await lockStandings(tx);
      await reRankAll(tx);
    });
  },

  eligibleTeamFilter: ELIGIBLE_TEAM,

  async recomputeAll() {
    return prisma.$transaction(async (tx) => {
      await lockStandings(tx);
      const evals = await tx.evaluation.findMany({
        select: { teamId: true, round: true, total: true },
      });

      // Bucket by team.
      const buckets = new Map();
      for (const e of evals) {
        const b = buckets.get(e.teamId) ?? { r1Score: null, r2Score: null, r3Score: null };
        b[ROUND_FIELD[e.round]] = e.total;
        buckets.set(e.teamId, b);
      }

      // Wipe entries for teams that no longer have any scores.
      const allEntries = await tx.leaderboardEntry.findMany({ select: { teamId: true, bonusScore: true } });
      for (const { teamId, bonusScore } of allEntries) {
        if (bonusScore != null) {
          buckets.set(teamId, { r1Score: null, r2Score: null, r3Score: null, ...buckets.get(teamId), bonusScore });
        } else if (!buckets.has(teamId)) {
          await tx.leaderboardEntry.delete({ where: { teamId } });
        }
      }

      // Upsert each scored team.
      for (const [teamId, scores] of buckets) {
        const finalScore = computeFinal(scores);
        await tx.leaderboardEntry.upsert({
          where: { teamId },
          update: { ...scores, finalScore },
          create: { teamId, ...scores, finalScore },
        });
      }

      await reRankAll(tx);
      return { rebuiltCount: buckets.size };
    });
  },

  /**
   * Public read. Honors HackathonRules.leaderboardVisible / showMarks.
   * - leaderboardVisible=false: returns 403-equivalent {hidden:true} so
   *   the controller can choose to mask or 403; we return data + flag.
   * - showMarks=false: scores are nullified in the response (rank kept).
   */
  async list({ limit = 100 } = {}) {
    const rules = await rulesService.get();

    if (!rules.leaderboardVisible) {
      return { hidden: true, entries: [] };
    }

    const rows = await prisma.leaderboardEntry.findMany({
      where: { team: ELIGIBLE_TEAM },
      take: limit,
      orderBy: [{ rank: 'asc' }, { teamId: 'asc' }],
      include: {
        team: {
          select: {
            id: true, name: true,
            domain: { select: { id: true, name: true } },
            problemStatement: { select: { id: true, title: true } },
            leader: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    const entries = rows.map((r) => ({
      rank: r.rank,
      finalScore: rules.showMarks ? r.finalScore : null,
      r1Score:    rules.showMarks ? r.r1Score    : null,
      r2Score:    rules.showMarks ? r.r2Score    : null,
      r3Score:    rules.showMarks ? r.r3Score    : null,
      bonusScore: rules.showMarks ? r.bonusScore : null,
      team: r.team,
      updatedAt: r.updatedAt,
    }));

    return { hidden: false, showMarks: rules.showMarks, entries };
  },
};
