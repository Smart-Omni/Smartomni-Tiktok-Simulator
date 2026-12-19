import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/lib/auth';
import type { DemoSession, Review } from '@/lib/types';
import { MyReviewsPage } from '@/pages/shop/MyReviewsPage';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const future = new Date(Date.now() + 3600_000).toISOString();
const buyer: DemoSession = { sessionToken: 'tok-b', role: 'BUYER', shopId: 'shop-1', buyerId: 'buyer_1', expiresAt: future };

const mine: Review = {
  id: 'r1', shopId: 'shop-2', orderId: 'o1', productId: 'p1', productTitle: 'Ceramic mug', skuId: 's1', variant: 'Blue',
  rating: 3, productQuality: null, sellerService: null, deliverySpeed: null, text: 'Okay', media: [], anonymous: false, author: 'An',
  edited: false, createdAt: '2026-10-12T07:30:00.000Z', updatedAt: '2026-10-12T07:30:00.000Z', sellerReply: { text: 'Sorry to hear that', repliedAt: null },
  helpfulCount: 1, votedHelpful: false, isMine: true, canEdit: true,
};

describe('MyReviewsPage', () => {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  beforeEach(() => {
    calls.length = 0;
    sessionStorage.clear();
    sessionStorage.setItem('sim.demo-session.BUYER', JSON.stringify(buyer));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url === '/demo/buyer/reviews/pending') {
          return json({ items: [{ orderId: 'o2', shop: { id: 'shop-3', name: 'Tee Shop' }, completedAt: '2026-10-20T00:00:00Z', rateBefore: '2026-11-19T00:00:00Z', items: [{ skuId: 's9', productId: 'p9', productName: 'Basic tee', variant: 'M', quantity: 1 }] }] });
        }
        if (url === '/demo/buyer/reviews') return json({ items: [mine] });
        if (url === '/demo/shops/shop-3/orders/o2/reviews') return json({ items: [{ ...mine, id: 'r2' }] }, 201);
        if (url === '/demo/buyer/reviews/r1') return json({ review: { ...mine, rating: 5, edited: true, canEdit: false } });
        return json({ message: 'Not found' }, 404);
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const renderPage = (path = '/account/reviews') =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path="/account/reviews" element={<MyReviewsPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

  it('lists items to rate and posts a rating for the shop of the order', async () => {
    renderPage();
    const order = await screen.findByRole('listitem', { name: 'Đơn hàng o2 chờ đánh giá' });
    expect(screen.getByRole('tab', { name: 'Chờ đánh giá (1)' })).toBeTruthy();
    expect(within(order).getByText('Đánh giá trước 2026-11-19')).toBeTruthy();
    fireEvent.click(within(order).getByRole('button', { name: 'Đánh giá' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Đánh giá ẩn danh Basic tee' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi đánh giá' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/demo/shops/shop-3/orders/o2/reviews')?.body).toEqual({ items: [{ skuId: 's9', rating: 5, productQuality: null, sellerService: null, deliverySpeed: null, text: '', mediaUris: [], anonymous: true }] }));
  });

  it('shows own reviews with the seller response and edits once', async () => {
    renderPage('/account/reviews?tab=mine');
    const item = await screen.findByRole('listitem', { name: 'Đánh giá về Ceramic mug' });
    expect(within(item).getByText('Sorry to hear that')).toBeTruthy();
    expect(within(item).getByRole('link', { name: 'Ceramic mug' }).getAttribute('href')).toBe('/product/shop-2/p1');
    fireEvent.click(within(item).getByRole('button', { name: 'Sửa' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Sửa đánh giá')).toBeTruthy();
    fireEvent.click(within(within(dialog).getByRole('radiogroup', { name: 'Điểm cho Ceramic mug' })).getByRole('radio', { name: '5 sao' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/demo/buyer/reviews/r1')).toMatchObject({ method: 'PATCH', body: { rating: 5, text: 'Okay', anonymous: false } }));
  });
});
