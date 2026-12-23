# AAMS RSUA V4.0 — Supabase Edition
Paket migrasi dari AAMS RSUA V3.1.2 untuk Instalasi Anestesi RSUA. **Kode siap dipasang pada proyek uji; belum terhubung ke Supabase milik Anda.** Jangan menimpa sistem aktif sebelum pengujian akhir dan persetujuan pengelola TI RS.

## Mulai di sini
Baca **PANDUAN_INSTALASI.md**. Isi ZIP:
- `web/`: seluruh frontend yang diunggah ke GitHub Pages; termasuk logo, CSS, JavaScript, dan aset lama.
- `supabase/migrations/202612180001_aams.sql`: skema PostgreSQL, indeks, kontrol akses database, bucket privat, fungsi transaksi dan limiter.
- `supabase/functions/aams/index.ts` + `engine.mjs`: Edge Function dan logika bisnis.
- `supabase/BOOTSTRAP_ADMIN.sql`: kaitkan satu akun Supabase Auth sebagai Super Administrator.
- `tests/`: 15 tes lokal logika dan API mock, plus skrip smoke test browser yang bisa dijalankan kemudian.

## Fitur
- Inventaris, QR, dashboard, kalibrasi/pemeliharaan, mutasi, peminjaman, stock opname, dokumen, laporan, audit, persetujuan, notifikasi dan pengaturan dari V3.
- Pelaporan QR tanpa login. Pengguna login mendapatkan identitas otomatis. Tanpa prioritas dan kontak.
- Media sampai lima foto (5 MB masing-masing), satu video (20 MB, 30 detik), jumlah maksimal 25 MB. Unggahan langsung ke Storage privat menggunakan izin unggah spesifik objek. Media dapat diunduh petugas berwenang.
- Super Administrator tunggal, PJR, NIC, Perawat Pelaksana. NIC dapat menjalankan hak tertentu PJR berdasarkan delegasi lokasi dengan masa berlaku maksimal 7 hari. Verifikasi laporan dan tindak lanjut menurut kewenangan.
- Menu **Ekspor & Backup**: unduh workbook XLSX 19 sheet, migrasi data Google Sheets lama, pembersihan unggahan kedaluwarsa. Workbook tidak menyimpan password, token, tautan Auth, atau isi biner media.
- Login memakai Supabase Auth dan token yang diperbarui saat diperlukan. Password min 8 karakter, batas 72 byte. Admin mengelola/reset akun; pendaftaran mandiri harus dimatikan.

## Arsitektur & keputusan implementasi
Frontend statis → Supabase Edge Function → PostgreSQL / Auth / Storage.
Tidak ada Apps Script untuk V4. Database menggunakan record JSONB bertipe modul dengan indeks unik ID/kode, dan transaksi perubahan atomik yang memeriksa revisi. Ini dipilih agar 19 struktur lama dapat dimigrasikan tanpa mengubah format objek dan ID aset. Bukan 19 tabel SQL terpisah; setiap modul menjadi satu sheet di ekspor Excel. QR publik mengambil satu aset dan histori terkait; operasi lain menggunakan subset modul bila memungkinkan. Dashboard masih mengunduh snapshot data yang diizinkan; performa aktual bergantung ukuran data, jaringan, perangkat, dan Supabase. Belum ada benchmark pada tenant asli.

## Batasan
- Tidak ada proyek Supabase aktif yang dikonfigurasi di paket ini. Pengujian langsung terhadap Auth/Storage/PostgreSQL belum dilakukan; browser headless pada lingkungan pembuat berkas tidak tersedia. Uji browser smoke disediakan untuk dijalankan ketika Chromium tersedia.
- Media lama tetap pada Google Drive dengan izin Drive asli; migrasi Excel menyalin metadata referensi file, bukan berkasnya. Media baru disimpan di Storage privat. Backup XLSX bukan backup penuh media atau password. Lakukan backup database dan objek media terpisah sesuai kebijakan RS.
- Durasi video diperiksa di browser dan nilai yang dinyatakan divalidasi pada server; inspeksi isi video/malware belum diterapkan. Ukuran dan tipe MIME objek dicek sebelum laporan disimpan. Jangan menyertakan pasien, rekam medis, identitas pasien, layar monitor berisi data pasien.
- Limit dasar: 5 persiapan media per 10 menit/akun atau aset, 60 persiapan per 24 jam untuk masing-masing kelompok tamu/petugas; batas lain pada lookup, login dan submission untuk mencegah spam. Bisa disesuaikan oleh TI setelah pengujian. Bersihkan upload gagal via menu admin; aktivitas ini belum otomatis.
- WhatsApp Business API, Daily Checklists, dan Shift Handover ditunda sesuai keputusan sebelumnya. Bagikan teks WhatsApp manual; unduh media lalu lampirkan manual. Tidak ada push WhatsApp otomatis atau realtime websocket.
- Sesi, token, Auth, dan izin akses perlu diuji langsung pada proyek sebelum produksi. Kebijakan akses user/hak admin serta izin file media harus dijaga. Paket ini bukan sertifikasi keamanan/kelayakan operasional RS.
