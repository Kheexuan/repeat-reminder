import { describe, expect, it } from 'vitest';
import { handleRequest, MemoryStore, processDue, type Config } from './server';
import { b64urlEncode } from './webpush';

async function setup(status = 201) {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair;
  const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const sent: string[] = [];
  const cfg: Config = {
    vapid: {
      publicKey: b64urlEncode((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer),
      privateKey: JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey)),
      subject: 'mailto:test@example.com',
    },
    allowedOrigins: 'https://me.github.io',
    fetchFn: (async (url: string) => (sent.push(url), new Response(null, { status }))) as unknown as typeof fetch,
  };
  const subscription = {
    endpoint: 'https://web.push.apple.com/abc',
    keys: { p256dh: b64urlEncode((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer), auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))) },
  };
  return { store: new MemoryStore(), cfg, sent, subscription };
}

const call = (method: string, path: string, body?: unknown) =>
  new Request('https://srv.example' + path, { method, headers: { Origin: 'https://me.github.io', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

const NOW = Date.UTC(2026, 11, 10, 1, 0);
const deviceId = '7b0c1c55-1111-4222-8333-444455556666';

describe('server API', () => {
  it('registers, stores a schedule and sends it when due', async () => {
    const { store, cfg, sent, subscription } = await setup();
    expect((await handleRequest(call('POST', '/register', { deviceId, subscription }), store, cfg, NOW)).status).toBe(200);
    const res = await handleRequest(
      call('PUT', '/schedule', {
        deviceId,
        reminders: [
          { at: NOW + 10 * 60000, title: 'Water Basil', body: 'Due today', tag: 'a', badge: 1 },
          { at: NOW + 86400000, title: 'Water Basil', body: '1 day late', tag: 'b', badge: 1 },
          { at: NOW - 3600000, title: 'old', body: '', tag: 'c' },
        ],
      }),
      store, cfg, NOW,
    );
    expect(await res.json()).toEqual({ ok: true, count: 2 });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://me.github.io');

    expect(await processDue(store, cfg, NOW)).toEqual({ sent: 0, removed: 0 });
    expect(await processDue(store, cfg, NOW + 10 * 60000)).toEqual({ sent: 1, removed: 0 });
    expect(sent).toEqual(['https://web.push.apple.com/abc']);
    expect(store.rows).toHaveLength(1);
  });

  it('a new schedule replaces the old one', async () => {
    const { store, cfg, subscription } = await setup();
    await handleRequest(call('POST', '/register', { deviceId, subscription }), store, cfg, NOW);
    await handleRequest(call('PUT', '/schedule', { deviceId, reminders: [{ at: NOW + 60000, title: 'a' }, { at: NOW + 120000, title: 'b' }] }), store, cfg, NOW);
    await handleRequest(call('PUT', '/schedule', { deviceId, reminders: [{ at: NOW + 60000, title: 'c' }] }), store, cfg, NOW);
    expect(store.rows.map((r) => JSON.parse(r.payload).title)).toEqual(['c']);
  });

  it('sends only the newest when several are due at once', async () => {
    const { store, cfg, sent, subscription } = await setup();
    await handleRequest(call('POST', '/register', { deviceId, subscription }), store, cfg, NOW);
    await handleRequest(call('PUT', '/schedule', { deviceId, reminders: [{ at: NOW + 60000, title: 'a' }, { at: NOW + 120000, title: 'b' }] }), store, cfg, NOW);
    expect((await processDue(store, cfg, NOW + 3600000)).sent).toBe(1);
    expect(sent).toHaveLength(1);
    expect(store.rows).toHaveLength(0);
  });

  it('forgets a phone whose subscription is gone', async () => {
    const { store, cfg, subscription } = await setup(410);
    await handleRequest(call('POST', '/register', { deviceId, subscription }), store, cfg, NOW);
    await handleRequest(call('PUT', '/schedule', { deviceId, reminders: [{ at: NOW + 60000, title: 'a' }] }), store, cfg, NOW);
    expect((await processDue(store, cfg, NOW + 60000)).removed).toBe(1);
    expect(await store.getDevice(deviceId)).toBeNull();
  });

  it('rejects bad input and unknown push services', async () => {
    const { store, cfg, subscription } = await setup();
    expect((await handleRequest(call('POST', '/register', { deviceId: 'x', subscription }), store, cfg, NOW)).status).toBe(400);
    expect((await handleRequest(call('POST', '/register', { deviceId, subscription: { ...subscription, endpoint: 'https://evil.example/x' } }), store, cfg, NOW)).status).toBe(400);
    expect((await handleRequest(call('PUT', '/schedule', { deviceId, reminders: [] }), store, cfg, NOW)).status).toBe(404);
    expect((await handleRequest(call('GET', '/nope'), store, cfg, NOW)).status).toBe(404);
  });

  it('test push and vapid key', async () => {
    const { store, cfg, sent, subscription } = await setup();
    expect(await (await handleRequest(call('GET', '/vapid'), store, cfg, NOW)).json()).toEqual({ publicKey: cfg.vapid.publicKey });
    await handleRequest(call('POST', '/register', { deviceId, subscription }), store, cfg, NOW);
    expect((await handleRequest(call('POST', '/test', { deviceId }), store, cfg, NOW)).status).toBe(200);
    expect(sent).toHaveLength(1);
    expect((await handleRequest(call('DELETE', '/device', { deviceId }), store, cfg, NOW)).status).toBe(200);
    expect(await store.getDevice(deviceId)).toBeNull();
  });
});
