import type { PasscodeRecord, WillowDb } from './db'

const ITERATIONS = 310_000
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16))

export const isValidPasscode = (code: string) => /^\d{4,6}$/.test(code)

async function derive(code: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits'])
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)))
}

/** Only a salted hash is kept, never the passcode. */
export async function hashPasscode(code: string): Promise<PasscodeRecord> {
  if (!isValidPasscode(code)) throw new Error('Use 4 to 6 digits.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { salt: hex(salt), hash: await derive(code, salt, ITERATIONS), iterations: ITERATIONS }
}

export const checkPasscode = async (code: string, r: PasscodeRecord) =>
  (await derive(code, unhex(r.salt), r.iterations)) === r.hash

export type UnlockResult = { ok: true } | { ok: false; waitUntil: number }

/** After 5 wrong tries, each further try has to wait 30 seconds. */
export async function tryUnlock(d: WillowDb, code: string, now = Date.now()): Promise<UnlockResult> {
  const pass = await d.device.get('passcode')
  const tries = await d.device.get('attempts')
  const before = tries?.key === 'attempts' ? tries.value : { count: 0, waitUntil: 0 }
  if (before.waitUntil > now) return { ok: false, waitUntil: before.waitUntil }
  if (pass?.key === 'passcode' && (await checkPasscode(code, pass.value))) {
    await d.device.delete('attempts')
    return { ok: true }
  }
  const count = before.count + 1
  const waitUntil = count >= 5 ? now + 30_000 : 0
  await d.device.put({ key: 'attempts', value: { count, waitUntil } })
  return { ok: false, waitUntil }
}
