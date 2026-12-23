# Panduan pemasangan AAMS RSUA V4.0
## 0. Sebelum memulai
1. Simpan ZIP V3.1.2, salinan spreadsheet dan semua berkas Google Drive. Jangan hapus sistem lama.
2. Di spreadsheet lama pilih **File → Download → Microsoft Excel (.xlsx)**. Unduh workbook lengkap, bukan hanya sheet Assets. Pastikan header lama, terutama AssetReports, tidak kosong. Bila ada header yang kosong namun sel berisi data, rapikan berdasarkan urutan kolom asli sebelum ekspor.
3. Simpan workbook secara privat; workbook lama mungkin mencakup hash password. Jangan unggah workbook ke GitHub.
4. Buat repositori test terpisah untuk V4. Gunakan data fiktif dahulu. Pastikan TI RS menyetujui penggunaan cloud, wilayah penyimpanan, pengelolaan akun, backup dan pengamanan data.

## 1. Buat Supabase project
- Buka https://supabase.com/dashboard dan buat New Project. Pilih paket Free untuk uji coba; pilih region sesuai arahan TI.
- Simpan password database pada password manager (jangan taruh di repo, chat, atau config.js).
- Di Authentication → Sign In / Providers, aktifkan Email/Password dan nonaktifkan pendaftaran user baru secara mandiri. Set minimum password minimal 8 karakter. Admin melakukan pembuatan akun.
- Tetapkan Auth Site URL ke URL HTTPS GitHub Pages (staging dulu).
- Di Settings → API Keys, catat **Project URL** dan **Publishable key** (atau legacy anon key).
  **JANGAN COPAS secret/service_role key ke web atau repositori frontend.**

## 2. Buat database
Buka Supabase → SQL Editor → New query. Salin isi file:
`supabase/migrations/202612180001_aams.sql`
Klik Run. Pastikan sukses dan muncul tabel aams_records, aams_revision, aams_rate, aams_upload_batches serta bucket **aams-private** pada Storage.
Bucket harus tetap private. Jangan buat public policies untuk record atau media.
Alternatif CLI: `supabase db push` setelah link proyek. Pilih satu metode awal; jangan keduanya pada saat yang sama.

## 3. Buat satu Super Administrator
1. Authentication → Users → Add user → Create new user. Masukkan email yang benar (gunakan email dari admin lama untuk migrasi) dan password kuat minimal 8 karakter; aktifkan auto confirm. Jangan gunakan password contoh.
2. Buka `supabase/BOOTSTRAP_ADMIN.sql`, ganti `GANTI_EMAIL_ADMIN@contoh.com` dengan email yang digunakan pada langkah 1.
3. Salin seluruh script ke SQL Editor lalu Run. SQL mengaitkan user Auth sebagai satu Super Administrator.
4. Tidak ada username/password default. Bila telah ada admin, SQL menolak membuat kedua.
5. Setelah berhasil login, gunakan **Manajemen Pengguna → Tambah pengguna** untuk membuat PJR, NIC dan perawat. Jika username bukan email, aplikasi memakai alias Auth internal; jangan pakai alias tersebut untuk reset email. Reset dilakukan Super Administrator melalui menu.

## 4. Deploy Edge Function (1 kali)
Gunakan Terminal di folder utama hasil ekstrak (folder yang berisi direktori `supabase/`). Install Node.js 20+ bila belum ada. Dengan Node/npm:
```bash
npx supabase login
npx supabase projects list
npx supabase link --project-ref PROJECT_REF_ANDA
npx supabase functions deploy aams --no-verify-jwt --use-api
```
Ganti PROJECT_REF_ANDA dengan referensi proyek milik Anda, bukan URL penuh.
CLI mungkin meminta login/akses akun. Login hanya dengan akun sendiri.
Supabase menyiapkan SUPABASE_URL, SUPABASE_ANON_KEY dan SUPABASE_SERVICE_ROLE_KEY di runtime Edge Functions. Jangan menyimpannya dalam file web. Jika salah satu belum tersedia, cek Edge Functions Secrets di dashboard, hanya pada server.
Periksa Function **aams** muncul dan endpoint `https://PROJECT_REF_ANDA.supabase.co/functions/v1/aams` aktif.
Fungsi sengaja menonaktifkan verifikasi JWT pada gateway karena ada QR publik dan login; setiap tindakan privat tetap diverifikasi di fungsi melalui Supabase Auth, profil aktif, dan izin tindakan. Jangan hapus pemeriksaan tersebut.

## 5. Isi config frontend dan unggah
Buka `web/config.js`, isi:
```js
window.AAMS_CONFIG = {
  SUPABASE_URL: 'https://PROJECT_REF_ANDA.supabase.co',
  SUPABASE_KEY: 'PUBLISHABLE_KEY_ANDA'
};
```
- Unggah **seluruh isi folder web** (index.html, app.js, incident.js, v3.js, supabase-api.js, backup.js, config.js, styles.css, assets/, logo dll.) ke root repository GitHub Pages yang dipilih.
- Settings → Pages → branch yang sesuai → root → Save.
- Jangan unggah direktori supabase, tests, backup Excel, file password, atau file rahasia ke repo frontend.
- Buka URL HTTPS GitHub Pages. Login sebagai email/password admin dari tahap 3.

### 5b. Alternatif: deploy otomatis lewat GitHub Actions (opsional, direkomendasikan)
Paket ini sudah menyertakan `.github/workflows/deploy-pages.yml`. Dengan cara ini seluruh repo (termasuk `supabase/` dan `tests/`) tetap tersimpan sebagai satu riwayat git, tapi yang dipublikasikan ke Pages hanya isi folder `web/`.
1. Push seluruh isi ZIP ini (struktur folder apa adanya, jangan dipindah ke root) ke repository GitHub.
2. Di repo → **Settings → Secrets and variables → Actions → New repository secret**, buat dua secret:
   - `SUPABASE_URL` → Project URL Anda (`https://PROJECT_REF_ANDA.supabase.co`)
   - `SUPABASE_ANON_KEY` → Publishable/anon key Anda
   Jangan pernah membuat secret berisi `service_role` key untuk keperluan ini.
3. Biarkan `web/config.js` di repo tetap berisi placeholder (`GANTI_PROJECT_REF`, dst) — jangan diisi nilai asli secara manual kalau memakai cara ini. Workflow akan menimpa isinya secara otomatis saat build, memakai nilai dari dua secret di atas, sehingga nilai aslinya **tidak pernah tersimpan di riwayat git repo**.
4. Di repo → **Settings → Pages → Build and deployment → Source**, pilih **GitHub Actions** (bukan "Deploy from a branch").
5. Setiap push ke branch `main` akan otomatis: (a) menjalankan `node --test tests/engine.test.mjs tests/edge.mock.test.mjs`, (b) menulis ulang `web/config.js` dari kedua secret di atas, lalu (c) mem-publish isi `web/` sebagai situs Pages — semua hanya jika tes lulus dan kedua secret terisi.
6. Lihat progres di tab **Actions**; URL situs muncul di ringkasan job `deploy` setelah sukses.
7. Catatan penting: menyembunyikan nilai ini dari riwayat git bukan berarti menyembunyikannya dari pengguna situs. Browser pengunjung tetap akan menerima Project URL dan anon key tersebut di setiap request jaringan (bisa dilihat lewat DevTools) — ini memang cara kerja anon key yang didesain publik oleh Supabase, dan keamanan sebenarnya tetap ditegakkan oleh Edge Function + RLS, bukan oleh menyembunyikan nilai ini.

## 6. Migrasi workbook lama
1. Pada V4 baru dengan hanya satu Super Administrator, klik **Ekspor & Backup → Migrasi dari Google Sheets**.
2. Pilih .xlsx yang sudah diunduh. Klik Validasi & migrasi, periksa jumlah baris, lalu konfirmasi.
3. Import bersifat atomik: konflik ID/kode akan membatalkan transaksi. Database operasional harus kosong; jangan jalankan ulang setelah migrasi berhasil.
4. ID/kode aset, lokasi, status, histori laporan, delegasi, dan dokumen metadata dipertahankan. Jika username admin lama sama, ID admin lama juga dipertahankan. Semua akun selain admin masuk sebagai Nonaktif; reset password dan ubah status menjadi Aktif di Manajemen Pengguna. Password lama tidak diimpor.
5. Cocokkan jumlah aset, laporan, peminjaman, maintenance dan stock opname antara spreadsheet lama & V4. Cek minimal 10 sampel ID/kode aset.
6. Lokasi biner lampiran lama tetap Google Drive. Tombol unduh membuka referensi Drive lama; izin Drive tetap berlaku. Unduh dan cadangkan media lama secara terpisah.
7. QR lama mengarah ke alamat frontend lama. QR tetap dapat digunakan tanpa cetak ulang **jika** frontend dipindah ke alamat dan path GitHub Pages yang sama serta ID aset tetap sama. Uji di staging dan baru pindahkan ke URL sebelumnya setelah disetujui.

Jika gagal, jangan mengubah data lama. Periksa pesan error; database V4 yang telah berisi data perlu prosedur pemulihan terpisah, bukan mengulang impor secara paksa.

## 7. Uji penerimaan (wajib)
- Login admin, buat PJR, NIC dan perawat; cek hak akses serta password minimal 8.
- Login perawat, pastikan tidak dapat mengedit master aset/ubah role.
- Buat alat fiktif dan QR, scan dari mode incognito. Isi nama/unit/jabatan, kategori, kondisi, kronologi, tindakan. Tidak ada prioritas atau nomor kontak. Kirim tanpa lampiran dan pastikan nomor laporan muncul, tanpa notifikasi sesi habis.
- Ulangi memakai foto dan video; pastikan NIC/PJR dapat unduh dan tamu tidak punya akses unduh. Belum login harus tetap dapat melapor. Uji koneksi lambat, file gagal, file terlalu besar.
- Scan dalam keadaan login dan pastikan identitas otomatis, bukan input manual.
- NIC verifikasi laporan; status jadi Diproses serta tiket maintenance dibuat. Coba tutup sebelum selesai; harus ditolak. Catat status Selesai dengan bukti teknis, lalu tutup oleh PJR. Pastikan aset tidak otomatis dianggap siap.
- Aktifkan delegasi NIC hanya OK 1, lakukan tindakan di OK 1 dan pastikan tindakan delegasi di OK 2 ditolak. Uji pencabutan dan masa berlaku.
- Stock opname: buka sesi, periksa aset, tutup setelah lengkap.
- Backup XLSX: pilih Ekspor & Backup → Unduh Excel (.xlsx). Buka Excel dan periksa 19 sheet. Workbook tidak menyertakan isi file foto/video.
- Uji 2 user pada laporan yang sama bersamaan; tak boleh menciptakan dua tiket tindak lanjut.
- Pastikan folder/bucket private serta akun nonaktif tidak dapat mengakses API/unduh dokumen baru. Uji logout dan sesi habis.
- Catat waktu kirim form dibanding V3 dengan jaringan yang sama. Belum ada klaim angka kecepatan spesifik.

## 8. Kuota dan keamanan
Paket Free pada saat dokumentasi dicek: database 500 MB, storage 1 GB, 5 GB egress dan 5 GB cached egress, proyek bisa dijeda setelah satu minggu tidak aktif. Periksa kuota terbaru di https://supabase.com/pricing. Video cepat memenuhi storage; pantau penggunaan.
Gunakan aplikasi hanya sebagai register operasional aset: jangan menyimpan data pasien, jangan mengambil foto label medis yang bisa mengidentifikasi pasien, dan jangan mengandalkan aplikasi sebagai satu-satunya jalur pelaporan gangguan kritis. Hubungi NIC langsung sesuai SOP. Backup XLSX berkala ke tempat penyimpanan internal yang diizinkan; salin berkas media privat terpisah; uji prosedur pemulihan.
Jangan meneruskan tautan media privat ke pihak yang tidak memiliki kewenangan. WhatsApp hanya teks manual; unduh berkas dan lampirkan sesuai kebijakan RS.

## 9. Dokumentasi resmi dan debugging
- Supabase Edge Function deploy: https://supabase.com/docs/guides/functions/deploy
- Supabase Function Auth: https://supabase.com/docs/guides/functions/auth
- Storage signed uploads: https://supabase.com/docs/reference/javascript/file-buckets-createsigneduploadurl
- SheetJS standalone: https://docs.sheetjs.com/docs/installation/standalone/
- Kalau halaman login gagal, cek config.js, Function aams, Auth email/password, lalu Logs. Jangan bagikan token, password, hash, nama petugas, atau media pada log.
- Jalankan tes logika/mock dari folder utama: `node --test tests/engine.test.mjs tests/edge.mock.test.mjs` (Node 24).
- Browser smoke opsional: `npm install --no-save playwright`, install Chromium Playwright, lalu `CHROMIUM_PATH=/path/ke/chromium node tests/browser-smoke.mjs`. Uji ini memakai API mock, bukan Supabase asli.
