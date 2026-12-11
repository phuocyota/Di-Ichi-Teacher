import React, { useEffect, useRef } from 'react';
import { WheelFace } from '../lesson-planner/WheelFace.jsx';
import { wheelTarget } from '../lesson-planner/wheelGeometry.js';
import { formatCountdown, useCountdown } from './useCountdown.js';

function useTimerChime(running, seconds) {
  const audio = useRef(null);
  const previous = useRef(null);
  useEffect(() => {
    const unlockAudio = () => {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        audio.current ??= new Audio();
        void audio.current.resume().catch(() => {});
      } catch { /* Audio permission varies by browser. */ }
    };
    window.addEventListener('click', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    const before = previous.current;
    previous.current = running ? seconds : null;
    const context = audio.current;
    if (!running || seconds !== 0 || !(before > 0) || context?.state !== 'running') return;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.frequency.value = 660;
    volume.gain.setValueAtTime(0.18, context.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.45);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.45);
  }, [running, seconds]);
}

function WheelResult({ activity }) {
  const entries = activity.candidates.map(({ userId, displayName }) => ({ index: userId, label: displayName }));
  const target = wheelTarget(entries.findIndex(({ index }) => index === activity.pickedUserId), entries.length);
  return <>
    <h3>Vòng quay tên</h3>
    <WheelFace entries={entries} rotation={target + 1800} />
    <details>
      <summary>Danh sách vòng quay</summary>
      <ol className="live-wheel-candidates" data-i18n-skip>
        {entries.map(({ index, label }) => <li key={index}>{label}</li>)}
      </ol>
    </details>
    <p role="status">Tên được chọn <strong data-i18n-skip>{activity.pickedName}</strong></p>
  </>;
}

export function ToolsOverlay({ activity, clock }) {
  const running = activity?.kind === 'timer' && activity.status === 'running';
  const countdown = useCountdown(running ? activity.endsAt : null, clock);
  const seconds = running ? countdown : activity?.status === 'finished' ? 0 : (activity?.remainingSec ?? 0);
  useTimerChime(running || activity?.status === 'finished', seconds);

  if (!activity) return null;
  return <section className="live-tools-overlay" aria-label="Kết quả hoạt động">
    {activity.kind === 'timer' && <>
      <h3>Đồng hồ đếm ngược</h3>
      <output className="live-countdown" role="timer">{formatCountdown(seconds)}</output>
      {seconds === 0 && <p role="status">Đã hết giờ</p>}
    </>}
    {activity.kind === 'dice' && <>
      <h3>Kết quả xúc xắc</h3>
      <div className="live-dice" role="status" key={activity.rollId}>
        {activity.values.map((value, index) => <span key={index} aria-label={String(value)}>{'⚀⚁⚂⚃⚄⚅'[value - 1]}</span>)}
      </div>
    </>}
    {activity.kind === 'wheel' && <WheelResult key={activity.spinId} activity={activity} />}
  </section>;
}
