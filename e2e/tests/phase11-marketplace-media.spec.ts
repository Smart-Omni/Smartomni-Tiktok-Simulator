import { expect, test } from '@playwright/test';
import { BUYER_A, resetAll, SELLER_A, shot, signInAs } from './helpers';

/**
 * docs/product-media-plan.md: the seller creates a product with an uploaded image and a category on the product page,
 * and a buyer buys it together with a product of another shop (one order per shop).
 */
test.describe.configure({ mode: 'serial' });

/** A real 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const TITLE = `E2E linen cushion ${Date.now().toString(36)}`;

test.beforeAll(async ({ baseURL }) => {
  await resetAll(baseURL);
});

test('seller creates a product with an uploaded image and a category on the product page', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/products');
  await page.getByRole('link', { name: 'Thêm sản phẩm' }).click();
  await page.waitForURL('**/seller-center/products/new');

  await page.getByLabel('Tên sản phẩm *').fill(TITLE);
  await page.getByTestId('image-input').setInputFiles({ name: 'cushion.png', mimeType: 'image/png', buffer: PNG });
  const main = page.getByRole('listitem', { name: 'Ảnh 1 (chính)' }).locator('img');
  await expect(main).toHaveAttribute('src', /\/demo\/media\/images\/[0-9a-f-]{36}$/);

  await page.getByLabel('Tìm danh mục').fill('Nhà cửa');
  await page.getByRole('list', { name: 'Danh mục phù hợp' }).getByRole('button', { name: 'Nhà cửa & Đời sống' }).click();
  await expect(page.getByText('Đã chọn: Nhà cửa & Đời sống')).toBeVisible();
  await page.getByLabel('Khối lượng (kg)').fill('0.6');
  await page.getByLabel('SKU người bán 1').fill('E2E-CUSH-1');
  await page.getByLabel('Tên phân loại 1').fill('Beige');
  await page.getByLabel('Giá 1').fill('99000');
  await shot(page, 'phase11-product-form');
  await page.getByRole('button', { name: 'Tạo sản phẩm' }).click();

  await page.waitForURL('**/seller-center/products');
  const card = page.getByRole('region', { name: /^Sản phẩm / }).filter({ hasText: TITLE });
  await expect(card.getByRole('img', { name: `Ảnh chính của ${TITLE}` })).toBeVisible();
  await expect(card.getByText('Nhà cửa & Đời sống')).toBeVisible();

  // give the new variant stock so a buyer can order it (the card is collapsed until "Manage")
  await card.getByRole('button', { name: 'Quản lý' }).click();
  await card.getByRole('textbox', { name: /^Tồn kho của E2E-CUSH-1 tại / }).first().fill('20');
  await card.getByRole('row', { name: 'SKU E2E-CUSH-1' }).getByRole('button', { name: 'Đặt', exact: true }).last().click();
  await expect(page.getByText('Đã cập nhật tồn kho')).toBeVisible();
});

test('a buyer sees the image and buys from two shops in one checkout: one order per shop', async ({ page, request }) => {
  // search for it: Home sorts the whole catalog by the mock sold count, so a new product is rarely on page 1
  await signInAs(page, 'BUYER', BUYER_A, `/?q=${encodeURIComponent(TITLE)}`);
  await page.getByRole('link', { name: new RegExp(TITLE) }).first().click();
  await page.waitForURL(/\/product\/[^/]+\/[^/]+$/);
  await expect(page.locator('img[src*="/demo/media/images/"]').first()).toBeVisible();
  const beige = page.getByRole('radio', { name: 'Beige' });
  if (await beige.count()) await beige.click();
  await page.getByRole('button', { name: 'Thêm vào giỏ hàng' }).click();
  await expect(page.getByText('Đã thêm vào giỏ hàng')).toBeVisible();

  // a product of another shop (Bát Tràng), opened by its marketplace link
  const catalog = await (await request.get('/demo/catalog?limit=100')).json();
  const other = catalog.items.find((p: { shop: { name: string }; skus: { available: boolean }[] }) => p.shop.name.includes('Bát Tràng') && p.skus.some((s) => s.available));
  expect(other).toBeTruthy();
  await page.goto(`/product/${other.shop.id}/${other.id}`);
  const sku = other.skus.find((s: { available: boolean }) => s.available);
  const radio = page.getByRole('radio', { name: sku.name });
  if (await radio.count()) await radio.click();
  await page.getByRole('button', { name: 'Thêm vào giỏ hàng' }).click();
  await expect(page.getByText('Đã thêm vào giỏ hàng')).toBeVisible();

  await page.goto('/cart');
  await expect(page.getByRole('region', { name: other.shop.name })).toBeVisible();
  await expect(page.getByRole('region', { name: /Mộc Lan/ })).toBeVisible();
  await page.getByRole('button', { name: /^Thanh toán \(2\)$/ }).click();
  await page.waitForURL('**/checkout');
  await shot(page, 'phase11-checkout-two-shops');
  await page.getByRole('button', { name: 'Đặt hàng' }).click();
  await expect(page.getByText('Đã đặt 2 đơn hàng')).toBeVisible();
  await page.getByRole('button', { name: 'Thanh toán ngay (giả lập)' }).click();
  await page.waitForURL('**/account/orders');
  await expect(page.getByText(TITLE)).toBeVisible();
  await expect(page.getByText(other.title).first()).toBeVisible();
});
