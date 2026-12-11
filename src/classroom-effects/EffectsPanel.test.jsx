import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EffectsPanel } from './EffectsPanel.jsx';
import { createEffectsProcessor, degradeEffects } from './effectsProcessor.js';
import { defaultEffects, readPreferences, savePreferences } from './preferences.js';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('disables the controls and explains unsupported devices or failed models', () => {
  const base = { enabled: true, canProcess: false, settings: defaultEffects };
  const { rerender } = render(<EffectsPanel effects={{ ...base, supported: false }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Thiết bị hoặc trình duyệt không hỗ trợ hiệu ứng camera.');
  expect(screen.getByLabelText('Hình nền')).toBeDisabled();
  rerender(<EffectsPanel effects={{ ...base, supported: true, status: 'failed' }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Không tải được hiệu ứng. Camera vẫn hoạt động bình thường.');
  expect(screen.getByLabelText('Nhãn dán')).toBeDisabled();
  rerender(<EffectsPanel effects={{ ...base, enabled: false }} />);
  expect(screen.queryByLabelText('Hiệu ứng camera')).not.toBeInTheDocument();
});

it('selects a background, makeup, sticker and local file through the shared controls', () => {
  const update = vi.fn(), selectImage = vi.fn();
  render(<EffectsPanel effects={{ enabled: true, supported: true, canProcess: true, settings: defaultEffects, update, selectImage }} />);
  fireEvent.change(screen.getByLabelText('Hình nền'), { target: { value: 'ocean' } });
  fireEvent.change(screen.getByLabelText('Trang điểm nhẹ'), { target: { value: '50' } });
  fireEvent.change(screen.getByLabelText('Nhãn dán'), { target: { value: 'bunny' } });
  const file = new File(['image'], 'background.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Chọn ảnh từ thiết bị'), { target: { files: [file] } });
  expect(update.mock.calls).toEqual([[{ background: 'ocean' }], [{ makeup: 50 }], [{ sticker: 'bunny' }]]);
  expect(selectImage).toHaveBeenCalledWith(file);
});

it('degrades makeup, stickers, background and then restores raw video', () => {
  const initial = { background: 'custom', makeup: 50, sticker: 'bunny' };
  const noMakeup = degradeEffects(initial);
  expect(noMakeup).toEqual({ ...initial, makeup: 0 });
  const noSticker = degradeEffects(noMakeup);
  expect(noSticker).toEqual({ background: 'custom', makeup: 0, sticker: 'none' });
  const blurOnly = degradeEffects(noSticker);
  expect(blurOnly.background).toBe('blur');
  expect(degradeEffects(blurOnly)).toEqual(defaultEffects);
});

it('preserves the raw track when processor initialization fails', async () => {
  const notify = vi.fn();
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const processor = createEffectsProcessor(() => ({ settings: defaultEffects }), notify);
  await expect(processor.init({ element: document.createElement('video') })).resolves.toBeUndefined();
  expect(getContext).toHaveBeenCalledWith('2d');
  expect(processor.processedTrack).toBeUndefined();
  expect(notify).toHaveBeenCalledWith('failed');
});

it('stores preferences separately for each account', () => {
  const namedSettings = { ...defaultEffects, background: 'ocean' };
  try {
    savePreferences('teacher-one', namedSettings);
    expect(readPreferences('teacher-one')).toEqual(namedSettings);
    expect(readPreferences('teacher-two')).toEqual(defaultEffects);
  } finally {
    localStorage.removeItem('diichi-camera-effects:teacher-one');
  }
});
