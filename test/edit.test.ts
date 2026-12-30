// Runs the real worker against an in-memory SQLite built from the real migrations.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import app from '../src/worker.ts'

function setup() {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  const stamp = '2026-01-01T00:00:00.000Z'
  for (const [user, token] of [['u1', 'one'], ['u2', 'two']]) {
    db.prepare('INSERT INTO users (id, google_subject, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(user, user, `${user}@example.com`, stamp, stamp)
    db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, datetime('now', '+1 day'), ?, ?)").run(user, user, createHash('sha256').update(token).digest('hex'), stamp, stamp)
  }
  const add = db.prepare("INSERT INTO messages (id, user_id, type, text_content, url, created_at, deleted_at) VALUES (?, 'u1', ?, ?, ?, ?, ?)")
  add.run('note', 'text', 'old', null, stamp, null)
  add.run('link', 'link', 'Page title', 'https://a.example', stamp, null)
  add.run('image', 'image', null, null, stamp, null)
  add.run('gone', 'text', 'deleted', null, stamp, stamp)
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
  const edit = async (id: string, body: unknown, token = 'one') => (await app.request(`/api/messages/${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }, { DB } as any)).status
  const row = (id: string) => ({ ...db.prepare('SELECT type, text_content, url FROM messages WHERE id = ?').get(id) })
  return { edit, row }
}

test('a note can be rewritten', async () => {
  const { edit, row } = setup()
  assert.equal(await edit('note', { text: '  new text \n' }), 200)
  assert.equal(row('note').text_content, 'new text')
})

test('a note on a link keeps its address, and can be cleared', async () => {
  const { edit, row } = setup()
  assert.equal(await edit('link', { text: 'Page title\nread on the train' }), 200)
  assert.equal(row('link').url, 'https://a.example')
  assert.equal(await edit('link', { text: '' }), 200)
  assert.deepEqual(row('link'), { type: 'link', text_content: null, url: 'https://a.example' })
})

test('replacing a link with another address updates it', async () => {
  const { edit, row } = setup()
  assert.equal(await edit('link', { text: 'https://b.example/x' }), 200)
  assert.equal(row('link').url, 'https://b.example/x')
})

test('an image can get a note later', async () => {
  const { edit, row } = setup()
  assert.equal(await edit('image', { text: 'floor plan' }), 200)
  assert.equal(row('image').text_content, 'floor plan')
})

test('bad edits are refused and change nothing', async () => {
  const { edit, row } = setup()
  assert.equal(await edit('note', { text: '   ' }), 400)
  assert.equal(await edit('note', { text: 'x'.repeat(10_001) }), 413)
  assert.equal(await edit('note', { text: 5 }), 400)
  assert.equal(await edit('note', 'not json'), 400)
  assert.equal(await edit('gone', { text: 'back' }), 404)
  assert.equal(await edit('note', { text: 'theirs' }, 'two'), 404)
  assert.equal(await edit('note', { text: 'anon' }, 'nobody'), 401)
  assert.equal(row('note').text_content, 'old')
  assert.equal(row('gone').text_content, 'deleted')
})
