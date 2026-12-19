import { useState } from 'react';
import { ArrowDown, Check, Layers, Plus, RefreshCw, Search, Tag, Ticket, X } from 'lucide-react';
import { PageActions } from '../components/console/PageActions';
import { PaginatedList } from '../components/console/PaginatedList';
import { statusTone } from '../components/console/statusTone';
import { AsyncState } from '../components/AsyncState';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import type { ConsoleTab } from './registry';
import { LoyaltyVouchersForm } from '../pages/console/LoyaltyVouchersForm';

export interface AdminCoupon {
  id: string;
  title: string;
  promoCode: string;
  status: string;
  redeemedCount: number;
  redemptionLimit: number | null;
  startAt: string;
  endAt: string;
  /** Phase 09c: batch of single-use codes, null for a single voucher. */
  batchId: string | null;
  /** Orders that used the coupon (this link exists only on /test-admin). */
  usages: { orderId: string; discountVnd: number; at: string }[];
}
interface CouponPage {
  items: AdminCoupon[];
  next: string;
  /** Counts over every coupon of the filter (all pages), so the totals do not stop at the first page. */
  summary?: { total: number; ongoing: number; redemptions: number };
}

const PAGE = 200;
const couponsUrl = (shopId: string, batchId: string, after = '') =>
  `/test-admin/coupons?${new URLSearchParams({ shopId, limit: String(PAGE), ...(batchId ? { batchId } : {}), ...(after ? { after } : {}) })}`;

/**
 * Read-only overview. Coupon status is derived from the BUSINESS clock: move it on the Clock tab to cross a start/expiry boundary.
 * The first page refreshes every 5 s; "Load more" appends the following pages (cursor `next`).
 */
export function CouponsPanel({ shopId, initialBatchId = '' }: { shopId: string; initialBatchId?: string }) {
  const [batchId, setBatchId] = useState(initialBatchId);
  // pages loaded with "Load more", kept only for the filter they were loaded with
  const [loaded, setLoaded] = useState<{ key: string; items: AdminCoupon[]; next: string } | null>(null);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);
  const [showLoyalty, setShowLoyalty] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const first = useAsync(() => api<CouponPage>(couponsUrl(shopId, batchId)), [shopId, batchId], 5000);
  const key = `${shopId}|${batchId}`;
  const more = loaded?.key === key ? loaded : null;
  const next = more ? more.next : (first.data?.next ?? '');
  const items = [...(first.data?.items ?? []), ...(more?.items ?? [])];
  const summary = first.data?.summary;
  const filtered = items.filter((c) => (!status || c.status === status) && `${c.promoCode} ${c.title}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function loadMore() {
    if (loadingMore || !next) return;
    setLoadingMore(true);
    try {
      const page = await api<CouponPage>(couponsUrl(shopId, batchId, next));
      setLoaded({ key, items: [...(more?.items ?? []), ...page.items], next: page.next });
    } catch (e) {
      setFailed(true);
      setMsg((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="admin-coupons">
      {msg && <div className={failed ? 'state state-error' : 'admin-coupon-notice'} role={failed ? 'alert' : 'status'}>{!failed && <Check size={16} />}{msg}<button type="button" aria-label="Đóng thông báo" onClick={() => setMsg('')}><X size={14} /></button></div>}
      <div className="admin-coupon-metrics" aria-label="Tổng quan voucher">
        {[
          { label: 'Tổng số mã', value: summary?.total ?? items.length, icon: Ticket },
          { label: 'Mã đang diễn ra', value: summary?.ongoing ?? items.filter((c) => c.status === 'ONGOING').length, icon: Tag },
          { label: 'Lượt dùng', value: summary?.redemptions ?? items.reduce((sum, c) => sum + c.redeemedCount, 0), icon: Check },
        ].map(({ label, value, icon: Icon }) => <div key={label}><span className="admin-coupon-metric-icon"><Icon size={18} /></span><div><span>{label}</span><strong>{first.data ? value.toLocaleString('vi-VN') : '—'}</strong></div></div>)}
      </div>
      <section className="admin-coupon-register" aria-label="Danh sách voucher">
        <div className="admin-coupon-register-heading"><PageActions>
        <button className="admin-icon-action" onClick={first.reload} disabled={first.loading}><RefreshCw size={14} />Làm mới</button>
        <button className="admin-primary admin-icon-action" disabled={showLoyalty || !shopId} onClick={() => setShowLoyalty(true)}><Plus size={14} />Tạo lô voucher loyalty</button>
      </PageActions><span className="admin-coupon-live"><span />Tự làm mới · 5 giây</span></div>
        {showLoyalty && <LoyaltyVouchersForm shopId={shopId} onClose={() => setShowLoyalty(false)} onCreated={(message) => { setMsg(message); setFailed(false); setShowLoyalty(false); setLoaded(null); first.reload(); }} />}
        <div className="admin-coupon-filters">
          <label className="admin-coupon-search"><Search size={15} aria-hidden="true" /><input aria-label="Tìm voucher" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm mã hoặc tên voucher" /></label>
          <label>Trạng thái<select aria-label="Trạng thái voucher" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Mọi trạng thái</option><option value="ONGOING">Đang diễn ra</option><option value="NOT_START">Chưa bắt đầu</option><option value="EXPIRED">Đã hết hạn</option><option value="DEACTIVATED">Đã tắt</option></select></label>
          <label>Mã lô<input aria-label="Lọc theo lô" value={batchId} placeholder="Mọi lô" onChange={(e) => setBatchId(e.target.value.trim())} /></label>
          {(query || status || batchId) && <button className="admin-text-button" onClick={() => { setQuery(''); setStatus(''); setBatchId(''); }}>Xóa bộ lọc</button>}
        </div>
      <AsyncState {...first} onRetry={first.reload}>
        {() => items.length === 0 ? (
          <div className="admin-coupon-empty"><span><Ticket size={28} strokeWidth={1.3} /></span><h3>{batchId ? 'Lô này không có mã' : 'Chưa có voucher'}</h3><p>{batchId ? 'Kiểm tra mã lô hoặc xóa bộ lọc để xem mọi voucher.' : 'Tạo lô loyalty ở trên, hoặc thêm voucher trong Seller Center.'}</p>{batchId && <button onClick={() => setBatchId('')}>Xóa lọc theo lô</button>}</div>
        ) : (
          <>
            <PaginatedList key={JSON.stringify([key, query, status])} items={filtered} label="voucher">{(visible) => <div className="scroll"><table className="admin-coupons-table">
              <thead><tr><th>Voucher</th><th>Nguồn</th><th>Trạng thái</th><th>Lượt dùng</th><th>Hiệu lực</th><th>Đơn hàng</th></tr></thead>
              <tbody>
                {visible.map((c) => (
                  <tr key={c.id}>
                    <td><strong className="admin-coupon-code">{c.promoCode}</strong><span className="admin-coupon-title">{c.title}</span></td>
                    <td>{c.batchId ? <button className="admin-coupon-batch" title={c.batchId} aria-label={`Lọc lô ${c.batchId}`} onClick={() => setBatchId(c.batchId!)}><Layers size={13} />{c.batchId.slice(0, 8)}</button> : <span className="admin-coupon-single">Voucher đơn</span>}</td>
                    <td><span className="pill" data-tone={statusTone(c.status)}>{c.status}</span></td>
                    <td><span className="admin-coupon-usage">{c.redeemedCount}<span> / {c.redemptionLimit ?? 'Không giới hạn'}</span></span>{c.redemptionLimit != null && <progress aria-label={`Lượt dùng của ${c.promoCode}`} max={c.redemptionLimit} value={c.redeemedCount} />}</td>
                    <td className="admin-coupon-dates"><span>{new Date(c.startAt).toLocaleString('vi-VN')}</span><span>đến {new Date(c.endAt).toLocaleString('vi-VN')}</span></td>
                    <td>{c.usages.length ? <details className="admin-coupon-orders"><summary>{c.usages.length} đơn hàng</summary>{c.usages.map((u) => <code key={u.orderId}>{u.orderId}</code>)}</details> : <span className="muted">Chưa có đơn</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>{filtered.length === 0 && <div className="admin-coupon-no-results">Không có voucher phù hợp. Thử mã khác hoặc xóa bộ lọc.</div>}</div>}</PaginatedList>
            {next && <div className="admin-coupon-load-more"><span>{summary ? `Hiển thị ${items.length.toLocaleString('vi-VN')} trong ${summary.total.toLocaleString('vi-VN')} mã.` : 'Shop này còn mã khác.'}</span><button className="admin-icon-action" disabled={loadingMore} onClick={() => void loadMore()}><ArrowDown size={14} />{loadingMore ? 'Đang tải…' : 'Tải thêm'}</button></div>}
          </>
        )}
      </AsyncState>
        <div className="admin-coupon-footer"><Layers size={14} /><span>Mã theo lô không công khai và dùng một lần. Số đếm tính trên mọi mã{batchId ? ' của lô đã chọn' : ' của shop này'}; bảng chỉ liệt kê các trang đã tải.</span></div>
      </section>
    </div>
  );
}

const tabs: ConsoleTab[] = [{ path: 'coupons', label: 'Coupons', order: 60, render: (c) => <CouponsPanel {...c} /> }];
export default tabs;
