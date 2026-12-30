const app = document.querySelector('#app')
const DEFAULT_API = 'https://zapzap.bisnix.workers.dev'

async function load() {
  const { token, apiOrigin = DEFAULT_API } = await chrome.storage.local.get(['token', 'apiOrigin'])
  if (!token) {
    app.innerHTML = '<p class="status">Extension belum dipasangkan.</p><button id="setup">Buka setup</button>'
    document.querySelector('#setup').onclick = () => chrome.runtime.openOptionsPage()
    return
  }
  app.innerHTML = '<textarea id="text" placeholder="Tulis catatan, tempel link, atau teks…"></textarea><div class="toolbar"><label class="icon-btn" title="Tambah gambar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.5-3.5a1.5 1.5 0 0 0-2 0L6 21"/></svg><input id="file" type="file" accept="image/*"></label><button id="tab" class="icon-btn" title="Kirim tab aktif"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 9h18"/><circle cx="5.5" cy="6.5" r=".8" fill="currentColor" stroke="none"/><path d="M10 13h4M12 11v4"/></svg></button><span id="status" class="status"></span></div><div class="row"><span class="hint">⌘ ⇧ S untuk kirim cepat</span><button id="send">Send now</button></div>'
  const send = async (payload) => {
    const response = await fetch(`${apiOrigin}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device-Token': token }, body: JSON.stringify(payload) })
    if (!response.ok) throw new Error('Gagal mengirim')
  }
  const upload = async file => {
    if (file.size > 20 * 1024 * 1024) throw new Error('Gambar maksimal 20 MB')
    const response = await fetch(`${apiOrigin}/api/uploads`, { method: 'POST', headers: { 'Content-Type': file.type, 'X-Device-Token': token }, body: file })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Upload gagal')
    return result.key
  }
  const makeThumbnail = async file => {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: .78 })
    return new File([blob], 'thumbnail.jpg', { type: 'image/jpeg' })
  }
  const closeSoon = () => setTimeout(() => window.close(), 450)
  document.querySelector('#send').onclick = async () => { const text = document.querySelector('#text').value.trim(); if (!text) return; try { await send({ type: text.startsWith('http') ? 'link' : 'text', text, url: text.startsWith('http') ? text : undefined }); document.querySelector('#text').value = ''; document.querySelector('#status').textContent = 'Terkirim'; closeSoon(); } catch (e) { document.querySelector('#status').textContent = e.message } }
  const sendImage = async (file, label) => { const key = await upload(file); const thumbnail = await makeThumbnail(file); const thumbnailKey = await upload(thumbnail); await send({ type: 'image', attachmentKey: key, thumbnailKey }); document.querySelector('#status').textContent = label; closeSoon() }
  document.querySelector('#file').onchange = async event => { const file = event.target.files?.[0]; if (!file) return; try { await sendImage(file, 'Gambar terkirim'); event.target.value = ''; } catch (e) { document.querySelector('#status').textContent = e.message } }
  document.querySelector('#text').onpaste = async event => { const file = [...(event.clipboardData?.files || [])].find(item => item.type.startsWith('image/')); if (!file) return; event.preventDefault(); try { await sendImage(file, 'Gambar dari clipboard terkirim') } catch (e) { document.querySelector('#status').textContent = e.message } }
  document.querySelector('#tab').onclick = async (event) => { event.preventDefault(); const btn = document.querySelector('#tab'); const status = document.querySelector('#status'); btn.disabled = true; try { let [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (!tab?.url) [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); if (!tab || !tab.url) { status.textContent = 'Tab tidak ditemukan'; return } if (!/^https?:/i.test(tab.url)) { status.textContent = 'Tab ini tidak bisa dikirim'; return } await send({ type: 'link', url: tab.url, text: tab.title || tab.url }); status.textContent = 'Tab terkirim'; closeSoon(); } catch (e) { status.textContent = e.message } finally { btn.disabled = false } }
}
load()
