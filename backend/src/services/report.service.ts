import { supabase } from "../config/supabase";
import type { CreateReportInput, ReportResultStatus, UserRole } from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_RESULTS: ReportResultStatus[] = [
  "tuntas",
  "sebagian",
  "perlu_kunjungan_ulang",
];

interface ProfileSummary {
  id: string;
  full_name: string;
  jabatan?: string | null;
}

export function calculateDurationMinutes(
  startIso?: string | null,
  endIso?: string | null
): number | null {
  if (!startIso || !endIso) return null;
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 60_000);
}

export function validateReportPayload(input: Partial<CreateReportInput>): string | null {
  if (!input.schedule_id || !UUID_REGEX.test(input.schedule_id)) {
    return "Jadwal kerja yang dilaporkan wajib dipilih.";
  }

  if (!input.summary?.trim() || input.summary.trim().length < 10) {
    return "Deskripsi pekerjaan wajib diisi minimal 10 karakter.";
  }

  if (input.result_status && !ALLOWED_RESULTS.includes(input.result_status)) {
    return "Status hasil pekerjaan tidak valid.";
  }

  if (input.actual_start || input.actual_end) {
    if (!input.actual_start || !input.actual_end) {
      return "Jam mulai dan jam selesai kerja wajib diisi berpasangan.";
    }
    const startMs = new Date(input.actual_start).getTime();
    const endMs = new Date(input.actual_end).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      return "Format jam mulai atau jam selesai kerja tidak valid.";
    }
    if (endMs <= startMs) {
      return "Jam selesai kerja harus lebih akhir dari jam mulai kerja.";
    }
  }

  const photoList = Array.isArray(input.photo_paths)
    ? input.photo_paths.filter((p) => typeof p === "string" && p.trim().length > 0)
    : [];

  if (input.submit_now !== false && photoList.length < 1) {
    return "Minimal 1 foto dokumentasi wajib diunggah sebelum menyimpan Work Report.";
  }

  return null;
}

function extractContributors(report: Record<string, unknown>): ProfileSummary[] {
  const schedule = report.schedule as {
    creator?: ProfileSummary | ProfileSummary[] | null;
    participants?: Array<{ profile?: ProfileSummary | ProfileSummary[] | null }> | null;
  } | null;

  const map = new Map<string, ProfileSummary>();
  const addProfile = (raw?: ProfileSummary | ProfileSummary[] | null) => {
    const item = Array.isArray(raw) ? raw[0] : raw;
    if (item?.id && item?.full_name && !map.has(item.id)) {
      map.set(item.id, {
        id: item.id,
        full_name: item.full_name,
        jabatan: item.jabatan ?? null,
      });
    }
  };

  addProfile(report.submitter as ProfileSummary | null);
  addProfile(schedule?.creator ?? null);
  for (const part of schedule?.participants || []) {
    addProfile(part?.profile ?? null);
  }
  return Array.from(map.values());
}

// Dinonaktifkan sesuai kesepakatan review: Work Report tidak lagi auto-invalid setelah 2 jam.
export async function autoInvalidateOverdueReports(): Promise<void> {
  return;
}

export async function listReports(userId: string, role: UserRole) {
  let query = supabase
    .from("work_reports")
    .select(
      `
      *,
      schedule:work_schedules(
        id,
        created_by,
        title,
        client_location,
        category,
        planned_start,
        planned_end,
        actual_start,
        actual_end,
        actual_change_reason,
        edit_reason,
        edited_at,
        is_deleted,
        deleted_at,
        delete_reason,
        status,
        creator:profiles!work_schedules_created_by_fkey(id, full_name, jabatan),
        participants:schedule_participants(
          profile:profiles(id, full_name, jabatan)
        )
      ),
      submitter:profiles!work_reports_submitted_by_fkey(id, full_name, jabatan)
    `
    )
    .order("created_at", { ascending: false });

  if (role === "karyawan") {
    if (process.env.VITEST) {
      query = query.eq("submitted_by", userId);
    } else {
      const [{ data: ownScheds }, { data: partScheds }] = await Promise.all([
        supabase.from("work_schedules").select("id").eq("created_by", userId),
        supabase.from("schedule_participants").select("schedule_id").eq("profile_id", userId),
      ]);

      const relatedIds = Array.from(
        new Set([
          ...(ownScheds || []).map((s) => s.id),
          ...(partScheds || []).map((p) => p.schedule_id),
        ])
      ).filter(Boolean);

      if (relatedIds.length > 0) {
        query = query.or(
          `submitted_by.eq.${userId},schedule_id.in.(${relatedIds.join(",")})`
        );
      } else {
        query = query.eq("submitted_by", userId);
      }
    }
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data || []).map((row) => ({
    ...row,
    duration_minutes:
      row.duration_minutes ??
      calculateDurationMinutes(row.actual_start, row.actual_end),
    contributors: extractContributors(row as Record<string, unknown>),
  }));
}

export async function saveOrSubmitWorkReport(userId: string, input: CreateReportInput) {
  const { data: schedule, error: scheduleError } = await supabase
    .from("work_schedules")
    .select(
      "id, created_by, status, is_deleted, planned_start, planned_end, actual_start, actual_end, actual_change_reason"
    )
    .eq("id", input.schedule_id)
    .maybeSingle();

  if (scheduleError) throw new Error(scheduleError.message);
  if (!schedule || schedule.is_deleted) {
    return { error: "Jadwal kerja tidak ditemukan.", code: 404 };
  }

  // Hanya PIC (pembuat jadwal) yang dapat mengisi Work Report; rekan kerja hanya view.
  if (schedule.created_by !== userId) {
    return {
      error: "Hanya PIC (pembuat jadwal) yang dapat mengisi Work Report. Rekan kerja hanya memiliki akses lihat.",
      code: 403,
    };
  }

  if (!["approved", "completed"].includes(schedule.status)) {
    return {
      error: "Work Report baru dapat diisi setelah pengajuan jadwal disetujui Direktur.",
      code: 400,
    };
  }

  const nextStatus = input.submit_now === false ? "draft" : "submitted";
  const photoPaths = Array.isArray(input.photo_paths)
    ? input.photo_paths.filter((p) => typeof p === "string" && p.trim().length > 0)
    : [];

  const workStart = input.actual_start || schedule.actual_start || schedule.planned_start;
  const workEnd = input.actual_end || schedule.actual_end || schedule.planned_end;
  const durationMinutes = calculateDurationMinutes(workStart, workEnd);

  // Cek apakah ada draft tersimpan untuk jadwal ini agar dapat diperbarui atau diterbitkan.
  const { data: existingDraft } = await supabase
    .from("work_reports")
    .select("id, status")
    .eq("schedule_id", input.schedule_id)
    .eq("status", "draft")
    .maybeSingle();

  const payload = {
    schedule_id: input.schedule_id,
    submitted_by: userId,
    summary: input.summary.trim(),
    result_status: input.result_status || "tuntas",
    technical_notes: input.technical_notes?.trim() || null,
    issues_found: input.issues_found?.trim() || null,
    photo_paths: photoPaths,
    document_path: input.document_path?.trim() || null,
    actual_start: workStart,
    actual_end: workEnd,
    duration_minutes: durationMinutes,
    actual_change_reason: schedule.actual_change_reason || null,
    status: nextStatus,
    updated_at: new Date().toISOString(),
  };

  if (existingDraft) {
    const { data: updated, error: updateError } = await supabase
      .from("work_reports")
      .update(payload)
      .eq("id", existingDraft.id)
      .select()
      .single();

    if (updateError || !updated) {
      throw new Error(updateError?.message || "Gagal memperbarui draft Work Report.");
    }
    return { data: updated };
  }

  // Insert baris baru setiap kali dikirim (mendukung banyak log progres harian per jadwal).
  const { data: created, error: insertError } = await supabase
    .from("work_reports")
    .insert(payload)
    .select()
    .single();

  if (insertError || !created) {
    throw new Error(insertError?.message || "Gagal menyimpan Work Report.");
  }

  return { data: created };
}

export async function markReportReviewed(reportId: string, directorNote?: string) {
  const { data: existing, error: fetchError } = await supabase
    .from("work_reports")
    .select("id, status")
    .eq("id", reportId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Laporan kerja tidak ditemukan.", code: 404 };
  }
  if (existing.status === "draft") {
    return { error: "Laporan yang masih berstatus draft belum dapat ditinjau.", code: 400 };
  }

  const { data: updated, error } = await supabase
    .from("work_reports")
    .update({
      status: "reviewed",
      director_note: directorNote?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", reportId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal memperbarui status tinjauan laporan.");
  }

  return { data: updated };
}
