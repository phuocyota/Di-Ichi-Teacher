import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoomContext, useTracks } from '@livekit/components-react';
import { RoomEvent, Track } from 'livekit-client';
import { toast } from 'sonner';
import {
  getCurrentRecording,
  isRecordingLive,
  startRecording,
  stopRecording,
} from '../services/recordingApi.js';
import { getClassroomErrorMessage, isFeatureDisabledError } from '../services/classroomApi.js';

const EMPTY = { enabled: false, canManage: false, recording: null };

/**
 * Trạng thái ghi hình của buổi học: hỏi API khi vào/kết nối lại; RecordingStatusChanged của
 * LiveKit báo ngay khi Egress bắt đầu/dừng, đồng bộ 30 giây (3 giây khi đang chuyển trạng thái)
 * là lớp dự phòng.
 */
export function useClassroomRecording(scheduleId) {
  const room = useRoomContext();
  const tracks = useTracks(
    [Track.Source.Camera, Track.Source.Microphone, Track.Source.ScreenShare],
    { onlySubscribed: false },
  );
  const hasPublishedTrack = tracks.some(({ publication }) => Boolean(publication));
  const [state, setState] = useState(EMPTY);
  const [roomRecording, setRoomRecording] = useState(Boolean(room?.isRecording));
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const previous = useRef(undefined);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const next = await getCurrentRecording(scheduleId);
      if (id === request.current) setState({ ...EMPTY, ...next });
    } catch (error) {
      // Lỗi API ghi hình không được làm gián đoạn lớp học; lần đồng bộ sau thử lại.
      if (id === request.current && isFeatureDisabledError(error)) setState(EMPTY);
    }
  }, [scheduleId]);

  useEffect(() => {
    const refresh = () => void load();
    const recordingChanged = (recording) => {
      setRoomRecording(Boolean(recording));
      refresh();
    };
    const handlers = [
      [RoomEvent.Connected, refresh],
      [RoomEvent.Reconnected, refresh],
      [RoomEvent.RecordingStatusChanged, recordingChanged],
    ];
    handlers.forEach(([event, handler]) => room.on(event, handler));
    const requests = request;
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => {
      window.clearInterval(timer);
      handlers.forEach(([event, handler]) => room.off(event, handler));
      // Bỏ kết quả các request còn chạy sau khi rời phòng (bộ đếm, không phải DOM ref).
      requests.current++;
    };
  }, [load, room]);

  const status = state.recording?.status;
  useEffect(() => {
    if (status !== 'starting' && status !== 'stopping') return undefined;
    const timer = window.setTimeout(() => void load(), 3000);
    return () => window.clearTimeout(timer);
  }, [status, state.recording, load]);

  useEffect(() => {
    const before = previous.current;
    previous.current = status ?? null;
    if (before === undefined) return;
    if (status === 'active' && before !== 'active') toast.success('Đã bắt đầu ghi hình buổi học');
    else if (status === 'failed' && before !== 'failed')
      toast.error('Ghi hình thất bại', { description: state.recording?.error });
    else if (isRecordingLive({ status: before }) && !isRecordingLive(state.recording) && status !== 'failed')
      toast.info('Đã dừng ghi hình. Bản ghi sẽ có trong mục Bản ghi lớp học.');
  }, [status, state.recording]);

  const run = useCallback(
    async (action, failure) => {
      if (busy) return;
      setBusy(true);
      try {
        const recording = await action();
        request.current++;
        setState((current) => ({ ...current, recording }));
      } catch (error) {
        toast.error(failure, { description: getClassroomErrorMessage(error) });
        await load();
      } finally {
        setBusy(false);
      }
    },
    [busy, load],
  );

  const recordingId = state.recording?.id;
  const start = useCallback(
    () => run(() => startRecording(scheduleId), 'Không thể bắt đầu ghi hình'),
    [run, scheduleId],
  );
  const stop = useCallback(
    () => recordingId && run(() => stopRecording(scheduleId, recordingId), 'Không thể dừng ghi hình'),
    [run, scheduleId, recordingId],
  );

  return { ...state, roomRecording, hasPublishedTrack, busy, start, stop };
}
