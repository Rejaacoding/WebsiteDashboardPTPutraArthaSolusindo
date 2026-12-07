Dasboard Manajemen PT Putra Artha Solusindo
===========================================

Sistem informasi operasional internal untuk pengelolaan jadwal kerja lapangan dan kantor, persetujuan Direktur, laporan hasil kerja (work report), dan klaim biaya operasional PT Putra Artha Solusindo.

1. Akses Live Server (Preview Demo 1)
--------------------------------------

* **Aplikasi Web (Frontend):** `[https://https://dashboard-ptpas.vercel.app/`
* **REST API & Dokumentasi Swagger (Backend):** `https://pas-dashboard-backend.vercel.app/api-docs`
* **Status Server & Database:** `https://pas-dashboard-backend.vercel.app/api/health`

### Akun Pengujian (Simulasi Demo 1)

| Peran | Nama Pengguna | Email | Password | Akses Layar Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Karyawan** | Mas Adit | `adit@pas.local` | `demo123` | Kalender Kerja (W1), Ajukan Jadwal (W2) |
| **Direktur** | Mas Hanif | `hanif@pas.local` | `demo123` | Antrean Persetujuan (W8), Kalender Tim (W11) |

2. Posisi Tahap & Progres Pengembangan
--------------------------------------

Proyek berada pada **Target Demo 1 (Alur Inti Jadwal Kerja & Persetujuan)** dan siap ditinjau pada live server:

* [x] **Fase 0 - Fondasi & Arsitektur:** Pemisahan monorepo (`frontend/` React Vite TypeScript dan `backend/` Express TypeScript), skema database PostgreSQL di Supabase (`profiles`, `work_schedules`, `schedule_participants`), serta health check server.
* [x] **Fase 1 - Autentikasi & RBAC:** Login menggunakan JWT (`POST /api/auth/login`), validasi sesi (`GET /api/auth/me`), dan pemisahan hak akses halaman antara `karyawan` dan `direktur`.
* [x] **Fase 2 - Alur Inti Jadwal Kerja (W1, W2, W8, W11):**
  * **W2 (Ajukan Jadwal Kerja):** Input nama pekerjaan, klien/lokasi, kategori, rentang waktu rencana (WIB), pilihan rekan kerja opsional, deteksi bentrok jadwal otomatis, simpan sebagai draft, dan kirim pengajuan.
  * **W8 (Persetujuan Direktur):** Antrean pengajuan berstatus `pending`, persetujuan jadwal, serta penolakan dengan alasan wajib (`rejection_note`).
  * **W1 (Kalender Karyawan):** Daftar jadwal berstatus disetujui dan panel **Perlu Tindakan** untuk merevisi lalu mengirim ulang jadwal yang ditolak.
  * **W11 (Kalender Tim Direktur):** Pemantauan jadwal tim berstatus disetujui dengan filter per anggota tim.
* [x] **Dokumentasi API & QA Awal:** Dokumentasi interaktif Swagger UI (`/api-docs`), unit test Vitest untuk validasi jadwal serta irisan waktu, dan dokumen skenario uji (`docs/TEST_CASE_DEMO_1.md`).
* [ ] **Fase 3 - Penyelesaian Kerja & Work Report (Berikutnya):** Layar W4 (tandai selesai dan edit jam aktual dengan alasan perubahan) dan W5 (work report wajib minimal 1 foto dokumentasi serta persetujuan Direktur).
* [ ] **Fase 4 - Klaim Biaya & Bukti Transfer:** Layar W6, W7, W8, W9, dan W10.
* [ ] **Fase 5 - Pengajuan Cuti:** Layar W3 (menunggu konfirmasi aturan pola hari kerja dan kuota tahunan).

3. Struktur Repositori
----------------------

    WebsiteDashboardPTPutraArthaSolusindo/
    ├── backend/                  (Express + TypeScript + Swagger + Vitest)
    │   ├── api/index.ts          (Entry point Vercel Serverless)
    │   ├── src/
    │   │   ├── config/           (Koneksi Supabase & spesifikasi Swagger)
    │   │   ├── middlewares/      (Verifikasi token JWT & pembatasan peran RBAC)
    │   │   ├── routes/           (Endpoint /api/auth dan /api/schedules)
    │   │   ├── services/         (Logika bisnis & kueri database)
    │   │   └── tests/            (Unit test Vitest)
    │   └── schema.sql            (Skema tabel database Supabase)
    ├── frontend/                 (React + Vite + Tailwind CSS + TypeScript)
    │   └── src/
    │       ├── lib/              (API client JWT & pemformat waktu Asia/Jakarta)
    │       └── pages/            (Halaman Login, Karyawan W1-W2, dan Direktur W8-W11)
    └── docs/                     (Dokumen test case QA manual)
