const utf8 = new TextEncoder()
const bytes = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value))

async function encryptionKey(secret: string) {
  return crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
}
export async function seal(secret: string, owner: string, provider: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8.encode(owner + ':' + provider) },
    await encryptionKey(secret),
    utf8.encode(value),
  )
  return encode(iv) + '.' + encode(new Uint8Array(encrypted))
}
export async function unseal(secret: string, owner: string, provider: string, value: string) {
  const [iv, body] = value.split('.')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes(iv), additionalData: utf8.encode(owner + ':' + provider) },
    await encryptionKey(secret),
    bytes(body),
  )
  return new TextDecoder().decode(plain)
}
