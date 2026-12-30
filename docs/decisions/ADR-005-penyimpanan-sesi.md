# ADR-005: Penyimpanan Sesi Bearer JWT, Revokasi Token Saat Ganti Sandi, dan Batasan Rate Limiter In-Memory di Vercel

## Status
Accepted (Pra-UAT)

## Date
2026-12-29

## Context
Hasil audit keamanan eksternal (ImmuniWeb & DDoS Resilience) dan Threat Modeling Fase 1 mencatat tiga pertimbangan arsitektur autentikasi pada Aplikasi Operasional Kantor PT Putra Artha Solusindo (< 100 karyawan, frontend di `kantorptpas.vercel.app`, backend di `backendkantorptpas.vercel.app`):
1. Frontend dan backend berada di dua subdomain `.vercel.app` yang masuk Public Suffix List (PSL). Browser memperlakukan keduanya sebagai lintas situs (*cross-site*), sehingga cookie `SameSite=Strict` atau `SameSite=Lax` tidak dapat dikirim otomatis ke backend tanpa menambahkan reverse proxy `/api/*` di frontend atau custom domain bersama.
2. Token JWT sebelumnya berlaku 7 hari tanpa algoritma ter-pin (`HS256`) dan tidak memiliki mekanisme pencabutan token lama saat pengguna mengganti kata sandi.
3. Backend berjalan sebagai Vercel Serverless Functions yang dapat melakukan cold start dan scale-out lintas instance secara dinamis.

## Decision

### 1. Penyimpanan Sesi: Opsi A (Bearer JWT Pra-UAT) vs Opsi B (Pasca-Rilis Stabil)
- **Dipilih untuk Pra-UAT (Opsi A):** Mempertahankan autentikasi `Authorization: Bearer <JWT>` (tersimpan di `localStorage`) untuk menjaga perubahan tetap minimal (*surgical*), tanpa risiko regresi lintas-domain atau refactor CORS/CSRF sebelum UAT selesai.
- **Mitigasi wajib pada Opsi A:**
  - Masa berlaku JWT dipersingkat dari `7d` menjadi **`24h`** (`backend/src/routes/auth.routes.ts`).
  - Pinning algoritma **`HS256`** di `jwt.sign` dan `jwt.verify` (`backend/src/middlewares/auth.middleware.ts`).
  - Kewajiban `current_password` dan panjang minimal 8 karakter pada `PATCH /api/auth/profile` + form `ProfilKaryawanPage.tsx`.
  - CSP ketat di `frontend/vercel.json` dan 0 pemakaian sink DOM berbahaya (`dangerouslySetInnerHTML`, `innerHTML`, `eval`).
- **Rencana Pasca-Rilis Stabil (Opsi B):** Setelah UAT dan operasional awal stabil, migrasi ke `httpOnly; Secure; SameSite=Strict` cookie dapat dipertimbangkan melalui proxy rewrite `/api/*` di `frontend/vercel.json` atau migrasi ke custom domain bersama perusahaan, disertai proteksi CSRF header/origin.

### 2. Ruang Lingkup Revokasi Token (`pwd_fp`)
- Setiap JWT menyertakan klaim `pwd_fp` berupa 16 karakter hex awal dari `HMAC-SHA256(password_hash, JWT_SECRET)`.
- `authenticateToken` bekerja **fail-closed**: token tanpa klaim `pwd_fp` ditolak `401`, perbandingan memakai pemeriksaan panjang buffer + `crypto.timingSafeEqual`, dan kegagalan query DB saat verifikasi menolak akses (`503`) alih-alih meloloskan request.
- **Batasan ruang lingkup yang diterima:** Mekanisme `pwd_fp` mencabut seluruh token lama **hanya ketika kata sandi berubah** (karena hash bcrypt baru mengubah `pwd_fp`), dan tidak memerlukan perubahan skema database. Pencabutan token per-perangkat saat logout biasa atau revoke paksa oleh admin tanpa ganti sandi belum termasuk dalam ruang lingkup mekanisme ini (membutuhkan tabel sesi / blocklist terpusat di masa depan bila diperlukan).

### 3. Batasan Rate Limiter In-Memory di Vercel Serverless
- `loginRateLimiter` (`backend/src/middlewares/rateLimit.middleware.ts`) dipasang **khusus pada `POST /api/auth/login`** dan **hanya menghitung percobaan login yang gagal**:
  - Batas per `(IP + email)`: maks **10 gagal / 15 menit** (di-reset saat login berhasil).
  - Batas per `IP`: maks **150 gagal / 15 menit** (agar < 100 karyawan di balik 1 IP NAT kantor tidak terblokir saat login pagi hari maupun saat polling API 45 detik).
- **Batasan yang didokumentasikan:** Penyimpanan hitungan memakai `Map` **in-memory per instance Vercel Serverless Function**. Counter akan ter-reset saat *cold start* dan tidak disinkronkan antar-instance paralel jika Vercel menjalankan lebih dari 1 instance bersamaan. Keputusan migrasi ke shared store (mis. Upstash Redis) atau aturan edge Vercel Firewall akan dievaluasi hanya bila terbukti diperlukan dari hasil uji beban staging atau pemantauan produksi.

### 4. Custom Backend Auth pada `public.profiles` (Tab `auth.users` Supabase Sengaja Kosong)
- Sistem autentikasi menggunakan **Custom Backend Auth** berbasis tabel `public.profiles` (`bcryptjs` 12 rounds + JWT `HS256` 24 jam + klaim `pwd_fp`) yang diakses hanya oleh backend melalui `service_role` key, bukan Supabase Auth (`auth.users`).
- Oleh karena itu, tab **Authentication -> Users (`auth.users`)** di Dashboard Supabase **sengaja dibiarkan kosong** dan tidak perlu diisi akun operasional.
- **Rekomendasi pengerasan operasional Supabase:** Matikan opsi **Allow new users to sign up** pada *Authentication -> Sign In / Providers* di Dashboard Supabase agar permukaan registrasi publik Supabase Auth tetap tertutup.

## Consequences
- Seluruh sesi lama langsung tidak berlaku (`401`) begitu pengguna mengganti kata sandi, sementara sesi aktif yang melakukan perubahan menerima token rotasi baru secara mulus.
- Tidak ada ketergantungan infrastruktur baru maupun perubahan kontrak API frontend/backend pada fase pra-UAT.
- Trade-off keamanan (token di `localStorage`, revokasi hanya saat ganti sandi, dan rate limit per-instance) tercatat eksplisit untuk evaluasi pasca-rilis stabil.
