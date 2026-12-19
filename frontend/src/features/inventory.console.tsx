import { PaginatedList } from '../components/console/PaginatedList';
import { PageActions } from '../components/console/PageActions';
import { RefreshCw } from 'lucide-react';
import { AsyncState } from '../components/AsyncState';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import type { ConsoleTab } from './registry';

export interface InventoryHistory {
  changes: { seq: number; sku: string; sellerSku: string; warehouse: string; warehouseName: string; before: number; after: number; source: string; noop: boolean; requestId: string | null; note: string; at: string }[];
  attempts: { seq: number; product: string; outcome: string; itemsTotal: number; itemsApplied: number; itemsFailed: number; requestId: string | null; at: string }[];
}

export function InventoryHistoryView({ data }: { data: InventoryHistory }) {
  return (
    <div>
      <h3>Thay đổi tồn kho</h3>
      {data.changes.length === 0 ? <div className="state state-empty">Chưa có thay đổi tồn kho.</div> : (
        <PaginatedList items={data.changes} label="thay đổi">{(visible) => <div className="scroll">
          <table className="admin-data-table">
            <thead><tr><th>#</th><th>SKU</th><th>Kho</th><th className="num">Trước</th><th className="num">Sau</th><th>Nguồn</th><th>Yêu cầu</th><th>Thời điểm</th></tr></thead>
            <tbody>
              {visible.map((c) => (
                <tr key={c.seq}>
                  <td>{c.seq}</td>
                  <td>{c.sellerSku}<div className="muted">{c.sku}</div></td>
                  <td>{c.warehouseName}</td>
                  <td className="num">{c.before}</td>
                  <td className="num">{c.after}</td>
                  <td><span className={`pill ${c.source === 'API' ? 'ok' : ''}`}>{c.source}</span>{c.noop ? <span className="pill warn" title="Giá trị đã được lưu trước đó nên lần gửi lại không thay đổi gì">gửi lại, không đổi</span> : null}</td>
                  <td className="muted">{c.requestId ?? c.note}</td>
                  <td>{new Date(c.at).toLocaleString('vi-VN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}</PaginatedList>
      )}
      <h3>Request cập nhật</h3>
      {data.attempts.length === 0 ? <div className="state state-empty">Chưa có request cập nhật tồn kho.</div> : (
        <PaginatedList items={data.attempts} label="request">{(visible) => <div className="scroll"><table className="admin-data-table">
          <thead><tr><th>#</th><th>Sản phẩm</th><th>Kết quả</th><th className="num">SKU</th><th>Yêu cầu</th><th>Thời điểm</th></tr></thead>
          <tbody>
            {visible.map((a) => (
              <tr key={a.seq}>
                <td>{a.seq}</td>
                <td>{a.product}</td>
                <td><span className={`pill ${a.outcome === 'APPLIED' ? 'ok' : a.outcome === 'PARTIAL' ? 'warn' : 'bad'}`}>{a.outcome}</span></td>
                <td className="num">{a.itemsApplied} thành công / {a.itemsFailed} lỗi trong {a.itemsTotal}</td>
                <td className="muted">{a.requestId}</td>
                <td>{new Date(a.at).toLocaleString('vi-VN')}</td>
              </tr>
            ))}
          </tbody>
        </table></div>}</PaginatedList>
      )}
    </div>
  );
}


export function InventoryPanel({ shopId }: { shopId: string }) {
  const history = useAsync(() => api<InventoryHistory>(`/test-admin/inventory/history?shopId=${encodeURIComponent(shopId)}&limit=100`), [shopId], 5000);
  return (
    <div>
      <PageActions><button className="admin-icon-action" onClick={history.reload}><RefreshCw size={13} />Làm mới</button></PageActions>
      <AsyncState {...history} onRetry={history.reload}>
        {(d) => <InventoryHistoryView data={d} />}
      </AsyncState>
    </div>
  );
}

const tabs: ConsoleTab[] = [{ path: 'inventory', label: 'Inventory', order: 30, render: (c) => <InventoryPanel {...c} /> }];
export default tabs;
