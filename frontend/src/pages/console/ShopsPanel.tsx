import { useState } from 'react';
import { AsyncState } from '../../components/AsyncState';
import { api } from '../../lib/api';
import { useAsync, type AsyncResult } from '../../lib/useAsync';
import type { ShopSummary } from './types';
import { PaginatedList } from '../../components/console/PaginatedList';

/** POST /test-admin/catalog/bulk: ACTIVATE products with priced SKUs (fake data), also used by Seller Center Products. */
export function BulkProductsForm({ shopId, shopName, onCreated }: { shopId: string; shopName: string; onCreated: (message: string) => void }) {
  const [count, setCount] = useState('50');
  const [skus, setSkus] = useState('2');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const whole = (value: string, max: number) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;
  const valid = whole(count, 500) && whole(skus, 5);
  async function create() {
    if (!valid || busy) return;
    setBusy(true); setError('');
    try {
      const r = await api<{ created: number; totalProducts: number }>('/test-admin/catalog/bulk', { method: 'POST', body: { shopId, count: Number(count), skusPerProduct: Number(skus) } });
      onCreated(`Đã thêm ${r.created} sản phẩm vào ${shopName} (shop có ${r.totalProducts} sản phẩm).`);
    } catch (e) {
      setError(`${(e as Error).message}. Hãy kiểm tra danh mục của shop trước khi gửi lại: một số sản phẩm có thể đã được tạo.`);
    } finally { setBusy(false); }
  }
  return <form className="admin-scenario-form" aria-label={`Tạo sản phẩm test cho ${shopName}`} onSubmit={(e) => { e.preventDefault(); void create(); }}>
    <fieldset className="admin-fields-grid" disabled={busy}>
      <label>Số sản phẩm cần tạo<input type="number" required min={1} max={500} step={1} value={count} onChange={(e) => setCount(e.target.value)} /></label>
      <label>Số SKU mỗi sản phẩm<input type="number" required min={1} max={5} step={1} value={skus} onChange={(e) => setSkus(e.target.value)} /></label>
      {!valid && <p role="alert">Chọn 1–500 sản phẩm và 1–5 SKU mỗi sản phẩm, là số nguyên.</p>}
      <button disabled={!valid}>{busy ? 'Đang thêm sản phẩm…' : `Thêm ${count || '0'} sản phẩm test`}</button>
    </fieldset>
    {error && <p className="state state-error" role="alert">{error}</p>}
  </form>;
}

/**
 * Scenario of one shop (GET /test-admin/shops, POST /test-admin/shops/:shopId/scenario), used by Seller Center Shop.
 * A scenario changes how the TikTok router answers for this shop.
 */
export function ShopScenarioPanel({ shopId }: { shopId: string }) {
  const shops = useAsync(() => api<{ items: ShopSummary[] }>('/test-admin/shops'), []);
  const [msg, setMsg] = useState<{ text: string; failed: boolean }>();
  const [busy, setBusy] = useState(false);
  const activate = async (key: string) => {
    setBusy(true);
    try {
      await api(`/test-admin/shops/${encodeURIComponent(shopId)}/scenario`, { method: 'POST', body: { key } });
      setMsg({ text: `Đã kích hoạt kịch bản "${key}".`, failed: false });
      shops.reload();
    } catch (e) {
      setMsg({ text: (e as Error).message, failed: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <AsyncState {...shops} onRetry={shops.reload}>
      {(d) => {
        const s = d.items.find((x) => x.id === shopId);
        if (!s) return <div className="state state-empty">Shop này không có trong danh sách của simulator.</div>;
        const active = s.scenarios.find((x) => x.id === s.activeScenarioId);
        return (
          <article className="card admin-shop-card">
            {msg ? <div className={msg.failed ? 'state state-error' : 'state state-empty'} role={msg.failed ? 'alert' : 'status'}>{msg.text}</div> : null}
            <h3>{s.name}</h3>
            <div className="muted">{s.region} / {s.currency}<span className="admin-shop-id">TikTok shop ID {s.tiktokShopId}</span></div>
            <div className="muted">{s.counts.products} sản phẩm, {s.counts.buyers} người mua, {s.counts.webhookJobs} job webhook</div>
            <label className="admin-shop-scenario">
              Kịch bản{' '}
              <select aria-label="Kịch bản" value={s.activeScenarioId ?? ''} disabled={busy} onChange={(e) => { const sc = s.scenarios.find((x) => x.id === e.target.value); if (sc) void activate(sc.key); }}>
                {s.scenarios.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
              </select>
            </label>
            <div className="muted admin-scenario-description">{active?.description}</div>
          </article>
        );
      }}
    </AsyncState>
  );
}

export function ShopsPanel({ shops }: { shops: AsyncResult<{ items: ShopSummary[] }> }) {
  const [msg, setMsg] = useState<string>();
  const activate = async (shopId: string, key: string) => {
    try {
      await api(`/test-admin/shops/${shopId}/scenario`, { method: 'POST', body: { key } });
      setMsg(`Đã kích hoạt kịch bản "${key}".`);
      shops.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <AsyncState {...shops} onRetry={shops.reload} isEmpty={(d) => d.items.length === 0} emptyText="Chưa có shop. Hãy chạy Seed ở mục Trạng thái.">
      {(d) => (
        <div>
          {msg ? <div className="state state-empty">{msg}</div> : null}
          <PaginatedList items={d.items} label="shop" initialPageSize={6}>{(visible) => <div className="admin-shops-grid">
            {visible.map((s) => (
              <article key={s.id} className="card admin-shop-card">
                <h3>{s.name}</h3>
                <div className="muted">{s.region} / {s.currency}<span className="admin-shop-id">TikTok shop ID {s.tiktokShopId}</span></div>
                <div className="muted">{s.counts.products} sản phẩm, {s.counts.buyers} người mua, {s.counts.webhookJobs} job webhook</div>
                <label className="admin-shop-scenario">
                  Kịch bản{' '}
                  <select value={s.activeScenarioId ?? ''} onChange={(e) => { const sc = s.scenarios.find((x) => x.id === e.target.value); if (sc) void activate(s.id, sc.key); }}>
                    {s.scenarios.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
                  </select>
                </label>
                <div className="muted admin-scenario-description">{s.scenarios.find((x) => x.id === s.activeScenarioId)?.description}</div>
                <BulkProductsForm shopId={s.id} shopName={s.name} onCreated={(message) => { setMsg(message); shops.reload(); }} />
              </article>
            ))}
          </div>}</PaginatedList>
        </div>
      )}
    </AsyncState>
  );
}
