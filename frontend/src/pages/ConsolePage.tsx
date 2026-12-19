import { useRef, useState } from 'react';
import { Activity, ArrowUpRight, Boxes, ChevronRight, Clock3, Database, FileUp, FlaskConical, Info, KeyRound, LayoutDashboard, ListOrdered, MessageSquare, Package, ReceiptText, RotateCcw, Scale, ScrollText, ShieldCheck, ShoppingBag, Store, Tag, Truck, Webhook, Zap, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusPanel } from './console/StatusPanel';
import { ShopsPanel } from './console/ShopsPanel';
import { ResetPanel } from './console/ResetPanel';
import { ClockPanel } from './console/ClockPanel';
import { HttpLogPanel } from './console/HttpLogPanel';
import { WebhooksPanel } from './console/WebhooksPanel';
import { FaultsPanel } from './console/FaultsPanel';
import { TokensPanel } from './console/TokensPanel';
import { SandboxPanel } from './console/SandboxPanel';
import { DisputesPanel } from './console/DisputesPanel';
import { MediaPanel } from './console/MediaPanel';
import { consoleTabs } from '../features/registry';
import { labelOf } from '@/lib/labels';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import type { ShopSummary } from './console/types';

interface Screen { label: string; title: string; description: string; icon: LucideIcon }
const GROUPS: { label: string; screens: Screen[] }[] = [
  { label: 'Không gian làm việc', screens: [
    { label: 'Status', title: 'Tổng quan', description: 'Tình trạng hệ thống theo thời gian thực và điểm bắt đầu cho việc kiểm thử.', icon: LayoutDashboard },
    { label: 'Shop & scenario', title: 'Shop & kịch bản', description: 'Quản lý shop test, kích hoạt kịch bản và chuẩn bị dữ liệu sản phẩm.', icon: Store },
  ] },
  { label: 'Thương mại', screens: [
    { label: 'Orders', title: 'Đơn hàng', description: 'Xem đơn hàng và thử vòng đời đơn hàng trong simulator.', icon: ListOrdered },
    { label: 'Sandbox', title: 'Tạo đơn test', description: 'Chọn SKU và tạo một loạt đơn sandbox cho shop đã chọn.', icon: FlaskConical },
    { label: 'Fulfillment', title: 'Vận chuyển', description: 'Điều khiển tiến trình vận chuyển và thử các trạng thái giao hàng.', icon: Truck },
    { label: 'Aftersale', title: 'Trả hàng & hoàn tiền', description: 'Xem yêu cầu hoàn/hủy, lịch sử, phân xử khiếu nại và hoàn tất hoàn tiền.', icon: ReceiptText },
    { label: 'Inventory', title: 'Tồn kho', description: 'Xem thay đổi tồn kho và các request cập nhật tồn kho.', icon: Boxes },
    { label: 'Coupons', title: 'Voucher', description: 'Xem các voucher của shop đã chọn.', icon: Tag },
    { label: 'Chat', title: 'Test chat', description: 'Giả lập tin nhắn người mua, hoạt động của nhân viên và lỗi gửi tin.', icon: MessageSquare },
  ] },
  { label: 'Tích hợp', screens: [
    { label: 'Media', title: 'Tải media', description: 'Tải một file lên và xem media ID, URL mà simulator trả về.', icon: FileUp },
    { label: 'Disputes', title: 'Sự kiện khiếu nại', description: 'Xem khiếu nại trong simulator, đổi trạng thái và gửi webhook bồi thường.', icon: Scale },
    { label: 'Authorization', title: 'Ủy quyền', description: 'Xem scope đã cấp và thử token hết hạn hoặc bị thu hồi.', icon: KeyRound },
    { label: 'Webhooks', title: 'Webhook', description: 'Xem các lần gửi, xếp hàng sự kiện test và gửi lại job.', icon: Webhook },
    { label: 'HTTP log', title: 'Log request HTTP', description: 'Theo dõi request và response qua các router của simulator.', icon: ScrollText },
  ] },
  { label: 'Công cụ hệ thống', screens: [
    { label: 'Clock', title: 'Đồng hồ nghiệp vụ', description: 'Điều khiển giờ nghiệp vụ để thử các kịch bản phụ thuộc thời gian.', icon: Clock3 },
    { label: 'Faults', title: 'Tạo lỗi giả lập', description: 'Cấu hình lỗi API và webhook để thử khả năng chịu lỗi.', icon: Zap },
    { label: 'Reset', title: 'Xóa dữ liệu', description: 'Xem trước tác động trước khi xóa dữ liệu simulator.', icon: RotateCcw },
  ] },
];
const SCREENS = GROUPS.flatMap((g) => g.screens);
const SCOPE_NOTES: Record<string, string> = {
  'Shop & scenario': 'Trang này hiện mọi shop. Mỗi thao tác kịch bản hoặc sản phẩm áp dụng cho shop trên thẻ đó.',
  Clock: 'Đồng hồ nghiệp vụ dùng chung cho mọi shop.',
  Chat: 'Hiện cuộc trò chuyện của mọi shop. Cuộc trò chuyện mới dùng shop đã chọn.',
  Webhooks: 'Hiện job gửi của mọi shop. Sự kiện test mới dùng shop đã chọn.',
  Faults: 'Hiện luật của mọi shop. Dùng biểu mẫu để chọn luật cho một shop hoặc cho mọi shop.',
  'HTTP log': 'Hiện request của mọi shop, trừ khi bật “chỉ shop đã chọn”.',
  Reset: 'Phạm vi xóa được chọn trong biểu mẫu. Hãy xem trước tác động rồi mới xác nhận.',
  Disputes: 'Chỉ hiện khiếu nại của shop đã chọn. Các bản ghi này tách biệt với phân xử hoàn/hủy và sẽ mất khi API khởi động lại.',
  Media: 'API tải lên này dùng chung cho mọi shop và không nhận shop ID. Ảnh sản phẩm được tải riêng trong Seller Center.',
};

export function ConsolePage() {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<string>('Status');
  const extra = consoleTabs();
  const [shopId, setShopId] = useState<string>('');
  const shops = useAsync(() => api<{ items: ShopSummary[] }>('/test-admin/shops'), []);
  const list = shops.data?.items ?? [];
  const selected = list.find((s) => s.id === shopId)?.id ?? list[0]?.id ?? '';
  const currentShop = list.find((s) => s.id === selected);
  const screen = SCREENS.find((s) => s.label === tab) ?? { title: tab, description: 'Công cụ điều khiển simulator.' };
  const select = (label: string) => {
    setTab(label);
    if (workspaceRef.current) workspaceRef.current.scrollTop = 0;
  };

  return (
    <div className="admin-console">
      <aside className="admin-sidebar">
        <div className="admin-sidebar-brand"><span className="admin-brand-mark"><ShieldCheck size={20} /></span><div>TikTok<small>SHOP SIMULATOR</small></div></div>
        <nav className="admin-nav" aria-label="Điều hướng Test Console">
          {GROUPS.map((group) => (
            <div className="admin-nav-group" key={group.label}>
              <div className="admin-eyebrow">{group.label}</div>
              {group.screens.map(({ label, title, icon: Icon }) => (
                <button type="button" key={label} aria-current={tab === label ? 'page' : undefined} onClick={() => select(label)}>
                  <Icon size={17} aria-hidden="true" /><span>{title}</span>{tab === label && <ChevronRight size={14} aria-hidden="true" />}
                </button>
              ))}
            </div>
          ))}
          {extra.filter((e) => !SCREENS.some((s) => s.label === e.label)).map((e) => (
            <button type="button" key={e.path} aria-current={tab === e.label ? 'page' : undefined} onClick={() => select(e.label)}><Package size={17} />{e.label}</button>
          ))}
        </nav>
        <div className="admin-sidebar-note"><FlaskConical size={16} /><span>Sandbox</span></div>
      </aside>
      <div className="admin-workspace" ref={workspaceRef}>
        <div className="admin-context-bar">
          <div className="admin-workspace-welcome"><strong>Bảng quản trị</strong></div>
          <div className="admin-header-actions"><Link to="/" className="admin-role-link" aria-label="Mở TikTok Shop" title="TikTok Shop"><ShoppingBag size={17} /></Link><Link to="/seller-center" className="admin-role-link" aria-label="Mở Seller Center" title="Seller Center"><Store size={17} /></Link><span className="admin-operator" title="Không gian test quản trị">AD</span></div>
        </div>
        <div className="admin-content">
          {tab !== 'Shop & scenario' && <section className="admin-shop-context" aria-label="Shop đang chọn">
            <div className="admin-shop-context-label"><Store size={17} aria-hidden="true" /><span>Shop đang làm việc<small>Chọn shop cho không gian làm việc này</small></span></div>
            <label className="admin-shop-picker"><Store size={15} />
            <select value={selected} onChange={(e) => setShopId(e.target.value)} disabled={list.length === 0} aria-label="Shop đã chọn">
              {list.length === 0 ? <option value="">{shops.loading ? 'Đang tải shop…' : 'Chưa có shop — hãy chạy seed'}</option> : null}
              {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
            {currentShop && <span className="admin-shop-context-status"><span />{currentShop.status === 'ACTIVE' ? 'Shop đang hoạt động' : labelOf(currentShop.status)}</span>}
            <details className="admin-page-info" key={tab}><summary aria-label="Thông tin trang" title="Thông tin trang"><Info size={17} /></summary><div><p>{screen.description}</p>{SCOPE_NOTES[tab] && <p>{SCOPE_NOTES[tab]}</p>}</div></details>
          </section>}
          {shops.error ? <div className="state state-error" role="alert">Không tải được danh sách shop: {shops.error.message}<button onClick={shops.reload}>Thử lại</button></div> : null}
          {tab === 'Status' && (
            <>
              <div className="admin-overview-strip">
                <div><Store size={18} /><span>Shop đã chọn<strong>{currentShop?.name ?? 'Chưa chọn shop'}</strong></span></div>
                <div><Package size={18} /><span>Sản phẩm<strong>{currentShop?.counts.products ?? '—'}</strong></span></div>
                <div><Activity size={18} /><span>Trạng thái shop<strong>{currentShop ? labelOf(currentShop.status) : '—'}</strong></span></div>
                <div><Database size={18} /><span>Số shop<strong>{shops.data ? list.length : '—'}</strong></span></div>
              </div>
              <div className="admin-section-title"><h2>Tình trạng hệ thống</h2><span>Cập nhật mỗi 5 giây</span></div>
              <StatusPanel onSeeded={shops.reload} />
              <div className="admin-section-title"><h2>Thao tác nhanh</h2></div>
              <div className="admin-shortcuts">{[
                ['Sandbox', 'Tạo đơn test', 'Chọn sản phẩm và chuẩn bị một loạt đơn hàng.'],
                ['Orders', 'Xem vòng đời đơn hàng', 'Xem lịch sử và thử chuyển trạng thái đơn.'],
                ['Webhooks', 'Xem các lần gửi sự kiện', 'Xem các lần thử và gửi lại một job webhook.'],
              ].map(([target, title]) => <button key={target} onClick={() => select(target)}><ArrowUpRight size={18} /><strong>{title}</strong></button>)}</div>
            </>
          )}
          <div className={`admin-panel${['Orders', 'Fulfillment', 'Aftersale', 'Inventory', 'Chat', 'Authorization', 'Webhooks', 'HTTP log', 'Faults', 'Disputes', 'Media'].includes(tab) ? ' admin-register-panel' : ''}`} role="region" aria-label={`Điều khiển ${screen.title}`} key={`${tab}:${selected}`}>
            {tab === 'Media' && <MediaPanel />}
            {tab === 'Disputes' && <DisputesPanel shopId={selected} />}
            {tab === 'Shop & scenario' && <ShopsPanel shops={shops} />}
            {tab === 'Reset' && <ResetPanel shops={list} defaultShopId={selected} onDone={shops.reload} />}
            {tab === 'Clock' && <ClockPanel />}
            {tab === 'HTTP log' && <HttpLogPanel shopId={selected} />}
            {tab === 'Webhooks' && <WebhooksPanel shopId={selected} />}
            {tab === 'Faults' && <FaultsPanel shopId={selected} />}
            {tab === 'Sandbox' && (selected ? <SandboxPanel shopId={selected} /> : <div className="state state-empty">Chọn shop để tạo đơn test.</div>)}
            {tab === 'Authorization' && <TokensPanel shopId={selected} />}
            {extra.filter((e) => e.label === tab).map((e) => <div key={e.path}>{e.render({ shopId: selected })}</div>)}
          </div>
        </div>
      </div>
    </div>
  );
}
