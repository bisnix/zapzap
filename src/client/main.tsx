import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './styles.css'
import { createDeleter, dayKey, kindOf, loadPages, type Kind, type Message } from './lib.ts'
import { api } from './media.ts'
import { saveLang, storedLang, translator, type Key, type Lang, type T } from './i18n.ts'
import { Compose } from './compose.tsx'
import { MessageRow } from './message.tsx'
import { Lightbox } from './lightbox.tsx'
import { Settings } from './settings.tsx'
import { BackIcon, BookmarkIcon, GearIcon, GoogleIcon, Logo, SearchIcon } from './icons.tsx'

type Filter = Kind | 'all' | 'saved'
type View = 'inbox' | 'saved' | 'trash'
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

type Toast = { key: Key; undo?: () => void }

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
  const pages = useRef(1)
  const latest = useRef(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const query = useRef('')
  query.current = search.trim()
  const view: View = trash ? 'trash' : filter === 'saved' ? 'saved' : 'inbox'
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
      const result = await loadPages<Message>(before => {
        const params = new URLSearchParams()
        if (asked) params.set('q', asked)
        if (shownView !== 'inbox') params.set('view', shownView)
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
  // Back closes what is on top: an image opened from Trash returns to Trash.
  const layers = useRef({ trash, viewer: false })
  layers.current = { trash, viewer: Boolean(viewer) }
  useBackClose(Boolean(settings || viewer || trash), () => {
    if (layers.current.trash && layers.current.viewer) { setViewer(null); history.pushState({ layer: true }, ''); return }
    setSettings(false); setViewer(null); closeTrash()
  })
  function openTrash() { deleter.flush(); pages.current = 1; setSettings(false); setSearch(''); setTrash(true); window.scrollTo(0, 0) }
  function closeTrash() { if (layers.current.trash) pages.current = 1; setTrash(false); setAsking(false) }
  function choose(next: Filter) { if ((next === 'saved') !== (filter === 'saved')) pages.current = 1; setFilter(next) }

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
    setSharedSent(true); setFilter('all'); say({ key: 'sent' }); void refresh()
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

  // Saving takes a card out of the inbox, unsaving takes it out of Saved: move it at once, with Undo.
  async function setSaved(id: string, saved: boolean, undoing = false) {
    const card = document.activeElement?.closest('.row')
    const index = card ? [...document.querySelectorAll('.row')].indexOf(card) : -1
    latest.current++
    setMessages(value => value.map(message => message.id === id ? { ...message, saved_at: saved ? new Date().toISOString() : null } : message))
    // A keyboard user carries on from the card that took its place.
    if (card) requestAnimationFrame(() => {
      if (card.isConnected) return
      const rows = document.querySelectorAll('.row')
      const next = rows[Math.min(index, rows.length - 1)]?.querySelector<HTMLElement>('.more-button')
      ;(next ?? document.querySelector<HTMLElement>('.filters [aria-pressed="true"]'))?.focus()
    })
    try {
      await api(`/api/messages/${id}/saved`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ saved }) })
      if (undoing) setToast(null)
      else say({ key: saved ? 'movedToSaved' : 'backInInbox', undo: () => void setSaved(id, !saved, true) })
    } catch { say({ key: 'actionFailed' }) }
    await refresh()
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
  const belongs = (message: Message) => view === 'saved' ? Boolean(message.saved_at) : view === 'trash' || Boolean(search.trim()) || !message.saved_at
  const present = ready ? messages.filter(message => !hidden.has(message.id) && belongs(message)) : []
  const visible = present.filter(message => view !== 'inbox' || filter === 'all' || kindOf(message) === filter)
  const unread = present.filter(message => !message.read_at && !message.saved_at).length
  const groups: Array<{ key: string; rows: Message[] }> = []
  for (const message of visible) {
    const key = dayKey(new Date((view === 'trash' && message.trashed_at) || message.created_at))
    if (groups[groups.length - 1]?.key !== key) groups.push({ key, rows: [] })
    groups[groups.length - 1].rows.push(message)
  }
  const groupName = (key: string) => key === 'today' ? t('today') : key === 'yesterday' ? t('yesterday')
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T00:00:00`))
  const viewed = viewer && present.find(message => message.id === viewer.id)
  const emptyTitle: Key = search ? 'nothing' : view === 'trash' ? 'trashEmpty' : view === 'saved' ? 'savedEmpty' : filter !== 'all' ? 'nothing' : 'emptyTitle'
  const emptyHint: Key | null = search ? 'tryAnother' : view === 'trash' ? null : view === 'saved' ? 'savedHint' : filter !== 'all' ? 'tryAnother' : 'emptyText'
  // Pending deletes keep their Undo on screen; only a failure message may cover it.
  const shown: Toast | null = toast && toast.key !== 'sent' ? toast
    : pending.length ? { key: pending.length > 1 ? 'deletedN' : 'deleted' } : toast

  const searchField = <label class="search">
    <SearchIcon />
    <input ref={searchRef} type="search" aria-label={t('search')} placeholder={t('search')} value={search} onInput={event => { pages.current = 1; setSearch(event.currentTarget.value) }} />
    {wide && <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}
  </label>

  return <div class="app">
    <header class="top">
      <a href="/" class="home"><Logo /></a>
      {wide && searchField}
      <div class="top-actions">
        {!wide && <button type="button" class="icon-button tap" aria-label={t('searchButton')} aria-expanded={searching} onClick={() => { setSearching(!searching); setSearch(''); pages.current = 1 }}><SearchIcon /></button>}
        <button type="button" class="icon-button tap" aria-label={t('settings')} title={t('settings')} aria-expanded={settings} onClick={() => setSettings(!settings)}><GearIcon /></button>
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
      </div> : <div class="inbox-head">
        <div><h1>Inbox</h1>{view === 'inbox' && <span>{unread ? t('unread', { n: unread }) : t('allRead')}</span>}</div>
        <div class="filters">{FILTERS.map(([value, name]) => <button type="button" class="tap" key={value} aria-pressed={filter === value} aria-label={t(name)} title={t(name)} onClick={() => choose(value)}>{value === 'saved' && !wide ? <BookmarkIcon /> : t(name)}</button>)}</div>
      </div>}
      {groups.map(group => <section key={group.key}>
        <h2 class="day">{groupName(group.key)}</h2>
        {group.rows.map(message => <MessageRow key={message.id} message={message} t={t}
          time={group.key === 'today' || group.key === 'yesterday' ? time(message.created_at) : dateTime(message.created_at)}
          onRead={() => markRead(message.id)} onDelete={() => remove(message.id)} onEdit={text => edit(message.id, text)} onImage={index => setViewer({ id: message.id, index })}
          onSave={() => setSaved(message.id, !message.saved_at)}
          onRestore={() => act(`/api/messages/${message.id}/restore`, 'POST', undefined, 'restored')} />)}
      </section>)}
      {more && <button type="button" class="chip-line load-older tap" disabled={loadingOlder} onClick={loadOlder}>{t(loadingOlder ? 'loading' : 'loadOlder')}</button>}
      {ready && !visible.length && <div class="empty">
        <strong>{t(emptyTitle)}</strong>
        {emptyHint && t(emptyHint)}
      </div>}
    </main>
    {settings && <Settings t={t} wide={wide} lang={lang} onLang={setLang} email={user.email} format={dateTime} onClose={() => setSettings(false)} onTrash={openTrash} />}
    {viewed && viewer && <Lightbox message={viewed} start={viewer.index} t={t} onClose={() => setViewer(null)} onDelete={viewed.trashed_at ? undefined : () => remove(viewed.id)} />}
    {shown && <div class="toast rise" role="status">
      <span>{t(shown.key, { n: pending.length })}</span>
      {shown.undo && <button type="button" class="tap" onClick={() => { setToast(null); shown.undo!() }}>{t('undo')}</button>}
      {(shown.key === 'deleted' || shown.key === 'deletedN') && pending.length > 0 && <button type="button" class="tap" onClick={undo}>{t('undo')}</button>}
    </div>}
  </div>
}

render(<App />, document.getElementById('app')!)
