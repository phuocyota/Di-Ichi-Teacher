import { useEffect, useMemo, useRef, useState } from 'react';
import { effectsEnabled, supportsCameraEffects } from './capability.js';
import { createEffectsProcessor } from './effectsProcessor.js';
import { customBackground, decodeBackground, readPreferences, savePreferences } from './preferences.js';

export function hasCameraEffects(settings) {
  return Boolean(settings?.background && settings.background !== 'none');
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
  const makeProcessor = useMemo(() => () => createEffectsProcessor(() => config.current, setStatus, { published: true }), []);
  const previewProcessor = useMemo(() => supported ? createEffectsProcessor(() => config.current, setStatus) : undefined, [supported]);
  const canProcess = supported && status !== 'failed';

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
  const canProcess = effects?.canProcess;
  const active = hasCameraEffects(effects?.settings);
  const factory = effects?.makeProcessor;
  const operations = useRef(new WeakMap());
  const currentTrack = useRef();
  useEffect(() => {
    if (!track?.setProcessor) return;
    currentTrack.current = track;
    const tasks = operations.current;
    return () => {
      currentTrack.current = undefined;
      const operation = (tasks.get(track) ?? Promise.resolve()).then(async () => {
        if (currentTrack.current !== track && track.getProcessor()?.name === 'diichi-camera-effects')
          await track.stopProcessor();
      }).catch(() => { /* LiveKit may have already stopped the track. */ });
      tasks.set(track, operation);
    };
  }, [track]);

  useEffect(() => {
    if (!track?.setProcessor) return;
    let cancelled = false;
    const tasks = operations.current;
    const operation = (tasks.get(track) ?? Promise.resolve()).then(async () => {
      if (cancelled) return;
      const existing = track.getProcessor();
      if (!canProcess) {
        if (existing?.name === 'diichi-camera-effects') await track.stopProcessor();
        return;
      }
      if (existing || !active) return;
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
  }, [active, canProcess, factory, track]);
}
