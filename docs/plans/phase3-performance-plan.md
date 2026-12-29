# Rencana Implementasi Fase 3: Performa Initial Load, Bottleneck Backend, & UI/UX WCAG 2.2 AA

> **Status:** PLANNING ONLY (Read-Only) - Menunggu persetujuan pengguna sebelum mengeksekusi Batch 3A.
> **Baseline Tanggal:** 2026-12-29 | **Branch Aktif:** `fix/security-hardening-phase2` (HEAD `56ce6dd`)
> **Prinsip Eksekusi:** Ponytail (perubahan minimal, terukur sebelum vs sesudah, zero bloat, zero regresi Fase 2).

**Goal:** Memangkas beban initial load halaman Login dan pasca-login, menghilangkan N+1 Signed URL di backend jadwal, menonaktifkan overhead Service Worker passthrough, serta menutup temuan UI/UX dan WCAG 2.2 AA yang terverifikasi di kode tanpa menyentuh kontrol keamanan Fase 2.

**Architecture:** Optimasi dibagi menjadi 3 batch independen dan terukur: (3A) Aset & Critical Rendering Path halaman Login (WebP + 1x render `<AuthCreativeStage>` + preload identik + animasi `transform`-only + self-host font `Plus Jakarta Sans` `.woff2`), (3B) Jalur pasca-login & caching (`App.tsx` optimistik + `sw.js` self-unregister + header cache/CSP `vercel.json` + batch `createSignedUrls` di `schedule.service.ts`), dan (3C) Perbaikan UI/UX & WCAG 2.2 AA terverifikasi + keselarasan batas unggah foto/PDF vs `express.json` + pembersihan dead asset/file untracked.

```mermaid
graph LR
    subgraph "Batch 3A: Login CRP"
        A1[index.html + .woff2 lokal] --> A2[LoginPage: 1x AuthCreativeStage]
        A2 --> A3[WebP assets + preload sinkron]
        A3 --> A4[pas-stagger-in transform-only]
    end
    subgraph "Batch 3B: Post-Login & Backend"
        B1[App.tsx optimistik + /me background] --> B2[sw.js self-unregister]
        B2 --> B3[vercel.json Cache & CSP ketat]
        B3 --> B4[schedule.service.ts batch createSignedUrls]
    end
    subgraph "Batch 3C: A11y, Upload, & Hygiene"
        C1[KalenderTim break-words & solid out-month] --> C2[Touch target >= 44px]
        C2 --> C3[Upload foto/PDF vs JSON limit]
        C3 --> C4[Dead asset & untracked cleanup]
    end
    A4 --> B1
    B4 --> C1
```

---

## 1. Rekomendasi Strategi Branch & Urutan Deploy

### Opsi A (Direkomendasikan): Merge & Deploy Fase 2 terlebih dahulu, lalu buat `perf/initial-load-phase3` dari `main`
- **Urutan aman:**
  1. Jalankan **Bagian 2** dari `backend/sql/hardening-indexes-and-email-norm.sql` di Supabase produksi (cek dan normalisasi `profiles.email` ke `LOWER(TRIM(email))`) **sebelum** deploy backend Fase 2 agar query `.eq("email", email)` tidak menolak akun dengan huruf kapital.
  2. Merge `fix/security-hardening-phase2` ke `main`, deploy backend + frontend, dan verifikasi login + klaim + polling 45 detik berjalan normal di produksi.
  3. Buat branch baru `perf/initial-load-phase3` dari `main` untuk eksekusi Batch 3A, 3B, dan 3C.
- **Keuntungan:** Isolasi risiko penuh antara perubahan keamanan (Fase 2) dan perubahan performa/UI (Fase 3). Jika ada regresi di Fase 3, rollback tidak ikut menggulung balik hardening keamanan Fase 2.

### Opsi B (Alternatif Cepat): Bercabang `perf/initial-load-phase3` langsung dari `fix/security-hardening-phase2` (`56ce6dd`)
- **Kondisi:** Aman secara teknis untuk mulai ngoding Fase 3 sekarang tanpa menunggu jadwal deploy produksi, **tetapi** seluruh PR/merge nanti menjadi satu paket gabungan (keamanan + performa).
- **Risiko konkret Opsi B:**
  - Sulit melakukan bisect/rollback terpisah apabila muncul masalah di produksi pasca-deploy.
  - Prasyarat SQL normalisasi email Bagian 2 tetap wajib dijalankan di Supabase sebelum deploy backend gabungan.
  - Jika Fase 2 di-rebase atau diubah saat review, `perf/initial-load-phase3` harus ikut di-rebase.

---

## 2. Tabel Baseline Nyata & Target Terukur

Semua angka di bawah berasal dari inspeksi langsung repositori dan output `npm --prefix frontend run build` (`vite v8.4.1`, `tsc -b && vite build`, 2026-12-29).

### Ringkasan Chunk Build Baseline (`frontend/dist/`)
- `dist/index.html`: `1.60 kB` (`0.65 kB` gzip)
- `dist/assets/index-ByEwfMr6.css`: `51.50 kB` (`10.88 kB` gzip)
- `dist/assets/index-vIGHViuK.js` (entry + React + Router + LoginPage + PwaInstallBanner): `287.10 kB` (`91.52 kB` gzip)
- Lazy chunks terbesar: `KalenderKaryawanPage` (`42.98 kB` / `10.47 kB` gz), `KlaimTimPage` (`40.42 kB` / `10.01 kB` gz), `AppShell` (`34.19 kB` / `9.16 kB` gz), `AjukanJadwalPage` (`29.63 kB` / `8.46 kB` gz), `KalenderTimPage` (`29.24 kB` / `7.58 kB` gz), `DashboardKaryawanPage` (`27.16 kB` / `6.45 kB` gz), `PersetujuanPage` (`25.36 kB` / `5.80 kB` gz), `ProfilKaryawanPage` (`25.08 kB` / `6.72 kB` gz).
- Total 2257 modules, waktu build `4.54s`.

### Tabel Baseline vs Target & Kriteria Keep/Revert

| Area | Kondisi Baseline Aktual (`path:start-end` / Ukuran) | Target Perbaikan | Kriteria Keep vs Revert |
|---|---|---|---|
| **Duplikasi unduh maskot login** | `frontend/index.html:16` preload `/brand/maskotloginpage-opt.png` (tanpa `?v=3`), sedangkan `AuthCreativeStage.tsx:67` memuat `/brand/maskotloginpage-opt.png?v=3` (`160.9 KiB` x 2 = `321.8 KiB`). Selain itu `LoginPage.tsx:140` & `149` merender `<AuthCreativeStage>` **2x** sekaligus di DOM (`sm:hidden` dan `hidden sm:block`). | 1x render `<AuthCreativeStage>` di DOM, URL preload dan `<img src>` 100% identik, konversi WebP ukuran ~264x315 (`<= 35 KiB`). | **KEEP** hanya jika Network waterfall menampilkan 1 request maskot (0 duplikasi) dan ukuran turun >= 70%. **REVERT** jika gambar buram di Retina 2x atau layout mobile/desktop pecah. |
| **Logo & aset `frontend/public/brand/`** | `fox-logo-112.png` (`11.1 KiB`, dipakai 8x floating + 2x stage + favicon), `fox-logo.png` (`39.7 KiB`, **0 referensi** / dead asset), `maskot-tidur-empty-state.png` (`505.4 KiB`), `mascot-sprite.png` (`348.5 KiB`), `maskotpanik-v2.png` (`263.5 KiB`), `avatar-sprite.png` (`101.9 KiB`). | Konversi WebP untuk `fox-logo-112` (tetap simpan `.png` untuk favicon/manifest) dan aset maskot besar (`maskot-tidur`, `maskotpanik`, `mascot-sprite`, `avatar-sprite`); hapus `fox-logo.png` (dead asset). | **KEEP** jika total bobot aset brand turun >= 50% tanpa artefak transparansi/sprite clipping. **REVERT** aset individual jika posisi frame sprite bergeser atau kualitas visual turun. |
| **H1 tertahan animasi CSS** | `LoginPage.tsx:145` membungkus seluruh kartu login (termasuk `<h1>` di `LoginPage.tsx:154`) dengan `.pas-stagger-in`. `frontend/src/index.css:190-192` & `235-244` menjalankan `@keyframes pas-up` dari `opacity: 0` selama `0.6s`, menahan visibilitas H1 hingga ~`1.04s` di DebugBear. | `H1` tampil `opacity: 1` pada frame pertama (`transform: translateY(10px) -> 0` tanpa `opacity: 0`), tetap patuh `prefers-reduced-motion: reduce`. | **KEEP** jika FCP/LCP H1 muncul langsung di frame pertama tanpa flash/CLS. **REVERT** jika memicu layout shift (`CLS > 0`). |
| **Google Fonts eksternal** | `frontend/index.html:17-31` memuat Google Fonts `Plus Jakarta Sans` via `rel="preload" as="style"` lalu baru diaktifkan di `frontend/src/main.tsx:7-10` setelah JS dieksekusi (`392 ms` di DebugBear + resource eksternal tanpa SRI di ImmuniWeb + butuh `fonts.googleapis.com`/`fonts.gstatic.com` di CSP `vercel.json:82`). | Self-host `Plus Jakarta Sans` (latin 400, 600, 700, 800 `.woff2` lokal dengan `font-display: swap`), hapus preconnect/link Google Fonts, perketat CSP `style-src`/`font-src`. | **KEEP** jika 0 request ke `fonts.googleapis.com`/`fonts.gstatic.com`, 4 bobot font tampil identik, dan tambahan payload `.woff2` <= `90 KiB` total. **REVERT** jika glyph bahasa Indonesia/simbol `Rp` hilang. |
| **Blocking screen pasca-login (`App.tsx`)** | `frontend/src/App.tsx:113-118` & `180-182`: meski `user` sudah tersedia sinkron dari `getStoredUser()`, `checkingSession` diinisialisasi `Boolean(getStoredToken())` sehingga menampilkan `<FullScreenLoading />` yang memblokir render shell sampai `/api/auth/me` selesai. Semua route halaman dan `AppShell` sudah `React.lazy` (`App.tsx:13-93`). | Jika `user` & token tersimpan, set `checkingSession` = `false` (render optimistik `AppShell` + halaman tujuan langsung) sambil tetap validasi `/api/auth/me` di background; jika gagal, langsung `clearSession()` + `setUser(null)` (tetap fail-closed). | **KEEP** jika TTI/render pasca-reload membaik dan sesi invalid tetap langsung logout saat `/api/auth/me` gagal. **REVERT** jika muncul flicker/race condition saat perpindahan akun. |
| **Service Worker passthrough (`sw.js`)** | `frontend/public/sw.js:18-30` mencegat semua GET same-origin dengan `event.respondWith(fetch(req))` tanpa cache apa pun (overhead IPC SW pada setiap request), didaftarkan di `frontend/src/main.tsx:12-18`. | Ubah `sw.js` menjadi self-unregister (`caches.keys()` hapus + `self.registration.unregister()`, tanpa listener `fetch`) dan ganti blok registrasi di `main.tsx` menjadi pembersihan registrasi SW lama. | **KEEP** jika `sw.js` ter-unregister bersih di browser user lama dan tidak merusak `manifest.webmanifest` / installability Chrome modern. **REVERT** jika ada kebutuhan eksplisit PWA install di browser lama yang wajib punya SW. |
| **Header Cache & CSP (`frontend/vercel.json`)** | `vercel.json:38-45`: `/brand/(.*)` hanya `max-age=86400` (1 hari, memicu temuan PageSpeed `Cache lifetimes hemat 135 KiB`); belum ada header `Cache-Control: no-cache, no-store, must-revalidate` eksplisit untuk `/` dan `/index.html`; belum ada `Cross-Origin-Resource-Policy: same-origin`; CSP `vercel.json:82` masih mengandung `https://*.supabase.co` di `connect-src` (padahal `frontend/src` memiliki 0 `fetch()` ke Supabase) dan domain Google Fonts. | Tambah `Cache-Control: no-cache` untuk `/index.html`, naikkan cache `/brand/(.*)` + `/fonts/(.*)` (`max-age=31536000, immutable` untuk berkas berversi/tetap), tambah `Cross-Origin-Resource-Policy: same-origin`, hapus `https://*.supabase.co` dari `connect-src` (pertahankan di `img-src` untuk signed URL gambar) dan hapus Google Fonts setelah self-host. | **KEEP** jika seluruh gambar signed URL (thumbnail Work Report, struk, avatar) dan API tetap memuat tanpa pelanggaran CSP di Console. **REVERT** direktif CSP tertentu jika memblokir fitur nyata (mis. pratinjau PDF/gambar). |
| **Backend N+1 `createSignedUrl`** | `backend/src/services/schedule.service.ts:288-315`: `listSchedules()` memanggil `createSignedUrl("avatars/${pid}.jpg", ...)` **N kali secara terpisah** (1 HTTP call ke Supabase Storage per anggota tim pada setiap `GET /api/schedules` termasuk polling 45 detik). | Ganti menjadi **1x batch call** `createSignedUrls(paths, 60 * 60 * 24)` (seperti pola yang sudah ada di `auth.routes.ts:270`), dengan fallback aman jika mock unit test hanya menyediakan `createSignedUrl`. | **KEEP** jika jumlah panggilan Storage API turun dari `N` ke `1` dan seluruh 81+ test Vitest PASS. **REVERT** jika struktur `avatar_url` pada response `listSchedules` berubah. |
| **UI/UX & WCAG 2.2 AA terverifikasi** | 1) `KalenderTimPage.tsx:795-798`: judul & jam jadwal view Bulan memakai `truncate` (terpotong `...`), tidak konsisten dengan `KalenderKaryawanPage.tsx:1222` (`break-words`). 2) `KalenderTimPage.tsx:747` & `KalenderKaryawanPage.tsx:1174`: sel hari di luar bulan memakai `opacity-60` alih-alih warna solid `--out-month`. 3) Touch target < 44px: tombol tutup popover `h-7 w-7` (`KalenderKaryawanPage.tsx:1438`, `KalenderTimPage.tsx:1106`) dan tombol `PwaInstallBanner.tsx:89,98` (`min-h-[38px]` & `h-9 w-9`). 4) Em dash (`—`) = 0 temuan; tombol ikon tanpa `aria-label` = 0 temuan; modal `Escape` & focus trap di `AppModal.tsx` = sudah lengkap. | Ganti `truncate` -> `break-words` di `KalenderTimPage.tsx:795-798`; ganti `opacity-60` sel luar bulan ke styling solid berbasis `--out-month`; naikkan touch target tombol tutup popover & `PwaInstallBanner` ke `min-h-[44px] min-w-[44px]` (atau padding tap area >= 44px). | **KEEP** jika tidak ada teks jadwal terpotong pada 390px & 1440px, kontras teks luar bulan >= 4.5:1, dan tidak ada overflow horizontal. **REVERT** jika grid kalender meluber keluar kontainer. |
| **Mismatch upload 3 MB vs `express.json` 1 MB** | `frontend/src/lib/storage.ts:8-9,57-111` sudah mengompresi gambar `> 400 KB` (maks sisi `1600px`, kualitas `0.82`), tetapi: (a) PDF tidak dikompresi (`storage.ts:67`), (b) foto padat 1600px bisa > 730 KB biner (~1 MB base64). Sementara `backend/src/server.ts:80` memakai batas global `express.json({ limit: "1mb" })`, sehingga upload 750 KB - 3 MB gagal `413 Payload Too Large` sebelum mencapai `storage.service.ts:7` (`MAX_FILE_BYTES = 3 MB`). | Terapkan **solusi terarah (bukan naikkan limit global)**: pertahankan `express.json({ limit: "1mb" })` global, pasang `express.json({ limit: "4.5mb" })` **khusus** route `POST /api/storage/upload` (sesuai base64 3 MB ~4 MB + overhead JSON) dan tingkatkan kompresi iteratif di `storage.ts` untuk foto agar ringan di jaringan mobile. | **KEEP** jika PDF/foto 1-3 MB sukses terunggah via `/api/storage/upload` sementara endpoint lain tetap dibatasi `1mb` (uji dengan test Vitest). **REVERT** jika berdampak pada batas memori/DoS di rute non-upload. |
| **Root repo dirty / untracked files** | `git status -s`: `M package.json` (hanya menambah `"devDependencies": { "cypress": "^16.6.0" }`), plus untracked `package-lock.json`, `cypress/e2e/home.cy.js`, `cypress/e2e/spec.cy.js`, `cypress/fixtures/example.json`, `cypress/support/`, dan `cypress/screenshots/`. | Putuskan nasib file Cypress scaffold & `package.json` root berdasarkan jawaban pengguna pada Bagian 6 (tetap pastikan `cypress/screenshots/` tidak pernah ter-commit). | **KEEP** sesuai keputusan pengguna; `git status` bersih di akhir fase. |

---

## 3. Daftar Eksplisit YANG DILARANG (Hard Bans)

File, endpoint, dan kebijakan dari Fase 2 berikut **HARAM disentuh, dilonggarkan, atau diubah perilakunya** selama Fase 3:

1. **Autentikasi & Revokasi:** `backend/src/middlewares/auth.middleware.ts` (pin `HS256`, fail-closed `pwd_fp`, `timingSafeEqual`, status `503` saat DB error, zero leak `password_hash`).
2. **Rate Limiter NAT Kantor:** `backend/src/middlewares/rateLimit.middleware.ts` dan panggilan `recordFailedLoginAttempt` / `resetLoginAccountRateLimit` di `backend/src/routes/auth.routes.ts` (khusus login gagal, 10/IP+email, 150/IP, tanpa blokir User-Agent).
3. **Alur Auth & Profil:** `POST /api/auth/login` (`.eq("email", email)` lowercase), `PATCH /api/auth/profile` (wajib `current_password`, min 8 karakter, rotasi token), dan `frontend/src/pages/karyawan/ProfilKaryawanPage.tsx`.
4. **Isolasi Storage & Privasi Klaim:**
   - `backend/src/services/storage.service.ts` (kunci FINAL `transfer-proofs` hanya untuk `direktur` atau `recipient_profile_id`; `receipts-and-reports` rekan satu jadwal **belum boleh diubah** sebelum konfirmasi Mas Syarif; `isValidObjectPath` & magic bytes).
   - `backend/src/services/claim.service.ts` (redaksi `bank_account_number` pengguna lain pada `listClaims` untuk `karyawan`, validasi `reviseRejectedClaim`).
5. **Konfigurasi Keamanan Server & Modul Ditunda:**
   - `/api/leaves` wajib tetap mengembalikan `410 Gone`.
   - **Modul Cuti tetap ditiadakan** di seluruh UI dan rute.
   - Swagger tetap mati di produksi, CORS tanpa `*`, sanitasi error `500`, redaksi Pino, dan filter `is_deleted` wajib tetap NULL-safe (`.or("is_deleted.is.null,is_deleted.eq.false")`).
6. **Dependensi & Tooling Terlarang:**
   - Dilarang menambah kembali `@supabase/supabase-js` atau `frontend/src/lib/supabase.ts` di frontend (tetap gunakan polling 45 detik di `AppShell.tsx`).
   - Dilarang menjalankan `npm audit fix --force`.
   - Dilarang membuat skrip patch otomatis yang memodifikasi CSS/source via string replace.
   - Dilarang menghilangkan tombol, fitur operasional, atau animasi yang sudah ada (hanya ubah properti animasi agar non-blocking dan patuh `prefers-reduced-motion`).
   - Dilarang menambahkan karakter em dash (`—`) di teks UI.
7. **Infrastruktur Produksi:** Dilarang menyentuh Supabase produksi, menjalankan SQL ke produksi, mengubah aturan Vercel Firewall/produksi, `git push`, atau deploy tanpa izin eksplisit.

---

## 4. Daftar Eksplisit YANG DIHINDARI (Anti-Patterns & Risiko Proyek)

1. **Duplikasi Preload / Render Gambar:** Jangan pernah menaruh query string `?v=3` hanya di `<img>` tanpa menyamakannya di `<link rel="preload">` (atau lebih baik gunakan nama berkas berversi bersih seperti `maskotloginpage-v4.webp` tanpa query string). Jangan merender 2 salinan komponen gambar hero (`sm:hidden` vs `hidden sm:block`) yang memicu double-decode di DOM; gunakan 1 `<AuthCreativeStage />` dengan kelas responsif Tailwind (`sm:...`) pada wrapper dan posisinya.
2. **Animasi `opacity: 0` pada Elemen Above-the-Fold (LCP):** Mengatur `opacity: 0` di `@keyframes pas-up` pada kartu yang membungkus `<h1>` menahan First Contentful Paint / LCP selama durasi animasi (`600ms`). Gunakan `transform: translateY(12px) -> 0` saja untuk elemen above-the-fold dan pastikan `@media (prefers-reduced-motion: reduce)` tetap mematikan semua animasi.
3. **Menaikkan `express.json` Limit Secara Global:** Menaikkan `app.use(express.json({ limit: "1mb" }))` di `backend/src/server.ts:80` menjadi `5mb` atau `10mb` untuk seluruh API membuka permukaan DoS memori pada endpoint login/jadwal/klaim. Jika limit dinaikkan untuk mendukung PDF/foto hingga `3 MB`, batasi **eksklusif** pada route `/api/storage/upload` sebelum middleware router storage (atau kombinasikan dengan kompresi gambar adaptif di frontend).
4. **Jebakan `sw.js` Lama di Browser Pengguna:** Menghapus file `frontend/public/sw.js` secara langsung adalah **anti-pattern** karena browser pengguna lama yang sudah mendaftarkan `/sw.js` akan tetap menjalankan SW versi lama yang masih tersimpan sampai 404 gagal update atau cache basi. Solusi aman: pertahankan file `/sw.js` sebagai *self-unregistering service worker* (hapus semua cache + `self.registration.unregister()`, tanpa `fetch` handler) selama minimal 1 siklus rilis. Catatan: Chrome/Edge modern (119+) tetap memicu `beforeinstallprompt` untuk `PwaInstallBanner.tsx` tanpa `fetch` handler di SW, tetapi browser berbasis Chromium versi sangat lama mungkin tidak lagi menampilkan banner install otomatis.
5. **Over-Engineering & Churn Tanpa Manfaat Terukur:** Hindari membungkus semua komponen dengan `React.memo`/`useMemo` secara membabi-buta, memecah `vendor` chunk secara berlebihan yang menambah HTTP round-trip, atau merombak struktur folder proyek yang sudah rapi. Setiap perubahan wajib lolos kriteria Keep vs Revert.
6. **Jebakan CSP Saat Memindahkan Font Lokal `.woff2`:** Pastikan `font-src 'self'` (sudah ada di `vercel.json:82`) dan pastikan berkas `.woff2` dilayani dari `/assets/` (via Vite import) atau `/fonts/` dengan header `Cache-Control: public, max-age=31536000, immutable`. Jangan menghapus `'unsafe-inline'` dari `style-src` tanpa mengaudit dulu seluruh inline `style={{ ... }}` React di kode (contoh: `LoginPage.tsx:113,129`, `AuthCreativeStage.tsx:46`, `KalenderTimPage.tsx:788`, `KalenderKaryawanPage.tsx:828`, `MascotSprite.tsx:35`), karena menghapus `'unsafe-inline'` pada `style-src` akan memutus styling warna status kalender dan posisi sprite maskot!

---

## 5. Rencana Eksekusi Bertahap (Batch Kecil Teruji)

Setiap batch diakhiri dengan verifikasi wajib: `npm --prefix frontend run build`, `npm --prefix backend run build`, `npm --prefix backend exec -- vitest run`, pengukuran metrik sebelum vs sesudah, dan 1 commit kecil yang mudah di-revert.

### Batch 3A: Aset Login, Preload Sinkron, H1 Non-Blocking, & Self-Host Font
- **Target File:**
  - `frontend/public/brand/` (konversi WebP: `maskotloginpage-v4.webp`, `fox-logo-112.webp`, dan aset maskot besar; hapus dead asset `fox-logo.png`).
  - `frontend/index.html` (sinkronkan `<link rel="preload">` maskot WebP, hapus link/preconnect Google Fonts).
  - `frontend/src/main.tsx` (hapus blok flip `pas-gfonts`; import CSS font lokal).
  - `frontend/src/pages/LoginPage.tsx` & `frontend/src/components/auth/AuthCreativeStage.tsx` (render **1x** `<AuthCreativeStage />` responsif untuk mobile & desktop, samakan `<img src>` dengan preload tanpa `?v=3`).
  - `frontend/src/index.css` (ubah animasi masuk halaman login agar `H1` langsung `opacity: 1` di frame pertama, tetap halus dengan `transform` + `prefers-reduced-motion`).
  - Self-host `Plus Jakarta Sans` `.woff2` (400/600/700/800 latin) via aset lokal atau `@fontsource/plus-jakarta-sans` (tunggu preferensi pengguna/tanpa bloat).
- **Verifikasi Batch 3A:**
  - `npm --prefix frontend run build` (0 error; bandingkan ukuran `dist/assets/` & total berat aset login).
  - Cek manual/inspeksi DOM & `dist/index.html`: 1 preload maskot cocok 100% dengan `<img src>`, 1 instance `<AuthCreativeStage>`, 0 request ke `fonts.googleapis.com`, 0 em dash.

### Batch 3B: Initial Load Pasca-Login, `sw.js`, Header Cache/CSP, & N+1 Backend
- **Target File:**
  - `frontend/src/App.tsx` (optimistic initial render saat `getStoredUser()` & `getStoredToken()` tersedia sambil tetap revalidasi `/api/auth/me` di background dengan fail-closed logout jika gagal).
  - `frontend/public/sw.js` & `frontend/src/main.tsx` (ubah `sw.js` menjadi self-unregister tanpa `fetch` handler + unregister di `main.tsx`).
  - `frontend/vercel.json` (tambah `Cache-Control: no-cache, no-store, must-revalidate` untuk `/index.html`, naikkan cache `/brand/(.*)` & `/fonts/(.*)` ke `max-age=31536000, immutable` atau `2592000`, tambah `Cross-Origin-Resource-Policy: same-origin`, hapus `https://*.supabase.co` dari `connect-src` & hapus domain Google Fonts dari `style-src`/`font-src`, pertahankan `'unsafe-inline'` di `style-src` dan `https://*.supabase.co` di `img-src`).
  - `backend/src/services/schedule.service.ts` (ganti loop N+1 `createSignedUrl` di `listSchedules()` menjadi 1x batch `createSignedUrls`, plus tambah test Vitest yang membuktikan `createSignedUrls` dipanggil 1x untuk multi-anggota).
- **Verifikasi Batch 3B:**
  - `npm --prefix backend run build` & `npm --prefix backend exec -- vitest run` (semua 81+ test PASS).
  - `npm --prefix frontend run build` (0 error) + secret scan `frontend/dist/`.

### Batch 3C: Perbaikan UI/UX & WCAG 2.2 AA, Upload Foto/PDF vs Limit JSON, & Kebersihan Repo
- **Target File:**
  - `frontend/src/pages/direktur/KalenderTimPage.tsx` (ganti `truncate` -> `break-words` pada blok jadwal bulan baris `795-798`; ganti `opacity-60` sel luar bulan ke warna solid `--out-month`; naikkan tombol tutup popover baris `1106` ke `min-h-[44px] min-w-[44px]`).
  - `frontend/src/pages/karyawan/KalenderKaryawanPage.tsx` (ganti `opacity-60` sel luar bulan ke warna solid `--out-month`; naikkan tombol tutup popover baris `1438` ke `min-h-[44px] min-w-[44px]`).
  - `frontend/src/components/ui/PwaInstallBanner.tsx` (naikkan target sentuh tombol Install & Tutup ke `min-h-[44px]`).
  - Upload 1 MB vs 3 MB (sesuai keputusan pengguna di Bagian 6): route-scoped `express.json({ limit: "4.5mb" })` khusus `/api/storage/upload` di `backend/src/server.ts` (global tetap `1mb`) + kompresi iteratif di `frontend/src/lib/storage.ts` + test Vitest di `backend/src/tests/`.
  - Penanganan file untracked/dirty root repo (sesuai keputusan pengguna di Bagian 6).
- **Verifikasi Batch 3C:**
  - `npm --prefix backend run build`, `npm --prefix backend exec -- vitest run`, `npm --prefix frontend run build`, scan em dash = 0, cek `git status -s` bersih.

---

## 6. Pertanyaan Keputusan Sebelum Eksekusi (Maksimal 3)

1. **Strategi Branch:** Apakah Anda ingin kita **merge & deploy Fase 2 dulu** (setelah Anda jalankan SQL normalisasi email Bagian 2) lalu bercabang `perf/initial-load-phase3` dari `main` (**Opsi A - Direkomendasikan**), atau langsung membuat `perf/initial-load-phase3` dari `fix/security-hardening-phase2` sekarang (**Opsi B**)?
2. **Batas Upload Foto/PDF (> 730 KB) vs `express.json({ limit: "1mb" })`:** Pilih pendekatan untuk Batch 3C:
   - **Opsi 1 (Direkomendasikan):** Pertahankan `1mb` secara global, pasang limit `4.5mb` **khusus** pada `POST /api/storage/upload` (agar PDF & foto hingga `3 MB` sesuai `storage.service.ts` tidak gagal `413`), ditambah kompresi iteratif gambar di frontend.
   - **Opsi 2:** Biarkan `server.ts` tetap `1mb` global, lalu turunkan batas unggah aplikasi (dan bucket Supabase) menjadi `700 KB` + kompresi lebih agresif di frontend.
3. **Nasib File Untracked & `M package.json` di Root Repo (`cypress/e2e/home.cy.js`, `spec.cy.js`, `cypress/fixtures/`, `cypress/support/`, `cypress/screenshots/`, `package-lock.json`):** Apakah scaffold bawaan Cypress (`home.cy.js`, `spec.cy.js`, `fixtures/example.json`, `screenshots/`) ingin **dihapus/diabaikan** (hanya menyisakan `operasional-ptpas.cy.js` & `cypress.config.js`), atau `M package.json` (`cypress` devDependency) + `cypress/support/` memang ingin ikut dirapikan dan di-commit?
