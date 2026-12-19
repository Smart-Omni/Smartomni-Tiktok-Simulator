import { useState } from 'react';
import { api } from '../../lib/api';
import type { ShopSummary } from './types';

interface Plan {
  scope: string;
  shopId: string | null;
  description: string;
  affects: Record<string, number>;
  database: string;
  confirmationToken: string;
  expiresAt: string;
}

const SCOPES = ['LOGS', 'WEBHOOKS', 'SHOP', 'ALL'] as const;

/** Two-step reset: prepare shows exactly what will be deleted, then the operator must type the scope to confirm. */
export function ResetPanel({ shops, defaultShopId, onDone }: { shops: ShopSummary[]; defaultShopId: string; onDone: () => void }) {
  const [scope, setScope] = useState<(typeof SCOPES)[number]>('LOGS');
  const [shopId, setShopId] = useState(defaultShopId);
  const [plan, setPlan] = useState<Plan>();
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const phrase = `RESET ${scope}`;

  const prepare = async () => {
    setBusy(true);
    setMsg(undefined);
    setTyped('');
    try {
      setPlan(await api<Plan>('/test-admin/reset/prepare', { method: 'POST', body: { scope, ...(scope === 'SHOP' ? { shopId: shopId || defaultShopId } : {}) } }));
    } catch (e) {
      setPlan(undefined);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const execute = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      const r = await api<{ deleted: Record<string, number> }>('/test-admin/reset', {
        method: 'POST',
        body: { scope: plan.scope, shopId: plan.shopId ?? undefined, confirmationToken: plan.confirmationToken },
      });
      setMsg(`Đã xóa phạm vi ${plan.scope}. Đã xóa: ${JSON.stringify(r.deleted)}`);
      setPlan(undefined);
      setTyped('');
      onDone();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="card">
        <div className="admin-log-filters admin-reset-fields">
        <label>Phạm vi{' '}
          <select value={scope} onChange={(e) => { setScope(e.target.value as (typeof SCOPES)[number]); setPlan(undefined); }}>
            {SCOPES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>{' '}
        {scope === 'SHOP' ? (
          <label>Shop{' '}
            <select value={shopId || defaultShopId} onChange={(e) => { setShopId(e.target.value); setPlan(undefined); }}>
              {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        ) : null}{' '}
        <button className="admin-primary" onClick={prepare} disabled={busy || (scope === 'SHOP' && shops.length === 0)}>Xem tác động</button></div>
      </div>
      {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
      {plan ? (
        <div className="card danger admin-reset-confirmation">
          <h3>Xác nhận xóa {plan.scope}</h3>
          <p>{plan.description}</p>
          <p className="muted">Cơ sở dữ liệu: <code>{plan.database}</code>. Sẽ xóa: <code>{JSON.stringify(plan.affects)}</code>. Token có hiệu lực đến {plan.expiresAt}.</p>
          <label>Nhập <code>{phrase}</code> để mở khóa{' '}
            <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Cụm từ xác nhận" />
          </label>{' '}
          <button className="danger-btn" disabled={busy || typed !== phrase} onClick={execute}>Thực hiện xóa</button>
        </div>
      ) : null}
    </div>
  );
}
