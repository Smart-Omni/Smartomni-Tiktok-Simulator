import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OrdersPanel } from '../features/orders.console';
import { CouponsPanel } from '../features/coupons.console';

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const setup = () => {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') return json(url.endsWith('loyalty-orders') ? { orders: [{ label: 'boundary', orderId: 'order-1', status: 'COMPLETED' }] } : { batches: [{ title: 'Custom tier', codes: [{ id: 'code-1' }] }] });
    return json({ items: [], next: '' });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('configures the buyer and completion threshold before creating loyalty orders', async () => {
  const fetcher = setup();
  render(<OrdersPanel shopId="shop-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Kịch bản đơn loyalty' }));
  expect(fetcher.mock.calls.filter(([, opts]) => opts?.method === 'POST')).toHaveLength(0);
  const threshold = screen.getByRole('spinbutton', { name: 'Ngưỡng hoàn thành (ngày)' });
  const generate = screen.getByRole('button', { name: 'Tạo đơn loyalty' });
  expect((threshold as HTMLInputElement).value).toBe('15');
  for (const value of ['0', '366', '1.5', '']) {
    fireEvent.change(threshold, { target: { value } });
    expect(generate.hasAttribute('disabled')).toBe(true);
  }
  fireEvent.change(threshold, { target: { value: '365' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Mã người mua (không bắt buộc)' }), { target: { value: ' buyer-2 ' } });
  fireEvent.click(generate);
  await screen.findByText(/Đã tạo 1 đơn test loyalty/);
  const [url, options] = fetcher.mock.calls.find(([, opts]) => opts?.method === 'POST')!;
  expect(url).toBe('/test-admin/scenarios/loyalty-orders');
  expect(JSON.parse(options!.body as string)).toEqual({ shopId: 'shop-1', buyerId: 'buyer-2', thresholdDays: 365 });
});

it('omits an empty buyer selection so the API selects the first buyer', async () => {
  const fetcher = setup();
  render(<OrdersPanel shopId="shop-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Kịch bản đơn loyalty' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tạo đơn loyalty' }));
  await waitFor(() => expect(fetcher.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(true));
  expect(JSON.parse(fetcher.mock.calls.find(([, opts]) => opts?.method === 'POST')![1]!.body as string)).toEqual({ shopId: 'shop-1', thresholdDays: 15 });
});

it('configures voucher tiers, quantity, validity and discount caps with API limits', async () => {
  const fetcher = setup();
  render(<CouponsPanel shopId="shop-2" />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lô voucher loyalty' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xóa hạng 3' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xóa hạng 2' }));
  const submit = screen.getByRole('button', { name: 'Tạo lô voucher' });
  const quantity = screen.getByRole('spinbutton', { name: 'Số mã mỗi hạng' });
  const days = screen.getByRole('spinbutton', { name: 'Hiệu lực (ngày)' });
  const percentage = screen.getByRole('spinbutton', { name: 'Hạng 1 phần trăm giảm' });
  const cap = screen.getByRole('spinbutton', { name: 'Hạng 1 giảm tối đa (VND, không bắt buộc)' });
  for (const [input, invalid, valid] of [[quantity, '501', '500'], [days, '366', '365'], [percentage, '101', '100'], [cap, '2000000001', '2000000000']] as const) {
    fireEvent.change(input, { target: { value: invalid } });
    expect(submit.hasAttribute('disabled')).toBe(true);
    fireEvent.change(input, { target: { value: valid } });
  }
  fireEvent.change(screen.getByRole('textbox', { name: 'Hạng 1 tên' }), { target: { value: '  Gold  ' } });
  fireEvent.click(submit);
  await screen.findByText('Đã tạo Custom tier (1 mã)');
  const [url, options] = fetcher.mock.calls.find(([, opts]) => opts?.method === 'POST')!;
  expect(url).toBe('/test-admin/scenarios/loyalty-vouchers');
  expect(JSON.parse(options!.body as string)).toEqual({ shopId: 'shop-2', quantityPerTier: 500, validDays: 365, tiers: [{ name: 'Gold', percentage: 100, maxDiscountVnd: 2000000000 }] });
});

it('submits the default test tiers without optional caps', async () => {
  const fetcher = setup();
  render(<CouponsPanel shopId="shop-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lô voucher loyalty' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lô voucher' }));
  await waitFor(() => expect(fetcher.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(true));
  expect(JSON.parse(fetcher.mock.calls.find(([, opts]) => opts?.method === 'POST')![1]!.body as string)).toEqual({ shopId: 'shop-1', quantityPerTier: 100, validDays: 365, tiers: [{ name: 'Gold', percentage: 10 }, { name: 'Platinum', percentage: 20 }, { name: 'Diamond', percentage: 30 }] });
});

it('does not retry creation automatically after a lost response', async () => {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') throw new Error(`Network lost: ${url}`);
    return json({ items: [], next: '' });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<CouponsPanel shopId="shop-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lô voucher loyalty' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lô voucher' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Hãy kiểm tra danh sách voucher');
  expect(fetcher.mock.calls.filter(([, opts]) => opts?.method === 'POST')).toHaveLength(1);
});
