// The one place notifications are handled. Today: Web Push through our small server.
// Later (App Store build): swap for Capacitor local notifications; nothing else changes.
import { planTasks } from '../core/ops';
import { buildReminderPlan } from '../core/reminders';
import { toDay } from '../core/dates';
import type { AppData } from '../core/types';
import { getData, onDataChange, update } from '../store/store';

const BUILT_IN_SERVER: string = (import.meta.env.VITE_PUSH_SERVER as string | undefined) ?? '';

export function serverUrl(d: AppData = getData()): string {
  return (d.settings.serverUrl || BUILT_IN_SERVER).trim().replace(/\/+$/, '');
}

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export type PushSupport = 'ok' | 'needs-install' | 'unsupported' | 'no-server' | 'denied';

export function pushSupport(): PushSupport {
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (!serverUrl()) return 'no-server';
  return 'ok';
}

async function api(path: string, method: string, body?: unknown) {
  const base = serverUrl();
  if (!base) throw new Error('No reminder server set');
  const res = await fetch(base + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Server said ${res.status}: ${await res.text().catch(() => '')}`.trim());
  return res.headers.get('content-type')?.includes('json') ? res.json() : res.text();
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Must be called from a tap (iOS only allows the permission prompt then). */
export async function enablePush(): Promise<void> {
  const support = pushSupport();
  if (support === 'needs-install') throw new Error('Add this app to your Home Screen first, then open it from there.');
  if (support === 'unsupported') throw new Error("This browser can't receive notifications.");
  if (support === 'denied') throw new Error('Notifications are blocked. Turn them on in Settings → Notifications for this app.');
  if (support === 'no-server') throw new Error('Set the reminder server address first.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications were not allowed.');
  const { publicKey } = (await api('/vapid', 'GET')) as { publicKey: string };
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Re-subscribe if the server's key changed.
    const key = sub.options.applicationServerKey;
    const same = key && btoa(String.fromCharCode(...new Uint8Array(key))) === btoa(String.fromCharCode(...b64urlToBytes(publicKey)));
    if (!same) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(publicKey) });
  await api('/register', 'POST', { deviceId: getData().settings.deviceId, subscription: sub.toJSON() });
  update((d) => {
    d.settings.notifications = true;
  });
  lastHash = '';
  await syncNow();
}

export async function disablePush(): Promise<void> {
  update((d) => {
    d.settings.notifications = false;
  });
  try {
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    await api('/device', 'DELETE', { deviceId: getData().settings.deviceId });
  } catch (e) {
    console.warn(e);
  }
}

export async function sendTest(): Promise<void> {
  await api('/test', 'POST', { deviceId: getData().settings.deviceId });
}

let lastHash = '';
let syncing: Promise<void> | null = null;

/** Uploads the next 60 days of reminders. Skips the upload when nothing changed. */
export async function syncNow(force = false): Promise<void> {
  const d = getData();
  if (!d.settings.notifications || !serverUrl()) return;
  if (syncing) return syncing;
  const reminders = buildReminderPlan(planTasks(d), {
    now: Date.now(),
    quietStart: d.settings.quietStart,
    quietEnd: d.settings.quietEnd,
  });
  const hash = JSON.stringify(reminders) + toDay(new Date());
  if (!force && hash === lastHash) return;
  syncing = (async () => {
    try {
      await api('/schedule', 'PUT', { deviceId: d.settings.deviceId, reminders });
      lastHash = hash;
      update((x) => {
        x.settings.lastSyncAt = Date.now();
        x.settings.lastSyncError = undefined;
      });
    } catch (e) {
      update((x) => {
        x.settings.lastSyncError = e instanceof Error ? e.message : String(e);
      });
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/** Number on the app icon: things due or late today. */
export function updateBadge(d: AppData = getData()) {
  const n = planTasks(d).filter((t) => t.nextDue <= toDay(new Date())).length;
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!nav.setAppBadge) return;
  (n ? nav.setAppBadge(n) : nav.clearAppBadge?.())?.catch(() => {});
}

/** On app open: make sure the push subscription still exists and the server knows it. No prompt is shown. */
async function refreshSubscription() {
  const d = getData();
  if (!d.settings.notifications || pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { publicKey } = (await api('/vapid', 'GET')) as { publicKey: string };
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(publicKey) });
    }
    await api('/register', 'POST', { deviceId: d.settings.deviceId, subscription: sub.toJSON() });
    lastHash = '';
    await syncNow();
  } catch (e) {
    console.warn('Could not refresh push subscription', e);
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function startAutoSync() {
  refreshSubscription();
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      updateBadge();
      syncNow();
    }, 1500);
  };
  onDataChange(schedule);
  window.addEventListener('online', schedule);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule();
  });
  schedule();
}
