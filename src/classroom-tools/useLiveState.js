import { useCallback, useEffect, useRef, useState } from 'react';
import { useClassroomSocket } from '../hooks/useClassroomSocket.js';

const EMPTY_FEATURES = { tools: false, breakout: false };
const REQUEST_TIMEOUT = 5000;
const COMMAND_INTERVAL = 300;
const connectionError = 'Không thể đồng bộ lớp học. Vui lòng thử lại.';

function errorMessage(error) {
  if (typeof error === 'string') return error;
  return typeof error?.message === 'string' ? error.message : connectionError;
}

function serverClock(serverNow) {
  const serverTime = Date.parse(serverNow);
  return Number.isFinite(serverTime)
    ? { serverTime, receivedAt: performance.now() }
    : null;
}

export function remainingSeconds(endsAt, clock, now = performance.now()) {
  if (!endsAt) return 0;
  const serverTime = clock ? clock.serverTime + now - clock.receivedAt : Date.now();
  return Math.max(0, Math.ceil((Date.parse(endsAt) - serverTime) / 1000));
}

export function useLiveState({ scheduleId, onEvent, isHost }) {
  const [snapshot, setSnapshot] = useState(null);
  const [requiredVersion, setRequiredVersion] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [broadcast, setBroadcast] = useState(null);
  const pending = useRef(null);
  const pushedState = useRef(null);
  const lastCommand = useRef(-Infinity);
  const active = snapshot?.scheduleId === scheduleId ? snapshot : null;

  const apply = useCallback((state) => {
    if (state?.scheduleId !== scheduleId || !Number.isInteger(state.version)) return;
    const clock = serverClock(state.serverNow);
    setSnapshot((current) => {
      if (current?.scheduleId !== scheduleId || state.version < (current.state?.version ?? -1)) return current;
      return { ...current, state, clock: clock ?? current.clock };
    });
  }, [scheduleId]);

  const receive = useCallback((name, payload) => {
    switch (name) {
      case 'classroom:resynced': {
        const joined = payload.liveState ?? null;
        const pushed = pushedState.current;
        const state = pushed?.scheduleId === scheduleId && pushed.version > (joined?.version ?? -1) ? pushed : joined;
        setSnapshot({
          scheduleId,
          features: {
            tools: payload.features?.tools === true,
            breakout: payload.features?.breakout === true,
          },
          state,
          clock: serverClock(state === joined ? payload.serverNow ?? joined?.serverNow : state.serverNow),
        });
        break;
      }
      case 'live-state:changed':
        if (payload.state?.scheduleId === scheduleId && Number.isInteger(payload.state.version)) {
          if (payload.state.version > (pushedState.current?.version ?? -1))
            pushedState.current = payload.state;
          apply(payload.state);
        } else if (Number.isInteger(payload.version))
          setRequiredVersion((version) => Math.max(version, payload.version));
        break;
      case 'breakout:broadcast':
        setBroadcast(payload);
        break;
      case 'classroom:ended':
        pushedState.current = null;
        setSnapshot(null);
        setRequiredVersion(-1);
        setBroadcast(null);
        break;
    }
    onEvent?.(name, payload);
  }, [scheduleId, apply, onEvent]);

  const onUnavailable = useCallback(() => {
    pushedState.current = null;
    setRequiredVersion(-1);
    pending.current?.(undefined, undefined, true);
  }, []);

  const onException = useCallback((failure) => {
    if (!pending.current) return false;
    pending.current(failure);
    return true;
  }, []);

  const { socket, connected } = useClassroomSocket({ scheduleId, onEvent: receive, onException, onUnavailable });
  const version = active?.state?.version ?? -1;
  const features = active?.features ?? EMPTY_FEATURES;
  const resyncing = (features.tools || features.breakout) && requiredVersion > version;

  useEffect(() => {
    if (!socket || !connected || !resyncing) return;
    let cancelled = false;
    let retryTimer;
    const fetchState = () => {
      socket.timeout(REQUEST_TIMEOUT).emit('live-state:get', { scheduleId }, (failure, response) => {
        if (cancelled) return;
        const state = response?.data ?? response;
        if (!failure) apply(state);
        if (failure || state?.scheduleId !== scheduleId || !(state.version >= requiredVersion))
          retryTimer = window.setTimeout(fetchState, 1000);
      });
    };
    fetchState();
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [apply, connected, requiredVersion, resyncing, scheduleId, socket]);

  const send = useCallback((event, fields = {}) => {
    const enabled = event.startsWith('breakout:') ? features.breakout : features.tools;
    if (!isHost || !enabled || !connected || !socket?.classroomReady || pending.current || resyncing)
      return Promise.resolve(false);
    const now = performance.now();
    if (now - lastCommand.current < COMMAND_INTERVAL) {
      setError('Thao tác quá nhanh, vui lòng thử lại');
      return Promise.resolve(false);
    }
    lastCommand.current = now;
    setError('');
    setBusy(true);
    return new Promise((resolve) => {
      const finish = (failure, response, cancelled) => {
        if (pending.current !== finish) return;
        pending.current = null;
        setBusy(false);
        const result = response?.data ?? response;
        const ackError = result?.status === 'error' || result?.success === false ? result : result?.error;
        const rejected = failure instanceof Error ? connectionError : failure || ackError;
        if (rejected && !cancelled) setError(errorMessage(rejected));
        if (!rejected && !cancelled) apply(result);
        resolve(!rejected && !cancelled);
      };
      pending.current = finish;
      socket.timeout(REQUEST_TIMEOUT).emit(event, { ...fields, scheduleId }, finish);
    });
  }, [apply, connected, features, isHost, resyncing, scheduleId, socket]);

  return {
    socket,
    connected,
    features,
    state: active?.state ?? null,
    clock: active?.clock ?? null,
    broadcast: broadcast?.scheduleId === scheduleId ? broadcast : null,
    busy: busy || resyncing || !connected,
    error,
    send,
  };
}
