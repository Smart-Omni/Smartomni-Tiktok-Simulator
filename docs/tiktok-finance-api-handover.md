# TikTok Shop Finance API — Simulator Implementation & SmartOmni Wiring Report

**Branch (`Smartomni-Tiktok-Simulator`):** `feature/tiktok-finance-api` (branched from `develop`)  
**Branch (`SmartOmmi_BE` & `SmartOmni_FE`):** `feature/escrow-ai-insights-stock-predictor`  
**Database Migration Required:** None (all financial figures are derived deterministically from persisted `Order`, `OrderLine`, and `AftersaleRequest` rows).

---

## 1. Why This Change Was Made

SmartOmni's **"Doanh thu"** dashboard (`/merchant/insights/sales` → `ApiSalesInsights.jsx`, backed by `GET /api/v1/ai/insights/sales`) displays a side-by-side revenue and 5-category **"Khoản trừ"** (deductions) breakdown for Shopee and TikTok Shop. Shopee's live escrow breakdown (`GET /api/v2/payment/get_escrow_detail`) was already synced into `order_finance_snapshots`, whereas `Smartomni-Tiktok-Simulator`'s `develop` branch exposed no TikTok Finance endpoints, leaving TikTok's deductions panel empty (`"Chưa có dữ liệu"`).

This branch adds the official TikTok Shop Open API Finance routes (`202309`, `202501`, `202507`) to `Smartomni-Tiktok-Simulator` aligned with **official TikTok Shop Vietnam (VN) domestic seller policies**, and wires them end-to-end into SmartOmni.

---

## 2. What Changed in `Smartomni-Tiktok-Simulator`

### 2.1 Files Added / Modified

| File | Change |
|---|---|
| `backend/src/oauth/scopes.ts` | Added `SCOPE_FINANCE_READ = 'sim.finance.read'` (simulator counterpart of official Partner Center `seller.finance.info`, scope ID `430596`) to `DEFAULT_APP_SCOPES`. |
| `frontend/src/pages/AuthorizePage.tsx` | Added `finance: 'Finance & settlements'` to `permissionNames` so OAuth consent displays **"Finance & settlements — View"**. |
| `backend/src/common/tiktok-fault.ts` | Added `'statement_not_found'` to `FaultKind`. |
| `backend/src/tiktok/finance.calculator.ts` | **New.** Deterministic official TikTok Shop VN finance calculator (`buildOrderFinanceTransaction`, `buildUnsettledTransaction`, `vnDayBucket`, `isOrderSettled`, `isOrderUnsettled`, `hasPendingReturn`, `isSellerFaultReturnReason`). |
| `backend/src/tiktok/finance.controller.ts` | **New.** NestJS controller exposing the 4 signed TikTok Finance routes under `@UseGuards(TiktokApiGuard)` + `@RequireScope(SCOPE_FINANCE_READ)`. |
| `backend/src/tiktok/tiktok.module.ts` | Registered `FinanceController` in `TiktokModule`. |
| `backend/src/openapi/tiktok-c.paths.ts` & `docs/openapi.json` | Documented all 4 finance routes under tag `TikTok Finance` and re-exported `docs/openapi.json` (`npm run openapi:export`). |
| `DECISIONS.md` | Documented design and policy decisions `F1`–`F4`. |
| `backend/test/finance.calculator.spec.ts` | **New.** Unit tests for VN fee/tax math, exact integer VND identity, SKU distribution, partial/full refunds, seller-fault vs buyer-fault reverse shipping, active-return escrow hold, and inactive orders. |
| `backend/test/tiktok-finance.e2e-spec.ts` | **New.** E2E tests covering all 4 routes, HMAC auth, `sim.finance.read` scope enforcement (`403 missing_scope`), shop isolation (`404`), filters, and statement drill-down. |
| `backend/test/routers.e2e-spec.ts` | Added `'FinanceController'` to the expected `TiktokModule` controller list. |
| `frontend/src/__tests__/AuthorizePage.test.tsx` | Added assertion verifying `sim.finance.read` renders as **"Finance & settlements"**. |

---

### 2.2 New Signed TikTok Finance Endpoints

All 4 routes require standard TikTok HMAC query signing (`app_key`, `timestamp`, `sign`, optional `shop_cipher`), header `x-tts-access-token`, and scope `sim.finance.read`.

| Method & Path | Official TikTok Operation | Key Query Params & Behavior |
|---|---|---|
| `GET /finance/202309/statements` | Get Statements | `statement_time_ge`, `statement_time_lt`, `payment_status` (`PAID` \| `PROCESSING` \| `FAILED`), `sort_field=statement_time`, `sort_order=ASC\|DESC`, `page_size` (`1..100`), `page_token`. Groups `SETTLED` orders by UTC+7 calendar day (`id: ST-YYYYMMDD`, `payment_id: PAY-YYYYMMDD`, `payment_status: PAID`). |
| `GET /finance/202501/statements/:statementId/statement_transactions` | Get Transactions by Statement | `sort_field=order_create_time`, `sort_order=ASC\|DESC`, `page_size` (`1..100`), `page_token`. Returns statement totals + paginated `statement_transactions[]` for `ST-YYYYMMDD` (`404 statement_not_found` if unknown). |
| `GET /finance/202501/orders/:orderId/statement_transactions` | Get Transactions by Order | Returns official v202501 order summary + `statement_transactions[0]` containing `revenue_breakdown`, nested `fee_tax_breakdown: { fee, tax }`, `shipping_cost_breakdown`, and `sku_transactions[]` (`404 order_not_found` if not in shop). |
| `GET /finance/202507/orders/unsettled` | Get Unsettled Transactions | `search_time_ge`, `search_time_lt`, `sort_field` (`order_create_time` \| `create_time` \| `update_time`), `sort_order`, `page_size` (`1..100`), `page_token`. Returns in-flight paid orders (`AWAITING_SHIPMENT..DELIVERED`) **plus** any `COMPLETED` order held by a pending return/arbitration, using official `est_*` fields (`est_revenue_amount`, `est_fee_tax_amount`, `est_shipping_cost_amount`, `est_adjustment_amount`, `est_settlement_amount`). |

---

### 2.3 Official TikTok Shop Vietnam (VN) Policy Rules Implemented

All monetary values are integer VND strings following TikTok's algebraic sign convention (**positive = seller credit**, **negative = seller deduction**):

$$\text{settlement\_amount} = \text{revenue\_amount} + \text{fee\_and\_tax\_amount} + \text{shipping\_cost\_amount} + \text{adjustment\_amount}$$

This identity holds to the exact VND at the **order**, **SKU (`sku_transactions[]` via largest-remainder rounding)**, and **daily statement** levels.

| Rule | Formula / Behavior |
|---|---|
| **Platform Commission** (`fee.platform_commission_amount`) | `-4%` of `retainedMerchandise = max(0, originalProductPrice - sellerDiscount - confirmedRefundSubtotal)` (standard VN Fashion/Apparel category rate; refunded proportionally on confirmed returns). |
| **Transaction Fee** (`fee.transaction_fee_amount`) | `-6%` of `max(0, buyerPayment + platformDiscount - confirmedRefundTotal)` (official TikTok Shop VN 6% transaction fee formula). |
| **Order Processing Fee** (`fee.order_processing_fee_amount`) | Fixed `-3,000 VND` per non-fully-refunded order (`0` when `retainedMerchandise === 0` or `UNPAID`/`CANCELLED`). |
| **VN Tax Withholding** (`tax.vat_amount`, `tax.pit_amount`) | Domestic Individual/Household Seller under VN Decree 117/2025/NĐ-CP: `-1.0%` VAT + `-0.5%` PIT (`-1.5%` total) on `retainedMerchandise`. |
| **Forward Shipping** | `customer_paid_shipping_fee_amount = originalShippingFee - shippingFeeDiscount`; `actual_shipping_fee_amount = -originalShippingFee`; `shipping_fee_subsidy_amount = 0` (seller bears `shippingFeeDiscount` only, no synthetic carrier surcharge). |
| **Reverse Shipping Fee** (`return_shipping_fee_amount`) | `-20,000 VND` charged to seller **only** on confirmed `RETURN_AND_REFUND` with **seller-fault** reason (`DAMAGED_ITEM`, `NOT_AS_DESCRIBED`, `WRONG_ITEM`). Buyer-fault (`CHANGED_MIND`) and `REFUND`-only requests incur `0`. |
| **Settlement Hold on Active Return** | A `COMPLETED` order with any open return (`PENDING`, `AWAITING_BUYER_RESPONSE`, `AWAITING_BUYER_SHIP`, `BUYER_SHIPPED_ITEM`) or `IN_ARBITRATION` stays `UNSETTLED` (`estimated: true`, `statement_id: null`) until resolved. `REJECT_RECEIVE_PACKAGE` settles without a refund unless it is disputed. |
| **Inactive Orders** | `UNPAID` and `CANCELLED` orders return `"0"` for all amounts and are excluded from statements and unsettled listings. |

> **Important for Existing Local Tokens:** Because `sim.finance.read` was added to `DEFAULT_APP_SCOPES`, any shop authorized before pulling this branch must **re-authorize** via `/seller/authorize` so its token receives `sim.finance.read` (otherwise Finance endpoints correctly return `403 missing_scope`).

---

## 3. How It Is Wired Into SmartOmni (`SmartOmmi_BE` & `SmartOmni_FE`)

1. **Client Alignment (`TiktokFinanceClient.java`):**
   - Added `getStatementTransactions(connectionId, statementId, pageSize, pageToken)` for `GET /finance/202501/statements/{statement_id}/statement_transactions`.
   - Updated `parseStatementTransaction(...)` to read official v202501 nested `fee_tax_breakdown.{fee,tax}`, `revenue_breakdown.subtotal_before_discount_amount`, `refund_subtotal_before_discount_amount`, `shipping_cost_breakdown.customer_paid_shipping_fee_amount`, and v202507 `est_*` fields (with backward-compatible flat-key fallbacks).
2. **Snapshot Normalization & Backfill (`MarketplaceFinanceSyncService.java`):**
   - Maps `platformFees = |commission| + |transactionFee| + |serviceFee| + |orderProcessingFee|`.
   - Maps `otherAdjustments = |vat + pit| + negativeAdjustmentCharge` (positive seller credits no longer inflate deductions).
   - Maps `sellerShippingCost`, `sellerReturnRefund`, `reverseShippingFee`, `buyerPayment`, `merchandiseValue`, `sellerSettlement`, `statementId`, `statementTime`, and `estimated` into `order_finance_snapshots` via `OrderServiceClient.upsertFinanceSnapshot(...)`.
   - Added `syncTiktokStatementsAndUnsettled(connection, fromEpoch, toEpoch)` to backfill settled statements (`202309` + `202501`) and unsettled orders (`202507`).
3. **Full Live Sync Parity Across All TikTok Flows:**
   - Manual order sync (`TiktokOrderSyncService.syncOrders`)
   - `ORDER_STATUS_CHANGE` webhooks (`TiktokOrderIngestionService.processOrderEvent`)
   - Scheduled fallback order polling (`OrderPollingScheduler.pollOrdersForConnection`)
   - On-demand order refresh (`TiktokOrderRefreshService.refresh`)
   - Return webhooks & return fallback polling (`TiktokAftersaleWebhookService.applyReturn`) — ensures refunds, reversed fees, and seller-fault reverse shipping update immediately when a return completes.
4. **Controller Upgrades (`TiktokFinanceController.java`):**
   - Added `POST /api/v1/tiktok/finance/sync` for immediate backfill of existing orders.
   - Upgraded `GET /api/v1/tiktok/finance/settlements` and `GET /api/v1/tiktok/finance/escrow/{orderId}` to read live simulator Finance APIs first (`source = STATEMENT_TRANSACTIONS`), automatically falling back to `ESTIMATED_FROM_ORDERS` / `ORDER_PRICE_DETAIL` on `403`/`404`.
5. **"Doanh thu" Aggregation & UI (`SalesInsightsService.java` & `ApiSalesInsights.jsx`):**
   - `SalesInsightsService` aggregates `order_finance_snapshots` for both `shopee` and `tiktok_shop`, marking `estimated = any_estimated || snapCount < eligibleCount` so **"Từ đối soát"** only appears when 100% of eligible orders in the period are settled.
   - `ApiSalesInsights.jsx` displays `Đã đối soát X/Y đơn từ sàn.` alongside the 5-category **"Khoản trừ"** pie chart and **"Giá trị thực nhận"**.

---

## 4. Verification Commands

```bash
# TikTok Simulator Backend
cd backend
npm run typecheck && npm run lint && npm run openapi:export && npm run build
npm test -- test/finance.calculator.spec.ts test/tiktok-finance.e2e-spec.ts test/routers.e2e-spec.ts test/openapi.e2e-spec.ts

# TikTok Simulator Frontend
cd frontend
npm run typecheck && npm run lint && npm test && npm run build
```
