import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { hashToken } from '../common/hash';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { MAX_REPLY_TEXT, MAX_REVIEW_MEDIA, MAX_REVIEW_TEXT } from '../reviews/review-rules';
import { ReviewsService } from '../reviews/reviews.service';
import { assertSellerShop, assertShopAccess, DemoPrincipal, DemoRequest, DemoSessionGuard } from './demo-session.guard';

const star = z.number().int().min(1).max(5);
const subStar = star.nullable().optional();
const ReviewFields = {
  rating: star,
  productQuality: subStar,
  sellerService: subStar,
  deliverySpeed: subStar,
  text: z.string().max(MAX_REVIEW_TEXT).optional(),
  mediaUris: z.array(z.string().min(1).max(200)).max(MAX_REVIEW_MEDIA).optional(),
  anonymous: z.boolean().optional(),
};
const CreateReviews = z.object({ items: z.array(z.object({ skuId: z.string().min(1).max(100), ...ReviewFields })).min(1).max(20) });
const EditReview = z
  .object({ ...ReviewFields, rating: star.optional() })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'Send at least one field to change' });
const ReplyBody = z.object({ text: z.string().trim().min(1).max(MAX_REPLY_TEXT) });
const flag = z.enum(['true', 'false']).transform((v) => v === 'true').optional();
const ListQuery = z.object({
  rating: z.coerce.number().int().min(1).max(5).optional(),
  withMedia: flag,
  withText: flag,
  pageToken: z.string().max(500).optional(),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
const SellerListQuery = ListQuery.extend({ replied: flag });

function buyerId(p: DemoPrincipal): string {
  if (p.role !== 'BUYER' || !p.buyerId) throw new ForbiddenException('Only a buyer session can do this');
  return p.buyerId;
}

/**
 * Product reviews on the /demo router (docs/product-reviews-plan.md, DECISIONS RV-1, RV-2). Not a TikTok API.
 * Public list on the product page; buyer rate / edit / helpful; seller list and reply.
 */
@Controller()
export class ReviewsDemoController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** The buyer behind an optional `x-demo-session` (public endpoints only mark the viewer's own data with it). */
  private async optionalBuyer(req: DemoRequest): Promise<string | null> {
    const raw = req.header('x-demo-session');
    if (!raw) return null;
    const s = await this.prisma.demoSession.findUnique({ where: { tokenHash: hashToken(raw) }, select: { role: true, buyerId: true, expiresAt: true } });
    return s && s.role === 'BUYER' && s.expiresAt.getTime() >= Date.now() ? s.buyerId : null;
  }

  @Get('catalog/:shopId/:productId/reviews')
  async productReviews(@Req() req: DemoRequest, @Param('shopId') shopId: string, @Param('productId') productId: string, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    const viewer = await this.optionalBuyer(req);
    return this.reviews.listForProduct(shopId, productId, { rating: q.rating, withMedia: q.withMedia, withText: q.withText }, q.pageToken, q.pageSize, viewer);
  }

  // ---- buyer ----------------------------------------------------------------------------------------------------

  @Get('buyer/reviews/pending')
  @UseGuards(DemoSessionGuard)
  async pending(@Req() req: DemoRequest) {
    return { items: await this.reviews.pendingForBuyer(buyerId(req.demo!)) };
  }

  @Get('buyer/reviews')
  @UseGuards(DemoSessionGuard)
  async mine(@Req() req: DemoRequest) {
    return { items: await this.reviews.listForBuyer(buyerId(req.demo!)) };
  }

  @Post('shops/:shopId/orders/:orderId/reviews')
  @UseGuards(DemoSessionGuard)
  async create(@Req() req: DemoRequest, @Param('shopId') shopId: string, @Param('orderId') orderId: string, @Body(new ZodPipe(CreateReviews)) body: z.infer<typeof CreateReviews>) {
    const p = req.demo!;
    await assertShopAccess(p, shopId, this.prisma);
    return { items: await this.reviews.create(buyerId(p), shopId, orderId, body.items) };
  }

  @Patch('buyer/reviews/:reviewId')
  @UseGuards(DemoSessionGuard)
  async edit(@Req() req: DemoRequest, @Param('reviewId') reviewId: string, @Body(new ZodPipe(EditReview)) body: z.infer<typeof EditReview>) {
    return { review: await this.reviews.edit(buyerId(req.demo!), reviewId, body) };
  }

  @Put('reviews/:reviewId/helpful')
  @UseGuards(DemoSessionGuard)
  async helpful(@Req() req: DemoRequest, @Param('reviewId') reviewId: string) {
    return this.reviews.setHelpful(buyerId(req.demo!), reviewId, true);
  }

  @Delete('reviews/:reviewId/helpful')
  @HttpCode(200)
  @UseGuards(DemoSessionGuard)
  async unhelpful(@Req() req: DemoRequest, @Param('reviewId') reviewId: string) {
    return this.reviews.setHelpful(buyerId(req.demo!), reviewId, false);
  }

  // ---- seller ---------------------------------------------------------------------------------------------------

  @Get('shops/:shopId/reviews')
  @UseGuards(DemoSessionGuard)
  async shopReviews(@Req() req: DemoRequest, @Param('shopId') shopId: string, @Query(new ZodPipe(SellerListQuery)) q: z.infer<typeof SellerListQuery>) {
    assertSellerShop(req.demo!, shopId);
    return this.reviews.listForShop(shopId, { rating: q.rating, withMedia: q.withMedia, withText: q.withText, replied: q.replied }, q.pageToken, q.pageSize);
  }

  @Put('shops/:shopId/reviews/:reviewId/reply')
  @UseGuards(DemoSessionGuard)
  async reply(@Req() req: DemoRequest, @Param('shopId') shopId: string, @Param('reviewId') reviewId: string, @Body(new ZodPipe(ReplyBody)) body: z.infer<typeof ReplyBody>) {
    assertSellerShop(req.demo!, shopId);
    return { review: await this.reviews.reply(shopId, reviewId, body.text) };
  }
}
