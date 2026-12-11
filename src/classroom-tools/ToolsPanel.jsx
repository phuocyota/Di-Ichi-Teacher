import React, { useState } from 'react';

export function ToolsPanel({ state, send, busy }) {
  const [durationSec, setDurationSec] = useState('60');
  const [count, setCount] = useState(1);
  const [includeOffline, setIncludeOffline] = useState(false);
  const [excludePicked, setExcludePicked] = useState(true);
  const timer = state?.activity?.kind === 'timer' ? state.activity : null;
  const spin = (reset) => send('tool:wheel', { includeOffline, excludePicked, ...(reset ? { reset } : {}) });

  return <fieldset className="live-engagement-form" disabled={busy}>
    <form onSubmit={(event) => {
      event.preventDefault();
      void send('tool:timer', { action: 'start', durationSec: Number(durationSec) });
    }}>
      <h3>Đồng hồ đếm ngược</h3>
      <label>Thời lượng (giây)<input type="number" min="5" max="3600" required value={durationSec} onChange={(event) => setDurationSec(event.target.value)} /></label>
      <div className="live-engagement-actions">
        <button type="submit">Bắt đầu</button>
        {timer?.status === 'running' && <button type="button" onClick={() => send('tool:timer', { action: 'pause' })}>Tạm dừng</button>}
        {timer?.status === 'paused' && <button type="button" onClick={() => send('tool:timer', { action: 'resume' })}>Tiếp tục</button>}
        {timer && <button type="button" onClick={() => send('tool:timer', { action: 'reset' })}>Đặt lại đồng hồ</button>}
      </div>
    </form>
    <section>
      <h3>Xúc xắc</h3>
      <label>Số xúc xắc<select value={count} onChange={(event) => setCount(Number(event.target.value))}>
        {[1, 2, 3].map((number) => <option key={number}>{number}</option>)}
      </select></label>
      <button type="button" onClick={() => send('tool:dice', { count })}>Gieo xúc xắc</button>
    </section>
    <section>
      <h3>Vòng quay tên</h3>
      <label><input type="checkbox" checked={includeOffline} onChange={(event) => setIncludeOffline(event.target.checked)} />Bao gồm học sinh ngoại tuyến</label>
      <label><input type="checkbox" checked={excludePicked} onChange={(event) => setExcludePicked(event.target.checked)} />Loại tên đã chọn</label>
      <div className="live-engagement-actions">
        <button type="button" onClick={() => spin(false)}>Quay vòng</button>
        <button type="button" onClick={() => spin(true)}>Đặt lại danh sách</button>
      </div>
    </section>
    <label><input type="checkbox" checked={state?.settings?.studentEffectsAllowed ?? true}
      onChange={(event) => send('classroom:settings', { studentEffectsAllowed: event.target.checked })} />Cho phép học sinh dùng hiệu ứng</label>
    {state?.activity && <button type="button" onClick={() => send('tool:close')}>Đóng hoạt động</button>}
  </fieldset>;
}
