ALTER TABLE "Customer" ADD COLUMN "anonymisedAt" TIMESTAMP(3);

CREATE TYPE "DataRequestKind" AS ENUM ('ACCESS', 'CORRECTION', 'WITHDRAW_MARKETING');

CREATE TABLE "DataRequest" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" "DataRequestKind" NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "staffId" TEXT NOT NULL,
    CONSTRAINT "DataRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DataRequest_customerId_idx" ON "DataRequest"("customerId");
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "discoveredAt" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "affectedCount" INTEGER NOT NULL,
    "significantHarm" BOOLEAN NOT NULL DEFAULT false,
    "commissionerNotifiedAt" TIMESTAMP(3),
    "subjectsNotifiedAt" TIMESTAMP(3),
    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);
