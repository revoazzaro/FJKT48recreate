// server/utils/webpush.ts
export interface WebPushSubscription {
  endpoint: string
  expirationTime?: number | null
  keys: {
    p256dh: string
    auth: string
  }
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i)
  }
  return out
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0)
  const result = new Uint8Array(new ArrayBuffer(total))
  let offset = 0
  for (const arr of arrays) {
    result.set(arr, offset)
    offset += arr.length
  }
  return result
}

async function createVapidJwt(
  endpoint: string,
  subject: string,
  publicKeyB64: string,
  privateKeyB64: string
): Promise<string> {
  const origin = new URL(endpoint).origin
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600

  const pubBytes = base64UrlToUint8Array(publicKeyB64)
  const x = uint8ArrayToBase64Url(pubBytes.slice(1, 33))
  const y = uint8ArrayToBase64Url(pubBytes.slice(33, 65))

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d: privateKeyB64 },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )

  const enc = new TextEncoder()
  const header = uint8ArrayToBase64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const payload = uint8ArrayToBase64Url(enc.encode(JSON.stringify({ aud: origin, exp, sub: subject })))
  const unsignedToken = `${header}.${payload}`

  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, enc.encode(unsignedToken))
  )

  return `${unsignedToken}.${uint8ArrayToBase64Url(signature)}`
}

async function encryptPayload(
  subscription: WebPushSubscription,
  payloadText: string
): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder()
  const uaPublic = base64UrlToUint8Array(subscription.keys.p256dh)
  const authSecret = base64UrlToUint8Array(subscription.keys.auth)

  const localKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', localKeyPair.publicKey))

  const subscriberKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  )

  const sharedSecret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: subscriberKey },
    localKeyPair.privateKey,
    256
  )

  const sharedHkdf = await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, ['deriveBits'])
  const keyInfo = concatBytes(enc.encode('WebPush: info\0'), uaPublic, asPublic)
  const ikm = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: authSecret, info: keyInfo },
    sharedHkdf,
    256
  )

  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  const ikmHkdf = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])

  const cekBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('Content-Encoding: aes128gcm\0') },
    ikmHkdf,
    128
  )
  const nonceBits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('Content-Encoding: nonce\0') },
    ikmHkdf,
    96
  )

  const aesKey = await crypto.subtle.importKey('raw', cekBits, 'AES-GCM', false, ['encrypt'])
  const paddedPlaintext = concatBytes(enc.encode(payloadText), new Uint8Array([2]))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonceBits }, aesKey, paddedPlaintext)
  )

  const recordSize = new Uint8Array([0, 0, 16, 0]) // 4096 bytes
  const keyIdLen = new Uint8Array([asPublic.length]) // 65 bytes

  return concatBytes(salt, recordSize, keyIdLen, asPublic, ciphertext)
}

export async function sendWebPush(
  subscription: WebPushSubscription,
  payload: string,
  vapid: { subject: string; publicKey: string; privateKey: string }
) {
  const jwt = await createVapidJwt(
    subscription.endpoint,
    vapid.subject,
    vapid.publicKey,
    vapid.privateKey
  )
  const body = await encryptPayload(subscription, payload)

  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body,
  })

  if (!res.ok) {
    const err: any = new Error(`Push service error: ${res.status} ${res.statusText}`)
    err.statusCode = res.status
    throw err
  }
}