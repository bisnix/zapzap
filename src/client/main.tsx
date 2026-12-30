import { render } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import './styles.css'

type Attachment = { attachment_key: string; thumbnail_key?: string; content_type?: string }
type Message = { id: string; type: string; text_content?: string; url?: string; attachment_key?: string; thumbnail_key?: string; attachments?: Attachment[]; created_at: string; read_at?: string; sender_name?: string }
type Device = { id: string; name: string; type: string; last_seen_at?: string; created_at: string }

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'include', ...options })
  if (response.status === 401) throw new Error('unauthorized')
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error || 'request_failed')
  }
  return response.status === 204 ? {} as T : response.json()
}

function formatDate(value: string) { return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }

/* ---------------- Icons ---------------- */
function GoogleIcon() {
  return <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.2 5.2C37.1 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z"/></svg>
}
function SearchIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg> }
function BellIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 20a2 2 0 0 0 4 0" /></svg> }
function ImageIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 18 5-5 4 4 3-3 4 4" /></svg> }
function SendIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7z" /></svg> }
function CopyIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg> }
function CheckIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg> }
function TrashIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg> }
function LogOutIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg> }
function PlusIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg> }
function XIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg> }
function InboxIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13h4l2 3h6l2-3h4" /><path d="M5 5h14l2 8v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5l2-8z" /></svg> }
function MonitorIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg> }
function PhoneIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></svg> }
function LaptopIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2" /><path d="M2 20h20" /></svg> }
function DownloadIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 21h16" /></svg> }
function ExternalIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M20 14v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" /></svg> }
function ChevronLeftIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg> }
function ChevronRightIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg> }

function deviceIcon(type: string) {
  const t = type.toLowerCase()
  if (t.includes('phone') || t.includes('android') || t.includes('ios')) return <PhoneIcon />
  if (t.includes('laptop') || t.includes('mac') || t.includes('windows')) return <LaptopIcon />
  return <MonitorIcon />
}

/* ---------------- Login ---------------- */
function Login() {
  return <main class="login-shell">
    <section class="login-main">
      <div class="login-brand">zapzap<span class="bolt">↯</span></div>
      <div class="login-copy">
        <p class="kicker">Personal device inbox</p>
        <h1>Kirim sekarang.<br />Ambil nanti.</h1>
        <p class="lede">Inbox pribadi untuk teks, link, dan gambar antar-device milikmu. Lintas jaringan, tanpa chat, tanpa distraksi — riwayatnya tersimpan permanen.</p>
        <a class="button primary" href="/auth/google"><GoogleIcon /> Lanjutkan dengan Google</a>
      </div>
      <div class="login-foot"><span>Login hanya dengan Google</span><span>Tanpa kata sandi</span><span>Private by default</span></div>
    </section>
    <aside class="login-art" aria-hidden="true">
      <span class="watermark">↯</span>
      <div class="sample"><div class="sample-head"><span class="badge">● NOTE</span><span class="time">09:24</span></div><p>Ide kopi: cold brew 1:8, celup 16 jam.</p></div>
      <div class="sample"><div class="sample-head"><span class="badge">● LINK</span><span class="time">08:12</span></div><p>Bacaan pagi — arsitektur PWA offline-first.</p></div>
      <div class="sample"><div class="sample-head"><span class="badge">● IMAGE</span><span class="time">Kemarin</span></div><div class="thumb" /></div>
    </aside>
  </main>
}

/* ---------------- Compose ---------------- */
function Compose({ onSent, initialText = '' }: { onSent: () => void; initialText?: string }) {
  const [text, setText] = useState(initialText)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const previews = useMemo(() => files.map(file => ({ file, url: URL.createObjectURL(file) })), [files])
  useEffect(() => () => previews.forEach(preview => URL.revokeObjectURL(preview.url)), [previews])

  async function makeThumbnail(file: File) {
    const image = new Image()
    image.src = URL.createObjectURL(file)
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Gambar tidak dapat dibaca.')) })
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(image.src)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .78))
    return blob ? new File([blob], 'thumbnail.jpg', { type: 'image/jpeg' }) : null
  }
  function totalSize() { return files.reduce((total, item) => total + item.size, 0) }
  function humanSize(bytes: number) { return `${(bytes / 1024 / 1024).toFixed(1)} MB` }
  async function submit(event: Event) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const uploadedAttachments: Array<{ key: string; thumbnailKey?: string }> = []
      if (files.length) {
        if (files.length > 10) throw new Error('Maksimal 10 gambar dalam satu kiriman.')
        if (files.reduce((total, item) => total + item.size, 0) > 50 * 1024 * 1024) throw new Error('Total ukuran gambar maksimal 50 MB.')
        for (const file of files) {
          if (file.size > 20 * 1024 * 1024) throw new Error('Ukuran setiap gambar maksimal 20 MB.')
          const key = (await api<{ key: string }>('/api/uploads', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })).key
          const thumbnail = await makeThumbnail(file)
          const thumbnailKey = thumbnail ? (await api<{ key: string }>('/api/uploads', { method: 'POST', headers: { 'Content-Type': thumbnail.type }, body: thumbnail })).key : undefined
          uploadedAttachments.push({ key, thumbnailKey })
        }
      }
      await api('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: uploadedAttachments.length ? 'image' : 'text', text, attachments: uploadedAttachments }) })
      setText(''); setFiles([]); onSent()
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal mengirim pesan.') }
    finally { setBusy(false) }
  }
  return <form class="compose" onSubmit={submit}>
    <div class="compose-field">
      <textarea value={text} onInput={e => setText((e.currentTarget as HTMLTextAreaElement).value)} placeholder="Tulis catatan, tempel link, atau lampirkan gambar…" rows={4} />
      {previews.length > 0 && <div class="thumb-row">{previews.map((preview, index) => <div class="thumb" key={preview.url}>
        <img src={preview.url} alt={`Lampiran ${index + 1}`} />
        <button type="button" class="thumb-del" aria-label={`Hapus lampiran ${index + 1}`} onClick={() => setFiles(files.filter((_, i) => i !== index))}><XIcon /></button>
      </div>)}</div>}
    </div>
    <div class="compose-divider" />
    <div class="compose-foot">
      <div class="compose-tools">
        <label class="file-button"><ImageIcon />{files.length ? `${files.length} gambar` : 'Tambah gambar'}<input type="file" accept="image/*" multiple onChange={e => setFiles([...(e.currentTarget as HTMLInputElement).files || []].slice(0, 10))} /></label>
        <span class="compose-meta">{files.length ? <>{files.length}/10 gambar · <span class="size">{humanSize(totalSize())}</span></> : 'Maks 10 gambar · 20MB/file · 50MB total'}</span>
      </div>
      <button class="button primary" disabled={busy || (!text.trim() && !files.length)}><SendIcon />{busy ? 'Mengirim…' : 'Kirim'}</button>
    </div>
    {error && <p class="error">{error}</p>}
  </form>
}

/* ---------------- Message helpers ---------------- */
function getTextParts(message: Message) {
  return [
    message.text_content || '',
    message.url && !message.text_content?.includes(message.url) ? message.url : ''
  ].filter(Boolean)
}
function getImageKeys(message: Message) {
  return message.attachments?.length
    ? message.attachments.map(a => a.attachment_key)
    : message.attachment_key ? [message.attachment_key] : []
}
function getCopyText(message: Message) {
  const parts = getTextParts(message)
  if (parts.length) return parts.join('\n')
  const keys = getImageKeys(message)
  if (keys.length) return keys.map(key => `${location.origin}/api/uploads/${key}`).join('\n')
  return ''
}
function linkify(value: string) {
  const parts = value.split(/(https?:\/\/[^\s]+)/g)
  return parts.map((part, index) => part.match(/^https?:\/\//) ? <a key={index} class="message-link" href={part} target="_blank" rel="noreferrer">{part}</a> : <span key={index}>{part}</span>)
}
async function toPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob
  try {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    return await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result || blob), 'image/png')) || blob
  } catch { return blob }
}
async function writeTextFallback(text: string) {
  if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
  else {
    const area = document.createElement('textarea')
    area.value = text; document.body.appendChild(area); area.select()
    document.execCommand('copy'); area.remove()
  }
}
async function copyImageBlob(key: string): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false
  const response = await fetch(`/api/uploads/${key}`)
  if (!response.ok) return false
  const png = await toPngBlob(await response.blob())
  await navigator.clipboard.write([new ClipboardItem({ [png.type || 'image/png']: png })])
  return true
}
function extFor(contentType: string) {
  const map: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }
  if (map[contentType]) return map[contentType]
  const sub = contentType.split('/')[1]
  return sub ? sub.split('+')[0] : 'jpg'
}
async function downloadImage(key: string, contentType?: string) {
  const response = await fetch(`/api/uploads/${key}`)
  if (!response.ok) throw new Error('download_failed')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `zapzap-${key.split('/').pop()?.slice(0, 8)}.${extFor(contentType || blob.type)}`
  document.body.appendChild(anchor); anchor.click(); anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/* ---------------- MessageCard ---------------- */
function MessageCard({ message, refresh }: { message: Message; refresh: () => void }) {
  const [offset, setOffset] = useState(0)
  const [startX, setStartX] = useState<number | null>(null)
  const [startY, setStartY] = useState<number | null>(null)
  const [swiping, setSwiping] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyBusy, setCopyBusy] = useState(false)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [lbHint, setLbHint] = useState('')
  const [lbBusy, setLbBusy] = useState(false)
  const copyText = getCopyText(message)
  // Satu gambar tanpa teks -> salin gambarnya (biner), bukan link-nya.
  const copyImageKey = !getTextParts(message).length && getImageKeys(message).length === 1
    ? getImageKeys(message)[0]
    : null
  const copyTitle = copyImageKey ? 'Salin gambar ke clipboard' : copyText ? 'Salin ke clipboard' : 'Tidak ada yang bisa disalin'
  const label = message.type === 'link' ? 'LINK' : message.type === 'image' ? 'IMAGE' : 'NOTE'
  const images = message.attachments?.length ? message.attachments : message.attachment_key ? [{ attachment_key: message.attachment_key, thumbnail_key: message.thumbnail_key }] : []
  const current = lightbox !== null ? images[lightbox] : undefined
  async function remove() { await api(`/api/messages/${message.id}`, { method: 'DELETE' }); refresh() }
  async function markRead() { await api(`/api/messages/${message.id}/read`, { method: 'PATCH' }); refresh() }
  function flashCopied() { setCopied(true); window.setTimeout(() => setCopied(false), 1600) }
  async function copy() {
    if (copyBusy || (!copyText && !copyImageKey)) return
    setCopyBusy(true)
    try {
      if (copyImageKey) {
        try { if (!await copyImageBlob(copyImageKey)) throw new Error('unsupported') }
        catch { await writeTextFallback(copyText) }
      } else await writeTextFallback(copyText)
      flashCopied()
    } catch { /* clipboard ditolak browser, biarkan user seleksi manual */ }
    finally { setCopyBusy(false) }
  }
  function lbPrev() { setLightbox(i => i === null ? i : (i - 1 + images.length) % images.length) }
  function lbNext() { setLightbox(i => i === null ? i : (i + 1) % images.length) }
  function say(text: string, ms = 1800) { setLbHint(text); if (text) window.setTimeout(() => setLbHint(currentHint => currentHint === text ? '' : currentHint), ms) }
  async function lbDownload() {
    if (!current || lbBusy) return
    setLbBusy(true); say('Mengunduh…', 10000)
    try { await downloadImage(current.attachment_key, current.content_type); say('Terunduh!') }
    catch { say('Gagal mengunduh.') }
    finally { setLbBusy(false) }
  }
  async function lbDownloadAll() {
    if (lbBusy) return
    setLbBusy(true)
    try {
      for (let i = 0; i < images.length; i++) {
        say(`Mengunduh ${i + 1}/${images.length}…`, 10000)
        await downloadImage(images[i].attachment_key, images[i].content_type)
        if (i < images.length - 1) await new Promise(resolve => window.setTimeout(resolve, 400))
      }
      say('Semua terunduh!')
    } catch { say('Gagal mengunduh.') }
    finally { setLbBusy(false) }
  }
  async function lbCopy() {
    if (!current || lbBusy) return
    setLbBusy(true); say('Menyalin…', 10000)
    try {
      try { if (!await copyImageBlob(current.attachment_key)) throw new Error('unsupported') }
      catch { await writeTextFallback(`${location.origin}/api/uploads/${current.attachment_key}`) }
      say('Disalin!')
    } catch { say('Gagal menyalin.') }
    finally { setLbBusy(false) }
  }
  async function lbDelete() {
    if (!confirm('Hapus pesan ini beserta semua gambarnya?')) return
    await remove(); setLightbox(null)
  }
  useEffect(() => {
    if (lightbox === null) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setLightbox(null)
      else if (event.key === 'ArrowRight') lbNext()
      else if (event.key === 'ArrowLeft') lbPrev()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [lightbox, images.length])
  function touchStart(event: TouchEvent) { setStartX(event.touches[0].clientX); setStartY(event.touches[0].clientY); setSwiping(false) }
  function touchMove(event: TouchEvent) {
    if (startX === null || startY === null) return
    const dx = event.touches[0].clientX - startX
    const dy = event.touches[0].clientY - startY
    if (!swiping) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) return
      if (Math.abs(dx) < 12) return
      setSwiping(true)
    }
    setOffset(Math.max(-110, Math.min(110, dx)))
  }
  function touchEnd() { if (swiping && offset < -70) remove(); else if (swiping && offset > 70) markRead(); setOffset(0); setStartX(null); setStartY(null); setSwiping(false) }
  return <article class={`message-swipe ${message.read_at ? '' : 'unread'}`} onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd}>
    <div class="swipe-action read-action">Dibaca</div><div class="swipe-action delete-action">Hapus</div>
    <div class="message-card" style={{ transform: `translateX(${offset}px)` }}>
      <div class="message-meta"><span class="badge">● {label}</span><time class="time">{formatDate(message.created_at)}</time></div>
      {(message.text_content || message.url) && <p class="message-body">{linkify([message.text_content, message.url && !message.text_content?.includes(message.url) ? message.url : ''].filter(Boolean).join('\n'))}</p>}
      {images.length > 0 && <div class="image-grid">{images.map((attachment, index) => <button type="button" class="image-preview" key={attachment.attachment_key} title="Klik untuk pratinjau" aria-label={`Buka pratinjau gambar ${index + 1}`} onClick={() => { setLightbox(index); setLbHint('') }}><img loading="lazy" src={`/api/uploads/${attachment.thumbnail_key || attachment.attachment_key}`} alt={`Lampiran gambar ${index + 1}`} /></button>)}</div>}
      <div class="message-status">{message.read_at ? '✓ Dibaca' : 'Belum dibaca'}</div>
      <div class="message-actions">
        {copied && <span class="copy-hint">Disalin!</span>}
        <button class={`pill${copied ? ' copied' : ''}`} title={copyTitle} aria-label={copyTitle} disabled={copyBusy || (!copyText && !copyImageKey)} onClick={copy}>{copied ? <CheckIcon /> : <CopyIcon />} Salin</button>
        {!message.read_at && <button class="pill" title="Tandai sudah dibaca" aria-label="Tandai sudah dibaca" onClick={markRead}><CheckIcon /> Tandai dibaca</button>}
        <button class="pill danger" title="Hapus pesan" aria-label="Hapus pesan" onClick={remove}><TrashIcon /> Hapus</button>
      </div>
    </div>
    {current && <div class="lightbox" role="dialog" aria-modal="true" aria-label={`Pratinjau gambar ${lightbox! + 1} dari ${images.length}`} onClick={() => setLightbox(null)}>
      <div class="lightbox-dialog" onClick={e => e.stopPropagation()}>
        <div class="lightbox-head">
          <span class="lightbox-count">{lightbox! + 1} / {images.length}</span>
          <button class="lightbox-close" onClick={() => setLightbox(null)} aria-label="Tutup pratinjau"><XIcon /></button>
        </div>
        <div class="lightbox-stage">
          {images.length > 1 && <button class="lightbox-nav" onClick={lbPrev} aria-label="Gambar sebelumnya"><ChevronLeftIcon /></button>}
          <img key={current.attachment_key} src={`/api/uploads/${current.attachment_key}`} alt={`Lampiran gambar ${lightbox! + 1}`} />
          {images.length > 1 && <button class="lightbox-nav" onClick={lbNext} aria-label="Gambar berikutnya"><ChevronRightIcon /></button>}
        </div>
        <div class="lightbox-foot">
          <span class="lightbox-hint">{lbHint || ' '}</span>
          <div class="lightbox-actions" role="toolbar" aria-label="Aksi gambar">
            <button class="pill" disabled={lbBusy} onClick={lbDownload}><DownloadIcon /> Unduh</button>
            <button class="pill" disabled={lbBusy} onClick={lbCopy}><CopyIcon /> Salin</button>
            <a class="pill" href={`/api/uploads/${current.attachment_key}`} target="_blank" rel="noreferrer"><ExternalIcon /> Link asli</a>
            {images.length > 1 && <button class="pill" disabled={lbBusy} onClick={lbDownloadAll}><DownloadIcon /> Unduh semua</button>}
            <button class="pill danger" disabled={lbBusy} onClick={lbDelete}><TrashIcon /> Hapus</button>
          </div>
        </div>
      </div>
    </div>}
  </article>
}

/* ---------------- Aside: Devices ---------------- */
function Devices() {
  const [devices, setDevices] = useState<Device[]>([])
  const [code, setCode] = useState('')
  async function load() { setDevices((await api<{ devices: Device[] }>('/api/devices')).devices) }
  useEffect(() => { load() }, [])
  async function createCode() { setCode((await api<{ code: string }>('/api/devices/pair/start', { method: 'POST' })).code) }
  async function revoke(id: string) { await api(`/api/devices/${id}`, { method: 'DELETE' }); load() }
  return <section class="panel">
    <div class="panel-head"><span class="panel-kicker">PERANGKAT</span><button class="pair-trigger" onClick={createCode}><PlusIcon /> Pair baru</button></div>
    {devices.length === 0 ? <p class="panel-note">Belum ada device terdaftar. Pasangkan Chrome Extension untuk mulai.</p> : devices.map(d => {
      const isThis = !d.last_seen_at ? false : Date.now() - new Date(d.last_seen_at).getTime() < 5 * 60 * 1000
      return <div class="device-row" key={d.id}>
        <span class={`device-icon${isThis ? ' now' : ''}`}>{deviceIcon(d.type || d.name)}</span>
        <div class="device-col"><strong>{d.name}</strong><small>{d.type}{d.last_seen_at ? ` • ${formatDate(d.last_seen_at)}` : ''}</small></div>
        <button class="revoke" onClick={() => revoke(d.id)} aria-label={`Cabut akses ${d.name}`}><XIcon /></button>
      </div>
    })}
    {code && <div class="pair-code"><small>KODE PAIRING</small><strong>{code}</strong><small>Berlaku 10 menit</small></div>}
  </section>
}

/* ---------------- Aside: Notifications & tips ---------------- */
function NotificationPanel() {
  const [notifOn, setNotifOn] = useState(false)
  const [soundOn, setSoundOn] = useState(false)
  const [status, setStatus] = useState('Belum aktif di device ini')
  async function enable() {
    try { await enableNotifications(); setNotifOn(true); setStatus('Aktif di device ini') }
    catch (error) { alert(error instanceof Error ? error.message : 'Gagal mengaktifkan notifikasi.') }
  }
  return <section class="panel">
    <span class="panel-kicker">NOTIFIKASI</span>
    <h2>Jangan lewatkan pesan.</h2>
    <p class="lead">Web Push memunculkan pesan baru langsung di layar, bahkan saat PWA tertutup.</p>
    <div class="switch-row"><span>Notifikasi pesan baru</span><button class={`switch${notifOn ? ' on' : ''}`} role="switch" aria-checked={notifOn} onClick={() => setNotifOn(v => !v)}><span class="knob" /></button></div>
    <div class="switch-row"><span>Suara &amp; getar</span><button class={`switch${soundOn ? ' on' : ''}`} role="switch" aria-checked={soundOn} onClick={() => setSoundOn(v => !v)}><span class="knob" /></button></div>
    <button class="notif-btn" onClick={enable}><BellIcon /> Aktifkan notifikasi</button>
    <div class="status-row"><span class={`dot${notifOn ? ' on' : ''}`} />{status}</div>
  </section>
}

function TipsPanel() {
  return <section class="panel tips-panel">
    <span class="panel-kicker">TIPS</span>
    <h2>Pasang di Home Screen.</h2>
    <div class="tip-step"><span class="arrow">→</span><span>Android — menu ⋮ → Tambahkan ke layar utama.</span></div>
    <div class="tip-step"><span class="arrow">→</span><span>iOS — Bagikan → Tambah ke Home Screen.</span></div>
    <div class="tip-step"><span class="arrow">→</span><span>Desktop Chrome — ikon Install di address bar.</span></div>
  </section>
}

/* ---------------- Push ---------------- */
function toBytes(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  return Uint8Array.from(atob((value + padding).replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}
async function enableNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Browser ini belum mendukung notifikasi web.')
  const key = (await api<{ publicKey: string | null }>('/api/push/public-key')).publicKey
  if (!key) throw new Error('VAPID key belum dikonfigurasi.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Izin notifikasi tidak diberikan.')
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) })
  await api('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(subscription) })
}

const FILTERS = [
  { key: 'all', label: 'Semua' },
  { key: 'text', label: 'Catatan' },
  { key: 'link', label: 'Link' },
  { key: 'image', label: 'Gambar' }
] as const

/* ---------------- App ---------------- */
function App() {
  const [user, setUser] = useState<{ email: string } | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [search, setSearch] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [filter, setFilter] = useState<typeof FILTERS[number]['key']>('all')
  const shareParams = new URLSearchParams(location.search)
  const sharedUrl = shareParams.get('url') || ''
  const sharedText = [shareParams.get('text') || shareParams.get('title') || '', sharedUrl].filter(Boolean).join('\n')
  const sharedSuccess = shareParams.get('shared') === '1'
  async function load(query = activeSearch) { const result = await api<{ messages: Message[] }>(`/api/messages${query ? `?q=${encodeURIComponent(query)}` : ''}`); setMessages(result.messages) }
  async function refreshInbox() { try { await load(); setLastUpdated(new Date()); setSyncError(false) } catch { setSyncError(true) } }
  function submitSearch(event: Event) { event.preventDefault(); setActiveSearch(search); window.setTimeout(() => refreshInbox(), 0) }
  useEffect(() => { api<{ user: { email: string } }>('/api/me').then(r => { setUser(r.user); return refreshInbox() }).catch(() => setUser(null)).finally(() => setLoading(false)) }, [])
  useEffect(() => {
    if (!user) return
    const interval = window.setInterval(refreshInbox, 15000)
    window.addEventListener('focus', refreshInbox)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refreshInbox) }
  }, [user])
  const visible = filter === 'all' ? messages : messages.filter(m => (m.type || 'text') === filter)
  if (loading) return <div class="loading">Memuat inbox…</div>
  if (!user) return <Login />
  return <div class="app-shell">
    <header class="topbar">
      <a class="wordmark" href="/">zapzap<span>↯</span></a>
      <div class="account"><span class="email">{user.email}</span><button class="logout" onClick={() => fetch('/auth/logout', { method: 'POST' }).then(() => location.reload())}><LogOutIcon /> Keluar</button></div>
    </header>
    <main class="dashboard">
      <section class="main-column">
        <div class="intro">
          <p class="kicker">Your quiet channel</p>
          <h1>Inbox yang <em>ikut bergerak.</em></h1>
          <p>Pesan dari Chrome Extension muncul di sini — di semua device milikmu, lintas jaringan.</p>
        </div>
        {sharedSuccess && <div class="share-hint"><CheckIcon /> Berhasil dibagikan ke inbox Zapzap.</div>}
        {sharedText && !sharedSuccess && <div class="share-hint">Dibagikan dari device lain. Tinggal cek lalu kirim.</div>}
        <Compose onSent={refreshInbox} initialText={sharedText} />
        {syncError && <div class="sync-warning"><span>Gagal menyinkronkan. Pesanmu aman, coba lagi.</span><button onClick={refreshInbox}>Coba lagi</button></div>}
        <form class="search-box" onSubmit={submitSearch}>
          <SearchIcon />
          <input value={search} onInput={e => setSearch((e.currentTarget as HTMLInputElement).value)} placeholder="Cari teks atau link…" />
          {search && <button class="clear-search" type="button" aria-label="Bersihkan pencarian" onClick={() => { setSearch(''); setActiveSearch(''); window.setTimeout(() => refreshInbox(), 0) }}>×</button>}
          <span class="search-kbd">⌘K</span>
        </form>
        <div class="feed-head">
          <div class="feed-title"><h2>{activeSearch ? `Hasil “${activeSearch}”` : 'Riwayat'}</h2><span class="count">{visible.length} pesan{lastUpdated ? ` · ${lastUpdated.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : ''}</span></div>
          <div class="filters">{FILTERS.map(f => <button type="button" class={`chip${filter === f.key ? ' active' : ''}`} key={f.key} onClick={() => setFilter(f.key)}>{f.label}</button>)}</div>
        </div>
        <div class="feed">
          {visible.length === 0 ? <div class="empty-state">
            <span class="empty-icon"><InboxIcon /></span>
            <strong>{activeSearch ? 'Tidak ada hasil.' : 'Inbox masih kosong.'}</strong>
            <span>{activeSearch ? `Tidak ditemukan pesan untuk “${activeSearch}”. Coba kata kunci lain atau periksa ejaan.` : 'Kirim pesan pertamamu dari Chrome Extension, lalu ambil di sini kapan saja.'}</span>
          </div> : visible.map(message => <MessageCard key={message.id} message={message} refresh={refreshInbox} />)}
        </div>
      </section>
      <aside>
        <Devices />
        <NotificationPanel />
        <TipsPanel />
      </aside>
    </main>
  </div>
}

render(<App />, document.getElementById('app')!)
