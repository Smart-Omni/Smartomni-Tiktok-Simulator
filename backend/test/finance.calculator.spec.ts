import {
  buildOrderFinanceTransaction,
  buildUnsettledTransaction,
  hasPendingReturn,
  isOrderSettled,
  isOrderUnsettled,
  isSellerFaultReturnReason,
  OrderForFinance,
  vnDayBucket,
} from '../src/tiktok/finance.calculator';

function makeOrder(overrides: Partial<OrderForFinance> = {}): OrderForFinance {
  const createdAt = new Date('2026-11-28T03:00:00Z'); // 10:00 GMT+7 on 2026-11-28
  const completedAt = new Date('2026-11-29T05:00:00Z'); // 12:00 GMT+7 on 2026-11-29
  return {
    id: 'ord-uuid-1',
    shopId: 'shop-1',
    externalId: 'TT-ORD-1',
    seq: 1,
    buyerId: 'buyer-1',
    status: 'COMPLETED',
    createdAt,
    updatedAt: completedAt,
    paidAt: createdAt,
    rtsAt: createdAt,
    collectionAt: createdAt,
    deliveredAt: completedAt,
    completedAt,
    cancelledAt: null,
    cancelReason: null,
    cancellationInitiator: null,
    buyerRequestedCancel: false,
    warehouseId: 'wh-1',
    stockReleased: false,
    checkoutKey: 'ck-1',
    paymentMethodName: 'Fake payment (simulator)',
    buyerMessage: '',
    recipientName: 'Nguyen Van A',
    recipientPhone: '0900000001',
    addressLine: '123 Le Loi',
    district: 'Q1',
    city: 'HCM',
    postalCode: '700000',
    currency: 'VND',
    originalProductPrice: 300000,
    sellerDiscount: 20000,
    platformDiscount: 10000,
    originalShippingFee: 25000,
    shippingFeeDiscount: 5000,
    tax: 0,
    lines: [
      {
        id: 'line-1',
        orderId: 'ord-uuid-1',
        externalId: 'LINE-1',
        skuId: 'sku-1',
        skuExternalId: 'SKU-EXT-1',
        productExternalId: 'PROD-1',
        productName: 'Ao So Mi',
        skuName: 'Trang / M',
        sellerSku: 'ASM-M',
        originalPrice: 200000,
        salePrice: 185000,
        sellerDiscount: 15000,
        platformDiscount: 5000,
        packageId: 'pkg-1',
        displayStatus: 'COMPLETED',
      },
      {
        id: 'line-2',
        orderId: 'ord-uuid-1',
        externalId: 'LINE-2',
        skuId: 'sku-2',
        skuExternalId: 'SKU-EXT-2',
        productExternalId: 'PROD-2',
        productName: 'Quan Tay',
        skuName: 'Den / L',
        sellerSku: 'QT-L',
        originalPrice: 100000,
        salePrice: 95000,
        sellerDiscount: 5000,
        platformDiscount: 5000,
        packageId: 'pkg-1',
        displayStatus: 'COMPLETED',
      },
    ],
    aftersaleRequests: [],
    ...overrides,
  };
}

describe('finance.calculator (official TikTok Shop VN policy)', () => {
  it('computes UTC+7 day bucket accurately across midnight boundary', () => {
    // 2026-11-28T17:30:00Z = 2026-11-29 00:30 GMT+7
    const b = vnDayBucket(new Date('2026-11-28T17:30:00Z'));
    expect(b.key).toBe('20261129');
    expect(b.dayStartEpoch).toBe(Math.floor(Date.parse('2026-11-28T17:00:00Z') / 1000));
  });

  it('calculates VN fees, tax withholding, shipping, and exact settlement identity for a COMPLETED order', () => {
    const order = makeOrder();
    const txn = buildOrderFinanceTransaction(order);

    expect(txn.status).toBe('SETTLED');
    expect(txn.estimated).toBe(false);
    expect(txn.statement_id).toBe('ST-20261129');
    expect(txn.currency).toBe('VND');

    // Merchandise after seller discount = 300,000 - 20,000 = 280,000
    // Customer paid shipping = 25,000 - 5,000 = 20,000
    // Buyer payment = 300,000 - 20,000 - 10,000 + 20,000 = 290,000
    // Transaction fee base = buyerPayment(290,000) + platformDiscount(10,000) = 300,000 -> 6% = -18,000
    // Platform commission = 4% of 280,000 = -11,200
    // Order processing fee = -3,000
    // VAT 1.0% of 280,000 = -2,800; PIT 0.5% of 280,000 = -1,400
    // Fee & tax total = -11,200 - 18,000 - 3,000 - 2,800 - 1,400 = -36,400
    // Shipping cost = 20,000 - 25,000 = -5,000
    // Settlement = 280,000 - 36,400 - 5,000 = 238,600
    expect(txn.revenue_amount).toBe('280000');
    expect(txn.fee_tax_breakdown.fee.platform_commission_amount).toBe('-11200');
    expect(txn.fee_tax_breakdown.fee.transaction_fee_amount).toBe('-18000');
    expect(txn.fee_tax_breakdown.fee.order_processing_fee_amount).toBe('-3000');
    expect(txn.fee_tax_breakdown.tax.vat_amount).toBe('-2800');
    expect(txn.fee_tax_breakdown.tax.pit_amount).toBe('-1400');
    expect(txn.fee_and_tax_amount).toBe('-36400');
    expect(txn.shipping_cost_breakdown.customer_paid_shipping_fee_amount).toBe('20000');
    expect(txn.shipping_cost_breakdown.actual_shipping_fee_amount).toBe('-25000');
    expect(txn.shipping_cost_breakdown.return_shipping_fee_amount).toBe('0');
    expect(txn.shipping_cost_amount).toBe('-5000');
    expect(txn.settlement_amount).toBe('238600');

    const sum =
      Number(txn.revenue_amount) +
      Number(txn.fee_and_tax_amount) +
      Number(txn.shipping_cost_amount) +
      Number(txn.adjustment_amount);
    expect(sum).toBe(Number(txn.settlement_amount));

    // SKU transactions sum to order totals to the exact VND
    const skuRevSum = txn.sku_transactions.reduce((acc, l) => acc + Number(l.revenue_amount), 0);
    const skuFeeSum = txn.sku_transactions.reduce((acc, l) => acc + Number(l.fee_and_tax_amount), 0);
    const skuShipSum = txn.sku_transactions.reduce((acc, l) => acc + Number(l.shipping_cost_amount), 0);
    const skuSettleSum = txn.sku_transactions.reduce((acc, l) => acc + Number(l.settlement_amount), 0);
    expect(skuRevSum).toBe(Number(txn.revenue_amount));
    expect(skuFeeSum).toBe(Number(txn.fee_and_tax_amount));
    expect(skuShipSum).toBe(Number(txn.shipping_cost_amount));
    expect(skuSettleSum).toBe(Number(txn.settlement_amount));
  });

  it('charges reverse shipping only on seller-fault RETURN_AND_REFUND and refunds fees proportionally', () => {
    expect(isSellerFaultReturnReason('DAMAGED_ITEM')).toBe(true);
    expect(isSellerFaultReturnReason('WRONG_ITEM')).toBe(true);
    expect(isSellerFaultReturnReason('NOT_AS_DESCRIBED')).toBe(true);
    expect(isSellerFaultReturnReason('CHANGED_MIND')).toBe(false);

    const sellerFaultOrder = makeOrder({
      aftersaleRequests: [
        {
          externalId: 'RET-1',
          kind: 'RETURN',
          type: 'RETURN_AND_REFUND',
          status: 'RETURN_OR_REFUND_REQUEST_COMPLETE',
          reason: 'DAMAGED_ITEM',
          arbitrationStatus: 'NO_ARBITRATION',
          refundSubtotal: 95000,
          refundShipping: 0,
          refundTotal: 95000,
        },
      ],
    });
    const sellerFaultTxn = buildOrderFinanceTransaction(sellerFaultOrder);
    expect(sellerFaultTxn.shipping_cost_breakdown.return_shipping_fee_amount).toBe('-20000');
    expect(sellerFaultTxn.revenue_amount).toBe('185000'); // 280,000 - 95,000
    expect(sellerFaultTxn.fee_tax_breakdown.fee.platform_commission_amount).toBe('-7400'); // 4% of 185,000

    const buyerFaultOrder = makeOrder({
      aftersaleRequests: [
        {
          externalId: 'RET-2',
          kind: 'RETURN',
          type: 'RETURN_AND_REFUND',
          status: 'RETURN_OR_REFUND_REQUEST_SUCCESS',
          reason: 'CHANGED_MIND',
          arbitrationStatus: 'NO_ARBITRATION',
          refundSubtotal: 95000,
          refundShipping: 0,
          refundTotal: 95000,
        },
      ],
    });
    const buyerFaultTxn = buildOrderFinanceTransaction(buyerFaultOrder);
    expect(buyerFaultTxn.shipping_cost_breakdown.return_shipping_fee_amount).toBe('0');
  });

  it('waives order processing fee and platform commission on full refund', () => {
    const fullRefundOrder = makeOrder({
      aftersaleRequests: [
        {
          externalId: 'RET-FULL',
          kind: 'RETURN',
          type: 'REFUND',
          status: 'RETURN_OR_REFUND_REQUEST_COMPLETE',
          reason: 'DAMAGED_ITEM',
          arbitrationStatus: 'NO_ARBITRATION',
          refundSubtotal: 280000,
          refundShipping: 20000,
          refundTotal: 300000,
        },
      ],
    });
    const txn = buildOrderFinanceTransaction(fullRefundOrder);
    expect(txn.revenue_amount).toBe('0');
    expect(txn.fee_tax_breakdown.fee.platform_commission_amount).toBe('0');
    expect(txn.fee_tax_breakdown.fee.transaction_fee_amount).toBe('0');
    expect(txn.fee_tax_breakdown.fee.order_processing_fee_amount).toBe('0');
    expect(txn.fee_tax_breakdown.tax.vat_amount).toBe('0');
    expect(txn.fee_tax_breakdown.tax.pit_amount).toBe('0');
    expect(txn.shipping_cost_breakdown.return_shipping_fee_amount).toBe('0'); // REFUND only, no physical return
  });

  it('holds settlement on COMPLETED orders with an open return or arbitration', () => {
    const heldOrder = makeOrder({
      aftersaleRequests: [
        {
          externalId: 'RET-OPEN',
          kind: 'RETURN',
          type: 'RETURN_AND_REFUND',
          status: 'AWAITING_BUYER_SHIP',
          reason: 'WRONG_ITEM',
          arbitrationStatus: 'NO_ARBITRATION',
          refundSubtotal: 95000,
          refundShipping: 0,
          refundTotal: 95000,
        },
      ],
    });
    expect(hasPendingReturn(heldOrder)).toBe(true);
    expect(isOrderSettled(heldOrder)).toBe(false);
    expect(isOrderUnsettled(heldOrder)).toBe(true);

    const txn = buildOrderFinanceTransaction(heldOrder);
    expect(txn.status).toBe('UNSETTLED');
    expect(txn.estimated).toBe(true);
    expect(txn.statement_id).toBeNull();

    const unsettled = buildUnsettledTransaction(heldOrder);
    expect(unsettled.est_settlement_amount).toBe(txn.settlement_amount);
    expect(unsettled.est_fee_tax_amount).toBe(txn.fee_and_tax_amount);
  });

  it.each([
    ['NO_ARBITRATION', true],
    ['IN_ARBITRATION', false],
    ['ARBITRATION_WIN', true],
    ['ARBITRATION_LOSS', true],
  ])('a rejected return parcel with %s: settled = %s, without a refund', (arbitrationStatus, settled) => {
    const order = makeOrder({
      aftersaleRequests: [
        { externalId: 'RET-REJ', kind: 'RETURN', type: 'RETURN_AND_REFUND', status: 'REJECT_RECEIVE_PACKAGE', reason: 'WRONG_ITEM', arbitrationStatus, refundSubtotal: 95000, refundShipping: 0, refundTotal: 95000 },
      ],
    });
    expect(isOrderSettled(order)).toBe(settled);
    expect(isOrderUnsettled(order)).toBe(!settled);
    expect(buildOrderFinanceTransaction(order).revenue_breakdown.customer_refund_amount).toBe(buildOrderFinanceTransaction(makeOrder()).revenue_breakdown.customer_refund_amount);
  });

  it('returns zeroed transaction for UNPAID and CANCELLED orders', () => {
    for (const status of ['UNPAID', 'CANCELLED']) {
      const txn = buildOrderFinanceTransaction(makeOrder({ status }));
      expect(txn.status).toBe(status);
      expect(txn.settlement_amount).toBe('0');
      expect(txn.revenue_amount).toBe('0');
      expect(txn.fee_and_tax_amount).toBe('0');
      expect(txn.shipping_cost_amount).toBe('0');
      expect(txn.statement_id).toBeNull();
    }
  });
});
