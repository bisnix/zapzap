import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchPreviewImage, isPublicUrl } from '../src/preview.ts'

type Reply = { status?: number; type?: string; body?: string | Uint8Array; location?: string }
function web(pages: Record<string, Reply>) {
  const asked: string[] = []
  const fetcher = async (input: string | URL) => {
    const url = String(input); asked.push(url)
    const page = pages[url]
    if (!page) return new Response('', { status: 404 })
    const headers: Record<string, string> = {}
    if (page.type) headers['Content-Type'] = page.type
    if (page.location) headers.Location = page.location
    return new Response(page.body ?? '', { status: page.status ?? 200, headers })
  }
  return { asked, fetcher: fetcher as typeof fetch }
}
const html = (meta: string): Reply => ({ type: 'text/html; charset=utf-8', body: `<html><head>${meta}</head></html>` })
const png: Reply = { type: 'image/png', body: new Uint8Array([1, 2, 3]) }

test('only public web addresses are allowed', () => {
  for (const good of ['https://example.com/a', 'http://sub.example.co.id/x?y=1']) assert.equal(isPublicUrl(good), true, good)
  for (const bad of ['ftp://example.com', 'javascript:alert(1)', 'http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://169.254.169.254/', 'http://router/', 'http://printer.local/', 'http://db.internal/', 'http://localhost./', 'https://user:pass@example.com/', 'https://example.com:8443/', 'not a url'])
    assert.equal(isPublicUrl(bad), false, bad)
})

test('finds the preview image a page declares, relative or not', async () => {
  for (const meta of ['<meta property="og:image" content="/cover.png?a=1&amp;b=2">', '<meta content="https://example.com/cover.png?a=1&b=2" name="twitter:image" />']) {
    const { fetcher } = web({ 'https://example.com/post': html(meta), 'https://example.com/cover.png?a=1&b=2': png })
    const image = await fetchPreviewImage('https://example.com/post', fetcher)
    assert.equal(image?.type, 'image/png')
    assert.equal(image?.body.byteLength, 3)
  }
})

test('never follows a redirect or an image address to a private host', async () => {
  const redirect = web({ 'https://example.com/post': { status: 302, location: 'http://169.254.169.254/latest' } })
  assert.equal(await fetchPreviewImage('https://example.com/post', redirect.fetcher), null)
  assert.deepEqual(redirect.asked, ['https://example.com/post'])
  const inside = web({ 'https://example.com/post': html('<meta property="og:image" content="http://localhost/secret.png">') })
  assert.equal(await fetchPreviewImage('https://example.com/post', inside.fetcher), null)
  assert.deepEqual(inside.asked, ['https://example.com/post'])
})

test('gives up on loops, pages without a preview, svg, oversize images and errors', async () => {
  const none = async (pages: Record<string, Reply>) => fetchPreviewImage('https://example.com/post', web(pages).fetcher)
  assert.equal(await none({ 'https://example.com/post': { status: 301, location: '/post' } }), null)
  assert.equal(await none({ 'https://example.com/post': html('<title>x</title>') }), null)
  const meta = html('<meta property="og:image" content="/i">')
  assert.equal(await none({ 'https://example.com/post': meta, 'https://example.com/i': { type: 'image/svg+xml', body: '<svg/>' } }), null)
  assert.equal(await none({ 'https://example.com/post': meta, 'https://example.com/i': { type: 'image/jpeg', body: new Uint8Array(5 * 1024 * 1024 + 1) } }), null)
  assert.equal(await fetchPreviewImage('https://example.com/post', (async () => { throw new Error('offline') }) as typeof fetch), null)
})

// YouTube puts og:image more than 800 KB into the page, and it arrives in many small chunks.
test('finds a preview declared deep inside a heavy page', async () => {
  const chunks = [...Array(220).fill(' '.repeat(4096)), '<meta property="og:image" content="/i.png">']
  const fetcher = (async (input: string | URL) => String(input).endsWith('.png')
    ? new Response(new Uint8Array([1]), { headers: { 'Content-Type': 'image/png' } })
    : new Response(new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close() } }), { headers: { 'Content-Type': 'text/html' } })) as typeof fetch
  assert.ok(await fetchPreviewImage('https://example.com/post', fetcher))
})
