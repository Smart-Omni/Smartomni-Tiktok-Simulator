import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Compass, Ellipsis, Package, Search, ShoppingCart, Store, type LucideIcon } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { loginUrl } from '@/components/RequireRole';
import { useAuth } from '@/lib/auth';
import { getMe, getMarketplaceCart } from '@/lib/endpoints';
import type { DemoSession } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';
import { cn } from '@/lib/utils';
import tiktokShopLogo from '@/assets/tiktok-shop-logo.svg';

const nav: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Dành cho bạn', icon: Compass },
  { to: '/seller-center', label: 'Bán hàng', icon: Store },
];

export function Logo({ withName = false, className }: { withName?: boolean; className?: string }) {
  return (
    <Link to="/" className={cn('flex items-center gap-2.5 font-bold text-ink', className)} aria-label="Trang chủ TikTok Shop">
      <span className="flex size-9 items-center justify-center rounded-[10px] bg-ink text-lg text-white">t</span>
      {withName ? <span className="text-lg tracking-tight">TikTok Shop</span> : null}
    </Link>
  );
}

function MoreMenu({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start">
        <DropdownMenuItem asChild>
          <Link to="/console">Test Console</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Other buyer pages: icon rail (76px). */
function Rail({ className }: { className?: string }) {
  const item = 'flex w-16 flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium hover:bg-surface-2';
  return (
    <aside className={cn('fixed inset-y-0 left-0 z-40 flex w-[76px] flex-col items-center gap-2 border-r border-line-soft bg-white py-5', className)}>
      <Logo className="mb-4" />
      {nav.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end className={({ isActive }) => cn(item, isActive ? 'text-buyer' : 'text-ink')}>
          <Icon className="size-6" />
          {label}
        </NavLink>
      ))}
      <MoreMenu>
        <button type="button" className={cn(item, 'cursor-pointer text-ink')}>
          <Ellipsis className="size-6" />
          Thêm
        </button>
      </MoreMenu>
    </aside>
  );
}

function SearchPill({ wide = false }: { wide?: boolean }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const urlQ = params.get('q') ?? '';
  const [q, setQ] = useState(urlQ);
  // follow the URL (Clear search, back/forward)
  useEffect(() => setQ(urlQ), [urlQ]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/?q=${encodeURIComponent(term)}` : '/');
  };
  return (
    <form role="search" onSubmit={submit} className={cn("flex w-full items-center gap-2 focus-within:ring-2 focus-within:ring-ring/40", wide ? "buyer-header-search" : "h-10 max-w-[360px] rounded-full bg-surface px-4")}>
      {!wide && <Search className="size-4 shrink-0 text-muted-foreground" />}
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Tìm sản phẩm"
        aria-label="Tìm sản phẩm"
        className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-2"
      />
      {wide && <button type="submit" aria-label="Tìm kiếm" className="buyer-home-search-button"><Search size={20} /></button>}
    </form>
  );
}

function BuyerMenu({ buyer }: { buyer: DemoSession }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const me = useAsync(() => getMe(buyer), [buyer.sessionToken]);
  const name = me.data?.buyer?.name ?? 'Người mua';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Menu tài khoản" className="cursor-pointer rounded-full py-1 pl-2 pr-1">
          <Avatar className="size-8">
            <AvatarFallback className="bg-buyer text-xs font-semibold text-white">{name.charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel>{name}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/account/orders">Đơn hàng của tôi</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account/reviews">Đánh giá của tôi</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account/messages">Tin nhắn</Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={async () => {
            await signOut('BUYER');
            navigate('/');
          }}
        >
          Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function HeaderCart({ buyer }: { buyer: DemoSession | null }) {
  const cart = useAsync(() => buyer ? getMarketplaceCart(buyer) : Promise.resolve(null), [buyer?.sessionToken]);
  useEffect(() => {
    window.addEventListener('shop-cart-updated', cart.reload);
    return () => window.removeEventListener('shop-cart-updated', cart.reload);
  }, [cart.reload]);
  const count = buyer ? cart.data?.shops?.reduce((sum, group) => sum + group.items.reduce((n, item) => n + item.quantity, 0), 0) ?? 0 : 0;
  return <Link to="/cart" className="buyer-header-cart" aria-label={`Giỏ hàng (${count})`}><ShoppingCart size={23} /><span className="buyer-cart-count">{count > 99 ? '99+' : count}</span></Link>;
}

function AccountPill() {
  const { buyer } = useAuth();
  const location = useLocation();
  return (
    <div className="flex h-10 shrink-0 items-center rounded-full border border-line bg-white text-sm font-semibold">
      {/* on the cart page itself the pill links to My orders instead (board Cart) */}
      {location.pathname === '/cart' ? (
        <Link to="/account/orders" className="flex h-full items-center gap-1.5 rounded-l-full pl-4 pr-3 hover:bg-surface-2">
          <Package className="size-4" />
          Đơn hàng của tôi
        </Link>
      ) : (
        <Link to="/cart" className="flex h-full items-center gap-1.5 rounded-l-full pl-4 pr-3 hover:bg-surface-2">
          <ShoppingCart className="size-4" />
          Giỏ hàng
        </Link>
      )}
      <span className="h-5 w-px bg-line" aria-hidden />
      {buyer ? (
        <BuyerMenu buyer={buyer} />
      ) : (
        <Link to={loginUrl(location.pathname + location.search)} className="flex h-full items-center rounded-r-full pl-3 pr-4 hover:bg-surface-2">
          Đăng nhập
        </Link>
      )}
    </div>
  );
}

/** Buyer shell for /, /product/:id, /cart, /checkout and /account/*. */
export function ShopLayout() {
  const location = useLocation();
  const pathname = location.pathname;
  const home = pathname === '/' || pathname.startsWith('/product/') || pathname.startsWith('/shop/') || pathname === '/cart' || pathname === '/checkout' || pathname === '/account/orders' || pathname === '/account/reviews' || pathname === '/account/messages';
  const { buyer } = useAuth();
  if (pathname === '/account/messages') return <div className="buyer-messaging-shell font-sans text-ink"><Outlet /></div>;
  return (
    <div className={cn("min-h-screen font-sans text-[15px] text-ink", home ? "buyer-home-shell" : "bg-white")}>
      {!home && <Rail />}
      <div className={cn('min-h-screen', home ? 'buyer-home-frame' : 'pl-[76px]')}>
        {home ? (
          <header className="buyer-home-header">
            <div className="buyer-home-utility">
              <div className="buyer-home-toplinks">
                <Link to="/console">Test Console</Link>
                <span aria-hidden="true">|</span>
                <Link to="/seller-center">Seller Center</Link>
                <span aria-hidden="true">|</span>
                {buyer ? <BuyerMenu buyer={buyer} /> : <><Link to={loginUrl(pathname + location.search)}>Đăng nhập</Link><span aria-hidden="true">|</span><Link to={loginUrl(pathname + location.search)}>Đăng ký</Link></>}
              </div>
            </div>
            <div className="buyer-home-primary">
              <Link to="/" className="buyer-home-brand" aria-label="TikTok SHOP SIMULATOR"><img src={tiktokShopLogo} alt="TikTok Shop" /></Link>
              <SearchPill wide />
              <HeaderCart buyer={buyer ?? null} />
            </div>
          </header>
        ) : (
          <div className="sticky top-0 z-30 flex h-16 items-center justify-end gap-3 bg-white/95 px-6 backdrop-blur">
            <SearchPill />
            <AccountPill />
          </div>
        )}
        <main className={home ? "buyer-home-main" : "px-6 pb-12"}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
