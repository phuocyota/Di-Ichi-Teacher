import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ClassroomRecordingsPage } from './ClassroomRecordingsPage.jsx';
import { deleteRecording, getRecordingUrl, getTeacherRecordings } from '../../services/recordingApi.js';
globalThis.React = React;

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('../../services/recordingApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getTeacherRecordings: vi.fn(),
  getRecordingUrl: vi.fn(),
  deleteRecording: vi.fn(),
}));

const recording = {
  id: 'rec-1',
  status: 'completed',
  className: 'Lớp A1',
  courseName: 'Tiếng Nhật N5',
  scheduleStartAt: '2026-12-01T01:00:00.000Z',
  durationSeconds: 3725,
  sizeBytes: 5 * 1024 * 1024,
  canPlay: true,
  canManage: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  getTeacherRecordings.mockResolvedValue([recording, { ...recording, id: 'rec-2', status: 'active', canPlay: false, durationSeconds: null, sizeBytes: null }]);
  getRecordingUrl.mockResolvedValue({ url: '/api/classroom-recordings/rec-1/stream?token=t' });
  deleteRecording.mockResolvedValue({ id: 'rec-1', deleted: true });
});
afterEach(cleanup);

it('lists recordings with duration and size, and only lets finished ones play', async () => {
  render(<ClassroomRecordingsPage />);
  expect(await screen.findByText('1:02:05')).toBeInTheDocument();
  expect(screen.getByText('5.0 MB')).toBeInTheDocument();
  const [playFinished, playLive] = screen.getAllByRole('button', { name: 'Xem' });
  expect(playLive).toBeDisabled();
  // Bản ghi đang ghi không được xoá.
  expect(screen.getAllByRole('button', { name: 'Xoá' })).toHaveLength(1);
  fireEvent.click(playFinished);
  const dialog = await screen.findByRole('dialog', { name: 'Xem bản ghi' });
  expect(getRecordingUrl).toHaveBeenCalledWith('rec-1', 'playback');
  expect(dialog.querySelector('video')).toHaveAttribute('src', '/api/classroom-recordings/rec-1/stream?token=t');
});

it('deletes a recording after confirmation', async () => {
  render(<ClassroomRecordingsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Xoá' }));
  expect(screen.getByText('Xoá bản ghi này? Không thể khôi phục.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
  await waitFor(() => expect(deleteRecording).toHaveBeenCalledWith('rec-1'));
  await waitFor(() => expect(screen.queryByText('1:02:05')).toBeNull());
});

it('shows a notice when the feature is disabled', async () => {
  getTeacherRecordings.mockRejectedValue({ response: { status: 404 } });
  render(<ClassroomRecordingsPage />);
  expect(await screen.findByText('Chức năng ghi hình lớp học chưa được bật.')).toBeInTheDocument();
});
