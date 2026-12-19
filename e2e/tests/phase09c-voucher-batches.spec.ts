import { expect, Page, test } from '@playwright/test';
import { BUYER_A, resetAll, SELLER_A, shot, signInAs } from './helpers';

/**
 * Phase 09c UI: the seller creates a batch of single-use codes on the Seller Center; batch codes are private (not in the buyer's voucher
 * picker) but work when typed, once; an UNPAID cancel burns the code; the seller sees Used and the burned code as Deactivated.
 */
test.describe.configure({ mode: 'serial' });

let codes: string[] = [];

test.beforeAll(async ({ baseURL }) => {
  await resetAll(baseURL);
});

/** Buyer puts 2 x Trắng / M (129.000) in the cart and opens checkout from the cart. */
async function checkoutTwoWhiteTees(page: Page) {
  await signInAs(page, 'BUYER', BUYER_A, '/product/sim-product-a-tee');
  await page.getByRole('radio', { name: 'Trắng / M' }).click();
  await page.getByRole('spinbutton', { name: 'Số lượng' }).fill('2');
  await page.getByRole('button', { name: 'Thêm vào giỏ hàng' }).click();
  await expect(page.getByText('Đã thêm vào giỏ hàng')).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByTestId('total')).toHaveText('₫258.000');
  await page.getByRole('button', { name: 'Thanh toán (1)' }).click();
  await page.waitForURL('**/checkout');
}

async function expectVoucherError(page: Page) {
  const input = page.getByLabel('Mã voucher');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  const alert = page.locator(`[id="${await input.getAttribute('aria-describedby')}"]`);
  await expect(alert).toHaveAttribute('role', 'alert');
  await expect(alert).toBeVisible();
  await expect(page.getByText(/Đã đặt hàng/)).toHaveCount(0);
  return alert;
}

test('the seller creates a batch of 3 codes and reads them in View codes', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/vouchers');
  await page.getByRole('tab', { name: 'Lô mã' }).click();
  await page.getByRole('button', { name: 'Lô mã mới' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lô mã mới' });
  await expect(dialog.getByText('Mỗi mã dùng được một lần. Mã không công khai: người mua phải tự nhập.', { exact: false })).toBeVisible();
  await dialog.getByLabel('Tên', { exact: true }).fill('E2E Loyalty Diamond 30%');
  await dialog.getByLabel('Số lượng (1-500)').fill('3');
  await dialog.getByLabel('Phần trăm giảm (1-100)').fill('30');
  await dialog.getByRole('button', { name: 'Tạo lô mã' }).click();

  // the codes dialog opens on the new batch
  const view = page.getByRole('dialog', { name: 'Mã của E2E Loyalty Diamond 30%' });
  const rows = view.getByRole('row', { name: /^Mã [A-HJ-NP-Z2-9]{10}$/ });
  await expect(rows).toHaveCount(3);
  codes = (await rows.allTextContents()).map((t) => t.slice(0, 10));
  expect(new Set(codes).size).toBe(3);
  await shot(page, 'phase09c-seller-codes');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('row', { name: 'Lô E2E Loyalty Diamond 30%' }).getByText('0 / 3')).toBeVisible();
});

test('the voucher picker does not show batch codes; a typed code discounts the order once, then it is exhausted', async ({ page }) => {
  await checkoutTwoWhiteTees(page);
  await expect(page.getByRole('group', { name: 'Voucher có thể dùng' }).getByText(codes[0])).toHaveCount(0);
  await page.getByLabel('Mã voucher').fill(codes[0].toLowerCase());
  await page.getByRole('button', { name: 'Đặt hàng' }).click();
  await expect(page.getByText('Đã đặt hàng · Chờ thanh toán')).toBeVisible();
  // 2 x 129.000 = 258.000, 30% => 77.400 off => 180.600 items; + 25.000 shipping = 205.600
  await expect(page.getByText('-₫77.400')).toBeVisible();
  await expect(page.getByTestId('total')).toHaveText('₫205.600');
  await page.getByRole('button', { name: 'Thanh toán ngay (giả lập)' }).click();
  await page.waitForURL('**/account/orders');

  await checkoutTwoWhiteTees(page);
  await page.getByLabel('Mã voucher').fill(codes[0]);
  await page.getByRole('button', { name: 'Đặt hàng' }).click();
  const alert = await expectVoucherError(page);
  await expect(alert).toContainText('hết lượt sử dụng');
  await shot(page, 'phase09c-buyer-exhausted');
});

test('cancelling an UNPAID order burns its code: typing it again is refused', async ({ page }) => {
  // the refused checkout of the previous test left the 2 tees in the cart: place them with the second code and do NOT pay
  await signInAs(page, 'BUYER', BUYER_A, '/cart');
  await expect(page.getByTestId('total')).toHaveText('₫258.000');
  await page.getByRole('button', { name: 'Thanh toán (1)' }).click();
  await page.waitForURL('**/checkout');
  await page.getByLabel('Mã voucher').fill(codes[1]);
  await page.getByRole('button', { name: 'Đặt hàng' }).click();
  await expect(page.getByText('Đã đặt hàng · Chờ thanh toán')).toBeVisible();
  await expect(page.getByTestId('total')).toHaveText('₫205.600');

  // My orders > To pay holds only that order (the first one was paid); the buyer cancels it
  await page.goto('/account/orders?tab=to-pay');
  const unpaid = page.getByRole('article', { name: /^Đơn hàng / });
  await expect(unpaid).toHaveCount(1);
  await unpaid.getByRole('button', { name: 'Hủy', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Hủy đơn hàng này?' });
  await confirm.getByRole('button', { name: 'Hủy đơn hàng' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(unpaid).toHaveCount(0);
  await shot(page, 'phase09c-buyer-cancelled');

  // the same code at a new checkout is refused: the cancel burned it
  await checkoutTwoWhiteTees(page);
  await page.getByLabel('Mã voucher').fill(codes[1]);
  await page.getByRole('button', { name: 'Đặt hàng' }).click();
  const alert = await expectVoucherError(page);
  await expect(alert).toContainText('đã bị người bán tắt');
  await shot(page, 'phase09c-buyer-burned');
});

test('the seller sees Used 1 / 3 and the burned code as Deactivated', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/vouchers?tab=batches');
  const row = page.getByRole('row', { name: 'Lô E2E Loyalty Diamond 30%' });
  await expect(row.getByText('1 / 3')).toBeVisible();
  await expect(row.getByText('Đang diễn ra')).toBeVisible();
  await row.getByRole('button', { name: 'Xem mã' }).click();
  const view = page.getByRole('dialog', { name: 'Mã của E2E Loyalty Diamond 30%' });
  await expect(view.getByRole('row', { name: `Mã ${codes[0]}` }).getByText('Đang diễn ra')).toBeVisible();
  await expect(view.getByRole('row', { name: `Mã ${codes[1]}` }).getByText('Đã tắt')).toBeVisible();
  await expect(view.getByRole('row', { name: `Mã ${codes[2]}` }).getByText('Đang diễn ra')).toBeVisible();
  await shot(page, 'phase09c-seller-used');
  // the single-voucher tab does not list batch codes
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Voucher' }).click();
  await expect(page.getByRole('row', { name: new RegExp(`Voucher (${codes.join('|')})`) })).toHaveCount(0);
});
