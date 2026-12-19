import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MessageCircle, Search, ShoppingBag, SlidersHorizontal, Store } from 'lucide-react';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { AsyncState } from '@/components/AsyncState';
import { loginUrl } from '@/components/RequireRole';
import { useAuth } from '@/lib/auth';
import { listMarketplaceProducts } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import { productPath } from '@/lib/links';
import { useAsync } from '@/lib/useAsync';

const normalized = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const PAGE_SIZE = 18;
/** VND amounts accept plain digits or grouped thousands, without browser number-input coercion. */
export function parseShopPrice(value: string): number | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if (!/^\d+$/.test(text) && !/^\d{1,3}([., ])\d{3}(?:\1\d{3})*$/.test(text)) return NaN;
  const amount = Number(text.replace(/[., ]/g, ''));
  return Number.isSafeInteger(amount) ? amount : NaN;
}

function ShopCatalog({ shopId }: { shopId: string }) {
  const { buyer } = useAuth();
  const location = useLocation();
  const products = useAsync(() => listMarketplaceProducts(shopId), [shopId]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('default');
  const [inStock, setInStock] = useState(false);
  const [minDraft, setMinDraft] = useState('');
  const [maxDraft, setMaxDraft] = useState('');
  const [price, setPrice] = useState<{ min?: number; max?: number }>({});
  const [priceApplied, setPriceApplied] = useState(false);
  const [requestedPage, setPage] = useState(1);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const shopItems = (products.data ?? []).filter((p) => p.shop?.id === shopId);
  const name = shopItems[0]?.shop?.name ?? (typeof location.state?.shopName === 'string' ? location.state.shopName : 'Shop');
  const min = parseShopPrice(minDraft);
  const max = parseShopPrice(maxDraft);
  const validPrice = !Number.isNaN(min) && !Number.isNaN(max) && (min === undefined || max === undefined || min <= max);
  const filtered = !!query || inStock || price.min !== undefined || price.max !== undefined;
  function clearFilters() { setQuery(''); setInStock(false); setMinDraft(''); setMaxDraft(''); setPrice({}); setPriceApplied(false); setPage(1); }
  const items = shopItems.filter((p) => normalized(`${p.title} ${p.description}`).includes(normalized(query)) && (!inStock || p.skus.some((sku) => sku.available && sku.stock > 0)) && (price.min === undefined || p.maxPriceVnd >= price.min) && (price.max === undefined || p.minPriceVnd <= price.max));
  if (sort === 'price-asc') items.sort((a, b) => a.minPriceVnd - b.minPriceVnd);
  if (sort === 'price-desc') items.sort((a, b) => b.minPriceVnd - a.minPriceVnd);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  const firstPage = Math.max(1, Math.min(page - 1, pages - 2));
  const pageNumbers = Array.from({ length: Math.min(3, pages) }, (_, i) => firstPage + i);
  return <div className="buyer-shop-page">
    <nav aria-label="Đường dẫn trang" className="detail-breadcrumb"><Link to="/">Trang chủ</Link><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{name}</span></nav>
    <section className="buyer-shop-profile" aria-label="Shop"><span className="buyer-shop-mark"><Store size={22} /></span><div><h1>{name}</h1>{products.data && <p>{shopItems.length} sản phẩm</p>}</div><Link className="buyer-shop-chat" to={buyer ? `/account/messages?shop=${encodeURIComponent(shopId)}` : loginUrl(`/account/messages?shop=${encodeURIComponent(shopId)}`)}><MessageCircle size={15} />Chat với shop</Link></section>
    <div className="buyer-catalog-layout buyer-shop-layout">
    <aside className="buyer-shop-filters" aria-label="Bộ lọc của shop">
      <div className="buyer-shop-filter-heading"><h2><SlidersHorizontal size={15} />Bộ lọc</h2><button onClick={clearFilters} disabled={!filtered && !minDraft && !maxDraft}>Đặt lại</button></div>
      <div className="buyer-shop-filter-section"><label className="buyer-shop-filter-label" htmlFor="shop-search">Tìm kiếm</label><div className="buyer-shop-filter-search"><Search size={14} /><input id="shop-search" aria-label="Tìm trong shop này" placeholder="Tìm sản phẩm" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></div></div>
      <form className="buyer-shop-filter-section" aria-label="Lọc theo giá" noValidate onSubmit={(event) => { event.preventDefault(); if (validPrice) { setPrice({ min, max }); setPriceApplied(true); setPage(1); } }}>
        <h3>Khoảng giá <span>VND</span></h3><div className="buyer-shop-price-inputs"><label>Thấp nhất<input aria-label="Giá thấp nhất" aria-invalid={!validPrice} type="text" inputMode="numeric" placeholder="Từ" value={minDraft} onChange={(e) => setMinDraft(e.target.value)} /></label><span aria-hidden="true">–</span><label>Cao nhất<input aria-label="Giá cao nhất" aria-invalid={!validPrice} type="text" inputMode="numeric" placeholder="Đến" value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} /></label></div>
        {!validPrice && <p className="buyer-shop-filter-error" role="alert">Nhập số tiền VND nguyên, giá thấp nhất không lớn hơn giá cao nhất.</p>}<button type="submit" className="buyer-shop-apply" disabled={!validPrice}>Áp dụng</button>
        {priceApplied && <p className="buyer-shop-price-applied" role="status">{price.min === undefined && price.max === undefined ? 'Mọi mức giá' : price.min !== undefined && price.max !== undefined ? `${shopPrice(price.min)} – ${shopPrice(price.max)}` : price.min !== undefined ? `Từ ${shopPrice(price.min)}` : `Đến ${shopPrice(price.max!)}`}</p>}
      </form>
      <div className="buyer-shop-filter-section"><h3>Tình trạng</h3><label className="buyer-shop-stock-check"><input type="checkbox" checked={inStock} onChange={(e) => { setInStock(e.target.checked); setPage(1); }} />Chỉ còn hàng</label></div>
    </aside>
    <section className="buyer-shop-catalog" aria-label="Sản phẩm của shop">
      <div className="buyer-shop-toolbar"><select aria-label="Sắp xếp sản phẩm của shop" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="default">Thứ tự mặc định</option><option value="price-asc">Giá: thấp đến cao</option><option value="price-desc">Giá: cao đến thấp</option></select></div>
      {products.error && products.data && <div role="alert" className="state state-error">Không làm mới được sản phẩm: {products.error.message}<button onClick={products.reload}>Thử lại</button></div>}
      <AsyncState {...products} onRetry={products.reload}>{() => items.length ? <>
        <div className="buyer-product-grid buyer-product-grid-6 buyer-shop-grid">{items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((p) => <Link key={p.id} to={productPath(p)} className="buyer-product-card"><div className="buyer-product-photo"><div className="buyer-shop-photo">{p.imageUrl && !failedImages.includes(p.imageUrl) ? <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedImages((old) => [...old, p.imageUrl])} /> : <ShoppingBag size={32} aria-hidden="true" />}</div></div><div className="buyer-product-info"><h3>{p.title}</h3><strong>{shopPrice(p.minPriceVnd)}</strong>{p.maxPriceVnd > p.minPriceVnd && <span className="buyer-shop-price-range">– {shopPrice(p.maxPriceVnd)}</span>}</div></Link>)}</div>
        {pages > 1 && <nav className="buyer-pagination" aria-label="Phân trang sản phẩm của shop"><button type="button" aria-label="Trang trước" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>{pageNumbers.map((number) => <button type="button" key={number} aria-label={`Trang ${number}`} aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>)}<button type="button" aria-label="Trang sau" disabled={page === pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></nav>}
      </> : <div className="buyer-shop-empty"><ShoppingBag size={30} /><p>{filtered ? 'Không có sản phẩm phù hợp với bộ lọc.' : 'Shop này chưa có sản phẩm.'}</p>{filtered && <button onClick={clearFilters}>Xóa bộ lọc</button>}</div>}</AsyncState>
    </section>
    </div>
    <ShopFooter />
  </div>;
}

export function ShopPage() {
  const { shopId = '' } = useParams();
  return <ShopCatalog key={shopId} shopId={shopId} />;
}
