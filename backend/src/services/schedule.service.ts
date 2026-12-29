import { supabase } from "../config/supabase";
import type {
  CompleteScheduleInput,
  CreateScheduleInput,
  ScheduleStatus,
  UserRole,
} from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function hasTimeOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();

  if ([a1, a2, b1, b2].some((v) => Number.isNaN(v))) {
    return false;
  }

  return a1 < b2 && b1 < a2;
}

export function getStartOfTodayWibMs(nowMs = Date.now()): number {
  const wib = new Date(nowMs + WIB_OFFSET_MS);
  return Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - WIB_OFFSET_MS;
}

export function validateEditReason(reason?: string | null, required = false): string | null {
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (!trimmed) {
    return required ? "Alasan edit jadwal wajib diisi (maksimal 5 kata)." : null;
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length > 5) {
    return "Alasan edit maksimal 5 kata agar ringkas dan terbaca jelas.";
  }
  return null;
}

export function validateSchedulePayload(input: Partial<CreateScheduleInput>): string | null {
  if (!input.title?.trim()) return "Nama pekerjaan wajib diisi.";
  if (!input.client_location?.trim()) return "Nama klien atau lokasi wajib diisi.";
  if (!input.category?.trim()) return "Kategori pekerjaan wajib dipilih.";
  if (!input.description?.trim() || input.description.trim().length < 5) {
    return "Deskripsi pekerjaan wajib diisi minimal 5 karakter.";
  }
  if (!input.planned_start || !input.planned_end) {
    return "Tanggal mulai dan rencana selesai wajib diisi.";
  }

  const start = new Date(input.planned_start).getTime();
  const end = new Date(input.planned_end).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return "Format tanggal mulai atau rencana selesai tidak valid.";
  }
  if (start < getStartOfTodayWibMs()) {
    return "Tanggal mulai jadwal tidak boleh di hari sebelumnya. Pilih hari ini atau tanggal ke depan.";
  }
  if (end <= start) {
    return "Waktu rencana selesai harus lebih akhir dari waktu mulai.";
  }

  if (input.participant_ids !== undefined) {
    if (!Array.isArray(input.participant_ids)) {
      return "Daftar rekan kerja harus berupa array ID.";
    }
    for (const id of input.participant_ids) {
      if (typeof id !== "string" || !UUID_REGEX.test(id)) {
        return "Format ID rekan kerja tidak valid.";
      }
    }
  }

  if (input.edit_reason !== undefined) {
    const reasonErr = validateEditReason(input.edit_reason, false);
    if (reasonErr) return reasonErr;
  }

  return null;
}

export async function checkScheduleConflict(
  userId: string,
  plannedStart: string,
  plannedEnd: string,
  excludeScheduleId?: string,
  partnerIds: string[] = []
) {
  const uniquePartners = Array.from(new Set(partnerIds.filter((id) => id && id !== userId)));

  // Jalur personal (tanpa rekan kerja)
  if (uniquePartners.length === 0) {
    let query = supabase
      .from("work_schedules")
      .select("id, title, client_location, planned_start, planned_end, status, is_deleted")
      .eq("created_by", userId)
      .in("status", ["approved", "pending"]);

    if (excludeScheduleId) {
      query = query.neq("id", excludeScheduleId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const conflicts = (data || [])
      .filter(
        (item) =>
          item.is_deleted !== true &&
          hasTimeOverlap(plannedStart, plannedEnd, item.planned_start, item.planned_end)
      )
      .map((item) => ({
        ...item,
        conflict_user_id: userId,
        conflict_user_name: "Anda",
        conflict_user_email: null as string | null,
        is_partner: false,
      }));

    return {
      has_conflict: conflicts.length > 0,
      conflicts,
    };
  }

  // Jalur tim: cek bentrok untuk pemohon + seluruh rekan kerja (sebagai pembuat maupun peserta)
  const targetUserIds = new Set<string>([userId, ...uniquePartners]);

  let query = supabase
    .from("work_schedules")
    .select(
      `
      id,
      title,
      client_location,
      planned_start,
      planned_end,
      status,
      is_deleted,
      created_by,
      creator:profiles!work_schedules_created_by_fkey(id, full_name, email),
      schedule_participants(
        profile_id,
        profile:profiles(id, full_name, email)
      )
    `
    )
    .in("status", ["approved", "pending"]);

  if (excludeScheduleId) {
    query = query.neq("id", excludeScheduleId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const conflicts: Array<{
    id: string;
    title: string;
    client_location: string;
    planned_start: string;
    planned_end: string;
    status: string;
    conflict_user_id: string;
    conflict_user_name: string;
    conflict_user_email: string | null;
    is_partner: boolean;
  }> = [];

  for (const row of data || []) {
    if (row.is_deleted === true) continue;
    if (!hasTimeOverlap(plannedStart, plannedEnd, row.planned_start, row.planned_end)) {
      continue;
    }

    const involved = new Map<string, { full_name: string; email: string | null }>();
    if (row.created_by && targetUserIds.has(row.created_by)) {
      const creatorObj = Array.isArray(row.creator) ? row.creator[0] : row.creator;
      involved.set(row.created_by, {
        full_name: creatorObj?.full_name || "Karyawan",
        email: creatorObj?.email || null,
      });
    }

    if (Array.isArray(row.schedule_participants)) {
      for (const p of row.schedule_participants as Array<{
        profile_id?: string;
        profile?:
          | { id?: string; full_name?: string; email?: string }
          | Array<{ id?: string; full_name?: string; email?: string }>
          | null;
      }>) {
        if (p?.profile_id && targetUserIds.has(p.profile_id)) {
          const prof = Array.isArray(p.profile) ? p.profile[0] : p.profile;
          involved.set(p.profile_id, {
            full_name: prof?.full_name || "Rekan Kerja",
            email: prof?.email || null,
          });
        }
      }
    }

    for (const [uid, meta] of involved.entries()) {
      conflicts.push({
        id: row.id,
        title: row.title,
        client_location: row.client_location,
        planned_start: row.planned_start,
        planned_end: row.planned_end,
        status: row.status,
        conflict_user_id: uid,
        conflict_user_name: uid === userId ? "Anda" : meta.full_name,
        conflict_user_email: meta.email,
        is_partner: uid !== userId,
      });
    }
  }

  return {
    has_conflict: conflicts.length > 0,
    conflicts,
  };
}

// Ambil daftar jadwal sesuai peran (W1 Karyawan vs W8/W11 Direktur)
export async function listSchedules(
  userId: string,
  role: UserRole,
  statusFilter?: string,
  includeDeleted = false
) {
  let query = supabase
    .from("work_schedules")
    .select(
      `
      *,
      creator:profiles!work_schedules_created_by_fkey(id, full_name, jabatan, role),
      schedule_participants(
        profile_id,
        profile:profiles(id, full_name, jabatan, role)
      )
    `
    )
    .order("planned_start", { ascending: true });

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const allowDeleted = role === "direktur" && includeDeleted;
  const visibleData = (data || []).filter((row) => allowDeleted || row.is_deleted !== true);

  // Batch hitung jumlah Work Report (non-draft) per jadwal agar frontend tahu syarat tombol Selesai
  const reportCountMap = new Map<string, number>();
  if (!process.env.VITEST && visibleData.length > 0) {
    const scheduleIds = visibleData.map((r) => r.id).filter(Boolean);
    const { data: reportRows } = await supabase
      .from("work_reports")
      .select("schedule_id, status")
      .in("schedule_id", scheduleIds);

    for (const rep of reportRows || []) {
      if (rep.status !== "draft" && rep.schedule_id) {
        reportCountMap.set(rep.schedule_id, (reportCountMap.get(rep.schedule_id) || 0) + 1);
      }
    }
  }

  // Kumpulkan semua ID creator & rekan kerja untuk signed URL avatar lintas perangkat
  const profileIds = new Set<string>();
  for (const row of visibleData) {
    if (row.created_by) profileIds.add(String(row.created_by));
    if (Array.isArray(row.schedule_participants)) {
      for (const p of row.schedule_participants as Array<{ profile_id?: string }>) {
        if (p?.profile_id) profileIds.add(String(p.profile_id));
      }
    }
  }

  const avatarUrlMap = new Map<string, string | null>();
  const storageApi = (supabase as unknown as {
    storage?: {
      from: (bucket: string) => {
        createSignedUrls?: (
          paths: string[],
          expiresIn: number
        ) => Promise<{
          data: Array<{ path?: string | null; signedUrl?: string | null; error?: string | null }> | null;
          error: unknown;
        }>;
        createSignedUrl?: (
          path: string,
          expiresIn: number
        ) => Promise<{ data: { signedUrl?: string } | null; error: unknown }>;
      };
    };
  }).storage;

  if (storageApi && profileIds.size > 0) {
    const uniqueIds = Array.from(profileIds);
    const bucketClient = storageApi.from("receipts-and-reports");
    if (typeof bucketClient.createSignedUrls === "function") {
      try {
        const avatarPaths = uniqueIds.map((pid) => `avatars/${pid}.jpg`);
        const { data: signedList, error: signErr } = await bucketClient.createSignedUrls(
          avatarPaths,
          60 * 60 * 24
        );
        if (!signErr && Array.isArray(signedList)) {
          signedList.forEach((item, idx) => {
            const pid = uniqueIds[idx];
            if (pid) {
              avatarUrlMap.set(pid, item?.signedUrl && !item?.error ? item.signedUrl : null);
            }
          });
        }
      } catch {
        // Abaikan jika layanan signed URL avatar sedang tidak tersedia; jadwal tetap tampil dengan avatar fallback.
      }
    } else if (typeof bucketClient.createSignedUrl === "function") {
      await Promise.all(
        uniqueIds.map(async (pid) => {
          try {
            const { data: signed, error: signErr } = await bucketClient.createSignedUrl!(
              `avatars/${pid}.jpg`,
              60 * 60 * 24
            );
            avatarUrlMap.set(pid, !signErr && signed?.signedUrl ? signed.signedUrl : null);
          } catch {
            avatarUrlMap.set(pid, null);
          }
        })
      );
    }
  }

  const rows = visibleData.map((row) => {
    const rawParts = Array.isArray(row.schedule_participants)
      ? (row.schedule_participants as Array<{
          profile_id: string;
          profile?: {
            id: string;
            full_name: string;
            jabatan: string | null;
            role?: "karyawan" | "direktur";
          } | null;
        }>)
      : [];

    const participants = rawParts
      .map((p) => {
        if (!p?.profile) return null;
        return {
          id: p.profile.id,
          full_name: p.profile.full_name,
          jabatan: p.profile.jabatan ?? null,
          role: p.profile.role ?? "karyawan",
          avatar_url: avatarUrlMap.get(p.profile.id) ?? null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      ...row,
      work_reports_count: reportCountMap.get(row.id) ?? 0,
      creator: row.creator
        ? {
            ...row.creator,
            avatar_url: avatarUrlMap.get(row.creator.id) ?? null,
          }
        : undefined,
      participant_ids: rawParts.map((p) => p.profile_id),
      participants,
    };
  });

  if (role === "direktur") {
    return rows;
  }

  return rows.filter(
    (item) =>
      item.created_by === userId ||
      (item.participant_ids && item.participant_ids.includes(userId))
  );
}

// Buat jadwal baru sebagai draft atau langsung pending (W2)
export async function createSchedule(userId: string, input: CreateScheduleInput) {
  const initialStatus: ScheduleStatus = input.submit_now ? "pending" : "draft";

  const { data: created, error } = await supabase
    .from("work_schedules")
    .insert({
      created_by: userId,
      title: input.title.trim(),
      client_location: input.client_location.trim(),
      category: input.category.trim(),
      planned_start: input.planned_start,
      planned_end: input.planned_end,
      description: input.description?.trim() || null,
      status: initialStatus,
      is_deleted: false,
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(error?.message || "Gagal menyimpan jadwal kerja.");
  }

  const participantIds = Array.from(new Set(input.participant_ids || [])).filter(
    (pid) => pid !== userId
  );

  if (participantIds.length > 0) {
    const participantRows = participantIds.map((profile_id) => ({
      schedule_id: created.id,
      profile_id,
    }));

    const { error: partError } = await supabase
      .from("schedule_participants")
      .insert(participantRows);

    if (partError) {
      throw new Error(partError.message);
    }
  }

  return {
    ...created,
    participant_ids: participantIds,
  };
}

// Edit jadwal (draft, pending, approved, rejected).
// Jadwal approved yang diubah akan kembali ke pending + mencatat edit_reason (maks 5 kata).
export async function updateSchedule(
  scheduleId: string,
  userId: string,
  input: CreateScheduleInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, is_deleted, planned_start")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing || existing.is_deleted === true) {
    return { error: "Jadwal tidak ditemukan.", code: 404 };
  }

  if (existing.created_by !== userId) {
    return { error: "Anda tidak berhak mengubah jadwal milik orang lain.", code: 403 };
  }

  if (existing.status === "completed") {
    return {
      error: "Jadwal yang sudah selesai tidak dapat diubah lagi.",
      code: 400,
    };
  }

  const requireReason = existing.status === "approved" || existing.status === "pending";
  const reasonError = validateEditReason(input.edit_reason, requireReason);
  if (reasonError) {
    return { error: reasonError, code: 400 };
  }

  let nextStatus: ScheduleStatus;
  if (existing.status === "approved" || existing.status === "pending") {
    nextStatus = "pending";
  } else {
    nextStatus = input.submit_now ? "pending" : "draft";
  }

  const nowIso = new Date().toISOString();
  const trimmedReason = input.edit_reason?.trim() || null;

  const updatePayload: Record<string, unknown> = {
    title: input.title.trim(),
    client_location: input.client_location.trim(),
    category: input.category.trim(),
    planned_start: input.planned_start,
    planned_end: input.planned_end,
    description: input.description?.trim() || null,
    status: nextStatus,
    rejection_note: nextStatus === "pending" ? null : undefined,
    updated_at: nowIso,
  };

  if (trimmedReason) {
    updatePayload.edit_reason = trimmedReason;
    updatePayload.edited_at = nowIso;
  }

  const { data: updated, error: updateError } = await supabase
    .from("work_schedules")
    .update(updatePayload)
    .eq("id", scheduleId)
    .select()
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message || "Gagal memperbarui jadwal.");
  }

  if (input.participant_ids) {
    await supabase.from("schedule_participants").delete().eq("schedule_id", scheduleId);
    const participantIds = Array.from(new Set(input.participant_ids)).filter(
      (pid) => pid !== userId
    );
    if (participantIds.length > 0) {
      await supabase.from("schedule_participants").insert(
        participantIds.map((profile_id) => ({ schedule_id: scheduleId, profile_id }))
      );
    }
  }

  return { data: updated };
}

// Soft delete jadwal (is_deleted = true). Jadwal completed dikunci.
export async function softDeleteSchedule(
  scheduleId: string,
  userId: string,
  deleteReason?: string
) {
  const { data: existing, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, is_deleted")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing || existing.is_deleted === true) {
    return { error: "Jadwal tidak ditemukan.", code: 404 };
  }

  if (existing.created_by !== userId) {
    return { error: "Hanya PIC (pembuat jadwal) yang dapat menghapus jadwal ini.", code: 403 };
  }

  if (existing.status === "completed") {
    return {
      error: "Jadwal yang sudah selesai tidak dapat dihapus agar riwayat laporan dan klaim tetap utuh.",
      code: 400,
    };
  }

  if (deleteReason !== undefined) {
    const reasonErr = validateEditReason(deleteReason, false);
    if (reasonErr) {
      return { error: reasonErr.replace("edit", "hapus"), code: 400 };
    }
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase
    .from("work_schedules")
    .update({
      is_deleted: true,
      deleted_at: nowIso,
      delete_reason: deleteReason?.trim() || null,
      updated_at: nowIso,
    })
    .eq("id", scheduleId)
    .select()
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message || "Gagal menghapus jadwal kerja.");
  }

  return { data: updated };
}

// Kirim jadwal draft/rejected menjadi pending (W1 / W2)
export async function submitSchedule(scheduleId: string, userId: string) {
  const { data: existing, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, is_deleted, planned_start")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing || existing.is_deleted === true) {
    return { error: "Jadwal tidak ditemukan.", code: 404 };
  }

  if (existing.created_by !== userId) {
    return { error: "Anda tidak berhak mengirim jadwal milik orang lain.", code: 403 };
  }

  if (!["draft", "rejected"].includes(existing.status)) {
    return {
      error: "Jadwal sudah dikirim atau sudah diproses.",
      code: 400,
    };
  }

  if (
    existing.planned_start &&
    new Date(existing.planned_start).getTime() < getStartOfTodayWibMs()
  ) {
    return {
      error: "Jadwal dengan tanggal sebelumnya tidak dapat dikirim. Silakan ubah ke hari ini atau tanggal ke depan.",
      code: 400,
    };
  }

  const { data: updated, error } = await supabase
    .from("work_schedules")
    .update({
      status: "pending",
      rejection_note: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", scheduleId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal mengirim pengajuan jadwal.");
  }

  return { data: updated };
}

// Direktur menyetujui atau menolak jadwal (W8)
export async function reviewSchedule(
  scheduleId: string,
  decision: "approved" | "rejected",
  rejectionNote?: string
) {
  if (decision === "rejected" && !rejectionNote?.trim()) {
    return { error: "Alasan penolakan wajib diisi saat menolak jadwal.", code: 400 };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, status, is_deleted")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing || existing.is_deleted === true) {
    return { error: "Jadwal tidak ditemukan.", code: 404 };
  }

  if (existing.status !== "pending") {
    return {
      error: "Hanya jadwal berstatus pending yang dapat disetujui atau ditolak.",
      code: 400,
    };
  }

  const { data: updated, error } = await supabase
    .from("work_schedules")
    .update({
      status: decision,
      rejection_note: decision === "rejected" ? rejectionNote!.trim() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", scheduleId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal memperbarui status persetujuan jadwal.");
  }

  return { data: updated };
}

// Daftar seluruh karyawan untuk dropdown rekan kerja & Kalender Tim Direktur
export async function listEmployees() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, jabatan, role, availability_status, status_start_time, status_end_time, status_days, status_note")
    .eq("role", "karyawan")
    .order("full_name", { ascending: true });

  if (error) throw new Error(error.message);
  return data || [];
}

export function validateCompleteSchedulePayload(
  input: Partial<CompleteScheduleInput>
): string | null {
  if (!input.actual_start && !input.actual_end) {
    return null;
  }
  if (!input.actual_start || !input.actual_end) {
    return "Tanggal dan jam mulai/selesai aktual wajib diisi berpasangan.";
  }

  const start = new Date(input.actual_start).getTime();
  const end = new Date(input.actual_end).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return "Format tanggal dan jam aktual tidak valid.";
  }
  if (end <= start) {
    return "Waktu selesai aktual harus lebih akhir dari waktu mulai aktual.";
  }

  return null;
}

// Hanya PIC (created_by) yang dapat menandai pekerjaan selesai, dengan syarat minimal 1 Work Report terisi.
export async function completeSchedule(
  scheduleId: string,
  userId: string,
  input: CompleteScheduleInput = {}
) {
  const { data: schedule, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, planned_start, planned_end, status, is_deleted")
    .eq("id", scheduleId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!schedule || schedule.is_deleted === true) {
    return { error: "Jadwal kerja tidak ditemukan.", code: 404 };
  }

  if (schedule.created_by !== userId) {
    return {
      error: "Hanya PIC (pembuat jadwal) yang dapat menandai pekerjaan selesai.",
      code: 403,
    };
  }

  if (schedule.status !== "approved") {
    return {
      error: "Hanya jadwal berstatus disetujui (approved) yang dapat ditandai selesai.",
      code: 400,
    };
  }

  // Syarat wajib: minimal 1 Work Report (non-draft) sudah diisi sebelum klik Selesai.
  const { data: reports, error: repErr } = await supabase
    .from("work_reports")
    .select("id, status, actual_start, actual_end")
    .eq("schedule_id", scheduleId);

  if (repErr) throw new Error(repErr.message);
  const submittedReports = (reports || []).filter((r) => r.status !== "draft");
  if (submittedReports.length < 1) {
    return {
      error: "Isi minimal 1 Work Report terlebih dahulu sebelum menandai pekerjaan selesai.",
      code: 400,
    };
  }

  const plannedStartMs = new Date(schedule.planned_start).getTime();
  const plannedEndMs = new Date(schedule.planned_end).getTime();

  const effectiveActualStart =
    input.actual_start || submittedReports[0]?.actual_start || schedule.planned_start;
  const effectiveActualEnd =
    input.actual_end ||
    submittedReports[submittedReports.length - 1]?.actual_end ||
    schedule.planned_end;

  const actualStartMs = new Date(effectiveActualStart).getTime();
  const actualEndMs = new Date(effectiveActualEnd).getTime();

  const plannedMinutes = Math.round((plannedEndMs - plannedStartMs) / 60_000);
  const actualMinutes = Math.round((actualEndMs - actualStartMs) / 60_000);

  const { data: updated, error: updateError } = await supabase
    .from("work_schedules")
    .update({
      status: "completed",
      actual_start: effectiveActualStart,
      actual_end: effectiveActualEnd,
      actual_change_reason: input.actual_change_reason?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", scheduleId)
    .select()
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message || "Gagal menyelesaikan jadwal kerja.");
  }

  return {
    data: {
      ...updated,
      duration_diff_minutes: actualMinutes - plannedMinutes,
    },
  };
}

// Ambil jadwal aktif (approved & pending, tidak terhapus) milik rekan kerja tertentu (W2)
export async function listColleagueSchedules(employeeId: string) {
  const { data, error } = await supabase
    .from("work_schedules")
    .select(
      `
      id,
      created_by,
      title,
      client_location,
      category,
      planned_start,
      planned_end,
      status,
      is_deleted,
      schedule_participants(profile_id)
    `
    )
    .in("status", ["approved", "pending"])
    .order("planned_start", { ascending: true });

  if (error) throw new Error(error.message);

  return (data || [])
    .filter((row) => {
      if (row.is_deleted === true) return false;
      const partIds = Array.isArray(row.schedule_participants)
        ? (row.schedule_participants as Array<{ profile_id: string }>).map((p) => p.profile_id)
        : [];
      return row.created_by === employeeId || partIds.includes(employeeId);
    })
    .map((row) => ({
      id: row.id,
      created_by: row.created_by,
      title: row.title,
      client_location: row.client_location,
      category: row.category,
      planned_start: row.planned_start,
      planned_end: row.planned_end,
      status: row.status,
    }));
}
