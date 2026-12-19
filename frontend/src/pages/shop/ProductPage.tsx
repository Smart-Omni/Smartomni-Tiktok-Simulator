import { ProductPurchase } from '@/components/shop/ProductPurchase';
import { ProductReviews } from '@/components/shop/ProductReviews';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { ProductImage } from '@/components/shop/ProductCard';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { getMarketplaceProduct, listMarketplaceProducts } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import { productPath, shopPath } from '@/lib/links';
import type { ShopRef } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';
import { defaultMockShop, enrichProduct, mockCatalog, normalizeTitle, type EnrichedProduct } from '@/mocks';



function Breadcrumb({ shop, title }: { shop?: ShopRef; title: string }) {
  return (
    <nav aria-label="Đường dẫn trang" className="detail-breadcrumb">
      <Link to="/" className="hover:text-ink">
        Trang chủ
      </Link>
      {shop?.name ? (
        <>
          <ChevronRight className="size-3.5 shrink-0" aria-hidden />
          {shop.id ? <Link to={shopPath(shop.id)} state={{ shopName: shop.name }} className="truncate hover:text-ink">{shop.name}</Link> : <span className="truncate">{shop.name}</span>}
        </>
      ) : null}
      <ChevronRight className="size-3.5 shrink-0" aria-hidden />
      <span aria-current="page" className="truncate font-medium text-ink">
        {title}
      </span>
    </nav>
  );
}

function Gallery({ product }: { product: EnrichedProduct }) {
  // Use available product images, falling back to the primary image.
  const urls = product.images?.length ? product.images : [product.imageUrl];
  const real = urls.map((imageUrl) => ({ ...product, imageUrl }));
  const images = real;
  const [index, setIndex] = useState(0);
  return (
    <div className="detail-gallery">
      <ProductImage product={images[index]} className="rounded-xl" />
      <div className="flex gap-2" role="group" aria-label="Ảnh sản phẩm">
        {images.map((img, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Ảnh ${i + 1}`}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className="detail-thumbnail"
          >
            <ProductImage product={img} className="rounded-md" />
          </button>
        ))}
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]" role="status" aria-label="Đang tải sản phẩm">
      <Skeleton className="aspect-square rounded-card" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-4 rounded-card border border-dashed border-line p-10 text-center">{children}</div>;
}

type Detail =
  | { product: EnrichedProduct; shop?: ShopRef }
  /** A link without a shop (an old link, or a mock product): the real product page to go to, if any. */
  | { redirectTo: string | null };

/** Finds the marketplace product behind a link that has no shop: the same id, or the seeded product a mock stands for. */
async function resolveLegacy(id: string): Promise<string | null> {
  const list = await listMarketplaceProducts();
  const mock = mockCatalog.find((p) => p.id === id);
  if (mock) {
    const wantedTitle = mock.seedTitle ? normalizeTitle(mock.seedTitle) : null;
    const wantedShop = normalizeTitle(mock.seedShop ?? defaultMockShop);
    const sameTitle = wantedTitle ? list.filter((p) => normalizeTitle(p.title) === wantedTitle) : [];
    const hit = sameTitle.find((p) => p.shop && normalizeTitle(p.shop.name) === wantedShop) ?? sameTitle[0];
    return hit ? productPath(hit) : null;
  }
  const hit = list.find((p) => p.id === id);
  return hit ? productPath(hit) : null;
}

export function ProductPage() {
  const { shopId, id = '' } = useParams();
  const navigate = useNavigate();
  // Both catalog calls are public: guests view products, and only buying or chatting asks them to sign in.
  const detail = useAsync<Detail>(async () => {
    if (!shopId) return { redirectTo: await resolveLegacy(id) };
    const r = await getMarketplaceProduct(shopId, id);
    return { product: enrichProduct({ ...r.product, shop: r.shop }), shop: r.shop };
  }, [shopId, id]);

  const redirectTo = detail.data && 'redirectTo' in detail.data ? detail.data.redirectTo : null;
  useEffect(() => {
    if (redirectTo) navigate(redirectTo, { replace: true });
  }, [redirectTo, navigate]);

  if ((detail.loading && !detail.data) || redirectTo) return <PageSkeleton />;
  if (detail.data && 'redirectTo' in detail.data) {
    return (
      <Notice>
        <p className="text-muted-foreground">Sản phẩm này hiện không có sẵn.</p>
        <Button asChild variant="outline">
          <Link to="/">Về trang mua sắm</Link>
        </Button>
      </Notice>
    );
  }
  if (detail.error instanceof ApiError && detail.error.status === 404) {
    return (
      <Notice>
        <p className="text-muted-foreground">Sản phẩm này hiện không có sẵn.</p>
        <Button asChild variant="outline">
          <Link to="/">Về trang mua sắm</Link>
        </Button>
      </Notice>
    );
  }
  if (detail.error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          <p>Không tải được sản phẩm: {detail.error.message}</p>
          <Button variant="outline" size="sm" className="mt-1" onClick={detail.reload}>
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (!detail.data) return <PageSkeleton />;

  const { product, shop } = detail.data;
  return (
    <div className="product-detail">
      <Breadcrumb shop={shop} title={product.title} />
      <div className="detail-main">
        <Gallery key={product.id} product={product} />
        <aside><ProductPurchase key={product.id} product={product} shop={shop} /></aside>
      </div>
      <DetailInformation key={product.id} product={product} shopId={shop?.id ?? product.shop?.id} />
      <ShopFooter />
    </div>
  );
}

function DetailInformation({ product, shopId }: { product: EnrichedProduct; shopId?: string }) {
  const [tab, setTab] = useState<'info' | 'reviews'>('info');
  return <section className="detail-information">
    <div role="tablist" aria-label="Thông tin sản phẩm" className="detail-tabs" onKeyDown={(event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 'info' : event.key === 'End' ? 'reviews' : tab === 'info' ? 'reviews' : 'info';
      setTab(next);
      event.currentTarget.querySelector<HTMLButtonElement>(`#detail-${next}-tab`)?.focus();
    }}>
      <button id="detail-info-tab" type="button" role="tab" tabIndex={tab === 'info' ? 0 : -1} aria-selected={tab === 'info'} aria-controls="detail-info-panel" onClick={() => setTab('info')}>Thông tin sản phẩm</button>
      <button id="detail-reviews-tab" type="button" role="tab" tabIndex={tab === 'reviews' ? 0 : -1} aria-selected={tab === 'reviews'} aria-controls="detail-reviews-panel" onClick={() => setTab('reviews')}>Đánh giá & nhận xét</button>
    </div>
    {tab === 'info' ? <div id="detail-info-panel" role="tabpanel" aria-labelledby="detail-info-tab" className="detail-tab-panel">
      <h2>Chi tiết sản phẩm</h2><p>{product.description || 'Chưa có mô tả sản phẩm.'}</p>
      <dl><div><dt>Phân loại</dt><dd>{product.skus.length}</dd></div><div><dt>Khoảng giá</dt><dd>{shopPrice(product.minPriceVnd)}{product.maxPriceVnd !== product.minPriceVnd ? ` – ${shopPrice(product.maxPriceVnd)}` : ''}</dd></div></dl>
    </div> : <div id="detail-reviews-panel" role="tabpanel" aria-labelledby="detail-reviews-tab" className="detail-tab-panel">{shopId ? <ProductReviews shopId={shopId} productId={product.id} /> : <p>Chưa có đánh giá.</p>}</div>}
  </section>;
}
