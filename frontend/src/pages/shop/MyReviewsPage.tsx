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

  if (data.loading && !data.data) return <Skeleton className="h-60 rounded-card" role="status" aria-label="Đang tải đánh giá" />;
  if (data.error && !data.data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          <p>Không tải được đánh giá của bạn: {data.error.message}</p>
          <Button variant="outline" size="sm" className="mt-1" onClick={data.reload}>
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  const pending = data.data?.pending ?? [];
  const mine = data.data?.mine ?? [];

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Đánh giá của tôi</h1>
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'mine' ? { tab: 'mine' } : {}, { replace: true })}>
        <TabsList aria-label="Đánh giá" className="mb-4">
          <TabsTrigger value="to-rate">Chờ đánh giá ({pending.reduce((n, o) => n + o.items.length, 0)})</TabsTrigger>
          <TabsTrigger value="mine">Đánh giá của tôi ({mine.length})</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'to-rate' ? (
        pending.length === 0 ? (
          <p className="rounded-card border border-dashed border-line py-14 text-center text-muted-foreground">
            Không có gì để đánh giá. Đơn hoàn thành sẽ hiện ở đây trong 30 ngày. <Link to="/account/orders" className="underline">Xem đơn hàng của bạn</Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {pending.map((o) => (
              <li key={`${o.shop.id}:${o.orderId}`} className="rounded-card bg-white p-5 shadow-xs ring-1 ring-line-soft" aria-label={`Đơn hàng ${o.orderId} chờ đánh giá`}>
                <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft pb-3 text-sm">
                  <Store className="size-4" aria-hidden />
                  <span className="font-semibold">{o.shop.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">#{o.orderId}</span>
                  <span className="ml-auto text-xs text-muted-foreground">Đánh giá trước {day(o.rateBefore)}</span>
                </header>
                <ul className="divide-y divide-line-soft">
                  {o.items.map((i) => (
                    <li key={i.skuId} className="flex flex-col py-3 text-sm">
                      <span className="font-medium">{i.productName}</span>
                      <span className="text-xs text-muted-foreground">Phân loại: {i.variant}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end">
                  <Button size="sm" className="!rounded-lg !bg-[#171717] px-4 text-white hover:!bg-[#333333]" onClick={() => setDialog({ mode: 'create', order: o })}>
                    <Star className="size-4" aria-hidden /> Đánh giá
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : mine.length === 0 ? (
        <p className="rounded-card border border-dashed border-line py-14 text-center text-muted-foreground">Bạn chưa viết đánh giá nào.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {mine.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 rounded-card bg-white p-5 shadow-xs ring-1 ring-line-soft" aria-label={`Đánh giá về ${r.productTitle}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Link to={productPath({ id: r.productId, shop: { id: r.shopId } })} className="font-semibold hover:underline">
                  {r.productTitle}
                </Link>
                <span className="text-xs text-muted-foreground">Phân loại: {r.variant}</span>
                {r.canEdit ? (
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => setDialog({ mode: 'edit', review: r, shopId: r.shopId })}>
                    Sửa
                  </Button>
                ) : null}
              </div>
              <Stars value={r.rating} />
              <span className="text-xs text-muted-foreground">
                {reviewDate(r.createdAt)}
                {r.anonymous ? ' | Ẩn danh' : ''}
                {r.edited ? ' | Đã sửa' : ''}
                {r.helpfulCount ? ` | ${r.helpfulCount} người thấy hữu ích` : ''}
              </span>
              {r.text ? <p className="whitespace-pre-line text-sm">{r.text}</p> : null}
              <ReviewMediaStrip media={r.media} label={`Ảnh trong đánh giá của bạn về ${r.productTitle}`} />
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
            toast.success(created.length > 1 ? 'Cảm ơn bạn! Các đánh giá đã được đăng.' : 'Cảm ơn bạn! Đánh giá đã được đăng.');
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
            toast.success('Đã cập nhật đánh giá');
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
      <nav className="transaction-breadcrumb" aria-label="Đường dẫn trang">
        <Link to="/">Trang chủ</Link>
        <span>/</span>
        <span aria-current="page">Đánh giá của tôi</span>
      </nav>
      <div className="transaction-content">
        <Reviews key={buyer.sessionToken} buyer={buyer} />
      </div>
      <ShopFooter />
    </div>
  ) : null;
}
