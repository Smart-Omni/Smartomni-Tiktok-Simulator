import type { AftersaleRequest, Order, OrderLine } from '@prisma/client';

export type OrderForFinance = Order & {
  lines: OrderLine[];
  aftersaleRequests: Pick<
    AftersaleRequest,
    'externalId' | 'kind' | 'type' | 'status' | 'reason' | 'arbitrationStatus' | 'refundSubtotal' | 'refundShipping' | 'refundTotal'
  >[];
};

/**
 * Official TikTok Shop Vietnam (VN) Domestic Individual/Household Seller fee constants (2025–2026):
 * - Platform commission: 4% (standard Fashion/Apparel VN category rate) on retained merchandise.
 * - Transaction fee: 6% on (buyer payment + platform discount - confirmed refund total).
 * - Order processing fee: fixed 3,000 VND per non-fully-refunded order (tax-inclusive).
 * - VN tax withholding (Decree 117/2025/ND-CP): 1.0% VAT + 0.5% PIT = 1.5% on retained merchandise.
 * - Reverse shipping fee: 20,000 VND charged to seller only on seller-fault RETURN_AND_REFUND.
 */
export const VN_PLATFORM_COMMISSION_RATE = 0.04;
export const VN_TRANSACTION_FEE_RATE = 0.06;
export const VN_ORDER_PROCESSING_FEE_VND = 3000;
export const VN_VAT_WITHHOLDING_RATE = 0.01;
export const VN_PIT_WITHHOLDING_RATE = 0.005;
export const VN_REVERSE_SHIPPING_FEE_VND = 20000;

export const SETTLED_RETURN_STATUSES = new Set([
  'RETURN_OR_REFUND_REQUEST_SUCCESS',
  'RETURN_OR_REFUND_REQUEST_COMPLETE',
]);

export const PENDING_RETURN_STATUSES = new Set([
  'RETURN_OR_REFUND_REQUEST_PENDING',
  'AWAITING_BUYER_RESPONSE',
  'AWAITING_BUYER_SHIP',
  'BUYER_SHIPPED_ITEM',
  'REJECT_RECEIVE_PACKAGE',
]);

export const IN_FLIGHT_ORDER_STATUSES = new Set([
  'AWAITING_SHIPMENT',
  'PARTIALLY_SHIPPING',
  'AWAITING_COLLECTION',
  'IN_TRANSIT',
  'DELIVERED',
]);

export const SELLER_FAULT_RETURN_REASONS = new Set([
  'DAMAGED_ITEM',
  'NOT_AS_DESCRIBED',
  'WRONG_ITEM',
]);

const VN_OFFSET_MS = 7 * 3600 * 1000;
const secs = (d: Date): number => Math.floor(d.getTime() / 1000);
const s = (n: number): string => String(n);

/** UTC+7 calendar day key (YYYYMMDD) and epoch seconds of start of that day. */
export function vnDayBucket(d: Date): { key: string; dayStartEpoch: number } {
  const shifted = new Date(d.getTime() + VN_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const key = `${y}${String(m + 1).padStart(2, '0')}${String(day).padStart(2, '0')}`;
  const dayStartUtcMs = Date.UTC(y, m, day) - VN_OFFSET_MS;
  return { key, dayStartEpoch: Math.floor(dayStartUtcMs / 1000) };
}

export function isSellerFaultReturnReason(reason: string | null | undefined): boolean {
  if (!reason) return false;
  return SELLER_FAULT_RETURN_REASONS.has(reason.trim().toUpperCase());
}

/** True when an order has an open return or active arbitration that pauses settlement. */
export function hasPendingReturn(o: Pick<OrderForFinance, 'aftersaleRequests'>): boolean {
  return o.aftersaleRequests.some(
    (r) => r.kind === 'RETURN' && (PENDING_RETURN_STATUSES.has(r.status) || r.arbitrationStatus === 'IN_ARBITRATION'),
  );
}

/** Official TikTok rule: settled only when COMPLETED and no return/arbitration is pending. */
export function isOrderSettled(o: Pick<OrderForFinance, 'status' | 'aftersaleRequests'>): boolean {
  return o.status === 'COMPLETED' && !hasPendingReturn(o);
}

/** Paid in-flight orders or COMPLETED orders held by a pending return/arbitration. */
export function isOrderUnsettled(o: Pick<OrderForFinance, 'status' | 'aftersaleRequests'>): boolean {
  return IN_FLIGHT_ORDER_STATUSES.has(o.status) || (o.status === 'COMPLETED' && hasPendingReturn(o));
}

/** Largest-remainder proportional integer split preserving exact sum and sign. */
function distribute(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const sign = total < 0 ? -1 : 1;
  const absTotal = Math.abs(total);
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sumW === 0) {
    const base = Math.floor(absTotal / n);
    const rem = absTotal % n;
    return weights.map((_, i) => sign * (base + (i < rem ? 1 : 0)));
  }
  const raw = weights.map((w) => (absTotal * Math.max(0, w)) / sumW);
  const floors = raw.map((x) => Math.floor(x));
  const left = absTotal - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, frac: x - floors[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < left; k++) floors[order[k].i] += 1;
  return floors.map((v) => sign * v);
}

export interface OrderFinanceTransaction {
  id: string;
  transaction_id: string;
  type: 'ORDER';
  order_id: string;
  statement_id: string | null;
  statement_time: number | null;
  order_create_time: number;
  status: string;
  estimated: boolean;
  currency: string;
  revenue_amount: string;
  fee_and_tax_amount: string;
  shipping_cost_amount: string;
  adjustment_amount: string;
  settlement_amount: string;
  revenue_breakdown: {
    subtotal_before_discount_amount: string;
    seller_discount_amount: string;
    platform_discount_amount: string;
    refund_subtotal_before_discount_amount: string;
    seller_discount_refund_amount: string;
    cod_service_fee_amount: string;
    gross_sales_amount: string;
    customer_refund_amount: string;
  };
  fee_tax_breakdown: {
    fee: {
      platform_commission_amount: string;
      transaction_fee_amount: string;
      order_processing_fee_amount: string;
      sfp_service_fee_amount: string;
      affiliate_commission_amount: string;
    };
    tax: {
      vat_amount: string;
      pit_amount: string;
    };
  };
  shipping_cost_breakdown: {
    customer_paid_shipping_fee_amount: string;
    actual_shipping_fee_amount: string;
    shipping_fee_subsidy_amount: string;
    seller_shipping_discount_amount: string;
    return_shipping_fee_amount: string;
  };
  sku_transactions: {
    order_line_item_id: string;
    sku_id: string;
    seller_sku: string;
    product_name: string;
    revenue_amount: string;
    fee_and_tax_amount: string;
    shipping_cost_amount: string;
    adjustment_amount: string;
    settlement_amount: string;
    revenue_breakdown: {
      subtotal_before_discount_amount: string;
      seller_discount_amount: string;
      refund_subtotal_before_discount_amount: string;
    };
    fee_tax_breakdown: {
      fee: {
        platform_commission_amount: string;
        transaction_fee_amount: string;
        order_processing_fee_amount: string;
      };
      tax: {
        vat_amount: string;
        pit_amount: string;
      };
    };
    shipping_cost_breakdown: {
      customer_paid_shipping_fee_amount: string;
      actual_shipping_fee_amount: string;
      return_shipping_fee_amount: string;
    };
  }[];
}

/**
 * Deterministic official TikTok Shop Vietnam (VN) finance model for one order (v202501 schema).
 * Sign convention: positive = seller credit/inflow, negative = seller charge/deduction.
 * Invariant: `settlement_amount === revenue_amount + fee_and_tax_amount + shipping_cost_amount + adjustment_amount`.
 */
export function buildOrderFinanceTransaction(o: OrderForFinance): OrderFinanceTransaction {
  const settled = isOrderSettled(o);
  const unsettled = isOrderUnsettled(o);
  const inactive = o.status === 'UNPAID' || o.status === 'CANCELLED';

  const settlementDate = settled ? (o.completedAt ?? o.updatedAt) : null;
  const bucket = settlementDate ? vnDayBucket(settlementDate) : null;
  const statementId = bucket ? `ST-${bucket.key}` : null;
  const statementTime = settlementDate ? secs(settlementDate) : null;
  const status = settled ? 'SETTLED' : unsettled ? 'UNSETTLED' : o.status;

  if (inactive) {
    return {
      id: `TXN-${o.externalId}`,
      transaction_id: `TXN-${o.externalId}`,
      type: 'ORDER',
      order_id: o.externalId,
      statement_id: null,
      statement_time: null,
      order_create_time: secs(o.createdAt),
      status,
      estimated: false,
      currency: o.currency,
      revenue_amount: '0',
      fee_and_tax_amount: '0',
      shipping_cost_amount: '0',
      adjustment_amount: '0',
      settlement_amount: '0',
      revenue_breakdown: {
        subtotal_before_discount_amount: '0',
        seller_discount_amount: '0',
        platform_discount_amount: '0',
        refund_subtotal_before_discount_amount: '0',
        seller_discount_refund_amount: '0',
        cod_service_fee_amount: '0',
        gross_sales_amount: '0',
        customer_refund_amount: '0',
      },
      fee_tax_breakdown: {
        fee: {
          platform_commission_amount: '0',
          transaction_fee_amount: '0',
          order_processing_fee_amount: '0',
          sfp_service_fee_amount: '0',
          affiliate_commission_amount: '0',
        },
        tax: {
          vat_amount: '0',
          pit_amount: '0',
        },
      },
      shipping_cost_breakdown: {
        customer_paid_shipping_fee_amount: '0',
        actual_shipping_fee_amount: '0',
        shipping_fee_subsidy_amount: '0',
        seller_shipping_discount_amount: '0',
        return_shipping_fee_amount: '0',
      },
      sku_transactions: o.lines.map((l) => ({
        order_line_item_id: l.externalId,
        sku_id: l.skuExternalId,
        seller_sku: l.sellerSku,
        product_name: l.productName,
        revenue_amount: '0',
        fee_and_tax_amount: '0',
        shipping_cost_amount: '0',
        adjustment_amount: '0',
        settlement_amount: '0',
        revenue_breakdown: {
          subtotal_before_discount_amount: '0',
          seller_discount_amount: '0',
          refund_subtotal_before_discount_amount: '0',
        },
        fee_tax_breakdown: {
          fee: {
            platform_commission_amount: '0',
            transaction_fee_amount: '0',
            order_processing_fee_amount: '0',
          },
          tax: {
            vat_amount: '0',
            pit_amount: '0',
          },
        },
        shipping_cost_breakdown: {
          customer_paid_shipping_fee_amount: '0',
          actual_shipping_fee_amount: '0',
          return_shipping_fee_amount: '0',
        },
      })),
    };
  }

  const confirmedReturns = o.aftersaleRequests.filter((r) => r.kind === 'RETURN' && SETTLED_RETURN_STATUSES.has(r.status));
  const confirmedRefundSubtotal = confirmedReturns.reduce((acc, r) => acc + r.refundSubtotal, 0);
  const confirmedRefundTotal = confirmedReturns.reduce((acc, r) => acc + r.refundTotal, 0);
  const returnShippingFee = confirmedReturns.reduce(
    (acc, r) => acc + (r.type === 'RETURN_AND_REFUND' && isSellerFaultReturnReason(r.reason) ? VN_REVERSE_SHIPPING_FEE_VND : 0),
    0,
  );

  const merchandiseAfterSellerDiscount = Math.max(0, o.originalProductPrice - o.sellerDiscount);
  const retainedMerchandise = Math.max(0, merchandiseAfterSellerDiscount - confirmedRefundSubtotal);
  const customerShippingFee = Math.max(0, o.originalShippingFee - o.shippingFeeDiscount);
  const buyerPayment = Math.max(
    0,
    o.originalProductPrice - o.sellerDiscount - o.platformDiscount + customerShippingFee + o.tax,
  );
  const actualCarrierShippingFee = o.originalShippingFee;

  const revenueAmount = merchandiseAfterSellerDiscount - confirmedRefundSubtotal;
  const platformCommission = -Math.round(retainedMerchandise * VN_PLATFORM_COMMISSION_RATE);
  const transactionFeeBase = Math.max(0, buyerPayment + o.platformDiscount - confirmedRefundTotal);
  const transactionFee = -Math.round(transactionFeeBase * VN_TRANSACTION_FEE_RATE);
  const orderProcessingFee = retainedMerchandise > 0 ? -VN_ORDER_PROCESSING_FEE_VND : 0;
  const vatAmount = -Math.round(retainedMerchandise * VN_VAT_WITHHOLDING_RATE);
  const pitAmount = -Math.round(retainedMerchandise * VN_PIT_WITHHOLDING_RATE);
  const feeAndTaxAmount = platformCommission + transactionFee + orderProcessingFee + vatAmount + pitAmount;

  const shippingCostAmount = customerShippingFee - actualCarrierShippingFee - returnShippingFee;
  const adjustmentAmount = 0;
  const settlementAmount = revenueAmount + feeAndTaxAmount + shippingCostAmount + adjustmentAmount;

  const lineWeights = o.lines.map((l) => Math.max(0, l.originalPrice - l.sellerDiscount));
  const refundShares = distribute(-confirmedRefundSubtotal, lineWeights);
  const commShares = distribute(platformCommission, lineWeights);
  const txnFeeShares = distribute(transactionFee, lineWeights);
  const procFeeShares = distribute(orderProcessingFee, lineWeights);
  const vatShares = distribute(vatAmount, lineWeights);
  const pitShares = distribute(pitAmount, lineWeights);
  const custShipShares = distribute(customerShippingFee, lineWeights);
  const actShipShares = distribute(-actualCarrierShippingFee, lineWeights);
  const retShipShares = distribute(-returnShippingFee, lineWeights);
  const adjShares = distribute(adjustmentAmount, lineWeights);

  return {
    id: `TXN-${o.externalId}`,
    transaction_id: `TXN-${o.externalId}`,
    type: 'ORDER',
    order_id: o.externalId,
    statement_id: statementId,
    statement_time: statementTime,
    order_create_time: secs(o.createdAt),
    status,
    estimated: unsettled,
    currency: o.currency,
    revenue_amount: s(revenueAmount),
    fee_and_tax_amount: s(feeAndTaxAmount),
    shipping_cost_amount: s(shippingCostAmount),
    adjustment_amount: s(adjustmentAmount),
    settlement_amount: s(settlementAmount),
    revenue_breakdown: {
      subtotal_before_discount_amount: s(o.originalProductPrice),
      seller_discount_amount: s(-o.sellerDiscount),
      platform_discount_amount: s(o.platformDiscount),
      refund_subtotal_before_discount_amount: s(-confirmedRefundSubtotal),
      seller_discount_refund_amount: '0',
      cod_service_fee_amount: '0',
      gross_sales_amount: s(o.originalProductPrice),
      customer_refund_amount: s(-confirmedRefundSubtotal),
    },
    fee_tax_breakdown: {
      fee: {
        platform_commission_amount: s(platformCommission),
        transaction_fee_amount: s(transactionFee),
        order_processing_fee_amount: s(orderProcessingFee),
        sfp_service_fee_amount: '0',
        affiliate_commission_amount: '0',
      },
      tax: {
        vat_amount: s(vatAmount),
        pit_amount: s(pitAmount),
      },
    },
    shipping_cost_breakdown: {
      customer_paid_shipping_fee_amount: s(customerShippingFee),
      actual_shipping_fee_amount: s(-actualCarrierShippingFee),
      shipping_fee_subsidy_amount: '0',
      seller_shipping_discount_amount: s(-o.shippingFeeDiscount),
      return_shipping_fee_amount: s(-returnShippingFee),
    },
    sku_transactions: o.lines.map((l, i) => {
      const lineRev = Math.max(0, l.originalPrice - l.sellerDiscount) + (refundShares[i] ?? 0);
      const lineFeeTax =
        (commShares[i] ?? 0) + (txnFeeShares[i] ?? 0) + (procFeeShares[i] ?? 0) + (vatShares[i] ?? 0) + (pitShares[i] ?? 0);
      const lineShip = (custShipShares[i] ?? 0) + (actShipShares[i] ?? 0) + (retShipShares[i] ?? 0);
      const lineAdj = adjShares[i] ?? 0;
      return {
        order_line_item_id: l.externalId,
        sku_id: l.skuExternalId,
        seller_sku: l.sellerSku,
        product_name: l.productName,
        revenue_amount: s(lineRev),
        fee_and_tax_amount: s(lineFeeTax),
        shipping_cost_amount: s(lineShip),
        adjustment_amount: s(lineAdj),
        settlement_amount: s(lineRev + lineFeeTax + lineShip + lineAdj),
        revenue_breakdown: {
          subtotal_before_discount_amount: s(l.originalPrice),
          seller_discount_amount: s(-l.sellerDiscount),
          refund_subtotal_before_discount_amount: s(refundShares[i] ?? 0),
        },
        fee_tax_breakdown: {
          fee: {
            platform_commission_amount: s(commShares[i] ?? 0),
            transaction_fee_amount: s(txnFeeShares[i] ?? 0),
            order_processing_fee_amount: s(procFeeShares[i] ?? 0),
          },
          tax: {
            vat_amount: s(vatShares[i] ?? 0),
            pit_amount: s(pitShares[i] ?? 0),
          },
        },
        shipping_cost_breakdown: {
          customer_paid_shipping_fee_amount: s(custShipShares[i] ?? 0),
          actual_shipping_fee_amount: s(actShipShares[i] ?? 0),
          return_shipping_fee_amount: s(retShipShares[i] ?? 0),
        },
      };
    }),
  };
}

/** Official TikTok Shop Open API v202507 `GET /finance/202507/orders/unsettled` transaction shape. */
export function buildUnsettledTransaction(o: OrderForFinance) {
  const txn = buildOrderFinanceTransaction(o);
  return {
    id: txn.id,
    order_id: txn.order_id,
    order_create_time: txn.order_create_time,
    status: txn.status,
    estimated: true,
    currency: txn.currency,
    est_revenue_amount: txn.revenue_amount,
    est_fee_tax_amount: txn.fee_and_tax_amount,
    est_shipping_cost_amount: txn.shipping_cost_amount,
    est_adjustment_amount: txn.adjustment_amount,
    est_settlement_amount: txn.settlement_amount,
    revenue_breakdown: txn.revenue_breakdown,
    fee_tax_breakdown: txn.fee_tax_breakdown,
    shipping_cost_breakdown: txn.shipping_cost_breakdown,
    sku_transactions: txn.sku_transactions,
  };
}
