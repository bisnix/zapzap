import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { kindOf, shortUrl, type Message, type Tag } from './lib.ts'
import { copyMessage, imagesOf, textOf } from './media.ts'
import type { T } from './i18n.ts'
import { useLinkPreview } from './link.ts'
import { BookmarkIcon, CheckIcon, CopyIcon, EditIcon, ImageIcon, LinkIcon, MoreIcon, NoteIcon, OpenIcon, RestoreIcon, SelectIcon, TagIcon, TrashIcon } from './icons.tsx'

type Props = { message: Message; t: T; time: string; onRead: () => void; onDelete: () => void; onEdit: (text: string) => Promise<void>; onImage: (index: number) => void; onSave: () => void; onRestore: () => void
  selecting: boolean; selected: boolean; onSelect: (range: boolean) => void
  onTag: () => void; onOpenTag: (tag: Tag) => void }

function linkify(value: string, inert: boolean) {
  return value.split(/(https?:\/\/[^\s]+)/g).map((part, index) => /^https?:\/\//.test(part)
    ? <a key={index} href={part} target="_blank" rel="noreferrer" tabIndex={inert ? -1 : undefined}>{part}</a> : part)
}
// Focus once, when the editor appears, with the caret after the existing text.
function focusEnd(area: HTMLTextAreaElement | null) {
  if (!area || area.dataset.focused) return
  area.dataset.focused = 'yes'
  area.focus(); area.setSelectionRange(area.value.length, area.value.length)
}
const host = (value: string) => { try { return new URL(value).hostname.replace(/^www\./, '') } catch { return '' } }

// The link's own picture, small and badged so it never reads as an image card. Without one: the link icon.
function LinkTile({ src }: { src?: string | null }) {
  const [state, setState] = useState<'wait' | 'ok' | 'none'>('wait')
  return <span class={`tile link-tile${state === 'ok' ? ' has-preview' : ''}`}>
    {src && state !== 'none' && <img alt="" loading="lazy" src={`/api/preview/image?src=${encodeURIComponent(src)}`} onLoad={() => setState('ok')} onError={() => setState('none')} />}
    <LinkIcon />
  </span>
}

export function MessageRow({ message, t, time, onRead, onDelete, onEdit, onImage, onSave, onRestore, selecting, selected, onSelect, onTag, onOpenTag }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [menu, setMenu] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  // The three-dot menu closes on a click elsewhere, on Escape, or when Tab leaves it.
  useEffect(() => {
    if (!menu) return
    const outside = (event: Event) => { if (!actions.current?.contains(event.target as Node)) setMenu(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(false); actions.current?.querySelector<HTMLElement>('.more-button')?.focus() } }
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [menu])
  // Open upward when there is no room below; on a very short screen, scroll inside the panel.
  useLayoutEffect(() => {
    const panel = actions.current?.querySelector<HTMLElement>('.row-more')
    if (!panel) return
    panel.classList.remove('up'); panel.style.maxHeight = ''
    if (!menu) return
    const box = panel.getBoundingClientRect()
    // On phones the composer covers the foot of the screen.
    const floor = (document.querySelector('.compose-bar')?.getBoundingClientRect().top || window.innerHeight) - 8
    if (box.bottom <= floor) return
    const header = document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0
    const above = actions.current!.getBoundingClientRect().top - header - 8
    const below = floor - box.top
    if (above > below) panel.classList.add('up')
    if (Math.max(above, below) < box.height) panel.style.maxHeight = `${Math.max(above, below)}px`
  }, [menu])
  function leaveMenu(event: FocusEvent) {
    // Safari does not focus a tapped button, so "focus went nowhere" is not a reason to close.
    if (event.relatedTarget && !actions.current?.contains(event.relatedTarget as Node)) setMenu(false)
  }
  const [copied, setCopied] = useState(false)
  const [offset, setOffset] = useState(0)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const editing = draft !== null
  const start = useRef<{ x: number; y: number; swiping: boolean } | null>(null)
  const press = useRef({ timer: 0, x: 0, y: 0, fired: false })
  const kind = kindOf(message)
  const endPress = () => window.clearTimeout(press.current.timer)
  useEffect(() => endPress, [])
  const images = imagesOf(message)
  const text = textOf(message)
  const trashed = Boolean(message.trashed_at)
  const saved = Boolean(message.saved_at)
  const unread = !trashed && !message.read_at
  const url = kind === 'link' ? message.url || message.text_content?.trim() || '' : ''
  const imageLabel = images.length === 1 ? t('oneImage') : t('nImages', { n: images.length })
  // A note or a sent tab's title stays as written. A bare address shows the page's own title instead.
  const note = kind === 'link' && message.text_content && message.text_content.trim() !== url ? message.text_content : ''
  const bare = Boolean(url) && !note
  const row = useRef<HTMLElement>(null)
  const preview = useLinkPreview(url, row)
  // The stored title is there at once; the preview covers cards not looked up yet.
  const pageTitle = message.page_title || preview?.title
  const title = note || text || t('image')
  const details = [url && host(url), images.length && imageLabel, time, message.sender_name || t('webApp')].filter(Boolean).join(' · ')

  async function copy() {
    try { await copyMessage(message); setCopied(true); window.setTimeout(() => setCopied(false), 1600) } catch { /* clipboard refused */ }
  }
  // An image or a link still has something to show without text; a note does not.
  const canSave = !saving && Boolean(draft?.trim() || message.type === 'image' || message.url)
  function edit() { setDraft(message.text_content || ''); setFailed(false) }
  async function save() {
    if (!canSave || draft === null) return
    setSaving(true); setFailed(false)
    try { await onEdit(draft); setDraft(null) } catch { setFailed(true) } finally { setSaving(false) }
  }
  function editorKey(event: KeyboardEvent) {
    if (event.key === 'Escape') setDraft(null)
    else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void save() }
  }
  function touchStart(event: TouchEvent) {
    press.current.fired = false
    if (editing || selecting || (event.target as HTMLElement).closest('.row-actions')) return
    const { clientX: x, clientY: y } = event.touches[0]
    // Holding a card starts selecting. An opened card keeps the usual hold-to-select-text.
    if (!expanded && event.touches.length === 1) press.current = { x, y, fired: false, timer: window.setTimeout(() => {
      press.current.fired = true; start.current = null; setOffset(0); setMenu(false); onSelect(false)
    }, 500) }
    if (!trashed) start.current = { x, y, swiping: false }
  }
  function touchMove(event: TouchEvent) {
    if (Math.hypot(event.touches[0].clientX - press.current.x, event.touches[0].clientY - press.current.y) > 8) endPress()
    const from = start.current
    if (!from) return
    const dx = event.touches[0].clientX - from.x; const dy = event.touches[0].clientY - from.y
    if (!from.swiping) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { start.current = null; return }
      if (Math.abs(dx) < 12) return
      from.swiping = true
      setMenu(false)
    }
    setOffset(Math.max(-104, Math.min(unread ? 104 : 0, dx)))
  }
  function touchEnd(event: TouchEvent) {
    endPress()
    // Lifting the finger after a hold must not also tap what is under it.
    if (press.current.fired) { event.preventDefault(); press.current.fired = false }
    else if (offset < -70) onDelete()
    else if (offset > 70) onRead()
    setOffset(0); start.current = null
  }
  // While selecting, a tap anywhere on the card picks it: no links, no images.
  function pick(event: MouseEvent) {
    if (!selecting) return
    event.preventDefault(); event.stopPropagation(); onSelect(event.shiftKey)
  }
  function toggle(event: Event) {
    if (editing || (event.target as HTMLElement).closest('a,button') || window.getSelection()?.toString()) return
    setExpanded(value => !value)
  }

  return <article ref={row} data-id={message.id} class={`row${bare ? ' bare-link' : ''}${unread ? ' unread' : ''}${expanded ? ' expanded' : ''}${editing ? ' editing' : ''}${menu ? ' menu' : ''}${selected ? ' selected' : ''}`} onClickCapture={pick} onContextMenu={event => { if (selecting || press.current.fired) event.preventDefault() }} onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd} onTouchCancel={touchEnd}>
    {offset !== 0 && <div class={`swipe ${offset < 0 ? 'swipe-delete' : 'swipe-read'}`}>{offset < 0 ? <><TrashIcon />{t('remove')}</> : <><CheckIcon />{t('markRead')}</>}</div>}
    <div class="row-body" style={offset ? { transform: `translateX(${offset}px)` } : undefined}>
      {kind === 'link' && url ? <LinkTile key={preview?.image || url} src={preview?.image} /> : <span class="tile">{kind === 'link' ? <LinkIcon /> : kind === 'image' ? <ImageIcon /> : <NoteIcon />}</span>}
      <div class="row-main" tabIndex={0} role={selecting ? 'checkbox' : undefined} aria-checked={selecting ? selected : undefined} aria-expanded={selecting ? undefined : expanded} onClick={toggle} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); if (selecting) onSelect(event.shiftKey); else setExpanded(value => !value) } }}>
        {selecting || draft === null ? bare ? <div class="row-title"><a class={pageTitle ? 'page-title' : 'short-url'} href={url} target="_blank" rel="noreferrer" tabIndex={selecting ? -1 : undefined}>{pageTitle || shortUrl(url)}</a></div>
          : <div class="row-title">{linkify(title, selecting)}</div> : <form class="editor" onSubmit={event => { event.preventDefault(); void save() }}>
          <textarea ref={focusEnd} aria-label={t('messageLabel')} placeholder={t('addNote')} value={draft} rows={3} maxLength={10000} onInput={event => setDraft(event.currentTarget.value)} onKeyDown={editorKey} />
          {failed && <p class="error" role="alert">{t('editFailed')}</p>}
          <div><button type="button" class="action tap" onClick={() => setDraft(null)}>{t('cancel')}</button><button class="primary tap" disabled={!canSave}>{t('save')}</button></div>
        </form>}
        <div class="row-sub">{saved && <span class="saved-mark" role="img" aria-label={t('saved')}><BookmarkIcon /></span>}{details}
          {message.tags?.map(tag => trashed ? <span class="row-tag" key={tag.id}> #{tag.name}</span>
            : <button type="button" class="row-tag" key={tag.id} tabIndex={selecting ? -1 : undefined} onClick={() => onOpenTag(tag)}>#{tag.name}</button>)}
        </div>
        {images.length > 0 && <div class="row-images">{images.map((image, index) => <button type="button" class="tap" key={image.attachment_key} tabIndex={selecting ? -1 : undefined} aria-label={`${t('openImages')} ${index + 1}`} onClick={() => onImage(index)}>
          <img loading="lazy" src={`/api/uploads/${image.thumbnail_key || image.attachment_key}`} alt={t('imageN', { n: index + 1 })} />
        </button>)}</div>}
      </div>
      <div class="row-actions" ref={actions} onFocusOut={leaveMenu}>
        {selecting && <span class="pick-mark" aria-hidden="true">{selected && <CheckIcon />}</span>}
        <button type="button" class={`copy tap${copied ? ' copied' : ''}`} aria-label={t('copy')} title={t('copy')} onClick={copy}>{copied ? <CheckIcon /> : <CopyIcon />}<span aria-live="polite">{t(copied ? 'copied' : 'copy')}</span></button>
        <button type="button" class="more-button tap" aria-label={t('moreActions')} aria-expanded={menu} onClick={() => setMenu(value => !value)}><MoreIcon /></button>
        <div class="row-more" onClick={() => setMenu(false)}>
          {url && <a class="action tap open-action" href={url} target="_blank" rel="noreferrer"><OpenIcon />{t('open')}</a>}
          <button type="button" class="action tap" onClick={() => onSelect(false)}><SelectIcon />{t('select')}</button>
          {trashed ? <button type="button" class="action tap" onClick={onRestore}><RestoreIcon />{t('restore')}</button> : <>
            {unread && <button type="button" class="action tap" onClick={onRead}><CheckIcon />{t('markRead')}</button>}
            <button type="button" class="action tap" onClick={onTag}><TagIcon />{t('tag')}</button>
            <button type="button" class="action tap" onClick={onSave}><BookmarkIcon />{t(saved ? 'unsave' : 'saveCard')}</button>
            <button type="button" class="action tap" onClick={edit}><EditIcon />{t('edit')}</button>
            <button type="button" class="action danger tap" onClick={onDelete}><TrashIcon />{t('remove')}</button>
          </>}
        </div>
      </div>
    </div>
  </article>
}
