export type Lang = 'en' | 'id'
const KEY = 'zapzap-lang'

const en = {
  search: 'Search text or links', searchButton: 'Search messages', settings: 'Settings', remove: 'Delete', markRead: 'Mark read', open: 'Open', copy: 'Copy', copied: 'Copied', openImages: 'Open images',
  nothing: 'Nothing found', tryAnother: 'Try another word, or go back to All.', emptyTitle: 'Your inbox is empty', emptyText: 'Send from here or the Chrome extension. Saved cards are in the Saved tab.',
  addImage: 'Add image', writeOrPaste: 'Write or paste something', compose: 'Write a message', undo: 'Undo', sendAll: 'Send to all devices', close: 'Close', messageLabel: 'Message', placeholder: 'Write a note or paste a link', paste: 'Paste', removeImage: 'Remove image',
  imageCount: '{n} of up to 10 images', imageSize: '{mb} MB of 50 MB', send: 'Send', sending: 'Sending…', closeImage: 'Close image', imageN: 'Image {n}', download: 'Download', downloadAll: 'Download all', original: 'Original link', back: 'Back to inbox',
  autoSave: 'Save tagged cards', autoSaveHint: 'Tagging a card moves it out of the inbox', language: 'Language', notifications: 'Notifications', devices: 'Devices', pairNew: 'Pair new', revoke: 'Revoke', codeFor: 'Code for a new extension', codeHint: 'Type it in the extension popup. Valid for 10 minutes.', noDevices: 'No devices yet.',
  install: 'Add to Home Screen', installHint: 'Android: three-dot menu, then Add to Home screen. iOS: Share, then Add to Home Screen.', logout: 'Log out', deleted: 'Moved to Trash', sent: 'Sent to all devices', allRead: 'All caught up', unread: '{n} unread',
  all: 'All', notes: 'Notes', links: 'Links', images: 'Images', today: 'Today', yesterday: 'Yesterday', nImages: '{n} images', oneImage: '1 image', image: 'Image', webApp: 'Web app', activeNow: 'Active now', notifOn: 'On for this device', notifOff: 'Off for this device',
  loading: 'Loading inbox…', syncFailed: 'Could not sync. Your messages are safe.', retry: 'Retry', shared: 'Shared to your Zapzap inbox.', sharedDraft: 'Shared from another app. Check it, then send.',
  downloading: 'Downloading…', downloaded: 'Downloaded', downloadFailed: 'Download failed.', copying: 'Copying…', copyFailed: 'Copy failed.', prev: 'Previous image', next: 'Next image',
  sendFailed: 'Could not send the message.', deleteFailed: 'Could not delete the message.', actionFailed: 'That did not work. Try again.', pasteFailed: 'Could not read the clipboard. Paste into the box instead.',
  edit: 'Edit', save: 'Save', cancel: 'Cancel', addNote: 'Add a note', editFailed: 'Could not save. Your text is still here, try again.',
  moreActions: 'More actions', deletedN: '{n} moved to Trash',
  saved: 'Saved', saveCard: 'Save', unsave: 'Unsave', movedToSaved: 'Moved to Saved', backInInbox: 'Back in the inbox', savedEmpty: 'Nothing saved yet', savedHint: 'Choose Save on a card to keep it here.',
  trash: 'Trash', trashNote: 'Cards here are removed for good after 30 days.', trashEmpty: 'Trash is empty', restore: 'Restore', restored: 'Restored',
  emptyTrash: 'Empty Trash', emptyTrashAsk: 'Remove everything in Trash for good? This cannot be undone.', trashEmptied: 'Trash emptied', loadOlder: 'Load older',
  tag: 'Tag', tags: 'Tags', allTags: 'All tags', findTag: 'Find or create a tag', createTag: 'Create “{name}”', noTags: 'No tags yet', noTagsHint: 'Choose Tag on a card to make one.', tagEmpty: 'No cards with this tag', renameTag: 'Rename tag', deleteTag: 'Delete tag', deleteTagAsk: 'Delete the tag “{name}”? Its cards stay.', tagDeleted: 'Tag deleted', tagTaken: 'Another tag already has that name.',
  select: 'Select', selectAll: 'Select all', selectedN: '{n} selected', selectionActions: 'Selected cards', endSelect: 'Done selecting',
  markedRead: 'Marked as read', copiedN: '{n} copied', savedN: '{n} moved to Saved', unsavedN: '{n} back in the inbox', restoredN: '{n} restored', partFailed: '{n} could not be done. They are still selected.',
  tooMany: 'Up to 10 images per message.', fileTooBig: 'Each image can be up to 20 MB.', totalTooBig: 'Images can total up to 50 MB.', badImage: 'That image could not be read.',
  pushUnsupported: 'This browser does not support web notifications.', pushNoKey: 'Notifications are not set up on the server.', pushDenied: 'Notification permission was not granted.',
  loginKicker: 'Personal device inbox', loginTitle1: 'Send now.', loginTitle2: 'Pick up later.', loginLede: 'A private inbox for text, links, and images between your own devices. Across networks, no chat, no distractions, and your history stays.',
  google: 'Continue with Google', loginOnly: 'Google sign-in only', noPassword: 'No password', private: 'Private by default',
}

export type Key = keyof typeof en

const id: Record<Key, string> = {
  search: 'Cari teks atau link', searchButton: 'Cari pesan', settings: 'Setelan', remove: 'Hapus', markRead: 'Dibaca', open: 'Buka', copy: 'Salin', copied: 'Disalin', openImages: 'Buka gambar',
  nothing: 'Nggak ketemu', tryAnother: 'Coba kata lain, atau balik ke Semua.', emptyTitle: 'Inbox masih kosong', emptyText: 'Kirim dari sini atau dari Chrome extension. Kartu yang disimpan ada di tab Tersimpan.',
  addImage: 'Tambah gambar', writeOrPaste: 'Tulis atau tempel sesuatu', compose: 'Tulis pesan', undo: 'Urungkan', sendAll: 'Kirim ke semua device', close: 'Tutup', messageLabel: 'Isi pesan', placeholder: 'Tulis catatan atau tempel link', paste: 'Tempel', removeImage: 'Lepas gambar',
  imageCount: '{n} dari maks 10 gambar', imageSize: '{mb} MB dari 50 MB', send: 'Kirim', sending: 'Mengirim…', closeImage: 'Tutup gambar', imageN: 'Gambar {n}', download: 'Unduh', downloadAll: 'Unduh semua', original: 'Link asli', back: 'Kembali ke inbox',
  autoSave: 'Simpan kartu bertag', autoSaveHint: 'Kartu yang diberi tag keluar dari inbox', language: 'Bahasa', notifications: 'Notifikasi', devices: 'Perangkat', pairNew: 'Pair baru', revoke: 'Cabut', codeFor: 'Kode untuk extension baru', codeHint: 'Ketik di popup extension. Berlaku 10 menit.', noDevices: 'Belum ada perangkat.',
  install: 'Pasang di Home Screen', installHint: 'Android: menu tiga titik, lalu Tambahkan ke layar utama. iOS: Bagikan, lalu Tambah ke Home Screen.', logout: 'Keluar', deleted: 'Dipindah ke Sampah', sent: 'Terkirim ke semua device', allRead: 'Semua sudah dibaca', unread: '{n} belum dibaca',
  all: 'Semua', notes: 'Catatan', links: 'Link', images: 'Gambar', today: 'Hari ini', yesterday: 'Kemarin', nImages: '{n} gambar', oneImage: '1 gambar', image: 'Gambar', webApp: 'Web app', activeNow: 'Aktif sekarang', notifOn: 'Aktif di device ini', notifOff: 'Mati di device ini',
  loading: 'Memuat inbox…', syncFailed: 'Gagal menyinkronkan. Pesanmu aman.', retry: 'Coba lagi', shared: 'Berhasil dibagikan ke inbox Zapzap.', sharedDraft: 'Dibagikan dari aplikasi lain. Cek lalu kirim.',
  downloading: 'Mengunduh…', downloaded: 'Terunduh', downloadFailed: 'Gagal mengunduh.', copying: 'Menyalin…', copyFailed: 'Gagal menyalin.', prev: 'Gambar sebelumnya', next: 'Gambar berikutnya',
  sendFailed: 'Gagal mengirim pesan.', deleteFailed: 'Gagal menghapus pesan.', actionFailed: 'Gagal. Coba lagi.', pasteFailed: 'Clipboard tidak bisa dibaca. Paste langsung di kotak tulis.',
  edit: 'Edit', save: 'Simpan', cancel: 'Batal', addNote: 'Tambahkan catatan', editFailed: 'Gagal menyimpan. Teksmu masih ada, coba lagi.',
  moreActions: 'Aksi lainnya', deletedN: '{n} dipindah ke Sampah',
  saved: 'Tersimpan', saveCard: 'Simpan', unsave: 'Batal simpan', movedToSaved: 'Dipindah ke Tersimpan', backInInbox: 'Kembali ke inbox', savedEmpty: 'Belum ada yang disimpan', savedHint: 'Pilih Simpan di kartu supaya muncul di sini.',
  trash: 'Sampah', trashNote: 'Kartu di sini hilang permanen setelah 30 hari.', trashEmpty: 'Sampah kosong', restore: 'Pulihkan', restored: 'Dipulihkan',
  emptyTrash: 'Kosongkan Sampah', emptyTrashAsk: 'Hapus permanen semua isi Sampah? Ini tidak bisa dibatalkan.', trashEmptied: 'Sampah dikosongkan', loadOlder: 'Muat yang lebih lama',
  tag: 'Tag', tags: 'Tag', allTags: 'Semua tag', findTag: 'Cari atau buat tag', createTag: 'Buat “{name}”', noTags: 'Belum ada tag', noTagsHint: 'Pilih Tag di kartu untuk membuatnya.', tagEmpty: 'Belum ada kartu di tag ini', renameTag: 'Ganti nama tag', deleteTag: 'Hapus tag', deleteTagAsk: 'Hapus tag “{name}”? Kartunya tetap ada.', tagDeleted: 'Tag dihapus', tagTaken: 'Sudah ada tag lain dengan nama itu.',
  select: 'Pilih', selectAll: 'Pilih semua', selectedN: '{n} dipilih', selectionActions: 'Kartu terpilih', endSelect: 'Selesai memilih',
  markedRead: 'Ditandai dibaca', copiedN: '{n} disalin', savedN: '{n} dipindah ke Tersimpan', unsavedN: '{n} kembali ke inbox', restoredN: '{n} dipulihkan', partFailed: '{n} gagal diproses. Masih terpilih.',
  tooMany: 'Maksimal 10 gambar dalam satu kiriman.', fileTooBig: 'Ukuran setiap gambar maksimal 20 MB.', totalTooBig: 'Total ukuran gambar maksimal 50 MB.', badImage: 'Gambar tidak dapat dibaca.',
  pushUnsupported: 'Browser ini belum mendukung notifikasi web.', pushNoKey: 'VAPID key belum dikonfigurasi.', pushDenied: 'Izin notifikasi tidak diberikan.',
  loginKicker: 'Inbox pribadi antar-device', loginTitle1: 'Kirim sekarang.', loginTitle2: 'Ambil nanti.', loginLede: 'Inbox pribadi untuk teks, link, dan gambar antar-device milikmu. Lintas jaringan, tanpa chat, tanpa distraksi, riwayatnya tersimpan.',
  google: 'Lanjutkan dengan Google', loginOnly: 'Login hanya dengan Google', noPassword: 'Tanpa kata sandi', private: 'Private by default',
}

export const dictionaries = { en, id }
export const storedLang = (): Lang => { try { return localStorage.getItem(KEY) === 'id' ? 'id' : 'en' } catch { return 'en' } }
export const saveLang = (lang: Lang) => { try { localStorage.setItem(KEY, lang) } catch { /* private mode */ } }
export const translator = (lang: Lang) => (key: Key, values: Record<string, string | number> = {}) =>
  dictionaries[lang][key].replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))
export type T = ReturnType<typeof translator>
