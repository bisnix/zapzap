import { Hono } from 'hono'
import { sendPushNotification } from '@mmmike/web-push/send'
import { fetchPreview, fetchPreviewImage } from './preview.ts'
import { backfillTitles, fillTitle, linkOf } from './titles.ts'
import { tagKey, tagName } from './tag-name.ts'

type Env = {
  Bindings: {
    DB: D1Database
    BUCKET: R2Bucket
    ASSETS: Fetcher
    GOOGLE_CLIENT_ID: string
    GOOGLE_CLIENT_SECRET: string
    GOOGLE_REDIRECT_URI: string
    ALLOWED_EMAIL: string
    APP_ORIGIN: string
    VAPID_PUBLIC_KEY: string
    VAPID_PRIVATE_KEY: string
    VAPID_SUBJECT: string
  }
  Variables: {
    user: User
    device: Device | null
  }
}

type User = { id: string; email: string; google_subject: string }
type Device = { id: string; user_id: string; name: string; type: string }

const app = new Hono<Env>()
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_BULK = 500
const MAX_TAGS_AT_ONCE = 20
const MAX_ATTACHMENTS = 10
const MAX_TOTAL_IMAGE_BYTES = 50 * 1024 * 1024
const MAX_TEXT_LENGTH = 10_000
const MAX_URL_LENGTH = 2_048
const TRASH_DAYS = 30

app.use('*', async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  // Link previews set their own caching, so a card does not refetch the site on every visit.
  if ((c.req.path.startsWith('/api/') && !c.req.path.startsWith('/api/preview/')) || c.req.path.startsWith('/auth/')) c.header('Cache-Control', 'no-store')
})

/** Work that must not delay the response. Outside a real request (some tests) there is no context: skip it. */
function later(c: { executionCtx: { waitUntil(work: Promise<unknown>): void } }, work: () => Promise<unknown>) {
  let context
  try { context = c.executionCtx } catch { return }
  context.waitUntil(work().catch(() => {}))
}
function now() { return new Date().toISOString() }
function cookieValue(request: Request, name: string) {
  return request.headers.get('Cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`))?.slice(name.length + 1)
}
function cookie(name: string, value: string, maxAge: number, extra = '') {
  return `${name}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax${extra}`
}
async function digest(value: string) {
  const bytes = new TextEncoder().encode(value)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('')
}
function id() { return crypto.randomUUID() }
function randomCode() { return String(Math.floor(100000 + Math.random() * 900000)) }

async function auth(request: Request, env: Env['Bindings']) {
  const raw = cookieValue(request, 'zap_session') || request.headers.get('Authorization')?.replace('Bearer ', '')
  if (!raw) return null
  const tokenHash = await digest(raw)
  const result = await env.DB.prepare(
    `SELECT u.id, u.email, u.google_subject FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
  ).bind(tokenHash).first<User>()
  if (!result) return null
  await env.DB.prepare(`UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?`).bind(now(), tokenHash).run()
  return result
}

async function deviceFromRequest(request: Request, env: Env['Bindings'], userId?: string) {
  const raw = request.headers.get('X-Device-Token')
  if (!raw) return null
  const device = await env.DB.prepare(
    `SELECT id, user_id, name, type FROM devices WHERE token_hash = ? AND revoked_at IS NULL`
  ).bind(await digest(raw)).first<Device>()
  if (device && (!userId || device.user_id === userId)) {
    await env.DB.prepare(`UPDATE devices SET last_seen_at = ? WHERE id = ?`).bind(now(), device.id).run()
    return device
  }
  return null
}

async function notifyUser(env: Env['Bindings'], userId: string, message: { id: string; type: string; text?: string | null; url?: string | null }) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return
  const rows = await env.DB.prepare(`SELECT endpoint, subscription_json FROM push_subscriptions WHERE user_id = ?`).bind(userId).all()
  await Promise.all((rows.results as unknown as Array<{ endpoint: string; subscription_json: string }>).map(async row => {
    try {
      const delivered = await sendPushNotification(JSON.parse(row.subscription_json), {
        title: 'Zapzap',
        body: message.type === 'link' ? (message.url || 'Link baru') : message.text || 'Gambar baru',
        url: '/',
        tag: `message-${message.id}`,
      }, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }, { ttl: 86400 })
      if (!delivered) await env.DB.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).bind(row.endpoint).run()
    } catch (error) {
      if (error && typeof error === 'object' && 'statusCode' in error && ((error as { statusCode: number }).statusCode === 404 || (error as { statusCode: number }).statusCode === 410)) {
        await env.DB.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).bind(row.endpoint).run()
      }
    }
  }))
}

app.get('/auth/google', (c) => {
  const state = id()
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', c.env.GOOGLE_CLIENT_ID)
  url.searchParams.set('redirect_uri', c.env.GOOGLE_REDIRECT_URI)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('state', state)
  return new Response(null, { status: 302, headers: { Location: url.toString(), 'Set-Cookie': cookie('zap_oauth_state', state, 600) } })
})

app.get('/auth/google/callback', async (c) => {
  const state = c.req.query('state')
  const code = c.req.query('code')
  if (!state || state !== cookieValue(c.req.raw, 'zap_oauth_state') || !code) return c.text('OAuth state invalid.', 400)
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: c.env.GOOGLE_CLIENT_ID, client_secret: c.env.GOOGLE_CLIENT_SECRET, redirect_uri: c.env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' }),
  })
  if (!tokenResponse.ok) return c.text('Google OAuth token exchange failed.', 502)
  const tokens = await tokenResponse.json() as { access_token?: string }
  const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` } })
  if (!profileResponse.ok) return c.text('Google profile lookup failed.', 502)
  const profile = await profileResponse.json() as { sub: string; email: string; email_verified?: boolean }
  if (!profile.email_verified || profile.email !== c.env.ALLOWED_EMAIL) return c.text('Akun Google ini belum diizinkan.', 403)
  const timestamp = now()
  let user = await c.env.DB.prepare(`SELECT id, email, google_subject FROM users WHERE google_subject = ?`).bind(profile.sub).first<User>()
  if (!user) {
    user = { id: id(), email: profile.email, google_subject: profile.sub }
    await c.env.DB.prepare(`INSERT INTO users (id, google_subject, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(user.id, user.google_subject, user.email, timestamp, timestamp).run()
  }
  const rawSession = id() + id()
  await c.env.DB.prepare(`INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, datetime('now', '+30 days'), ?, ?)`)
    .bind(id(), user.id, await digest(rawSession), timestamp, timestamp).run()
  const headers = new Headers({ Location: c.env.APP_ORIGIN || new URL(c.req.url).origin })
  headers.append('Set-Cookie', cookie('zap_session', rawSession, 60 * 60 * 24 * 30))
  headers.append('Set-Cookie', cookie('zap_oauth_state', '', 0))
  return new Response(null, { status: 302, headers })
})

app.post('/share-target/', async (c) => {
  const user = await auth(c.req.raw, c.env)
  if (!user) return Response.redirect(`${c.env.APP_ORIGIN || new URL(c.req.url).origin}/?share=login`, 303)
  const form = await c.req.formData()
  const text = String(form.get('text') || form.get('title') || '').trim()
  const url = String(form.get('url') || '').trim()
  const uploaded = (form.getAll('files') as unknown[]).filter((file): file is File => file instanceof File && file.size > 0)
  // Refuse the whole share rather than keep part of it without saying so.
  if (uploaded.length > MAX_ATTACHMENTS || uploaded.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_IMAGE_BYTES) return c.text('Maksimal 10 gambar dan total 50 MB sekali share.', 400)
  if (uploaded.some(file => file.size > MAX_IMAGE_BYTES || !file.type.startsWith('image/'))) return c.text('Gambar harus berformat image dan maksimal 20 MB.', 400)
  const attachments: Array<{ key: string; type: string }> = []
  for (const file of uploaded) {
    const key = `${user.id}/${id()}`
    await c.env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } })
    attachments.push({ key, type: file.type })
  }
  const type = attachments.length ? 'image' : url ? 'link' : 'text'
  const messageId = id()
  await c.env.DB.prepare(`INSERT INTO messages (id, user_id, type, text_content, url, attachment_key, thumbnail_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(messageId, user.id, type, text || null, url || null, attachments[0]?.key || null, null, now()).run()
  if (attachments.length) await c.env.DB.batch(attachments.map((attachment, index) => c.env.DB.prepare(`INSERT INTO message_attachments (id, message_id, attachment_key, thumbnail_key, content_type, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(id(), messageId, attachment.key, null, attachment.type, index, now())))
  const targets = await c.env.DB.prepare(`SELECT id FROM devices WHERE user_id = ? AND revoked_at IS NULL`).bind(user.id).all()
  const targetIds = targets.results as unknown as Array<{ id: string }>
  if (targetIds.length) await c.env.DB.batch(targetIds.map(target => c.env.DB.prepare(`INSERT INTO message_recipients (message_id, device_id) VALUES (?, ?)`).bind(messageId, target.id)))
  c.executionCtx.waitUntil(notifyUser(c.env, user.id, { id: messageId, type, text, url }))
  later(c, () => fillTitle(c.env.DB, messageId))
  return Response.redirect(`${c.env.APP_ORIGIN || new URL(c.req.url).origin}/?shared=1`, 303)
})

app.post('/auth/logout', async (c) => {
  const raw = cookieValue(c.req.raw, 'zap_session')
  if (raw) await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await digest(raw)).run()
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie('zap_session', '', 0) } })
})

app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/devices/pair/claim') return next()
  let user = await auth(c.req.raw, c.env)
  let device = null
  if (!user) {
    device = await deviceFromRequest(c.req.raw, c.env)
    if (device) user = await c.env.DB.prepare(`SELECT id, email, google_subject FROM users WHERE id = ?`).bind(device.user_id).first<User>()
  } else {
    device = await deviceFromRequest(c.req.raw, c.env, user.id)
  }
  if (!user) return c.json({ error: 'unauthorized' }, 401)
  c.set('user', user)
  c.set('device', device)
  await next()
})

app.get('/api/me', (c) => c.json({ user: c.var.user }))

app.get('/api/push/public-key', (c) => c.json({ publicKey: c.env.VAPID_PUBLIC_KEY || null }))

app.post('/api/push/subscribe', async (c) => {
  const subscription = await c.req.json<{ endpoint?: string; keys?: { p256dh?: string; auth?: string } }>()
  if (!subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys.auth || !subscription.endpoint.startsWith('https://')) return c.json({ error: 'invalid_subscription' }, 400)
  const timestamp = now()
  await c.env.DB.prepare(`INSERT INTO push_subscriptions (endpoint, user_id, device_id, subscription_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, device_id = excluded.device_id, subscription_json = excluded.subscription_json, updated_at = excluded.updated_at`)
    .bind(subscription.endpoint, c.var.user.id, c.var.device?.id || null, JSON.stringify(subscription), timestamp, timestamp).run()
  return c.json({ ok: true })
})

app.delete('/api/push/subscribe', async (c) => {
  const body = await c.req.json<{ endpoint?: string }>()
  if (body.endpoint) await c.env.DB.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?`).bind(body.endpoint, c.var.user.id).run()
  return c.body(null, 204)
})

app.get('/api/messages', async (c) => {
  const limit = Math.min(Number(c.req.query('limit') || 50), 100)
  const query = (c.req.query('q') || '').trim()
  // Cursor for older pages: the last card of the page before. The id breaks ties between equal times.
  const before = c.req.query('before') || ''
  const beforeId = c.req.query('beforeId') || ''
  const tagId = c.req.query('tag') || ''
  const needle = tagKey(query.replace(/^#/, ''))
  // Trash is ordered by when a card was deleted, the other lists by when it was sent.
  const view = c.req.query('view')
  const sort = view === 'trash' ? 'm.trashed_at' : 'm.created_at'
  const only = view === 'trash' ? 'm.trashed_at IS NOT NULL' : view === 'saved' ? 'm.deleted_at IS NULL AND m.saved_at IS NOT NULL'
    // Saved cards have been sorted out of the inbox. A search still finds them.
    : query || tagId ? 'm.deleted_at IS NULL' : 'm.deleted_at IS NULL AND m.saved_at IS NULL'
  const rows = await c.env.DB.prepare(
    `SELECT m.id, m.type, m.text_content, m.url, m.attachment_key, m.thumbnail_key, m.created_at, m.sender_device_id, m.saved_at, m.trashed_at, m.page_title,
            COALESCE(mr.read_at, m.read_at) AS read_at, d.name AS sender_name
     FROM messages m LEFT JOIN message_recipients mr ON mr.message_id = m.id
       AND mr.device_id = ? LEFT JOIN devices d ON d.id = m.sender_device_id
     WHERE m.user_id = ? AND ${only}
       -- instr, not LIKE: % and _ are ordinary characters, and D1 refuses LIKE patterns over 50 bytes.
       AND (? = '' OR instr(lower(m.text_content), lower(?)) > 0 OR instr(lower(m.url), lower(?)) > 0 OR instr(lower(m.page_title), lower(?)) > 0
         OR (? != '' AND EXISTS (SELECT 1 FROM message_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.message_id = m.id AND instr(t.name_key, ?) > 0)))
       -- A tag opens like a folder. Its owner is already fixed by m.user_id.
       AND (? = '' OR EXISTS (SELECT 1 FROM message_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.message_id = m.id AND mt.tag_id = ? AND t.user_id = m.user_id))
       AND (? = '' OR ${sort} < ? OR (${sort} = ? AND m.id < ?))
     ORDER BY ${sort} DESC, m.id DESC LIMIT ?`
  ).bind(c.var.device?.id || 'web', c.var.user.id, query, query, query, query, needle, needle, tagId, tagId, before, before, before, beforeId, limit + 1).all()
  const messages = (rows.results as unknown as Array<{ id: string }>).slice(0, limit)
  let attachments: Array<Record<string, unknown>> = []
  if (messages.length) {
    const placeholders = messages.map(() => '?').join(',')
    const attachmentRows = await c.env.DB.prepare(`SELECT message_id, attachment_key, thumbnail_key, content_type, sort_order FROM message_attachments WHERE message_id IN (${placeholders}) ORDER BY sort_order`).bind(...messages.map(message => message.id)).all()
    attachments = attachmentRows.results as unknown as Array<Record<string, unknown>>
  }
  const grouped = new Map<string, Array<Record<string, unknown>>>()
  for (const attachment of attachments) {
    const list = grouped.get(String(attachment.message_id)) || []
    list.push({ attachment_key: attachment.attachment_key, thumbnail_key: attachment.thumbnail_key, content_type: attachment.content_type })
    grouped.set(String(attachment.message_id), list)
  }
  const tagRows = await c.env.DB.prepare(`SELECT mt.message_id, t.id, t.name FROM message_tags mt JOIN tags t ON t.id = mt.tag_id
    WHERE mt.message_id IN (SELECT value FROM json_each(?)) ORDER BY t.name_key`).bind(JSON.stringify(messages.map(message => message.id))).all()
  const tagsOf = new Map<string, Array<{ id: string; name: string }>>()
  for (const row of tagRows.results as unknown as Array<{ message_id: string; id: string; name: string }>) {
    tagsOf.set(row.message_id, [...(tagsOf.get(row.message_id) || []), { id: row.id, name: row.name }])
  }
  if (!before) later(c, () => backfillTitles(c.env.DB, c.var.user.id))
  return c.json({ messages: messages.map(message => ({ ...message, attachments: grouped.get(message.id) || [], tags: tagsOf.get(message.id) || [] })), more: rows.results.length > limit })
})

app.post('/api/messages', async (c) => {
  const body = await c.req.json<{ type?: string; text?: string; url?: string; attachmentKey?: string; thumbnailKey?: string; attachments?: Array<{ key?: string; thumbnailKey?: string }>; targetDeviceIds?: string[] }>()
  const type = body.type || (body.url ? 'link' : 'text')
  if (!['text', 'link', 'image'].includes(type)) return c.json({ error: 'invalid_type' }, 400)
  if (type === 'text' && !body.text?.trim()) return c.json({ error: 'text_required' }, 400)
  if ((body.text || '').length > MAX_TEXT_LENGTH) return c.json({ error: 'text_too_long' }, 413)
  if ((body.url || '').length > MAX_URL_LENGTH) return c.json({ error: 'url_too_long' }, 413)
  const attachments = body.attachments || (body.attachmentKey ? [{ key: body.attachmentKey, thumbnailKey: body.thumbnailKey }] : [])
  if (attachments.length > MAX_ATTACHMENTS) return c.json({ error: 'too_many_attachments' }, 413)
  if (attachments.some(attachment => !attachment.key || !attachment.key.startsWith(`${c.var.user.id}/`))) return c.json({ error: 'invalid_attachment' }, 400)
  const messageId = id()
  await c.env.DB.prepare(`INSERT INTO messages (id, user_id, sender_device_id, type, text_content, url, attachment_key, thumbnail_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(messageId, c.var.user.id, c.var.device?.id || null, type, body.text?.trim() || null, body.url || null, attachments[0]?.key || null, attachments[0]?.thumbnailKey || null, now()).run()
  if (attachments.length) await c.env.DB.batch(attachments.map((attachment, index) => c.env.DB.prepare(`INSERT INTO message_attachments (id, message_id, attachment_key, thumbnail_key, content_type, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(id(), messageId, attachment.key, attachment.thumbnailKey || null, 'image/*', index, now())))
  const targets = body.targetDeviceIds?.length ? body.targetDeviceIds : (await c.env.DB.prepare(`SELECT id FROM devices WHERE user_id = ? AND revoked_at IS NULL AND id != ?`).bind(c.var.user.id, c.var.device?.id || '').all()).results
  if (targets.length) {
    const targetIds = targets as unknown as Array<{ id: string }>
    const statements = targetIds.map(target => c.env.DB.prepare(`INSERT INTO message_recipients (message_id, device_id) VALUES (?, ?)`).bind(messageId, target.id))
    await c.env.DB.batch(statements)
  }
  c.executionCtx.waitUntil(notifyUser(c.env, c.var.user.id, { id: messageId, type, text: body.text, url: body.url }))
  later(c, () => fillTitle(c.env.DB, messageId))
  return c.json({ id: messageId }, 201)
})

// Tags: a card can have several. Every statement is limited to the caller's own cards and tags.
app.get('/api/tags', async (c) => {
  const rows = await c.env.DB.prepare(`SELECT t.id, t.name, COUNT(m.id) AS count FROM tags t
    LEFT JOIN message_tags mt ON mt.tag_id = t.id LEFT JOIN messages m ON m.id = mt.message_id AND m.deleted_at IS NULL
    WHERE t.user_id = ? GROUP BY t.id ORDER BY t.name_key`).bind(c.var.user.id).all()
  return c.json({ tags: rows.results })
})

// Adds tags by name (making them if new) and removes tags by id, on one card or many.
app.post('/api/messages/tags', async (c) => {
  const body = await c.req.json<{ ids?: unknown; add?: unknown; remove?: unknown }>().catch(() => null)
  const strings = (value: unknown, max: number): value is string[] => Array.isArray(value) && value.length <= max && value.every(item => typeof item === 'string')
  const ids = body?.ids; const add = body?.add ?? []; const remove = body?.remove ?? []
  if (!strings(ids, MAX_BULK) || !ids.length || !strings(add, MAX_TAGS_AT_ONCE) || !strings(remove, MAX_TAGS_AT_ONCE)) return c.json({ error: 'invalid_request' }, 400)
  const names = add.map(tagName)
  if (names.some(name => !name)) return c.json({ error: 'invalid_name' }, 400)
  const owned = await c.env.DB.prepare(`SELECT id FROM messages WHERE id IN (SELECT value FROM json_each(?)) AND user_id = ? AND deleted_at IS NULL`).bind(JSON.stringify(ids), c.var.user.id).all()
  const done = (owned.results as unknown as Array<{ id: string }>).map(row => row.id)
  const added: Array<{ id: string; name: string }> = []
  if (done.length) {
    for (const name of names) {
      await c.env.DB.prepare(`INSERT OR IGNORE INTO tags (id, user_id, name, name_key, created_at) VALUES (?, ?, ?, ?, ?)`).bind(id(), c.var.user.id, name, tagKey(name), now()).run()
      const tag = (await c.env.DB.prepare(`SELECT id, name FROM tags WHERE user_id = ? AND name_key = ?`).bind(c.var.user.id, tagKey(name)).first<{ id: string; name: string }>())!
      await c.env.DB.prepare(`INSERT OR IGNORE INTO message_tags (message_id, tag_id) SELECT value, ? FROM json_each(?)`).bind(tag.id, JSON.stringify(done)).run()
      added.push(tag)
    }
    if (remove.length) await c.env.DB.prepare(`DELETE FROM message_tags WHERE message_id IN (SELECT value FROM json_each(?))
      AND tag_id IN (SELECT t.id FROM tags t JOIN json_each(?) r ON r.value = t.id WHERE t.user_id = ?)`).bind(JSON.stringify(done), JSON.stringify(remove), c.var.user.id).run()
  }
  return c.json({ done, added })
})

app.patch('/api/tags/:id', async (c) => {
  const body = await c.req.json<{ name?: unknown }>().catch(() => null)
  const name = tagName(body?.name)
  if (!name) return c.json({ error: 'invalid_name' }, 400)
  const taken = await c.env.DB.prepare(`SELECT id FROM tags WHERE user_id = ? AND name_key = ? AND id != ?`).bind(c.var.user.id, tagKey(name), c.req.param('id')).first()
  if (taken) return c.json({ error: 'name_taken' }, 409)
  const result = await c.env.DB.prepare(`UPDATE tags SET name = ?, name_key = ? WHERE id = ? AND user_id = ?`).bind(name, tagKey(name), c.req.param('id'), c.var.user.id).run()
  return result.meta.changes ? c.json({ ok: true, name }) : c.json({ error: 'not_found' }, 404)
})

// Deleting a tag takes it off its cards. The cards stay.
app.delete('/api/tags/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM message_tags WHERE tag_id IN (SELECT id FROM tags WHERE id = ? AND user_id = ?)`).bind(c.req.param('id'), c.var.user.id).run()
  await c.env.DB.prepare(`DELETE FROM tags WHERE id = ? AND user_id = ?`).bind(c.req.param('id'), c.var.user.id).run()
  return c.body(null, 204)
})

// One request for several cards. Only the caller's own are touched; `done` lists the ones that were.
app.post('/api/messages/bulk', async (c) => {
  const body = await c.req.json<{ action?: unknown; ids?: unknown }>().catch(() => null)
  const ids = body?.ids
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BULK || !ids.every(value => typeof value === 'string')) return c.json({ error: 'invalid_ids' }, 400)
  const stamp = now()
  const changes: Record<string, [string, string, string[]]> = {
    delete: ['deleted_at = ?, trashed_at = ?', 'deleted_at IS NULL', [stamp, stamp]],
    restore: ['deleted_at = NULL, trashed_at = NULL', 'trashed_at IS NOT NULL', []],
    save: ['saved_at = COALESCE(saved_at, ?)', 'deleted_at IS NULL', [stamp]],
    unsave: ['saved_at = NULL', 'deleted_at IS NULL', []],
    read: ['read_at = COALESCE(read_at, ?)', 'deleted_at IS NULL', [stamp]],
  }
  const change = typeof body?.action === 'string' && Object.hasOwn(changes, body.action) ? changes[body.action] : null
  if (!change) return c.json({ error: 'invalid_action' }, 400)
  const [set, when, values] = change
  // The ids travel as one JSON value: D1 allows only 100 bound parameters.
  const rows = await c.env.DB.prepare(`UPDATE messages SET ${set} WHERE id IN (SELECT value FROM json_each(?)) AND user_id = ? AND ${when} RETURNING id`)
    .bind(...values, JSON.stringify(ids), c.var.user.id).all()
  const done = (rows.results as unknown as Array<{ id: string }>).map(row => row.id)
  if (body!.action === 'read' && c.var.device) await c.env.DB.prepare(`UPDATE message_recipients SET read_at = ? WHERE device_id = ? AND message_id IN (SELECT value FROM json_each(?))`)
    .bind(stamp, c.var.device.id, JSON.stringify(done)).run()
  return c.json({ done })
})

app.patch('/api/messages/:id', async (c) => {
  const body = await c.req.json<{ text?: unknown }>().catch(() => null)
  if (typeof body?.text !== 'string') return c.json({ error: 'invalid_text' }, 400)
  const text = body.text.trim()
  if (text.length > MAX_TEXT_LENGTH) return c.json({ error: 'text_too_long' }, 413)
  const message = await c.env.DB.prepare(`SELECT type, url, text_content FROM messages WHERE id = ? AND user_id = ? AND deleted_at IS NULL`).bind(c.req.param('id'), c.var.user.id).first<{ type: string; url: string | null; text_content: string | null }>()
  if (!message) return c.json({ error: 'not_found' }, 404)
  // An image or a link still has something to show without text; a note does not.
  if (!text && message.type !== 'image' && !message.url) return c.json({ error: 'text_required' }, 400)
  const url = message.type === 'link' && /^https?:\/\/\S+$/.test(text) && text.length <= MAX_URL_LENGTH ? text : message.url
  await c.env.DB.prepare(`UPDATE messages SET text_content = ?, url = ? WHERE id = ? AND user_id = ?`).bind(text || null, url, c.req.param('id'), c.var.user.id).run()
  if (linkOf({ type: message.type, url, text_content: text }) !== linkOf(message)) {
    // A new address must not keep the old page's title.
    await c.env.DB.prepare(`UPDATE messages SET page_title = NULL WHERE id = ? AND user_id = ?`).bind(c.req.param('id'), c.var.user.id).run()
    later(c, () => fillTitle(c.env.DB, c.req.param('id')))
  }
  return c.json({ ok: true })
})

app.patch('/api/messages/:id/read', async (c) => {
  const device = c.var.device
  await c.env.DB.prepare(`UPDATE messages SET read_at = ? WHERE id = ? AND user_id = ?`).bind(now(), c.req.param('id'), c.var.user.id).run()
  if (device) await c.env.DB.prepare(`UPDATE message_recipients SET read_at = ? WHERE message_id = ? AND device_id = ?`).bind(now(), c.req.param('id'), device.id).run()
  return c.json({ ok: true })
})

app.patch('/api/messages/:id/saved', async (c) => {
  const body = await c.req.json<{ saved?: unknown }>().catch(() => null)
  if (typeof body?.saved !== 'boolean') return c.json({ error: 'invalid_saved' }, 400)
  const result = await c.env.DB.prepare(`UPDATE messages SET saved_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`).bind(body.saved ? now() : null, c.req.param('id'), c.var.user.id).run()
  return result.meta.changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
})

// Deleting moves a card to Trash. Its files stay until it is removed for good.
app.delete('/api/messages/:id', async (c) => {
  const stamp = now()
  await c.env.DB.prepare(`UPDATE messages SET deleted_at = ?, trashed_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`).bind(stamp, stamp, c.req.param('id'), c.var.user.id).run()
  return c.body(null, 204)
})

app.post('/api/messages/:id/restore', async (c) => {
  const result = await c.env.DB.prepare(`UPDATE messages SET deleted_at = NULL, trashed_at = NULL WHERE id = ? AND user_id = ? AND trashed_at IS NOT NULL`).bind(c.req.param('id'), c.var.user.id).run()
  return result.meta.changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404)
})

/** Removes for good the cards trashed up to `until`, of one user or of everyone, with their files. */
async function purge(env: Env['Bindings'], until: string, userId = '') {
  const due = `SELECT id FROM messages WHERE trashed_at IS NOT NULL AND trashed_at <= ? AND (? = '' OR user_id = ?)`
  const values = [until, userId, userId]
  const rows = await env.DB.prepare(`SELECT attachment_key, thumbnail_key FROM messages WHERE id IN (${due})
    UNION ALL SELECT attachment_key, thumbnail_key FROM message_attachments WHERE message_id IN (${due})`).bind(...values, ...values).all()
  const keys = [...new Set((rows.results as unknown as Array<{ attachment_key?: string; thumbnail_key?: string }>).flatMap(row => [row.attachment_key, row.thumbnail_key]).filter((key): key is string => Boolean(key)))]
  // Files first: if that fails, the cards are still there and the next run tries again. R2 takes 1000 at a time.
  for (let start = 0; start < keys.length; start += 1000) await env.BUCKET.delete(keys.slice(start, start + 1000))
  // Attachments and recipients go with their card (ON DELETE CASCADE).
  await env.DB.prepare(`DELETE FROM messages WHERE id IN (${due})`).bind(...values).run()
}

app.delete('/api/trash', async (c) => {
  await purge(c.env, now(), c.var.user.id)
  return c.body(null, 204)
})

app.post('/api/uploads', async (c) => {
  const contentLength = Number(c.req.header('Content-Length') || 0)
  if (contentLength > MAX_IMAGE_BYTES) return c.json({ error: 'file_too_large' }, 413)
  const contentType = c.req.header('Content-Type') || ''
  if (!contentType.startsWith('image/')) return c.json({ error: 'image_only' }, 415)
  const key = `${c.var.user.id}/${id()}`
  await c.env.BUCKET.put(key, c.req.raw.body, { httpMetadata: { contentType } })
  return c.json({ key }, 201)
})

app.get('/api/uploads/*', async (c) => {
  const key = decodeURIComponent(c.req.path.replace('/api/uploads/', ''))
  if (!key.startsWith(`${c.var.user.id}/`)) return c.json({ error: 'not_found' }, 404)
  const object = await c.env.BUCKET.get(key)
  if (!object) return c.json({ error: 'not_found' }, 404)
  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('etag', object.httpEtag)
  headers.set('Cache-Control', 'private, max-age=3600')
  return new Response(object.body, { headers })
})

// Two addresses, so the browser can cache the title apart from the picture.
app.get('/api/preview/page', async (c) => {
  const url = c.req.query('url') || ''
  const page = url.length <= MAX_URL_LENGTH ? await fetchPreview(url) : null
  return c.json(page ?? { title: null, image: null }, 200, { 'Cache-Control': `private, max-age=${page ? 604800 : 3600}` })
})

app.get('/api/preview/image', async (c) => {
  const src = c.req.query('src') || ''
  const image = src.length <= MAX_URL_LENGTH ? await fetchPreviewImage(src) : null
  if (!image) return c.body(null, 404, { 'Cache-Control': 'private, max-age=3600' })
  return c.body(image.body, 200, { 'Content-Type': image.type, 'Content-Security-Policy': "default-src 'none'", 'Cache-Control': 'private, max-age=604800' })
})

app.get('/api/devices', async (c) => {
  const devices = await c.env.DB.prepare(`SELECT id, name, type, last_seen_at, created_at FROM devices WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at`).bind(c.var.user.id).all()
  return c.json({ devices: devices.results })
})

app.post('/api/devices/pair/start', async (c) => {
  const code = randomCode()
  await c.env.DB.prepare(`INSERT INTO pairing_codes (code_hash, user_id, expires_at, created_at) VALUES (?, ?, datetime('now', '+10 minutes'), ?)`).bind(await digest(code), c.var.user.id, now()).run()
  return c.json({ code, expiresInSeconds: 600 })
})

app.post('/api/devices/pair/claim', async (c) => {
  const body = await c.req.json<{ code?: string; name?: string; type?: string }>()
  if (!body.code || !/^\d{6}$/.test(body.code)) return c.json({ error: 'invalid_code' }, 400)
  const record = await c.env.DB.prepare(`SELECT code_hash, user_id FROM pairing_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > datetime('now')`).bind(await digest(body.code)).first<{ code_hash: string; user_id: string }>()
  if (!record) return c.json({ error: 'code_expired_or_invalid' }, 400)
  const deviceId = id(); const rawToken = id() + id()
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE pairing_codes SET used_at = ? WHERE code_hash = ?`).bind(now(), record.code_hash),
    c.env.DB.prepare(`INSERT INTO devices (id, user_id, name, type, token_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(deviceId, record.user_id, body.name || 'Chrome Extension', body.type || 'extension', await digest(rawToken), now(), now()),
  ])
  return c.json({ deviceId, token: rawToken }, 201)
})

app.delete('/api/devices/:id', async (c) => {
  await c.env.DB.prepare(`UPDATE devices SET revoked_at = ? WHERE id = ? AND user_id = ?`).bind(now(), c.req.param('id'), c.var.user.id).run()
  return c.body(null, 204)
})

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

// The daily cron trigger in wrangler.jsonc.
export default Object.assign(app, {
  scheduled: (_event: unknown, env: Env['Bindings']) => purge(env, new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000).toISOString()),
})
