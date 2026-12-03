import { createHash } from 'crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { detId, numericId } from './seed-data';

/**
 * Seeded historical product reviews (DECISIONS RV-4): no order and no buyer, only a display name, so the default seed still
 * creates no order (SmartOmni imports and finance statements are unchanged). Deterministic per product; created once and never
 * overwritten, so replies and helpful votes made while testing survive a re-seed. Reset removes them with the products.
 */

/** Newest seeded review date; older ones go back up to ~120 days. Fixed, never `now()`. */
const NEWEST = Date.UTC(2026, 8, 30, 9, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

const AUTHORS = [
  'Nguyễn Minh Anh', 'Trần Bảo Ngọc', 'Lê Hoàng Nam', 'Phạm Thu Trang', 'Võ Đức Huy', 'Đặng Thảo Vy', 'Bùi Quang Khải', 'Hồ Ngọc Hân',
  'Ngô Thanh Tùng', 'Dương Mỹ Linh', 'Lý Gia Bảo', 'Mai Phương Thảo', 'Trịnh Công Sơn', 'Phan Khánh Linh', 'Đỗ Hải Yến', 'Vũ Tuấn Kiệt',
];

const TEXTS: Record<number, string[]> = {
  5: [
    'Great quality for the price. Exactly like the pictures.',
    'Fast delivery and very well packed. Will buy again.',
    'Love it! The material feels premium and the size is just right.',
    'Seller answered my questions quickly. Product is perfect.',
    'Second time buying from this shop, never disappointed.',
    '',
  ],
  4: [
    'Good product, delivery took a little longer than expected.',
    'Nice quality. The color is slightly different from the photo.',
    'Worth the money. Packaging could be better.',
    '',
  ],
  3: ['It is okay for the price, nothing special.', 'Average quality. Size runs a bit small.', ''],
  2: ['Not as described. The material feels cheap.', 'Arrived late and the box was damaged.'],
  1: ['Very disappointed, the item stopped working after a few days.', 'Wrong color was sent and nobody answered my message.'],
};

const REPLIES = [
  'Thank you for your support! We hope to see you again soon.',
  'Thanks for the feedback, we are glad you like it.',
  'Sorry for the inconvenience. Please message us so we can help you.',
];

/** Small deterministic PRNG from a name (same name, same sequence). */
function rng(name: string): () => number {
  let state = createHash('sha1').update(`review-seed:${name}`).digest().readUInt32BE(0) || 1;
  return () => {
    // xorshift32
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}
const pick = <T>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)];

function starFrom(x: number): number {
  if (x < 0.62) return 5;
  if (x < 0.86) return 4;
  if (x < 0.94) return 3;
  if (x < 0.97) return 2;
  return 1;
}
const nearby = (r: () => number, rating: number): number => Math.min(5, Math.max(1, rating + (r() < 0.25 ? -1 : 0)));

/** First http(s) image of a product's TikTok `main_images`. */
function firstImageUrl(mainImages: Prisma.JsonValue): string | undefined {
  if (!Array.isArray(mainImages)) return undefined;
  for (const i of mainImages) {
    if (typeof i !== 'object' || i === null || Array.isArray(i)) continue;
    const url = Array.isArray(i.urls) && typeof i.urls[0] === 'string' ? i.urls[0] : typeof i.uri === 'string' ? i.uri : undefined;
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  return undefined;
}

export async function seedReviews(prisma: PrismaClient, shopId: string, shopKey: string): Promise<number> {
  const products = await prisma.product.findMany({
    where: { shopId, status: 'ACTIVATE' },
    select: { id: true, externalId: true, mainImages: true, skus: { select: { externalId: true, name: true }, orderBy: { externalId: 'asc' } } },
    orderBy: { externalId: 'asc' },
  });
  const rows: Prisma.ProductReviewCreateManyInput[] = [];
  for (const p of products) {
    if (p.skus.length === 0) continue;
    const r = rng(`${shopKey}:${p.externalId}`);
    const count = 1 + Math.floor(r() * 6); // 1..6 reviews per product
    const image = firstImageUrl(p.mainImages);
    for (let i = 0; i < count; i++) {
      const name = `review:${shopKey}:${p.externalId}:${i}`;
      const rating = starFrom(r());
      const sku = pick(r, p.skus);
      const withSub = r() < 0.7;
      const created = new Date(NEWEST - Math.floor(r() * 120) * DAY_MS - Math.floor(r() * 12) * 60 * 60 * 1000);
      const replied = r() < 0.4;
      rows.push({
        id: detId(name),
        externalId: numericId('7800', name),
        shopId,
        productId: p.id,
        productExternalId: p.externalId,
        skuExternalId: sku.externalId,
        skuName: sku.name,
        orderId: null,
        buyerId: null,
        authorName: pick(r, AUTHORS),
        rating,
        productQuality: withSub ? nearby(r, rating) : null,
        sellerService: withSub ? nearby(r, rating) : null,
        deliverySpeed: withSub ? nearby(r, rating) : null,
        text: pick(r, TEXTS[rating]),
        mediaUris: image && r() < 0.3 ? [image] : [],
        anonymous: r() < 0.2,
        sellerReply: replied ? pick(r, REPLIES) : null,
        sellerRepliedAt: replied ? new Date(created.getTime() + DAY_MS) : null,
        helpfulCount: Math.floor(r() * r() * 15),
        createdAt: created,
        updatedAt: created,
      });
    }
  }
  // create once, never overwrite (same rule as seeded stock)
  const res = await prisma.productReview.createMany({ data: rows, skipDuplicates: true });
  return res.count;
}
