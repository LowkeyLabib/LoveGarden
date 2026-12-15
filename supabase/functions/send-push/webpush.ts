// Web Push with nothing but WebCrypto and fetch, so it runs the same in Deno and Node.
// Payload encryption: RFC 8291 (aes128gcm, RFC 8188). Sender identity: VAPID, RFC 8292.
// Keys use the usual base64url format from `npx web-push generate-vapid-keys`.

export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };
export type VapidKeys = { publicKey: string; privateKey: string; subject: string };
export type SendOptions = { vapid: VapidKeys; ttl?: number; topic?: string; urgency?: 'very-low' | 'low' | 'normal' | 'high' };
export type SendResult = { ok: boolean; gone: boolean; status: number };

const text = new TextEncoder();
const P256 = { name: 'ECDH', namedCurve: 'P-256' } as const;
const RECORD_SIZE = 4096;

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** A P-256 key pair from a 65-byte public point and a 32-byte private scalar, both base64url. */
export async function importKeyPair(publicKey: string, privateKey: string, algorithm: 'ECDH' | 'ECDSA'): Promise<CryptoKeyPair> {
  const point = fromBase64Url(publicKey);
  if (point.length !== 65 || point[0] !== 4) throw new Error('A P-256 public key must be 65 bytes, uncompressed');
  const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)), ext: true };
  const usages: KeyUsage[] = algorithm === 'ECDH' ? ['deriveBits'] : ['sign'];
  const params = { name: algorithm, namedCurve: 'P-256' };
  return {
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: privateKey }, params, false, usages),
    publicKey: await crypto.subtle.importKey('jwk', jwk, params, true, algorithm === 'ECDH' ? [] : ['verify']),
  };
}

/**
 * Encrypt one message for one subscription as a single aes128gcm record.
 * `salt` and `senderKeys` exist only so tests can replay the RFC 8291 example.
 */
export async function encryptPayload(
  plaintext: Uint8Array,
  subscription: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>,
  fixed: { salt?: Uint8Array<ArrayBuffer>; senderKeys?: CryptoKeyPair } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const receiverPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  if (receiverPublic.length !== 65 || authSecret.length !== 16) throw new Error('Malformed subscription keys');
  if (plaintext.length + 17 > RECORD_SIZE) throw new Error('Notification payload is too large');

  const salt = fixed.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const sender = fixed.senderKeys ?? (await crypto.subtle.generateKey(P256, true, ['deriveBits']) as CryptoKeyPair);
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey('raw', sender.publicKey));
  const receiverKey = await crypto.subtle.importKey('raw', receiverPublic, P256, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: receiverKey }, sender.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concat(text.encode('WebPush: info\0'), receiverPublic, senderPublic), 32);
  const cek = await hkdf(salt, ikm, text.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, text.encode('Content-Encoding: nonce\0'), 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // 0x02 marks the last (and only) record.
  const record = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plaintext, new Uint8Array([2]))));

  const header = new Uint8Array(21 + senderPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = senderPublic.length;
  header.set(senderPublic, 21);
  return concat(header, record);
}

/** The VAPID Authorization header for one push service. */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
  const keys = await importKeyPair(vapid.publicKey, vapid.privateKey, 'ECDSA');
  const header = toBase64Url(text.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(text.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: vapid.subject,
  })));
  const unsigned = `${header}.${claims}`;
  // WebCrypto already returns the raw r||s signature that JWS (ES256) expects.
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, text.encode(unsigned)));
  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${vapid.publicKey}`;
}

export async function sendNotification(
  subscription: PushSubscriptionKeys,
  payload: string,
  options: SendOptions,
  send: typeof fetch = fetch,
): Promise<SendResult> {
  const endpoint = new URL(subscription.endpoint);
  if (endpoint.protocol !== 'https:') throw new Error('Push endpoints must use https');
  const headers: Record<string, string> = {
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(options.ttl ?? 12 * 60 * 60),
    Urgency: options.urgency ?? 'normal',
    Authorization: await vapidAuthorization(subscription.endpoint, options.vapid),
  };
  // A newer message with the same topic replaces one the phone has not picked up yet.
  if (options.topic) headers.Topic = options.topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const response = await send(endpoint, { method: 'POST', headers, body: await encryptPayload(text.encode(payload), subscription) });
  await response.body?.cancel();
  return { ok: response.ok, gone: response.status === 404 || response.status === 410, status: response.status };
}
