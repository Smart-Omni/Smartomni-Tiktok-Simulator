import { useState, type FormEvent } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import { AsyncState } from '../../components/AsyncState';
import { PaginatedList } from '../../components/console/PaginatedList';
import { useAsync } from '../../lib/useAsync';
import { disputeLabel, disputeStatuses, getDispute, listDisputes, triggerDispute, type DisputeRecord, type DisputeStatus, type DisputeTriggerResult } from './disputeEndpoints';

const tone = (status: DisputeStatus) => status === 'DISPUTE_APPROVED' ? 'success' : status === 'DISPUTE_REJECTED' ? 'danger' : 'warning';
const date = (value: string) => new Date(value).toLocaleString('vi-VN');

function DisputeForm({ shopId, record, onDone, onClose }: { shopId: string; record?: DisputeRecord; onDone: (result: DisputeTriggerResult) => void; onClose: () => void }) {
  const [orderId, setOrderId] = useState(record?.orderId ?? '');
  const [returnId, setReturnId] = useState(record?.returnId ?? '');
  const [status, setStatus] = useState<DisputeStatus>(record?.status ?? 'DISPUTE_PENDING_REVIEW');
  const [reason, setReason] = useState(record?.reason ?? '');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('VND');
  const [webhook, setWebhook] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const approved = status === 'DISPUTE_APPROVED';
  const validAmount = amount.trim() !== '' && Number.isSafeInteger(Number(amount)) && Number(amount) >= 0;
  const valid = !!shopId && !!orderId.trim() && (!approved || validAmount);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true); setError('');
    try {
      const result = await triggerDispute({ shop_id: shopId, order_id: orderId.trim(), ...(record ? { dispute_id: record.disputeId } : {}), ...(returnId.trim() ? { return_id: returnId.trim() } : {}), status, ...(reason.trim() ? { reason: reason.trim() } : {}), ...(approved ? { compensation_amount: Number(amount), currency: currency.trim(), ...(webhook.trim() ? { webhook_url: webhook.trim() } : {}) } : {}) });
      onDone(result);
    } catch (e) { setError(`${(e as Error).message}. Hãy làm mới danh sách để kiểm tra thay đổi đã được áp dụng chưa rồi mới gửi lại.`); }
    finally { setBusy(false); }
  }
  return <form className="admin-dispute-form" onSubmit={(e) => void submit(e)} aria-label={record ? 'Cập nhật khiếu nại' : 'Tạo khiếu nại'}>
    <div className="admin-dispute-form-bar"><strong>{record ? record.disputeId : 'Khiếu nại mới'}</strong><button type="button" disabled={busy} aria-label="Đóng biểu mẫu khiếu nại" onClick={onClose}><X size={15} /></button></div>
    <fieldset disabled={busy} className="admin-dispute-fields">
      <label>Mã đơn hàng<input required maxLength={100} value={orderId} readOnly={!!record} onChange={(e) => setOrderId(e.target.value)} /></label>
      <label>Mã trả hàng (không bắt buộc)<input maxLength={100} value={returnId} readOnly={!!record} onChange={(e) => setReturnId(e.target.value)} /></label>
      <label>Trạng thái<select value={status} onChange={(e) => setStatus(e.target.value as DisputeStatus)}>{disputeStatuses.map((s) => <option key={s} value={s}>{disputeLabel(s)}</option>)}</select></label>
      <label className="admin-dispute-wide">Lý do (không bắt buộc)<textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {approved && <>
        <label>Số tiền bồi thường<input required type="number" min={0} max={Number.MAX_SAFE_INTEGER} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Tiền tệ<input required maxLength={10} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></label>
        <label className="admin-dispute-wide">Webhook URL (không bắt buộc)<input type="url" maxLength={300} placeholder="Dùng địa chỉ đã đăng ký ở backend" value={webhook} onChange={(e) => setWebhook(e.target.value)} /></label>
        <p className="admin-dispute-wide muted">Chấp nhận sẽ gửi webhook DISPUTE_STATUS_CHANGE. Khiếu nại đã chấp nhận hoặc từ chối không thể đổi trạng thái.</p>
      </>}
    </fieldset>
    {error && <div role="alert" className="state state-error">{error}</div>}
    <div className="admin-dispute-form-actions"><button type="button" disabled={busy} onClick={onClose}>Hủy</button><button className="admin-primary" disabled={busy || !valid}>{busy ? 'Đang áp dụng…' : record ? 'Áp dụng trạng thái' : 'Tạo khiếu nại'}</button></div>
  </form>;
}

function DisputeDetail({ id, shopId, onDone, onClose }: { id: string; shopId: string; onDone: (result: DisputeTriggerResult) => void; onClose: () => void }) {
  const detail = useAsync(() => getDispute(id), [id]);
  const [editing, setEditing] = useState(false);
  return <section className="admin-dispute-detail" aria-label="Chi tiết khiếu nại">
    <div className="admin-dispute-form-bar"><strong>Chi tiết khiếu nại</strong><button aria-label="Đóng chi tiết khiếu nại" onClick={onClose}><X size={15} /></button></div>
    <AsyncState {...detail} onRetry={detail.reload}>{(record) => record.shopId !== shopId ? <div className="state state-error" role="alert">Khiếu nại này thuộc shop khác.</div> : <>
      <dl className="admin-dispute-facts">{[['Mã khiếu nại', record.disputeId], ['Mã đơn hàng', record.orderId], ['Mã trả hàng', record.returnId ?? '—'], ['Trạng thái', disputeLabel(record.status)], ['Tạo lúc', date(record.createdAt)], ['Cập nhật lúc', date(record.updatedAt)], ['Lý do', record.reason ?? '—']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {record.compensation && <details><summary>Bồi thường</summary><pre>{JSON.stringify(record.compensation, null, 2)}</pre></details>}
      {record.adjustment && <details><summary>Điều chỉnh</summary><pre>{JSON.stringify(record.adjustment, null, 2)}</pre></details>}
      {record.status === 'DISPUTE_PENDING_REVIEW' && !editing && <button onClick={() => setEditing(true)}>Cập nhật trạng thái</button>}
      {editing && record.status === 'DISPUTE_PENDING_REVIEW' && <DisputeForm shopId={shopId} record={record} onClose={() => setEditing(false)} onDone={(result) => { setEditing(false); detail.reload(); onDone(result); }} />}
    </>}</AsyncState>
  </section>;
}

export function DisputesPanel({ shopId }: { shopId: string }) {
  const list = useAsync(listDisputes, [], 5000);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState('');
  const [result, setResult] = useState<DisputeTriggerResult>();
  const items = (list.data?.disputes ?? []).filter((r) => r.shopId === shopId && (!status || r.status === status) && `${r.disputeId} ${r.orderId} ${r.returnId ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  function done(value: DisputeTriggerResult) { setResult(value); setCreating(false); list.reload(); }
  return <div className="admin-disputes">
    <div className="admin-log-filters"><label>Tìm khiếu nại<input placeholder="Mã khiếu nại, đơn hàng hoặc trả hàng" value={query} onChange={(e) => setQuery(e.target.value)} /></label><label>Trạng thái<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Mọi trạng thái</option>{disputeStatuses.map((s) => <option key={s} value={s}>{disputeLabel(s)}</option>)}</select></label><button className="admin-icon-action" onClick={list.reload}><RefreshCw size={14} />Làm mới</button><button className="admin-primary admin-icon-action" disabled={!shopId} aria-expanded={creating} onClick={() => { setCreating(!creating); setSelected(''); setResult(undefined); }}><Plus size={14} />Khiếu nại mới</button></div>
    {result && <div className="admin-dispute-result" role="status"><strong>{result.dispute_id} · {disputeLabel(result.dispute_status)}</strong>{result.dispute_status === 'DISPUTE_APPROVED' && <span>Webhook đã xếp hàng: {result.webhook_enqueued ? 'Có' : 'Không'} · Gửi trực tiếp: {result.webhook_sent ? 'Đã gửi' : 'Chưa gửi'}{result.target_url ? ` · ${result.target_url}` : ''}</span>}</div>}
    {creating && <DisputeForm shopId={shopId} onDone={done} onClose={() => setCreating(false)} />}
    {list.error && list.data && <div role="alert" className="state state-error">Làm mới thất bại: {list.error.message}<button onClick={list.reload}>Thử lại</button></div>}
    <AsyncState {...list} onRetry={list.reload}>{() => items.length === 0 ? <div className="state state-empty">Không có khiếu nại phù hợp với shop và bộ lọc.</div> : <PaginatedList key={`${query}:${status}`} items={items} label="khiếu nại">{(rows) => <div className="scroll"><table className="admin-data-table"><thead><tr><th>Khiếu nại / Đơn hàng</th><th>Trạng thái</th><th>Bồi thường</th><th>Cập nhật lúc</th><th>Thao tác</th></tr></thead><tbody>{rows.map((r) => <tr key={r.disputeId}><td><strong>{r.disputeId}</strong><small className="admin-dispute-order">{r.orderId}</small></td><td><span className="pill" data-tone={tone(r.status)}>{disputeLabel(r.status)}</span></td><td>{r.compensation ? `${r.compensation.amount.toLocaleString('vi-VN')} ${r.compensation.currency}` : '—'}</td><td>{date(r.updatedAt)}</td><td><button aria-label={`Xem khiếu nại ${r.disputeId}`} onClick={() => { setSelected(r.disputeId); setCreating(false); }}>Xem chi tiết</button></td></tr>)}</tbody></table></div>}</PaginatedList>}</AsyncState>
    {selected && <DisputeDetail key={selected} id={selected} shopId={shopId} onDone={done} onClose={() => setSelected('')} />}
  </div>;
}
