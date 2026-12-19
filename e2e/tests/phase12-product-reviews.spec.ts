import { expect, request as pwRequest, test } from '@playwright/test';
import { BUYER_A, demoSession, placePaidOrder, resetAll, SELLER_A, shot, signInAs } from './helpers';

/**
 * docs/product-reviews-plan.md: the buyer confirms a delivered order, rates it with a photo, the review shows on the
 * product page, the seller replies in Seller Center and the buyer sees the reply.
 */
test.describe.configure({ mode: 'serial' });

/** A real 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const SKU = 'sim-sku-a-BAG-NAT';
const TEXT = `Sturdy canvas, exactly as pictured (${Date.now().toString(36)})`;
const REPLY = 'Thank you for your review!';
let orderId = '';
let shopId = '';
let productId = '';
let productTitle = '';

test.beforeAll(async ({ baseURL }) => {
  await resetAll(baseURL);
  const api = await pwRequest.newContext({ baseURL });
  const buyer = await demoSession(api, 'BUYER', BUYER_A);
  orderId = await placePaidOrder(api, buyer, SKU, 1);
  for (const to of ['AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED']) {
    const r = await api.post(`/test-admin/orders/${orderId}/transition`, { data: { to } });
    expect(r.status(), `transition to ${to}: ${await r.text()}`).toBe(201);
  }
  shopId = buyer.shopId;
  const catalog = await (await api.get('/demo/catalog', { params: { shopId, limit: 100 } })).json();
  const product = catalog.items.find((p: { skus: { id: string }[] }) => p.skus.some((s) => s.id === SKU));
  productId = product.id;
  productTitle = product.title;
  await api.dispose();
});

test.afterAll(async ({ baseURL }) => {
  const api = await pwRequest.newContext({ baseURL });
  await api.put('/test-admin/clock', { data: { reset: true } });
  await api.dispose();
});

test('buyer confirms receipt and rates the order with a photo', async ({ page }) => {
  await signInAs(page, 'BUYER', BUYER_A, '/account/orders');
  const card = page.getByRole('article', { name: `Đơn hàng ${orderId}` });
  await card.getByRole('button', { name: 'Đã nhận hàng' }).click();
  await page.getByRole('dialog', { name: `Xác nhận đã nhận đơn hàng #${orderId}?` }).getByRole('button', { name: 'Xác nhận' }).click();

  await card.getByRole('button', { name: 'Đánh giá' }).click();
  const dialog = page.getByRole('dialog', { name: 'Đánh giá sản phẩm' });
  const form = dialog.getByRole('group', { name: /^Đánh giá / }).first();
  await form.getByRole('radiogroup', { name: /^Điểm cho / }).getByRole('radio', { name: '4 sao' }).click();
  await form.getByLabel('Chia sẻ thêm về sản phẩm').fill(TEXT);
  await form.getByLabel(/^Chọn ảnh cho /).setInputFiles({ name: 'bag.png', mimeType: 'image/png', buffer: PNG });
  await expect(form.getByRole('img', { name: 'Ảnh 1' })).toHaveAttribute('src', /\/demo\/media\/images\/[0-9a-f-]{36}$/);
  await shot(page, 'phase12-rate-dialog');
  await dialog.getByRole('button', { name: 'Gửi đánh giá' }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByRole('link', { name: 'Xem đánh giá' })).toBeVisible();

  // the review is on the product page, with its photo
  await page.goto(`/product/${encodeURIComponent(shopId)}/${encodeURIComponent(productId)}`);
  await page.getByRole('tab', { name: 'Đánh giá & nhận xét' }).click();
  const review = page.getByRole('listitem', { name: `Đánh giá của ${BUYER_A}` });
  await expect(review.getByText(TEXT)).toBeVisible();
  await expect(review.getByRole('group', { name: `Ảnh trong đánh giá của ${BUYER_A}` }).getByRole('button')).toHaveCount(1);
  await shot(page, 'phase12-product-reviews');
});

test('seller replies in Seller Center and the buyer sees the reply', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/reviews');
  await page.getByRole('group', { name: 'Trạng thái phản hồi' }).getByRole('button', { name: 'Chờ phản hồi' }).click();
  const row = page.getByRole('listitem', { name: `Đánh giá của ${BUYER_A} về ${productTitle}` });
  await expect(row.getByText(TEXT)).toBeVisible();
  await row.getByRole('textbox', { name: `Phản hồi ${BUYER_A}` }).fill(REPLY);
  await row.getByRole('button', { name: 'Phản hồi', exact: true }).click();
  await expect(row.getByLabel('Phản hồi của bạn')).toContainText(REPLY);
  await shot(page, 'phase12-seller-reviews');

  await signInAs(page, 'BUYER', BUYER_A, '/account/reviews?tab=mine');
  const mine = page.getByRole('listitem', { name: `Đánh giá về ${productTitle}` });
  await expect(mine.getByText(TEXT)).toBeVisible();
  await expect(mine.getByLabel("Phản hồi của người bán")).toContainText(REPLY);
});
