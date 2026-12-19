import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/lib/auth';
import type { DemoSession, StorefrontProduct } from '@/lib/types';
import { mockCatalog, mockCategories } from '@/mocks';
import { HomePage } from '@/pages/shop/HomePage';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const future = new Date(Date.now() + 3600_000).toISOString();
const buyer: DemoSession = { sessionToken: 'tok-b', role: 'BUYER', shopId: 'shop-1', buyerId: 'buyer_1', expiresAt: future };

const real = (id: string, title: string): StorefrontProduct => ({
  shop: { id: 'shop-2', name: 'Pottery Shop' },
  id,
  title,
  description: '',
  imageUrl: `/demo/media/products/${id}.svg`,
  minPriceVnd: 100000,
  maxPriceVnd: 100000,
  skus: [{ id: `${id}-s`, name: 'M', attributeName: 'Size', priceVnd: 100000, available: true, stock: 5 }],
});
// The same ten products as the mock catalog, as the API returns them (enrichProduct matches them by id).
const fromMock = mockCatalog.map((m) => real(m.id, m.title));
const storefront = [real('750001', 'Bình giữ nhiệt 500ml'), ...Array.from({ length: 11 }, (_, i) => real(`7501${i}`, `Real item ${i + 1}`))];

function Location() {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
}

const renderHome = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
        </Routes>
        <Location />
      </AuthProvider>
    </MemoryRouter>,
  );


describe('HomePage', () => {
  const urls: { url: string; headers: Record<string, string> }[] = [];
  let served: StorefrontProduct[] = fromMock;
  beforeEach(() => {
    urls.length = 0;
    served = fromMock;
    sessionStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        urls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
        return json({ currency: 'VND', items: served, nextCursor: null });
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows guests the real catalog with unique product links from the public endpoint', async () => {
    renderHome();
    await screen.findByText('1–10 trong 10 sản phẩm');
    const catalog = screen.getByRole('region', { name: 'Sản phẩm' });
    expect(within(catalog).getAllByRole('link')).toHaveLength(mockCatalog.length);
    expect(new Set(within(catalog).getAllByRole('link').map((el) => el.getAttribute('href'))).size).toBe(mockCatalog.length);
    expect(urls.map((u) => u.url)).toEqual(['/demo/catalog?limit=100']);
    expect(urls[0].headers['x-demo-session']).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: '6 sản phẩm mỗi hàng' }));
    expect(screen.getByRole('button', { name: '6 sản phẩm mỗi hàng' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(catalog).getAllByRole('link')).toHaveLength(mockCatalog.length);
  });
  it('loads buyer products through the existing catalog endpoint and sorts prices', async () => {
    sessionStorage.setItem('sim.demo-session.BUYER', JSON.stringify(buyer));
    served = storefront;
    renderHome();
    await screen.findByText('1–12 trong 12 sản phẩm');
    const catalog = screen.getByRole('region', { name: 'Sản phẩm' });
    expect(urls.map((u) => u.url)).toEqual(['/demo/catalog?limit=100']);
    expect(within(catalog).getAllByRole('link')).toHaveLength(12);
    fireEvent.change(screen.getByLabelText('Sắp xếp sản phẩm'), { target: { value: 'price-low' } });
    expect(within(catalog).getAllByRole('link')[0].getAttribute('href')).toContain('/product/shop-2/');
  });
  it('filters categories and clears the selected category', async () => {
    renderHome();
    await screen.findByText('1–10 trong 10 sản phẩm');
    const row = screen.getByRole('region', { name: 'Danh mục' });
    expect(within(row).getAllByRole('link')).toHaveLength(mockCategories.length + 1);
    fireEvent.click(within(row).getByRole('link', { name: 'Điện tử' }));
    expect(await screen.findByText('1–1 trong 1 sản phẩm')).toBeTruthy();
    const catalog = screen.getByRole('region', { name: 'Sản phẩm' });
    expect(within(catalog).getAllByRole('link')).toHaveLength(1);
    fireEvent.click(within(row).getByRole('link', { name: 'Điện tử' }));
    expect(screen.getByTestId('location').textContent).toBe('/');
  });
  it('combines search and category and offers recovery for empty results', async () => {
    renderHome('/?q=tea&category=kitchenware');
    expect(await screen.findByText('1–1 trong 1 sản phẩm')).toBeTruthy();
    cleanup();
    renderHome('/?q=zzz');
    expect(await screen.findByText('Không có sản phẩm phù hợp với “zzz”.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Xóa tìm kiếm' }).getAttribute('href')).toBe('/');
  });
  it('shows a sliding window of three consecutive page numbers', async () => {
    sessionStorage.setItem('sim.demo-session.BUYER', JSON.stringify(buyer));
    vi.stubGlobal('fetch', vi.fn(async () => json({ currency: 'VND', items: Array.from({ length: 97 }, (_, i) => real(`item-${i}`, `Item ${i}`)), nextCursor: null })));
    renderHome();
    await screen.findByText('1–16 trong 97 sản phẩm');
    const nav = within(screen.getByRole('navigation', { name: 'Trang sản phẩm' }));
    const numbers = () => nav.getAllByRole('button', { name: /^Trang \d+$/ }).map((el) => el.textContent);
    expect(numbers()).toEqual(['1', '2', '3']);
    fireEvent.click(nav.getByRole('button', { name: 'Trang 3' }));
    expect(numbers()).toEqual(['2', '3', '4']);
    expect(nav.getByRole('button', { name: 'Trang 3' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(nav.getByRole('button', { name: 'Trang 4' }));
    fireEvent.click(nav.getByRole('button', { name: 'Trang 5' }));
    fireEvent.click(nav.getByRole('button', { name: 'Trang 6' }));
    fireEvent.click(nav.getByRole('button', { name: 'Trang 7' }));
    expect(numbers()).toEqual(['5', '6', '7']);
    expect(nav.getByRole('button', { name: 'Trang sau' }).hasAttribute('disabled')).toBe(true);
  });
  it('paginates 16 products in four columns and 18 in six columns', async () => {
    sessionStorage.setItem('sim.demo-session.BUYER', JSON.stringify(buyer));
    vi.stubGlobal('fetch', vi.fn(async () => json({ currency: 'VND', items: Array.from({ length: 25 }, (_, i) => real(`item-${i}`, `Item ${i}`)), nextCursor: null })));
    renderHome();
    await screen.findByText('1–16 trong 25 sản phẩm');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('17–25 trong 25 sản phẩm')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Sản phẩm' })).getAllByRole('link')).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }));
    expect(screen.getByText('1–16 trong 25 sản phẩm')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '6 sản phẩm mỗi hàng' }));
    expect(screen.getByText('1–18 trong 25 sản phẩm')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Sản phẩm' })).getAllByRole('link')).toHaveLength(18);
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByText('19–25 trong 25 sản phẩm')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '4 sản phẩm mỗi hàng' }));
    expect(screen.getByText('1–16 trong 25 sản phẩm')).toBeTruthy();
  });
});
