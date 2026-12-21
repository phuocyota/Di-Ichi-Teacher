import React from 'react';
import { EventEmitter } from 'node:events';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Track, VideoQuality } from 'livekit-client';
import { toast } from 'sonner';
import { useBreakoutSubscriptions } from '../../classroom-tools/useBreakoutSubscriptions.js';
import { StudentCameraWindow } from './StudentCameraWindow.jsx';
import { usePresentationFocus, useStudentCameras } from './useStudentCameras.js';
import { ShareGuide } from './ShareGuide.jsx';

globalThis.React = React;
vi.mock('@livekit/components-react', () => ({ VideoTrack: () => <video /> }));
vi.mock('sonner', () => ({ toast: { info: vi.fn(), error: vi.fn() } }));

const roster = Array.from({ length: 20 }, (_, index) => ({
  identity: `user-${index}`, studentId: index, displayName: `HS ${index}`,
}));
const tracks = [...roster, { identity: 'host' }, { identity: 'other', isLocal: true }]
  .map((participant, index) => ({
    source: Track.Source.Camera, participant,
    publication: index === 1 ? undefined : { isMuted: index === 2 },
  }));
tracks.push({ source: Track.Source.ScreenShare, participant: roster[1], publication: {} });
const useCameras = () => useStudentCameras(tracks, roster, 'host');
const makePip = () => Object.assign(new EventTarget(), { document: document.implementation.createHTMLDocument(), close: vi.fn() });

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('renders six tiles in PiP, counts all 20 students, shows hands and resets on pagehide', async () => {
  const pip = makePip();
  const requestWindow = vi.fn().mockResolvedValue(pip);
  vi.stubGlobal('documentPictureInPicture', { requestWindow });
  const { result } = renderHook(useCameras);
  await act(() => result.current.open());
  expect(requestWindow).toHaveBeenCalledWith({ width: 360, height: 640 });
  render(<StudentCameraWindow camera={result.current} raisedHands={new Set([1])} />);
  expect(pip.document.body.textContent).toContain('18/20 học sinh bật camera');
  expect(pip.document.querySelectorAll('video')).toHaveLength(4);
  expect(pip.document.querySelectorAll('.student-camera-tile')).toHaveLength(6);
  expect(pip.document.querySelector('[aria-label="Đang giơ tay"]').parentNode.textContent).toContain('HS 1');
  expect([...result.current.cameraPage]).toEqual(['user-0', 'user-3', 'user-4', 'user-5']);
  act(() => pip.dispatchEvent(new Event('pagehide')));
  expect(result.current.target).toBeNull();
  expect(result.current.cameraPage).toBeNull();
});

it('closes PiP when leaving, including a late requestWindow response', async () => {
  const pip = makePip();
  vi.stubGlobal('documentPictureInPicture', { requestWindow: async () => pip });
  const first = renderHook(useCameras);
  await act(() => first.result.current.open());
  first.unmount();
  expect(pip.close).toHaveBeenCalledTimes(1);
  const late = renderHook(useCameras);
  const opening = late.result.current.open();
  late.unmount();
  await opening;
  expect(pip.close).toHaveBeenCalledTimes(2);
});

it.each([undefined, { requestWindow: async () => { throw new Error('blocked'); } }])('falls back when PiP is missing or blocked (%s)', async api => {
  vi.stubGlobal('documentPictureInPicture', api);
  function View() {
    const camera = useCameras();
    return <><button onClick={() => camera.open()}>Mở</button><StudentCameraWindow camera={camera} raisedHands={new Set()} /></>;
  }
  render(<View />);
  await act(async () => fireEvent.click(screen.getByText('Mở')));
  expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('Chrome'));
  fireEvent.click(screen.getByLabelText('Trang camera sau'));
  expect(screen.getByText('HS 6')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Thu gọn camera'));
  expect(screen.queryByText('HS 6')).toBeNull();
  fireEvent.click(screen.getByLabelText('Mở rộng camera'));
  fireEvent.click(screen.getByLabelText('Đóng camera học sinh'));
  expect(screen.queryByLabelText('Camera học sinh')).toBeNull();
});

it('cycles every ten seconds, wraps and clamps the last page on resize', async () => {
  vi.useFakeTimers();
  const { result } = renderHook(useCameras);
  await act(() => result.current.open(true));
  act(() => result.current.setAuto(true));
  act(() => vi.advanceTimersByTime(9999));
  expect(result.current.current).toBe(0);
  act(() => vi.advanceTimersByTime(20001));
  expect(result.current.visible).toHaveLength(2);
  act(() => result.current.setLayout({ columns: 3, rows: 3 }));
  expect(result.current.pages).toBe(3);
  expect(result.current.current).toBe(2);
  act(() => vi.advanceTimersByTime(10000));
  expect(result.current.current).toBe(0);
  expect(result.current.visible).toHaveLength(9);
});

it('limits only student video to the active page, respects breakout and restores previous quality', () => {
  function publication(source) {
    return { source, isDesired: true, videoQuality: VideoQuality.MEDIUM, setVideoQuality: vi.fn(function (value) { this.videoQuality = value; }),
      setSubscribed: vi.fn(function (value) { this.isDesired = value; }) };
  }
  const a = publication(Track.Source.Camera), b = publication(Track.Source.Camera);
  const mic = publication(Track.Source.Microphone), share = publication(Track.Source.ScreenShare);
  const room = Object.assign(new EventEmitter(), { remoteParticipants: new Map([
    ['a', { identity: 'user-a', trackPublications: new Map(Object.entries({ a, mic, share })) }],
    ['b', { identity: 'user-b', trackPublications: new Map([['b', b]]) }],
  ]) });
  const { rerender } = renderHook(({ group, page }) => useBreakoutSubscriptions(room, group, page),
    { initialProps: { page: new Set(['user-a']) } });
  expect(a.setVideoQuality).toHaveBeenCalledWith(VideoQuality.LOW);
  expect(b.isDesired).toBe(false);
  rerender({ page: new Set(['user-b']) });
  expect(a.isDesired).toBe(false);
  expect(b.isDesired).toBe(true);
  expect(b.setVideoQuality).toHaveBeenCalledWith(VideoQuality.LOW);
  expect(mic.setSubscribed).not.toHaveBeenCalled();
  expect(share.setSubscribed).not.toHaveBeenCalled();
  rerender({ group: { rooms: [{ id: 'room', userIds: ['b'] }], teacherRoomId: null }, page: null });
  expect(b.isDesired).toBe(false);
  expect(a.isDesired).toBe(true);
  expect(a.setVideoQuality).toHaveBeenLastCalledWith(VideoQuality.MEDIUM);
  rerender({ page: null });
  expect(b.isDesired).toBe(true);
  expect(b.setVideoQuality).toHaveBeenLastCalledWith(VideoQuality.MEDIUM);
});

it('requests fullscreen on the root, opens floating cameras and tracks Escape', async () => {
  const request = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: request });
  const { result } = renderHook(() => {
    const camera = useCameras();
    return { camera, focus: usePresentationFocus(true, camera) };
  });
  await act(() => result.current.focus.toggle());
  expect(request).toHaveBeenCalledOnce();
  expect(result.current.camera.target).toBe('floating');
  expect(result.current.focus.focused).toBe(true);
  act(() => document.dispatchEvent(new Event('fullscreenchange')));
  expect(result.current.focus.focused).toBe(false);
  expect(result.current.camera.target).toBeNull();
  delete document.documentElement.requestFullscreen;
});

it('guides only share start and remembers opt-out without duplicating capture', () => {
  const start = vi.fn();
  const { container } = render(<ShareGuide camera={{}}>
    <button data-lk-source="screen_share" data-lk-enabled="false" onClick={start}>Share</button>
  </ShareGuide>);
  const dialog = container.querySelector('dialog');
  dialog.showModal = vi.fn();
  dialog.close = vi.fn();
  const button = screen.getByText('Share');
  button.dataset.lkEnabled = 'true';
  fireEvent.click(button);
  expect(start).toHaveBeenCalledOnce();
  button.dataset.lkEnabled = 'false';
  fireEvent.click(button);
  expect(start).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText('Không hiện lại'));
  fireEvent.click(screen.getByText('Tiếp tục chia sẻ'));
  fireEvent.click(button);
  expect(start).toHaveBeenCalledTimes(3);
  expect(dialog.showModal).toHaveBeenCalledOnce();
});

it('uses the visible PiP window clock and clears it when the window closes', async () => {
  const pip = Object.assign(makePip(), { setInterval: vi.fn(() => 17), clearInterval: vi.fn() });
  vi.stubGlobal('documentPictureInPicture', { requestWindow: async () => pip });
  const { result } = renderHook(useCameras);
  await act(() => result.current.open());
  act(() => result.current.setAuto(true));
  expect(pip.setInterval).toHaveBeenCalledWith(expect.any(Function), 10000);
  act(() => pip.setInterval.mock.calls[0][0]());
  expect(result.current.current).toBe(1);
  act(() => result.current.close());
  expect(pip.clearInterval).toHaveBeenCalledWith(17);
});

it('subscribes a previously opted-out visible camera before requesting LOW and restores it on close', () => {
  const publication = { source: Track.Source.Camera, isDesired: false, setVideoQuality: vi.fn(),
    setSubscribed: vi.fn(function (value) { this.isDesired = value; }) };
  const participant = { identity: 'user-a', trackPublications: new Map([['camera', publication]]) };
  const room = Object.assign(new EventEmitter(), { remoteParticipants: new Map([['user-a', participant]]) });
  const { rerender } = renderHook(page => useBreakoutSubscriptions(room, null, page),
    { initialProps: new Set(['user-a']) });
  expect(publication.setSubscribed).toHaveBeenCalledWith(true);
  expect(publication.setVideoQuality).toHaveBeenCalledWith(VideoQuality.LOW);
  rerender(null);
  expect(publication.setVideoQuality).toHaveBeenLastCalledWith(VideoQuality.HIGH);
  expect(publication.isDesired).toBe(false);
});
