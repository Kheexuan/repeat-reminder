// The one place app data lives in memory and gets saved. Swap the storage calls here for cloud sync later.
import { del, get, set } from 'idb-keyval';
import { useEffect, useState } from 'preact/hooks';
import { emptyData, migrateData, pruneCompletions, validateData } from '../core/ops';
import type { AppData } from '../core/types';

const KEY = 'data-v1';
let data: AppData = emptyData();
let loaded = false;
const listeners = new Set<() => void>();
const changeHooks = new Set<(d: AppData) => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

export async function loadData(): Promise<AppData> {
  try {
    const stored = await get<AppData>(KEY);
    if (stored && validateData(stored)) data = stored;
    else await set(KEY, data);
  } catch (e) {
    console.error('Could not open storage', e);
  }
  migrateData(data);
  pruneCompletions(data);
  loaded = true;
  // Ask the browser not to clear our data when space is low.
  navigator.storage?.persist?.().catch(() => {});
  emit(false);
  return data;
}

export const isLoaded = () => loaded;
export const getData = () => data;

function emit(changed: boolean) {
  for (const l of listeners) l();
  if (changed) for (const h of changeHooks) h(data);
}

async function flush() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    await set(KEY, data);
  } catch (e) {
    console.error('Save failed', e);
  }
}

/** Applies a change, re-renders, saves shortly after, and tells listeners (e.g. reminder sync). */
export function update<T>(fn: (d: AppData) => T): T {
  const result = fn(data);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
  emit(true);
  return result;
}

/** Replace everything (backup import). */
export async function replaceData(next: AppData) {
  data = next;
  await flush();
  emit(true);
}

export function onDataChange(fn: (d: AppData) => void) {
  changeHooks.add(fn);
  return () => changeHooks.delete(fn);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer) flush();
  });
}

/** Re-renders the component whenever data changes. */
export function useData(): AppData {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return data;
}

// ---------- Photos (kept out of the main record so saves stay small) ----------
const photoCache = new Map<string, string>();

export async function savePhoto(file: Blob, maxSize = 640): Promise<string> {
  const url = await resizeImage(file, maxSize);
  const id = 'p-' + crypto.randomUUID();
  photoCache.set(id, url);
  await set('photo:' + id, url);
  return id;
}

export async function getPhoto(id: string): Promise<string | undefined> {
  if (photoCache.has(id)) return photoCache.get(id);
  const url = await get<string>('photo:' + id);
  if (url) photoCache.set(id, url);
  return url;
}

export async function deletePhoto(id: string) {
  photoCache.delete(id);
  await del('photo:' + id);
}

export function usePhoto(id: unknown): string | undefined {
  const [url, setUrl] = useState<string | undefined>(typeof id === 'string' ? photoCache.get(id) : undefined);
  useEffect(() => {
    if (typeof id !== 'string') return setUrl(undefined);
    let live = true;
    getPhoto(id).then((u) => live && setUrl(u));
    return () => void (live = false);
  }, [id]);
  return url;
}

async function resizeImage(file: Blob, maxSize: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

// ---------- Backup ----------
export async function exportBackup(): Promise<Blob> {
  const photos: Record<string, string> = {};
  for (const item of data.items)
    for (const v of Object.values(item.values))
      if (typeof v === 'string' && v.startsWith('p-')) {
        const u = await getPhoto(v);
        if (u) photos[v] = u;
      }
  return new Blob([JSON.stringify({ ...data, photos }, null, 1)], { type: 'application/json' });
}

export async function importBackup(text: string): Promise<void> {
  const parsed = JSON.parse(text) as AppData & { photos?: Record<string, string> };
  if (!validateData(parsed)) throw new Error("This doesn't look like a backup from this app.");
  const { photos, ...rest } = parsed;
  for (const [id, url] of Object.entries(photos ?? {})) {
    photoCache.set(id, url);
    await set('photo:' + id, url);
  }
  // Keep this device's id and server so reminders keep working here.
  rest.settings = { ...rest.settings, deviceId: data.settings.deviceId, serverUrl: data.settings.serverUrl || rest.settings.serverUrl, notifications: data.settings.notifications };
  await replaceData(migrateData(rest));
}
