export const defaultEffects = { background: 'none' };
const storageKey = (userId) => `diichi-camera-effects:${userId}`;

export function readPreferences(userId) {
  try {
    const saved = userId && JSON.parse(localStorage.getItem(storageKey(userId)));
    return saved?.background ? { background: saved.background } : defaultEffects;
  } catch {
    return defaultEffects;
  }
}

export function savePreferences(userId, preferences) {
  if (!userId) return;
  try { localStorage.setItem(storageKey(userId), JSON.stringify(preferences)); }
  catch { /* Preferences can still be used for this session. */ }
}

export async function customBackground(userId, blob) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('diichi-classroom-effects', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('backgrounds');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('backgrounds', blob ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('backgrounds');
      const request = blob ? store.put(blob, userId) : store.get(userId);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

export async function decodeBackground(blob) {
  const url = URL.createObjectURL(blob);
  try { return await loadImage(url); }
  finally { URL.revokeObjectURL(url); }
}
