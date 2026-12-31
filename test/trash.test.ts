// Saved and Trash, against the real worker and migrations. R2 is a record of what was asked to be removed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import app from '../src/worker.ts'

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()

function setup() {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  const stamp = '2026-01-01T00:00:00.000Z'
  for (const [user, token] of [['u1', 'one'], ['u2', 'two']]) {
    db.prepare('INSERT INTO users (id, google_subject, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(user, user, `${user}@example.com`, stamp, stamp)
    db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, datetime('now', '+1 day'), ?, ?)").run(user, user, createHash('sha256').update(token).digest('hex'), stamp, stamp)
  }
  const add = (id: string, user = 'u1', extra: Record<string, string | null> = {}) => {
    const row: Record<string, string | null> = { id, user_id: user, type: 'text', text_content: id, created_at: stamp, ...extra }
    db.prepare(`INSERT INTO messages (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => '?')})`).run(...Object.values(row))
  }
  const DB = { prepare(sql: string) {
    let values: any[] = []
    const statement = {
      bind(...next: any[]) { values = next; return statement },
      async first() { return db.prepare(sql).get(...values) ?? null },
      async all() { return { results: db.prepare(sql).all(...values) } },
      async run() { return { meta: { changes: Number(db.prepare(sql).run(...values).changes) } } },
    }
    return statement
  } }
  const removed: string[] = []
  const env = { DB, BUCKET: { async delete(keys: string | string[]) { removed.push(...[keys].flat()) } } } as any
  const call = async (method: string, path: string, body?: unknown, token = 'one') => {
    const response = await app.request(path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }, env)
    return { status: response.status, body: response.status === 200 ? await response.json() as any : null }
  }
  const list = async (query = '', token = 'one') => (await call('GET', `/api/messages${query}`, undefined, token)).body.messages.map((message: { id: string }) => message.id)
  const image = (id: string, user = 'u1') => {
    add(id, user, { type: 'image', attachment_key: `${user}/${id}`, thumbnail_key: `${user}/${id}-small` })
    db.prepare("INSERT INTO message_attachments (id, message_id, attachment_key, content_type, created_at) VALUES (?, ?, ?, 'image/png', ?)").run(`a-${id}`, id, `${user}/${id}-extra`, stamp)
  }
  const exists = (id: string) => Boolean(db.prepare('SELECT 1 FROM messages WHERE id = ?').get(id))
  const run = () => (app as any).scheduled({}, env)
  return { db, add, image, call, list, exists, removed, run }
}

test('a saved card leaves the inbox for Saved, and unsaving brings it back', async () => {
  const { add, call, list } = setup()
  add('a'); add('b')
  assert.equal((await call('PATCH', '/api/messages/a/saved', { saved: true })).status, 200)
  assert.deepEqual(await list('?view=saved'), ['a'])
  assert.deepEqual(await list(), ['b'])
  assert.equal((await call('PATCH', '/api/messages/a/saved', { saved: 'yes' })).status, 400)
  assert.equal((await call('PATCH', '/api/messages/a/saved', { saved: false }, 'two')).status, 404)
  assert.equal((await call('PATCH', '/api/messages/a/saved', { saved: false })).status, 200)
  assert.deepEqual(await list('?view=saved'), [])
  assert.deepEqual((await list()).sort(), ['a', 'b'])
})

test('search from the inbox still finds saved cards, but not trashed ones', async () => {
  const { add, call, list } = setup()
  add('kopi-saved'); add('kopi-new'); add('kopi-gone')
  await call('PATCH', '/api/messages/kopi-saved/saved', { saved: true })
  await call('DELETE', '/api/messages/kopi-gone')
  assert.deepEqual((await list('?q=kopi')).sort(), ['kopi-new', 'kopi-saved'])
  assert.deepEqual(await list('?view=saved&q=kopi'), ['kopi-saved'])
  assert.deepEqual(await list(), ['kopi-new'])
})

test('saved cards do not use up places in an inbox page', async () => {
  const { add, call } = setup()
  add('a', 'u1', { created_at: ago(1) }); add('b', 'u1', { created_at: ago(2), saved_at: ago(0) }); add('c', 'u1', { created_at: ago(3) })
  const page = (await call('GET', '/api/messages?limit=2')).body
  assert.deepEqual(page.messages.map((message: { id: string }) => message.id), ['a', 'c'])
  assert.equal(page.more, false)
})

test('deleting moves a card to Trash and keeps its files; restoring brings it back', async () => {
  const { db, image, call, list, removed } = setup()
  image('pic')
  await call('PATCH', '/api/messages/pic/saved', { saved: true })
  assert.equal((await call('DELETE', '/api/messages/pic')).status, 204)
  assert.deepEqual(removed, [])
  assert.deepEqual(await list(), [])
  assert.deepEqual(await list('?view=saved'), [])
  assert.deepEqual(await list('?view=trash'), ['pic'])
  assert.deepEqual(await list('?view=trash', 'two'), [])
  db.prepare('UPDATE messages SET trashed_at = ?').run(ago(3))
  const first = db.prepare('SELECT trashed_at FROM messages').get()
  await call('DELETE', '/api/messages/pic')
  assert.deepEqual(db.prepare('SELECT trashed_at FROM messages').get(), first, 'deleting again must not restart the 30 days')
  assert.equal((await call('POST', '/api/messages/pic/restore', undefined, 'two')).status, 404)
  assert.equal((await call('POST', '/api/messages/pic/restore')).status, 200)
  assert.equal((await call('POST', '/api/messages/pic/restore')).status, 404)
  assert.deepEqual(await list('?view=saved'), ['pic'])
  assert.deepEqual(await list(), [])
  assert.deepEqual(await list('?view=trash'), [])
})

test('emptying Trash removes only your trashed cards and their files', async () => {
  const { add, image, call, exists, removed } = setup()
  image('pic'); image('keep'); image('theirs', 'u2')
  add('old', 'u1', { deleted_at: ago(90) })  // deleted before Trash existed
  await call('DELETE', '/api/messages/pic')
  await call('DELETE', '/api/messages/theirs', undefined, 'two')
  assert.equal((await call('DELETE', '/api/trash')).status, 204)
  assert.deepEqual(removed.sort(), ['u1/pic', 'u1/pic-extra', 'u1/pic-small'])
  assert.deepEqual(['pic', 'keep', 'theirs', 'old'].map(exists), [false, true, true, true])
})

test('the daily clean-up removes cards after 30 days in Trash, and nothing else', async () => {
  const { add, image, exists, removed, run } = setup()
  image('pic')
  add('fresh', 'u1', { deleted_at: ago(29), trashed_at: ago(29) })
  add('due', 'u2', { deleted_at: ago(31), trashed_at: ago(31) })
  add('old', 'u1', { deleted_at: ago(400) })
  await run()
  assert.deepEqual(['pic', 'fresh', 'due', 'old'].map(exists), [true, true, false, true])
  assert.deepEqual(removed, [])
})

test('Trash lists the latest deletion first and pages by it', async () => {
  const { add, call, list } = setup()
  add('older', 'u1', { created_at: ago(1), deleted_at: ago(5), trashed_at: ago(5) })
  add('newer', 'u1', { created_at: ago(9), deleted_at: ago(2), trashed_at: ago(2) })
  assert.deepEqual(await list('?view=trash'), ['newer', 'older'])
  const first = (await call('GET', '/api/messages?view=trash&limit=1')).body
  assert.equal(first.more, true)
  assert.deepEqual(await list(`?view=trash&before=${encodeURIComponent(first.messages[0].trashed_at)}&beforeId=newer`), ['older'])
})
