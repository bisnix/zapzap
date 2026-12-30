import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { addImages, pastedImages, MAX_FILES } from './lib.ts'
import { sendMessage } from './media.ts'
import { dictionaries, type Key, type T } from './i18n.ts'
import { ImageIcon, PasteIcon, SendIcon, XIcon } from './icons.tsx'

type Props = { t: T; wide: boolean; initialText: string; onSent: () => void }

export function Compose({ t, wide, initialText, onSent }: Props) {
  const [text, setText] = useState(initialText)
  const [files, setFiles] = useState<File[]>([])
  const [open, setOpen] = useState(Boolean(initialText))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Key | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const previews = useMemo(() => files.map(file => URL.createObjectURL(file)), [files])
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews])
  useEffect(() => { if (open && !wide) area.current?.focus() }, [open, wide])
  useEffect(() => {
    const element = area.current
    if (!element || !wide) return
    element.style.height = '44px'
    element.style.height = `${Math.min(220, element.scrollHeight)}px`
  }, [text, wide])

  function attach(incoming: File[]) {
    const result = addImages(files, incoming)
    setFiles(result.files); setError(result.error)
  }
  function onPaste(event: ClipboardEvent) {
    const images = pastedImages([...event.clipboardData?.files || []], event.clipboardData?.getData('text/plain') || '')
    if (!images.length) return
    event.preventDefault()
    attach(images)
  }
  async function pasteButton() {
    try {
      const images: File[] = []; let pasted = ''
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find(value => value.startsWith('image/'))
        if (item.types.includes('text/plain')) pasted += await (await item.getType('text/plain')).text()
        else if (type) images.push(new File([await item.getType(type)], 'pasted', { type }))
      }
      if (pasted) setText(value => value + pasted)
      if (images.length) attach(images)
    } catch { setError('pasteFailed') }
  }
  const empty = !text.trim() && !files.length
  async function submit() {
    if (busy || empty) return
    setBusy(true); setError(null)
    try {
      await sendMessage(text, files)
      setText(''); setFiles([]); setOpen(false); onSent()
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : ''
      setError(code in dictionaries.en ? code as Key : 'sendFailed')
    } finally { setBusy(false) }
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void submit() }
    if (event.key === 'Escape' && !wide) setOpen(false)
  }

  const input = <input ref={picker} type="file" accept="image/*" multiple hidden onChange={event => {
    const element = event.currentTarget
    attach([...element.files || []]); element.value = ''; setOpen(true)
  }} />
  const field = <textarea ref={area} aria-label={t('messageLabel')} placeholder={t('placeholder')} value={text} rows={1}
    onInput={event => setText(event.currentTarget.value)} onPaste={onPaste} onKeyDown={onKeyDown} />
  const thumbs = files.length > 0 && <div class="thumbs">
    {previews.map((url, index) => <div class="thumb" key={url}>
      <img src={url} alt={t('imageN', { n: index + 1 })} />
      <button type="button" class="thumb-remove" aria-label={t('removeImage')} onClick={() => { setFiles(files.filter((_, i) => i !== index)); setError(null) }}><span><XIcon /></span></button>
    </div>)}
    <span class="thumbs-meta">{t('imageCount', { n: files.length })}<br />{t('imageSize', { mb: (files.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024).toFixed(1) })}</span>
  </div>
  const message = error && <p class="error" role="alert">{t(error)}</p>
  const add = <button type="button" class="icon-button tap" aria-label={t('addImage')} title={t('addImage')} disabled={files.length >= MAX_FILES} onClick={() => picker.current?.click()}><ImageIcon /></button>

  if (wide) return <form class="compose-row" onSubmit={event => { event.preventDefault(); void submit() }}>
    <div class="compose-line">{input}{add}{field}<button class="primary tap" disabled={busy || empty}>{t(busy ? 'sending' : 'send')}</button></div>
    {thumbs}{message}
  </form>

  return <>
    <div class="compose-bar">
      {input}
      {!open && error && <button type="button" class="error compose-error" role="alert" onClick={() => setOpen(true)}>{t(error)}</button>}
      <div class="compose-pill">
        {add}
        <button type="button" class="compose-fake" onClick={() => setOpen(true)}>{text.trim() || t('writeOrPaste')}</button>
        <button type="button" class="round-send tap" aria-label={t('compose')} onClick={() => setOpen(true)}><SendIcon /></button>
      </div>
    </div>
    {open && <div class="scrim" onClick={() => setOpen(false)}>
      <div class="sheet rise" role="dialog" aria-modal="true" aria-label={t('sendAll')} onClick={event => event.stopPropagation()}>
        <div class="sheet-head"><h2>{t('sendAll')}</h2><button type="button" class="icon-button tap" aria-label={t('close')} onClick={() => setOpen(false)}><XIcon /></button></div>
        {field}
        <div class="sheet-tools">
          <button type="button" class="chip-gold tap" onClick={pasteButton}><PasteIcon />{t('paste')}</button>
          <button type="button" class="chip-line tap" onClick={() => picker.current?.click()}><ImageIcon />{t('addImage')}</button>
        </div>
        {thumbs}{message}
        <button type="button" class="primary wide-button tap" disabled={busy || empty} onClick={submit}>{t(busy ? 'sending' : 'send')}</button>
      </div>
    </div>}
  </>
}
