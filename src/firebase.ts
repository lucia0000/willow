/** Talks to Lucia's own free Firebase project over HTTPS. Only what sync.ts hands over is ever sent. */
export interface Connection { apiKey: string; projectId: string }
export interface Account extends Connection { uid: string; email: string; refreshToken: string }
/** One synced thing. `u` is when it was last changed on a device, `s` when the database received it. */
export interface Cloud { id: string; d: string; u: number; s: string }
export interface Cursor { s: string; id: string }
type Fetch = typeof fetch
type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any

export type Trouble = 'offline' | 'signin' | 'refused' | 'limit' | 'busy' | 'other'
export class SyncError extends Error { constructor(public why: Trouble, message: string) { super(message) } }

/** Reads the settings Firebase shows, with or without the code around them. */
export function readConnection(text: string): Connection | null {
  const get = (k: string) => new RegExp(`["']?\\b${k}["']?\\s*:\\s*["'“”‘’]([\\w-]+)["'“”‘’]`).exec(text)?.[1]
  const apiKey = get('apiKey'), projectId = get('projectId')
  return apiKey && projectId ? { apiKey, projectId } : null
}
async function post(f: Fetch, url: string, body: string, headers: Record<string, string>): Promise<{ status: number; json: Json }> {
  let r: Response
  try { r = await f(url, { method: 'POST', headers, body, cache: 'no-store', referrerPolicy: 'no-referrer' }) } catch { throw new SyncError('offline', 'No connection.') }
  return { status: r.status, json: await r.json().catch(() => null) }
}
const JSON_TYPE = { 'Content-Type': 'application/json' }
export async function signIn(c: Connection, email: string, password: string, f: Fetch = fetch): Promise<Account> {
  const { status, json } = await post(f, `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(c.apiKey)}`, JSON.stringify({ email, password, returnSecureToken: true }), JSON_TYPE)
  if (status === 200 && json?.localId && json.refreshToken) return { ...c, uid: json.localId, email, refreshToken: json.refreshToken }
  const m = String(json?.error?.message ?? '')
  if (/INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING_PASSWORD/.test(m)) throw new SyncError('signin', 'That email and password do not match.')
  if (/TOO_MANY/.test(m)) throw new SyncError('busy', 'Too many tries. Wait a few minutes.')
  if (/API key/i.test(m)) throw new SyncError('other', 'Those connection settings do not work. Copy them from Firebase again.')
  throw new SyncError(status >= 500 ? 'busy' : 'other', 'Firebase did not accept that. Try again later.')
}

export class Cloudbase {
  private token = ''
  private until = 0
  constructor(private a: Account, private f: Fetch = fetch, private onToken: (refreshToken: string) => unknown = () => {}) {}
  private get root() { return `projects/${this.a.projectId}/databases/(default)/documents` }
  private get home() { return `${this.root}/users/${this.a.uid}` }
  private name(id: string) { return `${this.home}/things/${id}` }

  private async auth() {
    if (this.token && Date.now() < this.until) return this.token
    const { status, json } = await post(this.f, `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(this.a.apiKey)}`, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.a.refreshToken }).toString(), { 'Content-Type': 'application/x-www-form-urlencoded' })
    if (status !== 200 || !json?.id_token) throw status === 429 || status >= 500 ? new SyncError('busy', 'Firebase is busy.') : new SyncError('signin', 'Please sign in again.')
    this.token = json.id_token; this.until = Date.now() + (Number(json.expires_in) - 120) * 1000
    if (json.refresh_token && json.refresh_token !== this.a.refreshToken) { this.a = { ...this.a, refreshToken: json.refresh_token }; await this.onToken(json.refresh_token) }
    return this.token
  }
  private async call(path: string, body: unknown, again = true): Promise<Json> {
    const { status, json } = await post(this.f, `https://firestore.googleapis.com/v1/${path}`, JSON.stringify(body), { ...JSON_TYPE, Authorization: `Bearer ${await this.auth()}` })
    if (status === 200) return json
    const e = (Array.isArray(json) ? json[0] : json)?.error, why = String(e?.status ?? '')
    if (status === 401 && again) { this.token = ''; return this.call(path, body, false) }
    if (status === 401) throw new SyncError('signin', 'Please sign in again.')
    if (status === 403) throw new SyncError('refused', 'The database did not let this account in.')
    if (status === 429) throw new SyncError('limit', "Today's free limit is used up.")
    if (status >= 500 || ['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(why)) throw new SyncError('busy', 'Something changed at the same moment.')
    throw new SyncError('other', String(e?.message ?? 'Unknown answer from Firebase.'))
  }
  private read(doc: Json): Cloud {
    return { id: doc.name.slice(this.name('').length), d: doc.fields?.d?.stringValue ?? '', u: Number(doc.fields?.u?.integerValue ?? 0), s: doc.fields?.s?.timestampValue ?? '' }
  }
  /** Everything the database received after the cursor, oldest first, one page at a time. */
  async since(c: Cursor | null, limit = 300): Promise<Cloud[]> {
    const rows: Json[] = await this.call(`${this.home}:runQuery`, { structuredQuery: {
      from: [{ collectionId: 'things' }], orderBy: [{ field: { fieldPath: 's' } }, { field: { fieldPath: '__name__' } }], limit,
      ...(c && { startAt: { values: [{ timestampValue: c.s }, { referenceValue: this.name(c.id) }], before: false } }),
    } })
    return rows.filter((r) => r.document).map((r) => this.read(r.document))
  }
  /** Writes these unless the database already has something as new. Returns the ones it refused, with the newer copy. */
  async push(list: Omit<Cloud, 's'>[]): Promise<Cloud[]> {
    const found: Json[] = await this.call(`${this.root}:batchGet`, { documents: list.map((x) => this.name(x.id)) })
    const there = new Map<string, { c: Cloud; at: string }>()
    for (const r of found) if (r.found) { const c = this.read(r.found); there.set(c.id, { c, at: r.found.updateTime }) }
    const newer = list.flatMap((x) => { const t = there.get(x.id); return t && t.c.u >= x.u ? [t.c] : [] }), stop = new Set(newer.map((c) => c.id))
    const writes = list.filter((x) => !stop.has(x.id)).map((x) => ({
      update: { name: this.name(x.id), fields: { d: { stringValue: x.d }, u: { integerValue: String(x.u) } } },
      updateTransforms: [{ fieldPath: 's', setToServerValue: 'REQUEST_TIME' }],
      // If another device wrote in between, the whole batch is refused and tried again.
      currentDocument: there.has(x.id) ? { updateTime: there.get(x.id)!.at } : { exists: false },
    }))
    if (writes.length) await this.call(`${this.root}:commit`, { writes })
    return newer
  }
}
