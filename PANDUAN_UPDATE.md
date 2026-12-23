# AAMS RSUA V4.3 — Arsip & Hapus Permanen

Paket pembaruan untuk AAMS RSUA V4/V4.1/V4.2 yang sudah berjalan dengan GitHub Pages dan Supabase. 
Tidak perlu terminal, proyek Supabase baru, token baru, migrasi SQL, atau bootstrap admin.
Jangan upload ZIP sebagai satu file. Ekstrak ZIP menggunakan Finder.

## Kenapa arsip sebelumnya gagal?

Pesan "Aset tidak ditemukan atau sudah dihapus." dalam dialog arsip cocok dengan pesan backend V4 lama.
Frontend V4.2 mengirim daftar ID (ids), sedangkan fungsi deleteAsset versi awal menerima satu ID (id).
Ini indikasi ketidaksesuaian versi, bukan bukti bahwa aset telah terhapus. V4.3 memeriksa versi server 
sebelum menjalankan operasi arsip/pulihkan/hapus. Jika belum siap, tampil pesan instruksi deployment.
Backend dan frontend harus sama-sama diperbarui.

## Persiapan

- Jadwalkan waktu pemeliharaan dan informasikan petugas.
- Unduh ZIP repository: Code → Download ZIP.
- Unduh backup data asli dari aplikasi (bukan laporan inventaris). Cadangkan file media privat sesuai SOP.
  Jangan mengunggah backup database rumah sakit ke GitHub.
- Jangan ubah workflow, Secrets, config.js, backup.js, supabase-api.js, file logo/media, atau SQL migration.
- Uji terlebih dahulu menggunakan aset fiktif tanpa foto, dokumen, atau transaksi.

## 1. Update BACKEND Supabase (wajib, terlebih dahulu)

1. Buka GitHub repository dimsur986/AAMS-3-.
2. Masuk tab Code → supabase → functions → aams.
3. Add file → Upload files.
4. Dari ZIP yang diekstrak, buka supabase/functions/aams. Unggah **index.ts dan engine.mjs**.
   Kedua file harus menggantikan versi lama di folder aams yang sama.
5. Commit changes ke branch main, pesan: AAMS V4.3 backend.
6. Buka tab Actions → Deploy Supabase Backend V2 (atau nama workflow backend yang selama ini digunakan).
7. Klik Run workflow → main → Run workflow. Jangan gunakan Re-run jobs pada deployment lama.
8. Tunggu centang hijau; buka detail job jika gagal dan periksa error.
9. Pastikan Edge Function bernama aams telah diperbarui pada project Supabase yang sama dengan 
   SUPABASE_URL di GitHub Secrets. Jika perlu, buka Dashboard Supabase → Edge Functions → aams.
   Fungsi V4.3 mengembalikan archiveLifecycleVersion: 43 melalui getAllData;
   health action incidentHealthV312 mengembalikan version: 4.3.0.

Jangan lanjut ke frontend baru sebelum deployment backend berhasil.
SQL tidak perlu diulang, karena penghapusan memanfaatkan RPC aams_commit yang sudah ada.

## 2. Update FRONTEND GitHub Pages

1. Di repository yang sama, buka Code → web → Add file → Upload files.
2. Dari folder web paket ZIP, upload keenam file:
   - index.html
   - app.js
   - styles.css
   - v3.js
   - archive.js
   - inventory-report.js
3. Commit changes ke main: AAMS V4.3 archive dan hapus.
4. Buka Actions → Deploy AAMS Frontend V2 (atau nama workflow GitHub Pages yang digunakan).
   Jika tidak berjalan otomatis, pilih Run workflow dari main.
5. Tunggu centang hijau dan buka https://dimsur986.github.io/AAMS-3-/.
6. Tekan Command + Shift + R, lalu login Super Administrator.
7. Buka menu Arsip Aset. Jika ada notifikasi Backend arsip belum diperbarui,
   ulangi verifikasi tahap 1 sebelum melakukan perubahan data. Pastikan branch,
   project ref Supabase, deployment Edge Function aams, dan kedua file benar.
   
Opsional: unggah tests/engine.test.mjs dan tests/edge.mock.test.mjs ke folder tests
agar workflow Pages juga menguji fitur V4.3. Dua file tes CJS lainnya tersedia bagi
pengembang. Tidak perlu upload file hasil pengujian, README ini, atau ZIP ke web/.

## 3. Cara menghapus

- Daftar Aset → Arsipkan Aset → isi alasan → konfirmasi.
- Buka Arsip Aset → Daftar Arsip → cari kode dan nama.
- Dalam kartu aset, klik tombol merah **Hapus Permanen**.
- Masukkan alasan penghapusan, ketik kode aset persis seperti yang tampil, centang persetujuan.
- Klik Ya, Hapus Permanen.

Contoh: untuk data uji bernama mesin giling dengan kode 1, ketik 1 pada kolom konfirmasi.
Jangan melakukan contoh pada aset riil tanpa persetujuan penghapusan inventaris yang berwenang.

Hapus permanen hanya Super Administrator. Satu aset per operasi; tidak ada hapus massal permanen.
Aset aktif harus terlebih dahulu diarsipkan. Jika masih memiliki transaksi atau dokumen,
pertahankan status arsip. Aset yang sudah dihapus tidak dapat dipulihkan melalui menu Arsip.

## Batas keamanan

- Hapus ditolak jika ada laporan, pemeliharaan/kalibrasi, mutasi, peminjaman, stock opname,
  dokumen aset atau pengajuan transaksi yang terkait, termasuk riwayat yang sudah selesai.
- Foto atau dokumen yang tercatat di master aset juga memblokir hapus permanen.
- Tidak ada penghapusan bertingkat (cascade) terhadap tabel lain atau file Storage.
  Audit lama tetap tersimpan; audit baru PURGE_ASSET mencatat aktor, waktu, kode, ID, nama dan alasan.
- Penghapusan master dan pencatatan audit dilakukan dalam satu commit database atomik.
- QR ID yang terhapus tidak dapat membuka master tersebut. Tarik label QR lama dan hindari
  memakai kembali kode aset yang pernah digunakan untuk mencegah kekeliruan identifikasi.
- Arsip/pulih tetap tersedia untuk admin dan PJR sesuai izin, termasuk arsip massal maksimal 100.
- QR publik dinonaktifkan selama diarsipkan. Pemulihan menjadi Perlu Verifikasi.

## Backup dan restore

- Backup asli tetap 19 worksheet dan 20 kolom awal Assets tidak berubah.
- 9 kolom metadata arsip/pemulihan V4.2 tetap dipertahankan.
- File backup lama tanpa metadata tersebut kompatibel melalui mekanisme migrasi database kosong.
- Backup baru setelah hapus tidak berisi master aset yang sudah dihapus, tetapi audit tetap tercatat.
- Backup sebelum hapus mungkin masih memuat aset tersebut. Restore yang tersedia bukan undo
  satu aset pada database aktif; jangan menjalankan migrasi/restore terhadap sistem produksi aktif.
- Media privat dan akun autentikasi tetap membutuhkan prosedur pencadangan tersendiri.
- Laporan inventaris Excel V4.1 tetap tersedia, terpisah dari backup database.

## Pengujian

33 tes logika, API mock, UI mock, dan format laporan Excel lulus. Tidak dilakukan deploy
langsung, penghapusan data produksi, atau pengujian end-to-end pada proyek Supabase live.
Uji satu aset fiktif dan pastikan audit terlihat sebelum memakai fitur di produksi.
