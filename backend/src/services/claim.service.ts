import { supabase } from "../config/supabase";
import type { CreateClaimInput, UserRole } from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_CATEGORIES = [
  "Transportasi",
  "Konsumsi",
  "Akomodasi",
  "Material Darurat",
  "Lainnya",
];

export function validateClaimPayload(input: Partial<CreateClaimInput>): string | null {
  if (!input.expense_date || Number.isNaN(new Date(input.expense_date).getTime())) {
    return "Tanggal transaksi pengeluaran wajib diisi dengan format valid.";
  }

  if (!input.category || !ALLOWED_CATEGORIES.includes(input.category)) {
    return `Kategori pengeluaran harus salah satu dari: ${ALLOWED_CATEGORIES.join(", ")}.`;
  }

  if (!input.description?.trim() || input.description.trim().length < 5) {
    return "Keterangan pengeluaran wajib diisi minimal 5 karakter.";
  }

  const numericAmount = Number(input.amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return "Nominal klaim harus lebih besar dari Rp 0.";
  }
  if (numericAmount > 100_000_000) {
    return "Nominal klaim melebihi batas maksimum per pengajuan (Rp 100.000.000).";
  }

  if (input.schedule_id && !UUID_REGEX.test(input.schedule_id)) {
    return "Referensi jadwal kerja tidak valid.";
  }

  if (input.receipt_url?.trim()) {
    try {
      const parsed = new URL(input.receipt_url.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return "Tautan bukti struk harus menggunakan protokol http atau https.";
      }
    } catch {
      return "Format tautan bukti struk tidak valid.";
    }
  }

  return null;
}

export async function listClaims(userId: string, role: UserRole, statusFilter?: string) {
  let query = supabase
    .from("expense_claims")
    .select(
      `
      *,
      schedule:work_schedules(id, title, client_location, planned_start),
      submitter:profiles!expense_claims_submitted_by_fkey(
        id,
        full_name,
        jabatan,
        bank_name,
        bank_account_number,
        bank_account_holder
      )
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

export async function createClaim(userId: string, input: CreateClaimInput) {
  if (input.schedule_id) {
    const { data: schedule, error: schedError } = await supabase
      .from("work_schedules")
      .select("id, created_by")
      .eq("id", input.schedule_id)
      .maybeSingle();

    if (schedError) throw new Error(schedError.message);
    if (!schedule) {
      return { error: "Jadwal kerja terkait tidak ditemukan.", code: 404 };
    }

    let isMember = schedule.created_by === userId;
    if (!isMember) {
      const { data: participant } = await supabase
        .from("schedule_participants")
        .select("profile_id")
        .eq("schedule_id", input.schedule_id)
        .eq("profile_id", userId)
        .maybeSingle();
      isMember = Boolean(participant);
    }

    if (!isMember) {
      return { error: "Anda tidak terdaftar pada jadwal kerja yang dipilih.", code: 403 };
    }
  }

  const { data: created, error } = await supabase
    .from("expense_claims")
    .insert({
      submitted_by: userId,
      schedule_id: input.schedule_id || null,
      expense_date: input.expense_date,
      category: input.category,
      description: input.description.trim(),
      amount: Math.round(Number(input.amount)),
      receipt_url: input.receipt_url?.trim() || null,
      status: "pending",
    })
    .select()
    .single();

  if (error || !created) {
    throw new Error(error?.message || "Gagal menyimpan pengajuan klaim.");
  }

  return { data: created };
}

export async function reviewClaim(
  claimId: string,
  directorId: string,
  decision: "approved" | "rejected",
  rejectionNote?: string
) {
  if (decision === "rejected" && !rejectionNote?.trim()) {
    return { error: "Alasan penolakan wajib diisi saat menolak klaim.", code: 400 };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("expense_claims")
    .select("id, status")
    .eq("id", claimId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Pengajuan klaim tidak ditemukan.", code: 404 };
  }

  if (existing.status !== "pending") {
    return { error: "Hanya klaim berstatus pending yang dapat diproses.", code: 400 };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("expense_claims")
    .update({
      status: decision,
      rejection_note: decision === "rejected" ? rejectionNote!.trim() : null,
      reviewed_by: directorId,
      reviewed_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", claimId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal memperbarui status klaim.");
  }

  return { data: updated };
}

export async function markClaimPaid(claimId: string) {
  const { data: existing, error: fetchError } = await supabase
    .from("expense_claims")
    .select("id, status")
    .eq("id", claimId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Pengajuan klaim tidak ditemukan.", code: 404 };
  }

  if (existing.status !== "approved") {
    return { error: "Hanya klaim yang sudah disetujui (approved) yang dapat ditandai dibayar.", code: 400 };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("expense_claims")
    .update({
      status: "paid",
      paid_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", claimId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal memperbarui status pencairan klaim.");
  }

  return { data: updated };
}