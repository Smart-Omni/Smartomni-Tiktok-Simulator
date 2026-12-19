import { ShopFooter } from '@/components/shop/ShopFooter';
import { BuyerAftersaleRequests, isFullyRefunded, isReturnInProgress } from '@/components/shop/BuyerAftersaleRequests';
import { useId, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PackageSearch, Store, Truck, RotateCcw, CreditCard, Package, ChevronDown, ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
import { QuantityStepper } from '@/components/shop/QuantityStepper';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import { cancelOrder, confirmReceipt, getFulfillment, getMyReviews, getPendingReviews, inShop, listAftersale, listBuyerOrders, payOrder, requestCancellation, requestReturn } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import { cancelReasonLabel, labelOf, reasonText, trackingText } from '@/lib/labels';
import type { Aftersale, AftersaleList, DemoSession, Order, OrderStatus, PendingReviewOrder, ReturnRequest } from '@/lib/types';
import { RateDialog } from '@/components/shop/RateDialog';
import { useAsync } from '@/lib/useAsync';
import { cn } from '@/lib/utils';

const POLL_MS = 10_000;

/** The session pointed at the shop that sold `order`: shop-scoped calls (pay, cancel, tracking, returns) use it. */
const inOrderShop = (buyer: DemoSession, order: Order | undefined): DemoSession => inShop(buyer, order?.shopId ?? order?.shop?.id ?? buyer.shopId);

/** Aftersale requests of every shop the buyer ordered from, as one list. */
type BuyerAftersaleList = Omit<AftersaleList, 'items'> & { items: (Aftersale & { shopId: string })[]; unavailableShopIds: string[] };
async function listAftersaleOfShops(buyer: DemoSession, orders: Order[]): Promise<BuyerAftersaleList> {
  const shopIds = [...new Set(orders.map((o) => o.shopId ?? o.shop?.id ?? buyer.shopId))];
  const results = await Promise.all(shopIds.map(async (id) => ({ shopId: id, data: await listAftersale(inShop(buyer, id)).catch(() => null) })));
  const lists = results.flatMap((r) => r.data ? [{ ...r.data, items: r.data.items.map((item) => ({ ...item, shopId: r.shopId })) }] : []);
  return { items: lists.flatMap((l) => l.items), requestReasons: lists[0]?.requestReasons ?? [], rejectReasons: lists[0]?.rejectReasons ?? [], unavailableShopIds: results.filter((r) => !r.data).map((r) => r.shopId) };
}

export type OrderTab = 'all' | 'to-pay' | 'to-ship' | 'shipping' | 'delivered' | 'completed' | 'cancelled';

export const orderTabs: { key: OrderTab; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'to-pay', label: 'Chờ thanh toán' },
  { key: 'to-ship', label: 'Chờ giao hàng' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'delivered', label: 'Đã giao' },
  { key: 'completed', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
];

/** Which tab (other than All) a backend order status belongs to. */
export function tabOf(status: OrderStatus): Exclude<OrderTab, 'all'> {
  switch (status) {
    case 'UNPAID':
      return 'to-pay';
    case 'AWAITING_SHIPMENT':
    case 'AWAITING_COLLECTION':
      return 'to-ship';
    case 'PARTIALLY_SHIPPING':
    case 'IN_TRANSIT':
      return 'shipping';
    case 'DELIVERED':
      return 'delivered';
    case 'COMPLETED':
      return 'completed';
    case 'CANCELLED':
      return 'cancelled';
  }
}

export type OrderAction = 'pay' | 'cancel' | 'request-cancel' | 'receive' | 'track' | 'return';

/**
 * Buyer actions per status (same rules as the former /buyer Orders and Returns tabs):
 * UNPAID cancels at once (paid orders are AWAITING_SHIPMENT right away, DECISIONS H7); AWAITING_SHIPMENT asks the seller (aftersale cancellation) unless already asked;
 * shipped orders can be tracked; DELIVERED can be confirmed as received (Shopee-style, opens rating); DELIVERED/COMPLETED can request a return.
 * While a return is being handled, or once every unit is refunded, only tracking is left (an open return offers its own cancel button).
 */
export function actionsFor(order: Pick<Order, 'status' | 'buyerRequestedCancel'>, trackOnly = false): OrderAction[] {
  if (trackOnly) return ['track'];
  switch (order.status) {
    case 'UNPAID':
      return ['cancel', 'pay'];
    case 'AWAITING_SHIPMENT':
      return order.buyerRequestedCancel ? [] : ['request-cancel'];
    case 'AWAITING_COLLECTION':
    case 'PARTIALLY_SHIPPING':
    case 'IN_TRANSIT':
      return ['track'];
    case 'DELIVERED':
      return ['receive', 'track', 'return'];
    case 'COMPLETED':
      return ['track', 'return'];
    case 'CANCELLED':
      return [];
  }
}

/** One-line status explanation on the order card. */
export function hint(o: Order): string {
  switch (o.status) {
    case 'UNPAID':
      return 'Thanh toán để gửi đơn tới người bán.';
    case 'AWAITING_SHIPMENT':
      return o.buyerRequestedCancel ? 'Đã yêu cầu hủy, đang chờ người bán.' : 'Người bán đang chuẩn bị đơn hàng.';
    case 'AWAITING_COLLECTION':
      return 'Đã đóng gói, chờ đơn vị vận chuyển lấy hàng.';
    case 'PARTIALLY_SHIPPING':
    case 'IN_TRANSIT':
      return 'Đơn hàng đang trên đường giao.';
    case 'DELIVERED':
      return 'Đã giao. Bạn đã nhận đủ hàng chưa? Hãy xác nhận đã nhận hàng hoặc yêu cầu trả hàng.';
    case 'COMPLETED':
      return 'Đơn hàng đã hoàn thành.';
    case 'CANCELLED':
      return o.cancelReason ? `Đã hủy: ${cancelReasonLabel(o.cancelReason)}` : 'Đã hủy.';
  }
}

const CANCEL_REASONS = ['CHANGED_MIND', 'ORDERED_BY_MISTAKE', 'WRONG_ADDRESS', 'OTHER'];
const FALLBACK_RETURN_REASONS = ['CHANGED_MIND', 'DAMAGED_ITEM', 'NOT_AS_DESCRIBED', 'WRONG_ITEM', 'OTHER'];

function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className="buyer-order-status" data-status={status}><span />{labelOf(status)}</span>;
}

function ReasonList({ id, reasons, value, onChange }: { id: string; reasons: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <RadioGroup value={value} onValueChange={onChange} aria-labelledby={id} className="gap-2">
      {reasons.map((r) => (
        <Label key={r} className="flex cursor-pointer items-center gap-2.5 font-normal">
          <RadioGroupItem value={r} />
          {labelOf(r)}
        </Label>
      ))}
    </RadioGroup>
  );
}

/** Shopee-style confirmation: after this the order is COMPLETED and returns are no longer the first option. */
function ReceiveDialog({ order, onClose, onConfirm }: { order: Order; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Xác nhận đã nhận đơn hàng #{order.id}?</DialogTitle>
          <DialogDescription>Chỉ xác nhận khi bạn đã kiểm tra từng sản phẩm. Đơn hàng sẽ hoàn thành và bạn có thể đánh giá sản phẩm.</DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Chưa
          </Button>
          <Button
            className="!bg-[#171717] text-white hover:!bg-[#333333] !rounded-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(undefined);
              try {
                await onConfirm();
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            Xác nhận
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({ order, onClose, onConfirm }: { order: Order; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const asks = order.status === 'AWAITING_SHIPMENT';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="font-sans sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{asks ? 'Yêu cầu hủy đơn' : 'Hủy đơn hàng này?'}</DialogTitle>
          <DialogDescription>{asks ? 'Người bán cần duyệt yêu cầu hủy.' : 'Đơn hàng sẽ bị hủy ngay.'}</DialogDescription>
        </DialogHeader>
        <span id="cancel-reason" className="text-sm font-semibold">
          Lý do
        </span>
        <ReasonList id="cancel-reason" reasons={CANCEL_REASONS} value={reason} onChange={setReason} />
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Giữ đơn hàng
          </Button>
          <Button
            className="!bg-[#171717] text-white hover:!bg-[#333333] !rounded-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(undefined);
              try {
                await onConfirm(reason);
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {asks ? 'Gửi yêu cầu' : 'Hủy đơn hàng'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ order, reasons, onClose, onSubmit }: { order: Order; reasons: string[]; onClose: () => void; onSubmit: (body: ReturnRequest) => Promise<void> }) {
  const [type, setType] = useState<ReturnRequest['returnType']>('REFUND');
  const [reason, setReason] = useState(reasons[0] ?? 'OTHER');
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const items = Object.entries(picked).map(([skuId, quantity]) => ({ skuId, quantity }));
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="buyer-return-dialog font-sans !flex !flex-col !gap-0 !p-0 !w-[calc(100vw-32px)] !max-w-[640px] !max-h-[calc(100dvh-40px)] !overflow-hidden !rounded-[18px]">
        <DialogHeader className="buyer-return-dialog-heading !text-left">
          <span className="buyer-return-dialog-icon"><RotateCcw size={21} /></span>
          <DialogTitle>Yêu cầu trả hàng</DialogTitle>
          <DialogDescription>
            Đơn hàng <span className="font-mono">{order.id}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="buyer-return-dialog-body" aria-busy={busy}>
        <fieldset disabled={busy} className="buyer-return-dialog-fields">
        <div className="buyer-return-field">
          <span id="return-type" className="text-sm font-semibold">
            <small>01</small> Hình thức
          </span>
          <RadioGroup disabled={busy} value={type} onValueChange={(v) => setType(v as ReturnRequest['returnType'])} aria-labelledby="return-type" className="buyer-return-type-options">
            <Label className="buyer-return-type-option" data-selected={type === 'REFUND'}>
              <CreditCard size={20} aria-hidden /><span>Chỉ hoàn tiền<small>Yêu cầu hoàn tiền mà không cần trả hàng.</small></span><RadioGroupItem value="REFUND" aria-label="Chỉ hoàn tiền" />
            </Label>
            <Label className="buyer-return-type-option" data-selected={type === 'RETURN_AND_REFUND'}>
              <Package size={20} aria-hidden /><span>Trả hàng và hoàn tiền<small>Gửi hàng trả lại cho shop.</small></span><RadioGroupItem value="RETURN_AND_REFUND" aria-label="Trả hàng và hoàn tiền" />
            </Label>
          </RadioGroup>
        </div>
        <div className="buyer-return-field buyer-return-reasons">
          <span id="return-reason" className="text-sm font-semibold">
            <small>02</small> Lý do yêu cầu
          </span>
          <ReasonList id="return-reason" reasons={reasons} value={reason} onChange={setReason} />
        </div>
        <div className="buyer-return-field">
          <span className="text-sm font-semibold"><small>03</small> Chọn sản phẩm cần trả</span>
          <p className="buyer-return-field-hint">Chọn sản phẩm và số lượng trong yêu cầu này.</p>
          <ul className="buyer-return-item-list">
            {order.items.map((i) => {
              const name = `${i.productName} (${i.skuName})`;
              const on = i.skuId in picked;
              return (
                <li key={i.skuId} className="buyer-return-item" data-selected={on}>
                  <Checkbox
                    checked={on}
                    aria-label={`Trả ${name}`}
                    onCheckedChange={(v) =>
                      setPicked((p) => {
                        const next = { ...p };
                        if (v === true) next[i.skuId] = 1;
                        else delete next[i.skuId];
                        return next;
                      })
                    }
                  />
                  <div className="buyer-return-product"><strong>{i.productName}</strong><span>{i.skuName}</span><small>{shopPrice(i.unitPriceVnd)} mỗi sản phẩm · đã mua {i.quantity}</small></div>
                  <div className="buyer-return-quantity"><span>Số lượng</span>
                  <QuantityStepper
                    size="sm"
                    value={picked[i.skuId] ?? 1}
                    max={i.quantity}
                    disabled={!on}
                    label={`Số lượng ${name} cần trả`}
                    onChange={(n) => setPicked((p) => ({ ...p, [i.skuId]: n }))}
                  />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        </fieldset>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        </div>
        <DialogFooter className="buyer-return-dialog-footer !flex-row !flex-wrap !items-center">
          <span className="buyer-return-selected" role="status">Đã chọn {units} sản phẩm</span>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button
            className="!bg-[#171717] text-white hover:!bg-[#333333] !rounded-lg"
            disabled={busy || items.length === 0}
            onClick={async () => {
              if (busy || items.length === 0) return;
              setBusy(true);
              setError(undefined);
              try {
                await onSubmit({ orderId: order.id, items, returnType: type, reason });
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            {busy ? 'Đang gửi…' : 'Gửi yêu cầu'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TrackingPanel({ buyer, order }: { buyer: DemoSession; order: Order | undefined }) {
  const f = useAsync(() => (order ? getFulfillment(inOrderShop(buyer, order), order.id) : Promise.resolve(null)), [buyer.sessionToken, order?.id, order?.status], POLL_MS);
  return (
    <section aria-labelledby="tracking" className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-xs ring-1 ring-line-soft">
      <div className="flex items-center gap-2">
        <Truck className="size-5 text-teal" aria-hidden />
        <h2 id="tracking" className="text-lg font-bold">
          Theo dõi vận chuyển
        </h2>
      </div>
      {!order ? (
        <p className="text-sm text-muted-foreground">Chọn Theo dõi ở một đơn hàng để xem hành trình giao hàng.</p>
      ) : f.loading && !f.data ? (
        <Skeleton className="h-32" />
      ) : f.error && !f.data ? (
        <Alert variant="destructive">
          <AlertDescription>{f.error.message}</AlertDescription>
        </Alert>
      ) : f.data ? (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Đơn hàng</dt>
            <dd className="font-mono">{order.id}</dd>
            <dt className="text-muted-foreground">Đơn vị vận chuyển</dt>
            <dd>{f.data.package?.provider ?? '—'}</dd>
            <dt className="text-muted-foreground">Mã vận đơn</dt>
            <dd className="font-mono">{f.data.package?.trackingNumber ?? '—'}</dd>
            <dt className="text-muted-foreground">Kiện hàng</dt>
            <dd>{f.data.package?.status ? labelOf(f.data.package.status) : '—'}</dd>
          </dl>
          {f.data.tracking.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {f.data.blockedReason === 'order_unpaid' ? 'Thanh toán để gửi đơn tới người bán.' : 'Người bán chưa giao đơn hàng này.'}
            </p>
          ) : (
            <ol className="flex flex-col" aria-label="Hành trình vận chuyển">
              {[...f.data.tracking].reverse().map((e, i) => (
                <li key={`${e.at}-${i}`} className="relative flex gap-3 pb-4 last:pb-0">
                  <span className={cn('mt-1 size-2.5 shrink-0 rounded-full', i === 0 ? 'bg-teal ring-4 ring-teal-soft' : 'bg-line')} aria-hidden />
                  <div className="flex flex-col">
                    <span className={cn('text-sm', i === 0 ? 'font-semibold' : 'text-muted-foreground')}>{trackingText(e.description)}</span>
                    <span className="text-xs text-muted-2">{new Date(e.at).toLocaleString('vi-VN')}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      ) : null}
    </section>
  );
}

function OrderCard({
  order,
  shopName,
  request,
  requests,
  buyer,
  onReturnChanged,
  tracked,
  onAction,
  rating,
  onRate,
}: {
  order: Order;
  shopName: string;
  request: Aftersale | undefined;
  requests: Aftersale[];
  buyer: DemoSession;
  onReturnChanged: () => void;
  tracked: boolean;
  onAction: (a: OrderAction) => void;
  /** COMPLETED orders: items still to rate, or whether the order was rated. */
  rating?: { pending?: PendingReviewOrder; rated: boolean };
  onRate?: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const detailsId = useId();
  const returning = requests.some(isReturnInProgress);
  const refunded = isFullyRefunded(order, requests);
  const actions = actionsFor(order, returning || refunded);
  const button = (a: OrderAction): ReactNode => {
    switch (a) {
      case 'pay':
        return (
          <Button key={a} size="sm" className="!bg-[#171717] px-4 text-white hover:!bg-[#333333] !rounded-lg" onClick={() => onAction(a)}>
            Thanh toán ngay
          </Button>
        );
      case 'cancel':
      case 'request-cancel':
        return (
          <Button key={a} size="sm" variant="outline" onClick={() => onAction(a)}>
            Hủy
          </Button>
        );
      case 'receive':
        return (
          <Button key={a} size="sm" className="!bg-[#171717] px-4 text-white hover:!bg-[#333333] !rounded-lg" onClick={() => onAction(a)}>
            Đã nhận hàng
          </Button>
        );
      case 'track':
        return (
          <Button key={a} size="sm" variant="outline" aria-pressed={tracked} className={cn(tracked && 'border-teal text-teal')} onClick={() => onAction(a)}>
            Theo dõi
          </Button>
        );
      case 'return':
        return (
          <Button key={a} size="sm" variant="outline" onClick={() => onAction(a)}>
            Yêu cầu trả hàng
          </Button>
        );
    }
  };
  return (
    <article aria-label={`Đơn hàng ${order.id}`} data-expanded={expanded} className={cn('buyer-order-card rounded-card bg-white p-5 shadow-xs ring-1', tracked ? 'ring-teal' : 'ring-line-soft')}>
      <header className="buyer-order-card-heading flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft pb-3">
        <Store className="size-4" aria-hidden />
        <span className="text-sm font-semibold">{shopName}</span>
        <span className="font-mono text-xs text-muted-foreground">#{order.id}</span>
        <span className="ml-auto">
          <StatusBadge status={order.status} />
        </span>
        {!expanded && <strong className="buyer-order-collapsed-total">{shopPrice(order.amounts.totalVnd)}</strong>}
        <button type="button" className="buyer-order-toggle" aria-expanded={expanded} aria-controls={detailsId} aria-label={`${expanded ? 'Thu gọn' : 'Mở rộng'} đơn hàng ${order.id}`} title={expanded ? 'Thu gọn đơn hàng' : 'Mở rộng đơn hàng'} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
      </header>
      <div id={detailsId} hidden={!expanded} className="buyer-order-details">
      <ul className="divide-y divide-line-soft">
        {order.items.map((i) => (
          <li key={i.skuId} className="flex items-center gap-3 py-3 text-sm">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate font-medium">{i.productName}</span>
              <span className="w-fit rounded bg-surface px-2 py-0.5 text-xs text-muted-foreground">{i.skuName}</span>
            </div>
            <span className="text-muted-foreground">
              {shopPrice(i.unitPriceVnd)} × {i.quantity}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 border-t border-line-soft pt-3 text-sm">
        <span className="text-muted-foreground">Tổng cộng</span>
        <span className="orders-total">{shopPrice(order.amounts.totalVnd)}</span>
      </div>
      <footer className="mt-3 flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col text-sm">
          <span className="text-muted-foreground">{returning ? 'Yêu cầu trả hàng đang được xử lý.' : refunded ? 'Toàn bộ sản phẩm đã được chấp nhận hoàn tiền.' : hint(order)}</span>
          {request && request.kind !== 'RETURN' ? (
            <span className="text-xs text-muted-2">
              {request.kind === 'RETURN' ? 'Yêu cầu trả hàng' : 'Yêu cầu hủy'}: {labelOf(request.status)}
            </span>
          ) : null}
        </div>
        <div className="flex gap-2">
          {returning ? null : rating?.pending && !refunded ? (
            <Button size="sm" className="!bg-[#171717] px-4 text-white hover:!bg-[#333333] !rounded-lg" onClick={onRate}>
              Đánh giá
            </Button>
          ) : rating?.rated ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/account/reviews?tab=mine">Xem đánh giá</Link>
            </Button>
          ) : null}
          {actions.map(button)}
        </div>
      </footer>
      <BuyerAftersaleRequests session={inOrderShop(buyer, order)} requests={requests} onChanged={onReturnChanged} />
      </div>
    </article>
  );
}

function Orders({ buyer }: { buyer: DemoSession }) {
  const [params, setParams] = useSearchParams();
  const tab = (orderTabs.find((t) => t.key === params.get('tab'))?.key ?? 'all') as OrderTab;
  const both = useAsync(
    async () => {
      const list = await listBuyerOrders(buyer);
      const [aftersale, pending, mine] = await Promise.all([
        listAftersaleOfShops(buyer, list.items),
        getPendingReviews(buyer).catch(() => null),
        getMyReviews(buyer).catch(() => null),
      ]);
      return { orders: list, aftersale, pending: pending?.items ?? [], rated: new Set((mine?.items ?? []).map((r) => `${r.shopId}:${r.orderId}`)) };
    },
    [buyer.sessionToken],
    POLL_MS,
  );
  const orders = { loading: both.loading, error: both.error, data: both.data?.orders, reload: both.reload };
  const aftersale = { data: both.data?.aftersale, reload: both.reload };
  const [trackId, setTrackId] = useState<string>();
  const [dialog, setDialog] = useState<{ kind: 'cancel' | 'return' | 'receive'; order: Order } | null>(null);
  const [rateOrder, setRateOrder] = useState<PendingReviewOrder | null>(null);

  if (orders.loading && !orders.data) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Đang tải đơn hàng">
        <Skeleton className="h-10 w-96 rounded-full" />
        {[0, 1].map((i) => <Skeleton key={i} className="h-44 rounded-card" />)}
      </div>
    );
  }
  if (orders.error && !orders.data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          <p>Không tải được đơn hàng của bạn: {orders.error.message}</p>
          <Button variant="outline" size="sm" className="mt-1" onClick={orders.reload}>
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const all = [...(orders.data?.items ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const count = (t: OrderTab) => (t === 'all' ? all.length : all.filter((o) => tabOf(o.status) === t).length);
  const shown = tab === 'all' ? all : all.filter((o) => tabOf(o.status) === tab);
  const requestsForOrder = (order: Order) => (aftersale.data?.items ?? []).filter((r) => r.orderId === order.id && r.shopId === inOrderShop(buyer, order).shopId);
  const tracked = all.find((o) => o.id === trackId) ?? all.find((o) => tabOf(o.status) === 'shipping');
  const ratingOf = (o: Order) => {
    if (o.status !== 'COMPLETED') return undefined;
    const shopId = inOrderShop(buyer, o).shopId;
    return { pending: both.data?.pending.find((p) => p.orderId === o.id && p.shop.id === shopId), rated: both.data?.rated.has(`${shopId}:${o.id}`) ?? false };
  };

  const refresh = both.reload;
  const onAction = async (order: Order, a: OrderAction) => {
    if (a === 'track') return setTrackId(order.id);
    if (a === 'cancel' || a === 'request-cancel') return setDialog({ kind: 'cancel', order });
    if (a === 'return') return setDialog({ kind: 'return', order });
    if (a === 'receive') return setDialog({ kind: 'receive', order });
    try {
      await payOrder(inOrderShop(buyer, order), order.id);
      toast.success('Thanh toán thành công (giả lập)');
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Đơn hàng của tôi</h1>
      {!!aftersale.data?.unavailableShopIds.length && <Alert variant="destructive" className="mb-4"><AlertDescription>Không tải được yêu cầu trả hàng của một số shop. Đơn hàng của bạn vẫn hiển thị.<Button variant="outline" size="sm" className="ml-3" onClick={refresh}>Tải lại yêu cầu trả hàng</Button></AlertDescription></Alert>}
      <div className="orders-workspace">
      <Tabs orientation="vertical" className="orders-status-sidebar !flex !flex-col !gap-0" value={tab} onValueChange={(v) => setParams(v === 'all' ? {} : { tab: v }, { replace: true })}>
        <h2>Trạng thái đơn hàng</h2>
        <TabsList aria-label="Trạng thái đơn hàng" className="orders-status-tabs !flex !h-auto !w-full !flex-col !items-stretch !justify-start !rounded-none !bg-transparent !p-0">
          {orderTabs.map((t) => (
            <TabsTrigger
              key={t.key}
              value={t.key}
              className="orders-status-tab !h-auto !w-full !flex-none !justify-start !rounded-md !bg-transparent !shadow-none data-[state=active]:!bg-[#171717] data-[state=active]:!text-white"
            >
              {t.label} ({count(t.key)})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="transaction-grid">
        <div className="flex min-w-0 flex-col gap-4">
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line py-14 text-center">
              <PackageSearch className="size-8 text-muted-2" aria-hidden />
              <p className="text-muted-foreground">Chưa có đơn hàng nào.</p>
              <Button asChild variant="outline" className="bg-white">
                <Link to="/">Tiếp tục mua sắm</Link>
              </Button>
            </div>
          ) : (
            shown.map((o) => (
              <OrderCard key={`${o.shopId}:${o.id}`} order={o} shopName={o.shop?.name ?? 'Shop'} requests={requestsForOrder(o)} buyer={buyer} onReturnChanged={refresh} request={[...requestsForOrder(o)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]} tracked={tracked?.id === o.id} onAction={(a) => void onAction(o, a)} rating={ratingOf(o)} onRate={() => setRateOrder(ratingOf(o)?.pending ?? null)} />
            ))
          )}
        </div>
        <aside className="self-start lg:sticky lg:top-20">
          <TrackingPanel buyer={buyer} order={tracked} />
        </aside>
      </div>
      </div>

      {dialog?.kind === 'cancel' ? (
        <CancelDialog
          order={dialog.order}
          onClose={() => setDialog(null)}
          onConfirm={async (reason) => {
            if (dialog.order.status === 'AWAITING_SHIPMENT') {
              await requestCancellation(inOrderShop(buyer, dialog.order), dialog.order.id, reason);
              toast.success('Đã gửi yêu cầu hủy');
            } else {
              await cancelOrder(inOrderShop(buyer, dialog.order), dialog.order.id, reasonText(reason));
              toast.success('Đã hủy đơn hàng');
            }
            setDialog(null);
            refresh();
          }}
        />
      ) : null}
      {rateOrder ? (
        <RateDialog
          mode="create"
          buyer={buyer}
          order={rateOrder}
          onClose={() => setRateOrder(null)}
          onDone={(created) => {
            toast.success(created.length > 1 ? 'Cảm ơn bạn! Các đánh giá đã được đăng.' : 'Cảm ơn bạn! Đánh giá đã được đăng.');
            setRateOrder(null);
            refresh();
          }}
        />
      ) : null}
      {dialog?.kind === 'receive' ? (
        <ReceiveDialog
          order={dialog.order}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await confirmReceipt(inOrderShop(buyer, dialog.order), dialog.order.id);
            toast.success('Đơn hàng đã hoàn thành. Bạn có thể đánh giá ngay.');
            setDialog(null);
            refresh();
          }}
        />
      ) : null}
      {dialog?.kind === 'return' ? (
        <ReturnDialog
          order={dialog.order}
          reasons={aftersale.data?.requestReasons.length ? aftersale.data.requestReasons : FALLBACK_RETURN_REASONS}
          onClose={() => setDialog(null)}
          onSubmit={async (body) => {
            await requestReturn(inOrderShop(buyer, dialog.order), body);
            toast.success('Đã gửi yêu cầu trả hàng');
            setDialog(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}

export function OrdersPage() {
  const { buyer } = useAuth();
  // the route is guarded by RequireRole BUYER
  return buyer ? <div className="buyer-transaction-page buyer-orders-page"><nav className="transaction-breadcrumb" aria-label="Đường dẫn trang"><Link to="/">Trang chủ</Link><span>/</span><span aria-current="page">Đơn hàng của tôi</span></nav><div className="transaction-content"><Orders key={buyer.sessionToken} buyer={buyer} /></div><ShopFooter /></div> : null;
}
