import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultEffects } from './preferences.js';
import { usePublishedCameraEffects } from './useCameraEffects.js';

afterEach(cleanup);

const enabledSettings = { ...defaultEffects, background: 'ocean' };
const makeProcessor = () => ({ name: 'diichi-camera-effects', destroy: vi.fn() });

function fakeTrack(existing) {
  let processor = existing;
  return {
    getProcessor: () => processor,
    setProcessor: vi.fn(async (next) => { processor = next; }),
    stopProcessor: vi.fn(async () => { processor = undefined; }),
  };
}

it('attaches lazily, keeps the processor through none, and detaches when processing is disabled', async () => {
  const track = fakeTrack();
  const factory = vi.fn(makeProcessor);
  const effects = { canProcess: true, settings: defaultEffects, makeProcessor: factory };
  const { rerender } = renderHook((config) => usePublishedCameraEffects(track, config), { initialProps: effects });
  await act(async () => {});
  expect(factory).not.toHaveBeenCalled();

  rerender({ ...effects, settings: enabledSettings });
  await waitFor(() => expect(track.setProcessor).toHaveBeenCalledOnce());
  const attached = track.getProcessor();
  await act(async () => rerender(effects));
  expect(track.getProcessor()).toBe(attached);
  await act(async () => rerender({ ...effects, settings: enabledSettings }));
  expect(track.getProcessor()).toBe(attached);
  expect(factory).toHaveBeenCalledOnce();
  expect(track.stopProcessor).not.toHaveBeenCalled();

  rerender({ ...effects, canProcess: false, settings: enabledSettings });
  await waitFor(() => expect(track.stopProcessor).toHaveBeenCalledOnce());
});

it('keeps the join processor on the same track and releases it when the track changes', async () => {
  const initial = makeProcessor();
  const track = fakeTrack(initial);
  const replacement = fakeTrack();
  const factory = vi.fn(makeProcessor);
  const { rerender } = renderHook(
    (current) => usePublishedCameraEffects(current, { canProcess: true, settings: defaultEffects, makeProcessor: factory }),
    { initialProps: track, reactStrictMode: true },
  );
  await act(async () => {});
  expect(track.getProcessor()).toBe(initial);
  expect(track.stopProcessor).not.toHaveBeenCalled();

  rerender(replacement);
  await waitFor(() => expect(track.stopProcessor).toHaveBeenCalledOnce());
  expect(replacement.setProcessor).not.toHaveBeenCalled();
});
