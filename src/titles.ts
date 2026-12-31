// Stores the title of each link card's page, so search can find it. Always done after the response is sent.
import { fetchPreview } from './preview.ts'

type Card = { type: string; text_content: string | null; url: string | null }

/** The address a card shows as a link, or ''. The same rule the app uses to draw it. */
export function linkOf({ type, text_content, url }: Card) {
  if (type === 'image') return ''
  const text = text_content?.trim() || ''
  return type === 'link' ? url || text : /^https?:\/\/\S+$/.test(text) ? url || text : ''
}

export async function fillTitle(db: D1Database, id: string) {
  // Marked before the fetch: a page that fails is not asked again, and two refreshes do not both ask.
  const claim = await db.prepare(`UPDATE messages SET page_title = '' WHERE id = ? AND page_title IS NULL`).bind(id).run()
  if (!claim.meta.changes) return
  const card = await db.prepare(`SELECT type, text_content, url FROM messages WHERE id = ?`).bind(id).first<Card>()
  const link = card && linkOf(card)
  if (!link) return
  const title = (await fetchPreview(link))?.title
  // Not if the card was edited while we were reading the page.
  if (title) await db.prepare(`UPDATE messages SET page_title = ? WHERE id = ? AND url IS ? AND text_content IS ?`).bind(title, id, card.url, card.text_content).run()
}

/** Older links, newest first, a few per call so one request never fetches many sites. */
export async function backfillTitles(db: D1Database, userId: string, limit = 5) {
  const rows = await db.prepare(`SELECT id FROM messages WHERE user_id = ? AND page_title IS NULL AND type != 'image'
    AND (deleted_at IS NULL OR trashed_at IS NOT NULL) AND (type = 'link' OR url LIKE 'http%' OR text_content LIKE 'http%')
    ORDER BY created_at DESC LIMIT ?`).bind(userId, limit).all()
  await Promise.all((rows.results as unknown as Array<{ id: string }>).map(row => fillTitle(db, row.id)))
}
