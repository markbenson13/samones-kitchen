-- AlterTable
ALTER TABLE "MarketCost" ADD COLUMN     "sharedFoodItemIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
