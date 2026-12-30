import { backgrounds } from './assets.js';
import { loadImage } from './preferences.js';
import { drawCover } from './renderEffects.js';

const assetsPath = `${import.meta.env.BASE_URL}mediapipe`;
const width = 640;
const height = 360;
const presetImages = new Map();
let visionSdk;
let modelSetup = Promise.resolve();

function preloadBackgrounds() {
  for (const { src } of Object.values(backgrounds)) {
    const cached = presetImages.get(src);
    if (cached && !cached.failed) continue;
    const entry = {};
    presetImages.set(src, entry);
    void loadImage(src).then((image) => { entry.image = image; }).catch(() => { entry.failed = true; });
  }
}

function loadVision() {
  visionSdk ??= import('@mediapipe/tasks-vision').then(async (sdk) => ({
    ...sdk, files: await sdk.FilesetResolver.forVisionTasks(assetsPath),
  })).catch((error) => {
    visionSdk = undefined;
    throw error;
  });
  return visionSdk;
}

// This SDK version initializes Emscripten through a shared window.ModuleFactory.
function loadModel(create) {
  const setup = modelSetup.then(loadVision).then(create);
  modelSetup = setup.catch(() => {});
  return setup;
}

function canvas2d(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  return { canvas, context };
}

function nextFrame(video, callback) {
  if (video.requestVideoFrameCallback) {
    const frame = video.requestVideoFrameCallback(callback);
    return () => video.cancelVideoFrameCallback(frame);
  }
  const frame = window.requestAnimationFrame(callback);
  return () => window.cancelAnimationFrame(frame);
}

function processCamera(video, output, read, notify) {
  const frame = canvas2d(width, height);
  const subject = canvas2d(width, height);
  const maskCanvas = canvas2d(1, 1);
  const blurCanvas = canvas2d(40, 23);
  preloadBackgrounds();
  let maskPixels, cancelFrame, mediaTime, segmenter, lastStart, averageFrameTime;
  let requestedSegmenter = false;
  let hasBackgroundFrame = false;
  let stopped = false;
  let failed = false;

  const fail = () => {
    if (stopped || failed) return;
    failed = true;
    notify('failed');
  };
  const loadSegmenter = () => {
    requestedSegmenter = true;
    void loadModel((sdk) => stopped ? null : sdk.ImageSegmenter.createFromOptions(sdk.files, {
      baseOptions: { modelAssetPath: `${assetsPath}/selfie_segmenter_landscape.task` },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
    })).then((model) => {
      if (stopped) model?.close();
      else segmenter = model;
    }).catch(fail);
  };

  const drawRaw = () => {
    drawCover(output.context, video, width, height);
    hasBackgroundFrame = false;
  };

  const composeBackground = (background, timestamp, image) => {
    const { context } = output;
    segmenter.segmentForVideo(frame.canvas, timestamp, ({ confidenceMasks }) => {
      const person = confidenceMasks?.[0];
      if (!person) throw new Error('Person mask unavailable');
      if (maskCanvas.canvas.width !== person.width || maskCanvas.canvas.height !== person.height) {
        maskCanvas.canvas.width = person.width;
        maskCanvas.canvas.height = person.height;
        maskPixels = undefined;
      }
      maskPixels ??= maskCanvas.context.createImageData(person.width, person.height);
      const confidence = person.getAsFloat32Array();
      for (let index = 0; index < confidence.length; index++)
        maskPixels.data[index * 4 + 3] = Math.round(Math.min(1, Math.max(0, (confidence[index] - 0.25) / 0.5)) * 255);
      maskCanvas.context.putImageData(maskPixels, 0, 0);
      subject.context.drawImage(frame.canvas, 0, 0);
      subject.context.globalCompositeOperation = 'destination-in';
      subject.context.drawImage(maskCanvas.canvas, 0, 0, width, height);
      subject.context.globalCompositeOperation = 'source-over';
      if (image) drawCover(context, image, width, height);
      else {
        // Downsampling also provides blur on browsers without CanvasRenderingContext2D.filter.
        const w = background === 'blur-strong' ? 18 : 40;
        const h = background === 'blur-strong' ? 10 : 23;
        blurCanvas.context.drawImage(frame.canvas, 0, 0, w, h);
        context.drawImage(blurCanvas.canvas, 0, 0, w, h, 0, 0, width, height);
      }
      context.drawImage(subject.canvas, 0, 0);
      hasBackgroundFrame = true;
    });
  };

  function draw(timestamp) {
    if (stopped) return;
    cancelFrame = nextFrame(video, draw);
    if (video.readyState < 2 || (!video.requestVideoFrameCallback && mediaTime === video.currentTime)) return;
    mediaTime = video.currentTime;
    const { settings: { background }, customImage } = read();
    if (failed || background === 'none') {
      drawRaw();
      return;
    }
    const started = performance.now();
    if (averageFrameTime > 50 && started - lastStart < Math.min(500, 2 * averageFrameTime)) return;
    try {
      if (!requestedSegmenter) loadSegmenter();
      const preset = presetImages.get(backgrounds[background]?.src);
      if (preset?.failed) throw new Error('Background image unavailable');
      const image = background === 'custom' ? customImage : preset?.image;
      if (!segmenter || (!image && !background.startsWith('blur'))) {
        if (!hasBackgroundFrame) drawRaw();
        return;
      }
      drawCover(frame.context, video, width, height);
      composeBackground(background, timestamp, image);
      // The first inference includes model warm-up.
      const warmingUp = lastStart === undefined;
      lastStart = started;
      if (warmingUp) return;
      const elapsed = performance.now() - started;
      averageFrameTime = averageFrameTime === undefined ? elapsed : averageFrameTime * 0.8 + elapsed * 0.2;
    } catch {
      fail();
      drawRaw();
    }
  }
  cancelFrame = nextFrame(video, draw);
  return () => {
    stopped = true;
    cancelFrame?.();
    segmenter?.close();
  };
}

export function createEffectsProcessor(read, notify, { published = false } = {}) {
  let dispose;
  return {
    name: 'diichi-camera-effects',
    processedTrack: undefined,
    async init({ element, track, localTrack }) {
      try {
        const output = canvas2d(width, height);
        this.processedTrack = output.canvas.captureStream(30).getVideoTracks()[0];
        if (!this.processedTrack) throw new Error('Canvas capture unavailable');
        dispose = processCamera(element, output, read, notify);
      } catch {
        await this.destroy();
        notify('failed');
        return;
      }
      // LiveKit supplies the raw track here and restores its original 720p constraints on stopProcessor.
      if (published && track?.applyConstraints) {
        try {
          await track.applyConstraints({
            ...track.getConstraints(), ...localTrack?.constraints,
            width: { ideal: width }, height: { ideal: height },
          });
        } catch { /* Keep compositing at the camera's current resolution. */ }
      }
    },
    async restart(options) {
      await this.destroy();
      await this.init(options);
    },
    async destroy() {
      dispose?.();
      dispose = undefined;
      this.processedTrack?.stop();
      this.processedTrack = undefined;
    },
  };
}
