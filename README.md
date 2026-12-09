# Laporan Grup WA

Bookmarklet untuk elnusagps.com/v3 dan petrofingps.com/v3 yang menyusun laporan WhatsApp untuk MT yang berhenti.

## Pasang (sekali saja)

Buat bookmark baru bernama `Laporan MT`, lalu isi URL-nya dengan isi file [`loader.txt`](loader.txt).
Bookmark ini memuat `laporan-mt.js` terbaru dari GitHub Pages setiap kali diklik, jadi pembaruan kode langsung terpakai tanpa mengganti bookmark (paling lambat sekitar 10 menit setelah commit).

## Mengubah kode

Edit `laporan-mt.js` lalu commit ke branch `main`. Naikkan `VERSION` di baris atas supaya versi baru terlihat di judul kotak laporan.

## Link spreadsheet AMT

`SHEET_URL` sengaja dikosongkan karena repo ini publik. Setiap pengguna mengisi link sheet daerahnya lewat tombol **Sumber AMT** di kotak laporan; link tersimpan di browser masing-masing.
