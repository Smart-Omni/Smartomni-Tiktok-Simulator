import { PageActions } from '../../components/console/PageActions';
import { Plus, RefreshCw } from 'lucide-react';
import { PaginatedList } from '../../components/console/PaginatedList';
import { useState } from 'react';
import { AsyncState } from '../../components/AsyncState';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';

interface Fault {
  id: string;
  shopId: string | null;
  target: string;
  kind: string;
  pathMatch: string | null;
  params: Record<string, unknown>;
  remaining: number | null;
}

export function FaultsPanel({ shopId }: { shopId: string }) {
  const faults = useAsync(() => api<{ items: Fault[] }>('/test-admin/faults'), [], 5000);
  const [target, setTarget] = useState<'WEBHOOK' | 'API'>('WEBHOOK');
  const [kind, setKind] = useState('HTTP_ERROR');
  const [pathMatch, setPathMatch] = useState('');
  const [status, setStatus] = useState('500');
  const [delayMs, setDelayMs] = useState('1000');
  const [holdMs, setHoldMs] = useState('5000');
  const [remaining, setRemaining] = useState('1');
  const [global, setGlobal] = useState(false);
  const [msg, setMsg] = useState<string>();
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const holdValid = /^\d+$/.test(holdMs) && Number(holdMs) <= 600000;
  const canCreate = !creating && (global || !!shopId) && (kind !== 'REORDER' || (target === 'WEBHOOK' && holdValid));

  const create = async () => {
    if (!canCreate) return;
    setCreating(true);
    try {
      await api('/test-admin/faults', {
        method: 'POST',
        body: {
          shopId: global ? null : shopId,
          target,
          kind,
          pathMatch: pathMatch || null,
          params: kind === 'HTTP_ERROR' ? { status: Number(status) } : kind === 'DELAY' ? { delayMs: Number(delayMs) } : kind === 'REORDER' ? { holdMs: Number(holdMs) } : {},
          remaining: remaining ? Number(remaining) : null,
        },
      });
      setMsg(undefined);
      faults.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setCreating(false);
    }
  };
  const remove = async (id: string) => {
    if (!window.confirm('Xóa luật lỗi này? Request sẽ hết lỗi ngay.')) return;
    await api(`/test-admin/faults/${id}`, { method: 'DELETE' });
    faults.reload();
  };

  return (
    <div>
      <PageActions><button className="admin-icon-action" onClick={faults.reload}><RefreshCw size={13} />Làm mới</button><button className="admin-primary admin-icon-action" aria-expanded={showForm} onClick={() => setShowForm((open) => !open)}><Plus size={14} />Lỗi mới</button></PageActions>
      {showForm && <div className="card">
        <h3>Tạo lỗi giả lập</h3>
        <div className="admin-fields-grid">
          <label>Đối tượng <select value={target} onChange={(e) => { setTarget(e.target.value as 'WEBHOOK' | 'API'); if (kind === 'REORDER' && e.target.value === 'API') setKind('HTTP_ERROR'); }}><option>WEBHOOK</option><option>API</option></select></label>
          <label>Loại <select value={kind} onChange={(e) => setKind(e.target.value)}><option>HTTP_ERROR</option><option>DELAY</option><option>DROP</option><option>DUPLICATE</option><option disabled={target !== 'WEBHOOK'}>REORDER</option><option>TIMEOUT_BEFORE_WRITE</option><option>TIMEOUT_AFTER_WRITE</option><option>APP_ERROR_200</option></select></label>
          <label>{target === 'WEBHOOK' ? 'Topic' : 'Tiền tố đường dẫn'} <input value={pathMatch} onChange={(e) => setPathMatch(e.target.value)} placeholder="(bất kỳ)" /></label>
          {kind === 'HTTP_ERROR' ? <label>Trạng thái <input size={4} value={status} onChange={(e) => setStatus(e.target.value)} /></label> : null}
          {kind === 'DELAY' ? <label>Độ trễ (ms) <input size={6} value={delayMs} onChange={(e) => setDelayMs(e.target.value)} /></label> : null}
          {kind === 'REORDER' ? <label>Giữ (ms) <input type="number" min={0} max={600000} step={1} value={holdMs} aria-invalid={!holdValid} onChange={(e) => setHoldMs(e.target.value)} /></label> : null}
          {kind === 'REORDER' && !holdValid && <p role="alert">Thời gian giữ phải là số nguyên từ 0 đến 600000 ms.</p>}
          <label>Số lần <input size={4} value={remaining} onChange={(e) => setRemaining(e.target.value)} placeholder="không giới hạn" /></label>
          <label className="admin-check"><input type="checkbox" checked={global} onChange={(e) => setGlobal(e.target.checked)} /> mọi shop</label>
          <button className="admin-primary" onClick={create} disabled={!canCreate}>{creating ? 'Đang thêm…' : 'Thêm lỗi'}</button>
        </div>
        {msg ? <div className="state state-error" role="alert">{msg}</div> : null}
      </div>}
      <AsyncState {...faults} onRetry={faults.reload} isEmpty={(d) => d.items.length === 0} emptyText="Không có lỗi nào đang bật.">
        {(d) => (
          <PaginatedList items={d.items} label="luật">{(visible) => <div className="scroll"><table className="admin-data-table">
            <thead><tr><th>Đối tượng</th><th>Loại</th><th>Điều kiện</th><th>Tham số</th><th>Số lần còn lại</th><th>Phạm vi</th><th>Thao tác</th></tr></thead>
            <tbody>
              {visible.map((f) => (
                <tr key={f.id}><td>{f.target}</td><td>{f.kind}</td><td>{f.pathMatch ?? '(bất kỳ)'}</td><td><code>{JSON.stringify(f.params)}</code></td><td>{f.remaining ?? 'không giới hạn'}</td><td>{f.shopId ? 'shop' : 'mọi shop'}</td><td><button data-tone="danger" onClick={() => remove(f.id)}>Xóa</button></td></tr>
              ))}
            </tbody>
          </table></div>}</PaginatedList>
        )}
      </AsyncState>
    </div>
  );
}
