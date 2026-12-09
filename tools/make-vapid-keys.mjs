// Makes the key pair the reminder server uses to sign pushes (VAPID).
// Run once: npm run vapid — then follow the printed steps. Keep the private key secret.
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
const publicKey = Buffer.from(raw).toString('base64url');
const privateJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey));
console.log('\nPublic key (VAPID_PUBLIC_KEY):\n' + publicKey);
console.log('\nPrivate key (VAPID_PRIVATE_KEY) — secret, do not commit:\n' + privateJwk);
console.log('\nIn the worker folder, run each and paste the value when asked:');
console.log('  npx wrangler secret put VAPID_PUBLIC_KEY');
console.log('  npx wrangler secret put VAPID_PRIVATE_KEY');
console.log('  npx wrangler secret put VAPID_SUBJECT     (e.g. mailto:you@example.com)\n');
