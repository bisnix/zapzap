import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './styles.css'
import { between, createDeleter, dayKey, joinedText, kindOf, loadPages, newlyTagged, saveAutoSave, storedAutoSave, type Kind, type Message, type Tag } from './lib.ts'
import { api, writeText } from './media.ts'
import { saveLang, storedLang, translator, type Key, type Lang, type T } from './i18n.ts'
import { Compose } from './compose.tsx'
import { MessageRow } from './message.tsx'
import { SelectBar, type BulkAction } from './select-bar.tsx'
import { TagHead, TagList, TagPicker, type TagCount } from './tags.tsx'
import { Lightbox } from './lightbox.tsx'
import { Settings } from './settings.tsx'
import { BackIcon, BookmarkIcon, GearIcon, GoogleIcon, Logo, SearchIcon, TagIcon } from './icons.tsx'

type Filter = Kind | 'all' | 'saved'
type View = 'inbox' | 'saved' | 'trash' | 'tags' | `tag:${string}`
const FILTERS: Array<[Filter, Key]> = [['all', 'all'], ['text', 'notes'], ['link', 'links'], ['image', 'images'], ['saved', 'saved']]

function useWide() {
  const [query] = useState(() => window.matchMedia('(min-width: 760px)'))
  const [wide, setWide] = useState(query.matches)
  useEffect(() => {
    const update = () => setWide(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return wide
}

function Login({ t }: { t: T }) {
  return <main class="login-shell">
    <section class="login-main">
      <Logo />
      <div class="login-copy">
        <p class="kicker">{t('loginKicker')}</p>
        <h1>{t('loginTitle1')}<br />{t('loginTitle2')}</h1>
        <p class="lede">{t('loginLede')}</p>
        <a class="google" href="/auth/google"><GoogleIcon /> {t('google')}</a>
      </div>
      <div class="login-foot"><span>{t('loginOnly')}</span><span>{t('noPassword')}</span><span>{t('private')}</span></div>
    </section>
    <aside class="login-art" aria-hidden="true">
      <div class="sample">Cold brew 1:8, 16 h.</div>
      <div class="sample">https://kopi.example/cold-brew</div>
      <div class="sample"><div class="sample-image" /></div>
    </aside>
  </main>
}

type Toast = { key: Key; n?: number; undo?: () => void }

// While an image or Settings is open, Back closes it instead of leaving the app.
function useBackClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    history.pushState({ layer: true }, '')
    window.addEventListener('popstate', close)
    return () => {
      window.removeEventListener('popstate', close)
      if (history.state?.layer) history.back()
    }
  }, [open])
}

function App() {
  const [lang, setLang] = useState<Lang>(storedLang)
  const t = useMemo(() => translator(lang), [lang])
  const wide = useWide()
  const [user, setUser] = useState<{ email: string } | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [syncError, setSyncError] = useState(false)
  const [search, setSearch] = useState('')
  const [searching, setSearching] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [trash, setTrash] = useState(false)
  const [asking, setAsking] = useState(false)
  // Tags work as folders: 'list' shows them all, a tag shows its cards.
  const [folder, setFolder] = useState<'list' | Tag | null>(null)
  const [tags, setTags] = useState<TagCount[] | null>(null)
  // The cards being tagged, as a copy: one may leave the list while the panel is open.
  const [tagging, setTagging] = useState<Message[] | null>(null)
  const [autoSave, setAutoSave] = useState(storedAutoSave)
  // The tagged cards as they were and as they are now, and the tag requests still on the way.
  const session = useRef({ before: [] as Message[], after: [] as Message[], work: Promise.resolve() })
  const openTag = folder && folder !== 'list' ? folder : null
  const [loaded, setLoaded] = useState<View>('inbox')
  const [settings, setSettings] = useState(false)
  const [viewer, setViewer] = useState<{ id: string; index: number } | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef(0)
  const [pending, setPending] = useState<string[]>([])
  const [more, setMore] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sharedSent, setSharedSent] = useState(false)
  // null: not selecting.
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [busy, setBusy] = useState(false)
  const selecting = selected !== null
  const anchor = useRef('')
  const pages = useRef(1)
  const latest = useRef(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const query = useRef('')
  query.current = search.trim()
  const view: View = trash ? 'trash' : openTag ? `tag:${openTag.id}` : folder ? 'tags' : filter === 'saved' ? 'saved' : 'inbox'
  const viewRef = useRef<View>(view)
  viewRef.current = view
  const [params] = useState(() => new URLSearchParams(location.search))
  const sharedText = [params.get('text') || params.get('title') || '', params.get('url') || ''].filter(Boolean).join('\n')
  const shared = params.get('shared') === '1'

  const locale = lang === 'id' ? 'id-ID' : 'en-GB'
  const time = (value: string) => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

  function say(next: Toast) {
    window.clearTimeout(toastTimer.current)
    setToast(next)
    toastTimer.current = window.setTimeout(() => setToast(null), 5000)
  }
  const unhide = (id: string) => setHidden(value => { const next = new Set(value); next.delete(id); return next })

  const forget = (id: string) => setPending(value => value.filter(other => other !== id))

  const deleter = useMemo(() => createDeleter(async id => {
    forget(id)
    try {
      await api(`/api/messages/${id}`, { method: 'DELETE', keepalive: true })
      // Drop it from the list in hand and stop hiding it, so it can show in Trash.
      latest.current++
      setMessages(value => value.filter(message => message.id !== id))
      unhide(id)
      void refresh()
    } catch { unhide(id); say({ key: 'deleteFailed' }) }
  }), [])

  async function refresh() {
    const asked = query.current
    const shownView = viewRef.current
    const run = ++latest.current
    try {
      if (shownView === 'tags' || shownView.startsWith('tag:')) await loadTags()
      if (shownView === 'tags') { setLoaded(shownView); setSyncError(false); return }
      const result = await loadPages<Message>(before => {
        const params = new URLSearchParams()
        if (asked) params.set('q', asked)
        if (shownView.startsWith('tag:')) params.set('tag', shownView.slice(4))
        else if (shownView !== 'inbox') params.set('view', shownView)
        if (before) { params.set('before', (shownView === 'trash' ? before.trashed_at : before.created_at)!); params.set('beforeId', before.id) }
        return api(`/api/messages?${params}`)
      }, pages.current)
      if (run !== latest.current || asked !== query.current || shownView !== viewRef.current) return
      setLoaded(shownView); setMessages(result.messages); setMore(result.more); setSyncError(false)
    } catch { setSyncError(true) }
  }
  async function loadOlder() {
    setLoadingOlder(true); pages.current += 1
    await refresh()
    setLoadingOlder(false)
  }
  // Back closes one thing at a time, the one on top first.
  const layers = useRef({ tagging: false, selecting, viewer: false, settings, trash, folder })
  layers.current = { tagging: Boolean(tagging), selecting, viewer: Boolean(viewer), settings, trash, folder }
  useBackClose(Boolean(tagging || settings || viewer || trash || selecting || folder), () => {
    const now = layers.current
    const depth = [now.tagging, now.selecting, now.viewer, now.settings, now.trash].filter(Boolean).length + (now.folder ? now.folder === 'list' ? 1 : 2 : 0)
    if (now.tagging) closer.current()
    else if (now.selecting) setSelected(null)
    else if (now.viewer) setViewer(null)
    else if (now.settings) setSettings(false)
    else if (now.trash) closeTrash()
    else showFolder(now.folder === 'list' ? null : 'list')
    if (depth > 1) history.pushState({ layer: true }, '')
  })
  function showFolder(next: 'list' | Tag | null) { setSelected(null); pages.current = 1; setSearch(''); setFolder(next); window.scrollTo(0, 0) }
  async function loadTags() { setTags((await api<{ tags: TagCount[] }>('/api/tags')).tags) }
  function openTrash() { setSelected(null); deleter.flush(); pages.current = 1; setSettings(false); setSearch(''); setTrash(true); window.scrollTo(0, 0) }
  function closeTrash() { setSelected(null); if (layers.current.trash) pages.current = 1; setTrash(false); setAsking(false) }
  function choose(next: Filter) { if (next !== filter || folder) setSelected(null); if (folder) { setFolder(null); pages.current = 1 } if ((next === 'saved') !== (filter === 'saved')) pages.current = 1; setFilter(next) }

  useEffect(() => { document.documentElement.lang = lang; saveLang(lang) }, [lang])
  useEffect(() => { api<{ user: { email: string } }>('/api/me').then(result => setUser(result.user)).catch(() => setUser(null)).finally(() => setLoading(false)) }, [])
  useEffect(() => {
    if (!user) return
    const wait = window.setTimeout(refresh, search ? 250 : 0)
    const interval = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(wait); window.clearInterval(interval); window.removeEventListener('focus', refresh) }
  }, [user, search, view])
  useEffect(() => {
    const leave = () => deleter.flush()
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setSearching(true)
      window.setTimeout(() => searchRef.current?.focus(), 0)
    }
    window.addEventListener('pagehide', leave)
    document.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pagehide', leave); document.removeEventListener('keydown', onKey) }
  }, [])

  function remove(id: string) {
    setViewer(null)
    setHidden(value => new Set(value).add(id))
    deleter.remove(id)
    setPending(value => [...value.filter(other => other !== id), id])
    setToast(null)
  }
  function undo() {
    const id = deleter.undo()
    if (id) { unhide(id); forget(id) }
  }
  function sent() {
    // A shared draft lives in the address; drop it once sent so a reload can't send it twice.
    if (location.search) history.replaceState(history.state, '', location.pathname)
    setSharedSent(true); setFolder(null); setFilter('all'); say({ key: 'sent' }); void refresh()
  }
  async function markRead(id: string) {
    try { await api(`/api/messages/${id}/read`, { method: 'PATCH' }); await refresh() } catch { say({ key: 'actionFailed' }) }
  }

  async function act(path: string, method: string, body?: unknown, done?: Key) {
    try {
      await api(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
      if (done) say({ key: done })
      await refresh()
    } catch { say({ key: 'actionFailed' }) }
  }

  function focusRow(index: number) {
    const rows = document.querySelectorAll('.row')
    const next = rows[Math.max(0, Math.min(index, rows.length - 1))]?.querySelector<HTMLElement>('.more-button')
    ;(next ?? document.querySelector<HTMLElement>('.filters [aria-pressed="true"], .trash-head button'))?.focus()
  }
  const rowIndex = (id: string) => [...document.querySelectorAll<HTMLElement>('.row')].findIndex(row => row.dataset.id === id)

  function endSelect() {
    const index = rowIndex(anchor.current)
    setSelected(null)
    requestAnimationFrame(() => focusRow(index))
  }
  function select(id: string, range: boolean, order: string[]) {
    // Pending single deletes are sent first, so their Undo never mixes with the one for a selection.
    if (!selecting) { deleter.flush(); setToast(null); setSettings(false); requestAnimationFrame(() => document.querySelector<HTMLElement>(`.row[data-id="${id}"] .row-main`)?.focus()) }
    const from = anchor.current
    anchor.current = id
    setSelected(value => {
      const next = new Set(value)
      if (value && range) between(order, from, id).forEach(other => next.add(other))
      else if (!next.delete(id)) next.add(id)
      return next
    })
  }

  // The server takes up to 500 ids at once.
  async function send(action: BulkAction, ids: string[]) {
    const done: string[] = []
    for (let at = 0; at < ids.length; at += 500) {
      const result = await api<{ done: string[] }>('/api/messages/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ids: ids.slice(at, at + 500) }) })
      done.push(...result.done)
    }
    return done
  }
  async function bulk(action: BulkAction, chosen: Message[]) {
    // Only the cards this changes, so that Undo leaves the others as they were.
    const ids = chosen.filter(message => action === 'save' ? !message.saved_at : action === 'read' ? !message.read_at : true).map(message => message.id)
    if (!ids.length) return endSelect()
    const index = Math.min(...chosen.map(message => rowIndex(message.id)))
    setBusy(true)
    try {
      const done = await send(action, ids)
      const failed = ids.filter(id => !done.includes(id))
      const stamp = new Date().toISOString()
      latest.current++
      setMessages(value => action === 'delete' || action === 'restore' ? value.filter(message => !done.includes(message.id))
        : value.map(message => !done.includes(message.id) ? message : action === 'read' ? { ...message, read_at: stamp } : { ...message, saved_at: action === 'save' ? stamp : null }))
      const reverse: Partial<Record<BulkAction, BulkAction>> = { delete: 'restore', save: 'unsave', unsave: 'save' }
      const back = reverse[action]
      const said: Record<BulkAction, Key> = { delete: 'deletedN', restore: 'restoredN', save: 'savedN', unsave: 'unsavedN', read: 'markedRead' }
      if (failed.length) { setSelected(new Set(failed)); say({ key: 'partFailed', n: failed.length }) }
      else {
        setSelected(null)
        requestAnimationFrame(() => focusRow(index))
        say({ key: said[action], n: done.length, undo: back && (() => void send(back, done).then(restored => { if (restored.length < done.length) say({ key: 'partFailed', n: done.length - restored.length }) }, () => say({ key: 'actionFailed' })).then(refresh)) })
      }
    } catch { say({ key: 'actionFailed' }) }
    setBusy(false)
    await refresh()
  }
  async function copyAll(chosen: Message[]) {
    try { await writeText(joinedText(chosen)); setSelected(null); say({ key: 'copiedN', n: chosen.filter(message => joinedText([message])).length }) } catch { say({ key: 'copyFailed' }) }
  }

  useEffect(() => {
    if (!selecting) return
    // The tag panel handles its own Escape.
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('.tag-picker')) endSelect() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [selecting])

  // Saving takes a card out of the inbox, unsaving takes it out of Saved: move it at once, with Undo.
  async function setSaved(id: string, saved: boolean, undoing = false) {
    const card = document.activeElement?.closest('.row')
    const index = card ? [...document.querySelectorAll('.row')].indexOf(card) : -1
    latest.current++
    setMessages(value => value.map(message => message.id === id ? { ...message, saved_at: saved ? new Date().toISOString() : null } : message))
    // A keyboard user carries on from the card that took its place.
    if (card) requestAnimationFrame(() => { if (!card.isConnected) focusRow(index) })
    try {
      await api(`/api/messages/${id}/saved`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved }) })
      if (undoing) setToast(null)
      else say({ key: saved ? 'movedToSaved' : 'backInInbox', undo: () => void setSaved(id, !saved, true) })
    } catch { say({ key: 'actionFailed' }) }
    await refresh()
  }

  function startTagging(cards: Message[]) {
    setTagging(cards)
    session.current = { before: cards, after: cards, work: Promise.resolve() }
    loadTags().catch(() => say({ key: 'actionFailed' }))
  }
  function toggleTag(name: string, id: string | null, add: boolean) {
    return session.current.work = session.current.work.then(() => applyTag(name, id, add))
  }
  async function applyTag(name: string, id: string | null, add: boolean) {
    const now = session.current
    const ids = tagging!.map(card => card.id)
    try {
      const result = await api<{ done: string[]; added: Tag[] }>('/api/messages/tags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, add: add ? [name] : [], remove: add || !id ? [] : [id] }) })
      const change = (card: Message) => {
        if (!result.done.includes(card.id)) return card
        const others = (card.tags ?? []).filter(tag => tag.id !== (add ? result.added[0]?.id : id))
        return { ...card, tags: add ? [...others, ...result.added].sort((a, b) => a.name.localeCompare(b.name)) : others }
      }
      now.after = now.after.map(change)
      latest.current++
      setMessages(value => value.map(change))
      setTagging(value => value && value.map(change))
      await loadTags()
      if (result.done.length < ids.length) say({ key: 'actionFailed' })
    } catch { say({ key: 'actionFailed' }) }
  }
  async function closeTagging() {
    const id = tagging?.[0]?.id ?? ''
    const now = session.current
    const wasSelecting = layers.current.selecting
    setTagging(null)
    // A tick made just before closing is still on its way.
    await now.work
    const moved = autoSave ? await moveTagged(newlyTagged(now.before, now.after)) : false
    void refresh()
    if (moved && wasSelecting) setSelected(null)
    // Back to the card it was opened from, or the one that took its place.
    if (!wasSelecting || moved) { const index = rowIndex(id); requestAnimationFrame(() => focusRow(index)) }
  }
  async function moveTagged(cards: ReturnType<typeof newlyTagged>) {
    if (!cards.length) return false
    try {
      const done = await send('save', cards.map(card => card.id))
      const stamp = new Date().toISOString()
      latest.current++
      setMessages(value => value.map(message => done.includes(message.id) ? { ...message, saved_at: stamp } : message))
      const moved = cards.filter(card => done.includes(card.id))
      if (moved.length < cards.length) say({ key: 'actionFailed' })
      else say({ key: moved.length > 1 ? 'savedN' : 'movedToSaved', n: moved.length, undo: () => void unmoveTagged(moved) })
      return true
    } catch { say({ key: 'actionFailed' }); return false }
  }
  // Undo puts the cards back in the inbox and takes off the tags just added.
  async function unmoveTagged(cards: ReturnType<typeof newlyTagged>) {
    try {
      await send('unsave', cards.map(card => card.id))
      for (const tag of new Set(cards.flatMap(card => card.tags))) {
        const ids = cards.filter(card => card.tags.includes(tag)).map(card => card.id)
        for (let at = 0; at < ids.length; at += 500) await api('/api/messages/tags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ids.slice(at, at + 500), add: [], remove: [tag] }) })
      }
    } catch { say({ key: 'actionFailed' }) }
    await refresh()
  }
  const closer = useRef(() => {})
  closer.current = () => void closeTagging()
  async function renameTag(tag: Tag, name: string) {
    try {
      await api(`/api/tags/${tag.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
      setFolder({ id: tag.id, name }); await refresh()
      return true
    } catch (error) { say({ key: error instanceof Error && error.message === 'name_taken' ? 'tagTaken' : 'actionFailed' }); return false }
  }
  async function deleteTag(tag: Tag) {
    try { await api(`/api/tags/${tag.id}`, { method: 'DELETE' }); showFolder('list'); say({ key: 'tagDeleted' }); await loadTags() } catch { say({ key: 'actionFailed' }) }
  }

  async function edit(id: string, text: string) {
    await api(`/api/messages/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
    await refresh()
  }

  if (loading) return <div class="loading">{t('loading')}</div>
  if (!user) return <Login t={t} />

  // Until the chosen list arrives, show nothing rather than the cards of the last one.
  const ready = loaded === view
  // The server leaves these out too; this covers the moment before it has answered.
  const belongs = (message: Message) => view === 'saved' ? Boolean(message.saved_at) : openTag ? Boolean(message.tags?.some(tag => tag.id === openTag.id))
    : view === 'trash' || Boolean(search.trim()) || !message.saved_at
  const present = ready && view !== 'tags' ? messages.filter(message => !hidden.has(message.id) && belongs(message)) : []
  const visible = present.filter(message => view !== 'inbox' || filter === 'all' || kindOf(message) === filter)
  const unread = present.filter(message => !message.read_at && !message.saved_at).length
  // What the actions apply to: chosen cards that are on screen now.
  const chosen = selected ? visible.filter(message => selected.has(message.id)) : []
  const order = visible.map(message => message.id)
  const groups: Array<{ key: string; rows: Message[] }> = []
  for (const message of visible) {
    const key = dayKey(new Date((view === 'trash' && message.trashed_at) || message.created_at))
    if (groups[groups.length - 1]?.key !== key) groups.push({ key, rows: [] })
    groups[groups.length - 1].rows.push(message)
  }
  const groupName = (key: string) => key === 'today' ? t('today') : key === 'yesterday' ? t('yesterday')
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T00:00:00`))
  const viewed = viewer && present.find(message => message.id === viewer.id)
  const emptyTitle: Key = search ? 'nothing' : openTag ? 'tagEmpty' : view === 'trash' ? 'trashEmpty' : view === 'saved' ? 'savedEmpty' : filter !== 'all' ? 'nothing' : 'emptyTitle'
  const emptyHint: Key | null = search ? 'tryAnother' : view === 'trash' || openTag ? null : view === 'saved' ? 'savedHint' : filter !== 'all' ? 'tryAnother' : 'emptyText'
  // Pending deletes keep their Undo on screen; only a failure message may cover it.
  const shown: Toast | null = toast && toast.key !== 'sent' ? toast
    : pending.length ? { key: pending.length > 1 ? 'deletedN' : 'deleted' } : toast

  const searchField = <label class="search">
    <SearchIcon />
    <input ref={searchRef} type="search" aria-label={t('search')} placeholder={t('search')} value={search} onInput={event => { pages.current = 1; setSearch(event.currentTarget.value) }} />
    {wide && <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}
  </label>

  return <div class={`app${selecting ? ' selecting' : ''}`}>
    <header class="top">
      <a href="/" class="home"><Logo /></a>
      {wide && searchField}
      <div class="top-actions">
        {!wide && <button type="button" class="icon-button tap" aria-label={t('searchButton')} aria-expanded={searching} onClick={() => { setSearching(!searching); setSearch(''); pages.current = 1 }}><SearchIcon /></button>}
        <button type="button" class="icon-button tap" aria-label={t('settings')} title={t('settings')} aria-expanded={settings} onClick={() => { setSelected(null); setSettings(!settings) }}><GearIcon /></button>
      </div>
    </header>
    <main class="content">
      {!wide && searching && searchField}
      {shared && <div class="notice">{t('shared')}</div>}
      {sharedText && !shared && !sharedSent && <div class="notice">{t('sharedDraft')}</div>}
      {/* Hidden, not removed, so a half-written message survives a visit to Trash. */}
      <div hidden={trash}><Compose t={t} wide={wide} initialText={sharedText} onSent={sent} /></div>
      {syncError && <div class="notice warning"><span>{t('syncFailed')}</span><button type="button" class="text-button" onClick={refresh}>{t('retry')}</button></div>}
      {trash ? <div class="trash-head">
        <div><button type="button" class="icon-button tap" aria-label={t('back')} onClick={closeTrash}><BackIcon /></button><h1>{t('trash')}</h1>
          {!asking && <button type="button" class="text-button danger tap" onClick={() => setAsking(true)}>{t('emptyTrash')}</button>}</div>
        <p>{t('trashNote')}</p>
        {asking && <div class="notice warning" role="alert"><span>{t('emptyTrashAsk')}</span>
          <button type="button" class="text-button tap" onClick={() => setAsking(false)}>{t('cancel')}</button>
          <button type="button" class="text-button danger tap" onClick={() => { setAsking(false); void act('/api/trash', 'DELETE', undefined, 'trashEmptied') }}>{t('emptyTrash')}</button></div>}
      </div> : openTag ? <TagHead key={openTag.id} t={t} name={openTag.name} onBack={() => showFolder('list')} onRename={name => renameTag(openTag, name)} onDelete={() => deleteTag(openTag)} />
      : folder ? <TagList t={t} tags={tags} search={search} onOpen={showFolder} onBack={() => showFolder(null)} />
      : <div class="inbox-head">
        <div><h1>Inbox</h1>{view === 'inbox' && <span>{unread ? t('unread', { n: unread }) : t('allRead')}</span>}</div>
        <div class="filters">{FILTERS.map(([value, name]) => <button type="button" key={value} class={value === 'saved' ? 'tap icon-only apart' : 'tap'} aria-pressed={filter === value} aria-label={t(name)} title={t(name)} onClick={() => choose(value)}>{value === 'saved' ? <BookmarkIcon /> : t(name)}</button>)}
          <button type="button" class="tap icon-only" aria-label={t('tags')} title={t('tags')} onClick={() => showFolder('list')}><TagIcon /></button></div>
      </div>}
      {groups.map(group => <section key={group.key}>
        <h2 class="day">{groupName(group.key)}</h2>
        {group.rows.map(message => <MessageRow key={message.id} message={message} t={t}
          onTag={() => startTagging([message])} onOpenTag={showFolder}
          selecting={selecting} selected={Boolean(selected?.has(message.id))} onSelect={range => select(message.id, range, order)}
          time={group.key === 'today' || group.key === 'yesterday' ? time(message.created_at) : dateTime(message.created_at)}
          onRead={() => markRead(message.id)} onDelete={() => remove(message.id)} onEdit={text => edit(message.id, text)} onImage={index => setViewer({ id: message.id, index })}
          onSave={() => setSaved(message.id, !message.saved_at)}
          onRestore={() => act(`/api/messages/${message.id}/restore`, 'POST', undefined, 'restored')} />)}
      </section>)}
      {ready && more && view !== 'tags' && <button type="button" class="chip-line load-older tap" disabled={loadingOlder} onClick={loadOlder}>{t(loadingOlder ? 'loading' : 'loadOlder')}</button>}
      {ready && view !== 'tags' && !visible.length && <div class="empty">
        <strong>{t(emptyTitle)}</strong>
        {emptyHint && t(emptyHint)}
      </div>}
    </main>
    {settings && <Settings t={t} wide={wide} lang={lang} onLang={setLang} email={user.email} autoSave={autoSave} onAutoSave={on => { saveAutoSave(on); setAutoSave(on) }} format={dateTime} onClose={() => setSettings(false)} onTrash={openTrash} />}
    {viewed && viewer && <Lightbox message={viewed} start={viewer.index} t={t} onClose={() => setViewer(null)} onDelete={viewed.trashed_at ? undefined : () => remove(viewed.id)} />}
    {selecting && <SelectBar t={t} count={chosen.length} total={visible.length} trash={trash} busy={busy}
      allSaved={chosen.length > 0 && chosen.every(message => message.saved_at)} unread={chosen.some(message => !message.read_at)} text={Boolean(joinedText(chosen))}
      onTag={() => startTagging(chosen)} onAll={() => setSelected(new Set(order))} onAction={action => void bulk(action, chosen)} onCopy={() => void copyAll(chosen)} onClose={endSelect} />}
    {tagging && <TagPicker t={t} tags={tags} cards={tagging} onToggle={toggleTag} onClose={() => closer.current()} />}
    {shown && <div class="toast rise" role="status">
      <span>{t(shown.key, { n: shown.n ?? pending.length })}</span>
      {shown.undo && <button type="button" class="tap" onClick={() => { setToast(null); shown.undo!() }}>{t('undo')}</button>}
      {(shown.key === 'deleted' || shown.key === 'deletedN') && pending.length > 0 && <button type="button" class="tap" onClick={undo}>{t('undo')}</button>}
    </div>}
  </div>
}

render(<App />, document.getElementById('app')!)
