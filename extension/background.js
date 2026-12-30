const DEFAULT_API = 'https://zapzap.bisnix.workers.dev'

async function setupMenus() {
  try { await chrome.contextMenus.removeAll() } catch {}
  chrome.contextMenus.create({ id: 'zapzap-link', title: 'Send link to Zapzap', contexts: ['link'] })
  chrome.contextMenus.create({ id: 'zapzap-selection', title: 'Send selection to Zapzap', contexts: ['selection'] })
}

chrome.runtime.onInstalled.addListener(setupMenus)
if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(setupMenus)

// A badge on the toolbar icon: the only sign that a right-click or shortcut send worked.
async function send(apiOrigin, token, message) {
  let ok = false
  try { ok = (await fetch(`${apiOrigin}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device-Token': token }, body: JSON.stringify(message) })).ok } catch {}
  chrome.action.setBadgeBackgroundColor({ color: ok ? '#2f6a4b' : '#a4462f' })
  chrome.action.setBadgeText({ text: ok ? '✓' : '!' })
  chrome.action.setTitle({ title: ok ? 'Sent to Zapzap' : 'Not sent. Check your connection or pair again.' })
  setTimeout(() => { chrome.action.setBadgeText({ text: '' }); chrome.action.setTitle({ title: 'Zapzap' }) }, ok ? 3000 : 8000)
}

async function sendActiveTab() {
  const { token, apiOrigin = DEFAULT_API } = await chrome.storage.local.get(['token', 'apiOrigin'])
  if (!token) return chrome.runtime.openOptionsPage()
  let [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (!tab?.url) [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.url) return
  await send(apiOrigin, token, { type: 'link', url: tab.url, text: tab.title || tab.url })
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const { token, apiOrigin = DEFAULT_API } = await chrome.storage.local.get(['token', 'apiOrigin'])
  if (!token) return chrome.runtime.openOptionsPage()
  const content = info.selectionText || info.linkUrl || tab?.url || ''
  await send(apiOrigin, token, { type: content.startsWith('http') ? 'link' : 'text', text: content, url: content.startsWith('http') ? content : undefined })
})

chrome.commands.onCommand.addListener(command => {
  if (command === 'send-active-tab') sendActiveTab()
})
