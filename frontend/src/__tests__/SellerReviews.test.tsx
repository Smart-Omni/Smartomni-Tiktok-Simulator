import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuth } from '@/lib/auth';
import type { Review, ShopReviewPage } from '@/lib/types';
import { SellerReviews, shopReviewQuery } from '@/pages/seller-center/SellerReviews';

vi.mock('@/lib/auth', () => ({ useAuth: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const auth = { seller: { role: 'SELLER' as const, shopId: 'shop-1', sessionToken: 'tok', buyerId: null, expiresAt: '2099-01-01' }, buyer: null, session: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), switchShop: vi.fn() };
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const review = (id: string, over: Partial<Review> = {}): Review => ({
  id,
  shopId: 'shop-1',
  orderId: '5001',
  productId: 'p1',
  productTitle: 'Linen shirt',
  skuId: 's1',
  variant: 'Blue, M',
  rating: 4,
  productQuality: null,
  sellerService: null,
  deliverySpeed: null,
  text: 'Nice shirt',
  media: [],
  anonymous: false,
  author: 'A***n',
  edited: false,
  createdAt: '2026-11-20T10:00:00Z',
  updatedAt: '2026-11-20T10:00:00Z',
  sellerReply: null,
  helpfulCount: 0,
  votedHelpful: false,
  isMine: false,
  canEdit: false,
  ...over,
});
const page = (items: Review[], toReply: number): ShopReviewPage => ({
  summary: { average: 4.5, total: 2, distribution: { '5': 1, '4': 1, '3': 0, '2': 0, '1': 0 }, withText: 2, withMedia: 0, toReply },
  items,
  nextPageToken: '',
});

it('maps filters to the query', () => {
  expect(shopReviewQuery({ rating: null, status: 'all', withMedia: false })).toEqual({ pageSize: 20 });
  expect(shopReviewQuery({ rating: 5, status: 'to-reply', withMedia: true })).toEqual({ rating: 5, withMedia: true, replied: false, pageSize: 20 });
  expect(shopReviewQuery({ rating: null, status: 'replied', withMedia: false })).toEqual({ replied: true, pageSize: 20 });
});

it('shows stats, filters by reply status and posts a reply', async () => {
  vi.mocked(useAuth).mockReturnValue(auth);
  const replied = review('r2', { rating: 5, author: 'Minh', sellerReply: { text: 'Thanks!', repliedAt: '2026-11-21T10:00:00Z' } });
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') return json({ review: review('r1', { sellerReply: { text: 'Thank you', repliedAt: '2026-12-01T00:00:00Z' } }) });
    if (url.includes('replied=false')) return json(page([review('r1')], 1));
    return json(page([review('r1'), replied], 1));
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <MemoryRouter>
      <SellerReviews />
    </MemoryRouter>,
  );
  const stats = await screen.findByRole('group', { name: 'Thống kê đánh giá' });
  await waitFor(() => expect(within(stats).getByText('4.5 / 5')).toBeTruthy());
  expect(within(stats).getByText('50%')).toBeTruthy();
  expect(fetcher).toHaveBeenCalledWith('/demo/shops/shop-1/reviews?pageSize=20', expect.objectContaining({ headers: { 'x-demo-session': 'tok' } }));
  expect(screen.getByLabelText('Phản hồi của bạn').textContent).toContain('Thanks!');

  fireEvent.click(within(screen.getByRole('group', { name: 'Trạng thái phản hồi' })).getByRole('button', { name: 'Chờ phản hồi' }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/demo/shops/shop-1/reviews?replied=false&pageSize=20', expect.anything()));
  await waitFor(() => expect(screen.queryByLabelText('Phản hồi của bạn')).toBeNull());

  fireEvent.change(screen.getByRole('textbox', { name: 'Phản hồi A***n' }), { target: { value: 'Thank you' } });
  fireEvent.click(screen.getByRole('button', { name: 'Phản hồi' }));
  await waitFor(() => expect(screen.getByLabelText('Phản hồi của bạn').textContent).toContain('Thank you'));
  const put = fetcher.mock.calls.find(([, i]) => i?.method === 'PUT')!;
  expect(put[0]).toBe('/demo/shops/shop-1/reviews/r1/reply');
  expect(JSON.parse(String(put[1]!.body))).toEqual({ text: 'Thank you' });
  expect(within(stats).getByText('0', { selector: 'span' })).toBeTruthy();
});

it('shows an error with retry', async () => {
  vi.mocked(useAuth).mockReturnValue(auth);
  const fetcher = vi.fn().mockResolvedValueOnce(json({ message: 'Access denied' }, 403)).mockResolvedValueOnce(json(page([], 0)));
  vi.stubGlobal('fetch', fetcher);
  render(
    <MemoryRouter>
      <SellerReviews />
    </MemoryRouter>,
  );
  expect((await screen.findByRole('alert')).textContent).toContain('Access denied');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Không có đánh giá phù hợp với bộ lọc.')).toBeTruthy();
});
