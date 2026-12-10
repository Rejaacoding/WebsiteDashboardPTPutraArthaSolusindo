# ADR-004: Penyelarasan UI/UX v3, Optimasi Bundel & Aset, serta Pengamanan Privat Internal

## Status
Accepted

## Date
2026-12-10

## Context
Setelah stabilisasi backend v1.1.1 (region `sin1`, validasi file privat, dan perbaikan nomor klaim `23505`), antarmuka frontend masih memiliki beberapa kesenjangan terhadap spesifikasi desain v3 dan standar operasional:
- Ukuran bundel awal JS mencapai 576,14 kB (146,09 kB gzip) karena seluruh 13 halaman diimpor secara langsung di `App.tsx`.
- Aset foto lapangan `assetpas.png` (4,43 MB) membebani halaman login dan perangkat mobile.
- Header `Content-Security-Policy` dan perlindungan `noindex, nofollow` (karena aplikasi bersifat internal kantor) belum terpasang di `frontend/vercel.json`.
- Beberapa kontrol input/tombol sekunder masih memakai border `#efd9c6` yang belum memenuhi kontras non-teks WCAG 2.1 AA (3:1).

## Decision
1. **Penyelarasan UI/UX v3 & Aksesibilitas WCAG AA:** Terapkan token warna, tipografi Plus Jakarta Sans (16px basis), border kontrol `#9c8068`, teks aksen `#b93c00`, animasi halaman (dengan `prefers-reduced-motion`), rute publik `/atur-ulang-kata-sandi`, serta mempertahankan seluruh fitur bisnis non-cuti (termasuk Ringkasan Eksekutif lama digabung dengan Rekap Periode v3).
2. **Optimasi Performa Frontend:** Terapkan `React.lazy()` per rute dan pada `AppShell` serta `AuthHeroPanel` (khusus layar >= 960px), kompres foto hero ke JPEG `1200x960` (`assetpas-hero.jpg`), dan sediakan `fox-logo-112.png` yang dibersihkan dari piksel putih.
3. **Keamanan & Privasi Internal:** Tambahkan header `Content-Security-Policy`, `Strict-Transport-Security`, `X-Robots-Tag: noindex, nofollow`, `<meta name="robots" content="noindex, nofollow">`, dan `robots.txt` (`Disallow: /`).
4. **Kebersihan Repositori:** Hapus berkas template bawaan Vite (`App.css`, `src/assets/`, `favicon.svg`, `icons.svg`) serta aset duplikat tak terpakai di `frontend/public/` tanpa menyentuh `backend/`, `frontend/src/lib/`, maupun `frontend/src/types/`.

## Consequences
- Bundel awal JS turun dari 576,14 kB (146,09 kB gzip) menjadi di bawah 285 kB (~90 kB gzip) dan muatan jaringan mobile pada halaman login turun di bawah 150 KiB.
- Seluruh 54 unit test backend dan 8/8 alur E2E produksi tetap lulus tanpa regresi.
- Aplikasi tidak diindeks oleh mesin pencari publik dan terlindungi 6/6 security headers di Vercel.
