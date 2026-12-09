// Reminder server logic, independent of Cloudflare so it can be tested.
import { isAllowedEndpoint, sendPush, type PushSub, type Vapid } from './webpush';

export interface Device {
  id: string;
  sub: PushSub;
  updatedAt: number;
}

export interface ReminderRow {
  id: number;
  deviceId: string;
  at: number;
  payload: string; // JSON { title, body, tag, badge }
}

export interface Store {
  upsertDevice(d: Device): Promise<void>;
  getDevice(id: string): Promise<Device | null>;
  deleteDevice(id: string): Promise<void>;
  replaceReminders(deviceId: string, rows: { at: number; payload: string }[]): Promise<void>;
  dueReminders(until: number): Promise<ReminderRow[]>;
  deleteReminderIds(ids: number[]): Promise<void>;
  deleteStaleDevices(before: number): Promise<void>;
}

export interface Config {
  vapid: Vapid;
  /** Comma-separated origins allowed to call the API, or "*". */
  allowedOrigins: string;
  fetchFn?: typeof fetch;
}

const MAX_REMINDERS = 1500;
const ID_RE = /^[A-Za-z0-9-]{8,64}$/;

function cors(origin: string | null, allowed: string): Record<string, string> {
  const list = allowed.split(',').map((s) => s.trim()).filter(Boolean);
  const ok = list.includes('*') ? '*' : origin && list.includes(origin) ? origin : list[0] ?? '';
  return {
    'Access-Control-Allow-Origin': ok,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n);

export async function handleRequest(req: Request, store: Store, cfg: Config, now = Date.now()): Promise<Response> {
  const headers = cors(req.headers.get('Origin'), cfg.allowedOrigins);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
  const fail = (msg: string, status = 400) => json({ error: msg }, status);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });

  const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
  let body: Record<string, unknown> = {};
  if (req.method !== 'GET') {
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return fail('Expected JSON');
    }
  }
  const deviceId = typeof body.deviceId === 'string' && ID_RE.test(body.deviceId) ? body.deviceId : null;

  try {
    if (req.method === 'GET' && path === '/') return json({ ok: true, service: 'repeat-reminder' });
    if (req.method === 'GET' && path === '/vapid') return json({ publicKey: cfg.vapid.publicKey });

    if (req.method === 'POST' && path === '/register') {
      const sub = body.subscription as PushSub | undefined;
      if (!deviceId) return fail('Bad deviceId');
      if (!sub || typeof sub.endpoint !== 'string' || !sub.keys?.p256dh || !sub.keys?.auth) return fail('Bad subscription');
      if (!isAllowedEndpoint(sub.endpoint)) return fail('Unknown push service');
      await store.upsertDevice({ id: deviceId, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, updatedAt: now });
      return json({ ok: true });
    }

    if (req.method === 'PUT' && path === '/schedule') {
      if (!deviceId) return fail('Bad deviceId');
      const dev = await store.getDevice(deviceId);
      if (!dev) return fail('Device not registered — turn reminders off and on again', 404);
      const list = Array.isArray(body.reminders) ? body.reminders : null;
      if (!list) return fail('Expected reminders');
      const rows = list
        .slice(0, MAX_REMINDERS)
        .filter((r: any) => r && typeof r.at === 'number' && r.at > now - 60000 && r.at < now + 400 * 86400000)
        .map((r: any) => ({
          at: Math.round(r.at),
          payload: JSON.stringify({ title: clip(r.title, 120), body: clip(r.body, 300), tag: clip(r.tag, 60), badge: typeof r.badge === 'number' ? r.badge : undefined }),
        }));
      await store.replaceReminders(deviceId, rows);
      await store.upsertDevice({ ...dev, updatedAt: now });
      return json({ ok: true, count: rows.length });
    }

    if (req.method === 'POST' && path === '/test') {
      if (!deviceId) return fail('Bad deviceId');
      const dev = await store.getDevice(deviceId);
      if (!dev) return fail('Device not registered', 404);
      const res = await sendPush(dev.sub, { title: 'Reminders are working 🎉', body: "This is how you'll be nudged when something is due.", tag: 'test' }, cfg.vapid, { fetchFn: cfg.fetchFn });
      if (res.status === 404 || res.status === 410) {
        await store.deleteDevice(deviceId);
        return fail('This phone is no longer subscribed — turn reminders off and on again', 410);
      }
      if (!res.ok) return fail(`Push service said ${res.status}: ${(await res.text()).slice(0, 200)}`, 502);
      return json({ ok: true });
    }

    if (req.method === 'DELETE' && path === '/device') {
      if (!deviceId) return fail('Bad deviceId');
      await store.deleteDevice(deviceId);
      return json({ ok: true });
    }

    return fail('Not found', 404);
  } catch (e) {
    console.error(e);
    return fail('Server error', 500);
  }
}

/** Runs every few minutes: sends what's due. If a device has several due (the timer ran late), only the newest is sent. */
export async function processDue(store: Store, cfg: Config, now = Date.now()): Promise<{ sent: number; removed: number }> {
  const due = await store.dueReminders(now + 30000);
  const byDevice = new Map<string, ReminderRow[]>();
  for (const r of due) byDevice.set(r.deviceId, [...(byDevice.get(r.deviceId) ?? []), r]);
  let sent = 0, removed = 0;
  for (const [deviceId, rows] of byDevice) {
    rows.sort((a, b) => a.at - b.at);
    const latest = rows[rows.length - 1];
    const dev = await store.getDevice(deviceId);
    // Don't send something more than 12 hours late; it would just be noise.
    if (dev && now - latest.at < 12 * 3600000) {
      try {
        const res = await sendPush(dev.sub, JSON.parse(latest.payload), cfg.vapid, { fetchFn: cfg.fetchFn });
        if (res.status === 404 || res.status === 410) {
          await store.deleteDevice(deviceId);
          removed++;
        } else if (res.ok) sent++;
        else console.warn('Push failed', res.status, await res.text().catch(() => ''));
      } catch (e) {
        console.warn('Push error', e);
      }
    }
    await store.deleteReminderIds(rows.map((r) => r.id));
  }
  // Forget phones that haven't opened the app in 120 days.
  await store.deleteStaleDevices(now - 120 * 86400000);
  return { sent, removed };
}

/** In-memory store for tests and local experiments. */
export class MemoryStore implements Store {
  devices = new Map<string, Device>();
  rows: ReminderRow[] = [];
  private next = 1;
  async upsertDevice(d: Device) { this.devices.set(d.id, d); }
  async getDevice(id: string) { return this.devices.get(id) ?? null; }
  async deleteDevice(id: string) { this.devices.delete(id); this.rows = this.rows.filter((r) => r.deviceId !== id); }
  async replaceReminders(deviceId: string, rows: { at: number; payload: string }[]) {
    this.rows = this.rows.filter((r) => r.deviceId !== deviceId).concat(rows.map((r) => ({ ...r, deviceId, id: this.next++ })));
  }
  async dueReminders(until: number) { return this.rows.filter((r) => r.at <= until); }
  async deleteReminderIds(ids: number[]) { const s = new Set(ids); this.rows = this.rows.filter((r) => !s.has(r.id)); }
  async deleteStaleDevices(before: number) { for (const [id, d] of this.devices) if (d.updatedAt < before) await this.deleteDevice(id); }
}
