import { useEffect, useState } from 'preact/hooks'
import type { Message } from './lib.ts'
import { copyImage, downloadImage, imagesOf, textOf } from './media.ts'
import type { Key, T } from './i18n.ts'
import { BackIcon, CopyIcon, DownloadIcon, NextIcon, XIcon } from './icons.tsx'

type Props = { message: Message; start: number; t: T; onClose: () => void; onDelete?: () => void }

export function Lightbox({ message, start, t, onClose, onDelete }: Props) {
  const images = imagesOf(message)
  const [index, setIndex] = useState(start)
  const [hint, setHint] = useState<Key | null>(null)
  const [busy, setBusy] = useState(false)
  const current = images[index]
  const step = (by: number) => { setIndex(value => (value + by + images.length) % images.length); setHint(null) }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') step(1)
      else if (event.key === 'ArrowLeft') step(-1)
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [images.length])

  async function run(work: () => Promise<unknown>, doing: Key, done: Key, failed: Key) {
    setBusy(true); setHint(doing)
    try { await work(); setHint(done) } catch { setHint(failed) } finally { setBusy(false) }
  }
  async function downloadAll() {
    for (const image of images) {
      await downloadImage(image.attachment_key, image.content_type)
      await new Promise(resolve => window.setTimeout(resolve, 400))
    }
  }

  return <div class="lightbox" role="dialog" aria-modal="true" aria-label={t('imageN', { n: index + 1 })}>
    <div class="lightbox-head">
      <div><strong>{textOf(message) || t('image')}</strong><span>{index + 1} / {images.length}</span></div>
      <button type="button" class="icon-button tap" aria-label={t('closeImage')} onClick={onClose}><XIcon /></button>
    </div>
    <div class="lightbox-stage" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      {images.length > 1 && <button type="button" class="nav tap" aria-label={t('prev')} onClick={() => step(-1)}><BackIcon /></button>}
      <img key={current.attachment_key} src={`/api/uploads/${current.attachment_key}`} alt={t('imageN', { n: index + 1 })} />
      {images.length > 1 && <button type="button" class="nav nav-next tap" aria-label={t('next')} onClick={() => step(1)}><NextIcon /></button>}
    </div>
    {images.length > 1 && <div class="lightbox-strip">{images.map((image, i) => <button type="button" key={image.attachment_key} aria-label={t('imageN', { n: i + 1 })} aria-pressed={i === index} onClick={() => { setIndex(i); setHint(null) }}><img src={`/api/uploads/${image.thumbnail_key || image.attachment_key}`} alt="" /></button>)}</div>}
    <p class="lightbox-hint" role="status">{hint ? t(hint) : ''}</p>
    <div class="lightbox-main">
      <button type="button" class="tap" disabled={busy} onClick={() => run(() => copyImage(current.attachment_key), 'copying', 'copied', 'copyFailed')}><CopyIcon />{t('copy')}</button>
      <button type="button" class="tap" disabled={busy} onClick={() => run(() => downloadImage(current.attachment_key, current.content_type), 'downloading', 'downloaded', 'downloadFailed')}><DownloadIcon />{t('download')}</button>
    </div>
    <div class="lightbox-more">
      {images.length > 1 && <button type="button" disabled={busy} onClick={() => run(downloadAll, 'downloading', 'downloaded', 'downloadFailed')}>{t('downloadAll')}</button>}
      <a href={`/api/uploads/${current.attachment_key}`} target="_blank" rel="noreferrer">{t('original')}</a>
      {onDelete && <button type="button" class="danger" onClick={onDelete}>{t('remove')}</button>}
    </div>
  </div>
}
