-- 1. Tabel Profil Pengguna (Fase 1)
-- TODO: Konfirmasi aturan kantor terkait mekanisme pembuatan akun & kebijakan password
create table if not exists profiles (
  id uuid default gen_random_uuid() primary key,
  email text unique not null,
  password_hash text not null,
  full_name text not null,
  role text check (role in ('karyawan', 'direktur')) not null,
  jabatan text,
  bank_name text,
  bank_account_number text,
  bank_account_holder text,
  created_at timestamptz default now()
);

-- 2. Tabel Pengajuan Jadwal Kerja (Fase 2: W1, W2, W8, W11)
create table if not exists work_schedules (
  id uuid default gen_random_uuid() primary key,
  created_by uuid references profiles(id) on delete restrict not null,
  title text not null,
  client_location text not null,
  category text not null,
  planned_start timestamptz not null,
  planned_end timestamptz not null,
  description text,
  status text check (status in ('draft', 'pending', 'approved', 'rejected', 'completed')) default 'draft' not null,
  rejection_note text,
  actual_start timestamptz,
  actual_end timestamptz,
  actual_change_reason text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 3. Tabel Rekan Kerja pada Jadwal (W2)
create table if not exists schedule_participants (
  schedule_id uuid references work_schedules(id) on delete cascade,
  profile_id uuid references profiles(id) on delete cascade,
  primary key (schedule_id, profile_id)
);

-- Akun Simulasi Awal Fase 1 & Fase 2
insert into profiles (email, password_hash, full_name, role, jabatan)
values
  ('hanif@pas.local', 'demo123', 'Mas Hanif', 'direktur', 'Direktur'),
  ('adit@pas.local', 'demo123', 'Mas Adit', 'karyawan', 'Teknisi Lapangan')
on conflict (email) do nothing;
