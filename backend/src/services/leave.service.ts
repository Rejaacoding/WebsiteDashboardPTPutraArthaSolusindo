import { supabase } from "../config/supabase";
import type { UserRole } from "../types";

export interface CreateLeaveInput {
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
}

const ALLOWED_LEAVE_TYPES = [
  "Cuti Tahunan",
  "Sakit",
  "Izin Keperluan Mendesak",
];

export function validateLeavePayload(input: Partial<CreateLeaveInput>): string | null {
  if (!input.leave_type || !ALLOWED_LEAVE_TYPES.includes(input.leave_type)) {
    return `Jenis cuti harus salah satu dari: ${ALLOWED_LEAVE_TYPES.join(", ")}.`;
  }

  if (!input.start_date || !input.end_date) {
    return "Tanggal mulai dan tanggal selesai cuti wajib diisi.";
  }

  const startMs = new Date(`${input.start_date}T00:00:00`).getTime();
  const endMs = new Date(`${input.end_date}T23:59:59`).getTime();

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return "Format tanggal cuti tidak valid.";
  }

  if (endMs < startMs) {
    return "Tanggal selesai cuti tidak boleh lebih awal dari tanggal mulai.";
  }

  if (!input.reason?.trim() || input.reason.trim().length < 5) {
    return "Alasan pengajuan cuti wajib diisi minimal 5 karakter.";
  }

  return null;
}

export async function listLeaves(userId: string, role: UserRole, statusFilter?: string) {
  let query = supabase
    .from("leave_requests")
    .select(
      `
      *,
      submitter:profiles!leave_requests_submitted_by_fkey(id, full_name, jabatan)
    `
    )
    .order("created_at", { ascending: false });

  if (role === "karyawan") {
    query = query.eq("submitted_by", userId);
  }

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function createLeaveRequest(userId: string, input: CreateLeaveInput) {
  const rangeStartIso = `${input.start_date}T00:00:00+07:00`;
  const rangeEndIso = `${input.end_date}T23:59:59+07:00`;

  // Cek apakah karyawan memiliki jadwal kerja aktif (approved/pending) pada rentang tanggal cuti
  const { data: conflictingSchedules, error: schedError } = await supabase
    .from("work_schedules")
    .select("id, title, client_location, planned_start, planned_end, status")
    .eq("created_by", userId)
    .in("status", ["approved", "pending"])
    .lte("planned_start", rangeEndIso)
    .gte("planned_end", rangeStartIso);

  if (schedError) throw new Error(schedError.message);

  if (conflictingSchedules && conflictingSchedules.length > 0) {
    const conflictTitle = conflictingSchedules[0].title;
    return {
      error: `Pengajuan cuti bentrok dengan jadwal kerja "${conflictTitle}" (${conflictingSchedules[0].status}). Selesaikan atau batalkan jadwal terlebih dahulu.`,
      code: 409,
    };
  }

  // Cek apakah sudah ada pengajuan cuti pending/approved pada rentang tanggal yang beririsan
  const { data: existingLeaves, error: leaveCheckError } = await supabase
    .from("leave_requests")
    .select("id, start_date, end_date, status")
    .eq("submitted_by", userId)
    .in("status", ["pending", "approved"])
    .lte("start_date", input.end_date)
    .gte("end_date", input.start_date);

  if (leaveCheckError) throw new Error(leaveCheckError.message);

  if (existingLeaves && existingLeaves.length > 0) {
    return {
      error: "Anda sudah memiliki pengajuan cuti aktif pada rentang tanggal tersebut.",
      code: 409,
    };
  }

  const { data: created, error } = await supabase
    .from("leave_requests")
    .insert({
      submitted_by: userId,
      leave_type: input.leave_type,
      start_date: input.start_date,
      end_date: input.end_date,
      reason: input.reason.trim(),
      status: "pending",
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(error?.message || "Gagal menyimpan pengajuan cuti.");
  }

  return { data: created };
}

export async function reviewLeaveRequest(
  leaveId: string,
  directorId: string,
  decision: "approved" | "rejected",
  rejectionNote?: string
) {
  if (decision === "rejected" && !rejectionNote?.trim()) {
    return { error: "Alasan penolakan wajib diisi saat menolak cuti.", code: 400 };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("leave_requests")
    .select("id, status")
    .eq("id", leaveId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Pengajuan cuti tidak ditemukan.", code: 404 };
  }

  if (existing.status !== "pending") {
    return { error: "Hanya pengajuan cuti berstatus pending yang dapat diproses.", code: 400 };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("leave_requests")
    .update({
      status: decision,
      rejection_note: decision === "rejected" ? rejectionNote!.trim() : null,
      reviewed_by: directorId,
      reviewed_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", leaveId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal memperbarui status pengajuan cuti.");
  }

  return { data: updated };
}