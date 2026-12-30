// Finds the picture a web page wants shown next to its link. Every address is checked before it is
// fetched, including each redirect, so the Worker cannot be pointed at local or private hosts.

const MAX_REDIRECTS = 3
const MAX_PAGE_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 5000
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
const PRIVATE_SUFFIXES = ['localhost', 'local', 'internal', 'lan', 'home', 'arpa']

export function isPublicUrl(value: string) {
  let url: URL
  try { url = new URL(value) } catch { return false }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  if (url.username || url.password || url.port) return false
  const host = url.hostname.replace(/\.$/, '')
  // The URL parser writes every IPv4 spelling as dotted numbers and wraps IPv6 in brackets: no IP literals.
  if (host.startsWith('[') || /^[\d.]+$/.test(host)) return false
  const labels = host.split('.')
  return labels.length > 1 && !PRIVATE_SUFFIXES.includes(labels[labels.length - 1])
}

async function get(address: string, accept: string, fetcher: typeof fetch) {
  let url = address
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isPublicUrl(url)) return null
    const response = await fetcher(url, { redirect: 'manual', signal, headers: { Accept: accept, 'User-Agent': 'Mozilla/5.0 (compatible; ZapzapPreview/1.0)' } })
    const location = response.headers.get('Location')
    if (response.status >= 300 && response.status < 400 && location) { url = new URL(location, url).href; continue }
    return response.ok ? { response, url } : null
  }
  return null
}

/** Reads at most `limit` bytes. `whole` is false when there was more. */
async function read(response: Response, limit: number) {
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0; let whole = true
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value); size += value.byteLength
    if (size > limit) { whole = false; await reader.cancel(); break }
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength }
  return { body, whole }
}

function declaredImage(page: string) {
  for (const name of ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']) {
    for (const [tag] of page.matchAll(/<meta\b[^>]*>/gi)) {
      const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]
      const content = tag.match(/\bcontent\s*=\s*(?:"([^"]+)"|'([^']+)')/i)
      if (key?.toLowerCase() === name && content) return (content[1] || content[2]).replace(/&amp;/g, '&')
    }
  }
  return null
}

export async function fetchPreviewImage(address: string, fetcher: typeof fetch = fetch) {
  try {
    const page = await get(address, 'text/html', fetcher)
    if (!page || !page.response.headers.get('Content-Type')?.includes('text/html')) return null
    const image = declaredImage(new TextDecoder().decode((await read(page.response, MAX_PAGE_BYTES)).body))
    if (!image) return null
    const found = await get(new URL(image, page.url).href, IMAGE_TYPES.join(','), fetcher)
    const type = found?.response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() || ''
    // No SVG: it can carry script, and this is served from our own origin.
    if (!found || !IMAGE_TYPES.includes(type)) return null
    const { body, whole } = await read(found.response, MAX_IMAGE_BYTES)
    return whole && body.byteLength ? { body, type } : null
  } catch { return null }
}
