import { act, cleanup, renderHook } from '@testing-library/react';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLiveState, remainingSeconds } from './useLiveState.js';
import { createRealtimeSocket } from '../services/realtime.js';

vi.mock('../services/realtime.js', () => ({ createRealtimeSocket: vi.fn() }));

const scheduleId = 'schedule-id';
const serverNow = '2026-12-11T10:00:00.000Z';
const state = (version) => ({ scheduleId, serverNow, version, activity: null, breakout: null, settings: { studentEffectsAllowed: true } });
let client, dispatch, requests;

beforeEach(() => {
  const events = new EventEmitter();
  dispatch = (name, payload) => act(() => { events.emit(name, payload); });
  requests = new Map();
  client = {
    connected: true,
    on: events.on.bind(events),
    off: events.off.bind(events),
    disconnect: vi.fn(),
    emit: vi.fn(),
    timeout: vi.fn(() => ({
      emit: (name, payload, ack) => requests.set(name, { payload, ack }),
    })),
  };
  createRealtimeSocket.mockReturnValue(client);
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function acknowledge(event, data) {
  act(() => requests.get(event).ack(null, data));
}

function join(version, features = { tools: true, breakout: true }) {
  acknowledge('classroom:join', { scheduleId, serverNow, features, liveState: state(version) });
}

it('leaves features hidden for old join acks and rejects commands outside the flag or host scope', async () => {
  const { result, rerender } = renderHook(({ isHost }) => useLiveState({ scheduleId, isHost }), { initialProps: { isHost: true } });
  expect(result.current.features).toEqual({ tools: false, breakout: false });
  acknowledge('classroom:join', { scheduleId });
  expect(result.current.features).toEqual({ tools: false, breakout: false });
  expect(await result.current.send('tool:dice', { count: 2 })).toBe(false);
  dispatch('connect');
  join(1, { tools: true, breakout: false });
  expect(await result.current.send('breakout:close')).toBe(false);
  rerender({ isHost: false });
  expect(await result.current.send('tool:dice', { count: 2 })).toBe(false);
  expect(requests.has('tool:dice')).toBe(false);
});

it('resyncs version-only pushes, filters foreign schedules, ignores stale state and drops state on end', () => {
  const { result } = renderHook(() => useLiveState({ scheduleId, isHost: true }));
  join(1);
  dispatch('live-state:changed', { scheduleId: 'other', version: 7 });
  expect(requests.has('live-state:get')).toBe(false);
  dispatch('live-state:changed', { scheduleId, version: 3 });
  expect(requests.get('live-state:get').payload).toEqual({ scheduleId });
  expect(result.current.busy).toBe(true);
  acknowledge('live-state:get', { data: state(3) });
  expect(result.current.state.version).toBe(3);
  expect(result.current.busy).toBe(false);
  dispatch('live-state:changed', { scheduleId, state: state(2) });
  expect(result.current.state.version).toBe(3);
  dispatch('breakout:broadcast', { scheduleId, message: 'Tin nhắn', from: 'GV', at: serverNow });
  expect(result.current.broadcast.message).toBe('Tin nhắn');
  dispatch('classroom:ended', { scheduleId });
  expect(result.current.state).toBeNull();
  expect(result.current.broadcast).toBeNull();
});

it('uses server timestamps and refreshes state on reconnect', () => {
  const { result } = renderHook(() => useLiveState({ scheduleId, isHost: true }));
  join(1);
  const { clock } = result.current;
  const end = '2026-12-11T10:00:10.000Z';
  expect(remainingSeconds(end, clock, clock.receivedAt + 3250)).toBe(7);
  expect(remainingSeconds(end, clock, clock.receivedAt + 11000)).toBe(0);
  dispatch('disconnect');
  dispatch('connect');
  join(5);
  expect(result.current.state.version).toBe(5);
});

it('sends the exact command payload and displays a WsException without rejoining', async () => {
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  const { result } = renderHook(() => useLiveState({ scheduleId, isHost: true }));
  join(1);
  let outcome;
  act(() => { outcome = result.current.send('tool:wheel', { includeOffline: false, excludePicked: true }); });
  expect(requests.get('tool:wheel').payload).toEqual({ scheduleId, includeOffline: false, excludePicked: true });
  dispatch('exception', { status: 'error', message: 'Không còn học sinh để quay' });
  expect(await outcome).toBe(false);
  expect(result.current.error).toBe('Không còn học sinh để quay');
  expect(result.current.connected).toBe(true);
  act(() => { outcome = result.current.send('tool:dice', { count: 2 }); });
  expect(await outcome).toBe(false);
  expect(result.current.error).toBe('Thao tác quá nhanh, vui lòng thử lại');
});

it('cancels an outstanding command on disconnect and ignores its late ack', async () => {
  const { result } = renderHook(() => useLiveState({ scheduleId, isHost: true }));
  join(1);
  let outcome;
  act(() => { outcome = result.current.send('classroom:settings', { studentEffectsAllowed: false }); });
  dispatch('disconnect');
  expect(await outcome).toBe(false);
  dispatch('connect');
  join(2);
  acknowledge('classroom:settings', state(5));
  expect(result.current.state.version).toBe(2);
});

it('retains a newer push that reaches the socket before its join ack', () => {
  const { result } = renderHook(() => useLiveState({ scheduleId, isHost: true }));
  dispatch('live-state:changed', { scheduleId, state: state(4) });
  join(3);
  expect(result.current.state.version).toBe(4);
});
