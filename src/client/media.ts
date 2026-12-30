import { isUrl, type Message } from './lib.ts'

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'include', ...options })
  if (response.status === 401) throw new Error('unauthorized')
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error || 'request_failed')
  }
  return response.status === 204 ? {} as T : response.json()
}

async function upload(file: File) {
  return (await api<{ key: string }>('/api/uploads', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })).key
}

async function makeThumbnail(file: File) {
  const image = new Image()
  image.src = URL.createObjectURL(file)
  try {
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('badImage')) })
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .78))
    return blob ? new File([blob], 'thumbnail.jpg', { type: 'image/jpeg' }) : null
  } finally { URL.revokeObjectURL(image.src) }
}

export async function sendMessage(text: string, files: File[]) {
  const attachments: Array<{ key: string; thumbnailKey?: string }> = []
  for (const file of files) {
    const key = await upload(file)
    const thumbnail = await makeThumbnail(file)
    attachments.push({ key, thumbnailKey: thumbnail ? await upload(thumbnail) : undefined })
  }
  const link = !attachments.length && isUrl(text)
  await api('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: attachments.length ? 'image' : link ? 'link' : 'text', text, url: link ? text.trim() : undefined, attachments }) })
}

export const imagesOf = (message: Message) => message.attachments?.length ? message.attachments
  : message.attachment_key ? [{ attachment_key: message.attachment_key, thumbnail_key: message.thumbnail_key }] : []

export const textOf = (message: Message) => [
  message.text_content || '',
  message.url && !message.text_content?.includes(message.url) ? message.url : '',
].filter(Boolean).join('\n')

async function toPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob
  try {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    return await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result || blob), 'image/png'))
  } catch { return blob }
}

export async function writeText(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
  const area = document.createElement('textarea')
  area.value = text; document.body.appendChild(area); area.select()
  document.execCommand('copy'); area.remove()
}

/** Copies the picture itself; falls back to its link where the browser can't. */
export async function copyImage(key: string) {
  try {
    const response = await fetch(`/api/uploads/${key}`)
    if (!response.ok) throw new Error('fetch')
    const png = await toPngBlob(await response.blob())
    await navigator.clipboard.write([new ClipboardItem({ [png.type || 'image/png']: png })])
  } catch { await writeText(`${location.origin}/api/uploads/${key}`) }
}

export async function copyMessage(message: Message) {
  const text = textOf(message); const images = imagesOf(message)
  if (!text && images.length === 1) return copyImage(images[0].attachment_key)
  await writeText(text || images.map(image => `${location.origin}/api/uploads/${image.attachment_key}`).join('\n'))
}

export async function downloadImage(key: string, contentType?: string) {
  const response = await fetch(`/api/uploads/${key}`)
  if (!response.ok) throw new Error('download_failed')
  const blob = await response.blob()
  const type = contentType && !contentType.endsWith('*') ? contentType : blob.type
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `zapzap-${key.split('/').pop()?.slice(0, 8)}.${type.split('/')[1]?.split('+')[0].replace('jpeg', 'jpg') || 'jpg'}`
  document.body.appendChild(anchor); anchor.click(); anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function toBytes(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  return Uint8Array.from(atob((value + padding).replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}

export async function pushSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  return (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null
}

export async function setNotifications(on: boolean) {
  if (!on) {
    const subscription = await pushSubscription()
    if (!subscription) return
    await api('/api/push/subscribe', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) })
    await subscription.unsubscribe()
    return
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('pushUnsupported')
  const key = (await api<{ publicKey: string | null }>('/api/push/public-key')).publicKey
  if (!key) throw new Error('pushNoKey')
  if (await Notification.requestPermission() !== 'granted') throw new Error('pushDenied')
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) })
  await api('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(subscription) })
}
