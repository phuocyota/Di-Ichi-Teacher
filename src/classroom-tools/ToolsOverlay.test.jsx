import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ToolsOverlay } from './ToolsOverlay.jsx';
import { ToolsPanel } from './ToolsPanel.jsx';

afterEach(cleanup);

it('renders the timer against the server clock and the paused remainder', () => {
  const endsAt = '2026-12-11T10:00:08.000Z';
  const clock = { serverTime: Date.parse('2026-12-11T10:00:00.000Z'), receivedAt: performance.now() };
  const { rerender } = render(<ToolsOverlay activity={{ kind: 'timer', status: 'running', endsAt }} clock={clock} />);
  expect(screen.getByRole('timer')).toHaveTextContent('00:08');
  rerender(<ToolsOverlay activity={{ kind: 'timer', status: 'paused', remainingSec: 4 }} clock={clock} />);
  expect(screen.getByRole('timer')).toHaveTextContent('00:04');
});

it('uses the dice values and wheel winner sent by the server', () => {
  const { rerender } = render(<ToolsOverlay activity={{ kind: 'dice', values: [6, 2], rollId: 'dice' }} />);
  expect(screen.getByRole('status')).toHaveTextContent('⚅⚁');
  rerender(<ToolsOverlay activity={{
    kind: 'wheel', spinId: 'spin', pickedUserId: 'b', pickedName: 'Mai',
    candidates: [{ userId: 'a', displayName: 'An' }, { userId: 'b', displayName: 'Mai' }],
  }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Tên được chọn Mai');
});

it('sends documented timer, dice, wheel and effects settings payloads', () => {
  const send = vi.fn();
  render(<ToolsPanel state={{ activity: { kind: 'timer', status: 'paused' } }} send={send} />);
  fireEvent.change(screen.getByLabelText('Thời lượng (giây)'), { target: { value: '25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  fireEvent.change(screen.getByLabelText('Số xúc xắc'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gieo xúc xắc' }));
  fireEvent.click(screen.getByLabelText('Bao gồm học sinh ngoại tuyến'));
  fireEvent.click(screen.getByRole('button', { name: 'Đặt lại danh sách' }));
  fireEvent.click(screen.getByLabelText('Cho phép học sinh dùng hiệu ứng'));
  expect(send.mock.calls).toEqual([
    ['tool:timer', { action: 'start', durationSec: 25 }],
    ['tool:timer', { action: 'resume' }],
    ['tool:dice', { count: 3 }],
    ['tool:wheel', { includeOffline: true, excludePicked: true, reset: true }],
    ['classroom:settings', { studentEffectsAllowed: false }],
  ]);
});
