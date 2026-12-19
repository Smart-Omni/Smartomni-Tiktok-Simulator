import { ShopFooter } from '@/components/shop/ShopFooter';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Package, MessageCircle, RotateCcw, Store, Sparkles, ArrowRight } from 'lucide-react';
import { CategoryRow } from '@/components/shop/CategoryRow';
import { ProductCard, ProductCardSkeleton, ProductImage } from '@/components/shop/ProductCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { productPath } from '@/lib/links';
import { shopPrice } from '@/lib/format';
import { listMarketplaceProducts } from '@/lib/endpoints';
import { useAsync, type AsyncResult } from '@/lib/useAsync';
import { useHorizontalScroll } from '@/lib/useHorizontalScroll';
import { categoryBySlug, enrichProduct, normalizeTitle, type EnrichedProduct } from '@/mocks';

const GRID = 'grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 lg:grid-cols-5';

/** Discounted products that are not poorly rated (4★+ or not rated yet), biggest discount first. */
export const deals = (items: EnrichedProduct[]) => items.filter((p) => (p.rating == null || p.rating >= 4) && p.discountPct > 0).sort((a, b) => b.discountPct - a.discountPct);
export const bestSellers = (items: EnrichedProduct[]) => [...items].sort((a, b) => b.sold - a.sold);
/** Client-side search (the API has none): case- and diacritic-insensitive match on the title. */
export const search = (items: EnrichedProduct[], q: string) => {
  const term = normalizeTitle(q);
  return items.filter((p) => normalizeTitle(p.title).includes(term));
};

function Catalog({ items, q, category }: { items: EnrichedProduct[]; q: string; category: string | null }) {
  const [sort, setSort] = useState('recommended');
  const [page, setPage] = useState(1);
  const [columns, setColumns] = useState<4 | 6>(4);
  const pageSize = columns === 6 ? 18 : 16;
  const cat = categoryBySlug(category);
  const matching = cat ? items.filter((p) => p.category === cat.slug) : items;
  const found = q ? search(matching, q) : matching;
  const sorted = [...found].sort((a, b) => sort === 'price-low' ? a.minPriceVnd - b.minPriceVnd : sort === 'price-high' ? b.minPriceVnd - a.minPriceVnd : sort === 'discount' ? b.discountPct - a.discountPct : b.sold - a.sold);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, pages);
  const firstPage = Math.max(1, Math.min(currentPage - 1, pages - 2));
  const pageNumbers = Array.from({ length: Math.min(3, pages) }, (_, i) => firstPage + i);
  const start = (currentPage - 1) * pageSize;
  const visible = sorted.slice(start, start + pageSize);
  return <section id="catalog" aria-label="Sản phẩm" className="buyer-catalog">
    <div className="buyer-catalog-toolbar">
      <div className="buyer-catalog-view"><div className="buyer-layout-toggle" role="group" aria-label="Cách hiển thị sản phẩm">{([4, 6] as const).map((count) => <button key={count} type="button" aria-label={`${count} sản phẩm mỗi hàng`} title={`${count} sản phẩm mỗi hàng`} aria-pressed={columns === count} onClick={() => { setColumns(count); setPage(1); }}><span className={`buyer-layout-icon buyer-layout-icon-${count}`} aria-hidden="true">{Array.from({ length: count }, (_, i) => <i key={i} />)}</span></button>)}</div><span role="status">{found.length ? `${start + 1}–${Math.min(start + pageSize, found.length)} trong ${found.length} sản phẩm` : '0 products'}</span></div>
      <label>Sắp xếp<select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sắp xếp sản phẩm">
        <option value="recommended">Đề xuất</option><option value="price-low">Giá: thấp đến cao</option><option value="price-high">Giá: cao đến thấp</option><option value="discount">Giảm giá nhiều nhất</option>
      </select></label>
    </div>
    {visible.length ? <div className={`buyer-product-grid buyer-product-grid-${columns}`}>{visible.map((product) => <ProductCard key={productPath(product)} product={product} compact />)}</div> : <div className="buyer-catalog-empty"><p>{q ? `Không có sản phẩm phù hợp với “${q}”.` : 'Danh mục này chưa có sản phẩm.'}</p><Link to="/">{q ? 'Xóa tìm kiếm' : 'Về tất cả sản phẩm'}</Link></div>}
    {pages > 1 && <nav className="buyer-pagination" aria-label="Trang sản phẩm">
      <button type="button" aria-label="Trang trước" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
      {pageNumbers.map((number) => <button key={number} type="button" aria-label={`Trang ${number}`} aria-current={currentPage === number ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>)}
      <button type="button" aria-label="Trang sau" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
    </nav>}
  </section>;
}

const actions = [
  { label: 'Đơn hàng', description: 'Theo dõi đơn hàng', icon: Package, to: '/account/orders' },
  { label: 'Tin nhắn', description: 'Chat với các shop', icon: MessageCircle, to: '/account/messages' },
  { label: 'Trả hàng', description: 'Yêu cầu & hoàn tiền', icon: RotateCcw, to: '/account/orders' },
  { label: 'Seller Center', description: 'Quản lý shop của bạn', icon: Store, to: '/seller-center' },
];
function HomeNavigation() {
  return <section className="buyer-home-section" aria-label="Thao tác nhanh">
    <div className="buyer-actions-row">{actions.map(({ label, description, icon: Icon, to }) => <Link key={label} to={to} className="buyer-action-tile" aria-label={label}>
      <span className="buyer-action-icon"><Icon size={21} strokeWidth={1.7} aria-hidden="true" /></span>
      <span className="buyer-action-copy"><span className="buyer-tile-label">{label}</span><span className="buyer-action-description">{description}</span></span>
      <ArrowRight className="buyer-action-arrow" size={16} aria-hidden="true" />
    </Link>)}</div>
  </section>;
}
function FlashSaleBanner({ items }: { items: EnrichedProduct[] }) {
  const featured = deals(items);
  const { ref, edges, update, page } = useHorizontalScroll<HTMLDivElement>([items]);
  const maxDiscount = featured[0]?.discountPct;
  return <div className="buyer-sale-area"><section className="buyer-flash-banner" aria-label="Flash sale">
    <div className="buyer-flash-intro">
      <span className="buyer-flash-kicker"><Sparkles size={13} /> ƯU ĐÃI CHỌN LỌC</span>
      <h2>Flash<span>Sale.</span></h2>
      {maxDiscount ? <div className="buyer-flash-offer">GIẢM ĐẾN <strong>{maxDiscount}%</strong></div> : null}
      <a href="#catalog">Xem ưu đãi <ArrowRight size={16} /></a>
    </div>
  </section>
    {featured.length > 0 && <section className="buyer-sale-products" aria-label="Sản phẩm giảm giá"><div ref={ref} onScroll={update} className="buyer-flash-preview buyer-sale-track" id="sale-products-track">{featured.map((p) => <Link key={productPath(p)} to={productPath(p)}>
      <div className="buyer-flash-image"><ProductImage product={p} className="rounded-none" /><span>-{p.discountPct}%</span></div>
      <div className="buyer-flash-product-info"><strong>{p.title}</strong><div className="buyer-flash-prices"><b>{shopPrice(p.minPriceVnd)}</b><del>{shopPrice(p.originalPriceVnd)}</del></div></div>
    </Link>)}</div><div className="buyer-sale-navigation" aria-label="Điều hướng giảm giá"><button type="button" aria-label="Sản phẩm giảm giá trước" aria-controls="sale-products-track" disabled={edges.start} onClick={() => page(-1)}><ChevronLeft size={17} /></button><button type="button" aria-label="Sản phẩm giảm giá tiếp theo" aria-controls="sale-products-track" disabled={edges.end} onClick={() => page(1)}><ChevronRight size={17} /></button></div></section>}
  </div>;
}

export function HomePage() {
  const [params] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const category = categoryBySlug(params.get('category')) ? params.get('category') : null;
  // GET /demo/catalog is public, so guests and buyers see the same real catalog.
  const products = useAsync<EnrichedProduct[]>(() => listMarketplaceProducts().then((items) => items.map(enrichProduct)), []);

  return (
    <>
      <FlashSaleBanner items={products.data ?? []} />
      <HomeNavigation />
      <div className="buyer-products-area buyer-catalog-layout"><CategoryRow />
        <div className="buyer-catalog-results"><Products state={products} q={q} category={category} /></div>
      </div>
      <ShopFooter />
    </>
  );
}

function Products({ state, q, category }: { state: AsyncResult<EnrichedProduct[]>; q: string; category: string | null }) {
  if (state.loading && !state.data) {
    return (
      <section aria-label="Sản phẩm">
        <div className={GRID} role="status" aria-label="Đang tải sản phẩm">
          {Array.from({ length: 10 }, (_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      </section>
    );
  }
  if (state.error && !state.data) {
    return (
      <Alert variant="destructive" className="mt-6">
        <AlertDescription>
          <p>Không tải được sản phẩm: {state.error.message}</p>
          <Button variant="outline" size="sm" className="mt-1" onClick={state.reload}>
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return <Catalog key={`${q}:${category ?? ''}`} items={state.data ?? []} q={q} category={category} />;
}
