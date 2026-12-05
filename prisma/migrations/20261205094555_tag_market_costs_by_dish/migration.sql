-- AlterTable
ALTER TABLE "MarketCost" ADD COLUMN     "foodItemId" TEXT,
ADD COLUMN     "isShared" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "MarketCost_foodItemId_idx" ON "MarketCost"("foodItemId");

-- AddForeignKey
ALTER TABLE "MarketCost" ADD CONSTRAINT "MarketCost_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "FoodItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
