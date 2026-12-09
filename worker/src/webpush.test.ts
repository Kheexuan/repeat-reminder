import { describe, expect, it } from 'vitest';
import { b64urlDecode, b64urlEncode, deriveKeys, encryptPayload, isAllowedEndpoint, sendPush, vapidAuthorization, type PushSub } from './webpush';

async function makeReceiver() {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const pub = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const sub: PushSub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: b64urlEncode(pub), auth: b64urlEncode(auth) } };
  return { kp, pub, auth, sub };
}

/** What the browser does on receipt. */
async function decrypt(body: Uint8Array, r: Awaited<ReturnType<typeof makeReceiver>>): Promise<string> {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  expect(rs).toBe(4096);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, r.kp.privateKey, 256));
  const { cek, nonce } = await deriveKeys(secret, new Uint8Array(r.auth), r.pub, asPublic, salt);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

async function makeVapid() {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = b64urlEncode((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const privateKey = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey));
  return { kp, vapid: { publicKey, privateKey, subject: 'mailto:test@example.com' } };
}

describe('web push', () => {
  it('base64url round-trips', () => {
    const b = new Uint8Array([0, 251, 255, 1, 62, 63]);
    expect(Array.from(b64urlDecode(b64urlEncode(b)))).toEqual(Array.from(b));
  });

  it('encrypts so the browser can decrypt (RFC 8291)', async () => {
    const r = await makeReceiver();
    const body = await encryptPayload(r.sub, new TextEncoder().encode('{"title":"Water Basil"}'));
    expect(await decrypt(body, r)).toBe('{"title":"Water Basil"}');
  });

  it('signs a valid VAPID token', async () => {
    const { kp, vapid } = await makeVapid();
    const h = await vapidAuthorization('https://web.push.apple.com/abc', vapid, Date.UTC(2026, 11, 10));
    const m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
    expect(m[4]).toBe(vapid.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2])));
    expect(claims.aud).toBe('https://web.push.apple.com');
    expect(claims.sub).toBe('mailto:test@example.com');
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, b64urlDecode(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });

  it('posts with the right headers', async () => {
    const r = await makeReceiver();
    const { vapid } = await makeVapid();
    let seen: RequestInit | undefined;
    const fetchFn = (async (_url: string, init: RequestInit) => ((seen = init), new Response(null, { status: 201 }))) as unknown as typeof fetch;
    const res = await sendPush(r.sub, { title: 'Hi' }, vapid, { fetchFn });
    expect(res.status).toBe(201);
    const h = seen!.headers as Record<string, string>;
    expect(h['Content-Encoding']).toBe('aes128gcm');
    expect(h.Authorization).toMatch(/^vapid t=/);
    expect(await decrypt(seen!.body as Uint8Array, r)).toBe('{"title":"Hi"}');
  });

  it('only allows real push services', () => {
    expect(isAllowedEndpoint('https://web.push.apple.com/QK')).toBe(true);
    expect(isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isAllowedEndpoint('https://evil.example.com/x')).toBe(false);
    expect(isAllowedEndpoint('http://web.push.apple.com/x')).toBe(false);
  });
});

describe('RFC 8291 appendix A test vector', () => {
  it('produces the exact message from the RFC', async () => {
    const asPublic = b64urlDecode('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const jwk: JsonWebKey = {
      kty: 'EC', crv: 'P-256', ext: true,
      d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
      x: b64urlEncode(asPublic.slice(1, 33)),
      y: b64urlEncode(asPublic.slice(33, 65)),
    };
    const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const publicKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
    const sub: PushSub = {
      endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV',
      keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    };
    const body = await encryptPayload(sub, new TextEncoder().encode('When I grow up, I want to be a watermelon'), {
      local: { privateKey, publicKey },
      salt: b64urlDecode('DGv6ra1nlYgDCS1FRnbzlw'),
    });
    expect(b64urlEncode(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });
});
