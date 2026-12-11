import { Circle, Square } from 'lucide-react';
import { toast } from 'sonner';
import { isRecordingLive, recordingStatusLabels } from '../../services/recordingApi.js';

const trackRequiredMessage = 'Hãy bật mic, camera hoặc chia sẻ màn hình trước. Bản ghi chỉ bắt đầu khi lớp có âm thanh hoặc hình ảnh.';

/** Chỉ báo đang ghi hình: theo API hoặc theo trạng thái ghi của phòng LiveKit. */
export const RecordingIndicator = ({ recording, roomRecording }) => {
  if (!isRecordingLive(recording) && !roomRecording) return null;
  return (
    <span className="live-recording-badge" role="status" aria-live="polite">
      <span className="live-recording-dot" aria-hidden="true" />
      {isRecordingLive(recording) ? recordingStatusLabels[recording.status] : 'Đang ghi hình'}
    </span>
  );
};

/** Nút Ghi/Dừng: chỉ giáo viên chính (hoặc Admin) khi backend cho phép (canManage). */
export const RecordingButton = ({ enabled, canManage, recording, hasPublishedTrack, busy, onStart, onStop, startDisabledReason }) => {
  if (!enabled || !canManage) return null;
  const live = isRecordingLive(recording);
  const starting = recording?.status === 'starting';
  const pending = starting || recording?.status === 'stopping';
  const label = busy
    ? 'Đang xử lý…'
    : recording?.status === 'stopping'
      ? 'Đang dừng…'
      : starting
        ? 'Đang bắt đầu…'
        : live
          ? 'Dừng ghi'
          : 'Ghi hình';
  const Icon = live ? Square : Circle;
  const startBlocked = !live && !hasPublishedTrack;
  const title = live ? 'Dừng ghi hình' : 'Ghi hình buổi học (cả lớp sẽ thấy chỉ báo đang ghi)';
  const handleClick = () => {
    if (live) return onStop();
    if (startBlocked) return toast.warning('Chưa thể ghi hình', { description: trackRequiredMessage });
    return onStart();
  };

  return (
    <>
      <button
        type="button"
        className={`live-recording-toggle${live ? ' is-recording' : ''}`}
        aria-pressed={live}
        disabled={busy || pending || (!live && Boolean(startDisabledReason))}
        title={(!live && startDisabledReason) || (startBlocked ? trackRequiredMessage : title)}
        onClick={handleClick}
      >
        <Icon size={14} aria-hidden="true" fill="currentColor" />
        {label}
      </button>
      {!live && startDisabledReason && <span className="text-xs text-slate-300" role="status">{startDisabledReason}</span>}
      {starting && !hasPublishedTrack && (
        <span className="text-xs text-slate-300" role="status">Đang chờ mic/camera để bắt đầu ghi…</span>
      )}
    </>
  );
};
