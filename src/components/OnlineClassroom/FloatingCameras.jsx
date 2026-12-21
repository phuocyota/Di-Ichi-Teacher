import { useEffect, useRef, useState } from 'react';
import { GripHorizontal, Maximize2, Minus, X } from 'lucide-react';

const positionKey = 'live-classroom.camera-position';

function initialPosition() {
  try {
    const saved = JSON.parse(localStorage.getItem(positionKey));
    if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) return saved;
  } catch { /* Storage may be blocked. */ }
  return { left: window.innerWidth - 352, top: 80 };
}

function clampPosition(node, left, top) {
  return {
    left: Math.max(0, Math.min(left, window.innerWidth - node.offsetWidth)),
    top: Math.max(0, Math.min(top, window.innerHeight - node.offsetHeight)),
  };
}

export function FloatingCameras({ title, camera, children }) {
  const { collapsed, setCollapsed, close } = camera;
  const panel = useRef(null);
  const drag = useRef(null);
  const [position, setPosition] = useState(initialPosition);
  useEffect(() => {
    const node = panel.current;
    const fit = () => setPosition(old => clampPosition(node, old.left, old.top));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);
  const start = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX - position.left, y: event.clientY - position.top };
  };
  const move = event => {
    if (!drag.current || !event.isPrimary) return;
    setPosition(clampPosition(panel.current, event.clientX - drag.current.x, event.clientY - drag.current.y));
  };
  const finish = () => {
    drag.current = null;
    try { localStorage.setItem(positionKey, JSON.stringify(position)); } catch { /* Optional preference. */ }
  };
  return (
    <section ref={panel} style={position} className="student-cameras student-cameras--floating"
      data-collapsed={collapsed} aria-label="Camera học sinh">
      <header>
        <div onPointerDown={start} onPointerMove={move} onLostPointerCapture={finish}>
          <GripHorizontal size={16} /> {title}
        </div>
        <button type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Mở rộng camera' : 'Thu gọn camera'}>
          {collapsed ? <Maximize2 size={16} /> : <Minus size={16} />}
        </button>
        <button type="button" onClick={close} aria-label="Đóng camera học sinh"><X size={16} /></button>
      </header>
      {children}
    </section>
  );
}
