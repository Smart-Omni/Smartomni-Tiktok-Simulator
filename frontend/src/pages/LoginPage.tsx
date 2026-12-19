import { useEffect, useRef, useState, type FormEvent } from 'react';
import '@/signin.css';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2, MessageCircle, ShieldCheck, ShoppingBag, Store } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import { getIdentities } from '@/lib/endpoints';
import type { Identities, Role } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';
import { defaultBuyerName, defaultMockShop, identityCity, mockCatalog, normalizeTitle } from '@/mocks';

interface Account {
  key: string;
  name: string;
  detail: string;
  email: string;
}

/** Only same-origin paths are accepted as ?next (no "//host" or absolute URLs). */
export function safeNext(next: string | null): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  return next;
}

/** Where to go after signing in: buyers back to `next`, sellers to Seller Center (or `next` inside it, or app consent). */
export function destination(role: Role, next: string | null): string {
  const inSellerCenter = next?.startsWith('/seller-center') ?? false;
  if (role === 'SELLER') return next && (inSellerCenter || next.startsWith('/seller/authorize?')) ? next : '/seller-center';
  return next && !inSellerCenter && !next.startsWith('/login') ? next : '/';
}

function nextLabel(next: string): string {
  const product = /^\/product\/([^/?#]+)/.exec(next);
  if (product) return mockCatalog.find((p) => p.id === decodeURIComponent(product[1]))?.title ?? 'sản phẩm này';
  if (next.startsWith('/cart')) return 'giỏ hàng';
  if (next.startsWith('/checkout')) return 'trang thanh toán';
  if (next.startsWith('/account')) return 'đơn hàng của bạn';
  if (next.startsWith('/seller-center')) return 'Seller Center';
  if (next.startsWith('/seller/authorize')) return 'trang ủy quyền ứng dụng';
  return 'trang bạn đang xem';
}

/**
 * Buyer to preselect: for a mock product in `next`, the first buyer of the seed shop that sells it
 * (so the product page can open the real product); otherwise the default demo buyer.
 */
export function preferredBuyerId(ids: Identities, next: string | null): string | undefined {
  const productId = next ? /^\/product\/([^/?#]+)/.exec(next)?.[1] : undefined;
  const mock = productId ? mockCatalog.find((p) => p.id === decodeURIComponent(productId)) : undefined;
  if (mock) {
    const wanted = normalizeTitle(mock.seedShop ?? defaultMockShop);
    const shop = ids.sellers.flatMap((s) => s.shops).find((x) => normalizeTitle(x.name) === wanted);
    const buyer = shop && ids.buyers.find((b) => b.shopId === shop.id);
    if (buyer) return buyer.id;
  }
  return ids.buyers.find((b) => normalizeTitle(b.name) === normalizeTitle(defaultBuyerName))?.id;
}

function toAccounts(ids: Identities): Record<Role, Account[]> {
  const detail = (shop: string, name: string) => [shop, identityCity(name)].filter(Boolean).join(' · ');
  return {
    BUYER: ids.buyers.map((b) => ({
      key: `buyer:${b.id}`,
      name: b.name,
      detail: detail('', b.name),
      email: b.email ?? '',
    })),
    SELLER: ids.sellers.map((s) => ({
      key: `seller:${s.id}`,
      name: s.name,
      detail: detail(s.shops.map((x) => x.name).join(', '), s.name),
      email: s.email ?? '',
    })),
  };
}

function SignInBrand() {
  return (
    <aside className="signin-brand-panel">
      <Link to="/" className="signin-brand"><ShieldCheck size={27} /><span>TikTok<small>SHOP SIMULATOR</small></span></Link>
      <div className="signin-brand-content">
        <div className="signin-brand-art" aria-hidden="true"><span><ShoppingBag size={35} strokeWidth={1.25} /></span><span><Store size={35} strokeWidth={1.25} /></span><span><MessageCircle size={35} strokeWidth={1.25} /></span></div>
        <h2>Mua sắm. Bán hàng.<br /><span>Luôn kết nối.</span></h2>
        <div className="signin-workspaces"><span><ShoppingBag size={15} /> Không gian người mua</span><span><Store size={15} /> Không gian người bán</span></div>
      </div>
      <div className="signin-brand-footer"><span>TikTok Shop Simulator</span><span>Một trải nghiệm liền mạch</span></div>
    </aside>
  );
}

function AccountList({
  role,
  accounts,
  value,
  onChange,
}: {
  role: Role;
  accounts: Account[];
  value: string | undefined;
  onChange: (key: string) => void;
}) {
  const accountList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    accountList.current?.querySelector('[data-selected=true]')?.scrollIntoView?.({ block: 'nearest' });
  }, [value]);
  if (accounts.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line p-5 text-center text-sm">
        <p className="text-muted-foreground">Chưa có tài khoản {role === 'BUYER' ? 'người mua' : 'người bán'} nào.</p>
        <Link to="/console" className="mt-1 inline-block font-semibold text-buyer hover:underline">
          Mở Test Console và chạy Seed
        </Link>
      </div>
    );
  }
  return (
    <div ref={accountList} className="signin-accounts"><RadioGroup value={value} onValueChange={onChange} aria-label={role === 'BUYER' ? 'Tài khoản người mua' : 'Tài khoản người bán'}>
      {accounts.map((a) => {
        const id = `account-${a.key}`;
        return (
          <label
            key={a.key}
            data-selected={a.key === value}
            htmlFor={id}
            className="signin-account"
          >
            <Avatar className="size-9">
              <AvatarFallback className="signin-account-avatar">{a.name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="signin-account-info">
              <span className="truncate text-sm font-semibold text-ink">{a.name}</span>
              {a.detail ? <span className="truncate text-xs text-muted-foreground">{a.detail}</span> : null}
            </span>
            <RadioGroupItem id={id} value={a.key} />
          </label>
        );
      })}
    </RadioGroup></div>
  );
}

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [tab, setTab] = useState<Role>(params.get('role') === 'seller' ? 'SELLER' : 'BUYER');
  const [picked, setPicked] = useState<Partial<Record<Role, string>>>({});
  /** What was typed in the email field; without it the field shows the selected account's email. */
  const [typed, setTyped] = useState<Partial<Record<Role, string>>>({});
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const ids = useAsync(getIdentities, []);
  const { signIn } = useAuth();
  const navigate = useNavigate();

  const accounts = ids.data ? toAccounts(ids.data) : { BUYER: [], SELLER: [] };
  const preferred = ids.data ? preferredBuyerId(ids.data, next) : undefined;
  const fallback = tab === 'BUYER' && preferred ? `buyer:${preferred}` : accounts[tab][0]?.key;
  const selectedKey = picked[tab] ?? fallback;
  const picking = accounts[tab].find((a) => a.key === selectedKey);
  const email = typed[tab] ?? picking?.email ?? '';
  const selected = typed[tab] === undefined ? picking : accounts[tab].find((a) => a.email === email.trim().toLowerCase());
  const ready = email.trim() !== '' && password !== '' && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      const s = await signIn({ role: tab, email: email.trim(), password });
      navigate(destination(s.role, next), { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="signin-page theme-seller font-sans">
      <main className="signin-main">
        <SignInBrand />
        <section className="signin-form-panel">
          <div className="signin-form-content">
            <header className="signin-heading"><span>CHÀO MỪNG TRỞ LẠI</span><h1>Đăng nhập</h1><p>Chọn không gian làm việc và tài khoản của bạn.</p></header>
            {next ? (
              <div className="signin-destination">
                {next.startsWith('/product/') ? 'Đăng nhập để mua hàng.' : 'Đăng nhập để tiếp tục.'} Bạn sẽ quay lại{' '}
                <strong>{nextLabel(next)}</strong> sau khi đăng nhập.
              </div>
            ) : null}
            <Tabs value={tab} onValueChange={(v) => { setTab(v as Role); setError(undefined); }} className="signin-tabs">
              <TabsList className="signin-roles">
                <TabsTrigger value="BUYER"><ShoppingBag size={16} /> Người mua</TabsTrigger>
                <TabsTrigger value="SELLER"><Store size={16} /> Người bán</TabsTrigger>
              </TabsList>
              {(['BUYER', 'SELLER'] as const).map((role) => (
                <TabsContent key={role} value={role} className="signin-account-panel">
                  <div className="signin-account-label"><span>Chọn tài khoản</span>{ids.data && <span>{accounts[role].length} tài khoản</span>}</div>
                  {ids.loading && !ids.data ? (
                    <div className="flex flex-col gap-2" role="status" aria-label="Đang tải tài khoản">
                      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[62px] rounded-xl" />)}
                    </div>
                  ) : ids.error && !ids.data ? (
                    <Alert variant="destructive">
                      <AlertDescription>
                        <p>Không tải được tài khoản demo: {ids.error.message}</p>
                        <Button variant="outline" size="sm" className="mt-1" onClick={ids.reload}>Thử lại</Button>
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <AccountList role={role} accounts={accounts[role]} value={selected?.key ?? ''} onChange={(k) => { setPicked((p) => ({ ...p, [role]: k })); setTyped((t) => ({ ...t, [role]: undefined })); setError(undefined); }} />
                  )}
                </TabsContent>
              ))}
            </Tabs>
            <form onSubmit={submit}>
              <div className="signin-fields">
                <label>Email<Input type="email" autoComplete="username" value={email} onChange={(e) => setTyped((t) => ({ ...t, [tab]: e.target.value }))} /></label>
                <label>Mật khẩu<Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              </div>
              {error ? <Alert variant="destructive" className="mt-3"><AlertDescription>{error}</AlertDescription></Alert> : null}
              <Button type="submit" className="signin-submit" disabled={!ready}>
                <span>{busy ? 'Đang đăng nhập...' : selected ? `Đăng nhập với ${selected.name}` : 'Đăng nhập'}</span>{busy ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
              </Button>
            </form>
            <Link to="/" className="signin-guest">Tiếp tục xem với tư cách khách<ArrowRight size={13} /></Link>
          </div>
          <div className="signin-form-footer"><ShieldCheck size={13} /><span>Tài khoản demo · Mật khẩu: 123</span></div>
        </section>
      </main>
    </div>
  );
}
