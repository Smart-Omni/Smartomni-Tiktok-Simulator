import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Star, Store } from 'lucide-react';
import { toast } from 'sonner';
import { ReviewMediaStrip, reviewDate, SellerResponse } from '@/components/shop/ProductReviews';
import { Stars } from '@/components/shop/ProductStars';
import { RateDialog } from '@/components/shop/RateDialog';
import { ShopFooter } from '@/components/shop/ShopFooter';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import { getMyReviews, getPendingReviews } from '@/lib/endpoints';
import { productPath } from '@/lib/links';
import type { DemoSession, PendingReviewOrder, Review } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

type Tab = 'to-rate' | 'mine';
type Dialog = { mode: 'create'; order: PendingReviewOrder } | { mode: 'edit'; review: Review; shopId: string } | null;

const day = (iso: string) => reviewDate(iso).slice(0, 10);

function Reviews({ buyer }: { buyer: DemoSession }) {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'mine' ? 'mine' : 'to-rate';
  const data = useAsync(async () => {
    const [pending, mine] = await Promise.all([getPendingReviews(buyer), getMyReviews(buyer)]);
    return { pending: pending.items, mine: mine.items };
  }, [buyer.sessionToken]);
  const [dialog, setDialog] = useState<Dialog>(null);

  if (data.loading && !data.data) return <Skeleton className="h-60 rounded-card" role="status" aria-label="Loading reviews" />;
  if (data.error && !data.data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          <p>Could not load your reviews: {data.error.message}</p>
          <Button variant="outline" size="sm" className="mt-1" onClick={data.reload}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  const pending = data.data?.pending ?? [];
  const mine = data.data?.mine ?? [];

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">My reviews</h1>
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'mine' ? { tab: 'mine' } : {}, { replace: true })}>
        <TabsList aria-label="Reviews" className="mb-4">
          <TabsTrigger value="to-rate">To rate ({pending.reduce((n, o) => n + o.items.length, 0)})</TabsTrigger>
          <TabsTrigger value="mine">My reviews ({mine.length})</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'to-rate' ? (
        pending.length === 0 ? (
          <p className="rounded-card border border-dashed border-line py-14 text-center text-muted-foreground">
            Nothing to rate. Completed orders show up here for 30 days. <Link to="/account/orders" className="underline">See your orders</Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {pending.map((o) => (
              <li key={`${o.shop.id}:${o.orderId}`} className="rounded-card bg-white p-5 shadow-xs ring-1 ring-line-soft" aria-label={`Order ${o.orderId} to rate`}>
                <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft pb-3 text-sm">
                  <Store className="size-4" aria-hidden />
                  <span className="font-semibold">{o.shop.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">#{o.orderId}</span>
                  <span className="ml-auto text-xs text-muted-foreground">Rate before {day(o.rateBefore)}</span>
                </header>
                <ul className="divide-y divide-line-soft">
                  {o.items.map((i) => (
                    <li key={i.skuId} className="flex flex-col py-3 text-sm">
                      <span className="font-medium">{i.productName}</span>
                      <span className="text-xs text-muted-foreground">Variation: {i.variant}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end">
                  <Button size="sm" className="!rounded-lg !bg-[#171717] px-4 text-white hover:!bg-[#333333]" onClick={() => setDialog({ mode: 'create', order: o })}>
                    <Star className="size-4" aria-hidden /> Rate
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : mine.length === 0 ? (
        <p className="rounded-card border border-dashed border-line py-14 text-center text-muted-foreground">You have not written a review yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 rounded-card bg-white p-5 shadow-xs ring-1 ring-line-soft" aria-label={`Review of ${r.productTitle}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Link to={productPath({ id: r.productId, shop: { id: r.shopId } })} className="font-semibold hover:underline">
                  {r.productTitle}
                </Link>
                <span className="text-xs text-muted-foreground">Variation: {r.variant}</span>
                {r.canEdit ? (
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => setDialog({ mode: 'edit', review: r, shopId: r.shopId })}>
                    Edit
                  </Button>
                ) : null}
              </div>
              <Stars value={r.rating} />
              <span className="text-xs text-muted-foreground">
                {reviewDate(r.createdAt)}
                {r.anonymous ? ' | Anonymous' : ''}
                {r.edited ? ' | Edited' : ''}
                {r.helpfulCount ? ` | ${r.helpfulCount} found this helpful` : ''}
              </span>
              {r.text ? <p className="whitespace-pre-line text-sm">{r.text}</p> : null}
              <ReviewMediaStrip media={r.media} label={`Photos of your review of ${r.productTitle}`} />
              {r.sellerReply ? <SellerResponse reply={r.sellerReply} /> : null}
            </li>
          ))}
        </ul>
      )}

      {dialog?.mode === 'create' ? (
        <RateDialog
          mode="create"
          buyer={buyer}
          order={dialog.order}
          onClose={() => setDialog(null)}
          onDone={(created) => {
            toast.success(created.length > 1 ? 'Thanks! Your reviews were posted.' : 'Thanks! Your review was posted.');
            setDialog(null);
            data.reload();
          }}
        />
      ) : null}
      {dialog?.mode === 'edit' ? (
        <RateDialog
          mode="edit"
          buyer={buyer}
          review={dialog.review}
          shopId={dialog.shopId}
          onClose={() => setDialog(null)}
          onDone={() => {
            toast.success('Review updated');
            setDialog(null);
            data.reload();
          }}
        />
      ) : null}
    </div>
  );
}

export function MyReviewsPage() {
  const { buyer } = useAuth();
  // the route is guarded by RequireRole BUYER
  return buyer ? (
    <div className="buyer-transaction-page">
      <nav className="transaction-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span>/</span>
        <span aria-current="page">My reviews</span>
      </nav>
      <div className="transaction-content">
        <Reviews key={buyer.sessionToken} buyer={buyer} />
      </div>
      <ShopFooter />
    </div>
  ) : null;
}
