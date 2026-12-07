ADR-001: Arsitektur Deployment Split-Project Vercel & Prosedur Serah Terima Industri
==================================================================================

Status: Accepted
Tanggal: 2026-12-07

Konteks
-------
Aplikasi Dasboard Manajemen PT Putra Artha Solusindo dibangun sebagai monorepo dengan folder `frontend/` (React + Vite SPA) dan `backend/` (Express + TypeScript REST API). Sistem perlu diterbitkan sebagai live server selama masa pengembangan dan evaluasi PKL tanpa terkena jeda uji coba 14 hari dari Vercel Team Pro, sekaligus siap diserahkan sepenuhnya kepada tim developer PT Putra Artha Solusindo saat masa PKL berakhir.

Keputusan
---------
1. Memisahkan deployment menjadi dua proyek Vercel pada paket Hobby (`pas-dashboard-api` dengan Root Directory `backend/` dan `pas-dashboard` dengan Root Directory `frontend/`).
2. Mengunci batas kepercayaan server dengan pembatasan `ALLOWED_ORIGINS` CORS, header keamanan HTTP, pembatasan percobaan login (rate limiting), verifikasi hash password `bcryptjs`, serta kontrol akses Swagger melalui `ENABLE_SWAGGER`.
3. Menggunakan mekanisme **Transfer Project** bawaan Vercel saat serah terima akhir magang untuk memindahkan kedua proyek beserta seluruh Environment Variables ke akun tim developer PT Putra Artha Solusindo.

Konsekuensi
-----------
- Server berjalan tanpa batas masa uji coba 14 hari selama masa pengembangan.
- Kunci rahasia (`SUPABASE_SERVICE_ROLE_KEY` dan `JWT_SECRET`) tetap terisolasi di lingkungan server `backend/`.
- Saat domain frontend atau backend diubah atas permintaan manajemen perusahaan, kedua variabel penghubung (`VITE_API_URL` dan `ALLOWED_ORIGINS`) wajib disinkronkan lalu di-redeploy.