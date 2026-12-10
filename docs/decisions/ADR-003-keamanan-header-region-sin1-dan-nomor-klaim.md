# ADR-003: Hardening Header Frontend, Migrasi Region Backend ke Singapura (sin1), dan Penomoran Klaim Anti-Bentrok

## Status
Accepted

## Date
2026-12-10

## Context
Hasil audit keamanan dan performa produksi pada domain `https://kantorptpas.vercel.app` menemukan tiga isu operasional:
1. Respons HTML frontend belum mengirim header keamanan `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan `Permissions-Policy`.
2. Fungsi serverless backend Vercel berjalan di region default Amerika Serikat (`iad1`), mengakibatkan latensi median (`p50`) endpoint database berada di kisaran 1147ms hingga 1243ms karena jarak jaringan ke Supabase Singapura.
3. Pembuatan nomor klaim (`generateClaimNumber`) sebelumnya memakai `COUNT(*) + 1`, sehingga menimbulkan error `23505` (`claims_claim_number_key`) apabila terdapat celah urutan nomor akibat penghapusan baris klaim lama.

## Decision
1. Menambahkan header keamanan HTTP standar di `frontend/vercel.json` (`nosniff`, `DENY`, `strict-origin-when-cross-origin`, dan `camera=(self)` untuk unggah foto lapangan).
2. Memindahkan eksekusi serverless backend pada `backend/vercel.json` ke region Singapura (`sin1`) serta menaikkan cache GET frontend menjadi 15 detik (dengan invalidasi otomatis saat mutasi).
3. Mengubah `generateClaimNumber()` pada `backend/src/services/claim.service.ts` agar mengambil urutan tertinggi (`ORDER BY claim_number DESC LIMIT 1`) dan menambahkan mekanisme retry hingga 3 kali saat terjadi bentrok kode `23505`.

## Consequences
- Seluruh header keamanan browser aktif pada frontend maupun backend.
- Latensi median produksi turun drastis: `/api/schedules` 1241ms -> 359ms, `/api/reports` 1243ms -> 350ms, `/api/claims` 1224ms -> 109ms, dan `/api/dashboard/summary` 1147ms -> 120ms.
- Pengajuan klaim tetap aman dan unik meski ada celah nomor di tabel `claims` atau pengajuan bersamaan.