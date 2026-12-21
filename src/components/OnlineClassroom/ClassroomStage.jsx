import { useEffect, useRef, useState } from 'react';
import {
  FocusLayout,
  ParticipantTile,
  useSpeakingParticipants,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import { ShareAnnotations } from './drawing/ShareAnnotations.jsx';

export function ClassroomStage({ tracks, hostIdentity, compact = false, socket, scheduleId, isHost, canWrite, presentationFocus }) {
  const speakers = useSpeakingParticipants();
  const [mobile, setMobile] = useState(
    () => window.matchMedia?.('(max-width: 767px)').matches ?? false,
  );
  const [page, setPage] = useState(0);
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 767px)');
    if (!query) return;
    const change = () => setMobile(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  const share = tracks.find(
    (track) =>
      track.source === Track.Source.ScreenShare && track.publication?.track,
  );
  const sid = share?.publication?.trackSid;
  const previousSid = useRef();
  useEffect(() => {
    const previous = previousSid.current;
    previousSid.current = sid;
    if (previous && previous !== sid && isHost && socket?.connected && socket.classroomReady) {
      socket.emit('annotation:clear', { scheduleId, data: { surface: `share:${previous}` } });
    }
  }, [sid, socket, scheduleId, isHost]);

  const cameras = tracks.filter(
    (track) => track.source === Track.Source.Camera,
  );
  const speaker = cameras.find(
    (track) =>
      track.participant?.identity === speakers[0]?.identity &&
      speakers[0]?.identity,
  );
  const host = cameras.find(
    (track) => hostIdentity && track.participant?.identity === hostIdentity,
  );
  const focus = share || speaker || host || cameras[0];
  const thumbnails =
    presentationFocus?.focused ? [] : compact || share ? cameras : cameras.filter((track) => track !== focus);
  const pageSize = mobile ? 3 : 5;
  const pages = Math.max(1, Math.ceil(thumbnails.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = thumbnails.slice(
    current * pageSize,
    (current + 1) * pageSize,
  );
  const filmstrip = (
    <div className="live-filmstrip" aria-label="Video người tham gia">
      {pages > 1 && (
        <button
          className="live-filmstrip-arrow"
          type="button"
          disabled={current === 0}
          onClick={() => setPage(current - 1)}
          aria-label="Trang video trước"
        >
          ‹
        </button>
      )}
      <div
        className="live-filmstrip-tiles"
        style={{ '--live-filmstrip-count': Math.max(1, visible.length) }}
      >
        {visible.map((track, index) => (
          <ParticipantTile
            key={`${track.participant?.identity || index}:${track.source}`}
            trackRef={track}
          />
        ))}
        {compact && !visible.length && (
          <p className="live-camera-empty">Camera sẽ xuất hiện tại đây.</p>
        )}
      </div>
      {pages > 1 && (
        <button
          className="live-filmstrip-arrow"
          type="button"
          disabled={current === pages - 1}
          onClick={() => setPage(current + 1)}
          aria-label="Trang video sau"
        >
          ›
        </button>
      )}
      {pages > 1 && (
        <span className="sr-only" aria-live="polite">
          Trang video {current + 1} / {pages}
        </span>
      )}
    </div>
  );

  return (
    <div
      className={compact ? 'live-stage live-stage--compact' : `live-stage live-stage--zoom${thumbnails.length ? '' : ' live-stage--single'}`}
    >
      {(compact || thumbnails.length > 0) && filmstrip}
      {focus && (!compact || sid) ? (
        <div
          style={compact ? { display: 'none' } : undefined}
          className={`live-spotlight${share ? ' live-spotlight--share' : ' live-spotlight--camera'}`}
          aria-label={share ? 'Màn hình đang chia sẻ' : 'Video chính'}
        >
          {!compact && <FocusLayout trackRef={focus} />}
          {sid && !compact && presentationFocus && (
            <button type="button" className="live-focus-toggle" aria-pressed={presentationFocus.focused}
              onClick={presentationFocus.toggle}>
              {presentationFocus.focused ? 'Thoát tập trung' : 'Toàn màn hình (tập trung)'}
            </button>
          )}
          {sid && (
            <ShareAnnotations
              key={sid}
              surface={`share:${sid}`}
              socket={socket}
              scheduleId={scheduleId}
              isHost={isHost}
              canWrite={canWrite}
              hidden={compact}
            />
          )}
        </div>
      ) : !compact && (
        <div className="live-stage-empty">
          <span aria-hidden="true">◉</span>
          <h2>Phòng học đã sẵn sàng</h2>
          <p>Video sẽ xuất hiện khi bạn hoặc người tham gia bật camera.</p>
        </div>
      )}
    </div>
  );
}
