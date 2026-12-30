import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchPreview, fetchPreviewImage, isPublicUrl } from '../src/preview.ts'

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

test('finds the picture a page declares, relative or not', async () => {
  for (const meta of ['<meta property="og:image" content="/cover.png?a=1&amp;b=2">', '<meta content="https://example.com/cover.png?a=1&b=2" name="twitter:image" />']) {
    const { asked, fetcher } = web({ 'https://example.com/post': html(meta) })
    assert.equal((await fetchPreview('https://example.com/post', fetcher))?.image, 'https://example.com/cover.png?a=1&b=2')
    assert.deepEqual(asked, ['https://example.com/post'])
  }
  const image = await fetchPreviewImage('https://example.com/cover.png', web({ 'https://example.com/cover.png': png }).fetcher)
  assert.equal(image?.type, 'image/png')
  assert.equal(image?.body.byteLength, 3)
})

const titleOf = async (head: string) => (await fetchPreview('https://example.com/post', web({ 'https://example.com/post': html(head) }).fetcher))?.title

test('takes og:title, then twitter:title, then the page title', async () => {
  const page = '<title>Plain</title>', twitter = '<meta name="twitter:title" content="Card">', og = '<meta property="og:title" content="Open Graph">'
  assert.equal(await titleOf(page + twitter + og), 'Open Graph')
  assert.equal(await titleOf(page + twitter), 'Card')
  assert.equal(await titleOf(page), 'Plain')
  assert.equal(await titleOf(''), null)
  assert.equal(await titleOf('<meta property="og:title" content="  "><title>Plain</title>'), 'Plain')
})

test('reads entities once, tidies spaces, keeps markup as text and limits the length', async () => {
  assert.equal(await titleOf('<title>\n  Tom &amp; Jerry&#39;s &#x2014; &quot;a&quot;\n  &lt;b&gt; &amp;lt; &hellip; </title>'), 'Tom & Jerry\'s \u2014 "a" <b> &lt; \u2026')
  assert.equal(await titleOf(`<meta property="og:title" content="A > B and it's fine">`), "A > B and it's fine")
  assert.equal(await titleOf('<title>&#1114112; &unknown;</title>'), '&#1114112; &unknown;')
  const long = await titleOf(`<title>${'\u{1F600}'.repeat(500)}</title>`)
  assert.equal(Array.from(long as string).length, 200)
  assert.equal(long, '\u{1F600}'.repeat(199) + '\u2026')
})

test('never follows a redirect or an image address to a private host', async () => {
  const redirect = web({ 'https://example.com/post': { status: 302, location: 'http://169.254.169.254/latest' } })
  assert.equal(await fetchPreview('https://example.com/post', redirect.fetcher), null)
  assert.deepEqual(redirect.asked, ['https://example.com/post'])
  const inside = web({ 'https://example.com/post': html('<meta property="og:image" content="http://localhost/secret.png">') })
  assert.equal((await fetchPreview('https://example.com/post', inside.fetcher))?.image, null)
  const direct = web({ 'http://localhost/secret.png': png })
  assert.equal(await fetchPreviewImage('http://localhost/secret.png', direct.fetcher), null)
  assert.deepEqual(direct.asked, [])
})

test('gives up on loops, non-pages, svg, oversize images and errors', async () => {
  const page = async (reply: Reply) => fetchPreview('https://example.com/post', web({ 'https://example.com/post': reply }).fetcher)
  assert.equal(await page({ status: 301, location: '/post' }), null)
  assert.equal(await page(png), null)
  const image = async (reply: Reply) => fetchPreviewImage('https://example.com/i', web({ 'https://example.com/i': reply }).fetcher)
  assert.equal(await image({ type: 'image/svg+xml', body: '<svg/>' }), null)
  assert.equal(await image({ type: 'image/jpeg', body: new Uint8Array(5 * 1024 * 1024 + 1) }), null)
  const offline = (async () => { throw new Error('offline') }) as typeof fetch
  assert.equal(await fetchPreview('https://example.com/post', offline), null)
  assert.equal(await fetchPreviewImage('https://example.com/i', offline), null)
})

// YouTube puts its tags more than 800 KB into the page, and it arrives in many small chunks.
test('finds tags declared deep inside a heavy page', async () => {
  const chunks = [...Array(220).fill(' '.repeat(4096)), '<title>Deep</title><meta property="og:image" content="/i.png">']
  const fetcher = (async () => new Response(new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close() } }), { headers: { 'Content-Type': 'text/html' } })) as typeof fetch
  assert.deepEqual(await fetchPreview('https://example.com/post', fetcher), { title: 'Deep', image: 'https://example.com/i.png' })
})
