import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductReviews } from '@/components/shop/ProductReviews';
import { AuthProvider } from '@/lib/auth';
import type { DemoSession, Review, ReviewPage } from '@/lib/types';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const future = new Date(Date.now() + 3600_000).toISOString();
const buyer: DemoSession = { sessionToken: 'tok-b', role: 'BUYER', shopId: 'shop-1', buyerId: 'buyer_1', expiresAt: future };

const review = (id: string, extra: Partial<Review> = {}): Review => ({
  id,
  shopId: 'shop-2',
  orderId: null,
  productId: 'p1',
  productTitle: 'Tee',
  skuId: 's1',
  variant: 'White / M',
  rating: 5,
  productQuality: 5,
  sellerService: 4,
  deliverySpeed: null,
  text: `Text of ${id}`,
  media: [],
  anonymous: false,
  author: `Author ${id}`,
  edited: false,
  createdAt: '2026-10-12T07:30:00.000Z',
  updatedAt: '2026-10-12T07:30:00.000Z',
  sellerReply: null,
  helpfulCount: 0,
  votedHelpful: false,
  isMine: false,
  canEdit: false,
  ...extra,
});
const summary = { average: 4.3, total: 3, distribution: { '5': 2, '4': 0, '3': 1, '2': 0, '1': 0 } as const, withText: 3, withMedia: 1 };

describe('ProductReviews', () => {
  const calls: { url: string; method: string; session?: string | null }[] = [];
  let pages: Record<string, ReviewPage>;
  beforeEach(() => {
    calls.length = 0;
    sessionStorage.clear();
    pages = {
      '/demo/catalog/shop-2/p1/reviews?pageSize=10': {
        summary,
        items: [
          review('r1', { sellerReply: { text: 'Thanks a lot!', repliedAt: null }, media: [{ uri: 'sim-media/x', url: 'http://img/x.png' }], helpfulCount: 2 }),
          review('r2', { anonymous: true, author: 'L***n', rating: 3 }),
        ],
        nextPageToken: 'tok2',
      },
      '/demo/catalog/shop-2/p1/reviews?pageToken=tok2&pageSize=10': { summary, items: [review('r3')], nextPageToken: '' },
      '/demo/catalog/shop-2/p1/reviews?rating=3&pageSize=10': { summary, items: [review('r2', { rating: 3 })], nextPageToken: '' },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        calls.push({ url, method, session: new Headers(init?.headers).get('x-demo-session') });
        if (url === '/demo/reviews/r1/helpful') return json({ id: 'r1', helpfulCount: method === 'PUT' ? 3 : 2, votedHelpful: method === 'PUT' });
        if (pages[url]) return json(pages[url]);
        return json({ message: 'Not found' }, 404);
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const renderReviews = () =>
    render(
      <MemoryRouter>
        <AuthProvider>
          <ProductReviews shopId="shop-2" productId="p1" />
        </AuthProvider>
      </MemoryRouter>,
    );

  it('shows the summary, filter chips with counts, reviews with sub-ratings, photos and the seller response', async () => {
    renderReviews();
    expect((await screen.findByTestId('review-average')).textContent).toContain('4.3');
    const chips = within(screen.getByRole('group', { name: 'Lọc đánh giá' })).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['Tất cả', '5 sao (2)', '4 sao (0)', '3 sao (1)', '2 sao (0)', '1 sao (0)', 'Có bình luận (3)', 'Có hình ảnh (1)']);
    const first = screen.getByRole('listitem', { name: 'Đánh giá của Author r1' });
    expect(within(first).getByText('Text of r1')).toBeTruthy();
    expect(within(first).getByText('Chất lượng sản phẩm:')).toBeTruthy();
    expect(within(first).getByText('Thanks a lot!')).toBeTruthy();
    expect(within(first).getByText(/Phân loại: White \/ M/)).toBeTruthy();
    expect(screen.getByRole('listitem', { name: 'Đánh giá của L***n' })).toBeTruthy();
    fireEvent.click(within(first).getByRole('button', { name: 'Mở ảnh 1' }));
    expect(await screen.findByRole('img', { name: 'Ảnh đánh giá' })).toBeTruthy();
  });

  it('filters by star, loads more pages, and asks guests to sign in before voting', async () => {
    renderReviews();
    await screen.findByRole('listitem', { name: 'Đánh giá của Author r1' });
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm đánh giá' }));
    expect(await screen.findByRole('listitem', { name: 'Đánh giá của Author r3' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xem thêm đánh giá' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '3 sao (1)' }));
    await waitFor(() => expect(screen.getAllByRole('listitem', { name: /^Đánh giá của/ })).toHaveLength(1));
    expect(calls.some((c) => c.url.includes('rating=3'))).toBe(true);
    // guest: no vote request is sent
    fireEvent.click(screen.getByRole('button', { name: /Hữu ích/ }));
    expect(calls.some((c) => c.url.endsWith('/helpful'))).toBe(false);
  });

  it('sends the buyer session and toggles a helpful vote', async () => {
    sessionStorage.setItem('sim.demo-session.BUYER', JSON.stringify(buyer));
    renderReviews();
    const first = await screen.findByRole('listitem', { name: 'Đánh giá của Author r1' });
    expect(calls[0].session).toBe('tok-b');
    const vote = within(first).getByRole('button', { name: 'Hữu ích (2)' });
    fireEvent.click(vote);
    await waitFor(() => expect(within(first).getByRole('button', { name: 'Hữu ích (3)' }).getAttribute('aria-pressed')).toBe('true'));
    expect(calls.find((c) => c.url === '/demo/reviews/r1/helpful')).toMatchObject({ method: 'PUT', session: 'tok-b' });
  });

  it('shows an empty state when the product has no review', async () => {
    pages['/demo/catalog/shop-2/p1/reviews?pageSize=10'] = { summary: { average: null, total: 0, distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 }, withText: 0, withMedia: 0 }, items: [], nextPageToken: '' };
    renderReviews();
    expect(await screen.findByText(/Chưa có đánh giá\./)).toBeTruthy();
  });
});
