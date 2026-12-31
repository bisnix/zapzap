// Tags, against the real worker and migrations.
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
  const tag = (ids: string[], add: string[] = [], remove: string[] = [], token = 'one') => call('POST', '/api/messages/tags', { ids, add, remove }, token)
  const tags = async (token = 'one') => (await call('GET', '/api/tags', undefined, token)).body.tags as Array<{ id: string; name: string; count: number }>
  const idOf = async (name: string) => (await tags()).find(item => item.name === name)!.id
  const rows = async (query = '') => (await call('GET', `/api/messages${query}`)).body.messages as Array<{ id: string; tags: Array<{ name: string }> }>
  return { db, add, call, list, tag, tags, idOf, rows, removed }
}

test('a card can carry several tags, and the list shows them', async () => {
  const { add, tag, tags, rows } = setup()
  add('a'); add('b')
  assert.equal((await tag(['a', 'b'], ['Kerja'])).status, 200)
  await tag(['a'], ['resep'])
  const listed = await rows()
  assert.deepEqual(listed.find(card => card.id === 'a')!.tags.map(item => item.name), ['Kerja', 'resep'])
  assert.deepEqual(listed.find(card => card.id === 'b')!.tags.map(item => item.name), ['Kerja'])
  assert.deepEqual((await tags()).map(item => [item.name, item.count]), [['Kerja', 2], ['resep', 1]])
})

test('names ignore capitals, spaces and a leading #', async () => {
  const { add, tag, tags } = setup()
  add('a')
  await tag(['a'], ['  #Éropa   Trip '])
  await tag(['a'], ['éropa trip', 'ÉROPA TRIP'])
  assert.deepEqual((await tags()).map(item => [item.name, item.count]), [['Éropa Trip', 1]])
  for (const bad of ['', '  ', '#', 'x'.repeat(41)]) assert.equal((await tag(['a'], [bad])).status, 400)
})

test('a tag opens like a folder: inbox and Saved cards, not Trash', async () => {
  const { add, tag, idOf, list, call } = setup()
  add('a'); add('b', 'u1', { saved_at: ago(1) }); add('c'); add('other')
  await tag(['a', 'b', 'c'], ['kerja'])
  await call('DELETE', '/api/messages/c')
  const id = await idOf('kerja')
  assert.deepEqual((await list(`?tag=${id}`)).sort(), ['a', 'b'])
  assert.deepEqual(await list(`?tag=${id}&q=b`), ['b'])
  assert.deepEqual((await list()).sort(), ['a', 'other'], 'tagging does not move cards out of the inbox')
})

test('search finds tag names', async () => {
  const { add, tag, list } = setup()
  add('a'); add('b')
  await tag(['a'], ['Liburan'])
  assert.deepEqual(await list('?q=libur'), ['a'])
  assert.deepEqual(await list('?q=%23liburan'), ['a'])
})

test('removing, renaming and deleting tags never removes a card', async () => {
  const { add, tag, tags, idOf, list, call } = setup()
  add('a'); add('b')
  await tag(['a', 'b'], ['lama', 'satu'])
  await tag(['a'], [], [await idOf('satu')])
  assert.equal((await tags()).find(item => item.name === 'satu')!.count, 1)
  const old = await idOf('lama')
  assert.equal((await call('PATCH', `/api/tags/${old}`, { name: 'Baru' })).status, 200)
  assert.equal((await call('PATCH', `/api/tags/${old}`, { name: 'BARU' })).status, 200, 'changing only the capitals')
  assert.equal((await call('PATCH', `/api/tags/${old}`, { name: 'Satu' })).status, 409)
  await call('DELETE', `/api/tags/${old}`)
  assert.deepEqual((await tags()).map(item => item.name), ['satu'])
  assert.deepEqual((await list()).sort(), ['a', 'b'])
})

test('tags belong to one account', async () => {
  const { add, tag, tags, idOf, list, call, db } = setup()
  add('mine'); add('theirs', 'u2')
  await tag(['mine'], ['rahasia'])
  const id = await idOf('rahasia')
  assert.deepEqual((await tag(['theirs', 'mine'], ['x'], [], 'two')).body.done, ['theirs'])
  assert.deepEqual((await tags('two')).map(item => [item.name, item.count]), [['x', 1]])
  await tag(['mine'], [], [id], 'two')
  await call('PATCH', `/api/tags/${id}`, { name: 'curian' }, 'two')
  await call('DELETE', `/api/tags/${id}`, undefined, 'two')
  assert.deepEqual(await list(`?tag=${id}`, 'two'), [])
  assert.deepEqual((await tags()).map(item => [item.name, item.count]), [['rahasia', 1]])
  assert.equal((db.prepare('SELECT COUNT(*) n FROM message_tags').get() as { n: number }).n, 2)
})

test('emptying Trash takes a card\'s tags with it', async () => {
  const { add, tag, tags, call, db } = setup()
  db.exec('PRAGMA foreign_keys = ON')
  add('a'); await tag(['a'], ['kerja'])
  await call('DELETE', '/api/messages/a'); await call('DELETE', '/api/trash')
  assert.deepEqual((await tags()).map(item => item.count), [0])
  assert.equal((db.prepare('SELECT COUNT(*) n FROM message_tags').get() as { n: number }).n, 0)
})
