ALTER TABLE "LeaderboardEntry"
ADD COLUMN "bonusScore" INTEGER,
ADD CONSTRAINT "LeaderboardEntry_bonusScore_range" CHECK ("bonusScore" BETWEEN 0 AND 10);
