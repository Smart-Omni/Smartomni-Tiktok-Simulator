import { PaginatedList } from '../../components/console/PaginatedList';
import { useState } from 'react';
import { AsyncState } from '../../components/AsyncState';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import { statusTone } from '../../components/console/statusTone';
import { PageActions } from '../../components/console/PageActions';

interface TokenView {
  id: string;
  appKey: string;
  shopName: string;
  scopes: string[];
  status: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  accessExpired: boolean;
  refreshExpired: boolean;
  revokedAt: string | null;
}

/** Authorization state of the selected shop. Only metadata: token values and hashes are never available here. */
export function TokensPanel({ shopId }: { shopId: string }) {
  const tokens = useAsync(() => api<{ items: TokenView[] }>(`/test-admin/tokens?shopId=${encodeURIComponent(shopId)}`), [shopId], 5000);
  const [msg, setMsg] = useState<string>();

  const act = async (path: string, body?: unknown) => {
    try {
      await api(path, { method: 'POST', body: body ?? {} });
      setMsg(undefined);
      tokens.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <div>
      {msg ? <div className="state state-error" role="alert">{msg}</div> : null}
      <PageActions>
        <button data-tone="warning" disabled={!shopId} onClick={() => void act('/test-admin/authorization-codes/expire', { shopId })}>Làm hết hạn các authorization code chưa dùng</button>
      </PageActions>
      <AsyncState {...tokens} onRetry={tokens.reload} isEmpty={(d) => d.items.length === 0} emptyText="Shop này chưa có ủy quyền.">
        {(d) => (
          <PaginatedList items={d.items} label="ủy quyền" initialPageSize={5}>{(visible) => <div>
            {visible.map((t) => (
              <article key={t.id} className="card">
                <h3>{t.appKey} <span className="pill" data-tone={statusTone(t.status)}>{t.status}</span></h3>
                <div className="muted">
                  Access token {t.accessExpired ? 'ĐÃ HẾT HẠN' : 'hết hạn lúc'} {new Date(t.accessExpiresAt).toLocaleString('vi-VN')} / refresh token {t.refreshExpired ? 'ĐÃ HẾT HẠN' : 'hết hạn lúc'} {new Date(t.refreshExpiresAt).toLocaleString('vi-VN')}
                  {t.revokedAt ? ` / thu hồi ${new Date(t.revokedAt).toLocaleString('vi-VN')}` : ''}
                </div>

                <div className="admin-token-actions">
                  <button data-tone="warning" disabled={t.status !== 'ACTIVE'} onClick={() => void act(`/test-admin/tokens/${t.id}/expire-access`)}>Làm hết hạn access token</button>
                  <button data-tone="warning" disabled={t.status !== 'ACTIVE'} onClick={() => void act(`/test-admin/tokens/${t.id}/expire-refresh`)}>Làm hết hạn refresh token</button>
                  <button data-tone="danger" disabled={t.status !== 'ACTIVE'} onClick={() => { if (window.confirm('Thu hồi ủy quyền này? SmartOmni sẽ phải xin ủy quyền shop lại.')) void act(`/test-admin/tokens/${t.id}/revoke`); }}>Thu hồi ủy quyền</button>
                </div>
                <details className="admin-token-scopes"><summary>Scope đã cấp ({t.scopes.length})</summary><div className="admin-scope-grid">
                  {t.scopes.map((s) => (
                    <button data-tone="danger" key={s} onClick={() => void act(`/test-admin/tokens/${t.id}/remove-scope`, { scope: s })}>Xóa {s}</button>
                  ))}
                </div></details>
              </article>
            ))}
          </div>}</PaginatedList>
        )}
      </AsyncState>
    </div>
  );
}
