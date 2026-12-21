import { VideoTrack } from '@livekit/components-react';
import { Hand, X } from 'lucide-react';
import { FloatingCameras } from './FloatingCameras.jsx';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

function CameraGrid({ camera, raisedHands }) {
  const grid = useRef(null);
  const { visible, columns, current, pages, setLayout, setPage, auto, setAuto, target } = camera;
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const columns = Math.max(1, Math.min(3, Math.floor(width / 150)));
      const rows = Math.max(1, Math.min(3, Math.floor(height / 115)));
      setLayout(old => old.columns === columns && old.rows === rows ? old : { columns, rows });
    });
    observer.observe(grid.current);
    return () => observer.disconnect();
  }, [setLayout]);
  return <>
    <div ref={grid} className="student-camera-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {!visible.length && <p>Chưa có học sinh trong phòng.</p>}
      {visible.map(({ identity, studentId, displayName, enabled, track }) =>
        <div className="student-camera-tile" key={identity}>
          {enabled ? <VideoTrack trackRef={track} manageSubscription={false} /> : <span>Tắt camera</span>}
          <strong>{displayName || track.participant.name || identity}</strong>
          {raisedHands.has(studentId) && <Hand aria-label="Đang giơ tay" size={24} />}
        </div>)}
    </div>
    <div className="student-camera-nav">
      {pages > 1 && <>
        <button type="button" aria-label="Trang camera trước" disabled={!current} onClick={() => setPage(current - 1)}>‹</button>
        <span>{current + 1}/{pages}</span>
        <button type="button" aria-label="Trang camera sau" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>›</button>
        <label><input type="checkbox" checked={auto} onChange={event => setAuto(event.target.checked)} /> Tự chuyển 10 s</label>
      </>}
      {target !== 'floating' && <button type="button" onClick={() => window.focus()}>Về lớp học</button>}
    </div>
  </>;
}

export function StudentCameraWindow({ camera, raisedHands }) {
  const { target, close, collapsed, enabled, total } = camera;
  if (!target) return null;
  const title = `${enabled}/${total} học sinh bật camera`;
  const grid = !collapsed && <CameraGrid camera={camera} raisedHands={raisedHands} />;
  if (target === 'floating') return <FloatingCameras title={title} camera={camera}>{grid}</FloatingCameras>;
  return createPortal(
    <section className="student-cameras student-cameras--pip" aria-label="Camera học sinh">
      <header>{title}<button type="button" aria-label="Đóng camera học sinh" onClick={close}><X size={16} /></button></header>
      {grid}
    </section>, target.document.body,
  );
}
