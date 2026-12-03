import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PersistentBusinessClock } from '../src/clock/clock';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_TOKEN, createApp, resetToSeed } from './helpers';
import { pngBytes } from './images';

const admin = { 'x-test-admin-token': ADMIN_TOKEN };

/** docs/product-reviews-plan.md: buyer "Order received" (Phase 2) and the /demo review API (Phase 3). */
describe('Demo order receipt and product reviews', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    http = request(app.getHttpServer());
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetToSeed(app, prisma);
    await app.get(PersistentBusinessClock).reset();
  });

  // ---------- helpers ----------
  async function session(role: 'BUYER' | 'SELLER', index = 0): Promise<{ token: string; shopId: string }> {
    const ids = (await http.get('/demo/identities').expect(200)).body;
    const who = role === 'BUYER' ? ids.buyers[index] : ids.sellers[index];
    const s = (await http.post('/demo/sessions').send({ role, email: who.email, password: '123' }).expect(201)).body;
    return { token: s.sessionToken, shopId: s.shopId };
  }
  const as = (s: { token: string }) => ({ 'x-demo-session': s.token });
  const transition = (id: string, to: string) => http.post(`/test-admin/orders/${id}/transition`).set(admin).send({ to }).expect(201);

  /** Shop with at least two sellable SKUs, and those SKUs. */
  async function shopWithSkus() {
    const shop = await prisma.shop.findFirstOrThrow({ where: { name: { contains: 'Mộc Lan' } } });
    const skus = await prisma.sku.findMany({ where: { shopId: shop.id, status: 'NORMAL', product: { status: 'ACTIVATE' }, inventory: { some: { quantity: { gt: 5 } } } }, orderBy: { externalId: 'asc' }, take: 2 });
    expect(skus).toHaveLength(2);
    return { shop, skus };
  }

  /** Paid order of `buyer` in `shopId`, moved to `to` (DELIVERED by default). */
  async function order(buyer: { token: string }, shopId: string, skuIds: string[], key: string, to: 'DELIVERED' | 'COMPLETED' | 'AWAITING_SHIPMENT' = 'DELIVERED') {
    const c = await http.post(`/demo/shops/${shopId}/checkout`).set(as(buyer)).send({ checkoutKey: key, items: skuIds.map((skuId) => ({ skuId, quantity: 1 })) }).expect(201);
    const id = c.body.order.id as string;
    await http.post(`/demo/shops/${shopId}/orders/${id}/pay`).set(as(buyer)).expect(201);
    if (to === 'AWAITING_SHIPMENT') return id;
    for (const step of ['AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED']) await transition(id, step);
    if (to === 'COMPLETED') await http.post(`/demo/shops/${shopId}/orders/${id}/confirm-receipt`).set(as(buyer)).expect(201);
    return id;
  }

  // ---------- Phase 2: Order received ----------
  describe('POST /demo/shops/:shopId/orders/:orderId/confirm-receipt', () => {
    it('moves a DELIVERED order of the buyer to COMPLETED with a BUYER audit row', async () => {
      const buyer = await session('BUYER');
      const { shop, skus } = await shopWithSkus();
      const id = await order(buyer, shop.id, [skus[0].externalId], 'rcpt-ok-0001');

      const r = await http.post(`/demo/shops/${shop.id}/orders/${id}/confirm-receipt`).set(as(buyer)).expect(201);
      expect(r.body.order.status).toBe('COMPLETED');
      const row = await prisma.order.findFirstOrThrow({ where: { externalId: id }, include: { audits: { orderBy: { at: 'desc' }, take: 1 } } });
      expect(row.completedAt).not.toBeNull();
      expect(row.audits[0]).toMatchObject({ fromStatus: 'DELIVERED', toStatus: 'COMPLETED', actor: 'BUYER' });

      // a second confirmation is refused
      const again = await http.post(`/demo/shops/${shop.id}/orders/${id}/confirm-receipt`).set(as(buyer)).expect(400);
      expect(again.body.code).toBe('receipt_not_allowed');
    });

    it('refuses an order that is not DELIVERED, another buyer, and a seller', async () => {
      const buyer = await session('BUYER', 0);
      const other = await session('BUYER', 1);
      const seller = await session('SELLER', 0);
      const { shop, skus } = await shopWithSkus();
      const paid = await order(buyer, shop.id, [skus[0].externalId], 'rcpt-no-0001', 'AWAITING_SHIPMENT');
      expect((await http.post(`/demo/shops/${shop.id}/orders/${paid}/confirm-receipt`).set(as(buyer)).expect(400)).body.code).toBe('receipt_not_allowed');

      const delivered = await order(buyer, shop.id, [skus[0].externalId], 'rcpt-no-0002');
      await http.post(`/demo/shops/${shop.id}/orders/${delivered}/confirm-receipt`).set(as(other)).expect(404);
      await http.post(`/demo/shops/${seller.shopId}/orders/${delivered}/confirm-receipt`).set(as(seller)).expect(403);
      await http.post(`/demo/shops/${shop.id}/orders/${delivered}/confirm-receipt`).expect(401);
      expect((await prisma.order.findFirstOrThrow({ where: { externalId: delivered } })).status).toBe('DELIVERED');
    });
  });
  // ---------- Phase 3: review API ----------
  const DAY = 24 * 60 * 60 * 1000;
  const upload = (who: { token: string }, shopId: string) =>
    http.post(`/demo/shops/${shopId}/media/images`).set(as(who)).attach('file', pngBytes(40, 30), { filename: 'review.png', contentType: 'image/png' });

  describe('rating an order', () => {
    it('rates every SKU of a completed order once, with photos, and the product page shows it', async () => {
      const buyer = await session('BUYER', 0);
      const { shop, skus } = await shopWithSkus();
      // no completed order in this shop yet: a buyer cannot upload there
      await upload(buyer, shop.id).expect(403);
      const id = await order(buyer, shop.id, skus.map((s) => s.externalId), 'rate-ok-0001', 'COMPLETED');

      const pending = (await http.get('/demo/buyer/reviews/pending').set(as(buyer)).expect(200)).body.items;
      const mine = pending.find((p: any) => p.orderId === id);
      expect(mine.items.map((i: any) => i.skuId).sort()).toEqual(skus.map((s) => s.externalId).sort());

      const photo = (await upload(buyer, shop.id).expect(201)).body;
      const created = await http
        .post(`/demo/shops/${shop.id}/orders/${id}/reviews`)
        .set(as(buyer))
        .send({
          items: [
            { skuId: skus[0].externalId, rating: 5, productQuality: 5, sellerService: 4, deliverySpeed: 5, text: '  Great quality  ', mediaUris: [photo.uri] },
            { skuId: skus[1].externalId, rating: 3, anonymous: true },
          ],
        })
        .expect(201);
      expect(created.body.items).toHaveLength(2);
      const first = created.body.items.find((r: any) => r.skuId === skus[0].externalId);
      expect(first).toMatchObject({ rating: 5, productQuality: 5, sellerService: 4, deliverySpeed: 5, text: 'Great quality', anonymous: false, edited: false, isMine: true, canEdit: true, sellerReply: null, helpfulCount: 0 });
      expect(first.media).toEqual([{ uri: photo.uri, url: expect.stringContaining(`/demo/media/images/`) }]);
      const second = created.body.items.find((r: any) => r.skuId === skus[1].externalId);
      expect(second.author).toMatch(/^.\*\*\*.$/);

      // nothing left to rate for this order, and a second rating is refused
      expect((await http.get('/demo/buyer/reviews/pending').set(as(buyer)).expect(200)).body.items.some((p: any) => p.orderId === id)).toBe(false);
      const dup = await http.post(`/demo/shops/${shop.id}/orders/${id}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 1 }] }).expect(409);
      expect(dup.body.code).toBe('already_reviewed');

      // product page (public), summary and filters
      const productId = first.productId;
      const page = (await http.get(`/demo/catalog/${shop.id}/${productId}/reviews`).expect(200)).body;
      const sameProduct = created.body.items.filter((r: any) => r.productId === productId).length;
      const seeded = await prisma.productReview.count({ where: { productExternalId: productId, shopId: shop.id, orderId: null } });
      expect(page.summary.total).toBe(sameProduct + seeded);
      // the new reviews come first (seeded reviews are dated in the past)
      expect(page.items.slice(0, sameProduct).map((r: any) => r.id)).toContain(first.id);
      expect(page.items[0].isMine).toBe(false);
      // the catalog carries the same rating (detail and list)
      const detail = (await http.get(`/demo/catalog/${shop.id}/${productId}`).expect(200)).body.product;
      expect(detail).toMatchObject({ rating: page.summary.average, reviewCount: page.summary.total });
      const listed = (await http.get('/demo/catalog').query({ shopId: shop.id, limit: 100 }).expect(200)).body.items.find((p: any) => p.id === productId);
      expect(listed).toMatchObject({ rating: page.summary.average, reviewCount: page.summary.total });
      const seededWithMedia = await prisma.productReview.count({ where: { productExternalId: productId, shopId: shop.id, orderId: null, NOT: { mediaUris: { equals: [] } } } });
      const withMedia = (await http.get(`/demo/catalog/${shop.id}/${productId}/reviews?withMedia=true&pageSize=50`).expect(200)).body;
      expect(withMedia.items.map((r: any) => r.id)).toContain(first.id);
      expect(withMedia.summary.withMedia).toBe(1 + seededWithMedia);
      expect(withMedia.items.every((r: any) => r.media.length > 0)).toBe(true);
      expect((await http.get(`/demo/catalog/${shop.id}/${productId}/reviews?rating=5&pageSize=50`).expect(200)).body.items.every((r: any) => r.rating === 5)).toBe(true);
      // the buyer's own view marks own reviews
      expect((await http.get(`/demo/catalog/${shop.id}/${productId}/reviews`).set(as(buyer)).expect(200)).body.items.find((r: any) => r.id === first.id).isMine).toBe(true);

      const list = (await http.get('/demo/buyer/reviews').set(as(buyer)).expect(200)).body.items;
      expect(list.map((r: any) => r.id).sort()).toEqual(created.body.items.map((r: any) => r.id).sort());
    });

    it('refuses orders that are not completed, foreign orders, unknown SKUs, foreign images and a closed window', async () => {
      const buyer = await session('BUYER', 0);
      const other = await session('BUYER', 1);
      const { shop, skus } = await shopWithSkus();
      const delivered = await order(buyer, shop.id, [skus[0].externalId], 'rate-no-0001');
      const one = (sku = skus[0].externalId) => ({ items: [{ skuId: sku, rating: 4 }] });
      expect((await http.post(`/demo/shops/${shop.id}/orders/${delivered}/reviews`).set(as(buyer)).send(one()).expect(422)).body.code).toBe('order_not_completed');

      const done = await order(buyer, shop.id, [skus[0].externalId], 'rate-no-0002', 'COMPLETED');
      await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(other)).send(one()).expect(404);
      expect((await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(buyer)).send(one(skus[1].externalId)).expect(422)).body.code).toBe('sku_not_in_order');
      await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 6 }] }).expect(400);
      await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 4, mediaUris: Array(6).fill('sim-media/x') }] }).expect(400);
      const bad = await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 4, mediaUris: ['sim-media/00000000-0000-4000-8000-000000000000'] }] }).expect(400);
      expect(bad.body.code).toBe('invalid_media');
      const dupSku = await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 4 }, { skuId: skus[0].externalId, rating: 5 }] }).expect(400);
      expect(dupSku.body.code).toBe('duplicate_sku');
      // nothing was written by the failed calls
      expect(await prisma.productReview.count({ where: { orderId: { not: null } } })).toBe(0);

      // 31 days later the order can no longer be rated and is not pending any more
      const clock = app.get(PersistentBusinessClock);
      await clock.setTo(new Date(clock.now().getTime() + 31 * DAY), true);
      expect((await http.post(`/demo/shops/${shop.id}/orders/${done}/reviews`).set(as(buyer)).send(one()).expect(422)).body.code).toBe('review_window_closed');
      expect((await http.get('/demo/buyer/reviews/pending').set(as(buyer)).expect(200)).body.items.some((p: any) => p.orderId === done)).toBe(false);

      // a seller session cannot rate
      const seller = await session('SELLER', 0);
      await http.post(`/demo/shops/${seller.shopId}/orders/${done}/reviews`).set(as(seller)).send(one()).expect(403);
    });

    it('lets the buyer edit once within the edit window', async () => {
      const buyer = await session('BUYER', 0);
      const other = await session('BUYER', 1);
      const { shop, skus } = await shopWithSkus();
      const id = await order(buyer, shop.id, [skus[0].externalId], 'rate-edit-0001', 'COMPLETED');
      const r = (await http.post(`/demo/shops/${shop.id}/orders/${id}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 2, text: 'meh' }] }).expect(201)).body.items[0];

      await http.patch(`/demo/buyer/reviews/${r.id}`).set(as(other)).send({ rating: 1 }).expect(404);
      await http.patch(`/demo/buyer/reviews/${r.id}`).set(as(buyer)).send({}).expect(400);
      const edited = (await http.patch(`/demo/buyer/reviews/${r.id}`).set(as(buyer)).send({ rating: 4, text: 'Better after a week' }).expect(200)).body.review;
      expect(edited).toMatchObject({ rating: 4, text: 'Better after a week', edited: true, canEdit: false });
      expect((await http.patch(`/demo/buyer/reviews/${r.id}`).set(as(buyer)).send({ rating: 5 }).expect(409)).body.code).toBe('edit_limit_reached');
    });

    it('refuses an edit after the edit window', async () => {
      const buyer = await session('BUYER', 0);
      const { shop, skus } = await shopWithSkus();
      const id = await order(buyer, shop.id, [skus[0].externalId], 'rate-edit-0002', 'COMPLETED');
      const r = (await http.post(`/demo/shops/${shop.id}/orders/${id}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 2 }] }).expect(201)).body.items[0];
      const clock = app.get(PersistentBusinessClock);
      await clock.setTo(new Date(clock.now().getTime() + 31 * DAY), true);
      expect((await http.patch(`/demo/buyer/reviews/${r.id}`).set(as(buyer)).send({ rating: 5 }).expect(422)).body.code).toBe('edit_window_closed');
    });
  });

  describe('helpful votes and seller replies', () => {
    it('counts each buyer once, refuses own votes, and lets only the shop seller list and reply', async () => {
      const buyer = await session('BUYER', 0);
      const other = await session('BUYER', 1);
      const { shop, skus } = await shopWithSkus();
      const id = await order(buyer, shop.id, [skus[0].externalId], 'rate-help-0001', 'COMPLETED');
      const r = (await http.post(`/demo/shops/${shop.id}/orders/${id}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 5, text: 'Nice' }] }).expect(201)).body.items[0];

      expect((await http.put(`/demo/reviews/${r.id}/helpful`).set(as(buyer)).expect(403)).body.code).toBe('own_review');
      expect((await http.put(`/demo/reviews/${r.id}/helpful`).set(as(other)).expect(200)).body).toEqual({ id: r.id, helpfulCount: 1, votedHelpful: true });
      expect((await http.put(`/demo/reviews/${r.id}/helpful`).set(as(other)).expect(200)).body.helpfulCount).toBe(1);
      const seen = (await http.get(`/demo/catalog/${shop.id}/${r.productId}/reviews`).set(as(other)).expect(200)).body.items.find((x: any) => x.id === r.id);
      expect(seen).toMatchObject({ helpfulCount: 1, votedHelpful: true });
      expect((await http.delete(`/demo/reviews/${r.id}/helpful`).set(as(other)).expect(200)).body.helpfulCount).toBe(0);
      expect((await http.delete(`/demo/reviews/${r.id}/helpful`).set(as(other)).expect(200)).body.helpfulCount).toBe(0);

      const sellers = (await http.get('/demo/identities').expect(200)).body.sellers as any[];
      const ownerIndex = sellers.findIndex((s) => s.shops.some((x: any) => x.id === shop.id));
      const owner = await session('SELLER', ownerIndex);
      const notOwner = await session('SELLER', ownerIndex === 0 ? 1 : 0);
      if (owner.shopId !== shop.id) await http.post('/demo/sessions/current/shop').set(as(owner)).send({ shopId: shop.id }).expect(201);
      await http.get(`/demo/shops/${shop.id}/reviews`).set(as(notOwner)).expect(403);
      await http.get(`/demo/shops/${shop.id}/reviews`).set(as(buyer)).expect(403);

      const toReply = (await http.get(`/demo/shops/${shop.id}/reviews?replied=false`).set(as(owner)).expect(200)).body;
      const seededOpen = await prisma.productReview.count({ where: { shopId: shop.id, orderId: null, sellerReply: null } });
      expect(toReply.summary.toReply).toBe(1 + seededOpen);
      expect(toReply.summary.total).toBe(await prisma.productReview.count({ where: { shopId: shop.id } }));
      expect(toReply.items[0].id).toBe(r.id);
      expect(toReply.items.every((x: any) => x.sellerReply === null)).toBe(true);
      await http.put(`/demo/shops/${shop.id}/reviews/${r.id}/reply`).set(as(owner)).send({ text: '' }).expect(400);
      const replied = (await http.put(`/demo/shops/${shop.id}/reviews/${r.id}/reply`).set(as(owner)).send({ text: 'Thank you!' }).expect(200)).body.review;
      expect(replied.sellerReply).toMatchObject({ text: 'Thank you!' });
      await http.put(`/demo/shops/${shop.id}/reviews/${r.id}/reply`).set(as(notOwner)).send({ text: 'x' }).expect(403);
      expect((await http.get(`/demo/shops/${shop.id}/reviews?replied=false&pageSize=50`).set(as(owner)).expect(200)).body.items.some((x: any) => x.id === r.id)).toBe(false);
      expect((await http.get(`/demo/catalog/${shop.id}/${r.productId}/reviews`).expect(200)).body.items[0].sellerReply.text).toBe('Thank you!');
    });

    it('pages the product list with an opaque token', async () => {
      const buyer = await session('BUYER', 0);
      const { shop, skus } = await shopWithSkus();
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const o = await order(buyer, shop.id, [skus[0].externalId], `rate-page-000${i}`, 'COMPLETED');
        ids.push((await http.post(`/demo/shops/${shop.id}/orders/${o}/reviews`).set(as(buyer)).send({ items: [{ skuId: skus[0].externalId, rating: 4 }] }).expect(201)).body.items[0].productId);
      }
      const url = `/demo/catalog/${shop.id}/${ids[0]}/reviews?pageSize=2`;
      const total = await prisma.productReview.count({ where: { shopId: shop.id, productExternalId: ids[0] } });
      const seen: string[] = [];
      let token = '';
      do {
        const pg = (await http.get(`${url}${token ? `&pageToken=${token}` : ''}`).expect(200)).body;
        expect(pg.items.length).toBeLessThanOrEqual(2);
        seen.push(...pg.items.map((r: any) => r.id));
        token = pg.nextPageToken;
      } while (token);
      expect(seen).toHaveLength(total);
      expect(new Set(seen).size).toBe(total);
      await http.get(`${url}&pageToken=garbage`).expect(400);
      await http.get(`/demo/catalog/${shop.id}/no-such-product/reviews`).expect(404);
    });
  });
});
