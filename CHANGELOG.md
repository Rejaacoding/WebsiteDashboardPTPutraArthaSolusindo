# Changelog

Semua perubahan penting pada proyek Sistem Operasional Internal PT Putra Artha Solusindo dicatat di berkas ini.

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