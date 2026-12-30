import { useEffect, useState } from 'preact/hooks'
import type { RefObject } from 'preact'

export type LinkPreview = { title: string | null; image: string | null }

// One request per address while the page is open; the browser caches it across visits.
const asked = new Map<string, Promise<LinkPreview | null>>()
function load(url: string) {
  let request = asked.get(url)
  if (!request) {
    request = fetch(`/api/preview/page?url=${encodeURIComponent(url)}`)
      .then(response => response.ok ? response.json() as Promise<LinkPreview> : null)
      .catch(() => null)
      .then(preview => { if (!preview) asked.delete(url); return preview })
    asked.set(url, request)
  }
  return request
}

/** The page behind a card's link, asked for only once the card is near the screen. */
export function useLinkPreview(url: string, card: RefObject<HTMLElement>) {
  const [found, setFound] = useState<{ url: string; preview: LinkPreview | null }>()
  useEffect(() => {
    if (!url || !card.current) return
    let current = true
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      void load(url).then(preview => { if (current) setFound({ url, preview }) })
    }, { rootMargin: '400px' })
    observer.observe(card.current)
    return () => { current = false; observer.disconnect() }
  }, [url])
  return found?.url === url ? found.preview : null
}
