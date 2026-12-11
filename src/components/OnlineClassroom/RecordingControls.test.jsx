import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTracks } from '@livekit/components-react';
import { Track } from 'livekit-client';
import { toast } from 'sonner';
import { useClassroomRecording } from '../../hooks/useClassroomRecording.js';
import { getCurrentRecording, startRecording } from '../../services/recordingApi.js';
import { RecordingButton, RecordingIndicator } from './RecordingControls.jsx';

const room = vi.hoisted(() => ({ on: vi.fn(), off: vi.fn() }));
vi.mock('@livekit/components-react', () => ({
  useRoomContext: () => room,
  useTracks: vi.fn(),
}));
vi.mock('../../services/recordingApi.js', async (importOriginal) => ({
  ...await importOriginal(),
  getCurrentRecording: vi.fn(),
  startRecording: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }));

globalThis.React = React;
beforeEach(() => {
  vi.resetAllMocks();
  useTracks.mockReturnValue([]);
  getCurrentRecording.mockResolvedValue({ enabled: true, canManage: true, recording: null });
  startRecording.mockResolvedValue({ id: 'recording-id', status: 'starting' });
});
afterEach(cleanup);

const RoomRecordingButton = () => {
  const { enabled, canManage, recording, hasPublishedTrack, busy, start, stop } = useClassroomRecording('schedule-id');
  return (
    <RecordingButton
      enabled={enabled}
      canManage={canManage}
      recording={recording}
      hasPublishedTrack={hasPublishedTrack}
      busy={busy}
      onStart={start}
      onStop={stop}
    />
  );
};

it('shows the record button only to managers when recording is enabled', () => {
  const { rerender } = render(<RecordingButton enabled canManage={false} recording={null} />);
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<RecordingButton enabled={false} canManage recording={null} />);
  expect(screen.queryByRole('button')).toBeNull();
  const onStart = vi.fn();
  rerender(<RecordingButton enabled canManage recording={null} hasPublishedTrack onStart={onStart} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ghi hình' }));
  expect(onStart).toHaveBeenCalled();
});

it('keeps Record clickable and warns without starting when there is only a placeholder', async () => {
  useTracks.mockReturnValue([{ source: Track.Source.Camera, participant: { identity: 'teacher' } }]);
  render(<RoomRecordingButton />);
  const button = await screen.findByRole('button', { name: 'Ghi hình' });
  const description = 'Hãy bật mic, camera hoặc chia sẻ màn hình trước. Bản ghi chỉ bắt đầu khi lớp có âm thanh hoặc hình ảnh.';

  expect(button).toBeEnabled();
  expect(button).toHaveAttribute('title', description);
  fireEvent.click(button);
  expect(toast.warning).toHaveBeenCalledExactlyOnceWith('Chưa thể ghi hình', { description });
  expect(startRecording).not.toHaveBeenCalled();
});

it('allows starting when a muted, unsubscribed remote publication appears', async () => {
  const { rerender } = render(<RoomRecordingButton />);
  const button = await screen.findByRole('button', { name: 'Ghi hình' });
  fireEvent.click(button);
  expect(startRecording).not.toHaveBeenCalled();
  expect(useTracks).toHaveBeenCalledWith(
    [Track.Source.Camera, Track.Source.Microphone, Track.Source.ScreenShare],
    { onlySubscribed: false },
  );

  useTracks.mockReturnValue([{
    source: Track.Source.Microphone,
    participant: { identity: 'student', isLocal: false },
    publication: { isMuted: true, isSubscribed: false },
  }]);
  rerender(<RoomRecordingButton />);
  expect(button).toHaveAttribute('title', 'Ghi hình buổi học (cả lớp sẽ thấy chỉ báo đang ghi)');
  fireEvent.click(button);
  await screen.findByRole('button', { name: 'Đang bắt đầu…' });
  expect(startRecording).toHaveBeenCalledExactlyOnceWith('schedule-id');
  expect(toast.warning).toHaveBeenCalledTimes(1);
});

it('shows the waiting hint while starting and updates it as a track appears or disappears', async () => {
  getCurrentRecording.mockResolvedValue({ enabled: true, canManage: true, recording: { status: 'starting' } });
  const { rerender } = render(<RoomRecordingButton />);
  expect(await screen.findByRole('status')).toHaveTextContent('Đang chờ mic/camera để bắt đầu ghi…');
  expect(screen.getByRole('button', { name: 'Đang bắt đầu…' })).toBeDisabled();

  useTracks.mockReturnValue([{ source: Track.Source.ScreenShare, publication: {} }]);
  rerender(<RoomRecordingButton />);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();

  useTracks.mockReturnValue([]);
  rerender(<RoomRecordingButton />);
  expect(screen.getByRole('status')).toHaveTextContent('Đang chờ mic/camera để bắt đầu ghi…');
});

it('stops an active recording and locks the button while it is stopping', () => {
  const onStop = vi.fn();
  const { rerender } = render(<RecordingButton enabled canManage recording={{ id: 'r', status: 'active' }} onStop={onStop} />);
  const button = screen.getByRole('button', { name: 'Dừng ghi' });
  expect(button).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button);
  expect(onStop).toHaveBeenCalled();
  rerender(<RecordingButton enabled canManage recording={{ id: 'r', status: 'stopping' }} onStop={onStop} />);
  expect(screen.getByRole('button', { name: 'Đang dừng…' })).toBeDisabled();
});

it('indicates recording from the API or from the LiveKit room state', () => {
  const { rerender } = render(<RecordingIndicator recording={null} roomRecording={false} />);
  expect(screen.queryByRole('status')).toBeNull();
  rerender(<RecordingIndicator recording={{ status: 'active' }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Đang ghi hình');
  rerender(<RecordingIndicator recording={null} roomRecording />);
  expect(screen.getByRole('status')).toHaveTextContent('Đang ghi hình');
});

it('blocks recording start while breakout is open and enables it again on close', () => {
  const onStart = vi.fn();
  const reason = 'Không thể ghi hình khi đang chia nhóm';
  const { rerender } = render(<RecordingButton enabled canManage recording={null} hasPublishedTrack onStart={onStart} startDisabledReason={reason} />);
  const button = screen.getByRole('button', { name: 'Ghi hình' });
  expect(button).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent(reason);
  fireEvent.click(button);
  expect(onStart).not.toHaveBeenCalled();
  rerender(<RecordingButton enabled canManage recording={null} hasPublishedTrack onStart={onStart} />);
  expect(button).toBeEnabled();
  fireEvent.click(button);
  expect(onStart).toHaveBeenCalledOnce();
});
