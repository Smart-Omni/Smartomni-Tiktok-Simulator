import { useState } from 'react';
import { createLoyaltyOrders, type LoyaltyOrdersResult } from './adminEndpoints';

const vnd = (n: number | undefined) => (n == null ? '—' : `${n.toLocaleString('vi-VN')} VND`);
const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('vi-VN') : '—');

/**
 * Test data for SmartOmni's "points N days after completion" rule: five orders around the threshold. The result table shows
 * which case each order is and the amounts, because points come from sub_total, not the total.
 */
export function LoyaltyOrdersForm({ shopId, onCreated }: { shopId: string; onCreated?: () => void }) {
  const [buyerId, setBuyerId] = useState('');
  const [thresholdDays, setThresholdDays] = useState('15');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [result, setResult] = useState<LoyaltyOrdersResult>();
  const thresholdValid = /^\d+$/.test(thresholdDays) && Number(thresholdDays) >= 1 && Number(thresholdDays) <= 365;

  async function create() {
    if (!shopId || !thresholdValid || busy) return;
    setBusy(true);
    try {
      const r = await createLoyaltyOrders({ shopId, thresholdDays: Number(thresholdDays), ...(buyerId.trim() ? { buyerId: buyerId.trim() } : {}) });
      setResult(r);
      setMsg(`Đã tạo ${r.orders.length} đơn test loyalty: ${r.orders.map((o) => `${o.orderId} (${o.status})`).join(', ')}`);
      onCreated?.();
    } catch (e) {
      setMsg(`${(e as Error).message}. Hãy kiểm tra mục Đơn hàng trước khi gửi lại: một số đơn test có thể đã được tạo.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <form className="card admin-scenario-form" aria-label="Kịch bản đơn loyalty" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <h3>Tạo đơn test loyalty</h3>
        <p>Tạo năm đơn test: ba đơn quanh ngưỡng hoàn thành, một đơn đã giao và một đơn chờ giao. Mỗi lần gửi tạo đơn mới.</p>
        <fieldset className="admin-fields-grid" disabled={busy}>
          <label>Mã người mua (không bắt buộc)<input value={buyerId} onChange={(e) => setBuyerId(e.target.value)} placeholder="Người mua đầu tiên của shop" /></label>
          <label>Ngưỡng hoàn thành (ngày)<input type="number" min={1} max={365} step={1} required value={thresholdDays} onChange={(e) => setThresholdDays(e.target.value)} aria-invalid={!thresholdValid} /></label>
          {!thresholdValid && <p role="alert">Chọn số nguyên từ 1 đến 365 ngày.</p>}
          <button className="admin-primary" disabled={!shopId || !thresholdValid}>{busy ? 'Đang tạo đơn…' : 'Tạo đơn loyalty'}</button>
        </fieldset>
      </form>
      {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
      {result && (
        <section aria-label="Đơn test loyalty">
          <p className="muted">{result.note}</p>
          <div className="scroll"><table className="admin-data-table">
            <thead><tr><th>Trường hợp</th><th>Đơn hàng</th><th>Trạng thái</th><th>Hoàn thành lúc</th><th className="num">Tạm tính</th><th className="num">Vận chuyển</th><th className="num">Tổng cộng</th></tr></thead>
            <tbody>
              {result.orders.map((o) => (
                <tr key={o.orderId}>
                  <td>{o.label}</td>
                  <td><code>{o.orderId}</code></td>
                  <td>{o.status}</td>
                  <td>{time(o.completedAt)}</td>
                  <td className="num"><strong>{vnd(o.amountsVnd?.subTotal)}</strong></td>
                  <td className="num">{vnd(o.amountsVnd?.shippingFee)}</td>
                  <td className="num">{vnd(o.amountsVnd?.total)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
