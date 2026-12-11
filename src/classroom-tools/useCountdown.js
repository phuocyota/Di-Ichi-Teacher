import { useEffect, useState } from 'react';
import { remainingSeconds } from './useLiveState.js';

export function useCountdown(endsAt, clock) {
  const [tick, setTick] = useState(() => performance.now());
  useEffect(() => {
    if (!endsAt) return;
    const timer = window.setInterval(() => setTick(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  return remainingSeconds(endsAt, clock, Math.max(tick, clock?.receivedAt ?? 0));
}

export function formatCountdown(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
