import '@testing-library/jest-dom/vitest';
import React from 'react';
import { EventEmitter } from 'node:events';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { RoomEvent } from 'livekit-client';
import { afterEach, expect, it, vi } from 'vitest';
import { BreakoutManager, BreakoutStatus } from './BreakoutManager.jsx';
import { useBreakoutAutoClose } from './useBreakoutAutoClose.js';
import { canSeeParticipant, useBreakoutSubscriptions } from './useBreakoutSubscriptions.js';

const rooms = [{ id: 'a', name: 'Nhóm 1', userIds: ['alice'] }, { id: 'b', name: 'Nhóm 2', userIds: ['bob'] }];
const openedAt = '2026-12-11T10:00:00.000Z';
const breakout = { status: 'open', rooms, openedAt, endsAt: null, teacherRoomId: null, helpRequests: [] };
const participants = [{ identity: 'user-alice', studentId: 'student-1', displayName: 'An' },
  { identity: 'user-bob', studentId: 'student-2', displayName: 'Bình' }];

afterEach(() => { cleanup(); vi.useRealTimers(); });

it('shows the recording interlock and creates manual rooms using account ids', () => {
  const send = vi.fn();
  const { rerender } = render(<BreakoutManager participants={participants} send={send} recording />);
  expect(screen.getByRole('status')).toHaveTextContent('Hãy dừng ghi hình trước khi chia nhóm');
  expect(screen.getByRole('button', { name: 'Mở nhóm' })).toBeDisabled();
  rerender(<BreakoutManager participants={participants} send={send} />);
  fireEvent.change(screen.getByLabelText('Tên nhóm 1'), { target: { value: 'Đội Cam' } });
  fireEvent.change(screen.getByLabelText('Cách chia nhóm'), { target: { value: 'manual' } });
  fireEvent.change(screen.getAllByLabelText('Chuyển học sinh')[0], { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mở nhóm' }));
  expect(send).toHaveBeenCalledWith('breakout:open', {
    mode: 'manual', rooms: [{ name: 'Đội Cam' }, { name: 'Nhóm 2' }], durationSec: 300,
    assignments: { '0': ['alice'], '1': [] },
  });
});

it('visits, moves, broadcasts as text, shows help requests and closes', async () => {
  const send = vi.fn().mockResolvedValue(true);
  render(<BreakoutManager participants={participants} send={send}
    breakout={{ ...breakout, helpRequests: [{ roomId: 'a', userId: 'alice', at: openedAt }] }} />);
  expect(screen.getByRole('list')).toHaveTextContent('Nhóm 1 · An');
  fireEvent.click(screen.getAllByRole('button', { name: 'Vào nhóm' })[1]);
  fireEvent.change(screen.getAllByLabelText('Chuyển học sinh')[0], { target: { value: 'b' } });
  fireEvent.change(screen.getByLabelText('Thông báo cho các nhóm'), { target: { value: '  <b>Xin chào</b>  ' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Gửi thông báo' })));
  fireEvent.click(screen.getByRole('button', { name: 'Kết thúc chia nhóm' }));
  expect(send.mock.calls).toEqual([
    ['breakout:visit', { roomId: 'b' }],
    ['breakout:move', { userId: 'alice', roomId: 'b' }],
    ['breakout:broadcast', { message: '<b>Xin chào</b>' }],
    ['breakout:close'],
  ]);
  render(<BreakoutStatus breakout={breakout} broadcast={{ message: '<b>Xin chào</b>', at: openedAt }} />);
  expect(screen.getByRole('status')).toHaveTextContent('<b>Xin chào</b>');
});

it('requests close at server expiry and cancels retries after close', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  const send = vi.fn();
  const clock = { serverTime: Date.parse(openedAt), receivedAt: performance.now() };
  const { rerender } = renderHook(({ active }) => useBreakoutAutoClose({
    breakout: active ? { ...breakout, endsAt: '2026-12-11T10:00:01.000Z' } : null,
    clock, canClose: true, send,
  }), { initialProps: { active: true } });
  act(() => vi.advanceTimersByTime(800));
  expect(send).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(200));
  expect(send).toHaveBeenCalledWith('breakout:close');
  rerender({ active: false });
  act(() => vi.advanceTimersByTime(4000));
  expect(send).toHaveBeenCalledTimes(1);
});

it('filters both stage and subscriptions for the visited group, late publishers, main and close', () => {
  const makeParticipant = (user) => {
    const publication = { isDesired: true, setSubscribed: vi.fn((value) => { publication.isDesired = value; }) };
    return { identity: `user-${user}`, trackPublications: new Map([[user, publication]]), publication };
  };
  const alice = makeParticipant('alice'), bob = makeParticipant('bob'), late = makeParticipant('late');
  const room = Object.assign(new EventEmitter(), { localParticipant: { identity: 'user-host' },
    remoteParticipants: new Map([['alice', alice], ['bob', bob]]) });
  const { rerender, unmount } = renderHook(({ group }) => useBreakoutSubscriptions(room, group), {
    initialProps: { group: { ...breakout, teacherRoomId: 'b' } },
  });
  expect(alice.publication.setSubscribed).toHaveBeenCalledWith(false);
  expect(bob.publication.setSubscribed).not.toHaveBeenCalled();
  room.remoteParticipants.set('late', late);
  room.emit(RoomEvent.TrackPublished, late.publication, late);
  expect(late.publication.setSubscribed).toHaveBeenCalledWith(false);
  expect(canSeeParticipant({ ...breakout, teacherRoomId: 'b' }, 'user-host', 'user-host')).toBe(true);
  expect(canSeeParticipant({ ...breakout, teacherRoomId: 'b' }, late.identity, 'user-host')).toBe(false);
  rerender({ group: breakout });
  expect(alice.publication.setSubscribed.mock.calls).toEqual([[false]]);
  expect(bob.publication.setSubscribed).toHaveBeenLastCalledWith(false);
  expect(late.publication.setSubscribed).toHaveBeenLastCalledWith(true);
  rerender({ group: null });
  expect(alice.publication.setSubscribed).toHaveBeenLastCalledWith(true);
  expect(bob.publication.setSubscribed).toHaveBeenLastCalledWith(true);
  unmount();
  expect(room.listenerCount(RoomEvent.TrackPublished)).toBe(0);
});
