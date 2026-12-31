// Acting on several cards at once, against the real worker and migrations.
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
  const column = (name: string, id: string) => (db.prepare(`SELECT ${name} AS value FROM messages WHERE id = ?`).get(id) as { value: string | null }).value
  const bulk = (action: string, ids: unknown, token = 'one') => call('POST', '/api/messages/bulk', { action, ids }, token)
  return { db, add, call, list, column, bulk, removed }
}

test('delete moves the chosen cards to Trash and restore brings them all back', async () => {
  const { add, bulk, list } = setup()
  add('a'); add('b', 'u1', { saved_at: ago(1) }); add('c')
  assert.deepEqual((await bulk('delete', ['a', 'b'])).body.done.sort(), ['a', 'b'])
  assert.deepEqual(await list(), ['c'])
  assert.deepEqual((await list('?view=trash')).sort(), ['a', 'b'])
  assert.deepEqual((await bulk('restore', ['a', 'b'])).body.done.sort(), ['a', 'b'])
  assert.deepEqual((await list()).sort(), ['a', 'c'])
  assert.deepEqual(await list('?view=saved'), ['b'])
})

test('save, unsave and mark read apply to every chosen card', async () => {
  const { add, bulk, column } = setup()
  add('a'); add('b', 'u1', { saved_at: ago(3) })
  const before = column('saved_at', 'b')
  assert.equal((await bulk('save', ['a', 'b'])).body.done.length, 2)
  assert.ok(column('saved_at', 'a'))
  assert.equal(column('saved_at', 'b'), before, 'already saved keeps its date')
  await bulk('unsave', ['a', 'b'])
  assert.deepEqual([column('saved_at', 'a'), column('saved_at', 'b')], [null, null])
  await bulk('read', ['a', 'b'])
  assert.ok(column('read_at', 'a') && column('read_at', 'b'))
})

test('only your own cards are touched, and the answer says which', async () => {
  const { add, bulk, column } = setup()
  add('mine'); add('theirs', 'u2'); add('binned', 'u1', { deleted_at: ago(1), trashed_at: ago(1) })
  for (const action of ['delete', 'save', 'read']) assert.equal((await bulk(action, ['theirs', 'nope'])).body.done.length, 0)
  assert.deepEqual([column('deleted_at', 'theirs'), column('saved_at', 'theirs'), column('read_at', 'theirs')], [null, null, null])
  assert.deepEqual((await bulk('delete', ['mine', 'theirs', 'binned'])).body.done, ['mine'])
})

test('bad requests are refused and nothing is removed for good', async () => {
  const { add, bulk, call, removed, column } = setup()
  add('a', 'u1', { attachment_key: 'u1/a' })
  for (const [action, ids] of [['purge', ['a']], ['delete', 'a'], ['delete', []], ['delete', [1]], ['delete', Array.from({ length: 501 }, (_, i) => `x${i}`)]] as const)
    assert.equal((await bulk(action, ids)).status, 400)
  assert.equal((await call('POST', '/api/messages/bulk')).status, 400)
  assert.equal(column('deleted_at', 'a'), null)
  await bulk('delete', ['a'])
  assert.deepEqual(removed, [])
})
