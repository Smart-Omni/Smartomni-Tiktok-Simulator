import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProductReview } from '@prisma/client';
import { randomUUID } from 'crypto';
import { BusinessClock } from '../clock/clock';
import { APP_CONFIG, AppConfig } from '../config/config';
import { mediaIdFromUri, mediaUrl } from '../media/media-store';
import { PrismaService } from '../prisma/prisma.service';
import { numericId } from '../seed/seed-data';
import {
  averageRating,
  DAY_MS,
  decodeCursor,
  EDIT_WINDOW_DAYS,
  encodeCursor,
  maskName,
  MAX_EDITS,
  MAX_REVIEW_MEDIA,
  REVIEW_WINDOW_DAYS,
  ReviewRuleError,
} from './review-rules';

export interface ReviewInput {
  skuId: string;
  rating: number;
  productQuality?: number | null;
  sellerService?: number | null;
  deliverySpeed?: number | null;
  text?: string;
  mediaUris?: string[];
  anonymous?: boolean;
}
export type ReviewEdit = Partial<Omit<ReviewInput, 'skuId'>>;

export interface ReviewFilter {
  rating?: number;
  withMedia?: boolean;
  withText?: boolean;
  /** Seller list only: true = has a reply, false = still to reply. */
  replied?: boolean;
}

export interface ReviewSummary {
  average: number | null;
  total: number;
  /** Count per star; keys 5..1. */
  distribution: Record<'5' | '4' | '3' | '2' | '1', number>;
  withText: number;
  withMedia: number;
}

const reviewInclude = { buyer: { select: { name: true } }, product: { select: { externalId: true, title: true, mainImages: true } }, order: { select: { externalId: true } } } satisfies Prisma.ProductReviewInclude;
type ReviewRow = Prisma.ProductReviewGetPayload<{ include: typeof reviewInclude }>;

const MAX_PAGE_SIZE = 50;

/**
 * Product reviews (docs/product-reviews-plan.md). Shared by the /demo controllers and the seed; the TikTok router never imports it
 * (no review API in the OAS, DECISIONS RV-1). Every time rule runs on the business clock.
 */
@Injectable()
export class ReviewsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(BusinessClock) private readonly clock: BusinessClock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ---- views ----------------------------------------------------------------------------------------------------

  mediaView(uris: Prisma.JsonValue): { uri: string; url: string }[] {
    if (!Array.isArray(uris)) return [];
    return uris.flatMap((u) => {
      if (typeof u !== 'string') return [];
      const id = mediaIdFromUri(u);
      if (id) return [{ uri: u, url: mediaUrl(this.config.publicApiBaseUrl, id) }];
      return /^https?:\/\//i.test(u) ? [{ uri: u, url: u }] : [];
    });
  }

  view(r: ReviewRow, opts: { voted?: Set<string>; forBuyerId?: string | null } = {}) {
    const now = this.clock.now();
    return {
      id: r.externalId,
      shopId: r.shopId,
      // null for a seeded historical review (DECISIONS RV-4)
      orderId: r.order?.externalId ?? null,
      productId: r.productExternalId,
      productTitle: r.product.title,
      skuId: r.skuExternalId,
      variant: r.skuName,
      rating: r.rating,
      productQuality: r.productQuality,
      sellerService: r.sellerService,
      deliverySpeed: r.deliverySpeed,
      text: r.text,
      media: this.mediaView(r.mediaUris),
      anonymous: r.anonymous,
      author: this.authorOf(r),
      edited: r.editCount > 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      sellerReply: r.sellerReply != null ? { text: r.sellerReply, repliedAt: r.sellerRepliedAt?.toISOString() ?? null } : null,
      helpfulCount: r.helpfulCount,
      votedHelpful: opts.voted?.has(r.id) ?? false,
      isMine: opts.forBuyerId != null && opts.forBuyerId === r.buyerId,
      canEdit: opts.forBuyerId != null && opts.forBuyerId === r.buyerId && this.canEdit(r, now),
    };
  }

  private authorOf(r: ReviewRow): string {
    const name = r.buyer?.name ?? r.authorName ?? 'Shopper';
    return r.anonymous ? maskName(name) : name;
  }

  private canEdit(r: Pick<ProductReview, 'editCount' | 'createdAt'>, now: Date): boolean {
    return r.editCount < MAX_EDITS && now.getTime() < r.createdAt.getTime() + EDIT_WINDOW_DAYS * DAY_MS;
  }

  // ---- buyer ----------------------------------------------------------------------------------------------------

  /** (order, SKU) pairs of COMPLETED orders that the buyer can still rate. */
  async pendingForBuyer(buyerId: string) {
    const now = this.clock.now();
    const since = new Date(now.getTime() - REVIEW_WINDOW_DAYS * DAY_MS);
    const orders = await this.prisma.order.findMany({
      where: { buyerId, status: 'COMPLETED', completedAt: { gt: since } },
      include: { lines: { orderBy: { externalId: 'asc' } }, reviews: { select: { skuExternalId: true } }, shop: { select: { id: true, name: true } } },
      orderBy: [{ completedAt: 'desc' }, { seq: 'desc' }],
    });
    const out = [];
    for (const o of orders) {
      const done = new Set(o.reviews.map((r) => r.skuExternalId));
      const items = new Map<string, { skuId: string; productId: string; productName: string; variant: string; quantity: number }>();
      for (const l of o.lines) {
        if (done.has(l.skuExternalId)) continue;
        const row = items.get(l.skuExternalId) ?? { skuId: l.skuExternalId, productId: l.productExternalId, productName: l.productName, variant: l.skuName, quantity: 0 };
        row.quantity += 1;
        items.set(l.skuExternalId, row);
      }
      if (items.size === 0) continue;
      out.push({
        orderId: o.externalId,
        shop: { id: o.shop.id, name: o.shop.name },
        completedAt: o.completedAt!.toISOString(),
        rateBefore: new Date(o.completedAt!.getTime() + REVIEW_WINDOW_DAYS * DAY_MS).toISOString(),
        items: [...items.values()],
      });
    }
    return out;
  }

  async listForBuyer(buyerId: string) {
    const rows = await this.prisma.productReview.findMany({ where: { buyerId }, include: reviewInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    return rows.map((r) => this.view(r, { forBuyerId: buyerId }));
  }

  /** Rates several SKUs of one order at once (all or nothing). */
  async create(buyerId: string, shopId: string, orderExternalId: string, items: ReviewInput[]) {
    const now = this.clock.now();
    const created = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { shopId_externalId: { shopId, externalId: orderExternalId } }, include: { lines: true } });
      if (!order || order.buyerId !== buyerId) throw new NotFoundException('Unknown order');
      if (order.status !== 'COMPLETED' || !order.completedAt) throw new ReviewRuleError('order_not_completed', 'Only a completed order can be rated');
      if (now.getTime() >= order.completedAt.getTime() + REVIEW_WINDOW_DAYS * DAY_MS) {
        throw new ReviewRuleError('review_window_closed', `Orders can be rated within ${REVIEW_WINDOW_DAYS} days after completion`);
      }
      const seen = new Set<string>();
      for (const i of items) {
        if (seen.has(i.skuId)) throw new ReviewRuleError('duplicate_sku', `SKU ${i.skuId} appears twice`, HttpStatus.BAD_REQUEST);
        seen.add(i.skuId);
      }
      const ids: string[] = [];
      for (const i of items) {
        const line = order.lines.find((l) => l.skuExternalId === i.skuId);
        if (!line) throw new ReviewRuleError('sku_not_in_order', `SKU ${i.skuId} is not in this order`);
        const product = await tx.product.findUnique({ where: { shopId_externalId: { shopId, externalId: line.productExternalId } }, select: { id: true } });
        if (!product) throw new ReviewRuleError('product_not_found', `The product of SKU ${i.skuId} no longer exists`);
        const mediaUris = await this.checkMedia(tx, shopId, i.mediaUris ?? []);
        const id = randomUUID();
        try {
          await tx.productReview.create({
            data: {
              id,
              externalId: numericId('7800', `review:${id}`),
              shopId,
              productId: product.id,
              productExternalId: line.productExternalId,
              skuExternalId: line.skuExternalId,
              skuName: line.skuName,
              orderId: order.id,
              buyerId,
              rating: i.rating,
              productQuality: i.productQuality ?? null,
              sellerService: i.sellerService ?? null,
              deliverySpeed: i.deliverySpeed ?? null,
              text: (i.text ?? '').trim(),
              mediaUris,
              anonymous: i.anonymous ?? false,
              createdAt: now,
              updatedAt: now,
            },
          });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
            throw new ReviewRuleError('already_reviewed', `SKU ${i.skuId} of this order is already rated`, HttpStatus.CONFLICT);
          }
          throw e;
        }
        ids.push(id);
      }
      return ids;
    });
    const rows = await this.prisma.productReview.findMany({ where: { id: { in: created } }, include: reviewInclude, orderBy: { skuExternalId: 'asc' } });
    return rows.map((r) => this.view(r, { forBuyerId: buyerId }));
  }

  /** One edit within the edit window; only the fields sent change. */
  async edit(buyerId: string, reviewExternalId: string, patch: ReviewEdit) {
    const now = this.clock.now();
    const r = await this.prisma.productReview.findUnique({ where: { externalId: reviewExternalId } });
    if (!r || r.buyerId !== buyerId) throw new NotFoundException('Unknown review');
    if (r.editCount >= MAX_EDITS) throw new ReviewRuleError('edit_limit_reached', 'A review can be edited only once', HttpStatus.CONFLICT);
    if (!this.canEdit(r, now)) throw new ReviewRuleError('edit_window_closed', `A review can be edited within ${EDIT_WINDOW_DAYS} days`);
    const mediaUris = patch.mediaUris !== undefined ? await this.checkMedia(this.prisma, r.shopId, patch.mediaUris) : undefined;
    // compare-and-set on editCount so two concurrent edits cannot both pass
    const res = await this.prisma.productReview.updateMany({
      where: { id: r.id, editCount: r.editCount },
      data: {
        ...(patch.rating !== undefined ? { rating: patch.rating } : {}),
        ...(patch.productQuality !== undefined ? { productQuality: patch.productQuality } : {}),
        ...(patch.sellerService !== undefined ? { sellerService: patch.sellerService } : {}),
        ...(patch.deliverySpeed !== undefined ? { deliverySpeed: patch.deliverySpeed } : {}),
        ...(patch.text !== undefined ? { text: patch.text.trim() } : {}),
        ...(mediaUris !== undefined ? { mediaUris } : {}),
        ...(patch.anonymous !== undefined ? { anonymous: patch.anonymous } : {}),
        editCount: { increment: 1 },
        updatedAt: now,
      },
    });
    if (res.count !== 1) throw new ReviewRuleError('edit_limit_reached', 'A review can be edited only once', HttpStatus.CONFLICT);
    const row = await this.prisma.productReview.findUniqueOrThrow({ where: { id: r.id }, include: reviewInclude });
    return this.view(row, { forBuyerId: buyerId });
  }

  /** Images must be MediaAsset rows of the shop being rated. */
  private async checkMedia(db: Pick<Prisma.TransactionClient, 'mediaAsset'>, shopId: string, uris: string[]): Promise<string[]> {
    if (uris.length > MAX_REVIEW_MEDIA) throw new ReviewRuleError('too_many_media', `At most ${MAX_REVIEW_MEDIA} images per review`, HttpStatus.BAD_REQUEST);
    const ids = uris.map((u) => {
      const id = mediaIdFromUri(u);
      if (!id) throw new ReviewRuleError('invalid_media', `${u} is not an uploaded image`, HttpStatus.BAD_REQUEST);
      return id;
    });
    if (ids.length === 0) return [];
    const found = await db.mediaAsset.count({ where: { id: { in: [...new Set(ids)] }, shopId } });
    if (found !== new Set(ids).size) throw new ReviewRuleError('invalid_media', 'Every image must be uploaded to this shop first', HttpStatus.BAD_REQUEST);
    return uris;
  }

  /** Helpful vote on someone else's review; idempotent both ways, the counter moves exactly once. */
  async setHelpful(buyerId: string, reviewExternalId: string, on: boolean) {
    const now = this.clock.now();
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.productReview.findUnique({ where: { externalId: reviewExternalId } });
      if (!r) throw new NotFoundException('Unknown review');
      if (r.buyerId === buyerId) throw new ReviewRuleError('own_review', 'You cannot vote on your own review', HttpStatus.FORBIDDEN);
      if (on) {
        const inserted = await tx.$executeRaw`INSERT INTO "ProductReviewHelpful" ("reviewId", "buyerId", "createdAt") VALUES (${r.id}, ${buyerId}, ${now}) ON CONFLICT DO NOTHING`;
        if (inserted === 1) await tx.productReview.update({ where: { id: r.id }, data: { helpfulCount: { increment: 1 } } });
      } else {
        const removed = await tx.productReviewHelpful.deleteMany({ where: { reviewId: r.id, buyerId } });
        if (removed.count === 1) await tx.productReview.update({ where: { id: r.id }, data: { helpfulCount: { decrement: 1 } } });
      }
      const after = await tx.productReview.findUniqueOrThrow({ where: { id: r.id }, select: { helpfulCount: true } });
      return { id: r.externalId, helpfulCount: after.helpfulCount, votedHelpful: on };
    });
  }

  // ---- reads (product page, seller) ------------------------------------------------------------------------------

  private where(base: Prisma.ProductReviewWhereInput, f: ReviewFilter): Prisma.ProductReviewWhereInput {
    const and: Prisma.ProductReviewWhereInput[] = [base];
    if (f.rating) and.push({ rating: f.rating });
    if (f.withMedia) and.push({ NOT: { mediaUris: { equals: [] } } });
    if (f.withText) and.push({ NOT: { text: '' } });
    if (f.replied === true) and.push({ NOT: { sellerReply: null } });
    if (f.replied === false) and.push({ sellerReply: null });
    return { AND: and };
  }

  private async page(base: Prisma.ProductReviewWhereInput, f: ReviewFilter, pageToken: string | undefined, pageSize: number) {
    const size = Math.min(Math.max(pageSize, 1), MAX_PAGE_SIZE);
    const cursor = decodeCursor(pageToken);
    const where: Prisma.ProductReviewWhereInput = cursor
      ? { AND: [this.where(base, f), { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] }] }
      : this.where(base, f);
    const rows = await this.prisma.productReview.findMany({ where, include: reviewInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: size + 1 });
    const more = rows.length > size;
    const items = rows.slice(0, size);
    const last = items[items.length - 1];
    return { rows: items, nextPageToken: more && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : '' };
  }

  async summary(base: Prisma.ProductReviewWhereInput): Promise<ReviewSummary> {
    const [groups, withText, withMedia] = await Promise.all([
      this.prisma.productReview.groupBy({ by: ['rating'], where: base, _count: { _all: true } }),
      this.prisma.productReview.count({ where: this.where(base, { withText: true }) }),
      this.prisma.productReview.count({ where: this.where(base, { withMedia: true }) }),
    ]);
    const d = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
    for (const g of groups) if (g.rating >= 1 && g.rating <= 5) d[g.rating as 1 | 2 | 3 | 4 | 5] = g._count._all;
    const total = d[1] + d[2] + d[3] + d[4] + d[5];
    return { average: averageRating(d), total, distribution: { '5': d[5], '4': d[4], '3': d[3], '2': d[2], '1': d[1] }, withText, withMedia };
  }

  /** Public product page list + summary. `viewerBuyerId` marks the viewer's own reviews and helpful votes. */
  async listForProduct(shopId: string, productExternalId: string, f: ReviewFilter, pageToken: string | undefined, pageSize: number, viewerBuyerId?: string | null) {
    const product = await this.prisma.product.findUnique({ where: { shopId_externalId: { shopId, externalId: productExternalId } }, select: { id: true } });
    if (!product) throw new NotFoundException('Unknown product');
    const base = { productId: product.id };
    const [summary, page] = await Promise.all([this.summary(base), this.page(base, f, pageToken, pageSize)]);
    const voted = await this.votedBy(viewerBuyerId, page.rows);
    return { summary, items: page.rows.map((r) => this.view(r, { voted, forBuyerId: viewerBuyerId })), nextPageToken: page.nextPageToken };
  }

  async listForShop(shopId: string, f: ReviewFilter, pageToken: string | undefined, pageSize: number) {
    const base = { shopId };
    const [summary, page, toReply] = await Promise.all([this.summary(base), this.page(base, f, pageToken, pageSize), this.prisma.productReview.count({ where: { shopId, sellerReply: null } })]);
    return { summary: { ...summary, toReply }, items: page.rows.map((r) => this.view(r)), nextPageToken: page.nextPageToken };
  }

  private async votedBy(buyerId: string | null | undefined, rows: ReviewRow[]): Promise<Set<string>> {
    if (!buyerId || rows.length === 0) return new Set();
    const votes = await this.prisma.productReviewHelpful.findMany({ where: { buyerId, reviewId: { in: rows.map((r) => r.id) } }, select: { reviewId: true } });
    return new Set(votes.map((v) => v.reviewId));
  }

  /** Seller reply: one per review, may be rewritten. */
  async reply(shopId: string, reviewExternalId: string, text: string) {
    const now = this.clock.now();
    const r = await this.prisma.productReview.findUnique({ where: { externalId: reviewExternalId } });
    if (!r || r.shopId !== shopId) throw new NotFoundException('Unknown review');
    const row = await this.prisma.productReview.update({ where: { id: r.id }, data: { sellerReply: text.trim(), sellerRepliedAt: now }, include: reviewInclude });
    return this.view(row);
  }

  /** Average and count per product id (Product.id), for catalog cards. Products without reviews are absent. */
  async ratingsFor(productIds: string[]): Promise<Map<string, { rating: number; reviewCount: number }>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.prisma.productReview.groupBy({ by: ['productId'], where: { productId: { in: productIds } }, _avg: { rating: true }, _count: { _all: true } });
    return new Map(rows.map((g) => [g.productId, { rating: Math.round((g._avg.rating ?? 0) * 10) / 10, reviewCount: g._count._all }]));
  }

  /** Shop rating (all reviews of the shop). */
  async shopRating(shopId: string): Promise<{ rating: number | null; reviewCount: number }> {
    const g = await this.prisma.productReview.aggregate({ where: { shopId }, _avg: { rating: true }, _count: { _all: true } });
    return { rating: g._count._all ? Math.round((g._avg.rating ?? 0) * 10) / 10 : null, reviewCount: g._count._all };
  }
}
