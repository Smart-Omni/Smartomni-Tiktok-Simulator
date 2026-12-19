import { useState } from 'react';
import { AsyncState } from '../../components/AsyncState';
import { api } from '../../lib/api';
import { useAsync } from '../../lib/useAsync';

interface Status {
  service: string;
  database: { status: string; name: string };
  worker: { enabled: boolean; running: boolean; workerId: string; lastTickAt: string | null; lastError: string | null };
  webhookJobs: Record<string, number>;
  clock: { now: string; systemNow: string; offsetMs: number; frozen: boolean };
  seed: Record<string, number> | null;
  publicApiBaseUrl: string;
  hostCallbackBaseUrl: string;
}

export function StatusPanel({ onSeeded }: { onSeeded: () => void }) {
  const status = useAsync(() => api<Status>('/test-admin/status'), [], 5000);
  const [msg, setMsg] = useState<string>();
  const seed = async () => {
    setMsg('Đang seed...');
    try {
      await api('/test-admin/seed', { method: 'POST' });
      setMsg('Đã seed (idempotent).');
      status.reload();
      onSeeded();
    } catch (e) {
      setMsg(`Seed thất bại: ${(e as Error).message}`);
    }
  };
  return (
    <AsyncState {...status} onRetry={status.reload}>
      {(s) => (
        <div>
          <div className="grid admin-health-grid">
            <div className="card"><h3>Cơ sở dữ liệu</h3><span className={`pill ${s.database.status === 'up' ? 'ok' : 'bad'}`}>{s.database.status}</span> <span className="muted">{s.database.name}</span></div>
            <div className="card">
              <h3>Webhook worker</h3>
              <span className={`pill ${s.worker.running ? 'ok' : 'warn'}`}>{s.worker.running ? 'đang chạy' : s.worker.enabled ? 'đã dừng' : 'đã tắt'}</span>
              <div className="muted">{s.worker.workerId}</div>
              {s.worker.lastError ? <div className="muted">lỗi gần nhất: {s.worker.lastError}</div> : null}
            </div>
            <div className="card"><h3>Đồng hồ nghiệp vụ</h3>{s.clock.now}<div className="muted">{s.clock.frozen ? 'đang dừng' : `lệch ${s.clock.offsetMs} ms`}</div></div>
            <div className="card"><h3>Job webhook</h3>{Object.keys(s.webhookJobs).length === 0 ? <span className="muted">không có</span> : Object.entries(s.webhookJobs).map(([k, v]) => <div key={k}>{k}: {v}</div>)}</div>
          </div>
          <div className="card">
            <h3>Dữ liệu seed</h3>
            {s.seed ? <dl className="admin-seed-counts">{Object.entries(s.seed).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count.toLocaleString('vi-VN')}</dd></div>)}</dl> : <span className="muted">không có dữ liệu</span>}
            <div><button onClick={seed}>Chạy seed (idempotent)</button> {msg ? <span className="muted">{msg}</span> : null}</div>
          </div>
          <details className="admin-connection-details"><summary>Thông tin kết nối</summary><p>API: {s.publicApiBaseUrl}<br />Callback: {s.hostCallbackBaseUrl}</p></details>
        </div>
      )}
    </AsyncState>
  );
}
