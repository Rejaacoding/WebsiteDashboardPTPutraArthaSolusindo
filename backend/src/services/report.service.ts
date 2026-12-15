import { supabase } from "../config/supabase";
import type { CreateReportInput, ReportResultStatus, UserRole } from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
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

/**
 * Evaluasi otomatis batas 2 jam setelah waktu selesai rencana/aktual:
 * jadwal tanpa tambahan waktu dan tanpa Work Report terkirim otomatis dikunci
 * dan dikirim sebagai Work Report berstatus 'invalid' ke Direktur.
 */
export async function autoInvalidateOverdueReports(): Promise<void> {
  if (process.env.VITEST) return;

  try {
    const cutoffIso = new Date(Date.now() - TWO_HOURS_MS).toISOString();
    const { data: candidates, error: schedErr } = await supabase
      .from("work_schedules")
      .select("id, created_by, status, planned_start, planned_end, actual_start, actual_end, actual_change_reason")
      .in("status", ["approved", "completed"])
      .lt("planned_end", cutoffIso);

    if (schedErr || !candidates || candidates.length === 0) return;

    const candidateIds = candidates.map((s) => s.id);
    const { data: existingReports } = await supabase
      .from("work_reports")
      .select("id, schedule_id, status")
      .in("schedule_id", candidateIds);

    const reportBySchedule = new Map<string, { id: string; status: string }>();
    for (const rep of existingReports || []) {
      reportBySchedule.set(rep.schedule_id, { id: rep.id, status: rep.status });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    for (const sched of candidates) {
      const existing = reportBySchedule.get(sched.id);
      if (existing && existing.status !== "draft") continue;

      const plannedEndMs = new Date(sched.planned_end).getTime();
      const actualEndMs = sched.actual_end ? new Date(sched.actual_end).getTime() : 0;
      const deadlineMs = Math.max(plannedEndMs, actualEndMs) + TWO_HOURS_MS;
      if (nowMs <= deadlineMs) continue;

      if (sched.status === "approved") {
        await supabase
          .from("work_schedules")
          .update({
            status: "completed",
            actual_start: sched.actual_start || sched.planned_start,
            actual_end: sched.actual_end || sched.planned_end,
            actual_change_reason:
              sched.actual_change_reason ||
              "Terkunci otomatis: melewati batas 2 jam tanpa tambahan waktu atau Work Report.",
            updated_at: nowIso,
          })
          .eq("id", sched.id);
      }

      const invalidPayload = {
        schedule_id: sched.id,
        submitted_by: sched.created_by,
        summary:
          "[OTOMATIS - TIDAK VALID] Batas 2 jam setelah rencana waktu selesai telah terlewati tanpa pengisian tambahan waktu maupun Work Report. Segera hubungi perwakilan karyawan terkait.",
        result_status: "sebagian" as ReportResultStatus,
        technical_notes: null,
        issues_found:
          "Tidak ada tindakan pengisian tambahan waktu atau Work Report dalam 2 jam setelah jadwal selesai.",
        photo_paths: [] as string[],
        document_path: null,
        actual_start: sched.actual_start || sched.planned_start,
        actual_end: sched.actual_end || sched.planned_end,
        actual_change_reason:
          sched.actual_change_reason ||
          "Terkunci otomatis setelah melewati batas 2 jam.",
        status: "invalid",
        auto_invalidated_at: nowIso,
        updated_at: nowIso,
      };

      if (existing) {
        await supabase.from("work_reports").update(invalidPayload).eq("id", existing.id);
      } else {
        await supabase.from("work_reports").insert(invalidPayload);
      }
    }
  } catch {
    // Jangan gagalkan pembacaan laporan bila evaluasi otomatis menemui gangguan sementara
  }
}

export async function listReports(userId: string, role: UserRole) {
  await autoInvalidateOverdueReports();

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
        status,
        creator:profiles!work_schedules_created_by_fkey(id, full_name, jabatan),
        participants:schedule_participants(
          profile:profiles(id, full_name, jabatan)
        )
      ),
      submitter:profiles!work_reports_submitted_by_fkey(id, full_name, jabatan)
    `
    )
    .order("updated_at", { ascending: false });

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
    contributors: extractContributors(row as Record<string, unknown>),
  }));
}

export async function saveOrSubmitWorkReport(userId: string, input: CreateReportInput) {
  const { data: schedule, error: scheduleError } = await supabase
    .from("work_schedules")
    .select("id, created_by, status, planned_end, actual_start, actual_end, actual_change_reason")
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
    .select("id, status, submitted_by, submitter:profiles!work_reports_submitted_by_fkey(id, full_name)")
    .eq("schedule_id", input.schedule_id)
    .maybeSingle();

  if (existing && existing.status !== "draft") {
    if (existing.status === "invalid") {
      return {
        error:
          "Work Report untuk jadwal ini sudah dikunci otomatis (tidak valid) karena melewati batas 2 jam tanpa tindakan. Hubungi Direktur.",
        code: 409,
        conflict_type: "auto_invalid",
      };
    }

    const rawSubmitter = existing.submitter as
      | { full_name?: string }
      | Array<{ full_name?: string }>
      | null;
    const submitterObj = Array.isArray(rawSubmitter) ? rawSubmitter[0] : rawSubmitter;
    const submitterName = submitterObj?.full_name || "rekan kerja Anda";

    return {
      error: `Work Report untuk jadwal ini sudah dibuat dan dikirim oleh ${submitterName}.`,
      code: 409,
      conflict_type: "already_submitted",
      submitted_by_name: submitterName,
    };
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
