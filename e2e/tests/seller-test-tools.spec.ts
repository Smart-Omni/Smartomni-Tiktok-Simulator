import { expect, test } from '@playwright/test';
import { resetAll, SELLER_A, shot, signInAs } from './helpers';

/**
 * Seller Center test tools (docs/seller-center-test-tools-plan.md): a tester prepares SmartOmni loyalty data without leaving
 * Seller Center: sandbox order, Force status to COMPLETED, loyalty tier batches and their code usage.
 */
test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ baseURL }) => {
  await resetAll(baseURL);
});

test('creates a sandbox order and forces it to Completed from Manage orders', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/orders');
  await page.getByRole('button', { name: 'Công cụ test' }).click();
  const sheet = page.getByRole('dialog', { name: /Công cụ test đơn hàng/ });
  await expect(sheet.getByText('TEST', { exact: true })).toBeVisible();
  await sheet.getByRole('checkbox').first().check();
  await sheet.getByRole('button', { name: 'Tạo đơn test' }).click();
  await expect(sheet.getByRole('region', { name: 'Kết quả loạt đơn' })).toBeVisible();
  const orderId = (await sheet.getByRole('region', { name: 'Kết quả loạt đơn' }).getByText(/^\d{6,}$/).first().textContent())!.trim();
  await page.keyboard.press('Escape');

  const row = page.getByRole('row', { name: `Đơn hàng ${orderId}` });
  await expect(row).toBeVisible();
  for (const status of ['Chờ lấy hàng', 'Đang giao', 'Đã giao', 'Hoàn thành']) {
    await row.getByRole('button', { name: `Ép trạng thái của ${orderId}` }).click();
    await page.getByRole('menuitem', { name: status, exact: true }).click();
    await expect(row.getByRole('cell').nth(2)).toHaveText(status);
  }
  await expect(row.getByRole('button', { name: `Ép trạng thái của ${orderId}` })).toHaveCount(0);
  await shot(page, 'seller-test-tools-orders');
});

test('creates loyalty orders and shows each case with its sub total', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/orders');
  await page.getByRole('button', { name: 'Công cụ test' }).click();
  const sheet = page.getByRole('dialog', { name: /Công cụ test đơn hàng/ });
  await sheet.getByRole('tab', { name: 'Đơn loyalty' }).click();
  await sheet.getByRole('button', { name: 'Tạo đơn loyalty' }).click();
  const table = sheet.getByRole('region', { name: 'Đơn test loyalty' });
  await expect(table.getByRole('row')).toHaveCount(6);
  await expect(table.getByText('completed exactly 15 days ago (boundary)')).toBeVisible();
  await expect(table.getByText(/sub_total/)).toBeVisible();
});

test('generates loyalty tier batches and opens their code usage from Vouchers', async ({ page }) => {
  await signInAs(page, 'SELLER', SELLER_A, '/seller-center/vouchers?tab=batches');
  await page.getByRole('button', { name: 'Công cụ test' }).click();
  const sheet = page.getByRole('dialog', { name: /Công cụ test voucher/ });
  await sheet.getByRole('spinbutton', { name: 'Số mã mỗi hạng' }).fill('3');
  await sheet.getByRole('button', { name: 'Tạo lô voucher' }).click();
  await expect(sheet.getByText(/Đã tạo Loyalty Gold 10% \(3 mã\)/)).toBeVisible();
  await page.keyboard.press('Escape');

  const batch = page.getByRole('row', { name: 'Lô Loyalty Diamond 30%' });
  await expect(batch.getByText('0 / 3')).toBeVisible();
  await batch.getByRole('button', { name: 'Xem mã' }).click();
  await page.getByRole('dialog', { name: 'Mã của Loyalty Diamond 30%' }).getByRole('button', { name: 'Xem lượt dùng' }).click();
  const usage = page.getByRole('dialog', { name: /Lượt dùng mã/ });
  await expect(usage.getByRole('row')).toHaveCount(4);
  await shot(page, 'seller-test-tools-vouchers');
});
