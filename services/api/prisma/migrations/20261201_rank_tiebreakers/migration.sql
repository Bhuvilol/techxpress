BEGIN;

SELECT pg_advisory_xact_lock(hashtext('vortex.leaderboard'));

  UPDATE "LeaderboardEntry" l
  SET "rank" = r.new_rank,
      "updatedAt" = NOW()
  FROM (
    SELECT e."teamId",
           CASE
             WHEN e."finalScore" IS NOT NULL AND t."status" = 'FINALIZED'
             THEN ROW_NUMBER() OVER (
                    PARTITION BY (e."finalScore" IS NOT NULL AND t."status" = 'FINALIZED')
                    ORDER BY e."finalScore" DESC,
                             e."r3Score" DESC NULLS LAST,
                             e."r2Score" DESC NULLS LAST,
                             e."r1Score" DESC NULLS LAST,
                             e."teamId" ASC)
             ELSE NULL
           END AS new_rank
    FROM "LeaderboardEntry" e
    JOIN "Team" t ON t."id" = e."teamId"
  ) r
  WHERE l."teamId" = r."teamId"
    AND (l."rank" IS DISTINCT FROM r.new_rank);

COMMIT;
