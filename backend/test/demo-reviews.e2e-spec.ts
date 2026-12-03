import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PersistentBusinessClock } from '../src/clock/clock';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_TOKEN, createApp, resetToSeed } from './helpers';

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
});
