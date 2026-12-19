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
- **Dokumentasi Swagger Interaktif:** https://backendkantorptpas.vercel.app/api-docs
- **Spesifikasi Impor Postman:** `docs/postman/openapi-spec.json`

## Stack Teknologi dan Struktur Repositori

- **Frontend (`frontend/`):** React, TypeScript, Vite v8, Tailwind CSS, React Router DOM, Lucide React, dengan pemecahan bundel per rute (`React.lazy`).
- **Backend (`backend/`):** Node.js, Express, TypeScript, JWT (sesi 7 hari), validasi *magic bytes* berkas privat, rate limiting login, dan Vitest untuk pengujian unit.
- **Data & Penyimpanan:** Supabase PostgreSQL beserta bucket privat `receipts-and-reports` dan `transfer-proofs` (diakses via Signed URL sementara).
- **Dokumentasi (`docs/`):**
  - `docs/decisions/` — Catatan keputusan arsitektur (`ADR-001` hingga `ADR-004`).
  - `docs/postman/` — Berkas `openapi-spec.json` untuk impor langsung ke Postman.
  - `docs/qa/` — Daftar skenario pengujian QA operasional non-cuti.
  - `docs/specs/` — Spesifikasi tampilan antarmuka.
- **Otomasi (`.github/workflows/`):** Pemeriksaan tipe TypeScript, kompilasi produksi, dan pengujian unit otomatis pada setiap pembaruan.

## Status Verifikasi Kualitas & Keamanan

| Pengujian / Pemeriksaan | Hasil Terukur |
| :--- | :--- |
| Build Produksi (`npm run build`) | Lulus 0 error (`tsc` backend + `tsc -b && vite build` frontend) |
| Unit Test Backend (`npm run test:coverage`) | **54/54 lulus**, cakupan baris kode **76,27%** (`schedule.service.ts` 91,85%, `claim.service.ts` 91,6%, `storage.service.ts` 88,13%) |
| Pengujian E2E Produksi (`npm run verify:e2e`) | **8/8 alur operasional non-cuti lulus** (Login, upload privat & Signed URL, Jadwal, W4-W5, Klaim W6-W9, Transfer W10 & kunci mutasi, Ringkasan Direktur) |
| Audit Dependensi Frontend (`npm --prefix frontend audit --omit=dev`) | **0 kerentanan** |
| Keamanan Header HTTP (`frontend/vercel.json`) | **6/6 header aktif**: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, ditambah `X-Robots-Tag: noindex, nofollow` |
| Bundel Awal Frontend | Turun dari 576,14 kB (146,09 kB gzip) menjadi ~284 kB (~90 kB gzip) |

## Daftar Akun Terdaftar

Kata sandi akun uji tersedia langsung pada dropdown **Akun Simulasi Pengembangan** di halaman masuk aplikasi dan tidak disimpan di repositori.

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
| `npm run test` | Menjalankan seluruh 54 pengujian unit backend |
| `npm run test:coverage` | Menjalankan pengujian unit beserta laporan cakupan kode |
| `npm run build` | Memeriksa tipe data TypeScript dan membangun bundel produksi backend serta frontend |
| `npm run verify:e2e` | Menguji 8 alur operasional utama langsung pada server produksi |
| `npm run audit:prod` | Memeriksa keamanan dependensi produksi backend dan frontend |

## Riwayat Perubahan

Lihat catatan rilis lengkap per versi pada [`CHANGELOG.md`](CHANGELOG.md).

## Pembaruan v1.2.1 (Operasional & UI/UX Produksi)

- **Aturan Ketat Jadwal & Laporan (WIB):** Menolak pengajuan jadwal tanggal lampau (*anti-backdate* WIB), mengunci tombol `Tandai pekerjaan selesai` (W4) hingga jam `planned_end` tercapai, mengunci `Work Report` hingga pekerjaan selesai, serta menambahkan konfirmasi saat mengajukan jadwal di hari libur (Sabtu/Minggu).
- **Halaman Masuk Produksi:** Desain ilustrasi maskot terpusat untuk desktop dan mobile dengan identitas 2 baris `PT PUTRA ARTHA / SOLUSINDO` serta menghapus panel akun simulasi.
- **Dashboard, Kalender, & Notifikasi Rekan Kerja:** Kartu `Tugas hari ini` dengan centang otomatis untuk pekerjaan selesai, tautan `Lihat semua` ke tab `Agenda`, jam WIB real-time, empty-state global `Tidak ada jadwal` di Kalender Tim, serta notifikasi & pop-up ajakan rekan kerja khusus karyawan.
- **Form Laporan Kerja & Pengajuan Jadwal:** Flowchart horizontal penuh `Setelah dikirim` (1-2-3 seimbang kiri-tengah-kanan), area unggah `Foto dokumentasi` adaptif (penuh saat kosong, kompak setelah terunggah), dan kartu `Berita acara` sejajar `Kendala`.
- **Navigasi Mobile & Profil Lengkap:** Bottom navigation *Minimal Clean* (ikon rumah untuk Beranda, header tetap `PT PUTRA ARTHA SOLUSINDO`), pop-up akun mobile bersih, pop-up tombol `Lainnya` terpisah untuk Direktur, rute profil lengkap Direktur (`/direktur/profil`), serta avatar maskot sesuai peran + unggah foto profil custom.

## Audit Kesiapan Operasional & Review Teknis

- **Build & Unit Test:** `npm run build` (0 error) dan `npm run test:coverage` (**56/56 lulus** pada 7 file uji; layanan inti jadwal, klaim, storage, dan middleware di atas 85%).
- **Verifikasi E2E Produksi:** `npm run verify:e2e` lulus **8/8 alur non-cuti** di `https://kantorptpas.vercel.app` (autentikasi, upload privat + validasi magic bytes + signed URL, siklus jadwal W2, W4-W5 work report, klaim multi-item W6-W10, hingga ringkasan eksekutif Direktur).
- **Keamanan & Performa:** 6/6 Security Headers aktif di frontend produksi, 0 kerentanan pada frontend, 0 kerentanan high/critical pada backend (3 temuan moderate *non-reachable* pada `swagger-jsdoc` didokumentasikan tanpa `--force`), serta ukuran bundle utama **90.66 KB gzip** dengan *route-level code splitting*.
- **Kerapian Repositori:** Folder tooling lokal (`.agents/`, `skills-lock.json`), folder aset mentah, serta `coverage/` di-ignore; artifact `swagger.d.ts.map` dan gambar mentah 1.9 MB yang tidak terpakai telah dibersihkan; seluruh endpoint termasuk `/api/auth/avatar` terdokumentasi di `/api-docs`.
- **Jalur Multi-Hari Terpadu & Grid Bersih Kalender Kerja (KalenderKaryawanPage):** Menghapus blok latar oranye transparan pada kolom hari ini serta garis merah indikator jam, menggabungkan jadwal lebih dari 1 hari ke dalam jalur *spanning* utuh bertingkat di bawah header hari, dan merapikan tipografi kartu jadwal harian berdampingan agar bebas pemotongan.
- **Kalender 24 Jam, Kalender Rekan Kerja, Notifikasi Modern, & Status Aktivitas:** Memperluas Kalender Kerja Karyawan menjadi 24 jam penuh (6:00-06:00 WIB) dengan jalur *Lanjut hari* anti-tumpuk, menambahkan pemilih Kalender Rekan Kerja serta penahanan keras bentrok (409 Conflict) berbasis PanicAlertModal (/brand/maskotpanik-v2.png) dengan aksi hubungi rekan, menyeragamkan kunci Work Report dikunci (desktop & mobile), menghadirkan modal Status Aktivitas di Profil & Sidebar, mengunci sidebar desktop (lg:fixed), serta menerapkan notifikasi pop-up modern (top-banner geser di mobile, pojok kanan atas ala macOS di desktop, auto-dismiss 6 detik) untuk seluruh akun Karyawan dan Direktur.
- **Pembaruan Operasional Kantor (Profil Global, Work Report 2 Jam, Klaim Bersama, & Notifikasi Lintas Peran):**
  - **Profil & Avatar Global:** Menambahkan endpoint batch `GET /api/auth/avatars` (OpenAPI) dan cache global (`avatar.ts`, `UserAvatar.tsx`, `AppShell.tsx`) agar foto profil sinkron lintas akun/halaman, serta merapikan kartu profil dengan menu pop-up ala WhatsApp (`Lihat foto`, `Unggah foto`, `Hapus foto`) dan modal pratinjau penuh.
  - **Work Report Anti-Duplikat & Batas 2 Jam:** Menerapkan `autoInvalidateOverdueReports()` untuk mengunci otomatis laporan lewat 2 jam ke status `invalid` di sisi Direktur, respon `409` anti-duplikat lengkap dengan nama pengirim (`submitted_by_name`) dan pop-up rubah jempol (`m24`), visibilitas riwayat & daftar **Tim kontributor** untuk seluruh rekan kerja, mode grid thumbnail `compact` untuk foto >1, serta pengingat Browser Notification.
  - **Klaim Bersama Anti-Bawa-Kabur:** Mewajibkan ACC Work Report (`reviewed`) sebelum klaim jadwal kerja (dikecualikan untuk Pengeluaran umum) dengan `PanicAlertModal` dan kartu item terkunci, sidik jari struk `SHA-256` di sisi server, aturan `1 Jadwal = 1 Klaim Aktif`, pilihan `Dibayar oleh` per item, pecahan transfer per karyawan, tombol konfirmasi `Sesuai / Sanggah` (`PATCH /api/claims/:id/confirm`), penanda anomali `Diklaim Penuh oleh 1 Orang`, serta **Rekap Akumulasi Siap Transfer per Karyawan** di sisi Direktur.
  - **Notifikasi Lintas Peran & Pengujian:** Melengkapi 9 skenario notifikasi Karyawan (termasuk pemuatan `/api/reports` di `AppShell`) dan 5 skenario Direktur, menambahkan 4 unit test `detectClaimAnomaly` (total 60 unit test backend) serta suite verifikasi 14 skenario notifikasi (`notifications.test.ts`).
- **Pembaruan Operasional Kantor (Avatar Global, Work Report 2 Jam, Klaim Bersama, Notifikasi, & Persistensi Aktivitas):**
  - **Profil & Avatar Global:** Endpoint batch `GET /api/auth/avatars` (OpenAPI) + cache global (`avatar.ts`, `UserAvatar.tsx`, `AppShell.tsx`), judul halaman profil diperbarui menjadi `Edit Profile & Rekening`, serta menu foto profil ala WhatsApp (`Lihat foto`, `Unggah foto`, `Hapus foto`) dengan modal pratinjau penuh.
  - **Work Report Anti-Duplikat & Batas 2 Jam:** Evaluasi otomatis `autoInvalidateOverdueReports()` ke status `invalid` bila lewat 2 jam tanpa tindakan, pop-up anti-duplikat (`m24`) + sinkronisasi riwayat & **Tim kontributor** lintas rekan, grid foto `compact` untuk >1 foto, dan pengingat Browser Notification.
  - **Klaim Bersama Anti-Bawa-Kabur:** Kunci klaim jadwal kerja bila Work Report belum ACC Direktur (`PanicAlertModal` + kartu terkunci, dikecualikan untuk Pengeluaran umum), wajib minimal 1 bukti struk (`AjukanKlaimPage` + `claim.service.ts`), sidik jari struk `SHA-256`, aturan `1 Jadwal = 1 Klaim Aktif`, pilihan `Dibayar oleh` per item, tombol konfirmasi `Sesuai / Sanggah` (`PATCH /api/claims/:id/confirm`), penanda anomali `Diklaim Penuh oleh 1 Orang`, dan **Rekap Akumulasi Siap Transfer per Karyawan** di sisi Direktur.
  - **UX, Validasi Wajib, Sapaan WIB, & Notifikasi:** Cookie status sidebar (`pas_sidebar_collapsed`), auto-save draft form (`Ajukan Jadwal`, `Work Report`, `Ajukan Klaim`) per akun di `localStorage`, wajib deskripsi pekerjaan minimal 5 karakter pada jadwal kerja, fungsi terpusat `getWibGreeting()` (`04:00-11:59` Pagi, `12:00-14:59` Siang, `15:00-17:59` Sore, `18:00-03:59` Malam), serta 14 skenario notifikasi lintas peran (9 Karyawan + 5 Direktur).
  - **Pengujian & Cleanup QA:** Total **63/63 unit test** lulus (`9` file tes), dan pembersihan otomatis data `[QA-VERIFY]` pada `verify-e2e.cjs` via RPC `cleanup_qa_verify_records()`.
- **PWA / WebAPK Android Installable (Tanpa Peringatan Unknown Apps):** Menambahkan `manifest.webmanifest`, ikon adaptif Android (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`), Service Worker `sw.js` aman (network-only untuk `/api/*` dan Supabase, network-first untuk aset halaman agar update Vercel langsung sinkron), header CSP & cache di `vercel.json`, serta tombol 1-klik `PwaInstallBanner`.
## Pembaruan v1.2.2 (Kalender Terpadu, Work Report Harian PIC, Klaim Split & Realtime)

- **Kalender Tim & Kalender Kerja (Bulan & Minggu):** Fokus tampilan **Bulan** dan **Minggu** dengan pewarnaan & legend berbasis status (*menunggu persetujuan*, *jadwal disetujui*, *selesai*), jadwal berstatus completed tetap tampil di kalender hingga di-*soft delete*, seluruh anggota tim dimuat di Kalender Tim, panel kiri karyawan bisa ditutup dengan animasi halus (prefers-reduced-motion), label jadwal 1 hari tetap menempel saat scroll di view Minggu, bubble popover view Bulan otomatis menutup saat scroll, serta mode **Layar Penuh** dan tombol pintas **Isi Work Report** di sebelah **Ajukan jadwal**.
- **Edit Jadwal & Soft Delete:** Karyawan (PIC) dapat mengedit jadwal dengan pop-up alasan **maksimal 5 kata** serta menghapus jadwal via **soft delete** (is_deleted = true) dengan konfirmasi, yang tampil di **Laporan Tim** Direktur lengkap dengan filter tab **Diedit** dan **Dihapus**.
- **Work Report Harian PIC (Tanpa Approval Direktur):** Terbuka sejak jadwal pproved sebagai log harian (array) berisi jam mulai, jam selesai, durasi otomatis, deskripsi, dan minimal 1 foto dokumentasi (tanpa field item/barang). Khusus PIC yang input dan menekan tombol **Tandai Pekerjaan Selesai** (syarat minimal 1 log); rekan kerja dan Direktur murni melihat (*view-only*).
- **Klaim Multi-Penerima, Privasi Klaim Saya, & 1x Approve Grup:** Dipicu dari pekerjaan berstatus completed, mendukung multi-item dengan pilihan *Dibayar oleh siapa* (default PIC), nomor rekening otomatis dari Profil, pemecahan baris per penerima (claim_group_id), isolasi riwayat pribadi di **Klaim Saya**, **1x klik Setuju** Direktur untuk grup klaim sekaligus, konfirmasi transfer per rekening, serta pop-up peringatan jika rekening penerima belum diisi.
- **Performa, Keamanan, & Supabase Realtime:** Lazy-load modul Supabase Realtime (work_schedules, work_reports, claims) di AppShell dengan cache API 45 detik dan invalidasi otomatis tanpa refresh manual, scroll-lock penuh pada AppModal, serta header keamanan HTTP di backend (X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy, dan penonaktifan X-Powered-By).
- **Verifikasi E2E & Unit Test:** **65/65 unit test** lulus (9 file tes), build backend & frontend lulus tanpa error, dan **10/10 skenario E2E** (erify-e2e.cjs) lulus dengan pembersihan otomatis data [QA-VERIFY].
### Hardening Keamanan, Observability, & Uji Beban Produksi (v1.2.2)

- **Domain Produksi Terpisah:** Frontend berjalan di https://kantorptpas.vercel.app dan backend di https://backendkantorptpas.vercel.app dengan sinkronisasi VITE_API_URL, CSP connect-src, dan penonaktifan Swagger publik (ENABLE_SWAGGER=false).
- **Audit Keamanan Eksternal & Header HTTP:** Meraih **A+ (115/100, 12/12 lulus)** pada MDN HTTP Observatory, **A** pada ImmuniWeb, status bersih (7/7 mesin, *Low Risk*) pada Sucuri SiteCheck, serta penambahan header Cross-Origin-Opener-Policy: same-origin di frontend dan backend.
- **Observability & Pengujian API:** Backend memakai **Pino** (*structured JSON logging* dengan redaksi uthorization, cookie, password, dan 	oken) serta header korelasi X-Request-Id. Koleksi uji API tersedia di docs/postman/ptpas-postman-collection.json.
- **Uji Beban Produksi (Grafana k6):** Pengujian ackend/scripts/load-test.k6.js dengan skenario puncak **15 VU bersamaan** (1.065 request dalam 55 detik) mencatat **100% checks lulus (1.331/1.331)**, **0,00% error**, median respons **100,37 ms**, dan **p95 292,13 ms** (di bawah ambang 1.200 ms).
