import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';
import { getProductReviews, setReviewHelpful } from '@/lib/endpoints';
import { compactCount } from '@/lib/format';
import type { Review, ReviewMedia, ReviewQuery, ReviewSummary } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Stars } from './ProductStars';

export type ReviewFilter = 'all' | '5' | '4' | '3' | '2' | '1' | 'text' | 'media';
const PAGE_SIZE = 10;

export function filterQuery(f: ReviewFilter): ReviewQuery {
  if (f === 'text') return { withText: true };
  if (f === 'media') return { withMedia: true };
  if (f === 'all') return {};
  return { rating: Number(f) };
}

/** Chips with counts, Shopee-style: All, 5 Star ... 1 Star, With comments, With media. */
export function filterChips(s: ReviewSummary): { key: ReviewFilter; label: string }[] {
  const stars = (['5', '4', '3', '2', '1'] as const).map((k) => ({ key: k as ReviewFilter, label: `${k} sao (${compactCount(s.distribution[k])})` }));
  return [{ key: 'all', label: 'Tất cả' }, ...stars, { key: 'text', label: `Có bình luận (${compactCount(s.withText)})` }, { key: 'media', label: `Có hình ảnh (${compactCount(s.withMedia)})` }];
}

/** "2026-10-12 14:30" in local time. */
export function reviewDate(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function ReviewMediaStrip({ media, label }: { media: ReviewMedia[]; label: string }) {
  const [open, setOpen] = useState<ReviewMedia | null>(null);
  if (media.length === 0) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
        {media.map((m, i) => (
          <button key={m.uri} type="button" className="size-20 cursor-zoom-in overflow-hidden rounded-md border border-line-soft bg-surface" aria-label={`Mở ảnh ${i + 1}`} onClick={() => setOpen(m)}>
            <img src={m.url} alt="" className="size-full object-cover" loading="lazy" />
          </button>
        ))}
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="font-sans sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Ảnh đánh giá</DialogTitle>
            <DialogDescription className="sr-only">Ảnh đánh giá phóng to</DialogDescription>
          </DialogHeader>
          {open ? <img src={open.url} alt="Ảnh đánh giá" className="max-h-[70vh] w-full rounded-md object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SubRatings({ r }: { r: Review }) {
  const parts = [
    ['Chất lượng sản phẩm', r.productQuality],
    ['Dịch vụ của người bán', r.sellerService],
    ['Tốc độ giao hàng', r.deliverySpeed],
  ].filter((p): p is [string, number] => p[1] != null);
  if (!parts.length) return null;
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {parts.map(([k, v]) => (
        <div key={k} className="flex gap-1">
          <dt>{k}:</dt>
          <dd className="font-medium text-ink">{v}/5</dd>
        </div>
      ))}
    </dl>
  );
}

export function SellerResponse({ reply }: { reply: NonNullable<Review['sellerReply']> }) {
  return (
    <div className="rounded-md bg-surface px-3 py-2 text-sm" aria-label="Phản hồi của người bán">
      <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
        <MessageSquareText className="size-3.5" aria-hidden /> Phản hồi của người bán
      </span>
      <p className="mt-1 whitespace-pre-line text-muted-foreground">{reply.text}</p>
    </div>
  );
}

function ReviewItem({ r, onHelpful }: { r: Review; onHelpful: (r: Review) => void }) {
  return (
    <li className="flex gap-3 py-4" aria-label={`Đánh giá của ${r.author}`}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-semibold uppercase text-muted-foreground" aria-hidden>
        {r.author.charAt(0)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-sm font-semibold">
          {r.author}
          {r.isMine ? <span className="ml-2 rounded bg-buyer-soft px-1.5 py-0.5 text-[10px] font-semibold text-buyer-ink">Đánh giá của bạn</span> : null}
        </span>
        <Stars value={r.rating} />
        <span className="text-xs text-muted-foreground">
          {reviewDate(r.createdAt)} | Phân loại: {r.variant}
          {r.edited ? ' | Đã sửa' : ''}
        </span>
        <SubRatings r={r} />
        {r.text ? <p className="whitespace-pre-line text-sm text-ink">{r.text}</p> : null}
        <ReviewMediaStrip media={r.media} label={`Ảnh trong đánh giá của ${r.author}`} />
        {r.sellerReply ? <SellerResponse reply={r.sellerReply} /> : null}
        {!r.isMine ? (
          <button
            type="button"
            aria-pressed={r.votedHelpful}
            onClick={() => onHelpful(r)}
            className={cn('flex w-fit cursor-pointer items-center gap-1.5 text-xs', r.votedHelpful ? 'font-semibold text-buyer-ink' : 'text-muted-foreground hover:text-ink')}
          >
            <ThumbsUp className={cn('size-3.5', r.votedHelpful && 'fill-current')} aria-hidden /> Hữu ích{r.helpfulCount ? ` (${r.helpfulCount})` : ''}
          </button>
        ) : r.helpfulCount ? (
          <span className="text-xs text-muted-foreground">{r.helpfulCount} người thấy hữu ích</span>
        ) : null}
      </div>
    </li>
  );
}

function SummaryBlock({ s }: { s: ReviewSummary }) {
  return (
    <div className="flex flex-wrap items-center gap-8 rounded-card bg-surface px-6 py-5">
      <div className="flex flex-col items-start">
        <span className="text-4xl font-bold" data-testid="review-average">
          {s.average != null ? s.average.toFixed(1) : '–'}
          <span className="text-lg text-muted-foreground"> trên 5</span>
        </span>
        <Stars value={s.average ?? 0} className="mt-1" />
        <span className="mt-1 text-xs text-muted-foreground">{compactCount(s.total)} đánh giá</span>
      </div>
      <ul className="flex min-w-[220px] flex-1 flex-col gap-1.5" aria-label="Phân bố đánh giá">
        {(['5', '4', '3', '2', '1'] as const).map((k) => (
          <li key={k} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-6">{k}★</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white">
              <span className="block h-full rounded-full bg-star" style={{ width: `${s.total ? (s.distribution[k] / s.total) * 100 : 0}%` }} />
            </span>
            <span className="w-10 text-right">{compactCount(s.distribution[k])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ratings & reviews of one product, read from GET /demo/catalog/{shopId}/{productId}/reviews. */
export function ProductReviews({ shopId, productId }: { shopId: string; productId: string }) {
  const { buyer } = useAuth();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [items, setItems] = useState<Review[]>([]);
  const [next, setNext] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(undefined);
    getProductReviews(shopId, productId, { ...filterQuery(filter), pageSize: PAGE_SIZE }, buyer)
      .then((page) => {
        if (!live) return;
        setSummary(page.summary);
        setItems(page.items);
        setNext(page.nextPageToken);
      })
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [shopId, productId, filter, buyer, attempt]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const page = await getProductReviews(shopId, productId, { ...filterQuery(filter), pageSize: PAGE_SIZE, pageToken: next }, buyer);
      setItems((prev) => [...prev, ...page.items]);
      setNext(page.nextPageToken);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const onHelpful = async (r: Review) => {
    if (!buyer) {
      toast.info('Đăng nhập tài khoản người mua để bình chọn');
      return;
    }
    try {
      const res = await setReviewHelpful(buyer, r.id, !r.votedHelpful);
      setItems((prev) => prev.map((x) => (x.id === r.id ? { ...x, helpfulCount: res.helpfulCount, votedHelpful: res.votedHelpful } : x)));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const photos = items.flatMap((r) => r.media);
  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-5">
      <h2 id="reviews" className="text-lg font-bold">
        Đánh giá & nhận xét
      </h2>
      {summary ? <SummaryBlock s={summary} /> : loading ? <Skeleton className="h-28 rounded-card" /> : null}
      {summary ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc đánh giá">
          {filterChips(summary).map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn('h-8 cursor-pointer rounded-full border px-3.5 text-sm', filter === f.key ? 'border-buyer bg-buyer-soft font-semibold text-buyer-ink' : 'border-line bg-white text-ink hover:bg-surface-2')}
            >
              {f.label}
            </button>
          ))}
        </div>
      ) : null}
      {filter === 'media' && photos.length ? <ReviewMediaStrip media={photos} label="Ảnh đánh giá" /> : null}
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>
            <p>Không tải được đánh giá: {error}</p>
            <Button variant="outline" size="sm" className="mt-1" onClick={() => setAttempt((n) => n + 1)}>
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {!error && !loading && items.length === 0 ? (
        <p className="rounded-card border border-dashed border-line py-10 text-center text-sm text-muted-foreground">
          {summary?.total ? 'Không có đánh giá phù hợp với bộ lọc.' : 'Chưa có đánh giá.'}
          {!summary?.total && !buyer ? (
            <>
              {' '}
              <Link to="/login" className="underline">
                Đăng nhập
              </Link>{' '}
              để đánh giá sản phẩm bạn đã mua.
            </>
          ) : null}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-line-soft" aria-label="Đánh giá">
        {items.map((r) => (
          <ReviewItem key={r.id} r={r} onHelpful={(x) => void onHelpful(x)} />
        ))}
      </ul>
      {loading && items.length > 0 ? <Skeleton className="h-16 rounded-card" /> : null}
      {next && !loading ? (
        <Button variant="outline" className="self-center" onClick={() => void loadMore()}>
          Xem thêm đánh giá
        </Button>
      ) : null}
    </section>
  );
}
