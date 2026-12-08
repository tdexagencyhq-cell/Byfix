-- AlterTable
ALTER TABLE "PriceItem" ADD COLUMN "grade" TEXT,
ADD COLUMN "costSen" INTEGER;

-- Unique key; NULLS NOT DISTINCT so items without a grade cannot be duplicated.
CREATE UNIQUE INDEX "PriceItem_brand_model_repairType_grade_key"
ON "PriceItem"("brand", "model", "repairType", "grade") NULLS NOT DISTINCT;
