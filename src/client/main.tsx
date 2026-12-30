import { render } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './styles.css'
import { createDeleter, dayKey, kindOf, type Kind, type Message } from './lib.ts'
import { api } from './media.ts'
import { saveLang, storedLang, translator, type Key, type Lang, type T } from './i18n.ts'
import { Compose } from './compose.tsx'
import { MessageRow } from './message.tsx'
import { Lightbox } from './lightbox.tsx'
import { Settings } from './settings.tsx'
import { GearIcon, GoogleIcon, Logo, SearchIcon } from './icons.tsx'

const FILTERS: Array<[Kind | 'all', Key]> = [['all', 'all'], ['text', 'notes'], ['link', 'links'], ['image', 'images']]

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

type Toast = { key: Key; undoId?: string }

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
  const [filter, setFilter] = useState<Kind | 'all'>('all')
  const [settings, setSettings] = useState(false)
  const [viewer, setViewer] = useState<{ id: string; index: number } | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const query = useRef('')
  query.current = search.trim()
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

  const deleter = useMemo(() => createDeleter(async id => {
    try { await api(`/api/messages/${id}`, { method: 'DELETE', keepalive: true }) }
    catch { unhide(id); say({ key: 'deleteFailed' }) }
  }), [])

  async function refresh() {
    const asked = query.current
    try {
      const result = await api<{ messages: Message[] }>(`/api/messages${asked ? `?q=${encodeURIComponent(asked)}` : ''}`)
      if (asked !== query.current) return
      setMessages(result.messages); setSyncError(false)
    } catch { setSyncError(true) }
  }

  useEffect(() => { document.documentElement.lang = lang; saveLang(lang) }, [lang])
  useEffect(() => { api<{ user: { email: string } }>('/api/me').then(result => setUser(result.user)).catch(() => setUser(null)).finally(() => setLoading(false)) }, [])
  useEffect(() => {
    if (!user) return
    const wait = window.setTimeout(refresh, search ? 250 : 0)
    const interval = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(wait); window.clearInterval(interval); window.removeEventListener('focus', refresh) }
  }, [user, search])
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
    say({ key: 'deleted', undoId: id })
  }
  function undo(id: string) {
    if (deleter.undo(id)) unhide(id)
    setToast(null)
  }
  async function markRead(id: string) {
    try { await api(`/api/messages/${id}/read`, { method: 'PATCH' }); await refresh() } catch { say({ key: 'actionFailed' }) }
  }

  async function edit(id: string, text: string) {
    await api(`/api/messages/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
    await refresh()
  }

  if (loading) return <div class="loading">{t('loading')}</div>
  if (!user) return <Login t={t} />

  const present = messages.filter(message => !hidden.has(message.id))
  const visible = present.filter(message => filter === 'all' || kindOf(message) === filter)
  const unread = present.filter(message => !message.read_at).length
  const groups: Array<{ key: string; rows: Message[] }> = []
  for (const message of visible) {
    const key = dayKey(new Date(message.created_at))
    if (groups[groups.length - 1]?.key !== key) groups.push({ key, rows: [] })
    groups[groups.length - 1].rows.push(message)
  }
  const groupName = (key: string) => key === 'today' ? t('today') : key === 'yesterday' ? t('yesterday')
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T00:00:00`))
  const viewed = viewer && present.find(message => message.id === viewer.id)

  const searchField = <label class="search">
    <SearchIcon />
    <input ref={searchRef} type="search" aria-label={t('search')} placeholder={t('search')} value={search} onInput={event => setSearch(event.currentTarget.value)} />
    {wide && <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}
  </label>

  return <div class="app">
    <header class="top">
      <a href="/" class="home"><Logo /></a>
      {wide && searchField}
      <div class="top-actions">
        {!wide && <button type="button" class="icon-button tap" aria-label={t('searchButton')} aria-expanded={searching} onClick={() => { setSearching(!searching); setSearch('') }}><SearchIcon /></button>}
        <button type="button" class="icon-button tap" aria-label={t('settings')} title={t('settings')} aria-expanded={settings} onClick={() => setSettings(!settings)}><GearIcon /></button>
      </div>
    </header>
    <main class="content">
      {!wide && searching && searchField}
      {shared && <div class="notice">{t('shared')}</div>}
      {sharedText && !shared && <div class="notice">{t('sharedDraft')}</div>}
      <Compose t={t} wide={wide} initialText={sharedText} onSent={() => { setFilter('all'); say({ key: 'sent' }); void refresh() }} />
      {syncError && <div class="notice warning"><span>{t('syncFailed')}</span><button type="button" class="text-button" onClick={refresh}>{t('retry')}</button></div>}
      <div class="inbox-head">
        <div><h1>Inbox</h1><span>{unread ? t('unread', { n: unread }) : t('allRead')}</span></div>
        <div class="filters">{FILTERS.map(([value, name]) => <button type="button" class="tap" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(name)}</button>)}</div>
      </div>
      {groups.map(group => <section key={group.key}>
        <h2 class="day">{groupName(group.key)}</h2>
        {group.rows.map(message => <MessageRow key={message.id} message={message} t={t}
          time={group.key === 'today' || group.key === 'yesterday' ? time(message.created_at) : dateTime(message.created_at)}
          onRead={() => markRead(message.id)} onDelete={() => remove(message.id)} onEdit={text => edit(message.id, text)} onImage={index => setViewer({ id: message.id, index })} />)}
      </section>)}
      {!visible.length && <div class="empty">
        <strong>{t(search || filter !== 'all' ? 'nothing' : 'emptyTitle')}</strong>
        {t(search || filter !== 'all' ? 'tryAnother' : 'emptyText')}
      </div>}
    </main>
    {settings && <Settings t={t} wide={wide} lang={lang} onLang={setLang} email={user.email} format={dateTime} onClose={() => setSettings(false)} />}
    {viewed && viewer && <Lightbox message={viewed} start={viewer.index} t={t} onClose={() => setViewer(null)} onDelete={() => remove(viewed.id)} />}
    {toast && <div class="toast rise" role="status">
      <span>{t(toast.key)}</span>
      {toast.undoId && <button type="button" class="tap" onClick={() => undo(toast.undoId!)}>{t('undo')}</button>}
    </div>}
  </div>
}

render(<App />, document.getElementById('app')!)
