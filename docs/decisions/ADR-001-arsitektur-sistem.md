# ADR-001: Arsitektur Fullstack Dasboard Manajemen PT Putra Artha Solusindo

## Status
Accepted

## Date
2026-12-08

## Context
PT Putra Artha Solusindo membutuhkan sistem internal terpusat untuk mengelola penjadwalan teknisi lapangan, pelaporan hasil pekerjaan, klaim pengeluaran operasional beserta pencairannya, serta persetujuan cuti karyawan dengan pemisahan hak akses antara peran Karyawan dan Direktur.

## Decision
1. **Frontend:** React + TypeScript + Vite + Tailwind CSS yang diterbitkan terpisah pada `https://dashboard-ptpas.vercel.app`.
2. **Backend:** Express + TypeScript dengan dokumentasi OpenAPI/Swagger (`/api-docs`) pada `https://pas-dashboard-backend.vercel.app`.
3. **Database & Autentikasi:** PostgreSQL terkelola pada Supabase dengan autentikasi JWT (`id` dan `sub` claims), hashing kata sandi `bcryptjs`, serta pembatasan percobaan login (*rate limiting*).

## Consequences
- Pemisahan deployment frontend dan backend mempermudah pembaruan UI tanpa mengganggu siklus rilis API.
- Seluruh alur persetujuan (Jadwal, Laporan, Klaim Biaya, dan Cuti) tervalidasi di sisi server serta tercatat pada database relasional.