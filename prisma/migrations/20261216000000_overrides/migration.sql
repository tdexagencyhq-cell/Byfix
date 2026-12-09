ALTER TABLE "Ticket" ADD COLUMN "warningsAck" JSONB NOT NULL DEFAULT '[]';

CREATE TABLE "Override" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT,
    "staffId" TEXT NOT NULL,
    "guard" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),
    CONSTRAINT "Override_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Override_ticketId_idx" ON "Override"("ticketId");
ALTER TABLE "Override" ADD CONSTRAINT "Override_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
