import { useState } from 'react';
import { ArrowDownLeft, ChevronDown, PackageCheck, RotateCcw, Scale, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cancelReturnRequest } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import { cancelReasonLabel, labelOf } from '@/lib/labels';
import type { Aftersale, Order, DemoSession } from '@/lib/types';

const RETURN_STATUS: Record<string, { label: string; tone: string }> = {
  RETURN_OR_REFUND_REQUEST_PENDING: { label: 'Chờ người bán duyệt', tone: 'pending' },
  AWAITING_BUYER_RESPONSE: { label: 'Cần bạn phản hồi', tone: 'pending' },
  REFUND_OR_RETURN_REQUEST_REJECT: { label: 'Yêu cầu bị từ chối', tone: 'declined' },
  AWAITING_BUYER_SHIP: { label: 'Chờ bạn gửi hàng', tone: 'pending' },
  BUYER_SHIPPED_ITEM: { label: 'Đang hoàn về shop', tone: 'info' },
  REJECT_RECEIVE_PACKAGE: { label: 'Shop từ chối nhận hàng hoàn', tone: 'declined' },
  RETURN_OR_REFUND_REQUEST_SUCCESS: { label: 'Đã chấp nhận hoàn tiền', tone: 'success' },
  RETURN_OR_REFUND_REQUEST_CANCEL: { label: 'Đã hủy hoàn trả', tone: 'neutral' },
  RETURN_OR_REFUND_REQUEST_COMPLETE: { label: 'Đã hoàn tiền', tone: 'success' },
};

/** Statuses where the return is still being handled. */
const RETURN_IN_PROGRESS = ['RETURN_OR_REFUND_REQUEST_PENDING', 'AWAITING_BUYER_RESPONSE', 'AWAITING_BUYER_SHIP', 'BUYER_SHIPPED_ITEM'];

/** While this holds, the order card offers only tracking and cancelling the return. */
export function isReturnInProgress(request: Aftersale): boolean {
  return request.kind === 'RETURN' && (RETURN_IN_PROGRESS.includes(request.status) || request.arbitrationStatus === 'IN_ARBITRATION');
}

/** True when every unit of the order has an accepted refund: nothing is left to confirm, return or rate. */
export function isFullyRefunded(order: Pick<Order, 'items'>, requests: Aftersale[]): boolean {
  const units = (items: { quantity: number }[]) => items.reduce((sum, item) => sum + item.quantity, 0);
  const refunded = requests.filter((r) => r.kind === 'RETURN' && ['RETURN_OR_REFUND_REQUEST_SUCCESS', 'RETURN_OR_REFUND_REQUEST_COMPLETE'].includes(r.status));
  return refunded.length > 0 && units(refunded.flatMap((r) => r.items)) >= units(order.items);
}

/** Mirrors buyerCancelReturn in the backend: a parcel already on its way back can no longer be cancelled. */
export function canCancelReturn(request: Aftersale): boolean {
  return request.kind === 'RETURN' && ['RETURN_OR_REFUND_REQUEST_PENDING', 'AWAITING_BUYER_SHIP', 'AWAITING_BUYER_RESPONSE'].includes(request.status);
}

export function BuyerAftersaleRequests({ session, requests, onChanged }: { session: DemoSession; requests: Aftersale[]; onChanged: () => void }) {
  const [selected, setSelected] = useState<Aftersale>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const returns = requests.filter((r) => r.kind === 'RETURN').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!returns.length) return null;
  return <section className="buyer-aftersale" aria-label="Yêu cầu trả hàng">
    <div className="buyer-aftersale-heading"><PackageCheck size={16} /><h3>Trả hàng & hoàn tiền</h3><span>{returns.length}</span></div>
    {returns.map((request) => <div className="buyer-return-request" key={request.id} role="group" aria-label={`Yêu cầu trả hàng ${request.id}`}>
      <div className="buyer-return-summary"><span className="buyer-return-summary-icon"><ArrowDownLeft size={18} /></span><div><strong>{labelOf(request.type)}</strong><span>Yêu cầu ngày {new Date(request.createdAt).toLocaleDateString('vi-VN')}</span></div><div className="buyer-return-refund"><small>Số tiền yêu cầu</small><strong>{shopPrice(request.refund.totalVnd)}</strong></div></div>
      <div className="buyer-return-state-row"><span className="buyer-return-status" data-tone={RETURN_STATUS[request.status]?.tone ?? 'neutral'}><span />{RETURN_STATUS[request.status]?.label ?? labelOf(request.status)}</span>
      {request.arbitrationStatus && request.arbitrationStatus !== 'NO_ARBITRATION' && <span className="buyer-return-arbitration" data-status={request.arbitrationStatus} role="status"><Scale size={13} /><span>{request.arbitrationStatus === 'IN_ARBITRATION' ? 'Khiếu nại đang phân xử' : labelOf(request.arbitrationStatus)}</span></span>}
      </div>
      {request.sellerProposedReturnType && <p className="text-xs text-muted-foreground">Đề xuất của người bán: {labelOf(request.sellerProposedReturnType)}</p>}
      {request.returnTrackingNumber && <div className="buyer-return-tracking"><Truck size={14} />Mã vận đơn trả hàng <strong>{request.returnTrackingNumber}</strong></div>}
      <details className="buyer-return-details"><summary>Chi tiết yêu cầu<ChevronDown size={13} /></summary><div><dl><div><dt>Mã yêu cầu</dt><dd className="font-mono">{request.id}</dd></div><div><dt>Lý do</dt><dd>{cancelReasonLabel(request.reason)}</dd></div>{request.rejectReason && <div><dt>Phản hồi của người bán</dt><dd>{labelOf(request.rejectReason)}</dd></div>}</dl><ul>{request.items.map((item) => <li key={item.skuId}><span>{item.quantity} × {item.productName}</span><small>{item.skuName}</small></li>)}</ul></div></details>
      {canCancelReturn(request) && <div className="buyer-return-actions"><Button variant="outline" size="sm" onClick={() => { setError(undefined); setSelected(request); }}><RotateCcw size={14} />Hủy hoàn trả</Button></div>}
    </div>)}
    {selected && <Dialog open onOpenChange={(open) => { if (!open && !busy) setSelected(undefined); }}><DialogContent className="font-sans sm:max-w-md"><DialogHeader><DialogTitle>Hủy hoàn trả?</DialogTitle><DialogDescription>Hủy yêu cầu trả hàng này. Đơn hàng không bị hủy.</DialogDescription></DialogHeader>
      <div className="buyer-return-confirm"><span>Yêu cầu trả hàng</span><strong>{selected.id}</strong><span>{labelOf(selected.type)} · {shopPrice(selected.refund.totalVnd)}</span></div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setSelected(undefined)}>Quay lại</Button><Button className="!bg-[#171717] !text-white hover:!bg-[#333]" disabled={busy} onClick={async () => {
        if (busy) return;
        setBusy(true); setError(undefined);
        try {
          await cancelReturnRequest(session, selected.id);
          toast.success('Đã hủy hoàn trả');
          setSelected(undefined);
          onChanged();
        } catch (e) { setError((e as Error).message); }
        finally { setBusy(false); }
      }}>{busy ? 'Đang gửi…' : 'Hủy hoàn trả'}</Button></DialogFooter>
    </DialogContent></Dialog>}
  </section>;
}
