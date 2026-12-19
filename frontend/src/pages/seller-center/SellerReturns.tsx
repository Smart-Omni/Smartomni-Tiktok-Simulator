import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AftersaleTestActions } from '@/components/seller/AftersaleTestActions';
import { Loaded, NativeSelect, SellerCard } from '@/components/seller/SellerUi';
import { TestToolbar, TestToolsButton } from '@/components/seller/TestTools';
import { ArbitrationPanel } from '@/pages/console/ArbitrationPanel';
import { DisputesPanel } from '@/pages/console/DisputesPanel';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cancelReasonLabel, labelOf } from '@/lib/labels';
import { useAuth } from '@/lib/auth';
import { approveAftersale, listAftersale, rejectAftersale } from '@/lib/endpoints';
import { shopPrice } from '@/lib/format';
import { OPEN_AFTERSALE } from '@/lib/sellerOrders';
import type { Aftersale, DemoSession } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

/** Same kind labels as the former /seller Returns tab. */
const kindLabel = (r: Aftersale) => (r.kind === 'RETURN' ? (r.type === 'RETURN_AND_REFUND' ? 'Trả hàng và hoàn tiền' : 'Chỉ hoàn tiền') : r.type === 'CANCEL' ? 'Hủy (người bán/hệ thống)' : 'Người mua hủy');

function Returns({ seller }: { seller: DemoSession }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('status') === 'all' ? 'all' : 'open';
  const list = useAsync(() => listAftersale(seller), [seller.sessionToken, seller.shopId], 5000);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (r: Aftersale, action: 'approve' | 'reject') => {
    setBusy(r.id);
    try {
      if (action === 'approve') await approveAftersale(seller, r.id);
      else await rejectAftersale(seller, r.id, reasons[r.id] ?? list.data?.rejectReasons[0]?.name ?? 'OTHER', comments[r.id]);
      toast.success(action === 'approve' ? 'Đã duyệt yêu cầu' : 'Đã từ chối yêu cầu');
      list.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const all = list.data?.items ?? [];
  const open = all.filter((r) => OPEN_AFTERSALE.includes(r.status));
  return (
    <div className="flex flex-col gap-4">
      <TestToolbar>
        <TestToolsButton
          title="Công cụ test hoàn/hủy"
          description="Khiếu nại và phân xử trong simulator. Dùng Thao tác test ở từng yêu cầu để xem lịch sử, phân xử hoặc hoàn tất hoàn tiền."
          onClose={list.reload}
          tabs={[
            { label: 'Khiếu nại', scope: 'shop', render: () => <DisputesPanel shopId={seller.shopId} /> },
            { label: 'Phân xử', scope: 'shop', render: () => <ArbitrationPanel shopId={seller.shopId} /> },
          ]}
        />
      </TestToolbar>
      <SellerCard className="seller-returns">
        <Tabs value={tab} onValueChange={(v) => setParams(v === 'open' ? { status: 'open' } : { status: 'all' }, { replace: true })}>
          <TabsList variant="line" className="h-12 w-full justify-start gap-2 overflow-x-auto overflow-y-hidden rounded-none border-b border-line-soft px-4 [scrollbar-width:none]">
            <TabsTrigger value="open" className="flex-none px-3 after:bg-teal data-[state=active]:font-semibold data-[state=active]:text-teal">
              Cần xử lý ({open.length})
            </TabsTrigger>
            <TabsTrigger value="all" className="flex-none px-3 after:bg-teal data-[state=active]:font-semibold data-[state=active]:text-teal">
              Tất cả ({all.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Loaded result={list} what="yêu cầu">
          {(d) => {
            const rows = tab === 'open' ? open : d.items;
            if (!rows.length) return <p className="py-12 text-center text-sm text-muted-foreground">{tab === 'open' ? 'Không có yêu cầu nào chờ bạn.' : 'Chưa có yêu cầu hủy hoặc trả hàng.'}</p>;
            return (
              <Table className="seller-returns-table">
                <TableHeader>
                  <TableRow className="bg-surface-2 hover:bg-surface-2">
                    <TableHead className="pl-4">Yêu cầu</TableHead>
                    <TableHead>Người mua</TableHead>
                    <TableHead>Loại</TableHead>
                    <TableHead>Sản phẩm</TableHead>
                    <TableHead>Lý do</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead className="text-right">Hoàn tiền</TableHead>
                    <TableHead>Quyết định</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id} aria-label={`Yêu cầu ${r.id}`} className="align-top">
                      <TableCell className="py-3 pl-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-xs">{r.id}</span>
                          <Link to={`/seller-center/orders/${encodeURIComponent(r.orderId)}`} className="font-mono text-xs text-teal hover:underline">
                            Đơn hàng {r.orderId}
                          </Link>
                        </div>
                      </TableCell>
                      <TableCell className="py-3">{r.buyer.name}</TableCell>
                      <TableCell className="py-3">{kindLabel(r)}{r.sellerProposedReturnType ? <div className="mt-1 text-xs text-muted-foreground">Đề xuất của người bán: {labelOf(r.sellerProposedReturnType)}</div> : null}</TableCell>
                      <TableCell className="max-w-[220px] whitespace-normal py-3 text-xs">{r.items.map((i) => `${i.quantity}× ${i.productName} (${i.skuName})`).join(', ')}</TableCell>
                      <TableCell className="py-3 text-xs">{cancelReasonLabel(r.reason)}</TableCell>
                      <TableCell className="py-3">
                        <span className="seller-status" data-seller-status={r.status}>{labelOf(r.status)}</span>
                        {r.arbitrationStatus && r.arbitrationStatus !== 'NO_ARBITRATION' ? (
                          <div className="mt-1 text-xs" aria-label={`Phân xử cho ${r.id}`}>
                            {r.arbitrationStatus === 'IN_ARBITRATION' ? 'Khiếu nại đang phân xử' : `Kết quả khiếu nại: ${labelOf(r.arbitrationStatus)}`}
                          </div>
                        ) : null}
                        {r.rejectReason ? <div className="mt-1 text-xs text-muted-foreground">Từ chối: {labelOf(r.rejectReason)}</div> : null}
                        {r.returnTrackingNumber ? <div className="mt-1 font-mono text-xs text-muted-foreground">Trả hàng {r.returnTrackingNumber}</div> : null}
                      </TableCell>
                      <TableCell className="py-3 text-right font-semibold">{shopPrice(r.refund.totalVnd)}</TableCell>
                      <TableCell className="py-3">
                        {OPEN_AFTERSALE.includes(r.status) ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Button size="sm" disabled={busy === r.id} onClick={() => act(r, 'approve')}>
                              {r.status === 'BUYER_SHIPPED_ITEM' ? 'Nhận kiện hàng' : 'Duyệt'}
                            </Button>
                            <NativeSelect
                              aria-label={`Lý do từ chối ${r.id}`}
                              value={reasons[r.id] ?? d.rejectReasons[0]?.name}
                              onChange={(e) => setReasons({ ...reasons, [r.id]: e.target.value })}
                            >
                              {d.rejectReasons.map((x) => (
                                <option key={x.name} value={x.name}>
                                  {labelOf(x.name) === x.name ? x.text : labelOf(x.name)}
                                </option>
                              ))}
                            </NativeSelect>
                            <Textarea aria-label={`Ghi chú từ chối ${r.id}`} placeholder="Ghi chú từ chối (không bắt buộc)" maxLength={500} value={comments[r.id] ?? ''} onChange={(e) => setComments({ ...comments, [r.id]: e.target.value })} className="min-h-16 w-full" />
                            <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(r, 'reject')}>
                              Từ chối
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-2">—</span>
                        )}
                        <div className="mt-2"><AftersaleTestActions shopId={seller.shopId} request={r} onChanged={list.reload} /></div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            );
          }}
        </Loaded>
      </SellerCard>
    </div>
  );
}

export function SellerReturns() {
  const { seller } = useAuth();
  // the route is guarded by RequireRole SELLER
  return seller ? <Returns key={`${seller.sessionToken}:${seller.shopId}`} seller={seller} /> : null;
}
