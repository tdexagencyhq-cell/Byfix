-- AlterEnum
ALTER TYPE "MessageStatus" ADD VALUE 'DELIVERED';
ALTER TYPE "MessageStatus" ADD VALUE 'READ';

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "lastAutoReplyAt" TIMESTAMP(3),
ADD COLUMN "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "InboxMessage_waMessageId_key" ON "InboxMessage"("waMessageId");
CREATE INDEX "OutboundMessage_waMessageId_idx" ON "OutboundMessage"("waMessageId");
