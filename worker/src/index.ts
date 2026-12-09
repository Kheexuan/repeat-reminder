// Cloudflare Worker entry: HTTP API + a cron timer every 5 minutes. Data in D1.
import { handleRequest, processDue, type Config, type Device, type ReminderRow, type Store } from './server';

// Minimal D1 types, so this builds without extra packages.
interface D1Result<T> { results: T[] }
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
interface D1Database {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
}

export interface Env {
  DB: D1Database;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string; // JWK JSON
  VAPID_SUBJECT: string; // mailto:...
  ALLOWED_ORIGINS?: string;
}

class D1Store implements Store {
  constructor(private db: D1Database) {}
  async upsertDevice(d: Device) {
    await this.db
      .prepare('INSERT INTO devices (id, endpoint, p256dh, auth, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET endpoint = ?2, p256dh = ?3, auth = ?4, updated_at = ?5')
      .bind(d.id, d.sub.endpoint, d.sub.keys.p256dh, d.sub.keys.auth, d.updatedAt)
      .run();
  }
  async getDevice(id: string) {
    const r = await this.db.prepare('SELECT id, endpoint, p256dh, auth, updated_at FROM devices WHERE id = ?1').bind(id).first<{ id: string; endpoint: string; p256dh: string; auth: string; updated_at: number }>();
    return r ? { id: r.id, sub: { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, updatedAt: r.updated_at } : null;
  }
  async deleteDevice(id: string) {
    await this.db.batch([this.db.prepare('DELETE FROM reminders WHERE device_id = ?1').bind(id), this.db.prepare('DELETE FROM devices WHERE id = ?1').bind(id)]);
  }
  async replaceReminders(deviceId: string, rows: { at: number; payload: string }[]) {
    const stmts = [this.db.prepare('DELETE FROM reminders WHERE device_id = ?1').bind(deviceId)];
    // D1 allows 100 bound values per statement: 3 per row -> 30 rows each.
    for (let i = 0; i < rows.length; i += 30) {
      const chunk = rows.slice(i, i + 30);
      const sql = 'INSERT INTO reminders (device_id, at, payload) VALUES ' + chunk.map(() => '(?, ?, ?)').join(', ');
      stmts.push(this.db.prepare(sql).bind(...chunk.flatMap((r) => [deviceId, r.at, r.payload])));
    }
    await this.db.batch(stmts);
  }
  async dueReminders(until: number) {
    const r = await this.db.prepare('SELECT id, device_id AS deviceId, at, payload FROM reminders WHERE at <= ?1 ORDER BY at LIMIT 2000').bind(until).all<ReminderRow>();
    return r.results;
  }
  async deleteReminderIds(ids: number[]) {
    for (let i = 0; i < ids.length; i += 90) {
      const chunk = ids.slice(i, i + 90);
      await this.db.prepare(`DELETE FROM reminders WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).run();
    }
  }
  async deleteStaleDevices(before: number) {
    await this.db.batch([
      this.db.prepare('DELETE FROM reminders WHERE device_id IN (SELECT id FROM devices WHERE updated_at < ?1)').bind(before),
      this.db.prepare('DELETE FROM devices WHERE updated_at < ?1').bind(before),
    ]);
  }
}

const config = (env: Env): Config => ({
  vapid: { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT },
  allowedOrigins: env.ALLOWED_ORIGINS || '*',
});

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return handleRequest(req, new D1Store(env.DB), config(env));
  },
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(processDue(new D1Store(env.DB), config(env)));
  },
};
