# Changelog

Perubahan Zapzap dari sudut pandang pemakai. Versi terbaru di atas. Selama masih MVP, nomor versinya `0.x`.

## 0.11.0 — 2026-12-31

### Berubah
- Kartu yang diberi tag sekarang otomatis masuk **Saved** setelah panel tag ditutup, juga untuk banyak kartu sekaligus. Ada Undo, yang mengembalikan kartu ke inbox dan melepas tag yang baru ditambahkan. Bisa dimatikan di Settings, berlaku per perangkat.
- Tombol Saved di deretan filter jadi ikon di semua ukuran layar, dan diberi jarak dari filter jenis bersama ikon tag.

### Diperbaiki
- Di HP, tulisan di tombol filter tidak lagi mepet ke satu sisi.

## 0.10.0 — 2026-12-31

### Baru
- **Tag** di kartu, lewat menu ⋯ atau untuk banyak kartu sekaligus di mode pilih. Satu kartu bisa punya beberapa tag, dan tidak pindah dari inbox.
- Ikon tag di deretan filter membuka daftar semua tag, masing-masing seperti folder. Nama tag bisa diganti atau dihapus; kartunya tetap ada.
- Pencarian juga menemukan nama tag.

Untuk yang self-host: jalankan `npm run db:remote` sebelum deploy, karena versi ini menambah tabel database.

## 0.9.0 — 2026-12-31

### Baru
- **Pilih** beberapa kartu sekaligus, lewat menu ⋯ atau tekan lama di HP dan tablet. Kartu terpilih bisa disimpan, ditandai dibaca, disalin, atau dipindah ke Sampah sekaligus. Di Sampah bisa dipulihkan sekaligus.
- Satu **Urungkan** untuk semua kartu yang dihapus atau disimpan bersamaan.
- Di desktop: Shift+klik memilih rentang, Esc keluar.

## 0.8.0 — 2026-12-31

### Diperbaiki
- Pencarian menemukan judul halaman di kartu link, di inbox, Tersimpan, dan Sampah. Judul link lama terisi sedikit demi sedikit selama aplikasi dibuka.
- Karakter `%` dan `_` dicari apa adanya, dan kalimat panjang bisa dicari.

Untuk yang self-host: jalankan `npm run db:remote` sebelum deploy, karena versi ini menambah kolom database.

## 0.7.0 — 2026-12-31

### Diubah
- Kartu yang di-**Simpan** pindah dari inbox ke tab **Tersimpan**, dan tidak lagi dihitung sebagai belum dibaca. **Batal simpan** mengembalikannya ke inbox di tanggal asalnya. Pencarian dari inbox tetap menemukannya.

### Baru
- **Urungkan** setelah menyimpan atau membatalkan simpan.

## 0.6.0 — 2026-12-31

### Baru
- **Simpan** kartu lewat menu ⋯. Kartu yang disimpan muncul di tab **Tersimpan** di semua perangkat.
- **Sampah** (dibuka dari Setelan): kartu yang dihapus bertahan 30 hari dan bisa dipulihkan, atau dibuang sekaligus lewat **Kosongkan Sampah**.

### Diubah
- Menghapus kartu sekarang memindahkannya ke Sampah. Kartu yang dihapus sebelum versi ini tidak muncul di sana.
- HP, tablet, dan desktop memakai menu yang sama: **Salin** dan **⋯**. Menu di desktop bisa dipakai dengan keyboard.

Untuk yang self-host: jalankan `npm run db:remote` sebelum deploy, karena versi ini menambah kolom database.

## 0.5.0 — 2026-12-31

### Diubah
- Kartu link menampilkan judul halaman dan nama situs, bukan URL panjang. Catatanmu sendiri tetap dipakai kalau ada.

## 0.4.0 — 2026-12-31

### Baru
- Gambar kecil (thumbnail) di kartu link.
- Tombol untuk memuat pesan yang lebih lama.
- Ekstensi Chrome menampilkan tanda ✓ atau ! setelah mengirim.

### Diubah
- Di tablet posisi landscape, kartu hanya menampilkan **Salin**; aksi lain ada di menu ⋯.

### Diperbaiki
- Share dari Android ke Zapzap gagal.
- Share beberapa foto sekaligus sekarang menyimpan semuanya.
- Pesan gagal kirim tetap terlihat saat lembar tulis ditutup.
- Beberapa hapus berturut-turut semuanya bisa diurungkan.
- Teks yang dibagikan dari aplikasi lain tidak terkirim dua kali setelah halaman dimuat ulang.
- Tombol Back menutup penampil gambar dan Setelan, bukan keluar dari aplikasi.
- Di desktop, tombol yang tersembunyi tidak lagi mempersempit teks.

## 0.3.0 — 2026-12-31

### Baru
- Tempel (paste) gambar langsung di kotak tulis.
- Edit teks kartu yang sudah terkirim.
- Hapus bisa diurungkan selama beberapa detik.
- Pilihan bahasa: English (bawaan) dan Bahasa Indonesia.

### Diubah
- Tampilan baru untuk inbox, menu Setelan, popup ekstensi Chrome, dan logo.

## 0.2.0 — 2026-09-26

### Baru
- Tombol salin di tiap pesan.

### Diubah
- Ikon aksi pesan diseragamkan.

## 0.1.0 — 2026-09-20

### Baru
- Versi pertama: inbox pribadi untuk teks, link, dan gambar lintas perangkat, dengan PWA, ekstensi Chrome, login Google, dan notifikasi web.
