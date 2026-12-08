/*
  Warnings:

  - The `decision` column on the `Quote` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "QuoteDecision" AS ENUM ('SETUJU', 'TOLAK', 'NAK_BERCAKAP');

-- AlterTable
ALTER TABLE "Quote" DROP COLUMN "decision",
ADD COLUMN     "decision" "QuoteDecision";
