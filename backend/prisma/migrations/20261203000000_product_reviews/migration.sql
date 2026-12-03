-- CreateTable
CREATE TABLE "ProductReview" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productExternalId" TEXT NOT NULL,
    "skuExternalId" TEXT NOT NULL,
    "skuName" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "productQuality" INTEGER,
    "sellerService" INTEGER,
    "deliverySpeed" INTEGER,
    "text" TEXT NOT NULL DEFAULT '',
    "mediaUris" JSONB NOT NULL DEFAULT '[]',
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "editCount" INTEGER NOT NULL DEFAULT 0,
    "sellerReply" TEXT,
    "sellerRepliedAt" TIMESTAMP(3),
    "helpfulCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductReviewHelpful" (
    "reviewId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductReviewHelpful_pkey" PRIMARY KEY ("reviewId","buyerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductReview_externalId_key" ON "ProductReview"("externalId");

-- CreateIndex
CREATE INDEX "ProductReview_productId_createdAt_idx" ON "ProductReview"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductReview_shopId_createdAt_idx" ON "ProductReview"("shopId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductReview_buyerId_idx" ON "ProductReview"("buyerId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductReview_orderId_skuExternalId_key" ON "ProductReview"("orderId", "skuExternalId");

-- CreateIndex
CREATE INDEX "ProductReviewHelpful_buyerId_idx" ON "ProductReviewHelpful"("buyerId");

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReviewHelpful" ADD CONSTRAINT "ProductReviewHelpful_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ProductReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReviewHelpful" ADD CONSTRAINT "ProductReviewHelpful_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

