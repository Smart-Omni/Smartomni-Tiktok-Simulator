import { PageActions } from '../components/console/PageActions';
import { RefreshCw } from 'lucide-react';
import { PaginatedList } from '../components/console/PaginatedList';
import { useState } from 'react';
import { AsyncState } from '../components/AsyncState';
import { api, vnd } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import type { ConsoleTab } from './registry';
import { ArbitrationPanel } from '../pages/console/ArbitrationPanel';
import { completeAftersale, getAftersaleRecords, type AftersaleRecords } from '../pages/console/adminEndpoints';
import { statusTone } from '../components/console/statusTone';

interface AdminAftersale {
  id: string;
  orderId: string;
  kind: string;
  type: string;
  status: string;
  units: number;
  refundTotalVnd: number;
}
type History = AftersaleRecords;

export function AftersalePanel({ shopId }: { shopId: string }) {
  const list = useAsync(() => api<{ items: AdminAftersale[] }>(`/test-admin/aftersale?shopId=${encodeURIComponent(shopId)}`), [shopId], 5000);
  const [msg, setMsg] = useState<string>();
  const [history, setHistory] = useState<{ id: string; data: History }>();
  const [arbitrationRef, setArbitrationRef] = useState<string>();
  async function complete(id: string) {
    try {
      await completeAftersale(shopId, id);
      setMsg(`${id}: đã hoàn tiền`);
      list.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  async function show(id: string) {
    try {
      setHistory({ id, data: await getAftersaleRecords(shopId, id) });
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  return (
    <div>
      <PageActions><button className="admin-icon-action" onClick={list.reload}><RefreshCw size={13} />Làm mới</button></PageActions>
      {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
      <AsyncState {...list} onRetry={list.reload} isEmpty={(d) => d.items.length === 0} emptyText="Shop này chưa có yêu cầu hủy hoặc trả hàng.">
        {(d) => (
          <PaginatedList items={d.items} label="yêu cầu">{(visible) => <div className="scroll"><table className="admin-data-table">
            <thead><tr><th>Yêu cầu</th><th>Đơn hàng</th><th>Loại</th><th>Số lượng</th><th>Trạng thái</th><th className="num">Hoàn tiền</th><th>Thao tác</th></tr></thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.orderId}</td>
                  <td>{r.kind} / {r.type}</td>
                  <td>{r.units}</td>
                  <td><span className="pill" data-tone={statusTone(r.status)}>{r.status}</span></td>
                  <td className="num">{vnd(r.refundTotalVnd)}</td>
                  <td><div className="admin-table-actions">
                    <button onClick={() => void show(r.id)}>Lịch sử</button>{' '}
                    {r.kind === 'RETURN' && <button type="button" data-tone="warning" onClick={() => setArbitrationRef(r.id)}>Phân xử</button>}{' '}
                    {r.status.endsWith('REQUEST_SUCCESS') ? <button data-tone="success" onClick={() => void complete(r.id)}>Hoàn tất hoàn tiền</button> : null}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table></div>}</PaginatedList>
        )}
      </AsyncState>
      {arbitrationRef && <section aria-label="Phân xử yêu cầu đã chọn"><div className="admin-section-title"><h2>Khiếu nại · {arbitrationRef}</h2><button type="button" onClick={() => setArbitrationRef(undefined)}>Đóng phân xử</button></div><ArbitrationPanel key={arbitrationRef} shopId={shopId} initialRef={arbitrationRef} /></section>}
      {history ? (
        <section className="card" aria-label="lịch sử hoàn/hủy">
          <div className="admin-section-title"><h3>Lịch sử của {history.id}</h3><button onClick={() => setHistory(undefined)}>Đóng lịch sử</button></div>
          <ul className="list">{history.data.records.map((h, i) => <li key={i}><span>{h.from ?? 'new'} → {h.to}</span><span className="muted">{h.actor} · {new Date(h.at).toLocaleString('vi-VN')}</span></li>)}</ul>
        </section>
      ) : null}
    </div>
  );
}

const tabs: ConsoleTab[] = [{ path: 'aftersale', label: 'Aftersale', order: 40, render: (c) => <AftersalePanel {...c} /> }];
export default tabs;
