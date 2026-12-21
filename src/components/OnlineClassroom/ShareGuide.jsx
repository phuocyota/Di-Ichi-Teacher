import { useRef } from 'react';

const hintKey = 'live-classroom.hide-powerpoint-hint';

export function ShareGuide({ children, camera }) {
  const dialog = useRef(null);
  const share = useRef(null);
  const skip = useRef(null);
  const continuing = useRef(false);
  const intercept = event => {
    const button = event.target.closest('button[data-lk-source="screen_share"]');
    if (!button || continuing.current || button.dataset.lkEnabled === 'true' || !dialog.current.showModal) return;
    try { if (localStorage.getItem(hintKey) === '1') return; } catch { /* Optional preference. */ }
    event.preventDefault();
    event.stopPropagation();
    share.current = button;
    dialog.current.showModal();
  };
  const proceed = () => {
    if (skip.current.checked) {
      try { localStorage.setItem(hintKey, '1'); } catch { /* Optional preference. */ }
    }
    dialog.current.close();
    // Keep the original LiveKit capture options and the user's transient activation.
    continuing.current = true;
    try { share.current.click(); } finally { continuing.current = false; }
  };
  return <>
    <div className="live-media-controls" onClickCapture={intercept}>{children}</div>
    <dialog ref={dialog} className="live-share-guide" aria-labelledby="live-share-title">
      <h2 id="live-share-title">Chia sẻ PowerPoint</h2>
      <p><b>Hai màn hình</b> · Giữ lớp ở màn hình 1, trình chiếu và chia sẻ màn hình 2.</p>
      <p><b>Một màn hình</b> · Trong Slide Show → Set Up Slide Show, chọn “Browsed by an individual (window)”. Chia sẻ cửa sổ PowerPoint rồi về lớp để chú thích.</p>
      <p><b>Toàn màn hình</b> · Mở Camera học sinh và dùng bút PowerPoint (Windows: Ctrl+P để viết, Ctrl+E để tẩy, E để xoá). Nếu macOS che camera ở Space khác, hãy trình chiếu trong cửa sổ.</p>
      <label><input type="checkbox" ref={skip} /> Không hiện lại</label>
      <div>
        <button type="button" onClick={() => dialog.current.close()}>Huỷ</button>
        <button type="button" disabled={Boolean(camera.target)} onClick={() => camera.open()}>Mở Camera học sinh</button>
        <button type="button" onClick={proceed}>Tiếp tục chia sẻ</button>
      </div>
    </dialog>
  </>;
}
