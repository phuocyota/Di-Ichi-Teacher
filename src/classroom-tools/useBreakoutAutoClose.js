import { useEffect } from 'react';
import { useCountdown } from './useCountdown.js';

export function useBreakoutAutoClose({ breakout, clock, canClose, send }) {
  const endsAt = breakout?.endsAt;
  const seconds = useCountdown(endsAt, clock);
  const expired = Boolean(endsAt) && seconds === 0;

  useEffect(() => {
    if (!canClose || !expired) return;
    // Retry on a dropped ack or after another command releases the shared limiter.
    const timer = window.setInterval(() => void send('breakout:close'), 1000);
    void send('breakout:close');
    return () => window.clearInterval(timer);
  }, [canClose, expired, send]);

  return seconds;
}
