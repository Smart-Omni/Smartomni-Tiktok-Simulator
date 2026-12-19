import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/lib/auth';
import { parseShopPrice, ShopPage } from '@/pages/shop/ShopPage';
import { listMarketplaceProducts } from '@/lib/endpoints';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const product = (i: number, shopId = 'shop-1') => ({ id: `product-${i}`, title: i === 19 ? 'Áo khoác đẹp' : `Item ${i}`, description: '', minPriceVnd: i * 10000, maxPriceVnd: i * 10000, imageUrl: `/image-${i}.jpg`, skus: [], shop: { id: shopId, name: shopId === 'shop-1' ? 'First shop' : 'Second shop' } });
function show() {
  return render(<MemoryRouter initialEntries={['/shop/shop-1']}><AuthProvider><Link to="/shop/shop-2">Other shop</Link><Routes><Route path="/shop/:shopId" element={<ShopPage />} /></Routes></AuthProvider></MemoryRouter>);
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

it('loads the selected shop, paginates, searches without diacritics and sorts real prices', async () => {
  const fetcher = vi.fn(async () => json({ items: [...Array.from({ length: 19 }, (_, i) => product(i + 1)), product(99, 'shop-2')], nextCursor: null }));
  vi.stubGlobal('fetch', fetcher);
  show();
  await screen.findByRole('heading', { name: 'First shop' });
  expect(fetcher).toHaveBeenCalledWith('/demo/catalog?limit=100&shopId=shop-1', expect.anything());
  const catalog = screen.getByRole('region', { name: 'Sản phẩm của shop' });
  expect(within(catalog).getAllByRole('link')).toHaveLength(18);
  expect(screen.queryByText('Item 99')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
  expect(screen.getByRole('link', { name: /Áo khoác đẹp/ }).getAttribute('href')).toBe('/product/shop-1/product-19');
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong shop này' }), { target: { value: 'ao khoac' } });
  expect(screen.queryByRole('navigation', { name: 'Phân trang sản phẩm của shop' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong shop này' }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Sắp xếp sản phẩm của shop' }), { target: { value: 'price-desc' } });
  expect(within(catalog).getAllByRole('link')[0].textContent).toContain('Áo khoác đẹp');
  expect(screen.queryByText(/đã bán/)).toBeNull();
});

it('combines price range, SKU availability and search and can clear all filters', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ items: [
    { ...product(1), maxPriceVnd: 30000, skus: [{ available: true, stock: 2 }] },
    { ...product(2), skus: [{ available: false, stock: 0 }] },
    { ...product(3), skus: [{ available: true, stock: 1 }] },
  ], nextCursor: null })));
  show();
  await screen.findByText('Item 1');
  const filters = screen.getByRole('complementary', { name: 'Bộ lọc của shop' });
  fireEvent.change(within(filters).getByRole('textbox', { name: 'Giá thấp nhất' }), { target: { value: '25.000' } });
  fireEvent.change(within(filters).getByRole('textbox', { name: 'Giá cao nhất' }), { target: { value: '20,000' } });
  expect((within(filters).getByRole('button', { name: 'Áp dụng' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(within(filters).getByRole('textbox', { name: 'Giá cao nhất' }), { target: { value: '30,000' } });
  fireEvent.click(within(filters).getByRole('button', { name: 'Áp dụng' }));
  expect(screen.getByText('Item 1')).toBeTruthy(); // its variant range overlaps the chosen price range
  expect(screen.queryByText('Item 2')).toBeNull();
  fireEvent.click(within(filters).getByRole('checkbox', { name: 'Chỉ còn hàng' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong shop này' }), { target: { value: 'Item 2' } });
  expect(screen.getByText('Không có sản phẩm phù hợp với bộ lọc.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
  expect(screen.getByText('Item 2')).toBeTruthy();
  fireEvent.click(within(filters).getByRole('checkbox', { name: 'Chỉ còn hàng' }));
  expect(screen.queryByText('Item 2')).toBeNull();
  expect(screen.getByText('Item 3')).toBeTruthy();
});

it('accepts whole VND with thousands separators and rejects malformed amounts', () => {
  for (const value of ['200000', '200.000', '200,000', '200 000']) expect(parseShopPrice(value)).toBe(200000);
  expect(parseShopPrice('1.200.000')).toBe(1200000);
  expect(parseShopPrice('')).toBeUndefined();
  for (const value of ['-1', '1.5', '1e5', '20.00', '1.000,000', 'abc', '9007199254740992']) expect(Number.isNaN(parseShopPrice(value))).toBe(true);
});

it('resets filters and old products when navigating to a different shop', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => json({ items: [product(url.includes('shop-2') ? 2 : 1, url.includes('shop-2') ? 'shop-2' : 'shop-1')], nextCursor: null })));
  show();
  await screen.findByText('Item 1');
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm trong shop này' }), { target: { value: 'Item 1' } });
  fireEvent.click(screen.getByRole('link', { name: 'Other shop' }));
  expect(screen.queryByText('Item 1')).toBeNull();
  expect(await screen.findByText('Item 2')).toBeTruthy();
  expect((screen.getByRole('textbox', { name: 'Tìm trong shop này' }) as HTMLInputElement).value).toBe('');
});

it('shows API failures and empty shops without falling back to mock products', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(json({ message: 'Catalog unavailable' }, 503)).mockResolvedValueOnce(json({ items: [], nextCursor: null }));
  vi.stubGlobal('fetch', fetcher);
  show();
  expect((await screen.findByRole('alert')).textContent).toContain('Catalog unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Shop này chưa có sản phẩm.')).toBeTruthy();
});

it('keeps the shop filter on every cursor request and encodes URL values', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(json({ items: [product(1)], nextCursor: 'next/1' })).mockResolvedValueOnce(json({ items: [product(2)], nextCursor: null }));
  vi.stubGlobal('fetch', fetcher);
  expect(await listMarketplaceProducts('shop/1')).toHaveLength(2);
  expect(fetcher.mock.calls.map((args) => args[0])).toEqual(['/demo/catalog?limit=100&shopId=shop%2F1', '/demo/catalog?limit=100&shopId=shop%2F1&cursor=next%2F1']);
});

it('uses the homepage pagination window with three numbered pages and 18 products per page', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ items: Array.from({ length: 80 }, (_, i) => product(i + 1)), nextCursor: null })));
  show();
  const pagination = await screen.findByRole('navigation', { name: 'Phân trang sản phẩm của shop' });
  expect(within(pagination).getByRole('button', { name: 'Trang 1' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(within(pagination).getByRole('button', { name: 'Trang 3' }));
  expect(within(pagination).queryByRole('button', { name: 'Trang 1' })).toBeNull();
  expect(screen.getByText('Item 37')).toBeTruthy();
  expect(within(pagination).getByRole('button', { name: 'Trang 3' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(within(pagination).getByRole('button', { name: 'Trang 4' }));
  fireEvent.click(within(pagination).getByRole('button', { name: 'Trang sau' }));
  expect((within(pagination).getByRole('button', { name: 'Trang sau' }) as HTMLButtonElement).disabled).toBe(true);
  expect(within(pagination).getByRole('button', { name: 'Trang 5' }).getAttribute('aria-current')).toBe('page');
});
