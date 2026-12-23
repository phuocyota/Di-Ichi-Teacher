import { useRef, useState } from 'react';
import { useChat } from '@livekit/components-react';

export function ClassroomChat() {
  const { chatMessages, send, isSending } = useChat();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);
  async function submit(event) {
    event.preventDefault();
    const value = message.trim();
    if (!value || value.length > 500 || isSending || pending.current) return;
    pending.current = true;
    setError('');
    try { await send(value); setMessage(current => current === message ? '' : current); }
    catch { setError('Không gửi được tin nhắn. Vui lòng thử lại.'); }
    finally { pending.current = false; }
  }
  return <section aria-label="Trò chuyện" className="live-chat border-t border-white/10 p-4">
    <h2 className="font-bold">Trò chuyện</h2>
    <ol data-i18n-skip aria-live="polite" className="live-messages my-3 max-h-48 overflow-y-auto">
      {chatMessages.length === 0 && <li className="live-chat-empty"><p>Chưa có tin nhắn</p><span>Trao đổi và đặt câu hỏi cùng lớp tại đây.</span></li>}
        {chatMessages.map((item, index) => <li key={item.id || `${item.timestamp}-${index}`} className="live-message break-words whitespace-pre-wrap"><b>{item.from?.name || item.from?.identity}: </b>{item.message}</li>)}
    </ol>
    <form onSubmit={submit} className="flex gap-2">
      <input aria-label="Tin nhắn" placeholder="Nhắn tin cho lớp…" autoComplete="off" maxLength={500} value={message} onChange={event => setMessage(event.target.value)} className="min-w-0 flex-1 rounded-lg bg-slate-800 p-2 text-white" />
      <button type="submit" disabled={isSending || !message.trim() || message.trim().length > 500} className="rounded-lg bg-brand text-brand-navy enabled:hover:bg-brand-hover disabled:bg-slate-200 disabled:text-slate-700 p-2">Gửi</button>
    </form>
    {error && <p role="alert" className="live-chat-error">{error}</p>}
  </section>;
}
