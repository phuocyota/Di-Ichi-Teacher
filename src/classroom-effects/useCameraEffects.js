import { useEffect, useMemo, useRef, useState } from 'react';
import { effectsEnabled, supportsCameraEffects } from './capability.js';
import { createEffectsProcessor } from './effectsProcessor.js';
import { customBackground, decodeBackground, readPreferences, savePreferences } from './preferences.js';

export function hasCameraEffects(settings) {
  return Boolean(settings && (settings.background !== 'none' || settings.makeup || settings.sticker !== 'none'));
}

export function useCameraEffects(userId) {
  const [supported] = useState(() => effectsEnabled && supportsCameraEffects());
  const [settings, setSettings] = useState(() => readPreferences(userId));
  const [status, setStatus] = useState('');
  const [image, setImage] = useState(null);
  const [imageError, setImageError] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const deferredImage = useRef(0);
  const config = useRef({ settings, customImage: image });
  const makeProcessor = useMemo(() => () => createEffectsProcessor(() => config.current, setStatus), []);
  const previewProcessor = useMemo(() => supported ? makeProcessor() : undefined, [makeProcessor, supported]);
  const canProcess = supported && status !== 'failed' && status !== 'slow-off';

  useEffect(() => {
    config.current = { settings, customImage: image };
    savePreferences(userId, settings);
  }, [image, settings, userId]);

  const needsLocalImage = supported && settings.background === 'custom' && !image;
  useEffect(() => {
    if (!needsLocalImage || !userId) return;
    const generation = deferredImage;
    const request = ++generation.current;
    void customBackground(userId).then((blob) => blob ? decodeBackground(blob) : null).then((decoded) => {
      if (request !== generation.current) return;
      if (decoded) setImage(decoded);
      else {
        setImageError(true);
        setSettings((current) => ({ ...current, background: 'none' }));
      }
    }).catch(() => {
      if (request !== generation.current) return;
      setImageError(true);
      setSettings((current) => ({ ...current, background: 'none' }));
    });
    return () => {
      if (request === generation.current) generation.current++;
    };
  }, [needsLocalImage, userId]);

  const update = (patch) => {
    setImageError(false);
    if (status === 'slow') setStatus('');
    setSettings((current) => ({ ...current, ...patch }));
  };

  const selectImage = async (file) => {
    if (!file) return;
    if (!/^(image\/(jpeg|png|webp))$/i.test(file.type) || file.size > 8 * 1024 * 1024) {
      setImageError(true);
      return;
    }
    const request = ++deferredImage.current;
    setImageBusy(true);
    try {
      const decoded = await decodeBackground(file);
      if (request !== deferredImage.current) return;
      if (userId) await customBackground(userId, file);
      if (request !== deferredImage.current) return;
      setImage(decoded);
      update({ background: 'custom' });
    } catch {
      if (request === deferredImage.current) setImageError(true);
    } finally {
      if (request === deferredImage.current) setImageBusy(false);
    }
  };

  return {
    enabled: effectsEnabled, supported, canProcess, previewProcessor, makeProcessor,
    settings, status, update, selectImage, imageError, imageBusy, hasImage: Boolean(image),
  };
}

export function usePublishedCameraEffects(track, effects) {
  const active = effects?.canProcess && hasCameraEffects(effects.settings);
  const factory = effects?.makeProcessor;
  const operations = useRef(new WeakMap());
  useEffect(() => {
    if (!track?.setProcessor) return;
    let cancelled = false;
    const tasks = operations.current;
    const operation = (tasks.get(track) ?? Promise.resolve()).then(async () => {
      if (cancelled) return;
      const existing = track.getProcessor();
      if (!active) {
        if (existing?.name === 'diichi-camera-effects') await track.stopProcessor();
        return;
      }
      if (existing) return;
      const processor = factory();
      try {
        await track.setProcessor(processor);
      } catch (failure) {
        if (track.getProcessor() === processor) await track.stopProcessor();
        else await processor.destroy();
        throw failure;
      }
    }).catch(() => { /* The original camera can keep publishing if attachment fails. */ });
    tasks.set(track, operation);
    return () => { cancelled = true; };
  }, [active, factory, track]);
}
