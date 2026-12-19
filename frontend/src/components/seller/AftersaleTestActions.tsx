import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { toast } from 'sonner';
import { AsyncState } from '@/components/AsyncState';
import { TestToolsSheet } from '@/components/seller/TestTools';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAsync } from '@/lib/useAsync';
import { ArbitrationPanel } from '@/pages/console/ArbitrationPanel';
import { completeAftersale, getAftersaleRecords, shipBackAftersale } from '@/pages/console/adminEndpoints';

/** Status history of one aftersale request, with actor (GET /test-admin/aftersale/:ref/records). */
export function AftersaleRecordsPanel({ shopId, requestId }: { shopId: string; requestId: string }) {
  const records = useAsync(() => getAftersaleRecords(shopId, requestId), [shopId, requestId]);
  return (
    <section className="admin-surface" aria-label="Lịch sử hoàn/hủy">
      <div className="admin-section-title"><h2>Lịch sử · {requestId}</h2></div>
      <AsyncState {...records} onRetry={records.reload} isEmpty={(d) => d.records.length === 0} emptyText="Chưa có lịch sử trạng thái.">
        {(d) => <ol className="admin-timeline">{d.records.map((h, i) => <li key={i}><strong>{h.from ?? 'Tạo mới'} → {h.to}</strong><span>{h.actor} · {new Date(h.at).toLocaleString('vi-VN')}</span>{h.note && <p>{h.note}</p>}</li>)}</ol>}
      </AsyncState>
    </section>
  );
}

/**
 * TEST actions on one return/cancellation: its records, arbitration (returns only), shipping an approved return back for the buyer,
 * and "refund paid out" (SUCCESS -> COMPLETE), which TikTok does on its side. A seller cannot do these.
 */
export function AftersaleTestActions({ shopId, request, onChanged }: { shopId: string; request: { id: string; kind: string; status: string }; onChanged: () => void }) {
  const [sheet, setSheet] = useState<'Lịch sử' | 'Phân xử'>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const canComplete = request.status.endsWith('REQUEST_SUCCESS');
  const canShipBack = request.status === 'AWAITING_BUYER_SHIP';
  const shipBack = async () => {
    setBusy(true);
    try {
      await shipBackAftersale(shopId, request.id);
      toast.success(`${request.id}: người mua đã gửi hàng trả`);
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const complete = async () => {
    setBusy(true);
    try {
      await completeAftersale(shopId, request.id);
      toast.success(`${request.id}: đã hoàn tiền`);
      setConfirming(false);
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const tabs = [
    { label: 'Lịch sử', scope: 'shop' as const, render: () => <AftersaleRecordsPanel shopId={shopId} requestId={request.id} /> },
    ...(request.kind === 'RETURN' ? [{ label: 'Phân xử', scope: 'shop' as const, render: () => <ArbitrationPanel shopId={shopId} initialRef={request.id} /> }] : []),
  ];
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="sm" variant="outline" className="seller-test-button" aria-label={`Thao tác test cho ${request.id}`}>
            <FlaskConical aria-hidden="true" />Thao tác test
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="theme-seller min-w-48">
          <DropdownMenuLabel className="text-xs">TEST · chỉ có trong simulator</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => setSheet('Lịch sử')}>Xem lịch sử</DropdownMenuItem>
          {request.kind === 'RETURN' && <DropdownMenuItem onSelect={() => setSheet('Phân xử')}>Phân xử khiếu nại</DropdownMenuItem>}
          {canShipBack && <DropdownMenuItem disabled={busy} onSelect={() => void shipBack()}>Người mua đã gửi hàng</DropdownMenuItem>}
          {canComplete && <DropdownMenuItem onSelect={() => setConfirming(true)}>Hoàn tất hoàn tiền</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {sheet && <TestToolsSheet open title={`Yêu cầu ${request.id}`} description="Lịch sử trong simulator và quyết định của nhân viên vận hành cho yêu cầu này." tabs={tabs} initialTab={sheet} onOpenChange={(o) => { if (!o) { setSheet(undefined); onChanged(); } }} />}
      <Dialog open={confirming} onOpenChange={(o) => !o && setConfirming(false)}>
        <DialogContent className="theme-seller font-sans sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hoàn tất hoàn tiền?</DialogTitle>
            <DialogDescription>Đánh dấu khoản hoàn {request.id} là đã chi trả. Yêu cầu sẽ kết thúc và không thể thay đổi nữa.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>Hủy</Button>
            <Button disabled={busy} onClick={() => void complete()}>Hoàn tất hoàn tiền</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
