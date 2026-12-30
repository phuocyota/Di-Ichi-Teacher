import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { backgrounds } from './assets.js';
import { defaultEffects } from './preferences.js';

const sdk = vi.hoisted(() => ({
  load: vi.fn(),
  segmenter: vi.fn(),
}));
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: sdk.load },
  ImageSegmenter: { createFromOptions: sdk.segmenter },
}));

function fakeCamera(output) {
  const context = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: vi.fn(),
  };
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
  if (output) getContext.mockReturnValueOnce(output);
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
let createEffectsProcessor;
beforeEach(async () => {
  sdk.load.mockResolvedValue({});
  vi.resetModules();
  ({ createEffectsProcessor } = await import('./effectsProcessor.js'));
});
afterEach(() => {
  restoreCapture?.();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function fakeSegmenter(process = () => {}) {
  const segmentForVideo = vi.fn((_frame, _timestamp, result) => {
    process();
    result({
      confidenceMasks: [{ width: 1, height: 1, getAsFloat32Array: () => [0.8] }],
    });
  });
  sdk.segmenter.mockResolvedValue({ close: vi.fn(), segmentForVideo });
  return segmentForVideo;
}

it('preloads shared presets and preserves the last composite until a selected image is ready', async () => {
  const images = [];
  vi.stubGlobal('Image', class {
    constructor() {
      this.naturalWidth = 640;
      this.naturalHeight = 360;
      this.close = vi.fn();
      images.push(this);
    }
  });
  const { context, video, frame } = fakeCamera();
  const segmentForVideo = fakeSegmenter();
  let settings = { ...defaultEffects, background: 'dawn' };
  let customImage;
  const read = () => ({ settings, customImage });
  const notify = vi.fn();
  const processor = createEffectsProcessor(read, notify);
  await processor.init({ element: video });
  expect(images.map(({ src }) => src)).toEqual(Object.values(backgrounds).map(({ src }) => src));
  expect(sdk.load).not.toHaveBeenCalled();
  const dawn = images.find(({ src }) => src === backgrounds.dawn.src);
  const ocean = images.find(({ src }) => src === backgrounds.ocean.src);

  frame(33);
  await vi.waitFor(() => expect(sdk.segmenter).toHaveBeenCalledOnce());
  expect(sdk.load).toHaveBeenCalledWith('/mediapipe');
  frame(66);
  expect(context.drawImage.mock.calls).toEqual([[video, 0, 0, 640, 360], [video, 0, 0, 640, 360]]);
  expect(segmentForVideo).not.toHaveBeenCalled();

  dawn.onload();
  await Promise.resolve();
  frame(99);
  expect(context.drawImage).toHaveBeenCalledWith(dawn, 0, 0, 640, 360);
  context.drawImage.mockClear();
  settings = { ...settings, background: 'ocean' };
  frame(132);
  expect(context.drawImage).not.toHaveBeenCalled();
  ocean.onload();
  await Promise.resolve();
  frame(165);
  expect(context.drawImage).toHaveBeenCalledWith(ocean, 0, 0, 640, 360);

  context.drawImage.mockClear();
  settings = { ...settings, background: 'custom' };
  frame(198);
  expect(context.drawImage).not.toHaveBeenCalled();
  customImage = { width: 640, height: 360 };
  frame(231);
  expect(context.drawImage).toHaveBeenCalledWith(customImage, 0, 0, 640, 360);
  expect(context.fillRect).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
  await processor.destroy();
  expect(images.every(({ close }) => !close.mock.calls.length)).toBe(true);

  settings = { ...settings, background: 'ocean' };
  const published = createEffectsProcessor(read, notify);
  await published.init({ element: video });
  expect(images).toHaveLength(Object.keys(backgrounds).length);
  context.drawImage.mockClear();
  frame(264);
  await vi.waitFor(() => expect(sdk.segmenter).toHaveBeenCalledTimes(2));
  frame(297);
  expect(context.drawImage).toHaveBeenCalledWith(ocean, 0, 0, 640, 360);
  await published.destroy();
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
  expect(sdk.segmenter).not.toHaveBeenCalled();
  context.drawImage.mockClear();
  settings = { ...defaultEffects, background: 'blur' };
  frame(66);
  expect(context.drawImage.mock.calls).toEqual([[video, 0, 0, 640, 360]]);
  await vi.waitFor(() => expect(sdk.segmenter).toHaveBeenCalledOnce());
  expect(sdk.segmenter).toHaveBeenCalledWith({}, expect.objectContaining({
    baseOptions: { modelAssetPath: '/mediapipe/selfie_segmenter_landscape.task' },
    runningMode: 'VIDEO',
  }));
  frame(99);
  expect(segmentForVideo).toHaveBeenCalledOnce();
  expect(notify).not.toHaveBeenCalled();
  expect(context.putImageData.mock.calls[0][0].data[3]).toBe(255);
  expect(context.drawImage).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 0, 0);

  settings = defaultEffects;
  frame(132);
  expect(context.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 640, 360);
  settings = { ...defaultEffects, background: 'blur' };
  frame(165);
  expect(segmentForVideo).toHaveBeenCalledTimes(2);
  expect(sdk.segmenter).toHaveBeenCalledOnce();

  await processor.destroy();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
  expect(close).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
});

it('keeps producing raw frames after a segmenter load failure', async () => {
  const { context, video, frame } = fakeCamera();
  const notify = vi.fn();
  sdk.segmenter.mockRejectedValueOnce(new Error('mock load failure'));
  const processor = createEffectsProcessor(() => ({ settings: { background: 'blur' } }), notify);
  await processor.init({ element: video });
  frame(33);
  await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('failed'));
  frame(66);
  expect(context.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 640, 360);
  await processor.destroy();
});

it('processes every 30 fps frame after a 400 ms segmentation warm-up', async () => {
  const { video, frame } = fakeCamera();
  let now = 0;
  const segment = fakeSegmenter(() => { now += now === 0 ? 400 : 5; });
  const processor = createEffectsProcessor(() => ({ settings: { background: 'blur' } }), vi.fn());
  await processor.init({ element: video });
  frame(0);
  await vi.waitFor(() => expect(sdk.segmenter).toHaveBeenCalledOnce());
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  frame(1);
  expect(now).toBe(400);
  for (let index = 1; index <= 60; index++) {
    now = 400 + index * 1000 / 30;
    frame(now);
  }
  expect(segment).toHaveBeenCalledTimes(61);
  await processor.destroy();
});

it.each([5, 60])('keeps the image at 15 fps with %i ms processing and recovers full rate', async (cost) => {
  const output = { drawImage: vi.fn() };
  const { video, frame } = fakeCamera(output);
  let now = 0;
  const segment = fakeSegmenter(() => { now += cost; });
  const config = { settings: { background: 'custom' }, customImage: { width: 640, height: 360 } };
  const notify = vi.fn();
  const processor = createEffectsProcessor(() => config, notify);
  await processor.init({ element: video });
  frame(0);
  await vi.waitFor(() => expect(sdk.segmenter).toHaveBeenCalledOnce());
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const deliver = (index, expected) => {
    output.drawImage.mockClear();
    now = index * 67;
    frame(now);
    expect(output.drawImage.mock.calls).toEqual(expected ? [
      [config.customImage, 0, 0, 640, 360],
      [expect.any(HTMLCanvasElement), 0, 0],
    ] : []);
  };
  deliver(0, true); // Warm-up
  for (let index = 1; index <= 160; index++) {
    if (index === 80) config.customImage = { width: 640, height: 360, id: 'replacement' };
    deliver(index, cost <= 50 || index % 2 === 1);
  }
  expect(segment).toHaveBeenCalledTimes(cost <= 50 ? 161 : 81);
  cost = 5;
  for (let index = 161; index <= 190; index++) deliver(index, true);
  expect(notify).not.toHaveBeenCalled();
  await processor.destroy();
});

it('resizes the raw camera and LiveKit restores the original constraints on detach', async () => {
  const { LocalVideoTrack } = await import('livekit-client');
  fakeCamera();
  vi.stubGlobal('MediaStream', class {
    getVideoTracks() { return []; }
    getAudioTracks() { return []; }
    addTrack() {}
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const constraints = { deviceId: { exact: 'camera' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: 30 };
  const raw = Object.assign(new EventTarget(), {
    kind: 'video', getConstraints: () => constraints, getSettings: () => ({}),
    applyConstraints: vi.fn().mockResolvedValue(), stop: vi.fn(),
  });
  const local = new LocalVideoTrack(raw, constraints);
  const processor = createEffectsProcessor(() => ({ settings: defaultEffects }), vi.fn(), { published: true });
  await local.setProcessor(processor);
  // Let LiveKit's deferred play() run before restoring the jsdom stub.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(local.mediaStreamTrack).toBe(processor.processedTrack);
  expect(raw.applyConstraints).toHaveBeenCalledWith({ ...constraints, width: { ideal: 640 }, height: { ideal: 360 } });
  await local.stopProcessor();
  expect(raw.applyConstraints).toHaveBeenLastCalledWith(constraints);
  expect(local.mediaStreamTrack).toBe(raw);
  expect(raw.stop).not.toHaveBeenCalled();
});

it('keeps processing if the raw camera rejects constraints and leaves preview alone', async () => {
  const { video } = fakeCamera();
  const track = { getConstraints: () => ({}), applyConstraints: vi.fn().mockRejectedValue(new Error('unsupported')) };
  const notify = vi.fn();
  const read = () => ({ settings: defaultEffects });
  const preview = createEffectsProcessor(read, notify);
  await preview.init({ element: video, track });
  expect(track.applyConstraints).not.toHaveBeenCalled();
  await preview.destroy();
  const processor = createEffectsProcessor(read, notify, { published: true });
  await processor.init({ element: video, track });
  expect(track.applyConstraints).toHaveBeenCalledOnce();
  expect(processor.processedTrack).toBeDefined();
  expect(notify).not.toHaveBeenCalled();
  await processor.destroy();
});
