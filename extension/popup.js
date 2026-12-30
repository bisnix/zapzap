const app = document.querySelector('#app')
const DEFAULT_API = 'https://zapzap.bisnix.workers.dev'
const $ = selector => document.querySelector(selector)
const icon = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
const LINK = icon('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>')
const IMAGE = icon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/>')
const CHECK = icon('<path d="M4 12.5l5 5L20 6.5"/>')
const isUrl = value => /^https?:\/\/\S+$/.test(value)
const ERRORS = { invalid_code: 'Enter the 6-digit code.', code_expired_or_invalid: 'That code is wrong or has expired.', unauthorized: 'This extension was revoked. Connect it again.', file_too_large: 'Images can be up to 20 MB.' }
const explain = error => ERRORS[error.message] || (error instanceof TypeError ? 'Cannot reach Zapzap. Check your connection.' : 'Could not send. Try again.')

async function call(url, options) {
  const response = await fetch(url, options)
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || (response.status === 401 ? 'unauthorized' : 'request_failed'))
  return result
}

function showSent(what) {
  app.innerHTML = `<div class="sent" role="status"><span class="tick">${CHECK}</span><h1>Sent</h1><p></p></div>`
  app.querySelector('p').textContent = what
  setTimeout(() => window.close(), 900)
}

function showPair(apiOrigin, message = '') {
  app.innerHTML = `<form class="pair"><div><h1>Connect extension</h1><p>Open Zapzap, go to Settings, press Pair new, then type the code here.</p></div>
    <label>6-digit code<input id="code" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="482 915" /></label>
    <label>Device name<input id="name" maxlength="60" value="Chrome" /></label>
    <span class="status error" role="alert"></span><button class="primary">Connect</button></form>`
  $('.status').textContent = message
  $('#code').focus()
  $('form').onsubmit = async event => {
    event.preventDefault()
    const button = $('.primary'); button.disabled = true
    try {
      const code = $('#code').value.replace(/\D/g, '')
      if (code.length !== 6) throw new Error('invalid_code')
      const result = await call(`${apiOrigin}/api/devices/pair/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: $('#name').value.trim() || 'Chrome', type: 'extension' }) })
      await chrome.storage.local.set({ token: result.token, apiOrigin })
      load()
    } catch (error) { $('.status').textContent = explain(error); button.disabled = false }
  }
}

async function load() {
  const { token, apiOrigin = DEFAULT_API } = await chrome.storage.local.get(['token', 'apiOrigin'])
  if (!token) return showPair(apiOrigin)

  let [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (!tab?.url) [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const sendable = /^https?:/i.test(tab?.url || '')

  app.innerHTML = `<div class="card"><div class="tab"><span class="tile">${LINK}</span><div><h1></h1><span></span></div></div><button id="tab" class="primary">Send this tab</button></div>
    <p class="status" role="status"></p>
    <div class="note"><textarea aria-label="Message" placeholder="Or write a note, paste a link or image"></textarea>
    <div class="note-foot"><button class="icon" id="add" aria-label="Add image" title="Add image">${IMAGE}</button><input id="file" type="file" accept="image/*" hidden /><button id="send" class="outline">Send note</button></div></div>`
  $('.tab h1').textContent = sendable ? tab.title || tab.url : 'This tab cannot be sent'
  $('.tab div span').textContent = sendable ? new URL(tab.url).hostname.replace(/^www\./, '') : 'Only web pages can be sent'
  $('#tab').disabled = !sendable

  const status = $('.status')
  const headers = type => ({ 'Content-Type': type, 'X-Device-Token': token })
  const send = payload => call(`${apiOrigin}/api/messages`, { method: 'POST', headers: headers('application/json'), body: JSON.stringify(payload) })
  const upload = async file => {
    if (file.size > 20 * 1024 * 1024) throw new Error('file_too_large')
    return (await call(`${apiOrigin}/api/uploads`, { method: 'POST', headers: headers(file.type), body: file })).key
  }
  const thumbnailOf = async file => {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return new File([await canvas.convertToBlob({ type: 'image/jpeg', quality: .78 })], 'thumbnail.jpg', { type: 'image/jpeg' })
  }
  // One send at a time, so a second click or paste cannot post twice.
  let busy = false
  const run = async (work, what) => {
    if (busy) return
    busy = true; status.className = 'status'; status.textContent = 'Sending…'
    try {
      await work()
      showSent(what)
    } catch (error) {
      if (error.message === 'unauthorized') { await chrome.storage.local.remove('token'); return showPair(apiOrigin, explain(error)) }
      status.className = 'status error'; status.textContent = explain(error); busy = false
    }
  }
  const sendImage = file => run(async () => {
    const attachmentKey = await upload(file)
    const thumbnailKey = await upload(await thumbnailOf(file))
    await send({ type: 'image', attachmentKey, thumbnailKey })
  }, 'Image')
  const sendNote = () => {
    const text = $('textarea').value.trim()
    if (text) run(() => send({ type: isUrl(text) ? 'link' : 'text', text, url: isUrl(text) ? text : undefined }), text)
  }

  $('#tab').onclick = () => run(() => send({ type: 'link', url: tab.url, text: tab.title || tab.url }), tab.title || tab.url)
  $('#send').onclick = sendNote
  $('textarea').onkeydown = event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); sendNote() } }
  $('textarea').onpaste = event => {
    if (event.clipboardData.getData('text/plain').trim()) return
    const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'))
    if (file) { event.preventDefault(); sendImage(file) }
  }
  $('#add').onclick = () => $('#file').click()
  $('#file').onchange = event => { const file = event.target.files[0]; event.target.value = ''; if (file) sendImage(file) }
}
load()
