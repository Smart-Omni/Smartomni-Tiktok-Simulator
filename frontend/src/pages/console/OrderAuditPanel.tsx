import { AsyncState } from '../../components/AsyncState';
import { useAsync } from '../../lib/useAsync';
import { getOrderAudit } from './adminEndpoints';
import { statusTone } from '../../components/console/statusTone';

export function OrderAuditPanel({ shopId, orderRef, onClose }: { shopId: string; orderRef: string; onClose?: () => void }) {
  const audit = useAsync(() => getOrderAudit(shopId, orderRef), [shopId, orderRef], 5000);
  return <section className="admin-surface" aria-label="Lịch sử thay đổi đơn hàng"><div className="admin-section-title"><h2>Lịch sử · {orderRef}</h2>{onClose && <button type="button" onClick={onClose}>Đóng lịch sử</button>}</div>
    <AsyncState {...audit} onRetry={audit.reload}>{(data) => <><p>Trạng thái hiện tại: <span className="pill" data-tone={statusTone(data.status)}>{data.status}</span></p>{data.history.length ? <ol className="admin-timeline">{data.history.map((h, index) => <li key={`${h.at}-${index}`}><strong>{h.from ?? 'Tạo lúc'} → {h.to}</strong><span>{h.actor} · {new Date(h.at).toLocaleString('vi-VN')}</span>{h.note && <p>{h.note}</p>}</li>)}</ol> : <div className="state state-empty">Chưa có lịch sử trạng thái.</div>}</>}</AsyncState>
  </section>;
}
