import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RoomContext } from '@livekit/components-react';
import { ParticipantEvent, Room } from 'livekit-client';
import { ScreenShareControls } from './ScreenShareControls.jsx';
import { ShareGuide } from './ShareGuide.jsx';
import { TeacherClassroomExperience } from './TeacherClassroomExperience.jsx';

globalThis.React = React;
vi.mock('../../hooks/useClassroomSocket.js', () => ({
  useClassroomSocket: () => ({ socket: null, connected: true }),
}));
vi.mock('../../hooks/useClassroomRecording.js', () => ({
  useClassroomRecording: () => ({ enabled: false }),
}));
vi.mock('../../services/classroomApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getClassroomParticipants: vi.fn().mockResolvedValue([]),
}));

afterEach(() => {
  cleanup();
  localStorage.removeItem('live-classroom.share-quality');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('renders the real LiveKit controls inside layout context and toggles settings', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
  const room = new Room();
  const view = render(
    <RoomContext.Provider value={room}>
      <TeacherClassroomExperience
        joinData={{ scheduleId: 'schedule-id', permissions: {}, isHost: false }}
        onLeave={vi.fn()}
        onDeviceError={vi.fn()}
      />
    </RoomContext.Provider>,
  );
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    writable: true,
    value() {},
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    writable: true,
    value() {},
  });
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(
    function () {
      this.setAttribute('open', '');
    },
  );
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(
    function () {
      this.removeAttribute('open');
    },
  );
  const footer = screen.getByRole('contentinfo', { name: 'Điều khiển lớp học' });
  expect(footer.parentElement).toHaveClass('live-classroom');
  expect(view.container.querySelector('.live-main')).not.toContainElement(footer);
  const panel = view.container.querySelector('#live-side-panel');
  expect(panel).toHaveAttribute('hidden');
  fireEvent.click(screen.getByRole('button', { name: 'Học sinh', exact: true }));
  expect(panel).not.toHaveAttribute('hidden');
  fireEvent.click(screen.getByRole('button', { name: 'Đóng', exact: true }));
  expect(panel).toHaveAttribute('hidden');
  fireEvent.click(screen.getByRole('button', { name: 'Mở giáo án' }));
  expect(view.container.querySelector('.live-meeting-stage')).toHaveClass(
    'live-meeting-stage--presenting',
  );
  const lesson = view.container.querySelector('.live-lesson-focus');
  expect(lesson).not.toHaveAttribute('hidden');
  expect(
    view.container.querySelector('.live-stage--compact'),
  ).toBeInTheDocument();
  const board = view.container.querySelector('.live-board-workspace');
  const whiteboard = view.container.querySelector('.live-whiteboard-dialog');
  expect(whiteboard).not.toHaveAttribute('open');
  fireEvent.click(
    screen.getByRole('button', { name: 'Bảng trắng', exact: true }),
  );
  expect(whiteboard).toHaveAttribute('open');
  expect(lesson).not.toHaveAttribute('hidden');
  fireEvent.click(screen.getByRole('button', { name: 'Đóng bảng trắng' }));
  expect(whiteboard).not.toHaveAttribute('open');
  expect(view.container.querySelector('.live-board-workspace')).toBe(board);
  expect(view.container.querySelector('.live-lesson-focus')).toBe(lesson);
  const settings = view.container.querySelector('.lk-settings-toggle');
  expect(settings).toBeInTheDocument();
  expect(settings).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(settings);
  expect(settings).toHaveAttribute('aria-pressed', 'true');
  expect(
    screen.getByRole('heading', { name: 'Trò chuyện', hidden: true }),
  ).toBeInTheDocument();
});

function mountSharing() {
  const room = new Room();
  const local = room.localParticipant;
  local.permissions = { canPublish: true, canPublishSources: [] };
  vi.spyOn(local, 'setScreenShareEnabled').mockResolvedValue(undefined);
  const view = render(
    <RoomContext.Provider value={room}>
      <ShareGuide camera={{}}><ScreenShareControls onDeviceError={vi.fn()} /></ShareGuide>
    </RoomContext.Provider>,
  );
  const dialog = view.container.querySelector('dialog');
  dialog.showModal = vi.fn();
  dialog.close = vi.fn();
  const select = screen.getByLabelText('Chất lượng chia sẻ');
  return { local, select, view };
}

it.each([
  ['Cân bằng', 1920, 1080, 15, 3_000_000],
  ['Slide, tài liệu', 1920, 1080, 8, 2_000_000],
  ['Máy yếu', 1280, 720, 15, 1_500_000],
])('passes %s capture and publish options through LiveKit and the share guide', async (label, width, height, frameRate, maxBitrate) => {
  const { local, select } = mountSharing();
  expect(select).toHaveDisplayValue('Cân bằng');
  if (label !== 'Cân bằng') fireEvent.change(select, { target: { value: screen.getByText(label).value } });
  if (label === 'Máy yếu') expect(select).toHaveAttribute('title', 'Chữ nhỏ có thể kém sắc nét.');
  fireEvent.click(screen.getByText('Share screen'));
  expect(local.setScreenShareEnabled).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByText('Tiếp tục chia sẻ')));
  expect(local.setScreenShareEnabled).toHaveBeenCalledExactlyOnceWith(true,
    { audio: true, selfBrowserSurface: 'include', resolution: { width, height, frameRate } },
    { screenShareEncoding: { maxBitrate, maxFramerate: frameRate } },
  );
});

it('remembers the quality across mounts and ignores an unknown stored value', () => {
  const { select, view } = mountSharing();
  fireEvent.change(select, { target: { value: 'slides' } });
  view.unmount();
  const next = mountSharing();
  expect(next.select).toHaveDisplayValue('Slide, tài liệu');
  next.view.unmount();
  localStorage.setItem('live-classroom.share-quality', 'unknown');
  expect(mountSharing().select).toHaveDisplayValue('Cân bằng');
});

it('locks quality only while the local screen share is active', () => {
  const { local, select } = mountSharing();
  const enabled = vi.spyOn(local, 'isScreenShareEnabled', 'get').mockReturnValue(true);
  act(() => local.emit(ParticipantEvent.TrackUnmuted));
  expect(select).toBeDisabled();
  expect(select).toHaveAttribute('title', 'Dừng chia sẻ để thay đổi chất lượng.');
  expect(screen.getByText('Stop screen share')).toBeInTheDocument();
  enabled.mockReturnValue(false);
  act(() => local.emit(ParticipantEvent.TrackMuted));
  expect(select).toBeEnabled();
});

it('allows changing quality when storage is unavailable', () => {
  const unavailable = () => { throw new Error('Storage blocked'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(unavailable);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(unavailable);
  const { select } = mountSharing();
  expect(select).toHaveDisplayValue('Cân bằng');
  fireEvent.change(select, { target: { value: 'low' } });
  expect(select).toHaveDisplayValue('Máy yếu');
});
