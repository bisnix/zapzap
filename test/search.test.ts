// Search reads what a card shows, page titles included. Real worker and migrations; the web is faked.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import app from '../src/worker.ts'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

function setup(pages: Record<string, string> = {}) {
  const asked: string[] = []
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input); asked.push(url)
    return url in pages ? new Response(`<title>${pages[url]}</title>`, { headers: { 'Content-Type': 'text/html' } }) : new Response('', { status: 404 })
  }) as typeof fetch
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  const stamp = '2026-01-01T00:00:00.000Z'
  db.prepare('INSERT INTO users (id, google_subject, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('u1', 'u1', 'u1@example.com', stamp, stamp)
  db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES ('s', 'u1', ?, datetime('now', '+1 day'), ?, ?)").run(createHash('sha256').update('one').digest('hex'), stamp, stamp)
  const add = (id: string, extra: Record<string, string | null> = {}) => {
    const row: Record<string, string | null> = { id, user_id: 'u1', type: 'text', text_content: id, created_at: stamp, ...extra }
    db.prepare(`INSERT INTO messages (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => '?')})`).run(...Object.values(row))
  }
  const link = (id: string, url: string, extra: Record<string, string | null> = {}) => add(id, { type: 'link', text_content: url, url, ...extra })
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
  const call = async (method: string, path: string, body?: unknown) => {
    const later: Promise<unknown>[] = []
    const ctx = { waitUntil(work: Promise<unknown>) { later.push(work) }, passThroughOnException() {} }
    const response = await app.request(path, { method, headers: { Authorization: 'Bearer one', 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }, { DB } as any, ctx as any)
    await Promise.all(later)
    return { status: response.status, body: await response.json().catch(() => null) as any }
  }
  const find = async (q: string, view = '') => (await call('GET', `/api/messages?q=${encodeURIComponent(q)}${view && `&view=${view}`}`)).body.messages.map((message: { id: string }) => message.id).sort()
  const title = (id: string) => (db.prepare('SELECT page_title FROM messages WHERE id = ?').get(id) as any).page_title
  return { db, add, link, call, find, title, asked }
}

test('a link is found by its page title, in the inbox, Saved and Trash', async () => {
  const { link, find } = setup()
  link('inbox', 'https://a.example', { page_title: 'Resep Kopi Susu' })
  link('kept', 'https://b.example', { page_title: 'Kopi Tubruk', saved_at: '2026-01-02' })
  link('binned', 'https://c.example', { page_title: 'Kopi Dingin', deleted_at: '2026-01-02', trashed_at: '2026-01-02' })
  assert.deepEqual(await find('kopi'), ['inbox', 'kept'])
  assert.deepEqual(await find('KOPI', 'saved'), ['kept'])
  assert.deepEqual(await find('kopi', 'trash'), ['binned'])
})

test('percent and underscore are ordinary characters, and a long phrase works', async () => {
  const { add, find } = setup()
  add('sale', { text_content: 'diskon 50% hari ini' }); add('plain', { text_content: 'diskon 500 ribu' }); add('file', { text_content: 'foto_kantor' }); add('other', { text_content: 'fotoXkantor' })
  assert.deepEqual(await find('50%'), ['sale'])
  assert.deepEqual(await find('foto_'), ['file'])
  const long = 'kalimat yang jauh lebih panjang daripada lima puluh huruf untuk dicari'
  add('long', { text_content: `ini ${long}` })
  assert.deepEqual(await find(long), ['long'])
})

test('a new link gets its title without the sender waiting on it', async () => {
  const { call, find, title } = setup({ 'https://a.example/': 'Halaman &amp; Judul' })
  const { status, body } = await call('POST', '/api/messages', { type: 'link', url: 'https://a.example/', text: 'https://a.example/' })
  assert.equal(status, 201)
  assert.equal(title(body.id), 'Halaman & Judul')
  assert.deepEqual(await find('judul'), [body.id])
})

test('changing the address drops the old title and reads the new one', async () => {
  const { link, call, title } = setup({ 'https://b.example/': 'Baru' })
  link('a', 'https://a.example/', { page_title: 'Lama' })
  await call('PATCH', '/api/messages/a', { text: 'https://a.example/' })
  assert.equal(title('a'), 'Lama', 'same address, same title')
  await call('PATCH', '/api/messages/a', { text: 'https://b.example/' })
  assert.equal(title('a'), 'Baru')
})

test('opening the list fills in older links a few at a time, and never retries a failure', async () => {
  const pages = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`https://p${i}.example/`, `Page ${i}`]))
  const { add, link, call, title, asked } = setup(pages)
  for (let i = 0; i < 6; i++) link(`p${i}`, `https://p${i}.example/`)
  link('broken', 'https://gone.example/')
  add('bare', { text_content: 'https://bare.example/' })
  add('words', { text_content: 'https://words.example/ lalu catatan' })
  add('note', { text_content: 'catatan biasa' })
  add('private', { type: 'link', url: 'http://127.0.0.1/', text_content: null })
  link('old', 'https://old.example/', { deleted_at: '2025-01-01' })
  await call('GET', '/api/messages')
  assert.equal(asked.length <= 5, true)
  for (let i = 0; i < 4; i++) await call('GET', '/api/messages')
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(i => title(`p${i}`)), ['Page 0', 'Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5'])
  assert.deepEqual([title('broken'), title('bare'), title('words'), title('note'), title('old')], ['', '', '', null, null])
  assert.equal(asked.filter(url => url.includes('gone.')).length, 1)
  assert.equal(asked.some(url => /127\.0\.0\.1|words\.|old\./.test(url)), false)
  const listed = (await call('GET', '/api/messages')).body.messages.find((message: { id: string }) => message.id === 'p0')
  assert.equal(listed.page_title, 'Page 0')
})
