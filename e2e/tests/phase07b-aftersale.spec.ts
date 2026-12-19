import { expect, request as pwRequest, test, APIRequestContext, Page } from '@playwright/test';
import { BUYER_A, demoSession, placePaidOrder, resetAll, SELLER_A, shot, signInAs } from './helpers';

/**
 * Phase 07b UI: partial return keeps the rest returnable and never turns the order into "RETURNED";
 * a unit cannot be requested twice; a buyer cancellation request on a paid AWAITING_SHIPMENT order needs seller approval.
 */
test.describe.configure({ mode: 'serial' });

const SKU = 'sim-sku-a-BAG-NAT';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8090';
let deliveredOrder = '';
let cancelOrder = '';

async function transition(api: APIRequestContext, orderId: string, to: string) {
  const r = await api.post(`/test-admin/orders/${orderId}/transition`, { data: { to } });
  expect(r.status(), `transition to ${to}: ${await r.text()}`).toBe(201);
}

test.beforeAll(async ({ baseURL }) => {
  await resetAll(baseURL);
  const api = await pwRequest.newContext({ baseURL });
  const buyer = await demoSession(api, 'BUYER', BUYER_A);
  deliveredOrder = await placePaidOrder(api, buyer, SKU, 2);
  cancelOrder = await placePaidOrder(api, buyer, SKU, 1);
  // paid orders are AWAITING_SHIPMENT at once (no hold); ship the first one to DELIVERED
  for (const to of ['AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED']) await transition(api, deliveredOrder, to);
  await api.dispose();
});

test.afterAll(async ({ baseURL }) => {
  const api = await pwRequest.newContext({ baseURL });
  await api.put('/test-admin/clock', { data: { reset: true } });
  await api.dispose();
});

const card = (page: Page, orderId: string) => page.getByRole('article', { name: `Đơn hàng ${orderId}` });
const requestRows = (page: Page, orderId: string) => page.getByRole('row', { name: /^Yêu cầu / }).filter({ hasText: orderId });

/** Opens "Request return" on the order card, picks the (only) item and `units`, Refund only, first reason, and submits. */
async function requestReturn(page: Page, orderId: string, units: number) {
  await card(page, orderId).getByRole('button', { name: 'Yêu cầu trả hàng', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Yêu cầu trả hàng' });
  await dialog.getByRole('checkbox', { name: /^Trả / }).click();
  for (let i = 1; i < units; i++) await dialog.getByRole('button', { name: 'Tăng số lượng' }).click();
  await dialog.getByRole('radio', { name: 'Chỉ hoàn tiền' }).click();
  await dialog.getByRole('radiogroup', { name: 'Lý do' }).getByRole('radio').first().click();
  await dialog.getByRole('button', { name: 'Gửi yêu cầu' }).click();
  return dialog;
}

test('buyer requests a partial return (1 of 2 units); seller approves; the order stays DELIVERED and the other unit is still returnable', async ({ page }) => {
  await signInAs(page, 'BUYER', BUYER_A, '/account/orders');
  // the units stepper stops at the 2 units bought
  await card(page, deliveredOrder).getByRole('button', { name: 'Yêu cầu trả hàng', exact: true }).click();
  const probe = page.getByRole('dialog', { name: 'Yêu cầu trả hàng' });
  await probe.getByRole('checkbox', { name: /^Trả / }).click();
  await probe.getByRole('button', { name: 'Tăng số lượng' }).click();
  await expect(probe.getByRole('button', { name: 'Tăng số lượng' })).toBeDisabled();
  await probe.getByRole('button', { name: 'Hủy' }).click();

  const dialog = await requestReturn(page, deliveredOrder, 1);
  await expect(dialog).toHaveCount(0);
  // the new order card lists returns in its own "Return requests" section with a buyer-facing status label
  await expect(card(page, deliveredOrder).getByRole('region', { name: 'Yêu cầu trả hàng' })).toContainText('Chờ người bán duyệt');
  await shot(page, 'phase07b-buyer-requested');

  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/returns?status=open');
  const sellerRow = requestRows(page, deliveredOrder);
  await expect(sellerRow.getByText('1× ')).toBeVisible();
  await sellerRow.getByRole('button', { name: 'Duyệt' }).click();
  await expect(sellerRow).toHaveCount(0); // decided: no longer open
  await page.goto('/seller-center/returns?status=all');
  const decided = requestRows(page, deliveredOrder);
  await expect(decided).toHaveCount(1);
  await expect(decided).not.toContainText(/Chờ người bán duyệt/i);
  await expect(decided).not.toContainText(/đã trả hàng/i);
  await shot(page, 'phase07b-seller-approved');

  // order status is unchanged: DELIVERED (the OAS has no RETURNED order status)
  await page.goto('/account/orders');
  await expect(card(page, deliveredOrder).getByText('Đã giao', { exact: true })).toBeVisible();
  await expect(page.getByText(/đã trả hàng/i)).toHaveCount(0);

  // the remaining unit is still offered: a 2nd request for 1 unit is accepted
  const second = await requestReturn(page, deliveredOrder, 1);
  await expect(second).toHaveCount(0);
  await page.goto('/seller-center/returns?status=all');
  await expect(requestRows(page, deliveredOrder)).toHaveCount(2);
  await shot(page, 'phase07b-second-unit');
});

test('while a return is being handled the buyer only has Track and Cancel return, and the API refuses a unit twice', async ({ page, baseURL }) => {
  await signInAs(page, 'BUYER', BUYER_A, '/account/orders');
  const order = card(page, deliveredOrder);
  await expect(order.getByRole('button', { name: 'Hủy hoàn trả' })).toHaveCount(1); // only the pending request can be cancelled
  await expect(order.getByRole('button', { name: 'Theo dõi' })).toBeVisible();
  await expect(order.getByRole('button', { name: 'Yêu cầu trả hàng', exact: true })).toHaveCount(0);
  await expect(order.getByRole('button', { name: 'Đã nhận hàng' })).toHaveCount(0);
  await shot(page, 'phase07b-return-in-progress');

  const api = await pwRequest.newContext({ baseURL });
  const buyer = await demoSession(api, 'BUYER', BUYER_A);
  const headers = { 'x-demo-session': buyer.token };
  const listed = (await (await api.get(`/demo/shops/${buyer.shopId}/aftersale`, { headers })).json()).items.find((r: { orderId: string }) => r.orderId === deliveredOrder);
  const third = await api.post(`/demo/shops/${buyer.shopId}/aftersale/returns`, { headers, data: { orderId: deliveredOrder, items: [{ skuId: listed.items[0].skuId, quantity: 1 }], returnType: 'REFUND', reason: 'CHANGED_MIND' } });
  expect(third.status()).toBe(400);
  expect((await third.json()).code).toBe('units_unavailable');
  await api.dispose();

  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/returns?status=all');
  await expect(requestRows(page, deliveredOrder)).toHaveCount(2); // no third request was created

  // cancelling the pending return brings the normal actions back
  await page.goto('/account/orders');
  await order.getByRole('button', { name: 'Hủy hoàn trả' }).click();
  await page.getByRole('dialog', { name: 'Hủy hoàn trả?' }).getByRole('button', { name: 'Hủy hoàn trả' }).click();
  await expect(order.getByRole('button', { name: 'Yêu cầu trả hàng', exact: true })).toBeVisible();
  await expect(order.getByRole('button', { name: 'Hủy hoàn trả' })).toHaveCount(0);
});

test('a buyer cancellation request on a paid AWAITING_SHIPMENT order is approved by the seller and the order becomes CANCELLED', async ({ page }) => {
  await signInAs(page, 'BUYER', BUYER_A, '/account/orders');
  await expect(card(page, cancelOrder).getByText('Chờ giao hàng', { exact: true })).toBeVisible();
  await card(page, cancelOrder).getByRole('button', { name: 'Hủy' }).click();
  await page.getByRole('dialog', { name: 'Yêu cầu hủy đơn' }).getByRole('button', { name: 'Gửi yêu cầu' }).click();
  await expect(card(page, cancelOrder)).toContainText('Đã yêu cầu hủy, đang chờ người bán.');

  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/returns?status=open');
  const row = requestRows(page, cancelOrder);
  await expect(row).toContainText('Chờ duyệt hủy');
  await shot(page, 'phase07b-cancel-pending');
  await row.getByRole('button', { name: 'Duyệt' }).click();
  await expect(row).toHaveCount(0);

  await page.goto('/account/orders');
  await expect(card(page, cancelOrder).getByText('Đã hủy', { exact: true })).toBeVisible();
  await shot(page, 'phase07b-cancelled');
});

test('the RMA 202604 return paths are not served (unsupported, 404) and never replace Search Returns', async ({ page }) => {
  const api = await pwRequest.newContext({ baseURL: API_URL });
  for (const [method, path] of [['POST', '/return_refund/202604/returns/search'], ['PUT', '/return_refund/202604/returns'], ['POST', '/return_refund/202604/returns']] as const) {
    const r = method === 'POST' ? await api.post(path, { data: {} }) : await api.put(path, { data: {} });
    expect(r.status(), `${method} ${path}`).toBe(404);
  }
  await api.dispose();
  await page.goto('/');
});
