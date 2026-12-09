ALTER TABLE "OutboundMessage" ADD COLUMN "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "OutboundMessage" SET "queuedAt" = "createdAt";
