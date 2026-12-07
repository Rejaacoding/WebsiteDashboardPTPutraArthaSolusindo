# Dokumen Test Case & Verifikasi QA - Demo 1 (Alur Inti Jadwal Kerja)

**Proyek:** Dasboard Manajemen PT Putra Artha Solusindo  
**Cakupan Layar:** Login, W1 (Kalender Karyawan), W2 (Ajukan Jadwal), W8 (Persetujuan Direktur), W11 (Kalender Tim)  
**Penguji Developer:** Reza Putra Irawan  
**Tanggal Pengujian:** 7 Desember 2026  

---

## 1. Akun Simulasi Pengujian

| Peran | Nama | Email | Password |
| :--- | :--- | :--- | :--- |
| Karyawan | Mas Adit | `adit@pas.local` | `demo123` |
| Direktur | Mas Hanif | `hanif@pas.local` | `demo123` |

---

## 2. Skenario Pengujian Halaman Login & Hak Akses (RBAC)

| ID | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
| :--- | :--- | :--- | :--- | :--- |
| **TC-AUTH-01** | Login berhasil sebagai Karyawan | Masukkan `adit@pas.local` dan `demo123`, lalu klik **Masuk**. | Sistem menyimpan token JWT dan mengarahkan pengguna ke `/karyawan/kalender` (W1). | [x] Lulus |
| **TC-AUTH-02** | Login berhasil sebagai Direktur | Masukkan `hanif@pas.local` dan `demo123`, lalu klik **Masuk**. | Sistem menyimpan token JWT dan mengarahkan pengguna ke `/direktur/persetujuan` (W8). | [x] Lulus |
| **TC-AUTH-03** | Login gagal dengan password salah | Masukkan `adit@pas.local` dan password salah, lalu klik **Masuk**. | Muncul pesan error merah `"Email atau password tidak sesuai."` dan akses ditolak. | [ ] Perlu Cek |
| **TC-AUTH-04** | Pembatasan akses rute lintas peran | Login sebagai Karyawan, lalu akses URL `/direktur/persetujuan` secara manual di browser. | Sistem otomatis mengalihkan kembali ke `/karyawan/kalender` (W1). | [ ] Perlu Cek |

---

## 3. Skenario Pengujian Layar W2 (Ajukan Jadwal Kerja)

| ID | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
| :--- | :--- | :--- | :--- | :--- |
| **TC-W2-01** | Simpan jadwal sebagai Draft | Isi nama pekerjaan, klien/lokasi, kategori, dan jam rencana valid, lalu klik **Simpan Draft**. | Jadwal tersimpan dengan status `draft` dan muncul di panel **Perlu Tindakan** pada W1. | [ ] Perlu Cek |
| **TC-W2-02** | Kirim pengajuan jadwal ke Direktur | Isi form W2 dengan data valid, pilih rekan kerja opsional, lalu klik **Kirim untuk Approval**. | Jadwal tersimpan dengan status `pending` dan muncul di daftar **Menunggu Persetujuan Direktur** pada W1 serta antrean W8. | [x] Lulus |
| **TC-W2-03** | Validasi jam selesai lebih awal dari jam mulai | Isi waktu selesai rencana lebih kecil atau sama dengan waktu mulai, lalu kirim. | Sistem menolak pengajuan dengan pesan `"Waktu selesai rencana harus lebih akhir dari waktu mulai."` | [x] Lulus (Unit Test) |
| **TC-W2-04** | Deteksi bentrok jadwal (AC-6) | Pilih rentang tanggal dan jam yang beririsan dengan jadwal `approved` atau `pending` milik karyawan yang sama. | Muncul kotak peringatan kuning berisi rincian jadwal yang bentrok sebelum form dikirim. | [ ] Perlu Cek |

---

## 4. Skenario Pengujian Layar W8 & W11 (Direktur) serta W1 (Revisi Karyawan)

| ID | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
| :--- | :--- | :--- | :--- | :--- |
| **TC-W8-01** | Direktur menolak pengajuan tanpa alasan | Login sebagai Direktur, buka W8, klik **Tolak**, lalu biarkan kolom alasan kosong. | Tombol **Konfirmasi Tolak** tidak aktif dan API menolak request kosong dengan status `400`. | [x] Lulus |
| **TC-W8-02** | Direktur menolak pengajuan dengan alasan (AC-1) | Isi alasan penolakan pada modal W8, lalu klik **Konfirmasi Tolak**. | Jadwal hilang dari antrean W8, berubah menjadi `rejected`, dan tampil di panel **Perlu Tindakan** pada W1 karyawan lengkap dengan catatan Direktur. | [x] Lulus |
| **TC-W1-01** | Karyawan merevisi dan mengirim ulang jadwal ditolak (AC-1) | Login sebagai Karyawan, buka W1, klik **Revisi Jadwal** pada kartu ditolak, ubah detail, lalu klik **Simpan & Kirim Ulang**. | Catatan penolakan dibersihkan dan status jadwal kembali menjadi `pending` di antrean W8 Direktur. | [x] Lulus |
| **TC-W8-03** | Direktur menyetujui pengajuan jadwal (AC-1) | Login sebagai Direktur, buka W8, lalu klik **Setujui Jadwal** pada item `pending`. | Status jadwal berubah menjadi `approved`, tampil di **Kalender Tim (W11)** Direktur dan **Kalender Kerja (W1)** Karyawan. | [x] Lulus |
| **TC-W11-01** | Filter kalender tim per anggota | Buka layar **Kalender Tim (W11)** sebagai Direktur, lalu pilih nama karyawan tertentu pada dropdown filter. | Daftar kartu jadwal hanya menampilkan agenda kerja berstatus `approved` milik karyawan yang dipilih. | [ ] Perlu Cek |

---

## 5. Bukti Unit Test Backend (Vitest)

- Perintah eksekusi: `npm run test:coverage` pada folder `backend/`
- Hasil pengujian fungsi murni `hasTimeOverlap()` dan `validateSchedulePayload()`: **5 passed (5 tests)**
