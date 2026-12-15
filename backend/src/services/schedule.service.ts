import { supabase } from "../config/supabase";
import type {
  CompleteScheduleInput,
  CreateScheduleInput,
  ScheduleStatus,
  UserRole,
} from "../types";

// Fungsi murni untuk mengecek irisan dua rentang waktu
export function hasTimeOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const aStart = new Date(startA).getTime();
  const aEnd = new Date(endA).getTime();
  const bStart = new Date(startB).getTime();
  const bEnd = new Date(endB).getTime();

  if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) {
    return false;
  }

  return aStart < bEnd && aEnd > bStart;
}

// Batas awal hari ini dalam zona waktu WIB (00:00:00+07:00)
export function getStartOfTodayWibMs(nowMs = Date.now()): number {
  const wibOffsetMs = 7 * 60 * 60 * 1000;
  const wibDate = new Date(nowMs + wibOffsetMs);
  const y = wibDate.getUTCFullYear();
  const m = String(wibDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wibDate.getUTCDate()).padStart(2, "0");
  return new Date(`${y}-${m}-${d}T00:00:00+07:00`).getTime();
}
// Fungsi murni validasi form pengajuan jadwal (W2)
export function validateSchedulePayload(input: Partial<CreateScheduleInput>): string | null {
  if (!input.title?.trim()) return "Nama pekerjaan wajib diisi.";
  if (!input.client_location?.trim()) return "Klien atau lokasi wajib diisi.";
  if (!input.category?.trim()) return "Kategori pekerjaan wajib diisi.";
  if (!input.planned_start || !input.planned_end) {
    return "Waktu mulai dan selesai rencana wajib diisi.";
  }

  const start = new Date(input.planned_start).getTime();
  const end = new Date(input.planned_end).getTime();

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return "Format tanggal dan jam tidak valid.";
  }

  if (end <= start) {
    return "Waktu selesai rencana harus lebih akhir dari waktu mulai.";
  }

  if (start < getStartOfTodayWibMs()) {
    return "Tanggal mulai tidak boleh di hari atau tahun sebelumnya. Pilih hari ini atau tanggal ke depan.";
  }

    if (input.participant_ids !== undefined) {
    if (!Array.isArray(input.participant_ids)) {
      return "participant_ids harus berupa array UUID.";
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const hasInvalidUuid = input.participant_ids.some((id) => typeof id !== "string" || !uuidRegex.test(id));
    if (hasInvalidUuid) {
      return "Setiap item pada participant_ids harus berformat UUID yang valid.";
    }
  }

  if (!input.description?.trim() || input.description.trim().length < 5) {
    return "Deskripsi pekerjaan wajib diisi minimal 5 karakter.";
  }

  return null;
}

// Cek bentrok jadwal berstatus approved/pending milik pemohon DAN rekan kerja yang diajak
export async function checkScheduleConflict(
  userId: string,
  plannedStart: string,
  plannedEnd: string,
  excludeScheduleId?: string,
  participantIds: string[] = []
) {
  const uniquePartners = Array.from(
    new Set((participantIds || []).filter((pid) => pid && pid !== userId))
  );

  // Jalur standar (hanya pemohon) dipertahankan kompatibel dengan unit test
  if (uniquePartners.length === 0) {
    let query = supabase
      .from("work_schedules")
      .select("id, title, client_location, planned_start, planned_end, status")
      .eq("created_by", userId)
      .in("status", ["approved", "pending"]);

    if (excludeScheduleId) {
      query = query.neq("id", excludeScheduleId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const conflicts = (data || [])
      .filter((item) =>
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
        profile?: { id?: string; full_name?: string; email?: string } | Array<{ id?: string; full_name?: string; email?: string }> | null;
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
  statusFilter?: string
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

  // Kumpulkan semua ID creator & rekan kerja untuk signed URL avatar lintas perangkat
  const profileIds = new Set<string>();
  for (const row of data || []) {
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
        createSignedUrl: (
          path: string,
          expiresIn: number
        ) => Promise<{ data: { signedUrl?: string } | null; error: unknown }>;
      };
    };
  }).storage;

  if (storageApi && profileIds.size > 0) {
    await Promise.all(
      Array.from(profileIds).map(async (pid) => {
        try {
          const { data: signed, error: signErr } = await storageApi
            .from("receipts-and-reports")
            .createSignedUrl(`avatars/${pid}.jpg`, 60 * 60 * 24);
          avatarUrlMap.set(pid, !signErr && signed?.signedUrl ? signed.signedUrl : null);
        } catch {
          avatarUrlMap.set(pid, null);
        }
      })
    );
  }

  const rows = (data || []).map((row) => {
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
// TODO: Konfirmasi aturan kantor terkait hak klaim pada jadwal tim (PIC vs per anggota)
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

// Ubah jadwal draft atau revisi jadwal rejected (W1 / W2)
export async function updateSchedule(
  scheduleId: string,
  userId: string,
  input: CreateScheduleInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, planned_start")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing) {
    return { error: "Jadwal tidak ditemukan.", code: 404 };
  }

  if (existing.created_by !== userId) {
    return { error: "Anda tidak berhak mengubah jadwal milik orang lain.", code: 403 };
  }

  if (!["draft", "rejected"].includes(existing.status)) {
    return {
      error: "Hanya jadwal berstatus draft atau rejected yang dapat diubah.",
      code: 400,
    };
  }

  const nextStatus: ScheduleStatus = input.submit_now ? "pending" : "draft";

  const { data: updated, error: updateError } = await supabase
    .from("work_schedules")
    .update({
      title: input.title.trim(),
      client_location: input.client_location.trim(),
      category: input.category.trim(),
      planned_start: input.planned_start,
      planned_end: input.planned_end,
      description: input.description?.trim() || null,
      status: nextStatus,
      rejection_note: input.submit_now ? null : undefined,
      updated_at: new Date().toISOString(),
    })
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

// Kirim jadwal draft/rejected menjadi pending (W1 / W2)
export async function submitSchedule(scheduleId: string, userId: string) {
  const { data: existing, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, planned_start")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing) {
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

  // TODO: Konfirmasi kanal notifikasi resmi ke Direktur (in-app, email, atau WhatsApp)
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
    .select("id, status")
    .eq("id", scheduleId)
    .single();

  if (fetchError || !existing) {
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

// Daftar rekan kerja untuk dropdown opsional pada form W2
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
  if (!input.actual_start || !input.actual_end) {
    return "Tanggal dan jam mulai/selesai aktual wajib diisi.";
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

// TODO: Konfirmasi aturan kantor terkait batas selisih jam aktual W4 sebelum approval ulang
export async function completeSchedule(
  scheduleId: string,
  userId: string,
  input: CompleteScheduleInput
) {
  const { data: schedule, error: fetchError } = await supabase
    .from("work_schedules")
    .select("id, created_by, planned_start, planned_end, status")
    .eq("id", scheduleId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!schedule) {
    return { error: "Jadwal kerja tidak ditemukan.", code: 404 };
  }

  let isMember = schedule.created_by === userId;
  if (!isMember) {
    const { data: part } = await supabase
      .from("schedule_participants")
      .select("profile_id")
      .eq("schedule_id", scheduleId)
      .eq("profile_id", userId)
      .maybeSingle();
    isMember = Boolean(part);
  }

  if (!isMember) {
    return { error: "Anda tidak terdaftar pada jadwal kerja ini.", code: 403 };
  }

  if (schedule.status !== "approved") {
    return {
      error: "Hanya jadwal berstatus approved yang dapat ditandai selesai.",
      code: 400,
    };
  }

  const plannedStartMs = new Date(schedule.planned_start).getTime();
  const plannedEndMs = new Date(schedule.planned_end).getTime();

  if (Date.now() < plannedEndMs) {
    return {
      error:
        "Pekerjaan masih berlangsung dan belum mencapai waktu selesai rencana. Tombol tandai selesai akan terbuka setelah waktu rencana berakhir.",
      code: 400,
    };
  }

  const actualStartMs = new Date(input.actual_start).getTime();
  const actualEndMs = new Date(input.actual_end).getTime();

  const timeChanged =
    Math.abs(plannedStartMs - actualStartMs) > 60_000 ||
    Math.abs(plannedEndMs - actualEndMs) > 60_000;

  if (timeChanged && !input.actual_change_reason?.trim()) {
    return {
      error: "Alasan perubahan jam wajib diisi karena jam aktual berbeda dari rencana.",
      code: 400,
    };
  }

  const plannedMinutes = Math.round((plannedEndMs - plannedStartMs) / 60_000);
  const actualMinutes = Math.round((actualEndMs - actualStartMs) / 60_000);

  const { data: updated, error: updateError } = await supabase
    .from("work_schedules")
    .update({
      status: "completed",
      actual_start: input.actual_start,
      actual_end: input.actual_end,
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

// Ambil jadwal aktif (approved & pending) milik rekan kerja tertentu untuk cek ketersediaan (W2)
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
      schedule_participants(profile_id)
    `
    )
    .in("status", ["approved", "pending"])
    .order("planned_start", { ascending: true });

  if (error) throw new Error(error.message);

  return (data || [])
    .filter((row) => {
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
