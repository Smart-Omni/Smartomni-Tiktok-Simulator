-- Seeded historical reviews have no order and no buyer, only a display name (DECISIONS RV-4).
-- Reviews written through the API keep both (enforced by ReviewsService).
-- AlterTable
ALTER TABLE "ProductReview" ADD COLUMN     "authorName" TEXT,
ALTER COLUMN "orderId" DROP NOT NULL,
ALTER COLUMN "buyerId" DROP NOT NULL;

