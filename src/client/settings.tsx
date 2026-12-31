import { useEffect, useState } from 'preact/hooks'
import type { Device } from './lib.ts'
import { api, pushSubscription, setNotifications } from './media.ts'
import { dictionaries, type Key, type Lang, type T } from './i18n.ts'
import { BackIcon, HomeIcon, LaptopIcon, LogOutIcon, PhoneIcon, PlusIcon, TrashIcon, XIcon } from './icons.tsx'

type Props = { t: T; wide: boolean; lang: Lang; onLang: (lang: Lang) => void; email: string; autoSave: boolean; onAutoSave: (on: boolean) => void; format: (value: string) => string; onClose: () => void; onTrash: () => void }

export function Settings({ t, wide, lang, onLang, email, autoSave, onAutoSave, format, onClose, onTrash }: Props) {
  const [devices, setDevices] = useState<Device[] | null>(null)
  const [code, setCode] = useState('')
  const [notify, setNotify] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Key | null>(null)
  const fail = (caught: unknown) => {
    const name = caught instanceof Error ? caught.message : ''
    setError(name in dictionaries.en ? name as Key : 'actionFailed')
  }
  async function load() { setDevices((await api<{ devices: Device[] }>('/api/devices')).devices) }
  useEffect(() => {
    load().catch(fail)
    pushSubscription().then(value => setNotify(Boolean(value))).catch(() => {})
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function toggle() {
    setBusy(true); setError(null)
    try { await setNotifications(!notify); setNotify(!notify) } catch (caught) { fail(caught) } finally { setBusy(false) }
  }
  async function pair() {
    setError(null)
    try { setCode((await api<{ code: string }>('/api/devices/pair/start', { method: 'POST' })).code) } catch (caught) { fail(caught) }
  }
  async function revoke(id: string) {
    setError(null)
    try { await api(`/api/devices/${id}`, { method: 'DELETE' }); await load() } catch (caught) { fail(caught) }
  }
  const seen = (value?: string) => !value ? '' : Date.now() - new Date(value).getTime() < 5 * 60 * 1000 ? t('activeNow') : format(value)

  return <>
    {wide && <button type="button" class="settings-scrim" aria-label={t('close')} onClick={onClose} />}
    <div class={wide ? 'settings popover rise' : 'settings screen'} role="dialog" aria-label={t('settings')}>
      <div class="settings-head">
        {!wide && <button type="button" class="icon-button tap" aria-label={t('back')} onClick={onClose}><BackIcon /></button>}
        <h2>{t('settings')}</h2>
        {wide && <button type="button" class="icon-button tap" aria-label={t('close')} onClick={onClose}><XIcon /></button>}
      </div>
      {error && <p class="error" role="alert">{t(error)}</p>}
      <section>
        <h3>{t('language')}</h3>
        <div class="segmented">{([['en', 'English'], ['id', 'Bahasa Indonesia']] as const).map(([value, name]) =>
          <button type="button" class="tap" key={value} lang={value} aria-pressed={lang === value} onClick={() => onLang(value)}>{name}</button>)}</div>
      </section>
      <section class="inline">
        <div><h3>{t('notifications')}</h3><small>{t(notify ? 'notifOn' : 'notifOff')}</small></div>
        <button type="button" class="switch" role="switch" aria-checked={notify} aria-label={t('notifications')} disabled={busy} onClick={toggle}><span><i /></span></button>
      </section>
      <section class="inline">
        <div><h3>{t('autoSave')}</h3><small>{t('autoSaveHint')}</small></div>
        <button type="button" class="switch" role="switch" aria-checked={autoSave} aria-label={t('autoSave')} onClick={() => onAutoSave(!autoSave)}><span><i /></span></button>
      </section>
      <section>
        <div class="inline"><h3>{t('devices')}</h3><button type="button" class="text-button gold tap" onClick={pair}><PlusIcon />{t('pairNew')}</button></div>
        {devices?.length === 0 && <small>{t('noDevices')}</small>}
        {devices?.map(device => <div class="device" key={device.id}>
          {/phone|android|ios/i.test(device.type) ? <PhoneIcon /> : <LaptopIcon />}
          <div><strong>{device.name}</strong><small>{seen(device.last_seen_at)}</small></div>
          <button type="button" class="text-button danger tap" aria-label={`${t('revoke')} ${device.name}`} onClick={() => revoke(device.id)}>{t('revoke')}</button>
        </div>)}
        {code && <div class="pair-code"><strong>{t('codeFor')}</strong><output>{code.slice(0, 3)} {code.slice(3)}</output><small>{t('codeHint')}</small></div>}
      </section>
      <section class="inline">
        <div><h3>{t('trash')}</h3></div>
        <button type="button" class="text-button tap" onClick={onTrash}><TrashIcon />{t('open')}</button>
      </section>
      {!wide && <section class="install"><HomeIcon /><div><h3>{t('install')}</h3><small>{t('installHint')}</small></div></section>}
      <section class="inline">
        <small>{email}</small>
        <button type="button" class="text-button tap" onClick={() => fetch('/auth/logout', { method: 'POST' }).then(() => location.reload())}><LogOutIcon />{t('logout')}</button>
      </section>
    </div>
  </>
}
