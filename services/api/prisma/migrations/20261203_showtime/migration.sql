-- Showtime: the admin-triggered opening show on the train site.
ALTER TYPE "AuditAction" ADD VALUE 'BONUS_SCORE_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'SHOWTIME_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'SHOWTIME_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'SHOWTIME_RESET';

-- CreateTable
CREATE TABLE "ShowState" (
    "id" TEXT NOT NULL DEFAULT 'showtime',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "countdownSeconds" INTEGER NOT NULL DEFAULT 600,
    "startedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "ShowState_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ShowState" ("id", "enabled", "countdownSeconds", "updatedAt")
VALUES ('showtime', false, 600, NOW())
ON CONFLICT ("id") DO NOTHING;
