import { supabase } from "../config/supabase";
import type { CreateReportInput, ReportResultStatus, UserRole } from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_RESULTS: ReportResultStatus[] = [
  "tuntas",
  "sebagian",
  "perlu_kunjungan_ulang",
];

export function validateReportPayload(input: Partial<CreateReportInput>): string | null {
  if (!input.schedule_id || !UUID_REGEX.test(input.schedule_id)) {
    return "Jadwal kerja yang dilaporkan wajib dipilih.";
  }

  if (!input.summary?.trim() || input.summary.trim().length < 10) {
    return "Ringkasan hasil pekerjaan wajib diisi minimal 10 karakter.";
  }

  if (input.result_status && !ALLOWED_RESULTS.includes(input.result_status)) {
    return "Status hasil pekerjaan tidak valid.";
  }

  const photoList = Array.isArray(input.photo_paths)
    ? input.photo_paths.filter((p) => typeof p === "string" && p.trim().length > 0)
    : [];

  if (input.submit_now !== false && photoList.length < 1) {
    return "Minimal 1 foto dokumentasi wajib diunggah sebelum mengirim Work Report.";
  }

  return null;
}

export async function listReports(userId: string, role: UserRole) {
  let query = supabase
    .from("work_reports")
    .select(
      `
      *,
      schedule:work_schedules(
        id,
        title,
        client_location,
        category,
        planned_start,
        planned_end,
        actual_start,
        actual_end,
        actual_change_reason,
        status
      ),
      submitter:profiles!work_reports_submitted_by_fkey(id, full_name, jabatan)
    `
    )
    .order("updated_at", { ascending: false });

  if (role === "karyawan") {
    query = query.eq("submitted_by", userId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

// TODO: Konfirmasi aturan kantor terkait jumlah maksimal Work Report pada jadwal tim
export async function saveOrSubmitWorkReport(userId: string, input: CreateReportInput) {
  const { data: schedule, error: scheduleError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, actual_start, actual_end, actual_change_reason")
    .eq("id", input.schedule_id)
    .maybeSingle();

  if (scheduleError) throw new Error(scheduleError.message);
  if (!schedule) {
    return { error: "Jadwal kerja tidak ditemukan.", code: 404 };
  }

  let isAuthorized = schedule.created_by === userId;
  if (!isAuthorized) {
    const { data: participant } = await supabase
      .from("schedule_participants")
      .select("profile_id")
      .eq("schedule_id", input.schedule_id)
      .eq("profile_id", userId)
      .maybeSingle();
    isAuthorized = Boolean(participant);
  }

  if (!isAuthorized) {
    return { error: "Anda tidak terdaftar pada jadwal kerja ini.", code: 403 };
  }

  if (schedule.status !== "completed" || !schedule.actual_start || !schedule.actual_end) {
    return {
      error: "Tandai pekerjaan selesai dan isi jam aktual (W4) terlebih dahulu sebelum mengisi Work Report.",
      code: 400,
    };
  }

  const nextStatus = input.submit_now === false ? "draft" : "submitted";
  const photoPaths = Array.isArray(input.photo_paths)
    ? input.photo_paths.filter((p) => typeof p === "string" && p.trim().length > 0)
    : [];

  const { data: existing } = await supabase
    .from("work_reports")
    .select("id, status")
    .eq("schedule_id", input.schedule_id)
    .maybeSingle();

  if (existing && existing.status !== "draft") {
    return { error: "Work Report untuk jadwal ini sudah terkirim dan tidak dapat diubah.", code: 409 };
  }

  const payload = {
    schedule_id: input.schedule_id,
    submitted_by: userId,
    summary: input.summary.trim(),
    result_status: input.result_status || "tuntas",
    technical_notes: input.technical_notes?.trim() || null,
    issues_found: input.issues_found?.trim() || null,
    photo_paths: photoPaths,
    document_path: input.document_path?.trim() || null,
    actual_start: schedule.actual_start,
    actual_end: schedule.actual_end,
    actual_change_reason: schedule.actual_change_reason || null,
    status: nextStatus,
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    const { data: updated, error: updateError } = await supabase
      .from("work_reports")
      .update(payload)
      .eq("id", existing.id)
      .select()
      .single();

    if (updateError || !updated) {
      throw new Error(updateError?.message || "Gagal memperbarui draft Work Report.");
    }
    return { data: updated };
  }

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