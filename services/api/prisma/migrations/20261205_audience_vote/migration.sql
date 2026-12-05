-- AlterTable
ALTER TABLE "Team" ADD COLUMN "voteEligible" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "HackathonRules" ADD COLUMN "votingOpen" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Vote" (
    "id" TEXT NOT NULL,
    "voterHash" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vote_voterHash_key" ON "Vote"("voterHash");

-- CreateIndex
CREATE INDEX "Vote_teamId_idx" ON "Vote"("teamId");

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
