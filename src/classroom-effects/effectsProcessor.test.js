import { afterEach, expect, it, vi } from 'vitest';
import { createEffectsProcessor } from './effectsProcessor.js';
import { defaultEffects } from './preferences.js';

const sdk = vi.hoisted(() => ({
  load: vi.fn().mockResolvedValue({}),
  segmenter: vi.fn(),
  landmarker: vi.fn(),
}));
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: sdk.load },
  ImageSegmenter: { createFromOptions: sdk.segmenter },
  FaceLandmarker: { createFromOptions: sdk.landmarker },
}));

function fakeCamera() {
  const context = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
  const stop = vi.fn();
  const capture = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'captureStream');
  Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
    configurable: true, value: () => ({ getVideoTracks: () => [{ stop }] }),
  });
  restoreCapture = () => {
    if (capture) Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', capture);
    else delete HTMLCanvasElement.prototype.captureStream;
  };
  let next;
  const video = {
    readyState: 2, videoWidth: 640, videoHeight: 360,
    requestVideoFrameCallback: (callback) => { next = callback; return 1; },
    cancelVideoFrameCallback: vi.fn(),
  };
  return { context, stop, video, frame: (timestamp) => next(timestamp) };
}

let restoreCapture;
afterEach(() => {
  restoreCapture?.();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('uses raw frames until a feature is enabled, then loads only its local model and cleans up', async () => {
  const { context, stop, video, frame } = fakeCamera();
  const notify = vi.fn();
  const close = vi.fn();
  const segmentForVideo = vi.fn((_frame, _timestamp, result) => result({
    confidenceMasks: [{ width: 1, height: 1, getAsFloat32Array: () => [0.8] }],
  }));
  sdk.segmenter.mockResolvedValue({ close, segmentForVideo });
  let settings = defaultEffects;
  const processor = createEffectsProcessor(() => ({ settings }), notify);

  await processor.init({ element: video });
  frame(33);
  expect(context.drawImage).toHaveBeenCalledWith(video, 0, 0, 640, 360);
  expect(sdk.load).not.toHaveBeenCalled();
  settings = { ...defaultEffects, background: 'blur' };
  frame(66);
  await vi.waitFor(() => expect(sdk.segmenter).toHaveBeenCalledOnce());
  expect(sdk.load).toHaveBeenCalledWith('/mediapipe');
  expect(sdk.segmenter).toHaveBeenCalledWith({}, expect.objectContaining({
    baseOptions: { modelAssetPath: '/mediapipe/selfie_segmenter_landscape.task' },
    runningMode: 'VIDEO',
  }));
  frame(99);
  expect(segmentForVideo).toHaveBeenCalledOnce();
  expect(notify).not.toHaveBeenCalled();
  expect(context.putImageData.mock.calls[0][0].data[3]).toBe(255);
  expect(sdk.landmarker).not.toHaveBeenCalled();
  expect(context.drawImage).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 0, 0);

  await processor.destroy();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
  expect(close).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
});

it('keeps producing raw frames after a face model fails to load', async () => {
  const { context, video, frame } = fakeCamera();
  const notify = vi.fn();
  sdk.landmarker.mockRejectedValueOnce(new Error('mock load failure'));
  const processor = createEffectsProcessor(() => ({ settings: { ...defaultEffects, makeup: 50 } }), notify);
  await processor.init({ element: video });
  frame(33);
  await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('failed'));
  frame(66);
  expect(context.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 640, 360);
  await processor.destroy();
});

it('turns off an active effect after sustained slow camera frames', async () => {
  const { video, frame } = fakeCamera();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const notify = vi.fn();
  const detectForVideo = vi.fn().mockReturnValue({ faceLandmarks: [] });
  sdk.landmarker.mockResolvedValueOnce({ detectForVideo, close: vi.fn() });
  const settings = { ...defaultEffects, makeup: 50 };
  const processor = createEffectsProcessor(() => ({ settings }), notify);
  await processor.init({ element: video });
  frame(70);
  await vi.waitFor(() => expect(sdk.landmarker).toHaveBeenCalledOnce());
  for (let timestamp = 140; timestamp < 2900; timestamp += 70) frame(timestamp);
  expect(notify).not.toHaveBeenCalled();
  for (let timestamp = 2940; timestamp < 4200; timestamp += 70) frame(timestamp);
  expect(notify).toHaveBeenCalledExactlyOnceWith('slow-off');
  const count = detectForVideo.mock.calls.length;
  frame(4200);
  expect(detectForVideo).toHaveBeenCalledTimes(count);
  await processor.destroy();
});
