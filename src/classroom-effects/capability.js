export const effectsEnabled = import.meta.env.VITE_CLASSROOM_EFFECTS_ENABLED !== 'false';

export function supportsCameraEffects() {
  if (typeof WebAssembly !== 'object' || typeof HTMLCanvasElement === 'undefined' ||
      typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}
