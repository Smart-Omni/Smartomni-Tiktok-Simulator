import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Link2, LockKeyhole, Store, UserRound } from 'lucide-react';
import tiktokShopLogo from '@/assets/tiktok-shop-logo.svg';
import '../authorize.css';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { AsyncState } from '../components/AsyncState';
import { loginUrl } from '../components/RequireRole';
import { api, ApiError } from '../lib/api';
import { forgetSharedSeller, sharedSeller } from '../lib/session';
import { useAsync } from '../lib/useAsync';

interface Consent {
  app: { appKey: string; name: string };
  shop: { id: string; name: string; region: string; currency: string };
  scopes: string[];
  redirectUri: string;
  state: string | null;
}

const permissionNames: Record<string, string> = {
  authorized_shops: 'Shop đã kết nối', product: 'Sản phẩm', order: 'Đơn hàng',
  event: 'Webhook & sự kiện', inventory: 'Tồn kho', conversation: 'Tin nhắn khách hàng',
  fulfillment: 'Giao hàng & vận chuyển', promotion: 'Khuyến mãi', aftersale: 'Trả hàng & hoàn tiền',
  finance: 'Tài chính & đối soát',
};

function Permissions({ scopes }: { scopes: string[] }) {
  const groups = new Map<string, { title: string; actions: Set<string> }>();
  for (const scope of scopes) {
    const [, resource, action] = /^sim\.([^.]+)\.(read|write|manage)$/.exec(scope) ?? [];
    const key = resource && permissionNames[resource] ? resource : scope;
    const group = groups.get(key) ?? { title: permissionNames[key] ?? scope, actions: new Set<string>() };
    if (action && permissionNames[key]) group.actions.add(action === 'read' ? 'Xem' : action === 'write' ? 'Sửa' : 'Quản lý');
    groups.set(key, group);
  }
  return <>
    <ul className="consent-permissions">{[...groups].map(([key, group]) => <li key={key}>
      <span className="consent-check"><Check size={14} aria-hidden="true" /></span>
      <div><strong>{group.title}</strong><span>{[...group.actions].join(' & ') || 'Quyền được yêu cầu'}</span></div>
    </li>)}</ul>
    {scopes.length > 0 && <details className="consent-scope-details"><summary>Xem mã định danh quyền <ChevronDown size={14} aria-hidden="true" /></summary><ul>{scopes.map(scope => <li key={scope}><code>{scope}</code></li>)}</ul></details>}
  </>;
}

/**
 * Seller consent page (simulator-defined URL: /seller/authorize?app_key=&state=[&redirect_uri=]). The real TikTok
 * authorization URL is unsupported in the contract. Only the shop of the signed-in seller can be authorized. The browser never builds the redirect: the API returns the URL
 * (registered redirect URI only, code/error plus the echoed state) and this page just navigates to it.
 */
export function AuthorizePage({ navigate = (url: string) => window.location.assign(url) }: { navigate?: (url: string) => void }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const [session] = useState(sharedSeller);
  const appKey = params.get('app_key') ?? '';
  if (!appKey) return <div className="state state-error" role="alert">Thiếu app_key. Hãy bắt đầu kết nối từ SmartOmni.</div>;
  const signInUrl = loginUrl(location.pathname + location.search, 'SELLER');
  if (!session) return <Navigate to={signInUrl} replace />;
  return (
    <Consent
      sessionToken={session.sessionToken}
      signInUrl={signInUrl}
      appKey={appKey}
      state={params.get('state') ?? undefined}
      redirectUri={params.get('redirect_uri') ?? undefined}
      navigate={navigate}
    />
  );
}

function Consent(props: { sessionToken: string; signInUrl: string; appKey: string; state?: string; redirectUri?: string; navigate: (url: string) => void }) {
  const { sessionToken, appKey, state, redirectUri, navigate } = props;
  const query = new URLSearchParams({ app_key: appKey });
  if (state) query.set('state', state);
  if (redirectUri) query.set('redirect_uri', redirectUri);
  const [expired, setExpired] = useState(false);
  /** A rejected session means nobody is signed in any more. */
  const onError = (e: unknown): never => {
    if (e instanceof ApiError && e.status === 401) {
      forgetSharedSeller(sessionToken);
      setExpired(true);
    }
    throw e;
  };
  const ctx = useAsync(() => api<Consent>(`/demo/authorization/consent?${query.toString()}`, { demoSession: sessionToken }).catch(onError), [sessionToken, appKey, state, redirectUri]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  const decide = async (decision: 'accept' | 'deny') => {
    setBusy(true);
    setErr(undefined);
    try {
      const res = await api<{ redirectUrl: string }>('/demo/authorization/consent', {
        method: 'POST',
        demoSession: sessionToken,
        body: { app_key: appKey, state, redirect_uri: redirectUri, decision },
      }).catch(onError);
      navigate(res.redirectUrl);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  if (expired) return <Navigate to={props.signInUrl} replace />;

  return (
    <div className="consent-page">
      <header className="consent-topbar"><Link to="/seller-center" className="consent-brand" aria-label="TikTok Shop SELLER AUTHORIZATION"><span className="consent-brand-logo"><img src={tiktokShopLogo} alt="TikTok Shop" /></span><span>Ủy quyền người bán<small>KẾT NỐI TIKTOK SHOP</small></span></Link><span className="consent-environment">Môi trường simulator</span></header>
      <div className="consent-heading"><span className="consent-eyebrow">KẾT NỐI KHÔNG GIAN LÀM VIỆC</span><h1>Một kết nối. Nhiều khả năng hơn.</h1><p>Xem các quyền bên dưới để kết nối shop với SmartOmni.</p></div>
      {err ? <div className="state state-error" role="alert">{err}</div> : null}
      <AsyncState {...ctx} onRetry={ctx.reload}>
        {(d) => (
          <section className="consent-card" aria-label="Ủy quyền kết nối shop">
            <aside className="consent-overview">
              <span className="consent-eyebrow">KẾT NỐI ỨNG DỤNG</span>
              <h2>Kết nối với<br />{d.app.name}</h2>
              <p>Đưa việc vận hành shop về cùng một nơi.</p>
              <div className="consent-shop"><span className="consent-store-icon"><Store size={20} aria-hidden="true" /></span><div><small>BẠN ĐANG KẾT NỐI</small><strong>{d.shop.name}</strong><span>{d.shop.region} · {d.shop.currency}</span></div></div>
              <Link className="consent-switch" to={props.signInUrl}><UserRound size={16} aria-hidden="true" /><span>Đăng nhập người bán khác</span><ArrowRight size={14} aria-hidden="true" /></Link>
              <div className="consent-overview-note"><Link2 size={16} aria-hidden="true" /><span>Quyền truy cập áp dụng cho shop ở trên.</span></div>
            </aside>
            <div className="consent-review">
              <div className="consent-section-heading"><span className="consent-step">01 / XEM QUYỀN TRUY CẬP</span><LockKeyhole size={18} aria-hidden="true" /></div>
              <h2>Bạn là người quyết định.</h2>
              <p className="consent-intro">{d.app.name} muốn truy cập shop của bạn với các quyền sau.</p>
              <h3>Các quyền được yêu cầu</h3>
              {d.scopes.length === 0 ? (
                <p className="muted">Ứng dụng này chưa cấu hình scope.</p>
              ) : (
                <Permissions scopes={d.scopes} />
              )}
              <details className="consent-return"><summary><Link2 size={14} aria-hidden="true" /><span>Địa chỉ chuyển hướng</span><ChevronDown size={14} aria-hidden="true" /></summary><p>Sau khi quyết định, bạn sẽ được chuyển đến:</p><code>{d.redirectUri}</code></details>
              <div className="consent-actions" aria-busy={busy}>
                <button className="consent-deny" title="Hủy kết nối và quay về SmartOmni" disabled={busy} onClick={() => void decide('deny')}><ArrowLeft size={16} aria-hidden="true" />Quay về SmartOmni</button>
                <button className="consent-accept" disabled={busy} onClick={() => void decide('accept')}>Cho phép <ArrowRight size={16} aria-hidden="true" /></button>
              </div>
              {busy && <p className="consent-progress" role="status">Đang xử lý quyết định của bạn…</p>}
            </div>
          </section>
        )}
      </AsyncState>
      <footer className="consent-footer"><LockKeyhole size={13} aria-hidden="true" /><span>Chỉ dùng trong simulator · Tên quyền chỉ để minh họa, không phải scope chính thức của TikTok Shop.</span></footer>
    </div>
  );
}
