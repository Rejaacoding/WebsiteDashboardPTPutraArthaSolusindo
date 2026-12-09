# Dashboard Manajemen PT Putra Artha Solusindo

Aplikasi web internal PT Putra Artha Solusindo untuk memindahkan pencatatan operasional harian teknisi lapangan dari pesan chat terpisah ke satu platform terpusat. Aplikasi ini memberi pimpinan visibilitas jadwal serta beban kerja tim dan mendigitalkan pengajuan jadwal kerja, pelaporan hasil kerja (Work Report), hingga pencairan klaim biaya operasional (reimbursement).

## URL Produksi & Dokumentasi API
- **Frontend:** https://dashboard-ptpas.vercel.app
- **Backend API:** https://pas-dashboard-backend.vercel.app
- **Swagger UI Interaktif:** https://pas-dashboard-backend.vercel.app/api-docs
- **Spesifikasi OpenAPI (Impor Postman):** `docs/postman/openapi-spec.json`

## Tech Stack
- **Frontend (`frontend/`):** React, TypeScript, Vite v8, Tailwind CSS, React Router DOM, Lucide React
- **Backend (`backend/`):** Node.js, Express, TypeScript, JWT, bcryptjs, Swagger/OpenAPI
- **Database & Storage:** Supabase PostgreSQL dengan 2 bucket privat (`receipts-and-reports` dan `transfer-proofs`)
- **Testing & CI:** Vitest (V8 Code Coverage), skrip E2E produksi (`backend/scripts/verify-e2e.cjs`), dan GitHub Actions (`.github/workflows/ci.yml`)

## Status Progres Pengembangan (Fokus Non-Cuti)
| Area Pengembangan | Status | Keterangan |
| :--- | :--- | :--- |
| Autentikasi & RBAC | Selesai | Login JWT peran Karyawan & Direktur, rate-limiting login, dan manajemen profil rekening |
| Alur Jadwal Kerja (W1, W2, W8, W11) | Selesai | Simpan Draft atau kirim Pending, cek bentrok jadwal otomatis, penolakan wajib alasan, revisi kirim ulang, dan Kalender Tim |
| Penyelesaian & Work Report (W4, W5) | Selesai | Input tanggal/jam selesai aktual + alasan perubahan, kunci akses Work Report sebelum W4 selesai, draft & kirim final wajib minimal 1 foto privat |
| Klaim Multi-Item & Transfer (W6-W10) | Selesai | Nomor klaim otomatis (`KLM-YYYY-XXXX`), unggah struk privat, revisi saat ditolak, verifikasi centang parsial di server, unggah bukti transfer, dan penguncian permanen status `claimed` via API & trigger PostgreSQL |
| Keamanan Storage Privat | Selesai | Validasi magic bytes (JPEG, PNG, WEBP, PDF), batas 3 MB, RBAC bucket, dan akses baca via signed URL berumur pendek |
| Kualitas, Testing & CI/CD | Selesai | 52 unit test backend Vitest (75,46% line coverage), 8/8 alur E2E produksi lulus, GitHub Actions CI aktif, dokumen QA & ADR lengkap |
| Modul Cuti (W3) | Ditunda | Disembunyikan sementara sesuai prioritas non-cuti hingga aturan hari kerja dan kuota cuti dikonfirmasi kantor |

## Penjelasan Layar & Modul (W1 sampai W10 + W11)
Penomoran layar W1 hingga W11 mengacu pada alur bisnis operasional Karyawan dan Direktur:

| Kode | Nama Layar / Modul | Peran | Fungsi Utama | Status |
| :--- | :--- | :--- | :--- | :--- |
| **W1** | Kalender Karyawan | Karyawan | Menampilkan jadwal kerja pribadi yang disetujui, panel Perlu Tindakan (revisi ditolak), dan akses cepat ke penyelesaian kerja & Work Report | Aktif |
| **W2** | Ajukan Jadwal Kerja | Karyawan | Mengajukan rencana pekerjaan lapangan (nama pekerjaan, klien/lokasi, kategori, waktu rencana, rekan kerja), cek bentrok otomatis, simpan Draft atau kirim Pending | Aktif |
| **W3** | Ajukan Cuti | Karyawan | Pengajuan permohonan cuti, lampiran, dan pemantauan sisa kuota cuti tahunan | Ditunda (Non-Cuti) |
| **W4** | Tandai Selesai & Edit Jam | Karyawan | Menandai jadwal disetujui sebagai selesai, menginput waktu mulai/selesai aktual, menghitung selisih durasi, dan mengisi alasan jika jam berubah | Aktif |
| **W5** | Work Report | Karyawan | Mendokumentasikan hasil pekerjaan setelah W4 selesai (ringkasan, status hasil, kendala opsional, wajib minimal 1 foto dokumentasi privat) | Aktif |
| **W6** | Ajukan Klaim | Karyawan | Mengajukan klaim biaya operasional multi-item (transportasi, konsumsi, akomodasi, material darurat, lainnya) beserta bukti struk privat dan snapshot rekening | Aktif |
| **W7** | Daftar Klaim Saya | Karyawan | Memantau status klaim, membaca catatan penolakan untuk revisi ke W6, dan membuka bukti transfer saat status sudah `claimed` | Aktif |
| **W8** | Antrean Persetujuan | Direktur | Antrean terpusat untuk menyetujui atau menolak pengajuan jadwal kerja (penolakan wajib menyertakan alasan) serta akses tinjau klaim | Aktif |
| **W9** | Tinjau Klaim | Direktur | Memeriksa setiap item biaya dan pratinjau struk via signed URL, mencentang item yang disetujui (hitung ulang `total_approved` di server), lalu menyetujui atau menolak klaim | Aktif |
| **W10** | Konfirmasi Transfer | Direktur | Mencatat tanggal/jam transfer dan mengunggah bukti transfer ke bucket privat `transfer-proofs`, lalu mengunci status klaim secara permanen menjadi `claimed` | Aktif |
| **W11** | Kalender Tim & Rekap | Direktur | Memantau ketersediaan seluruh teknisi lapangan secara real-time, meninjau Work Report, melihat ringkasan eksekutif, dan mengekspor data klaim ke CSV | Aktif |

## Daftar Akun Terdaftar
Informasi kata sandi akun demo tersedia langsung pada halaman login aplikasi dan tidak dicantumkan di repositori ini.

| Email | Peran | Jabatan |
| :--- | :--- | :--- |
| `hanif@pas.local` | Direktur | Direktur |
| `topan@pas.local` | Direktur | Direktur |
| `izzani@pas.local` | Karyawan | Presales Engineer |
| `adit@pas.local` | Karyawan | Technician |
| `yogi@pas.local` | Karyawan | Administrasi |
| `damar@pas.local` | Karyawan | Magang |
| `reza@pas.local` | Karyawan | Magang |

## Menjalankan Proyek Secara Lokal
1. **Backend:** masuk ke folder `backend`, salin `.env.example` menjadi `.env`, jalankan `npm install`, lalu `npm run dev`.
2. **Frontend:** masuk ke folder `frontend`, salin `.env.example` menjadi `.env`, jalankan `npm install`, lalu `npm run dev`.

## Perintah Pengujian & Verifikasi
| Direktori | Perintah | Keterangan |
| :--- | :--- | :--- |
| `backend/` | `npx vitest run` | Menjalankan seluruh unit test backend |
| `backend/` | `npx vitest run --coverage` | Menjalankan unit test dengan laporan line & branch coverage |
| `backend/` | `npm run build` | Kompilasi TypeScript backend |
| `backend/` | `node scripts/verify-e2e.cjs` | Pengujian End-to-End 8 alur produksi non-cuti |
| `frontend/` | `npm run build` | Type-check (`tsc -b`) dan build produksi Vite |

## Dokumentasi Teknis & QA
- **Panduan Pengembangan:** `CONTRIBUTING.md`
- **Riwayat Perubahan:** `CHANGELOG.md`
- **Keputusan Arsitektur (ADR):** `docs/decisions/ADR-001-arsitektur-sistem.md`, `docs/decisions/ADR-002-storage-dan-klaim-multi-item.md`, `docs/decisions/ADR-003-ci-dan-standarisasi-stack.md`
- **Daftar Test Case QA:** `docs/QA-TEST-CASES-NON-CUTI.md`
- **Impor Postman:** Buka Postman, klik **Import**, lalu pilih `docs/postman/openapi-spec.json`.
