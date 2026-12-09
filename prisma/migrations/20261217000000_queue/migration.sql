CREATE TYPE "QueueStatus" AS ENUM ('MENUNGGU', 'DILAYAN', 'SELESAI');

CREATE TABLE "QueueCounter" (
    "day" TEXT NOT NULL,
    "last" INTEGER NOT NULL,
    CONSTRAINT "QueueCounter_pkey" PRIMARY KEY ("day")
);

CREATE TABLE "QueueEntry" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "draftId" TEXT,
    "ticketId" TEXT,
    "status" "QueueStatus" NOT NULL DEFAULT 'MENUNGGU',
    "calledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QueueEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QueueEntry_day_seq_key" ON "QueueEntry"("day", "seq");
CREATE INDEX "QueueEntry_day_status_idx" ON "QueueEntry"("day", "status");
CREATE INDEX "QueueEntry_draftId_idx" ON "QueueEntry"("draftId");
ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
