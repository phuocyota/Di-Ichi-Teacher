import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Track } from 'livekit-client';
import { toast } from 'sonner';

function useCameraWindow() {
  const [target, setTarget] = useState(null);
  const current = useRef(null);
  const dispose = useCallback(() => {
    const previous = current.current;
    current.current = null;
    previous?.pip?.close();
  }, []);
  const close = useCallback(() => {
    dispose();
    setTarget(null);
  }, [dispose]);
  useEffect(() => dispose, [dispose]);

  const open = async (floating = false) => {
    close();
    const session = {};
    current.current = session;
    if (!floating && window.documentPictureInPicture?.requestWindow) {
      try {
        const pip = await window.documentPictureInPicture.requestWindow({ width: 360, height: 640 });
        if (current.current !== session) return pip.close();
        session.pip = pip;
        pip.document.title = 'Camera học sinh';
        for (const node of document.querySelectorAll('style, link[rel="stylesheet"]'))
          pip.document.head.append(node.cloneNode(true));
        pip.addEventListener('pagehide', () => {
          if (current.current === session) {
            current.current = null;
            setTarget(null);
          }
        }, { once: true });
        setTarget(pip);
        return;
      } catch {
        session.pip?.close();
        if (current.current !== session) return;
      }
    }
    if (!floating) toast.info('Camera đang nổi trong lớp. Dùng Chrome hoặc Edge 116+ trên máy tính để mở cửa sổ riêng.');
    setTarget('floating');
  };
  return { target, open, close };
}

export function useStudentCameras(tracks, participants, hostIdentity) {
  const camera = useCameraWindow();
  const [page, setPage] = useState(0);
  const [auto, setAuto] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [layout, setLayout] = useState({ columns: 2, rows: 3 });
  const { columns, rows } = layout;
  const size = columns * rows;
  const students = useMemo(() => {
    if (!camera.target) return [];
    const cameras = new Map(tracks.filter(({ source, participant }) =>
      source === Track.Source.Camera && !participant.isLocal && participant.identity !== hostIdentity
    ).map(track => [track.participant.identity, track]));
    return participants.filter(item => cameras.has(item.identity) && item.admissionStatus !== 'removed')
      .map(item => {
        const track = cameras.get(item.identity);
        return { ...item, track, enabled: Boolean(track.publication && !track.publication.isMuted) };
      });
  }, [camera.target, tracks, participants, hostIdentity]);
  const pages = Math.max(1, Math.ceil(students.length / size));
  const current = Math.min(page, pages - 1);
  const visible = useMemo(() => collapsed ? [] : students.slice(current * size, (current + 1) * size),
    [students, current, size, collapsed]);
  const cameraPage = useMemo(() => camera.target ? new Set(visible.filter(item => item.enabled).map(item => item.identity)) : null,
    [camera.target, visible]);

  useEffect(() => {
    if (!camera.target) {
      setCollapsed(false);
      setAuto(false);
    }
    setPage(current);
  }, [current, camera.target]);
  useEffect(() => {
    if (!auto || collapsed || pages < 2) return;
    const clock = camera.target === 'floating' ? window : camera.target;
    const timer = clock.setInterval(() => setPage(value => (value + 1) % pages), 10000);
    return () => clock.clearInterval(timer);
  }, [auto, collapsed, pages, camera.target]);

  return { ...camera, cameraPage, visible, pages, current, setPage, auto, setAuto, collapsed,
    setCollapsed, columns, setLayout, total: students.length, enabled: students.filter(item => item.enabled).length };
}

export function usePresentationFocus(sharing, camera) {
  const [focused, setFocused] = useState(false);
  const ownsFullscreen = useRef(false);
  const openedFloating = useRef(false);
  const { open, close } = camera;
  useEffect(() => {
    const changed = () => {
      if (!ownsFullscreen.current || document.fullscreenElement === document.documentElement) return;
      if (openedFloating.current) close();
      openedFloating.current = false;
      ownsFullscreen.current = false;
      setFocused(false);
    };
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [close]);
  useEffect(() => {
    if (!sharing && focused) void document.exitFullscreen().catch(() => {});
  }, [sharing, focused]);
  useEffect(() => () => {
    if (ownsFullscreen.current && document.fullscreenElement === document.documentElement)
      void document.exitFullscreen().catch(() => {});
  }, []);

  const toggle = async () => {
    try {
      if (focused) return await document.exitFullscreen();
      await document.documentElement.requestFullscreen();
      ownsFullscreen.current = true;
      setFocused(true);
      if (!camera.target) {
        openedFloating.current = true;
        void open(true);
      }
    } catch {
      toast.error('Không thể bật hoặc tắt toàn màn hình. Hãy kiểm tra quyền trình duyệt.');
    }
  };
  return { focused, toggle };
}
