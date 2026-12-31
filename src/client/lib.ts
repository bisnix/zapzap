export type Attachment = { attachment_key: string; thumbnail_key?: string; content_type?: string }
export type Tag = { id: string; name: string }
export type Message = { tags?: Tag[]; id: string; type: string; text_content?: string; url?: string; attachment_key?: string; thumbnail_key?: string; attachments?: Attachment[]; created_at: string; read_at?: string; sender_name?: string; saved_at?: string | null; trashed_at?: string | null; page_title?: string | null }
export type Device = { id: string; name: string; type: string; last_seen_at?: string; created_at: string }
export type Kind = 'text' | 'link' | 'image'

export const MAX_FILES = 10
export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const MAX_TOTAL_BYTES = 50 * 1024 * 1024

/** Cards that gained a tag between two looks at them and can still move to Saved, with the ids of the new tags. */
export function newlyTagged(before: Message[], after: Message[]) {
  return after.flatMap(card => {
    if (card.saved_at || card.trashed_at) return []
    const had = new Set(before.find(other => other.id === card.id)?.tags?.map(tag => tag.id))
    const tags = (card.tags ?? []).filter(tag => !had.has(tag.id)).map(tag => tag.id)
    return tags.length ? [{ id: card.id, tags }] : []
  })
}

// Kept on this device, like the language. On unless switched off.
const AUTO_SAVE = 'zapzap-tag-autosave'
type Store = Pick<Storage, 'getItem' | 'setItem'>
export const storedAutoSave = (store?: Store) => { try { return (store ?? localStorage).getItem(AUTO_SAVE) !== 'off' } catch { return true } }
export const saveAutoSave = (on: boolean, store?: Store) => { try { (store ?? localStorage).setItem(AUTO_SAVE, on ? 'on' : 'off') } catch { /* private mode */ } }

export const isUrl = (value: string) => /^https?:\/\/\S+$/.test(value.trim())

/** For display only: copy, open and edit keep the full address. */
export const shortUrl = (value: string) => value.trim().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

export function kindOf(message: Pick<Message, 'type' | 'text_content'>): Kind {
  if (message.type === 'image') return 'image'
  if (message.type === 'link' || isUrl(message.text_content || '')) return 'link'
  return 'text'
}

export function dayKey(date: Date, now = new Date()) {
  const key = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  if (key(date) === key(now)) return 'today'
  if (key(date) === key(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'yesterday'
  return key(date)
}

/** Images to attach for a paste. Office apps put text and a picture on the clipboard: there the text wins. */
export function pastedImages(files: File[], text: string) {
  return text.trim() ? [] : files.filter(file => file.type.startsWith('image/'))
}

export type LimitError = 'tooMany' | 'fileTooBig' | 'totalTooBig' | null

export function addImages(current: File[], incoming: File[]): { files: File[]; error: LimitError } {
  let error: LimitError = null
  const files = [...current]
  let total = files.reduce((sum, file) => sum + file.size, 0)
  for (const file of incoming) {
    if (files.length >= MAX_FILES) { error = 'tooMany'; break }
    if (file.size > MAX_FILE_BYTES) { error = 'fileTooBig'; continue }
    if (total + file.size > MAX_TOTAL_BYTES) { error = 'totalTooBig'; continue }
    files.push(file); total += file.size
  }
  return { files, error }
}

/**
 * Holds each delete back so it can be undone on the spot, before the card moves to Trash.
 * Every delete or undo restarts the wait, so all pending ones stay undoable while Undo is on screen.
 */
export function createDeleter(send: (id: string) => Promise<void>, delay = 5000) {
  const waiting = new Map<string, ReturnType<typeof setTimeout> | undefined>()
  function commit(id: string) {
    clearTimeout(waiting.get(id))
    if (waiting.delete(id)) void send(id)
  }
  function restart() {
    for (const [id, timer] of waiting) { clearTimeout(timer); waiting.set(id, setTimeout(() => commit(id), delay)) }
  }
  return {
    remove(id: string) { waiting.set(id, waiting.get(id)); restart() },
    /** Brings back the newest pending delete, or the given one. Returns its id. */
    undo(id = [...waiting.keys()].pop()) {
      if (id === undefined || !waiting.has(id)) return undefined
      clearTimeout(waiting.get(id)); waiting.delete(id); restart()
      return id
    },
    flush() { for (const id of [...waiting.keys()]) commit(id) },
  }
}

/** The ids from one card to another, both included, whichever comes first. */
export function between(ids: string[], from: string, to: string) {
  const a = ids.indexOf(from); const b = ids.indexOf(to)
  return a < 0 || b < 0 ? [to] : ids.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/** A card's words: what was written, plus its link if the words do not already hold it. */
export const textOf = (message: { text_content?: string; url?: string }) => [
  message.text_content || '',
  message.url && !message.text_content?.includes(message.url) ? message.url : '',
].filter(Boolean).join('\n')

export const joinedText = (messages: Array<{ text_content?: string; url?: string }>) => messages.map(textOf).filter(Boolean).join('\n')

type Cursor = { id: string; created_at: string }

/** Loads the newest `count` pages, each one starting after the last card of the page before. */
export async function loadPages<M extends Cursor>(fetchPage: (before?: M) => Promise<{ messages: M[]; more?: boolean }>, count: number) {
  const messages: M[] = []
  let more = false
  for (let page = 0; page < count; page++) {
    const result = await fetchPage(messages[messages.length - 1])
    messages.push(...result.messages)
    more = Boolean(result.more)
    if (!more) break
  }
  return { messages, more }
}
