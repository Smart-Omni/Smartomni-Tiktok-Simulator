import { useState } from 'react';
import { ArrowDownLeft, ChevronDown, PackageCheck, RotateCcw, Scale, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cancelReturnRequest, disputeReturnRequest, shipReturnRequest } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import { cancelReasonLabel, labelOf } from '@/lib/labels';
import type { Aftersale, DemoSession } from '@/lib/types';

type ReturnAction = 'cancel' | 'ship-back' | 'dispute';
const RETURN_STATUS: Record<string, { label: string; tone: string }> = {
  RETURN_OR_REFUND_REQUEST_PENDING: { label: 'Chờ người bán duyệt', tone: 'pending' },
  AWAITING_BUYER_RESPONSE: { label: 'Cần bạn phản hồi', tone: 'pending' },
  REFUND_OR_RETURN_REQUEST_REJECT: { label: 'Yêu cầu bị từ chối', tone: 'declined' },
  AWAITING_BUYER_SHIP: { label: 'Chờ bạn gửi hàng', tone: 'pending' },
  BUYER_SHIPPED_ITEM: { label: 'Đang hoàn về shop', tone: 'info' },
  REJECT_RECEIVE_PACKAGE: { label: 'Shop từ chối nhận hàng hoàn', tone: 'declined' },
  RETURN_OR_REFUND_REQUEST_SUCCESS: { label: 'Đã chấp nhận hoàn tiền', tone: 'success' },
  RETURN_OR_REFUND_REQUEST_CANCEL: { label: 'Đã rút yêu cầu', tone: 'neutral' },
  RETURN_OR_REFUND_REQUEST_COMPLETE: { label: 'Đã hoàn tiền', tone: 'success' },
};

/** No dispute once the request was withdrawn or refunded (DECISIONS AF-1). */
const DISPUTE_CLOSED = ['RETURN_OR_REFUND_REQUEST_CANCEL', 'RETURN_OR_REFUND_REQUEST_SUCCESS', 'RETURN_OR_REFUND_REQUEST_COMPLETE'];

/** Mirrors buyerCancelReturn, buyerShipBack and arbitrate in the existing backend. */
export function buyerReturnActions(request: Aftersale): ReturnAction[] {
  if (request.kind !== 'RETURN') return [];
  const actions: ReturnAction[] = [];
  if (['RETURN_OR_REFUND_REQUEST_PENDING', 'AWAITING_BUYER_SHIP', 'AWAITING_BUYER_RESPONSE'].includes(request.status)) actions.push('cancel');
  if (request.status === 'AWAITING_BUYER_SHIP') actions.push('ship-back');
  if (request.arbitrationStatus === 'NO_ARBITRATION' && !DISPUTE_CLOSED.includes(request.status)) actions.push('dispute');
  return actions;
}

const ACTIONS = {
  cancel: { title: 'Rút yêu cầu trả hàng?', button: 'Rút yêu cầu trả hàng', description: 'Rút yêu cầu trả hàng này. Đơn hàng không bị hủy.', success: 'Đã rút yêu cầu trả hàng', icon: RotateCcw, run: cancelReturnRequest },
  'ship-back': { title: 'Xác nhận đã gửi hàng trả?', button: 'Xác nhận đã gửi', description: 'Xác nhận bạn đã giao kiện hàng trả cho đơn vị vận chuyển.', success: 'Đã xác nhận gửi hàng trả', icon: Truck, run: shipReturnRequest },
  dispute: { title: 'Mở khiếu nại?', button: 'Mở khiếu nại', description: 'Yêu cầu phân xử cho yêu cầu trả hàng này.', success: 'Đã mở khiếu nại để phân xử', icon: Scale, run: disputeReturnRequest },
};

export function BuyerAftersaleRequests({ session, requests, onChanged }: { session: DemoSession; requests: Aftersale[]; onChanged: () => void }) {
  const [selected, setSelected] = useState<{ request: Aftersale; action: ReturnAction }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const returns = requests.filter((r) => r.kind === 'RETURN').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!returns.length) return null;
  const action = selected && ACTIONS[selected.action];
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
      <div className="buyer-return-actions">{buyerReturnActions(request).map((key) => {
        const item = ACTIONS[key];
        return <Button key={key} variant="outline" size="sm" onClick={() => { setError(undefined); setSelected({ request, action: key }); }}><item.icon size={14} />{key === 'ship-back' ? 'Tôi đã gửi hàng trả' : item.button}</Button>;
      })}</div>
    </div>)}
    {selected && action && <Dialog open onOpenChange={(open) => { if (!open && !busy) setSelected(undefined); }}><DialogContent className="font-sans sm:max-w-md"><DialogHeader><DialogTitle>{action.title}</DialogTitle><DialogDescription>{action.description}</DialogDescription></DialogHeader>
      <div className="buyer-return-confirm"><span>Yêu cầu trả hàng</span><strong>{selected.request.id}</strong><span>{labelOf(selected.request.type)} · {shopPrice(selected.request.refund.totalVnd)}</span></div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setSelected(undefined)}>Quay lại</Button><Button className="!bg-[#171717] !text-white hover:!bg-[#333]" disabled={busy} onClick={async () => {
        if (busy) return;
        setBusy(true); setError(undefined);
        try {
          await action.run(session, selected.request.id);
          toast.success(action.success);
          setSelected(undefined);
          onChanged();
        } catch (e) { setError((e as Error).message); }
        finally { setBusy(false); }
      }}>{busy ? 'Đang gửi…' : action.button}</Button></DialogFooter>
    </DialogContent></Dialog>}
  </section>;
}
