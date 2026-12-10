# Sistem Operasional Internal PT Putra Artha Solusindo

## Tentang Aplikasi Ini
Website ini adalah **aplikasi dashboard manajemen operasional kantor berbasis web** yang dibangun khusus untuk kebutuhan kerja internal **PT Putra Artha Solusindo**. Aplikasi ini menghubungkan aktivitas lapangan para teknisi dan staf dengan pimpinan perusahaan (Direktur) dalam satu sistem terpadu yang dapat diakses melalui browser komputer maupun ponsel.

## Tujuan Pembuatan Aplikasi
Sebelumnya, pelaporan jadwal kerja harian tim di luar kantor dilakukan secara terpisah melalui pesan chat, sehingga pimpinan kesulitan memastikan ketersediaan personel saat ada permintaan pekerjaan baru dari klien. Aplikasi ini dibuat dengan tiga tujuan utama:
1. **Transparansi Ketersediaan Tim:** Memudahkan Direktur (Mas Hanif dan Mas Topan) melihat jadwal serta beban kerja seluruh karyawan secara langsung agar pembagian tugas tidak saling bentrok.
2. **Tertib Dokumentasi Pekerjaan Lapangan:** Mencatat rencana jadwal kerja, jam selesai aktual di lapangan, hingga laporan hasil pekerjaan beserta bukti foto lokasi secara terstruktur.
3. **Keamanan dan Kejelasan Pencairan Biaya (Klaim):** Merapikan pengajuan uang makan, transportasi, akomodasi, maupun pembelian material darurat beserta bukti nota dan bukti transfer dana dari perusahaan.

## Fungsi Utama Aplikasi
### 1. Fungsi untuk Karyawan (Teknisi, Presales, Administrasi, dan Magang)
- **Dashboard dan Kalender Pribadi (W1):** Melihat jadwal kerja yang sudah disetujui serta daftar pengajuan yang perlu segera ditindaklanjuti atau direvisi.
- **Pengajuan Jadwal Kerja (W2):** Mengisi rencana pekerjaan (nama pekerjaan, lokasi klien, kategori, tanggal dan jam rencana, serta rekan kerja), memeriksa bentrok jadwal secara otomatis, lalu menyimpannya sebagai konsep sementara (Draft) atau mengirimkannya untuk disetujui.
- **Pencatatan Selesai Kerja dan Jam Aktual (W4):** Menandai pekerjaan yang telah selesai, mengisi waktu selesai sebenarnya, menghitung selisih durasi dari rencana awal, dan menulis alasan apabila jam selesai berubah.
- **Laporan Kerja Lapangan / Work Report (W5):** Terbuka setelah pekerjaan ditandai selesai pada tahap W4. Karyawan menuliskan ringkasan hasil pekerjaan, status hasil, kendala lapangan, serta wajib melampirkan minimal satu foto dokumentasi lokasi.
- **Pengajuan dan Pemantauan Klaim Biaya (W6 dan W7):** Mengajukan rincian biaya operasional dengan nomor klaim otomatis (`KLM-YYYY-XXXX`), mengunggah foto struk/nota ke penyimpanan privat, merevisi klaim yang ditolak, dan melihat bukti transfer dana saat klaim selesai dibayarkan.
- **Profil dan Rekening Bank:** Menyimpan informasi rekening bank pribadi yang otomatis tercatat saat mengajukan klaim biaya.

### 2. Fungsi untuk Direktur (Pimpinan Perusahaan)
- **Dashboard dan Antrean Persetujuan (W8):** Meninjau seluruh pengajuan jadwal kerja karyawan untuk disetujui atau ditolak (penolakan wajib disertai alasan agar karyawan tahu bagian mana yang harus diperbaiki).
- **Pemeriksaan Klaim Per Item (W9):** Memeriksa rincian pengeluaran dan foto nota karyawan melalui tautan privat, mencentang item biaya yang disetujui, sementara sistem menghitung ulang total nominal yang disetujui secara otomatis di server.
- **Konfirmasi Transfer Dana (W10):** Mencatat tanggal dan jam transfer serta mengunggah bukti transfer bank. Setelah dikonfirmasi, status klaim berubah menjadi selesai dibayarkan (`claimed`) dan terkunci permanen agar data keuangan tidak dapat diubah lagi.
- **Kalender Tim, Tinjauan Laporan Kerja, dan Rekap (W11):** Memantau ketersediaan seluruh karyawan dalam tampilan kalender tim, memeriksa laporan kerja lapangan, melihat ringkasan operasional, serta mengunduh laporan klaim ke format berkas tabel (CSV) untuk kebutuhan pembukuan.

## Alamat Akses Aplikasi dan Dokumentasi Layanan
- **Website Utama:** https://kantorptpas.vercel.app
- **Server Layanan Data (Backend):** https://pas-dashboard-backend.vercel.app
- **Dokumentasi Layanan Interaktif (Swagger):** https://pas-dashboard-backend.vercel.app/api-docs
- **Berkas Ekspor Postman:** `docs/postman/openapi-spec.json`

## Status Progres Pengembangan (Fokus Operasional Non-Cuti)
| Bagian Sistem | Status | Penjelasan Kondisi Saat Ini |
| :--- | :--- | :--- |
| Masuk Akun dan Hak Akses | Selesai | Sesi masuk berlaku selama 7 hari (1 minggu) untuk kenyamanan operasional harian, dilengkapi pembatasan percobaan masuk untuk keamanan |
| Jadwal Kerja dan Kalender Tim (W1, W2, W8, W11) | Selesai | Simpan konsep sementara (Draft), kirim persetujuan, deteksi bentrok jadwal otomatis, tolak wajib alasan, revisi kirim ulang, dan tampilan ketersediaan tim |
| Selesai Kerja dan Laporan Lapangan (W4, W5) | Selesai | Pencatatan jam aktual, penguncian formulir laporan kerja sebelum W4 selesai, dan syarat wajib minimal 1 foto dokumentasi privat |
| Klaim Biaya dan Konfirmasi Transfer (W6-W10) | Selesai | Klaim banyak item sekaligus, unggah foto nota privat, revisi saat ditolak, verifikasi centang per item di server, unggah bukti transfer, serta penguncian permanen status `claimed` di server dan basis data |
| Keamanan Penyimpanan Berkas Privat | Selesai | Validasi isi asli berkas (JPEG, PNG, WEBP, PDF maksimal 3 MB), kompresi otomatis foto besar sebelum unggah, dan pembacaan gambar via tautan sementara terenkripsi |
| Pengujian Kualitas dan Otomasi | Selesai | 52 pengujian unit backend lulus (cakupan baris kode 75,46 persen), 8 skenario pengujian menyeluruh di server produksi lulus, serta pengecekan otomatis di GitHub Actions |
| Modul Pengajuan Cuti (W3) | Ditunda | Sengaja belum diaktifkan sesuai arahan diskusi kantor hingga aturan jatah cuti tahunan ditetapkan oleh manajemen |

## Penjelasan Kode Layar (W1 sampai W11)
| Kode | Nama Modul | Pengguna | Fungsi Singkat | Status |
| :--- | :--- | :--- | :--- | :--- |
| **W1** | Kalender Karyawan | Karyawan | Melihat jadwal kerja pribadi yang disetujui dan daftar tugas yang perlu ditindaklanjuti | Aktif |
| **W2** | Ajukan Jadwal Kerja | Karyawan | Membuat pengajuan rencana kerja lapangan (Draft atau Pending) dengan cek bentrok otomatis | Aktif |
| **W3** | Ajukan Cuti | Karyawan | Pengajuan permohonan cuti dan pemantauan sisa kuota cuti | Ditunda |
| **W4** | Tandai Selesai & Jam Aktual | Karyawan | Menandai pekerjaan selesai dan mencatat waktu selesai sebenarnya beserta alasan jika berubah | Aktif |
| **W5** | Laporan Kerja (Work Report) | Karyawan | Mengisi hasil pekerjaan lapangan, kendala, dan wajib mengunggah minimal 1 foto lokasi | Aktif |
| **W6** | Ajukan Klaim Biaya | Karyawan | Mencatat daftar biaya operasional beserta foto nota/struk untuk diganti perusahaan | Aktif |
| **W7** | Daftar Klaim Saya | Karyawan | Memantau status pengajuan klaim, melakukan revisi bila ditolak, dan melihat bukti transfer | Aktif |
| **W8** | Antrean Persetujuan | Direktur | Menyetujui atau menolak pengajuan jadwal kerja karyawan beserta catatan alasan | Aktif |
| **W9** | Tinjau Klaim Biaya | Direktur | Memeriksa nota dan mencentang item biaya yang disetujui sebelum proses transfer | Aktif |
| **W10** | Konfirmasi Transfer | Direktur | Mencatat waktu transfer, mengunggah bukti transfer, dan mengunci status klaim secara permanen | Aktif |
| **W11** | Kalender Tim & Rekap | Direktur | Memantau jadwal seluruh karyawan, meninjau laporan kerja, dan mengunduh rekap klaim (CSV) | Aktif |

## Daftar Akun Terdaftar
Kata sandi akun demo tersedia langsung pada halaman masuk aplikasi dan tidak dicantumkan di repositori ini demi keamanan.

| Email | Peran | Jabatan |
| :--- | :--- | :--- |
| `hanif@pas.local` | Direktur | Direktur |
| `topan@pas.local` | Direktur | Direktur |
| `izzani@pas.local` | Karyawan | Presales Engineer |
| `adit@pas.local` | Karyawan | Technician |
| `yogi@pas.local` | Karyawan | Administrasi |
| `damar@pas.local` | Karyawan | Magang |
| `reza@pas.local` | Karyawan | Magang |

## Teknologi dan Struktur Folder
- **`frontend/`:** Antarmuka pengguna menggunakan React, TypeScript, Vite, dan Tailwind CSS.
- **`backend/`:** Server layanan data menggunakan Node.js, Express, TypeScript, dan basis data PostgreSQL + penyimpanan berkas privat Supabase.
- **`docs/`:** Dokumentasi proyek yang tertata dalam empat sub-folder: `decisions/` (catatan keputusan arsitektur), `postman/` (spesifikasi impor Postman), `qa/` (daftar skenario pengujian kualitas), dan `specs/` (spesifikasi tampilan).
- **`.github/workflows/`:** Otomasi pengujian dan kompilasi setiap kali ada pembaruan kode.

## Perintah Pengembangan dan Verifikasi (Dari Root Proyek)
| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev:backend` | Menjalankan server backend secara lokal |
| `npm run dev:frontend` | Menjalankan antarmuka frontend secara lokal |
| `npm run test` | Menjalankan seluruh 52 pengujian unit backend |
| `npm run test:coverage` | Menjalankan pengujian unit beserta laporan persentase cakupan kode |
| `npm run build` | Memeriksa tipe data TypeScript dan membangun bundel produksi backend serta frontend |
| `npm run verify:e2e` | Menguji 8 alur operasional utama langsung pada server produksi |
| `npm run audit:prod` | Memeriksa keamanan dependensi produksi backend dan frontend |

## Panduan Tambahan
- Panduan kontribusi dan setup lingkungan lokal: `CONTRIBUTING.md`
- Catatan riwayat perubahan versi: `CHANGELOG.md`
