# Changelog

Semua perubahan penting pada proyek Sistem Operasional Internal PT Putra Artha Solusindo dicatat di berkas ini.

## [1.2.0] - 2026-12-10
### Added
- Tambahkan rute publik `/atur-ulang-kata-sandi` dengan informasi kontak admin IT dan navigasi kembali ke halaman masuk.
- Tambahkan filter periode (`Bulan ini`, `3 bulan`, `Tahun 2026`), tabel rekap per karyawan, dan grafik bar status pengajuan/klaim pada halaman `Rekap & Ringkasan Eksekutif` tanpa menghapus antrean dan ringkasan keuangan keseluruhan.
- Tambahkan checkbox fungsional `Ingat saya` pada halaman masuk untuk menyimpan email terakhir di klien.
- Tambahkan `docs/decisions/ADR-004-ui-redesign-v3-performa-dan-keamanan-privat.md` dan `frontend/public/robots.txt` (`Disallow: /`).

### Changed
- Selaraskan seluruh UI Karyawan dan Direktur (non-cuti) ke desain v3: tipografi Plus Jakarta Sans, kontras WCAG 2.1 AA (`#9c8068`, `#b93c00`, `#a36f00`), animasi `prefers-reduced-motion`, 12 logo mengambang sidebar, notifikasi `Tandai dibaca`, maskot tidur empty state terbaru, serta tata letak panel foto lapangan penuh di halaman masuk.
- Bersihkan artefak titik putih pada `fox-logo.png` dan buat versi ringan `fox-logo-112.png`.
- Rapikan struktur `frontend/` dengan menghapus berkas bawaan template Vite (`App.css`, `src/assets/`, `favicon.svg`, `icons.svg`) serta duplikat aset tak terpakai di `frontend/public/`.

### Performance
- Terapkan `React.lazy()` pada seluruh halaman, `AppShell`, dan `AuthHeroPanel` (khusus desktop >= 960px), memangkas bundel awal JS dari 576,14 kB (146,09 kB gzip) menjadi ~284 kB (~90 kB gzip).
- Kompres aset hero halaman masuk (`assetpas-hero.jpg` 181,5 KB, maskot hero teroptimasi) serta preload non-blocking untuk Google Fonts.

### Security
- Tambahkan header `Content-Security-Policy`, `Strict-Transport-Security`, `X-Robots-Tag: noindex, nofollow`, dan `<meta name="robots" content="noindex, nofollow">` agar aplikasi operasional internal tertutup dari indeks publik.
## [1.1.1] - 2026-12-10
### Fixed
- Perbaiki bentrok nomor klaim (`claims_claim_number_key` / HTTP 500) saat terdapat celah nomor urut dengan mengambil urutan terbesar (`MAX`) dan menambahkan retry otomatis pada kode `23505`.

### Security
- Tambahkan header `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, dan `Permissions-Policy` pada `frontend/vercel.json`.

### Performance
- Pindahkan region Serverless Function backend ke Singapura (`sin1`), memangkas latensi median API antara 71% hingga 91%.
- Naikkan cache navigasi GET frontend pada `frontend/src/lib/api.ts` menjadi 15 detik dengan reset otomatis saat mutasi.

### Documentation
- Tambahkan `docs/decisions/ADR-003-keamanan-header-region-sin1-dan-nomor-klaim.md` dan `CHANGELOG.md`.

## [1.1.0] - 2026-12-10
### Added
- Daftarkan 7 akun tim (Hanif & Topan sebagai Direktur; Adit, Izzani, Yogi, Damar, dan Reza sebagai Karyawan sesuai jabatan masing-masing).
- Perpanjang durasi sesi login JWT dari 12 jam menjadi 7 hari (1 minggu).
- Tambah cache signed URL berbasis sesi dan kompresi foto besar (>400 KB) di klien.

### Changed
- Pindahkan domain produksi utama ke `https://kantorptpas.vercel.app`.
- Arahkan navigasi awal pasca-login semua peran langsung ke halaman Dashboard masing-masing.
- Rapikan struktur folder `docs/` (`decisions/`, `postman/`, `qa/`, `specs/`) dan skrip root `package.json`.