import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import app from '../src/worker.ts'
import { createDeleter, loadPages } from '../src/client/lib.ts'

function setup() {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  const stamp = '2026-01-01T00:00:00.000Z'
  db.prepare('INSERT INTO users (id, google_subject, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('u1', 'u1', 'u1@example.com', stamp, stamp)
  db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES ('s', 'u1', ?, datetime('now', '+1 day'), ?, ?)").run(createHash('sha256').update('one').digest('hex'), stamp, stamp)
  const DB = {
    prepare(sql: string) {
      let values: any[] = []
      const statement = {
        bind(...next: any[]) { values = next; return statement },
        async first() { return db.prepare(sql).get(...values) ?? null },
        async all() { return { results: db.prepare(sql).all(...values) } },
        async run() { return { meta: { changes: Number(db.prepare(sql).run(...values).changes) } } },
      }
      return statement
    },
    async batch(statements: any[]) { for (const statement of statements) await statement.run() },
  }
  const files: string[] = []
  const env = { DB, BUCKET: { async put(key: string) { files.push(key) } } } as any
  const context = { waitUntil() {}, passThroughOnException() {} } as any
  const request = (path: string, init: RequestInit = {}) => app.request(path, { ...init, headers: { Cookie: 'zap_session=one' } }, env, context)
  return { db, files, request }
}

const photo = (name: string, type = 'image/png') => new File([new Uint8Array([1, 2, 3])], name, { type })
function shareForm(...uploads: File[]) {
  const form = new FormData()
  for (const file of uploads) form.append('files', file)
  return { method: 'POST', body: form }
}

test('sharing several photos keeps all of them on one card', async () => {
  const { db, files, request } = setup()
  const response = await request('/share-target/', shareForm(photo('a.png'), photo('b.png'), photo('c.png')))
  assert.equal(response.status, 303)
  assert.equal(files.length, 3)
  const messages = db.prepare('SELECT type, attachment_key FROM messages').all() as any[]
  assert.equal(messages.length, 1)
  assert.equal(messages[0].type, 'image')
  assert.equal(messages[0].attachment_key, files[0])
  const kept = db.prepare('SELECT attachment_key FROM message_attachments ORDER BY sort_order').all() as any[]
  assert.deepEqual(kept.map(row => row.attachment_key), files)
})

test('a share that cannot be kept whole is refused and stores nothing', async () => {
  for (const uploads of [Array.from({ length: 11 }, (_, i) => photo(`${i}.png`)), [photo('a.png'), photo('b.pdf', 'application/pdf')]]) {
    const { db, files, request } = setup()
    assert.equal((await request('/share-target/', shareForm(...uploads))).status, 400)
    assert.equal(files.length, 0)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get()!.n, 0)
  }
})

test('messages past the first 50 are reachable, each exactly once', async () => {
  const { db, request } = setup()
  const add = db.prepare("INSERT INTO messages (id, user_id, type, text_content, created_at) VALUES (?, 'u1', 'text', 'x', ?)")
  // Pairs share a timestamp, including the pair that straddles the page boundary.
  for (let i = 0; i < 121; i++) add.run(`m${String(i).padStart(3, '0')}`, new Date(Date.UTC(2026, 0, 1, 0, Math.floor((i + 1) / 2))).toISOString())
  const fetchPage = async (before?: { created_at: string; id: string }) => {
    const query = before ? `?before=${encodeURIComponent(before.created_at)}&beforeId=${before.id}` : ''
    return (await request(`/api/messages${query}`)).json() as Promise<{ messages: Array<{ id: string; created_at: string }>; more: boolean }>
  }
  const one = await loadPages(fetchPage, 1)
  assert.equal(one.messages.length, 50)
  assert.equal(one.more, true)
  const all = await loadPages(fetchPage, 3)
  assert.equal(all.messages.length, 121)
  assert.equal(new Set(all.messages.map(message => message.id)).size, 121)
  assert.equal(all.more, false)
})

test('both of two quick deletes can still be undone, newest first', async () => {
  const sent: string[] = []
  const deleter = createDeleter(async id => { sent.push(id) }, 40)
  deleter.remove('first')
  await new Promise(resolve => setTimeout(resolve, 25))
  deleter.remove('second')
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.deepEqual(sent, [], 'the first delete waits as long as the Undo button is shown')
  assert.equal(deleter.undo(), 'second')
  assert.equal(deleter.undo(), 'first')
  assert.equal(deleter.undo(), undefined)
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.deepEqual(sent, [])
})

async function background(fetchImpl: () => Promise<unknown>) {
  const badges: string[] = []
  let click: (info: unknown, tab: unknown) => Promise<void> = async () => {}
  const event = { addListener() {} }
  ;(globalThis as any).chrome = {
    contextMenus: { removeAll: async () => {}, create() {}, onClicked: { addListener(fn: any) { click = fn } } },
    runtime: { onInstalled: event, onStartup: event, openOptionsPage() {} },
    storage: { local: { get: async () => ({ token: 'test-token' }) } },
    action: { setBadgeText: ({ text }: { text: string }) => badges.push(text), setBadgeBackgroundColor() {}, setTitle() {} },
    commands: { onCommand: event },
    tabs: { query: async () => [] },
  }
  const realFetch = globalThis.fetch
  globalThis.fetch = fetchImpl as any
  const timer = globalThis.setTimeout
  globalThis.setTimeout = ((fn: () => void) => { queueMicrotask(() => {}); return 0 }) as any
  try {
    await import(`../extension/background.js?run=${Math.random()}`)
    await click({ selectionText: 'hello' }, {})
  } finally { globalThis.fetch = realFetch; globalThis.setTimeout = timer; delete (globalThis as any).chrome }
  return badges
}

test('right-click send shows whether it worked', async () => {
  assert.deepEqual(await background(async () => ({ ok: true })), ['✓'])
  assert.deepEqual(await background(async () => ({ ok: false, status: 401 })), ['!'])
  assert.deepEqual(await background(async () => { throw new Error('offline') }), ['!'])
})

// Without this, the static asset layer answers the POST with 405 and the Worker never sees the share.
test('every Worker route that is not a page reaches the Worker', () => {
  const config = readFileSync('wrangler.jsonc', 'utf8')
  const first = JSON.parse(config).assets.run_worker_first as string[]
  const action = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')).share_target.action
  assert.ok(first.includes(action), `${action} is missing from run_worker_first`)
})
