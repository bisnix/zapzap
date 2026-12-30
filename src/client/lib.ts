export type Attachment = { attachment_key: string; thumbnail_key?: string; content_type?: string }
export type Message = { id: string; type: string; text_content?: string; url?: string; attachment_key?: string; thumbnail_key?: string; attachments?: Attachment[]; created_at: string; read_at?: string; sender_name?: string }
export type Device = { id: string; name: string; type: string; last_seen_at?: string; created_at: string }
export type Kind = 'text' | 'link' | 'image'

export const MAX_FILES = 10
export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const MAX_TOTAL_BYTES = 50 * 1024 * 1024

export const isUrl = (value: string) => /^https?:\/\/\S+$/.test(value.trim())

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

/** Holds each delete back so it can be undone: the server removes image files for good once asked. */
export function createDeleter(send: (id: string) => Promise<void>, delay = 5000) {
  const waiting = new Map<string, ReturnType<typeof setTimeout>>()
  function commit(id: string) {
    clearTimeout(waiting.get(id))
    if (waiting.delete(id)) void send(id)
  }
  return {
    remove(id: string) { waiting.set(id, setTimeout(() => commit(id), delay)) },
    undo(id: string) { clearTimeout(waiting.get(id)); return waiting.delete(id) },
    flush() { for (const id of [...waiting.keys()]) commit(id) },
  }
}
