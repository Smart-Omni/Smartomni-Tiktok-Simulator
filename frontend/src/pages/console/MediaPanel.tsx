import { useState, type FormEvent } from 'react';
import { Copy, FileUp, Upload } from 'lucide-react';
import { mediaFileProblem, uploadSimulatorMedia, type MediaUploadResult } from './mediaEndpoints';

export function MediaPanel() {
  const [file, setFile] = useState<File>();
  const [customMediaId, setCustomMediaId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [result, setResult] = useState<MediaUploadResult>();
  const problem = file ? mediaFileProblem(file) : undefined;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || busy || problem) return;
    setBusy(true); setError(''); setResult(undefined); setCopied('');
    try { setResult(await uploadSimulatorMedia(file, customMediaId)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(`Đã sao chép ${label}`); }
    catch { setCopied('Không sao chép được. Hãy chọn và sao chép thủ công.'); }
  }
  return <div className="admin-media-panel">
    <form aria-label="Tải media" onSubmit={(event) => void submit(event)}>
      <label className="admin-media-picker"><FileUp size={25} aria-hidden="true" /><span>Chọn media hoặc bằng chứng<small>Một file · Tối đa 5 MB</small></span><input aria-label="File media" type="file" disabled={busy} onChange={(event) => { setFile(event.target.files?.[0]); setResult(undefined); setError(''); setCopied(''); }} /></label>
      <div className="admin-media-option"><label htmlFor="custom-media-id">Media ID tùy chọn (không bắt buộc)</label><input id="custom-media-id" aria-describedby="custom-media-id-hint" disabled={busy} value={customMediaId} onChange={(event) => { setCustomMediaId(event.target.value); setResult(undefined); setError(''); setCopied(''); }} /><small id="custom-media-id-hint">Để trống để dùng ID do simulator tạo.</small></div>
      {file && <p className="admin-media-selection">{file.name} · {file.size < 1024 ? `${file.size} bytes` : `${(file.size / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KB`}</p>}
      {problem && <div className="state state-error" role="alert">{problem}</div>}
      {error && <div className="state state-error" role="alert">{error}</div>}
      <div className="admin-media-actions"><button className="admin-primary admin-icon-action" disabled={!file || !!problem || busy || !!result}><Upload size={14} />{busy ? 'Đang tải lên…' : 'Tải media'}</button></div>
    </form>
    {result && <section className="admin-media-result" aria-label="Media đã tải lên"><div role="status">API đã trả về thông tin media</div>{([['Media ID', result.media_id], ['Media URL', result.media_url]] as const).map(([label, value]) => <div className="admin-media-result-row" key={label}><label>{label}<input readOnly value={value} /></label><button aria-label={`Sao chép ${label}`} onClick={() => void copy(value, label)}><Copy size={14} /></button></div>)}<p className="muted">Backend trả về URL của simulator; API này không cung cấp file để tải xuống.</p></section>}
    {copied && <p role="status" className="muted">{copied}</p>}
  </div>;
}
