import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { APP_CONFIG, AppConfig } from '../src/config/config';
import { PrismaService } from '../src/prisma/prisma.service';
import { ADMIN_TOKEN, createApp, resetToSeed } from './helpers';
import { TiktokTestClient } from './tiktok-client';

describe('TikTok Finance API (202309 statements, 202501 transactions, 202507 unsettled)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: ReturnType<typeof request>;
  let tk: TiktokTestClient;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    http = request(app.getHttpServer());
    tk = new TiktokTestClient(http, app.get<AppConfig>(APP_CONFIG));
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetToSeed(app, prisma);
  });

  async function createOrder(
    buyer: { token: string; shopId: string },
    checkoutKey: string,
    targetStatus: 'UNPAID' | 'AWAITING_SHIPMENT' | 'DELIVERED' | 'COMPLETED',
  ) {
    const created = (await tk.checkout(buyer, [{ skuId: 'sim-sku-a-TEE-WHT-M', quantity: 2 }], checkoutKey).expect(201)).body;
    const orderId = created.order.id as string;
    const externalId = created.order.id as string;
    if (targetStatus === 'UNPAID') return { orderId, externalId };

    await tk.pay(buyer, orderId).expect(201);
    if (targetStatus === 'AWAITING_SHIPMENT') return { orderId, externalId };

    const transitions = ['AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED'];
    if (targetStatus === 'COMPLETED') transitions.push('COMPLETED');
    for (const next of transitions) {
      await http
        .post(`/test-admin/orders/${orderId}/transition`)
        .set('x-test-admin-token', ADMIN_TOKEN)
        .send({ to: next })
        .expect(201);
    }
    return { orderId, externalId };
  }

  it('serves 202309 statements, 202501 statement/order transactions, and 202507 unsettled with exact VN accounting', async () => {
    const { accessToken, seller } = await tk.connect(0);
    const buyer = await tk.buyerSession(0);

    // Freeze business clock to 2026-11-28 10:00 GMT+7
    await http
      .put('/test-admin/clock')
      .set('x-test-admin-token', ADMIN_TOKEN)
      .send({ setTo: '2026-11-28T03:00:00.000Z', freeze: true })
      .expect(200);

    const settledOrder = await createOrder(buyer, 'fin-settled-1', 'COMPLETED');
    const inFlightOrder = await createOrder(buyer, 'fin-inflight-1', 'AWAITING_SHIPMENT');
    const unpaidOrder = await createOrder(buyer, 'fin-unpaid-1', 'UNPAID');

    // 1. Order statement transactions for COMPLETED order
    const orderTxnRes = await tk
      .call('GET', `/finance/202501/orders/${settledOrder.externalId}/statement_transactions`, accessToken)
      .expect(200);
    expect(orderTxnRes.body.code).toBe(0);
    const data = orderTxnRes.body.data;
    expect(data.order_id).toBe(settledOrder.externalId);
    expect(data.statement_transactions).toHaveLength(1);
    const txn = data.statement_transactions[0];
    expect(txn.status).toBe('SETTLED');
    expect(txn.estimated).toBe(false);
    expect(txn.statement_id).toBe('ST-20261128');
    expect(txn.fee_tax_breakdown.fee.order_processing_fee_amount).toBe('-3000');
    expect(Number(txn.fee_tax_breakdown.fee.platform_commission_amount)).toBeLessThan(0);
    expect(Number(txn.fee_tax_breakdown.fee.transaction_fee_amount)).toBeLessThan(0);
    expect(Number(txn.fee_tax_breakdown.tax.vat_amount)).toBeLessThan(0);
    expect(Number(txn.fee_tax_breakdown.tax.pit_amount)).toBeLessThan(0);
    expect(
      Number(txn.revenue_amount) + Number(txn.fee_and_tax_amount) + Number(txn.shipping_cost_amount) + Number(txn.adjustment_amount),
    ).toBe(Number(txn.settlement_amount));
    expect(txn.sku_transactions).toHaveLength(2);

    // 2. Daily statements (202309)
    const stRes = await tk.call('GET', '/finance/202309/statements', accessToken, { query: { page_size: '10' } }).expect(200);
    expect(stRes.body.data.total_count).toBe(1);
    expect(stRes.body.data.statements[0]).toMatchObject({
      id: 'ST-20261128',
      payment_id: 'PAY-20261128',
      payment_status: 'PAID',
      currency: 'VND',
      order_count: 1,
      settlement_amount: txn.settlement_amount,
    });

    // 3. Statement transactions drill-down (202501)
    const stTxnRes = await tk
      .call('GET', '/finance/202501/statements/ST-20261128/statement_transactions', accessToken, { query: { page_size: '10' } })
      .expect(200);
    expect(stTxnRes.body.data.id).toBe('ST-20261128');
    expect(stTxnRes.body.data.total_count).toBe(1);
    expect(stTxnRes.body.data.statement_transactions[0].order_id).toBe(settledOrder.externalId);

    // Unknown statement returns 404 statement_not_found
    const missingSt = await tk
      .call('GET', '/finance/202501/statements/ST-20990101/statement_transactions', accessToken)
      .expect(404);
    expect(missingSt.body.simulator_fault.kind).toBe('statement_not_found');

    // 4. Unsettled transactions (202507) includes in-flight order, excludes COMPLETED and UNPAID
    const unsettledRes = await tk
      .call('GET', '/finance/202507/orders/unsettled', accessToken, { query: { page_size: '10' } })
      .expect(200);
    expect(unsettledRes.body.data.total_count).toBe(1);
    expect(unsettledRes.body.data.transactions[0]).toMatchObject({
      order_id: inFlightOrder.externalId,
      status: 'UNSETTLED',
      estimated: true,
    });
    expect(unsettledRes.body.data.transactions[0].est_settlement_amount).toBeDefined();

    // 5. UNPAID order returns zeroed breakdown
    const unpaidRes = await tk
      .call('GET', `/finance/202501/orders/${unpaidOrder.externalId}/statement_transactions`, accessToken)
      .expect(200);
    expect(unpaidRes.body.data.settlement_amount).toBe('0');

    // 6. Shop isolation: another shop gets 404 on shop A's order
    const shopB = await tk.connect(1);
    expect(shopB.seller.shopId).not.toBe(seller.shopId);
    const isoRes = await tk
      .call('GET', `/finance/202501/orders/${settledOrder.externalId}/statement_transactions`, shopB.accessToken)
      .expect(404);
    expect(isoRes.body.simulator_fault.kind).toBe('order_not_found');
  });

  it('enforces sim.finance.read scope and rejects tokens without it', async () => {
    const { accessToken } = await tk.connect(0);
    await prisma.token.updateMany({ data: { scopes: ['sim.order.read'] } });

    const res = await tk.call('GET', '/finance/202309/statements', accessToken).expect(403);
    expect(res.body.simulator_fault.kind).toBe('missing_scope');
  });
});
