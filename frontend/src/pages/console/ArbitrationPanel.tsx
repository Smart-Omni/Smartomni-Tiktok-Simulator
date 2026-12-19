import { useState, type FormEvent } from 'react';
import { Scale } from 'lucide-react';
import { arbitrateAftersale, type ArbitrationDecision } from './adminEndpoints';
import { statusTone } from '../../components/console/statusTone';

export function ArbitrationPanel({ shopId, initialRef = '' }: { shopId: string; initialRef?: string }) {
  const [ref, setRef] = useState(initialRef);
  const [decision, setDecision] = useState<ArbitrationDecision>('IN_ARBITRATION');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ id: string; arbitration_status: ArbitrationDecision; changed: boolean }>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ref.trim() || busy) return;
    setBusy(true); setError(undefined); setResult(undefined);
    try { setResult(await arbitrateAftersale(shopId, ref.trim(), decision, note.trim())); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="admin-arbitration-layout">
      <form onSubmit={submit} className="admin-surface admin-form">
        <label>Mã yêu cầu hoàn/hủy<input required value={ref} disabled={busy} onChange={(e) => { setRef(e.target.value); setResult(undefined); }} placeholder="Mã yêu cầu ở mục Trả hàng & hoàn tiền" /></label>
        <label>Trạng thái phân xử<select value={decision} disabled={busy} onChange={(e) => setDecision(e.target.value as ArbitrationDecision)}><option value="IN_ARBITRATION">Mở khiếu nại — IN_ARBITRATION</option><option value="ARBITRATION_WIN">Kết luận — ARBITRATION_WIN</option><option value="ARBITRATION_LOSS">Kết luận — ARBITRATION_LOSS</option></select></label>
        <label>Ghi chú của nhân viên vận hành <span className="muted">Không bắt buộc · tối đa 300 ký tự</span><textarea maxLength={300} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} /></label>
        <button data-tone={statusTone(decision)} type="submit" disabled={!ref.trim() || busy}>{busy ? 'Đang áp dụng…' : 'Áp dụng kết quả phân xử'}</button>
        {error && <div className="state state-error" role="alert">{error}</div>}
        {result && <div className="state state-empty" role="status"><div><strong>{result.changed ? 'Đã áp dụng kết quả' : 'Đã ở trạng thái này'}</strong><p>Yêu cầu {result.id}</p><span className="pill" data-tone={statusTone(result.arbitration_status)}>{result.arbitration_status}</span></div></div>}
      </form>
      <aside className="admin-callout"><Scale size={20} /><div><strong>Vòng đời khiếu nại</strong><ol><li>NO_ARBITRATION</li><li>IN_ARBITRATION</li><li>ARBITRATION_WIN hoặc ARBITRATION_LOSS</li></ol></div></aside>
    </div>
  );
}
