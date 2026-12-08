-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "baseSen" INTEGER,
ADD COLUMN     "chosenGrade" TEXT,
ADD COLUMN     "chosenOptionId" TEXT,
ADD COLUMN     "chosenWarrantyMonths" INTEGER,
ADD COLUMN     "gradeOptions" JSONB,
ADD COLUMN     "wantsCallAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "extraRefused" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TicketNote" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TicketNote_ticketId_idx" ON "TicketNote"("ticketId");

-- AddForeignKey
ALTER TABLE "TicketNote" ADD CONSTRAINT "TicketNote_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

