import { Controller, Get, Inject, Param, Req, UseFilters, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TiktokFault } from '../common/tiktok-fault';
import { SCOPE_FINANCE_READ } from '../oauth/scopes';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildOrderFinanceTransaction,
  buildUnsettledTransaction,
  isOrderSettled,
  isOrderUnsettled,
  OrderForFinance,
  vnDayBucket,
} from './finance.calculator';
import { parseRawQuery } from './signature';
import { RequireScope, TiktokApiGuard, TiktokRequest } from './tiktok-api.guard';
import { TiktokFaultFilter } from './tiktok-fault.filter';

const PAYMENT_STATUSES = new Set(['PAID', 'PROCESSING', 'FAILED']);
const STATEMENT_ID_RE = /^ST-(\d{8})$/;

interface OffsetCursor {
  offset: number;
}

const encodeCursor = (offset: number): string =>
  Buffer.from(JSON.stringify({ offset } satisfies OffsetCursor), 'utf8').toString('base64url');

function decodeCursor(raw: string): number {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<OffsetCursor>;
    if (typeof parsed.offset === 'number' && Number.isInteger(parsed.offset) && parsed.offset >= 0) {
      return parsed.offset;
    }
  } catch {
    /* fall through */
  }
  throw new TiktokFault(400, 'invalid_input', 'page_token is not a token issued by this API');
}

function unixSecondsQuery(raw: string | undefined, field: string): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (!/^\d{1,12}$/.test(raw)) {
    throw new TiktokFault(400, 'invalid_input', `${field} must be a Unix timestamp (integer seconds)`);
  }
  return Number(raw);
}

function parsePageSize(raw: string | undefined): number {
  const pageSizeRaw = raw ?? '20';
  if (!/^\d{1,3}$/.test(pageSizeRaw)) {
    throw new TiktokFault(400, 'invalid_input', 'page_size must be an integer in [1, 100]');
  }
  const pageSize = Number(pageSizeRaw);
  if (pageSize < 1 || pageSize > 100) {
    throw new TiktokFault(400, 'invalid_input', 'page_size must be in [1, 100]');
  }
  return pageSize;
}

function parseSortOrder(raw: string | undefined): 'ASC' | 'DESC' {
  const sortOrder = raw ?? 'DESC';
  if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
    throw new TiktokFault(400, 'invalid_input', 'sort_order must be ASC or DESC');
  }
  return sortOrder;
}

const orderFinanceInclude = {
  lines: { orderBy: [{ externalId: 'asc' }] },
  aftersaleRequests: {
    select: {
      externalId: true,
      kind: true,
      type: true,
      status: true,
      reason: true,
      arbitrationStatus: true,
      refundSubtotal: true,
      refundShipping: true,
      refundTotal: true,
    },
  },
} satisfies Prisma.OrderInclude;

/**
 * TikTok Shop Open API Finance endpoints:
 * - GET /finance/202309/statements
 * - GET /finance/202501/statements/:statementId/statement_transactions
 * - GET /finance/202501/orders/:orderId/statement_transactions
 * - GET /finance/202507/orders/unsettled
 */
@Controller()
@UseFilters(TiktokFaultFilter)
export class FinanceController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('finance/202309/statements')
  @UseGuards(TiktokApiGuard)
  @RequireScope(SCOPE_FINANCE_READ)
  async getStatements(@Req() req: TiktokRequest) {
    const shop = req.tiktok!.shop;
    const q = parseRawQuery(req.originalUrl)!.query;
    const pageSize = parsePageSize(q.page_size);

    const sortField = q.sort_field ?? 'statement_time';
    if (sortField !== 'statement_time') {
      throw new TiktokFault(400, 'invalid_input', 'sort_field must be statement_time');
    }
    const sortOrder = parseSortOrder(q.sort_order);

    if (q.payment_status && !PAYMENT_STATUSES.has(q.payment_status)) {
      throw new TiktokFault(400, 'invalid_input', 'payment_status must be PAID, PROCESSING or FAILED');
    }
    const timeGe = unixSecondsQuery(q.statement_time_ge, 'statement_time_ge');
    const timeLt = unixSecondsQuery(q.statement_time_lt, 'statement_time_lt');
    const offset = q.page_token ? decodeCursor(q.page_token) : 0;

    if (q.payment_status && q.payment_status !== 'PAID') {
      return this.envelope(req, { next_page_token: '', statements: [], total_count: 0 });
    }

    const orders: OrderForFinance[] = await this.prisma.order.findMany({
      where: { shopId: shop.id, status: 'COMPLETED' },
      include: orderFinanceInclude,
      orderBy: [{ seq: 'asc' }],
    });

    const buckets = new Map<
      string,
      {
        id: string;
        paymentId: string;
        statementTime: number;
        currency: string;
        revenue: number;
        feeAndTax: number;
        shippingCost: number;
        adjustment: number;
        settlement: number;
        orderCount: number;
      }
    >();

    for (const o of orders) {
      if (!isOrderSettled(o)) continue;
      const txn = buildOrderFinanceTransaction(o);
      const stDate = o.completedAt ?? o.updatedAt;
      const { key, dayStartEpoch } = vnDayBucket(stDate);
      if (timeGe !== undefined && dayStartEpoch < timeGe) continue;
      if (timeLt !== undefined && dayStartEpoch >= timeLt) continue;
      const existing = buckets.get(key) ?? {
        id: `ST-${key}`,
        paymentId: `PAY-${key}`,
        statementTime: dayStartEpoch,
        currency: o.currency,
        revenue: 0,
        feeAndTax: 0,
        shippingCost: 0,
        adjustment: 0,
        settlement: 0,
        orderCount: 0,
      };
      existing.revenue += Number(txn.revenue_amount);
      existing.feeAndTax += Number(txn.fee_and_tax_amount);
      existing.shippingCost += Number(txn.shipping_cost_amount);
      existing.adjustment += Number(txn.adjustment_amount);
      existing.settlement += Number(txn.settlement_amount);
      existing.orderCount += 1;
      buckets.set(key, existing);
    }

    const sorted = [...buckets.values()].sort((a, b) =>
      sortOrder === 'ASC' ? a.statementTime - b.statementTime : b.statementTime - a.statementTime,
    );
    const page = sorted.slice(offset, offset + pageSize);
    const nextToken = offset + page.length < sorted.length ? encodeCursor(offset + page.length) : '';

    return this.envelope(req, {
      next_page_token: nextToken,
      total_count: sorted.length,
      statements: page.map((b) => ({
        id: b.id,
        statement_time: b.statementTime,
        payment_id: b.paymentId,
        payment_status: 'PAID',
        currency: b.currency,
        revenue_amount: String(b.revenue),
        fee_amount: String(b.feeAndTax),
        shipping_cost_amount: String(b.shippingCost),
        adjustment_amount: String(b.adjustment),
        settlement_amount: String(b.settlement),
        net_sales_amount: String(b.revenue),
        order_count: b.orderCount,
      })),
    });
  }

  @Get('finance/202501/statements/:statementId/statement_transactions')
  @UseGuards(TiktokApiGuard)
  @RequireScope(SCOPE_FINANCE_READ)
  async getStatementTransactions(@Req() req: TiktokRequest, @Param('statementId') statementId: string) {
    const shop = req.tiktok!.shop;
    const match = STATEMENT_ID_RE.exec(statementId);
    if (!match) {
      throw new TiktokFault(404, 'statement_not_found', 'statement does not exist in this shop');
    }

    const q = parseRawQuery(req.originalUrl)!.query;
    const pageSize = parsePageSize(q.page_size);
    const sortField = q.sort_field ?? 'order_create_time';
    if (sortField !== 'order_create_time') {
      throw new TiktokFault(400, 'invalid_input', 'sort_field must be order_create_time');
    }
    const sortOrder = parseSortOrder(q.sort_order);
    const offset = q.page_token ? decodeCursor(q.page_token) : 0;

    const orders: OrderForFinance[] = await this.prisma.order.findMany({
      where: { shopId: shop.id, status: 'COMPLETED' },
      include: orderFinanceInclude,
      orderBy: [{ createdAt: sortOrder === 'ASC' ? 'asc' : 'desc' }, { seq: sortOrder === 'ASC' ? 'asc' : 'desc' }],
    });

    const targetKey = match[1];
    const matched = orders.filter((o) => {
      if (!isOrderSettled(o)) return false;
      const stDate = o.completedAt ?? o.updatedAt;
      return vnDayBucket(stDate).key === targetKey;
    });

    if (matched.length === 0) {
      throw new TiktokFault(404, 'statement_not_found', 'statement does not exist in this shop');
    }

    const allTxns = matched.map((o) => buildOrderFinanceTransaction(o));
    const revenue = allTxns.reduce((acc, t) => acc + Number(t.revenue_amount), 0);
    const feeAndTax = allTxns.reduce((acc, t) => acc + Number(t.fee_and_tax_amount), 0);
    const shippingCost = allTxns.reduce((acc, t) => acc + Number(t.shipping_cost_amount), 0);
    const adjustment = allTxns.reduce((acc, t) => acc + Number(t.adjustment_amount), 0);
    const settlement = allTxns.reduce((acc, t) => acc + Number(t.settlement_amount), 0);
    const { dayStartEpoch } = vnDayBucket(matched[0].completedAt ?? matched[0].updatedAt);

    const page = allTxns.slice(offset, offset + pageSize);
    const nextToken = offset + page.length < allTxns.length ? encodeCursor(offset + page.length) : '';

    return this.envelope(req, {
      id: statementId,
      statement_time: dayStartEpoch,
      payment_id: `PAY-${targetKey}`,
      payment_status: 'PAID',
      currency: matched[0].currency,
      revenue_amount: String(revenue),
      fee_and_tax_amount: String(feeAndTax),
      shipping_cost_amount: String(shippingCost),
      adjustment_amount: String(adjustment),
      settlement_amount: String(settlement),
      next_page_token: nextToken,
      total_count: allTxns.length,
      transactions: page,
      statement_transactions: page,
    });
  }

  @Get('finance/202501/orders/:orderId/statement_transactions')
  @UseGuards(TiktokApiGuard)
  @RequireScope(SCOPE_FINANCE_READ)
  async getOrderStatementTransactions(@Req() req: TiktokRequest, @Param('orderId') orderId: string) {
    const shop = req.tiktok!.shop;
    const o = await this.prisma.order.findFirst({
      where: { shopId: shop.id, externalId: orderId },
      include: orderFinanceInclude,
    });
    if (!o) {
      throw new TiktokFault(404, 'order_not_found', 'order does not exist in this shop');
    }

    const txn = buildOrderFinanceTransaction(o);
    return this.envelope(req, {
      order_id: txn.order_id,
      order_create_time: txn.order_create_time,
      currency: txn.currency,
      revenue_amount: txn.revenue_amount,
      fee_and_tax_amount: txn.fee_and_tax_amount,
      shipping_cost_amount: txn.shipping_cost_amount,
      adjustment_amount: txn.adjustment_amount,
      settlement_amount: txn.settlement_amount,
      statement_transactions: [txn],
    });
  }

  @Get('finance/202507/orders/unsettled')
  @UseGuards(TiktokApiGuard)
  @RequireScope(SCOPE_FINANCE_READ)
  async getUnsettledOrders(@Req() req: TiktokRequest) {
    const shop = req.tiktok!.shop;
    const q = parseRawQuery(req.originalUrl)!.query;
    const pageSize = parsePageSize(q.page_size);

    const sortField = q.sort_field ?? 'order_create_time';
    if (sortField !== 'order_create_time' && sortField !== 'create_time' && sortField !== 'update_time') {
      throw new TiktokFault(400, 'invalid_input', 'sort_field must be order_create_time, create_time or update_time');
    }
    const sortOrder = parseSortOrder(q.sort_order);
    const searchTimeGe = unixSecondsQuery(q.search_time_ge, 'search_time_ge');
    const searchTimeLt = unixSecondsQuery(q.search_time_lt, 'search_time_lt');
    const offset = q.page_token ? decodeCursor(q.page_token) : 0;

    const keyColumn = sortField === 'update_time' ? 'updatedAt' : 'createdAt';
    const dir = sortOrder === 'ASC' ? 'asc' : 'desc';

    const candidates: OrderForFinance[] = await this.prisma.order.findMany({
      where: {
        shopId: shop.id,
        status: { notIn: ['UNPAID', 'CANCELLED'] },
      },
      orderBy: [{ [keyColumn]: dir }, { seq: dir }],
      include: orderFinanceInclude,
    });

    const filtered = candidates.filter((o) => {
      if (!isOrderUnsettled(o)) return false;
      const createEpoch = Math.floor(o.createdAt.getTime() / 1000);
      if (searchTimeGe !== undefined && createEpoch < searchTimeGe) return false;
      if (searchTimeLt !== undefined && createEpoch >= searchTimeLt) return false;
      return true;
    });

    const page = filtered.slice(offset, offset + pageSize);
    const nextToken = offset + page.length < filtered.length ? encodeCursor(offset + page.length) : '';

    return this.envelope(req, {
      next_page_token: nextToken,
      total_count: filtered.length,
      transactions: page.map((o) => buildUnsettledTransaction(o)),
    });
  }

  private envelope(req: TiktokRequest, data: unknown) {
    return { code: 0, message: 'Success', request_id: req.requestId ?? 'unknown', data };
  }
}
