import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { labelOf } from '@/lib/labels';
import { ORDER_NEXT } from '@/lib/orderNext';
import { transitionOrder } from '@/pages/console/adminEndpoints';

/**
 * TEST: forces an order through the simulator state machine (POST /test-admin/orders/:ref/transition), e.g. to reach
 * DELIVERED or COMPLETED, which a seller cannot do in TikTok. "Next step" leaves `to` out so the API also drives fulfillment.
 */
export function ForceStatusMenu({ shopId, orderId, status, onChanged, className }: { shopId: string; orderId: string; status: string; onChanged: () => void; className?: string }) {
  const [busy, setBusy] = useState(false);
  const next = ORDER_NEXT[status] ?? [];
  if (next.length === 0) return null;
  const go = async (to?: string) => {
    setBusy(true);
    try {
      const r = await transitionOrder(shopId, orderId, to);
      if (r.transitioned) toast.success(`${orderId}: ${labelOf(r.from)} → ${labelOf(r.status)}`);
      else toast.info(`${orderId} giữ nguyên trạng thái ${labelOf(r.status)}`);
      onChanged();
    } catch (e) {
      toast.error(`Bị từ chối: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={busy} className={className ?? 'seller-test-button'} aria-label={`Ép trạng thái của ${orderId}`}>
          <FlaskConical aria-hidden="true" />Ép trạng thái
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="theme-seller min-w-48">
        <DropdownMenuLabel className="text-xs">TEST · máy trạng thái của simulator</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void go()}>Bước tiếp theo</DropdownMenuItem>
        <DropdownMenuSeparator />
        {next.map((to) => <DropdownMenuItem key={to} onSelect={() => void go(to)}>{to === 'CANCELLED' ? 'Hủy đơn hàng' : labelOf(to)}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
