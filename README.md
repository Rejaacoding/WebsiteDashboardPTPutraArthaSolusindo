# Sistem Operasional Internal PT Putra Artha Solusindo

Aplikasi dashboard manajemen operasional internal berbasis web untuk **PT Putra Artha Solusindo**. Sistem ini menghubungkan tim lapangan (teknisi, presales, administrasi, dan magang) dengan Direktur dalam satu alur kerja terpadu: penjadwalan kerja, pencatatan jam aktual, laporan lapangan (Work Report), serta pengajuan dan pencairan klaim biaya.

## Tujuan dan Alur Bisnis Operasional

1. **Visibilitas Ketersediaan Tim (W1, W2, W8, W11):** Karyawan mengajukan jadwal kerja sebagai konsep sementara (`draft`) atau kirim persetujuan (`pending`) dengan cek bentrok otomatis. Direktur (Mas Hanif dan Mas Topan) menyetujui atau menolak (wajib disertai alasan agar dapat direvisi dan dikirim ulang). Jadwal yang disetujui tampil di Kalender Karyawan dan Kalender Tim untuk memantau beban kerja seluruh personel.
2. **Pencatatan Selesai Aktual & Laporan Lapangan (W4, W5):** Setelah pekerjaan selesai, karyawan mencatat jam selesai aktual beserta alasan perubahan jika berbeda dari rencana. Setelah W4 selesai, formulir Work Report terbuka dengan kewajiban melampirkan minimal 1 foto dokumentasi lapangan privat dan opsional berita acara PDF.
3. **Klaim Biaya & Konfirmasi Transfer (W6, W7, W9, W10):** Karyawan mengajukan klaim multi-item beserta foto struk/nota privat dan rekening bank tujuan (nomor otomatis `KLM-YYYY-XXXX`). Direktur meninjau dan mencentang item yang disetujui secara parsial (total dihitung ulang di server), lalu mengunggah bukti transfer. Setelah berstatus `claimed`, data klaim terkunci permanen oleh validasi server dan trigger basis data.
4. **Rekap & Ringkasan Eksekutif (W11):** Direktur memantau antrean persetujuan, total nominal klaim (menunggu, siap transfer, sudah ditransfer), rekapitulasi pekerjaan per teknisi, rekap operasional per periode (`Bulan ini`, `3 bulan`, `Tahun 2026`), serta mengekspor rekap klaim ke berkas CSV.
5. **Modul Cuti (W3):** Sengaja ditunda sesuai arahan manajemen dan tidak ditampilkan di antarmuka hingga kebijakan jatah cuti ditetapkan.

## Alamat Akses dan Dokumentasi Layanan

- **Frontend Produksi:** https://kantorptpas.vercel.app
- **Backend API Produksi (Region `sin1` Singapura):** https://backendkantorptpas.vercel.app
- **Dokumentasi Swagger Interaktif:** Nonaktif secara default di produksi (`ENABLE_SWAGGER=true` khusus non-produksi)
- **Spesifikasi Impor Postman:** `docs/postman/openapi-spec.json`

## Stack Teknologi dan Struktur Repositori

- **Frontend (`frontend/`):** React, TypeScript, Vite v8, Tailwind CSS, React Router DOM, Lucide React, dengan pemecahan bundel per rute (`React.lazy`), polling API backend 45 detik (tanpa `@supabase/supabase-js`), aset brand WebP, dan font lokal self-hosted `Plus Jakarta Sans` (`.woff2`).
- **Backend (`backend/`):** Node.js, Express 5, TypeScript, Custom Backend Auth di `public.profiles` (`bcryptjs` 12 rounds + JWT `HS256` 24 jam + revokasi `pwd_fp`), pre-parse `authenticateToken` untuk unggahan besar, validasi *magic bytes* berkas privat, rate limiting login gagal-saja ramah NAT kantor, dan Vitest untuk pengujian unit.
- **Data & Penyimpanan:** Supabase PostgreSQL (RLS aktif 9/9 tabel, 0 policy `anon`, `auth.users` sengaja dikosongkan) beserta bucket privat `receipts-and-reports` dan `transfer-proofs` (diakses via Signed URL sementara).
- **Dokumentasi (`docs/`):**
  - `docs/adr/` - Catatan keputusan arsitektur sesi & keamanan (`ADR-005`).
  - `docs/decisions/` - Catatan keputusan arsitektur (`ADR-001` hingga `ADR-004`).
  - `docs/plans/` - Dokumen rencana optimasi performa Fase 3.
  - `docs/postman/` - Berkas `openapi-spec.json` untuk impor langsung ke Postman.
  - `docs/qa/` - Daftar skenario pengujian QA operasional non-cuti.
  - `docs/specs/` - Spesifikasi tampilan antarmuka.
- **Otomasi (`.github/workflows/`):** Pemeriksaan tipe TypeScript, kompilasi produksi, dan pengujian unit otomatis pada setiap pembaruan.

## Status Verifikasi Kualitas & Keamanan (Lokal Pra-Deploy)

| Pengujian / Pemeriksaan | Hasil Terukur |
| :--- | :--- |
| Build Produksi (`backend` & `frontend`) | Lulus 0 error (`tsc` backend + `tsc -b && vite build` frontend) |
| Unit Test Backend (`npm --prefix backend exec -- vitest run`) | **12/12 file tes, 92/92 lulus** (termasuk security hardening, pre-parse upload limit, batch `createSignedUrls`, dan CLI admin `manage-user.cjs`) |
| Audit Dependensi Frontend (`npm --prefix frontend audit --omit=dev`) | **0 kerentanan** (`@supabase/supabase-js` telah dihapus) |
| Keamanan Header HTTP (`frontend/vercel.json`) | `Strict-Transport-Security`, `Content-Security-Policy` (tanpa `supabase.co` di `connect-src` & tanpa Google Fonts), `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag: noindex, nofollow` |
| Aset Brand UI & Font Login | 7 aset brand turun **1.431,0 KiB -> 150,6 KiB (-89,5%)**; maskot login **321,8 KiB -> 22,0 KiB**; font lokal `.woff2` **26,7 KiB** (0 request eksternal) |

## Daftar Akun Terdaftar

Kata sandi tidak disimpan di repositori. Pembuatan akun baru dan reset kata sandi dilakukan oleh Admin IT melalui CLI `backend/scripts/manage-user.cjs` (lihat Panduan Administrator di bawah).

| Email | Peran | Jabatan |
| :--- | :--- | :--- |
| `hanif@pas.local` | Direktur | Direktur |
| `topan@pas.local` | Direktur | Direktur |
| `izzani@pas.local` | Karyawan | Presales Engineer |
| `adit@pas.local` | Karyawan | Technician |
| `yogi@pas.local` | Karyawan | Administrasi |
| `damar@pas.local` | Karyawan | Magang |
| `reza@pas.local` | Karyawan | Magang |

## Perintah Pengembangan dan Verifikasi (Dari Root Proyek)

| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev:backend` | Menjalankan server backend secara lokal |
| `npm run dev:frontend` | Menjalankan antarmuka frontend secara lokal |
| `npm --prefix backend exec -- vitest run` | Menjalankan seluruh pengujian unit backend |
| `npm --prefix backend run build` | Memeriksa tipe dan kompilasi TypeScript backend |
| `npm --prefix frontend run build` | Memeriksa tipe dan membangun bundel produksi frontend |
| `npm --prefix backend run admin:user -- create ...` | Menambah akun karyawan/direktur baru (prompt sandi tersembunyi) |
| `npm --prefix backend run admin:user -- reset-password --email ...` | Reset kata sandi akun & cabut seluruh sesi lama otomatis |

## Ringkasan Hardening Keamanan (Fase 2) & Optimasi Performa (Fase 3)

### Keamanan Autentikasi, Isolasi Data, & API (Fase 2)
- **Custom Backend Auth (`public.profiles`):** Verifikasi sandi memakai `bcryptjs` (12 rounds), JWT `HS256` berumur **24 jam** dengan klaim `pwd_fp` (fail-closed `401`/`503`, perbandingan `crypto.timingSafeEqual`). Perubahan sandi (`PATCH /api/auth/profile` wajib `current_password` & min. 8 karakter) otomatis mencabut seluruh token lama.
- **Rate Limiter Login Ramah NAT Kantor:** Hanya menghitung percobaan login gagal (`10` gagal/15 menit per IP+email, `150` gagal/15 menit per IP); login sukses dan polling API tidak dihitung.
- **Privasi Klaim & Storage:** Signed URL `transfer-proofs` dikunci hanya untuk Direktur atau karyawan `recipient_profile_id`; `listClaims` meredaksi `bank_account_number` milik pengguna lain untuk role `karyawan`; validasi path eksak tanpa fallback `basename`.
- **Pre-Parse `authenticateToken` untuk Unggahan Besar:** `backend/src/server.ts` memverifikasi JWT + `pwd_fp` sebelum body parser `4.5mb` (`POST /api/storage/upload`) dan `2mb` (`POST /api/auth/avatar`) tanpa query DB ganda, sementara seluruh endpoint lain dibatasi `1mb`.
- **Pengerasan Server & Supabase:** `/api/leaves` mengembalikan `410 Gone` (modul Cuti ditunda), Swagger nonaktif default di produksi, CORS tanpa wildcard `*`, error `500` disanitasi, Pino meredaksi field sensitif (`authorization`, `cookie`, `password`, `password_hash`, `token`), RLS aktif pada 9/9 tabel (`0` policy `anon`), publikasi `supabase_realtime` dikosongkan, dan `cleanup_qa_verify_records()` dicabut dari `PUBLIC`/`anon`/`authenticated`.

### Optimasi Initial Load, Polling 45 Detik, & WCAG 2.2 AA (Fase 3)
- **Initial Load Login (CRP):** Konversi 6 aset brand aktif ke WebP @2x & hapus dead asset `fox-logo.png` (`1.431,0 KiB -> 150,6 KiB`, `-89,5%`), 1x render `<AuthCreativeStage>` responsif dengan URL preload identik (`maskotloginpage-v4.webp` `22,0 KiB`), `H1` langsung terlihat di frame pertama (`transform`-only tanpa `opacity: 0`), serta self-host variable font `Plus Jakarta Sans` Latin `.woff2` (`26,7 KiB`, 0 request Google Fonts).
- **Pasca-Login, Polling, & Backend N+1:** Penggantian Supabase Realtime `anon` menjadi polling API backend **45 detik** (berhenti otomatis saat tab tidak aktif & bersih saat unmount/logout), render shell optimistik di `App.tsx` (tetap fail-closed via `/api/auth/me`), `sw.js` minimal tanpa `fetch` passthrough (menjaga `PwaInstallBanner`), cache `immutable` & `CORP: same-origin` di `frontend/vercel.json`, serta penggantian N+1 `createSignedUrl` menjadi 1x batch `createSignedUrls` pada `listSchedules()`.
- **UI/UX & WCAG 2.2 AA:** Wrapping `break-words` di Kalender Tim (tanpa `truncate`), warna solid `--out-month` untuk sel luar bulan, target sentuh minimal `44x44px` pada tombol tutup popover & `PwaInstallBanner`, serta kompresi gambar iteratif di `frontend/src/lib/storage.ts`.

### Perintah Uji Staging (`Cypress E2E` & `Grafana k6`)
Khusus dijalankan terhadap lingkungan **staging terpisah** (dilarang keras menembak domain atau Supabase produksi):
```powershell
# Cypress E2E (pastikan backend/.env & cypress.env.json memakai lingkungan staging terpisah)
$env:CYPRESS_BASE_URL = "http://localhost:5173"
npx cypress run --spec cypress/e2e/operasional-ptpas.cy.js

# Grafana k6 - profil operasional (10 -> 50 -> 100 -> 150 VU)
k6 run -e K6_API_BASE=http://localhost:5000 -e K6_EMAIL=staging@pas.local -e K6_PASSWORD="<SANDI_STAGING>" tests/load/load-test.js

# Grafana k6 - profil kapasitas puncak (10 -> 50 -> 100 -> 250 -> 500 VU)
k6 run -e CAPACITY_MODE=500 -e K6_API_BASE=http://localhost:5000 -e K6_EMAIL=staging@pas.local -e K6_PASSWORD="<SANDI_STAGING>" tests/load/load-test.js
```
*(Skrip `tests/load/load-test.js` memiliki safety guard bawaan yang menolak host produksi.)*

## Panduan Administrator (Tambah Akun & Reset Sandi)

Sistem memakai Custom Backend Auth di tabel `public.profiles` (tab **Authentication -> Users** di Supabase sengaja dibiarkan kosong; disarankan menonaktifkan *Allow new users to sign up* di Dashboard Supabase). Admin IT dapat mengelola akun lewat skrip CLI `backend/scripts/manage-user.cjs` (membutuhkan `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` pada `backend/.env`):

### 1. Mode Interaktif Penuh (Direkomendasikan di PowerShell)
Jalankan tanpa flag tambahan agar skrip menanyakan email, nama lengkap, role, posisi/jabatan, lalu kata sandi secara berurutan dengan validasi fail-fast sebelum prompt kata sandi:
```powershell
# Tambah akun baru secara interaktif
npm --prefix backend run admin:user -- create

# Reset kata sandi secara interaktif
npm --prefix backend run admin:user -- reset-password
```

### 2. Mode Flag Lengkap (PowerShell)
```powershell
# Tambah akun karyawan/direktur baru (mendukung --position atau --jabatan)
npm --prefix backend run admin:user -- create --email "nama@pas.local" --name "Nama Lengkap" --role karyawan --position "Teknisi Lapangan"

# Reset kata sandi akun (lupa password)
npm --prefix backend run admin:user -- reset-password --email "nama@pas.local"
```
- Nilai `--role` yang valid sesuai skema: `karyawan` atau `direktur`.
- Email otomatis dinormalisasi (`trim().toLowerCase()`) dan mendukung domain internal seperti `@pas.local`.
- Kata sandi (minimal 8 karakter) **wajib diisi lewat prompt interaktif tersembunyi** (flag `--password` / `-p` ditolak oleh skrip agar sandi tidak terekam di riwayat PowerShell `PSReadLine`).
- **Pencabutan Sesi Otomatis (`pwd_fp`):** Reset kata sandi memperbarui `password_hash` dan otomatis mengubah sidik jari `pwd_fp` di database, sehingga seluruh token JWT lama akun tersebut langsung ditolak (`401`) dan pengguna wajib masuk ulang.

### 3. Mode Latihan / Simulasi Aman (`--dry-run`)
Gunakan `--dry-run` untuk demo atau latihan administrator: seluruh validasi, normalisasi email, prompt sandi tersembunyi, dan hashing `bcryptjs` (12 rounds) tetap dijalankan **tanpa menulis apa pun ke database** dan tanpa mencetak sandi/hash:
```powershell
# Simulasi tambah akun (interaktif atau dengan flag)
npm --prefix backend run admin:user -- create --dry-run

# Simulasi reset sandi
npm --prefix backend run admin:user -- reset-password --email "nama@pas.local" --dry-run
```

### 4. Cadangan SQL Darurat di Supabase SQL Editor (`pgcrypto`)
Backend memverifikasi kata sandi memakai `bcryptjs` (cost `12`, regex `/^\$2[aby]\$\d{2}\$/`), yang kompatibel penuh dengan `crypt(..., gen_salt('bf', 12))` dari ekstensi `pgcrypto` PostgreSQL:
```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Reset sandi darurat (otomatis mencabut seluruh sesi lama via perubahan pwd_fp):
UPDATE public.profiles
SET password_hash = crypt('GantiSandiBaruMin8Karakter', gen_salt('bf', 12))
WHERE email = LOWER(TRIM('nama@pas.local'));
```

## Riwayat Perubahan

Lihat catatan rilis lengkap per versi pada [`CHANGELOG.md`](CHANGELOG.md).
