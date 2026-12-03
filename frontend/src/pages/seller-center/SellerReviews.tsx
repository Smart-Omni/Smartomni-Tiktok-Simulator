import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText, RefreshCw, Star } from 'lucide-react';
import { toast } from 'sonner';
import { ReviewMediaStrip, reviewDate } from '@/components/shop/ProductReviews';
import { Stars } from '@/components/shop/ProductStars';
import { SellerCard } from '@/components/seller/SellerUi';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/auth';
import { getShopReviews, replyToReview } from '@/lib/endpoints';
import { productPath } from '@/lib/links';
import type { DemoSession, Review, ReviewQuery, ShopReviewPage } from '@/lib/types';
import { cn } from '@/lib/utils';

export const MAX_REPLY_TEXT = 500;
const PAGE_SIZE = 20;
type Status = 'all' | 'to-reply' | 'replied';
interface Filters {
  rating: number | null;
  status: Status;
  withMedia: boolean;
}

export function shopReviewQuery(f: Filters): ReviewQuery {
  return {
    ...(f.rating ? { rating: f.rating } : {}),
    ...(f.withMedia ? { withMedia: true } : {}),
    ...(f.status === 'to-reply' ? { replied: false } : f.status === 'replied' ? { replied: true } : {}),
    pageSize: PAGE_SIZE,
  };
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn('h-8 cursor-pointer rounded-full border px-3.5 text-sm', pressed ? 'border-ink bg-ink font-semibold text-white' : 'border-line bg-white text-ink hover:bg-surface-2')}
    >
      {children}
    </button>
  );
}

function ReplyBox({ seller, review, onSaved, onCancel }: { seller: DemoSession; review: Review; onSaved: (r: Review) => void; onCancel?: () => void }) {
  const [text, setText] = useState(review.sellerReply?.text ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await replyToReview(seller, review.id, text.trim());
      toast.success(review.sellerReply ? 'Reply updated' : 'Reply posted');
      onSaved(r.review);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Textarea
        aria-label={`Reply to ${review.author}`}
        value={text}
        maxLength={MAX_REPLY_TEXT}
        rows={2}
        placeholder="Thank the buyer or answer their concern"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-muted-foreground">
          {text.length}/{MAX_REPLY_TEXT}
        </span>
        {onCancel ? (
          <Button variant="outline" size="sm" className="ml-auto" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button size="sm" className={cn(!onCancel && 'ml-auto')} disabled={busy || !text.trim()} onClick={() => void save()}>
          {review.sellerReply ? 'Save reply' : 'Reply'}
        </Button>
      </div>
    </div>
  );
}

function ReviewRow({ seller, r, onChange }: { seller: DemoSession; r: Review; onChange: (r: Review) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="flex flex-col gap-2 py-4" aria-label={`Review by ${r.author} of ${r.productTitle}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Link to={productPath({ id: r.productId, shop: { id: r.shopId } })} className="font-semibold hover:underline">
          {r.productTitle}
        </Link>
        <span className="text-xs text-muted-foreground">Variation: {r.variant}</span>
        <span className={cn('ml-auto rounded px-2 py-0.5 text-[11px] font-semibold', r.sellerReply ? 'bg-surface text-muted-foreground' : 'bg-amber-100 text-amber-800')}>
          {r.sellerReply ? 'Replied' : 'To reply'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Stars value={r.rating} />
        <span>
          {r.author} | {reviewDate(r.createdAt)}
          {r.orderId ? ` | Order #${r.orderId}` : ''}
          {r.edited ? ' | Edited' : ''}
        </span>
      </div>
      {r.text ? <p className="whitespace-pre-line text-sm">{r.text}</p> : <p className="text-sm italic text-muted-foreground">No comment</p>}
      <ReviewMediaStrip media={r.media} label={`Photos of the review by ${r.author}`} />
      {r.sellerReply && !editing ? (
        <div className="rounded-md bg-surface px-3 py-2 text-sm" aria-label="Your reply">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <MessageSquareText className="size-3.5" aria-hidden /> Your reply
            {r.sellerReply.repliedAt ? <span className="font-normal text-muted-foreground">{reviewDate(r.sellerReply.repliedAt)}</span> : null}
            <Button variant="link" size="sm" className="ml-auto h-auto p-0 text-xs" onClick={() => setEditing(true)}>
              Edit reply
            </Button>
          </span>
          <p className="mt-1 whitespace-pre-line text-muted-foreground">{r.sellerReply.text}</p>
        </div>
      ) : (
        <ReplyBox
          seller={seller}
          review={r}
          onCancel={editing ? () => setEditing(false) : undefined}
          onSaved={(x) => {
            setEditing(false);
            onChange(x);
          }}
        />
      )}
    </li>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col rounded-card bg-surface px-4 py-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-bold">{value}</span>
    </div>
  );
}

function Reviews({ seller }: { seller: DemoSession }) {
  const [filters, setFilters] = useState<Filters>({ rating: null, status: 'all', withMedia: false });
  const [page, setPage] = useState<ShopReviewPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(undefined);
    getShopReviews(seller, shopReviewQuery(filters))
      .then((p) => live && setPage(p))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [seller, filters, attempt]);

  const loadMore = async () => {
    if (!page) return;
    setLoading(true);
    try {
      const more = await getShopReviews(seller, { ...shopReviewQuery(filters), pageToken: page.nextPageToken });
      setPage({ ...more, items: [...page.items, ...more.items] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const s = page?.summary;
  const replyRate = s && s.total ? `${Math.round(((s.total - s.toReply) / s.total) * 100)}%` : '–';

  return (
    <SellerCard label="Product reviews">
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Review statistics" role="group">
        <Stat label="Shop rating" value={s?.average != null ? `${s.average.toFixed(1)} / 5` : '–'} />
        <Stat label="Total reviews" value={s ? String(s.total) : '–'} />
        <Stat label="To reply" value={s ? String(s.toReply) : '–'} />
        <Stat label="Reply rate" value={replyRate} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter reviews">
        <Chip pressed={filters.rating === null} onClick={() => set({ rating: null })}>
          All stars
        </Chip>
        {[5, 4, 3, 2, 1].map((n) => (
          <Chip key={n} pressed={filters.rating === n} onClick={() => set({ rating: n })}>
            {n} <Star className="inline size-3.5 -translate-y-px" aria-label="star" />
            {s ? ` (${s.distribution[String(n) as '5']})` : ''}
          </Chip>
        ))}
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2" role="group" aria-label="Reply status">
        {(
          [
            ['all', 'All'],
            ['to-reply', 'To reply'],
            ['replied', 'Replied'],
          ] as const
        ).map(([k, label]) => (
          <Chip key={k} pressed={filters.status === k} onClick={() => set({ status: k })}>
            {label}
          </Chip>
        ))}
        <label className="ml-2 flex items-center gap-2 text-sm">
          <Checkbox checked={filters.withMedia} onCheckedChange={(v) => set({ withMedia: v === true })} aria-label="With media only" />
          With media
        </label>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => setAttempt((n) => n + 1)}>
          <RefreshCw size={14} /> Refresh
        </Button>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>
            <p>Could not load reviews: {error}</p>
            <Button variant="outline" size="sm" className="mt-1" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {loading && !page ? <Skeleton className="h-40 rounded-card" role="status" aria-label="Loading reviews" /> : null}
      {page && !error && page.items.length === 0 && !loading ? (
        <p className="rounded-card border border-dashed border-line py-10 text-center text-sm text-muted-foreground">
          {s?.total ? 'No reviews match these filters.' : 'No reviews for this shop yet.'}
        </p>
      ) : null}
      {page ? (
        <ul className="flex flex-col divide-y divide-line-soft" aria-label="Reviews">
          {page.items.map((r) => (
            <ReviewRow
              key={r.id}
              seller={seller}
              r={r}
              onChange={(x) =>
                setPage((p) =>
                  p ? { ...p, items: p.items.map((i) => (i.id === x.id ? x : i)), summary: { ...p.summary, toReply: p.summary.toReply - (r.sellerReply ? 0 : 1) } } : p,
                )
              }
            />
          ))}
        </ul>
      ) : null}
      {page?.nextPageToken && !loading ? (
        <Button variant="outline" className="mt-3 self-center" onClick={() => void loadMore()}>
          Load more reviews
        </Button>
      ) : null}
    </SellerCard>
  );
}

export function SellerReviews() {
  const { seller } = useAuth();
  return seller ? <Reviews key={`${seller.shopId}:${seller.sessionToken}`} seller={seller} /> : null;
}
