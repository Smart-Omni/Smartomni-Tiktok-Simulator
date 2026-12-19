import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WebhooksPanel } from '../pages/console/WebhooksPanel';

const jobs = Array.from({ length: 12 }, (_, i) => ({
  id: `job-${i + 1}`, topic: `TOPIC_${i + 1}`, status: 'SUCCEEDED', attemptCount: 1, maxAttempts: 3,
  createdAt: '2026-11-20T12:00:00Z', nextAttemptAt: '2026-11-20T12:00:00Z', requestId: `request-${i + 1}`,
  replayOfId: null, lastError: null,
  attempts: [{ id: `attempt-${i}`, attemptNo: 1, status: 'SUCCEEDED', httpStatus: 200, workerId: 'worker-test', deliveries: 1 }],
}));
const fetcher = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ items: jobs }), { headers: { 'content-type': 'application/json' } }));
beforeEach(() => { fetcher.mockClear(); vi.stubGlobal('fetch', fetcher); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('paginates locally and expands delivery history only on demand', async () => {
  render(<WebhooksPanel shopId="shop-1" />);
  await screen.findByText('TOPIC_1');
  expect(screen.queryByText('TOPIC_11')).toBeNull();
  expect(screen.queryByText(/worker-test/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Xem các lần thử của job-1' }));
  expect(screen.getByText(/worker-test/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
  expect(screen.getByText('TOPIC_11')).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('combines shop, status, request and load-limit filters and follows the selected shop', async () => {
  const { rerender } = render(<WebhooksPanel shopId="shop/1" />);
  await screen.findByText('TOPIC_1');
  expect(fetcher.mock.calls[0][0]).toBe('/test-admin/webhooks?limit=50');
  fireEvent.click(screen.getByRole('checkbox', { name: 'chỉ shop đã chọn' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Số job mới nhất cần tải' }), { target: { value: '200' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Trạng thái' }), { target: { value: 'DEAD' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Lọc theo Request ID' }), { target: { value: 'request-2' } });
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url === '/test-admin/webhooks?requestId=request-2&status=DEAD&shopId=shop%2F1&limit=200')).toBe(true));
  rerender(<WebhooksPanel shopId="shop-2" />);
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes('shopId=shop-2&limit=200'))).toBe(true));
  fireEvent.click(screen.getByRole('checkbox', { name: 'chỉ shop đã chọn' }));
  await waitFor(() => expect(fetcher.mock.calls.at(-1)![0]).toBe('/test-admin/webhooks?requestId=request-2&status=DEAD&limit=200'));
});

it('preserves replay and queue request contracts', async () => {
  render(<WebhooksPanel shopId="shop-1" />);
  await screen.findByText('TOPIC_1');
  fireEvent.click(screen.getAllByRole('button', { name: 'Gửi lại' })[0]);
  await waitFor(() => expect(fetcher.mock.calls.some(([url, options]) => url === '/test-admin/webhooks/job-1/replay' && options?.method === 'POST')).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Xếp hàng webhook' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Topic' }), { target: { value: 'CUSTOM_TOPIC' } });
  fireEvent.click(screen.getByRole('button', { name: /^Xếp hàng$/ }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url, options]) => url === '/test-admin/webhooks' && options?.method === 'POST')).toBe(true));
  const request = fetcher.mock.calls.find(([url]) => url === '/test-admin/webhooks')!;
  expect(JSON.parse(request[1]!.body as string)).toEqual({ shopId: 'shop-1', topic: 'CUSTOM_TOPIC', targetUrl: 'http://host.docker.internal:9999/webhook', payload: { note: 'foundation test event' }, maxAttempts: 5 });
});

it('blocks invalid payloads and retry limits, then submits the custom event unchanged', async () => {
  render(<WebhooksPanel shopId="shop-2" />);
  fireEvent.click(screen.getByRole('button', { name: 'Xếp hàng webhook' }));
  const queue = screen.getByRole('button', { name: /^Xếp hàng$/ });
  const payload = screen.getByRole('textbox', { name: 'Payload (JSON object)' });
  for (const invalid of ['{', 'null', '[]', '"text"']) {
    fireEvent.change(payload, { target: { value: invalid } });
    expect(queue.hasAttribute('disabled')).toBe(true);
  }
  fireEvent.change(payload, { target: { value: '{"order_id":"123","nested":{"count":2}}' } });
  const attempts = screen.getByRole('spinbutton', { name: 'Số lần thử tối đa' });
  for (const invalid of ['0', '21', '1.5', '']) {
    fireEvent.change(attempts, { target: { value: invalid } });
    expect(queue.hasAttribute('disabled')).toBe(true);
  }
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
  fireEvent.change(attempts, { target: { value: '20' } });
  fireEvent.click(queue);
  await waitFor(() => expect(fetcher.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(true));
  const [, options] = fetcher.mock.calls.find(([, options]) => options?.method === 'POST')!;
  expect(JSON.parse(options!.body as string)).toMatchObject({ shopId: 'shop-2', payload: { order_id: '123', nested: { count: 2 } }, maxAttempts: 20 });
});
