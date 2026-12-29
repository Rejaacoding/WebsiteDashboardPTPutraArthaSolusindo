-- =============================================================================
-- PT Putra Artha Solusindo - SQL Persiapan Hardening, Normalisasi Email, & Indeks
-- PERINGATAN: JANGAN jalankan otomatis ke produksi tanpa izin eksplisit.
-- Jalankan per bagian di Supabase SQL Editor (Staging terlebih dahulu, lalu Produksi).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- BAGIAN 1: Audit Read-Only Permukaan `anon` Tersisa (Langkah 0)
-- -----------------------------------------------------------------------------

-- 1a. Cek apakah ada bucket storage yang berstatus public = true
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY name;

-- 1b. Cek semua view di schema public (default Postgres view berjalan sebagai owner/definer
--     kecuali security_invoker = true; pastikan tidak ada view yang bisa dibaca anon)
SELECT n.nspname AS schema_name,
       c.relname AS view_name,
       c.reloptions
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm');

-- 1c. Cek function SECURITY DEFINER di schema public beserta hak EXECUTE role anon/PUBLIC
SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS args,
       p.prosecdef AS is_security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = true
ORDER BY p.proname;

-- 1d. Cek tabel apa saja yang terpublikasi di supabase_realtime
SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY schemaname, tablename;

-- 1e. Cabut hak EXECUTE function SECURITY DEFINER cleanup_qa_verify_records() dari PUBLIC/anon/authenticated
--     Dipakai oleh backend/scripts/verify-e2e.cjs:427 menggunakan SUPABASE_SERVICE_ROLE_KEY.
REVOKE ALL ON FUNCTION public.cleanup_qa_verify_records() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_qa_verify_records() TO service_role;

-- Verifikasi hak eksekusi pasca-REVOKE (harus anon_exec = false, auth_exec = false, service_exec = true):
SELECT
  has_function_privilege('anon', 'public.cleanup_qa_verify_records()', 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', 'public.cleanup_qa_verify_records()', 'EXECUTE') AS auth_exec,
  has_function_privilege('service_role', 'public.cleanup_qa_verify_records()', 'EXECUTE') AS service_exec;

-- Opsi alternatif jika skrip QA verify-e2e.cjs tidak lagi memakai RPC ini di masa depan:
-- DROP FUNCTION IF EXISTS public.cleanup_qa_verify_records();

-- -----------------------------------------------------------------------------
-- BAGIAN 2: Normalisasi Email ke Huruf Kecil (WAJIB sebelum deploy .eq('email'))
-- -----------------------------------------------------------------------------

-- Cek dulu apakah ada email yang mengandung huruf besar atau spasi berlebih:
SELECT id, email, LOWER(TRIM(email)) AS normalized_email
FROM public.profiles
WHERE email <> LOWER(TRIM(email));

-- Jalankan UPDATE berikut hanya setelah memastikan tidak ada konflik duplikat:
-- UPDATE public.profiles
-- SET email = LOWER(TRIM(email))
-- WHERE email <> LOWER(TRIM(email));

-- -----------------------------------------------------------------------------
-- BAGIAN 3: Indeks Performa Query Operasional (Siap Pakai, Tidak Mengubah Data)
-- Catatan: Jalankan di luar blok transaksi jika memakai CONCURRENTLY.
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_profiles_email_lower
  ON public.profiles (email);

CREATE INDEX IF NOT EXISTS idx_work_schedules_active_planned
  ON public.work_schedules (is_deleted, status, planned_start);

CREATE INDEX IF NOT EXISTS idx_work_schedules_creator_active
  ON public.work_schedules (created_by, is_deleted, planned_start);

CREATE INDEX IF NOT EXISTS idx_schedule_participants_profile
  ON public.schedule_participants (profile_id, schedule_id);

CREATE INDEX IF NOT EXISTS idx_work_reports_schedule_status
  ON public.work_reports (schedule_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_claims_recipient_status
  ON public.claims (recipient_profile_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_claims_schedule_status
  ON public.claims (schedule_id, status);

CREATE INDEX IF NOT EXISTS idx_claims_group_status
  ON public.claims (claim_group_id, status);

CREATE INDEX IF NOT EXISTS idx_claim_items_receipt_hash
  ON public.claim_items (receipt_hash)
  WHERE receipt_hash IS NOT NULL;
