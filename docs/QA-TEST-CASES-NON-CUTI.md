# Dokumen Test Case QA (Alur Operasional Non-Cuti)
Proyek: Dashboard Manajemen PT Putra Artha Solusindo
Acuan: Master PRD v1.0 (Bagian 6 Acceptance Criteria AC-1 s.d. AC-6)

| ID | Modul / Alur | Skenario Pengujian | Ekspektasi Sistem | Sumber Acuan |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Autentikasi & RBAC | Login valid (`adit@pas.local` / `hanif@pas.local`) dan uji pembatasan peran antar endpoint | Token JWT terbit membawa `id` dan `role`; akses lintas peran ditolak `403` | Master PRD Bagian 2 |
| TC-02 | Jadwal Kerja (AC-1) | Karyawan ajukan jadwal -> Direktur tolak tanpa alasan (`400`) -> tolak dengan alasan -> Karyawan revisi & kirim ulang -> Direktur setujui | Status bertransisi `pending` -> `rejected` -> `pending` -> `approved` | Master PRD AC-1 |
| TC-03 | Deteksi Bentrok (AC-6) | Karyawan cek bentrok pada rentang jam yang beririsan dengan jadwal `approved` | Endpoint `/api/schedules/check-conflict` mengembalikan `has_conflict: true` | Master PRD AC-6 |
| TC-04 | Selesai & Work Report (AC-2) | Tandai jadwal selesai dengan jam aktual berbeda -> coba kirim Work Report tanpa foto -> unggah 1 foto -> kirim Work Report | Kirim tanpa foto ditolak `400`; setelah unggah foto valid, laporan tersimpan `submitted` | Master PRD AC-2 |
| TC-05 | Klaim Multi-Item (AC-3) | Karyawan ajukan 2 item biaya -> Direktur centang 1 item dan setujui | Server menghitung ulang `total_approved` sesuai 1 item tercentang saja | Master PRD AC-3 |
| TC-06 | Transfer & Kunci Status (AC-4) | Direktur unggah bukti transfer & konfirmasi -> karyawan mencoba ubah nominal/status | Status berubah ke `claimed`; mutasi lanjutan ditolak API dan trigger database | Master PRD AC-4 |
| TC-07 | Keamanan Berkas Privat (AC-5) | Karyawan unggah skrip palsu ber-ekstensi `.png`, atau unggah ke bucket `transfer-proofs` | Ditolak `400` oleh validasi magic bytes dan kebijakan peran bucket privat | Master PRD AC-5 |