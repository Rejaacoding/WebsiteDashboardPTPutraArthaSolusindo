import { supabase } from "../config/supabase";
import type { CreateReportInput, UserRole } from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateReportPayload(input: Partial<CreateReportInput>): string | null {
  if (!input.schedule_id || !UUID_REGEX.test(input.schedule_id)) {
    return "Jadwal kerja yang dilaporkan wajib dipilih.";
  }
  if (!input.summary?.trim() || input.summary.trim().length < 10) {
    return "Ringkasan hasil pekerjaan wajib diisi minimal 10 karakter.";
  }
  if (!input.actual_start || !input.actual_end) {
    return "Waktu mulai dan selesai aktual wajib diisi.";
  }

  const start = new Date(input.actual_start).getTime();
  const end = new Date(input.actual_end).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return "Format waktu aktual tidak valid.";
  }
  if (end <= start) {
    return "Waktu selesai aktual harus lebih akhir dari waktu mulai aktual.";
  }

  if (input.evidence_url?.trim()) {
    try {
      const parsed = new URL(input.evidence_url.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return "Tautan dokumentasi harus menggunakan protokol http atau https.";
      }
    } catch {
      return "Format tautan dokumentasi tidak valid.";
    }
  }

  return null;
}

export async function listReports(userId: string, role: UserRole) {
  let query = supabase
    .from("work_reports")
    .select(
      `
      *,
      schedule:work_schedules(id, title, client_location, category, planned_start, planned_end, status),
      submitter:profiles!work_reports_submitted_by_fkey(id, full_name, jabatan)
    `
    )
    .order("created_at", { ascending: false });

  if (role === "karyawan") {
    query = query.eq("submitted_by", userId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function createWorkReport(userId: string, input: CreateReportInput) {
  const { data: schedule, error: scheduleError } = await supabase
    .from("work_schedules")
    .select("id, created_by, planned_start, planned_end, status")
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

  if (schedule.status !== "approved") {
    return {
      error: "Laporan kerja hanya dapat dikirim untuk jadwal yang sudah disetujui (approved).",
      code: 400,
    };
  }

  const plannedStartMs = new Date(schedule.planned_start).getTime();
  const plannedEndMs = new Date(schedule.planned_end).getTime();
  const actualStartMs = new Date(input.actual_start).getTime();
  const actualEndMs = new Date(input.actual_end).getTime();

  const timeChanged =
    Math.abs(plannedStartMs - actualStartMs) > 60_000 ||
    Math.abs(plannedEndMs - actualEndMs) > 60_000;

  if (timeChanged && !input.actual_change_reason?.trim()) {
    return {
      error: "Alasan perubahan jam wajib diisi karena waktu aktual berbeda dari rencana jadwal.",
      code: 400,
    };
  }

  const { data: existingReport } = await supabase
    .from("work_reports")
    .select("id")
    .eq("schedule_id", input.schedule_id)
    .maybeSingle();

  if (existingReport) {
    return { error: "Laporan kerja untuk jadwal ini sudah pernah dikirim.", code: 409 };
  }

  const { data: createdReport, error: insertError } = await supabase
    .from("work_reports")
    .insert({
      schedule_id: input.schedule_id,
      submitted_by: userId,
      summary: input.summary.trim(),
      technical_notes: input.technical_notes?.trim() || null,
      issues_found: input.issues_found?.trim() || null,
      evidence_url: input.evidence_url?.trim() || null,
      actual_start: input.actual_start,
      actual_end: input.actual_end,
      actual_change_reason: input.actual_change_reason?.trim() || null,
      status: "submitted",
    })
    .select()
    .single();

  if (insertError || !createdReport) {
    throw new Error(insertError?.message || "Gagal menyimpan laporan kerja.");
  }

  await supabase
    .from("work_schedules")
    .update({
      status: "completed",
      actual_start: input.actual_start,
      actual_end: input.actual_end,
      actual_change_reason: input.actual_change_reason?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.schedule_id);

  return { data: createdReport };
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