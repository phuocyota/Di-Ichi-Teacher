import { backgrounds, stickers } from './assets.js';
import { defaultEffects, loadImage } from './preferences.js';
import { drawCover, renderFace } from './renderEffects.js';

const assetsPath = `${import.meta.env.BASE_URL}mediapipe`;
const width = 640;
const height = 360;
let visionSdk;
let modelSetup = Promise.resolve();

function loadVision() {
  visionSdk ??= import('@mediapipe/tasks-vision').then(async (sdk) => ({
    ...sdk, files: await sdk.FilesetResolver.forVisionTasks(assetsPath),
  })).catch((error) => {
    visionSdk = undefined;
    throw error;
  });
  return visionSdk;
}

export function degradeEffects(settings) {
  if (settings.makeup) return { ...settings, makeup: 0 };
  if (settings.sticker !== 'none') return { ...settings, sticker: 'none' };
  if (!['none', 'blur', 'blur-strong'].includes(settings.background)) return { ...settings, background: 'blur' };
  if (settings.background !== 'none') return { ...settings, background: 'none' };
  return settings;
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
  const resources = new Map();
  let maskPixels, cancelFrame, options, effective, slowSince, lastFrame, mediaTime;
  let averageFrameTime = 0;
  let stopped = false;
  let failed = false;

  const fail = () => {
    if (stopped || failed) return;
    failed = true;
    notify('failed');
  };
  const resource = (key, load) => {
    if (!resources.has(key)) {
      const entry = {};
      resources.set(key, entry);
      void load().then((value) => {
        if (stopped || resources.get(key) !== entry) value?.close?.();
        else entry.value = value;
      }).catch(() => {
        if (resources.get(key) === entry) fail();
      });
    }
    return resources.get(key).value;
  };

  const models = (settings) => {
    const segmenter = settings.background !== 'none' && resource('segmenter', () =>
      loadModel((sdk) => stopped ? null : sdk.ImageSegmenter.createFromOptions(sdk.files, {
        baseOptions: { modelAssetPath: `${assetsPath}/selfie_segmenter_landscape.task` },
        runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
      })));
    const landmarker = (settings.makeup || settings.sticker !== 'none') && resource('face', () =>
      loadModel((sdk) => stopped ? null : sdk.FaceLandmarker.createFromOptions(sdk.files, {
        baseOptions: { modelAssetPath: `${assetsPath}/face_landmarker.task` },
        runningMode: 'VIDEO', numFaces: 1,
      })));
    return { segmenter, landmarker };
  };

  const composeBackground = (settings, segmenter, timestamp, customImage) => {
    const { context } = output;
    const preset = backgrounds[settings.background];
    const image = preset ? resource(preset.src, () => loadImage(preset.src)) : customImage;
    if (image) drawCover(context, image, width, height);
    else if (settings.background.startsWith('blur')) {
      // Downsampling also provides blur on browsers without CanvasRenderingContext2D.filter.
      const w = settings.background === 'blur-strong' ? 18 : 40;
      const h = settings.background === 'blur-strong' ? 10 : 23;
      blurCanvas.context.drawImage(frame.canvas, 0, 0, w, h);
      context.drawImage(blurCanvas.canvas, 0, 0, w, h, 0, 0, width, height);
    } else {
      context.fillStyle = '#202a3a';
      context.fillRect(0, 0, width, height);
    }
    if (!segmenter) return;
    segmenter.segmentForVideo(frame.canvas, timestamp, ({ confidenceMasks }) => {
      const person = confidenceMasks?.[1];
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
      context.drawImage(subject.canvas, 0, 0);
    });
  };

  function draw(timestamp) {
    if (stopped) return;
    cancelFrame = nextFrame(video, draw);
    if (video.readyState < 2 || (!video.requestVideoFrameCallback && mediaTime === video.currentTime)) return;
    mediaTime = video.currentTime;
    const config = read();
    if (config.settings !== options) {
      options = config.settings;
      effective = options;
      slowSince = undefined;
      lastFrame = undefined;
      averageFrameTime = 0;
    }
    const started = performance.now();
    const { context } = output;
    let ready = false;
    try {
      if (failed || effective === defaultEffects ||
          (effective.background === 'none' && !effective.makeup && effective.sticker === 'none')) {
        drawCover(context, video, width, height);
        return;
      }
      drawCover(frame.context, video, width, height);
      const { segmenter, landmarker } = models(effective);
      if (effective.background !== 'none')
        composeBackground(effective, segmenter, timestamp, config.customImage);
      else context.drawImage(frame.canvas, 0, 0);
      if (landmarker) {
        const points = landmarker.detectForVideo(frame.canvas, timestamp).faceLandmarks[0];
        const sticker = stickers[effective.sticker];
        const asset = sticker && resource(sticker.src, () => loadImage(sticker.src));
        if (points) renderFace(context, frame.canvas, points, effective.makeup, sticker, asset, width, height);
      }
      ready = (effective.background === 'none' || segmenter) &&
        (!(effective.makeup || effective.sticker !== 'none') || landmarker);
    } catch {
      fail();
      drawCover(context, video, width, height);
    }
    const gap = lastFrame === undefined ? 0 : timestamp - lastFrame;
    lastFrame = timestamp;
    if (!ready || document.hidden || gap > 1000) {
      slowSince = undefined;
      averageFrameTime = 0;
      return;
    }
    const frameTime = Math.max(gap, performance.now() - started);
    averageFrameTime = averageFrameTime * 0.8 + frameTime * 0.2;
    if (averageFrameTime <= 50) slowSince = undefined;
    else {
      slowSince ??= timestamp;
      if (timestamp - slowSince >= 3000) {
        effective = degradeEffects(effective);
        notify(effective.background === 'none' && !effective.makeup && effective.sticker === 'none' ? 'slow-off' : 'slow');
        slowSince = timestamp;
      }
    }
  }
  cancelFrame = nextFrame(video, draw);
  return () => {
    stopped = true;
    cancelFrame?.();
    for (const { value } of resources.values()) value?.close?.();
    resources.clear();
  };
}

export function createEffectsProcessor(read, notify) {
  let dispose;
  return {
    name: 'diichi-camera-effects',
    processedTrack: undefined,
    async init({ element }) {
      try {
        const output = canvas2d(width, height);
        this.processedTrack = output.canvas.captureStream(30).getVideoTracks()[0];
        if (!this.processedTrack) throw new Error('Canvas capture unavailable');
        dispose = processCamera(element, output, read, notify);
      } catch {
        await this.destroy();
        notify('failed');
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
