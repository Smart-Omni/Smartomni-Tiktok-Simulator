import { PaginatedList } from '../../components/console/PaginatedList';
import { useState, type FormEvent } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import { AsyncState } from '../../components/AsyncState';
import { useAsync } from '../../lib/useAsync';
import { vnd } from '../../lib/api';
import { createSandboxOrders, getSandboxProducts, type SandboxProducts, type SandboxResult } from './adminEndpoints';

export function SandboxPanel({ shopId }: { shopId: string }) {
  const catalog = useAsync(() => getSandboxProducts(shopId), [shopId]);
  return <AsyncState {...catalog} onRetry={catalog.reload} isEmpty={(d) => d.products.length === 0} emptyText="Không có sản phẩm đang bán với SKU bình thường. Hãy chuẩn bị sản phẩm ở Shop & kịch bản trước.">{(data) => <SandboxForm shopId={shopId} catalog={data} onCreated={catalog.reload} />}</AsyncState>;
}

function SandboxForm({ shopId, catalog, onCreated }: { shopId: string; catalog: SandboxProducts; onCreated: () => void }) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Record<string, number>>({});
  const [count, setCount] = useState(1);
  const [pay, setPay] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<SandboxResult>();
  const rows = catalog.products.flatMap((p) => p.sku_list.map((s) => ({ ...s, productId: p.product_id, title: p.title })));
  const selected = rows.filter((r) => r.id in items);
  const shown = rows.filter((r) => `${r.title} ${r.seller_sku} ${r.id}`.toLowerCase().includes(query.toLowerCase()));
  const valid = selected.length > 0 && selected.length <= 20 && Number.isInteger(count) && count >= 1 && count <= catalog.limits.max_order_count && selected.every((r) => Number.isInteger(items[r.id]) && items[r.id] >= 1 && items[r.id] <= catalog.limits.max_quantity_per_sku && items[r.id] * count <= r.stock_count);
  const total = selected.reduce((sum, r) => sum + r.price * items[r.id], 0);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      setResult(await createSandboxOrders({ shopId, order_count: count, pay, items: selected.map((r) => ({ product_id: r.productId, sku_id: r.id, quantity: items[r.id] })) }));
      onCreated();
    } catch (e) {
      setError(`${(e as Error).message}. Hãy kiểm tra mục Đơn hàng trước khi tạo loạt khác; một số đơn có thể đã được tạo.`);
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="admin-sandbox">
      <div className="admin-sandbox-layout">
        <section className="admin-surface">
          <div className="admin-section-title"><h2>Chọn sản phẩm</h2><span>{selected.length} / 20 SKU đã chọn</span></div>
          <label className="admin-search"><Search size={16} /><input aria-label="Tìm sản phẩm sandbox" placeholder="Tìm sản phẩm, SKU người bán hoặc mã SKU" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <PaginatedList key={query} items={shown} label="SKU">{(visible) => <div className="admin-catalog-scroll"><table><thead><tr><th>Chọn</th><th>Sản phẩm / SKU</th><th>Đơn giá</th><th>Tồn kho</th><th>SL / đơn</th></tr></thead><tbody>{visible.map((r) => <tr key={r.id}>
            <td><input type="checkbox" aria-label={`Chọn ${r.seller_sku}`} checked={r.id in items} disabled={busy || r.stock_count === 0 || (!(r.id in items) && selected.length >= 20)} onChange={(e) => setItems((prev) => { const next = { ...prev }; if (e.target.checked) next[r.id] = 1; else delete next[r.id]; return next; })} /></td>
            <td><strong>{r.title}</strong><small>{r.seller_sku}</small></td><td>{vnd(r.price)}</td><td>{r.stock_count}</td>
            <td><input type="number" min={1} max={catalog.limits.max_quantity_per_sku} aria-label={`Số lượng ${r.seller_sku}`} disabled={busy || !(r.id in items)} value={items[r.id] ?? 1} onChange={(e) => setItems((prev) => ({ ...prev, [r.id]: Number(e.target.value) }))} />{r.id in items && items[r.id] * count > r.stock_count ? <small className="admin-error-text">Không đủ tồn kho cho loạt đơn này</small> : null}</td>
          </tr>)}</tbody></table>{!shown.length && <div className="state state-empty">Không có sản phẩm phù hợp.</div>}</div>}</PaginatedList>
        </section>
        <section className="admin-surface admin-batch-summary">
          <h2>Cài đặt loạt đơn</h2>
          <label>Số đơn hàng<input type="number" min={1} max={catalog.limits.max_order_count} value={count} disabled={busy} onChange={(e) => setCount(Number(e.target.value))} /></label>
          <p className="muted">Tối đa {catalog.limits.max_order_count} đơn; {catalog.limits.max_quantity_per_sku} sản phẩm mỗi SKU trong một đơn.</p>
          <label className="admin-check"><input type="checkbox" checked={pay} disabled={busy} onChange={(e) => setPay(e.target.checked)} /> Giả lập thanh toán sau khi đặt</label>
          <dl className="admin-summary-list"><div><dt>SKU đã chọn</dt><dd>{selected.length}</dd></div><div><dt>Sản phẩm mỗi đơn</dt><dd>{selected.reduce((n, r) => n + items[r.id], 0)}</dd></div><div><dt>Tiền hàng / đơn</dt><dd>{vnd(total)}</dd></div><div><dt>Trạng thái đơn ban đầu</dt><dd>{pay ? 'AWAITING_SHIPMENT' : 'UNPAID'}</dd></div></dl>
          <p className="muted">Tiền hàng chưa gồm phí vận chuyển và các điều chỉnh khi đặt hàng.</p>
          <p className="muted">Nếu loạt đơn lỗi một phần, các đơn thành công vẫn được giữ.</p>
          <button className="admin-primary" type="submit" disabled={!valid || busy}>{busy ? 'Đang tạo đơn…' : result ? 'Tạo loạt khác' : 'Tạo đơn test'}</button>
        </section>
      </div>
      {error && <div className="state state-error" role="alert">{error}</div>}
      {result && <section className="admin-surface" aria-label="Kết quả loạt đơn"><div className="admin-section-title"><h2><CheckCircle2 size={18} /> Kết quả loạt đơn</h2><span>{result.created.length} đã tạo · {result.failed.length} lỗi</span></div>
        {result.created.length > 0 && <PaginatedList items={result.created} label="đơn hàng">{(visible) => <div className="scroll"><table><thead><tr><th>Mã đơn hàng</th><th>Trạng thái</th></tr></thead><tbody>{visible.map((o) => <tr key={o.order_id}><td>{o.order_id}</td><td><span className="pill ok">{o.status}</span></td></tr>)}</tbody></table></div>}</PaginatedList>}
        {result.failed.map((f) => <div className="state state-error" key={f.index}>Đơn hàng {f.index + 1}: {f.error}</div>)}
        {result.request_id && <p className="muted">Request ID: {result.request_id}</p>}
      </section>}
    </form>
  );
}
