import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RecordingButton, RecordingIndicator } from './RecordingControls.jsx';
globalThis.React = React;
afterEach(cleanup);

it('shows the record button only to managers when recording is enabled', () => {
  const { rerender } = render(<RecordingButton enabled canManage={false} recording={null} />);
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<RecordingButton enabled={false} canManage recording={null} />);
  expect(screen.queryByRole('button')).toBeNull();
  const onStart = vi.fn();
  rerender(<RecordingButton enabled canManage recording={null} onStart={onStart} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ghi hình' }));
  expect(onStart).toHaveBeenCalled();
});

it('stops an active recording and locks the button while it is stopping', () => {
  const onStop = vi.fn();
  const { rerender } = render(<RecordingButton enabled canManage recording={{ id: 'r', status: 'active' }} onStop={onStop} />);
  const button = screen.getByRole('button', { name: 'Dừng ghi' });
  expect(button).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button);
  expect(onStop).toHaveBeenCalled();
  rerender(<RecordingButton enabled canManage recording={{ id: 'r', status: 'stopping' }} onStop={onStop} />);
  expect(screen.getByRole('button', { name: 'Đang dừng…' })).toBeDisabled();
});

it('indicates recording from the API or from the LiveKit room state', () => {
  const { rerender } = render(<RecordingIndicator recording={null} roomRecording={false} />);
  expect(screen.queryByRole('status')).toBeNull();
  rerender(<RecordingIndicator recording={{ status: 'active' }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Đang ghi hình');
  rerender(<RecordingIndicator recording={null} roomRecording />);
  expect(screen.getByRole('status')).toHaveTextContent('Đang ghi hình');
});
