# Desain Refactor UI: Dashboard Manajemen PT Putra Artha Solusindo (Tema Putih & Oranye)

**Tanggal:** 2026-12-08  
**Ruang Lingkup:** UI-Only Refactor di `frontend/src/` (12 halaman aktif + shell + token CSS + 3 helper UI ringan)  
**Mode Antislop:** `DURING` (terapkan aturan antislop sejak desain hingga verifikasi akhir)

---

## 1. Tujuan & Alasan (Intent & Why)
Menerapkan struktur tata letak, hierarki informasi, dan alur visual dari dokumen mockup (`Dashboard Manajemen - Desain per halaman.pdf`) ke aplikasi frontend yang sudah berjalan di produksi, **dengan konversi penuh dari tema gelap menjadi tema putih bersih beraksen oranye (`#F97316`)** agar nyaman dibaca dalam penggunaan harian kantor dan lapangan.

## 2. Batasan Keras (Zero Regression)
1. **Dilarang menyentuh `backend/`** dalam bentuk apa pun.
2. **Dilarang mengubah kontrak API, payload, response handling, atau logika bisnis** di:
   - `frontend/src/lib/api.ts`
   - `frontend/src/lib/storage.ts`
   - `frontend/src/lib/format.ts`
   - `frontend/src/lib/date.ts`
   - `frontend/src/lib/supabase.ts`
   - `frontend/src/types/api.ts`
   - `frontend/src/types/database.ts`
3. **Nol penghapusan tombol atau fitur eksisting:** seluruh form, filter, tombol aksi, unduh CSV, signed URL dokumen/foto/bukti transfer, revisi klaim, draft, ubah sandi, dan rekening tetap utuh dan berfungsi.
4. **Fitur Cuti (Hal. 3 mockup) tetap nonaktif:** jangan tampilkan menu, tab, kartu KPI, legend, atau badge Cuti di halaman Karyawan maupun Direktur.
5. **Nol data dummy & nol tombol mati:** seluruh data berasal dari API/state yang ada.
6. **Aset visual:** gunakan `/logoindustri.jpg` untuk logo perusahaan dan avatar lingkaran inisial oranye (`UserAvatar`) untuk pengguna. Tidak ada maskot atau gambar buatan baru.
7. **Tipografi & Copywriting:** dilarang memakai karakter em dash (`—`) di teks UI; gunakan tanda hubung (`-`), titik tengah (`·`), atau koma. Tidak ada emoji dekoratif.

---

## 3. Arah Desain & Token Tema Putih (Antislop Direction)

**Dials Antislop:** `ENERGY 2 (Balanced)` · `RHYTHM 2 (Structured variety per screen job)` · `MOTION 1 (Calm: hover/focus/modal transitions only, menghormati prefers-reduced-motion)`

### Palet Warna (Light Warm White & Vibrant Orange - Lolos WCAG AA >= 4.5:1)
- **Canvas Background:** `#FAF8F6` (putih hangat sangat lembut, mengurangi silau putih murni)
- **Sidebar & Card Surface:** `#FFFFFF` dengan border `1px solid #E7E0D8`
- **Subtle / Table Header / Elevated Input Surface:** `#F5F1EC` (atau input `#FFFFFF` dengan border `#D6CCC2` dan focus ring `#F97316`)
- **Primary Accent (CTA, Active Nav, Active Date, Avatar):** `#EA580C` untuk teks/tombol dengan teks putih (kontras ~4.6:1 pada teks putih tebal/normal; atau `#C2410C` saat hover agar kontras > 6:1) dan `#F97316` untuk highlight permukaan/border/ikon dengan teks gelap `#1C1917` atau putih ukuran besar/tebal.
  - *Catatan kontras WCAG AA:* `#FFFFFF` di atas `#EA580C` (orange-600) memiliki kontras lebih aman (>= 4.5:1 untuk teks tombol `font-semibold`), sedangkan `#F97316` dipakai untuk aksen visual, dot status, border aktif, dan bar progres.
- **Text Hierarchy:**
  - Primer: `#1C1917` (stone-900, kontras > 15:1 di atas putih)
  - Sekunder: `#57534E` (stone-600, kontras > 7:1 di atas putih)
  - Muted: `#78716C` (stone-500, kontras >= 4.6:1 di atas putih)
- **Semantic Status Pills (terang, rapi, tanpa glow):**
  - Disetujui / Selesai / Claimed: latar `#ECFDF5`, teks `#047857`, border `#A7F3D0`
  - Menunggu / Pending: latar `#FFFBEB`, teks `#B45309`, border `#FDE68A`
  - Ditolak / Rejected: latar `#FEF2F2`, teks `#B91C1C`, border `#FECACA`
  - Event Jadwal di Kalender (Approved/Completed): latar `#FFF7ED`, border kiri `3px solid #EA580C`, teks `#9A3412`
  - Event Jadwal Pending di Kalender: latar `#FEFCE8`, border kiri `3px solid #CA8A04`, teks `#854D0E`

### Aksesibilitas & Interaksi
- Base CSS di `frontend/src/index.css` memastikan semua `button:not(:disabled)`, `a[href]`, `select:not(:disabled)`, `input[type="checkbox"]:not(:disabled)`, dan `label[for]` memiliki `cursor: pointer`, serta `:disabled` memiliki `cursor: not-allowed`.
- Focus ring terlihat jelas (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600`).
- Semua modal memakai `AppModal` yang menutup dengan tombol `Escape`, klik backdrop, dan tombol Batal/X, serta menjaga fokus dan `aria-modal="true"`.
- Responsif penuh pada desktop (`1440px`, `1024px`) dan mobile (`375px` dengan drawer sidebar + backdrop + Escape tanpa horizontal overflow, tap target minimal 44px untuk kontrol utama mobile).

---

## 4. Pendekatan yang Dipilih (Approaches)
- **Pendekatan A (Dipilih):** Token tema & base aksesibilitas terpusat di `frontend/src/index.css` + 3 komponen UI presentasi ringan di `frontend/src/components/ui/` (`UserAvatar.tsx`, `StatusPill.tsx`, `AppModal.tsx`), lalu implementasi paralel via `/swarm` yang dibagi per kelompok halaman tanpa tabrakan file, diikuti verifikasi menyeluruh oleh worker `verifier`.
- **Pendekatan B (Ditolak):** Refactor langsung di tiap file tanpa komponen helper bersama. Ditolak karena rawan inkonsistensi warna status pill, perilaku modal `Escape`, dan avatar antar 12 halaman saat dikerjakan paralel.

---

## 5. Pemetaan UI Per Halaman

### A. Shell, Auth & Helper UI (`shell-auth`)
1. `frontend/src/index.css`: Token warna tema putih-oranye, tipografi bersih, base `cursor-pointer` & focus-visible, dukungan `prefers-reduced-motion`.
2. `frontend/src/components/ui/`:
   - `UserAvatar.tsx`: Lingkaran inisial oranye (`AP`, `HW`) dari `full_name`.
   - `StatusPill.tsx`: Pill status semantik standar (Disetujui/Selesai/Claimed, Menunggu/Pending, Ditolak/Rejected, Draft, Jenis Jadwal/Klaim).
   - `AppModal.tsx`: Modal/drawer aksesibel dengan `Escape`, klik luar, dan tombol tutup.
3. `frontend/src/App.tsx`:
   - Sidebar putih (`#FFFFFF`, border `#E7E0D8`), header logo `/logoindustri.jpg` + `Dashboard Manajemen` + sublabel `PT Putra Artha Solusindo`.
   - **Menu Karyawan (4 item ringkas):** `Kalender` (`/karyawan/kalender`), `Pengajuan` (`/karyawan/ajukan-jadwal`), `Work report` (`/karyawan/laporan-kerja`), `Klaim` (`/karyawan/klaim-saya`, juga aktif saat di `/karyawan/ajukan-klaim`).
   - **Menu Direktur (5 item):** `Persetujuan` (`/direktur/persetujuan`), `Kalender tim` (`/direktur/kalender-tim`), `Klaim & transfer` (`/direktur/klaim`), `Work report tim` (`/direktur/laporan-tim`), `Rekap` (`/direktur/ringkasan`).
   - **Bawah sidebar:** Kartu profil user login (`UserAvatar` + nama lengkap + peran). Untuk Karyawan, kartu ini adalah tautan aktif ke `/karyawan/profil` dengan keterangan `Profil & Rekening`. Tombol `Keluar` rapi di bawah/sampingnya.
   - Mobile drawer dengan tombol menu, backdrop, dan tutup `Escape`.
4. `frontend/src/pages/LoginPage.tsx`: Kartu login tema putih hangat + aksen oranye, logo `/logoindustri.jpg`, seluruh logika `POST /api/auth/login` utuh.
5. `frontend/src/pages/karyawan/ProfilKaryawanPage.tsx`: Tema putih-oranye, seluruh form profil, rekening, dan ubah sandi (`PATCH /api/auth/profile`) utuh.

### B. Halaman Karyawan Operasional (`karyawan-ops`)
1. `KalenderKaryawanPage.tsx` (Mockup Hal. 1): 2 kolom. Kiri = kalender mingguan (08:00-17:00, Sen-Min, GMT+7, navigasi pekan, blok event oranye/hangat); Kanan = Mini kalender bulan berjalan, daftar `Acara hari ini`, dan ringkasan `Rincian waktu · Minggu ini` dari kategori API. Klik event `approved` membuka **Modal Tandai Pekerjaan Selesai** (`PATCH /api/schedules/:id/complete`) atau navigasi cepat ke Work Report.
2. `AjukanJadwalPage.tsx` (Mockup Hal. 2): 2 kolom. Kiri = form pengajuan jadwal (semua field & tombol `Draft`, `Batal`, `Kirim untuk ajukan` utuh); Kanan = Panel `Alur persetujuan` 3 tahap, mini kalender pribadi, daftar `Agenda [tanggal terpilih]`, dan kartu indikator cek bentrok (`GET /api/schedules/check-conflict`).
3. `LaporanKerjaPage.tsx` (Mockup Hal. 4 & 5): Modal Tandai Pekerjaan Selesai (input tanggal/jam aktual, banner peringatan otomatis selisih jam & menit bila melewati rencana, alasan perubahan, `Batal`, `Simpan & isi work report`) + Form Work Report 2 kolom (Kiri: Ringkasan, pill toggle Hasil `Tuntas`/`Sebagian`/`Perlu kunjungan ulang`, Kendala, `Simpan draft`, `Kirim work report`; Kanan: Grid Foto dokumentasi privat `receipts-and-reports` + tombol lihat via `openPrivateAttachment` dan kartu Berita acara).

### C. Halaman Karyawan Klaim (`karyawan-klaim`)
1. `KlaimSayaPage.tsx` (Mockup Hal. 6): Header ringkasan jumlah klaim & total nominal + tombol oranye `+ Ajukan klaim` ke `/karyawan/ajukan-klaim`. Split view master-detail: Kiri = daftar/tabel klaim + filter status; Kanan = panel detail klaim (`KLM-`, nominal, daftar item biaya, lini masa vertikal `Riwayat`, tombol `Revisi` jika ditolak, tombol `Lihat bukti transfer` jika `claimed`).
2. `AjukanKlaimPage.tsx` (Mockup Hal. 7): 2 kolom. Kiri = pemilih jadwal terkait + daftar `Item biaya` (Kategori, Keterangan, Tanggal, Unggah Bukti privat, Nominal) + `+ Tambah item biaya`; Kanan = kartu ringkasan sticky `TOTAL KLAIM`, jumlah item & bukti terunggah, tombol `Ajukan klaim` (`POST /api/claims` / `PUT /api/claims/:id` mode revisi) dan `Simpan draft` jika ada.

### D. Halaman Direktur (`direktur-pages`)
1. `PersetujuanPage.tsx` (Mockup Hal. 8 & 9): 3 kartu KPI (`MENUNGGU PERSETUJUAN`, `DISETUJUI, BELUM TRANSFER`, `KLAIM SELESAI BULAN INI`) dari `GET /api/schedules` & `GET /api/claims` (tanpa Cuti). Daftar pengajuan terpadu (`JADWAL` / `KLAIM`) dengan aksi cepat (`Detail` membuka modal/drawer rincian Hal. 9, `Tolak`, `Setujui`, `Tinjau`, `Transfer`).
2. `KlaimTimPage.tsx` (Mockup Hal. 10 & 11): Split view Tinjau Klaim (Kiri: daftar item dengan checkbox per item, catatan untuk karyawan, ringkasan `DISETUJUI X DARI Y ITEM` + total dinamis, `Tolak`, `Setujui klaim`; Kanan: panel `Bukti · [Nama Item]` via signed URL) + Modal Konfirmasi Transfer (`REKENING TUJUAN` dari `bank_snapshot`, `NOMINAL`, tanggal/jam transfer, unggah `Bukti transfer` ke `transfer-proofs`, `Batal`, `Tandai sudah ditransfer`).
3. `KalenderTimPage.tsx` (Mockup Hal. 12): Matriks timeline horizontal 2 pekan (14 hari, hari ini disorot pill oranye), baris karyawan (`UserAvatar` + nama), bar jadwal sesuai rentang tanggal (`approved`/`completed` oranye, `pending` kuning), legend hanya `Jadwal disetujui` & `Menunggu` (tanpa Cuti).
4. `LaporanTimPage.tsx` & `RingkasanDirekturPage.tsx`: Selaraskan ke tema putih-oranye, pertahankan tombol `Unduh Rekap Klaim (CSV)` dan `Lihat Foto Dokumentasi` (signed URL privat) serta seluruh filter/data eksisting.

---

## 6. Kriteria Verifikasi Sebelum Selesai
1. `cd frontend && npm run build` lulus (`tsc -b && vite build`) dengan 0 error.
2. `git status --short` memastikan **0 perubahan** di `backend/`, `frontend/src/lib/`, dan `frontend/src/types/`.
3. Seluruh 12 halaman memiliki `loading state`, `empty state`, dan `error state` yang jelas pada tema putih.
4. Tidak ada fitur Cuti yang tampil, tidak ada em dash (`—`) di teks UI, dan seluruh tombol/kontrol eksisting tetap bekerja.
