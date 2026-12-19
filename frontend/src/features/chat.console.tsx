import { useState } from 'react';
import { AsyncState } from '../components/AsyncState';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import type { ConsoleTab } from './registry';
import { PaginatedList } from '../components/console/PaginatedList';
import { PageActions } from '../components/console/PageActions';
import { Plus } from 'lucide-react';

interface AdminConversation {
  id: string;
  rowId: string;
  shopName: string;
  buyerNickname: string;
  buyerUserId: string;
  buyerImUserId: string;
  identityKnown: boolean;
  messages: number;
  agentJoined: boolean;
  canSendMessage: boolean;
  dropSendResponse: boolean;
  complaintTestLabel: boolean;
}

/** Conversation controls. `complaint test label` is seeded TEST DATA, not an AI/classifier result. */
export function ChatPanel({ shopId }: { shopId: string }) {
  const list = useAsync(() => api<{ items: AdminConversation[] }>('/test-admin/chat/conversations'), [], 5000);
  const [msg, setMsg] = useState<string>();
  async function run(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      setMsg(label);
      list.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  const post = (path: string, body: unknown) => api(`/test-admin/chat/conversations/${path}`, { method: 'POST', body });
  return (
    <div>
      <PageActions>
        <button className="admin-primary admin-icon-action" onClick={() => void run('Đã tạo cuộc trò chuyện chưa liên kết.', () => api('/test-admin/chat/conversations', { method: 'POST', body: { shopId, unknownBuyerNickname: 'unlinked_user', text: 'Hello from an unknown TikTok user' } }))} disabled={!shopId}>
          <Plus size={14} aria-hidden="true" />Cuộc trò chuyện mới
        </button>
      </PageActions>
      {msg ? <div className="state state-empty" role="status">{msg}</div> : null}
      <AsyncState {...list} onRetry={list.reload} isEmpty={(d) => d.items.length === 0} emptyText="Chưa có cuộc trò chuyện. Hãy seed shop trước.">
        {(d) => (
          <PaginatedList items={d.items} label="cuộc trò chuyện" initialPageSize={5}>{(visible) => <div className="scroll"><table className="admin-chat-table">
            <thead><tr><th>Shop</th><th>Người mua</th><th>Định danh</th><th>Tin</th><th>Cờ</th><th>Điều khiển</th></tr></thead>
            <tbody>
              {visible.map((c) => (
                <tr key={c.rowId}>
                  <td>{c.shopName}</td>
                  <td>{c.buyerNickname}<div className="muted">user_id {c.buyerUserId}<br />im_user_id {c.buyerImUserId}</div></td>
                  <td>{c.identityKnown ? <span className="pill ok">đã liên kết</span> : <span className="pill bad">chưa liên kết</span>}</td>
                  <td>{c.messages}</td>
                  <td><div className="admin-chat-flags">
                    {c.complaintTestLabel ? <span className="pill warn">nhãn test khiếu nại</span> : null}
                    {c.agentJoined ? <span className="pill" data-tone="success">nhân viên đã tham gia</span> : null}
                    {!c.canSendMessage ? <span className="pill bad">không gửi được</span> : null}
                    {c.dropSendResponse ? <span className="pill bad">mất phản hồi khi gửi</span> : null}
                  </div></td>
                  <td><div className="admin-chat-controls">
                    <button data-tone="info" onClick={() => void run('Đã gửi tin nhắn người mua.', () => post(`${c.rowId}/buyer-message`, { text: 'Test buyer message' }))}>Tin nhắn người mua</button>
                    <button data-tone="warning" onClick={() => void run('Đã lưu tin nhắn người mua, không gửi sự kiện.', () => post(`${c.rowId}/buyer-message`, { text: 'Message with a lost event', suppressEvent: true }))}>Mất sự kiện</button>
                    <button data-tone="warning" onClick={() => void run('Đã lưu tin nhắn người mua, sự kiện gửi trùng.', () => post(`${c.rowId}/buyer-message`, { text: 'Message with a duplicated event', duplicateEvent: true }))}>Trùng sự kiện</button>
                    <button data-tone={c.agentJoined ? 'warning' : 'success'} onClick={() => void run('Đã đổi trạng thái nhân viên.', () => post(`${c.rowId}/agent`, { joined: !c.agentJoined }))}>{c.agentJoined ? 'Nhân viên rời đi' : 'Nhân viên tham gia'}</button>
                    <button data-tone={c.canSendMessage ? 'danger' : 'success'} onClick={() => void run('Đã đổi cờ.', () => post(`${c.rowId}/flags`, { canSendMessage: !c.canSendMessage }))}>{c.canSendMessage ? 'Chặn gửi' : 'Cho phép gửi'}</button>
                    <button data-tone={c.dropSendResponse ? 'success' : 'danger'} onClick={() => void run('Đã đổi cờ.', () => post(`${c.rowId}/flags`, { dropSendResponse: !c.dropSendResponse }))}>{c.dropSendResponse ? 'Ngừng bỏ phản hồi' : 'Bỏ phản hồi khi gửi'}</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table></div>}</PaginatedList>
        )}
      </AsyncState>
    </div>
  );
}

const tabs: ConsoleTab[] = [{ path: 'chat', label: 'Chat', order: 80, render: (c) => <ChatPanel {...c} /> }];
export default tabs;
