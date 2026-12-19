import { Fragment, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, RefreshCw, RotateCcw, X } from 'lucide-react';
import { PageActions } from '../../components/console/PageActions';
import { PaginatedList } from '../../components/console/PaginatedList';
import { statusTone } from '../../components/console/statusTone';
import { AsyncState } from '../../components/AsyncState';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';
import type { WebhookJob } from './types';

export function WebhooksPanel({ shopId }: { shopId: string }) {
  const [requestId, setRequestId] = useState('');
  const [status, setStatus] = useState('');
  const [onlyShop, setOnlyShop] = useState(false);
  const [limit, setLimit] = useState('50');
  const [msg, setMsg] = useState<string>();
  const [topic, setTopic] = useState('SIMULATOR_TEST');
  const [targetUrl, setTargetUrl] = useState('http://host.docker.internal:9999/webhook');
  const [showComposer, setShowComposer] = useState(false);
  const [payloadText, setPayloadText] = useState('{ "note": "foundation test event" }');
  const [maxAttempts, setMaxAttempts] = useState('5');
  const [queuing, setQueuing] = useState(false);
  let payload: Record<string, unknown> | undefined;
  let payloadError = '';
  try {
    const value: unknown = JSON.parse(payloadText);
    if (!value || typeof value !== 'object' || Array.isArray(value)) payloadError = 'Payload phải là một JSON object.';
    else payload = value as Record<string, unknown>;
  } catch { payloadError = 'Nhập JSON hợp lệ cho payload.'; }
  const attemptsValid = /^\d+$/.test(maxAttempts) && Number(maxAttempts) >= 1 && Number(maxAttempts) <= 20;
  const canQueue = !!shopId && !!topic.trim() && topic.trim().length <= 100 && !!payload && attemptsValid && !queuing;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const statusLabels: Record<string, string> = { PENDING: 'Đang chờ', IN_PROGRESS: 'Đang gửi', SUCCEEDED: 'Thành công', DEAD: 'Thất bại' };
  const qs = new URLSearchParams();
  if (requestId.trim()) qs.set('requestId', requestId.trim());
  if (status) qs.set('status', status);
  if (onlyShop && shopId) qs.set('shopId', shopId);
  qs.set('limit', limit);
  const jobs = useAsync(() => api<{ items: WebhookJob[] }>(`/test-admin/webhooks?${qs.toString()}`), [qs.toString()], 3000);

  const replay = async (id: string) => {
    try {
      await api(`/test-admin/webhooks/${id}/replay`, { method: 'POST' });
      setMsg('Đã xếp hàng gửi lại.');
      jobs.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const enqueue = async () => {
    if (!canQueue) return;
    setQueuing(true);
    try {
      await api('/test-admin/webhooks', { method: 'POST', body: { shopId, topic: topic.trim(), targetUrl, payload, maxAttempts: Number(maxAttempts) } });
      setMsg('Đã xếp hàng webhook test. Sự kiện tạo thủ công không được ký; hãy dùng sự kiện nghiệp vụ đã đăng ký để thử gửi có chữ ký.');
      jobs.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setQueuing(false);
    }
  };

  return (
    <div>
      {showComposer && <section className="card admin-webhook-composer" id="webhook-composer" aria-label="Xếp hàng webhook test">
        <div className="admin-webhook-composer-heading"><h3>Xếp hàng webhook test</h3><button aria-label="Đóng biểu mẫu webhook" onClick={() => setShowComposer(false)}><X size={14} /></button></div>
        <form className="admin-webhook-form" onSubmit={(e) => { e.preventDefault(); void enqueue(); }}>
          <label>Topic<input required maxLength={100} disabled={queuing} value={topic} onChange={(e) => setTopic(e.target.value)} /></label>
          <label>URL đích<input required type="url" pattern="https?://.*" disabled={queuing} value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} /></label>
          <label>Số lần thử tối đa<input type="number" min={1} max={20} step={1} required disabled={queuing} value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} /></label>
          <label className="admin-webhook-payload">Payload (JSON object)<textarea rows={5} disabled={queuing} value={payloadText} aria-invalid={!!payloadError} aria-describedby={payloadError ? 'webhook-payload-error' : undefined} onChange={(e) => setPayloadText(e.target.value)} /></label>
          {payloadError && <p id="webhook-payload-error" role="alert">{payloadError}</p>}
          {!attemptsValid && <p role="alert">Số lần thử tối đa phải là số nguyên từ 1 đến 20.</p>}
          <button className="admin-primary admin-icon-action" disabled={!canQueue}><Plus size={14} />{queuing ? 'Đang xếp hàng…' : 'Xếp hàng'}</button>
        </form>
      </section>}
      <div className="admin-log-filters admin-webhook-filters">
        <label>Request ID <input value={requestId} onChange={(e) => setRequestId(e.target.value)} aria-label="Lọc theo Request ID" /></label>
        <label>Trạng thái{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Mọi trạng thái</option>{['PENDING', 'IN_PROGRESS', 'SUCCEEDED', 'DEAD'].map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}
          </select>
        </label>
        <label className="admin-check"><input type="checkbox" checked={onlyShop} onChange={(e) => setOnlyShop(e.target.checked)} /> chỉ shop đã chọn</label>
        <label>Số job mới nhất cần tải<select value={limit} onChange={(e) => setLimit(e.target.value)}>{['25', '50', '100', '200'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <button className="admin-icon-action" onClick={jobs.reload}><RefreshCw size={13} />Làm mới</button>
      <PageActions>
        <button className="admin-primary admin-icon-action" onClick={() => setShowComposer((open) => !open)} aria-expanded={showComposer} aria-controls="webhook-composer"><Plus size={14} />Xếp hàng webhook</button>
      </PageActions>
      </div>
      {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
      <p className="muted">Hiển thị tối đa {limit} job mới nhất phù hợp. Các trang chia số job đã tải; job cũ hơn không nằm trong danh sách này.</p>
      <AsyncState {...jobs} onRetry={jobs.reload} isEmpty={(d) => d.items.length === 0} emptyText="Không có job webhook với bộ lọc này.">
        {(d) => (
          <PaginatedList key={qs.toString()} items={d.items} label="Webhook">
            {(visible) => <div className="scroll">
            <table className="admin-webhooks-table">
              <thead><tr><th>Tạo lúc</th><th>Topic</th><th>Trạng thái</th><th>request</th><th>Lần thử tiếp</th><th>Request ID</th><th>Thao tác</th></tr></thead>
              <tbody>
                {visible.map((j) => (
                  <Fragment key={j.id}>
                    <tr>
                      <td className="admin-webhook-time">{new Date(j.createdAt).toLocaleDateString('vi-VN')}<small>{new Date(j.createdAt).toLocaleTimeString('vi-VN')}</small></td><td>{j.topic}{j.replayOfId && <small>Gửi lại</small>}</td>
                      <td><span className="pill" data-tone={statusTone(j.status)} title={j.status}>{statusLabels[j.status] ?? j.status}</span></td>
                      <td>{j.attemptCount}/{j.maxAttempts}</td><td>{j.status === 'PENDING' ? new Date(j.nextAttemptAt).toLocaleTimeString('vi-VN') : '-'}</td>
                      <td>{j.requestId ? <a className="admin-webhook-request" href="#filter" title={j.requestId} onClick={(e) => { e.preventDefault(); if (j.requestId) setRequestId(j.requestId); }}>{j.requestId}</a> : '—'}</td>
                      <td><div className="admin-webhook-actions"><button className="admin-icon-action" onClick={() => replay(j.id)}><RotateCcw size={12} />Gửi lại</button><button className="admin-icon-action" aria-label={`Xem các lần thử của ${j.id}`} aria-expanded={expandedId === j.id} aria-controls={`webhook-attempts-${j.id}`} onClick={() => setExpandedId(expandedId === j.id ? null : j.id)}>Lịch sử{expandedId === j.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}</button></div></td>
                    </tr>
                    {expandedId === j.id && <tr><td colSpan={7}><div className="admin-webhook-history" id={`webhook-attempts-${j.id}`}>
                      <h4>Lịch sử gửi</h4>
                      {j.lastError && <p className="admin-error-text">{j.lastError}</p>}
                      {!j.attempts.length && <p>Chưa có lần gửi nào.</p>}
                      {j.attempts.map((a) => (
                        <p key={a.id}>
                          #{a.attemptNo} {a.status} {a.httpStatus ?? ''} bởi {a.workerId}
                          {a.deliveries > 1 ? ` / gửi ${a.deliveries} lần (trùng)` : ''}
                          {a.possibleDuplicate ? ' / có thể trùng (lần thử trước bị bỏ dở)' : ''}
                          {a.lateCompletion ? ' / hoàn tất muộn (mất lease)' : ''}
                          {a.error ? ` / ${a.error}` : ''}
                        </p>
                      ))}
                    </div></td></tr>}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>}
          </PaginatedList>
        )}
      </AsyncState>
    </div>
  );
}
