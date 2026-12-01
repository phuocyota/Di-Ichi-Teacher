import { Circle, Square } from 'lucide-react';
import { isRecordingLive, recordingStatusLabels } from '../../services/recordingApi.js';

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
export const RecordingButton = ({ enabled, canManage, recording, busy, onStart, onStop }) => {
  if (!enabled || !canManage) return null;
  const live = isRecordingLive(recording);
  const pending = recording?.status === 'starting' || recording?.status === 'stopping';
  const label = busy
    ? 'Đang xử lý…'
    : recording?.status === 'stopping'
      ? 'Đang dừng…'
      : recording?.status === 'starting'
        ? 'Đang bắt đầu…'
        : live
          ? 'Dừng ghi'
          : 'Ghi hình';
  const Icon = live ? Square : Circle;
  return (
    <button
      type="button"
      className={`live-recording-toggle${live ? ' is-recording' : ''}`}
      aria-pressed={live}
      disabled={busy || pending}
      title={live ? 'Dừng ghi hình' : 'Ghi hình buổi học (cả lớp sẽ thấy chỉ báo đang ghi)'}
      onClick={live ? onStop : onStart}
    >
      <Icon size={14} aria-hidden="true" fill="currentColor" />
      {label}
    </button>
  );
};
