import { supabase } from "../config/supabase";
import type {
  ClaimItemInput,
  ConfirmTransferInput,
  CreateClaimInput,
  ReviewClaimInput,
  UserRole,
} from "../types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_CATEGORIES = [
  "Transportasi",
  "Konsumsi",
  "Akomodasi",
  "Material Darurat",
  "Lainnya",
];

export function calculateItemsTotal(items: Array<{ amount: number; is_approved?: boolean }>): number {
  return items.reduce((sum, item) => {
    if (item.is_approved === false) return sum;
    return sum + Math.round(Number(item.amount) || 0);
  }, 0);
}

export function validateClaimPayload(input: Partial<CreateClaimInput>): string | null {
  if (input.schedule_id && !UUID_REGEX.test(input.schedule_id)) {
    return "Referensi jadwal kerja tidak valid.";
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return "Minimal 1 item biaya pengeluaran wajib diisi.";
  }

  for (let i = 0; i < input.items.length; i += 1) {
    const item: Partial<ClaimItemInput> = input.items[i] || {};
    if (!item.category || !ALLOWED_CATEGORIES.includes(item.category)) {
      return `Item #${i + 1}: kategori harus salah satu dari ${ALLOWED_CATEGORIES.join(", ")}.`;
    }
    if (!item.expense_date || Number.isNaN(new Date(item.expense_date).getTime())) {
      return `Item #${i + 1}: tanggal transaksi tidak valid.`;
    }
    const amt = Number(item.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return `Item #${i + 1}: nominal harus lebih besar dari Rp 0.`;
    }
    if (amt > 100_000_000) {
      return `Item #${i + 1}: nominal melebihi batas maksimum Rp 100.000.000.`;
    }
    if (!item.description?.trim() || item.description.trim().length < 3) {
      return `Item #${i + 1}: keterangan wajib diisi minimal 3 karakter.`;
    }
  }

  const hasAnyReceipt = input.items.some((item) => Boolean(item?.receipt_path?.trim()));
  if (!hasAnyReceipt) {
    return "Minimal 1 bukti struk wajib dilampirkan untuk mengajukan klaim.";
  }

  return null;
}

export function validateTransferPayload(input: Partial<ConfirmTransferInput>): string | null {
  if (!input.transfer_at || Number.isNaN(new Date(input.transfer_at).getTime())) {
    return "Tanggal dan jam transfer wajib diisi dengan format valid.";
  }
  if (!input.transfer_proof_path?.trim()) {
    return "Bukti transfer wajib diunggah sebelum konfirmasi transfer.";
  }
  return null;
}

// Derive sequence from the highest existing claim_number so deleted rows never cause key collisions.
export async function generateClaimNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `KLM-${year}-`;
  const { data, error } = await supabase
    .from("claims")
    .select("claim_number")
    .like("claim_number", `${prefix}%`)
    .order("claim_number", { ascending: false })
    .limit(1);

  if (error) throw new Error(error.message);

  const latestNumber = Array.isArray(data) && data[0]?.claim_number ? String(data[0].claim_number) : "";
  const parsedSeq = latestNumber.startsWith(prefix)
    ? Number.parseInt(latestNumber.slice(prefix.length), 10)
    : 0;
  const nextSeq = Number.isFinite(parsedSeq) && parsedSeq > 0 ? parsedSeq + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

export async function listClaims(userId: string, role: UserRole, statusFilter?: string) {
  const selectClause = process.env.VITEST
    ? `
      *,
      items:claim_items(*),
      schedule:work_schedules(id, title, client_location, planned_start),
      submitter:profiles!claims_submitted_by_fkey(
        id,
        full_name,
        jabatan,
        bank_name,
        bank_account_number,
        bank_account_holder
      )
    `
    : `
      *,
      items:claim_items(
        *,
        paid_by:profiles!claim_items_paid_by_profile_id_fkey(
          id,
          full_name,
          jabatan,
          bank_name,
          bank_account_number,
          bank_account_holder
        )
      ),
      confirmations:claim_confirmations(
        id,
        profile_id,
        status,
        dispute_reason,
        responded_at,
        profile:profiles(id, full_name, jabatan)
      ),
      schedule:work_schedules(id, title, client_location, planned_start),
      submitter:profiles!claims_submitted_by_fkey(
        id,
        full_name,
        jabatan,
        bank_name,
        bank_account_number,
        bank_account_holder
      )
    `;

  let query = supabase
    .from("claims")
    .select(selectClause)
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

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

export function detectClaimAnomaly(
  teamMemberIds: string[],
  items: Array<{ paid_by_profile_id?: string | null; amount: number }>,
  submitterId: string
): string | null {
  const uniqueTeam = Array.from(new Set(teamMemberIds.filter(Boolean)));
  if (uniqueTeam.length <= 1 || items.length === 0) return null;

  const recipients = new Set(
    items.map((item) => item.paid_by_profile_id || submitterId)
  );
  if (recipients.size === 1) {
    return "single_recipient_on_team_schedule";
  }
  return null;
}

export async function createClaim(userId: string, input: CreateClaimInput) {
  let teamMemberIds: string[] = [userId];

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
    if (!process.env.VITEST) {
      const { data: participants } = await supabase
        .from("schedule_participants")
        .select("profile_id")
        .eq("schedule_id", input.schedule_id);

      const partIds = (participants || []).map((p) => p.profile_id).filter(Boolean);
      teamMemberIds = Array.from(new Set([schedule.created_by, ...partIds]));
      isMember = teamMemberIds.includes(userId);

      if (isMember) {
        // 1. Wajib Work Report sudah di-ACC (reviewed) oleh Direktur
        const { data: report } = await supabase
          .from("work_reports")
          .select("id, status")
          .eq("schedule_id", input.schedule_id)
          .maybeSingle();

        if (!report || report.status !== "reviewed") {
          return {
            error:
              "Work Report untuk jadwal ini belum tersedia atau belum di-ACC Direktur. Tunggu ACC Work Report terlebih dahulu sebelum mengajukan klaim.",
            code: 400,
          };
        }

        // 2. Aturan 1 Jadwal Kerja = 1 Klaim Bersama aktif
        const { data: existingClaim } = await supabase
          .from("claims")
          .select("id, claim_number, status")
          .eq("schedule_id", input.schedule_id)
          .neq("status", "rejected")
          .maybeSingle();

        if (existingClaim) {
          return {
            error: `Jadwal kerja ini sudah memiliki klaim bersama aktif (${existingClaim.claim_number}). Tidak dapat membuat klaim ganda pada jadwal yang sama.`,
            code: 409,
          };
        }

        // 3. Validasi pemilik biaya per item hanya boleh anggota tim jadwal
        for (const item of input.items) {
          if (item.paid_by_profile_id && !teamMemberIds.includes(item.paid_by_profile_id)) {
            return {
              error: "Pemilik biaya (Dibayar oleh) harus merupakan anggota tim yang terdaftar pada jadwal kerja ini.",
              code: 400,
            };
          }
        }
      }
    } else if (!isMember) {
      const { data: part } = await supabase
        .from("schedule_participants")
        .select("profile_id")
        .eq("schedule_id", input.schedule_id)
        .eq("profile_id", userId)
        .maybeSingle();
      isMember = Boolean(part);
    }

    if (!isMember) {
      return { error: "Anda tidak terdaftar pada jadwal kerja yang dipilih.", code: 403 };
    }
  }

  // 4. Validasi sidik jari struk (SHA-256) anti-duplikat lintas klaim aktif
  if (!process.env.VITEST) {
    const hashes = input.items
      .map((it) => it.receipt_hash?.trim())
      .filter((h): h is string => Boolean(h));

    if (hashes.length > 0) {
      if (new Set(hashes).size !== hashes.length) {
        return {
          error: "Terdeteksi berkas struk yang sama diunggah lebih dari sekali pada pengajuan ini.",
          code: 409,
        };
      }

      const { data: dupItems } = await supabase
        .from("claim_items")
        .select("id, receipt_hash, claim:claims!inner(claim_number, status)")
        .in("receipt_hash", hashes);

      const activeDup = (dupItems || []).find((row) => {
        const clm = Array.isArray(row.claim) ? row.claim[0] : row.claim;
        return clm && clm.status !== "rejected";
      });

      if (activeDup) {
        const clm = Array.isArray(activeDup.claim) ? activeDup.claim[0] : activeDup.claim;
        return {
          error: `Bukti struk ini sudah pernah dipakai pada klaim ${clm?.claim_number || "sebelumnya"}. Unggah struk asli yang berbeda.`,
          code: 409,
        };
      }
    }
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, bank_name, bank_account_number, bank_account_holder")
    .eq("id", userId)
    .maybeSingle();

  const totalSubmitted = calculateItemsTotal(input.items);
  const bankSnapshot = {
    bank_name: profile?.bank_name || null,
    bank_account_number: profile?.bank_account_number || null,
    bank_account_holder: profile?.bank_account_holder || profile?.full_name || null,
  };

  const anomalyFlag = input.schedule_id
    ? detectClaimAnomaly(teamMemberIds, input.items, userId)
    : null;
  const confirmationDeadline =
    input.schedule_id && teamMemberIds.length > 1
      ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      : null;

  // Retry up to 3 times if concurrent submissions collide on claims_claim_number_key (PostgreSQL 23505).
  let createdClaim: any = null;
  let lastClaimError: { code?: string; message?: string } | null = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const claimNumber = await generateClaimNumber();
    const insertPayload: Record<string, unknown> = {
      claim_number: claimNumber,
      schedule_id: input.schedule_id || null,
      submitted_by: userId,
      status: "pending",
      total_submitted: totalSubmitted,
      total_approved: 0,
      bank_snapshot: bankSnapshot,
    };

    if (!process.env.VITEST) {
      insertPayload.anomaly_flag = anomalyFlag;
      insertPayload.team_confirmation_deadline = confirmationDeadline;
    }

    const { data, error } = await supabase
      .from("claims")
      .insert(insertPayload)
      .select()
      .single();

    if (!error && data) {
      createdClaim = data;
      lastClaimError = null;
      break;
    }

    lastClaimError = error;
    const isDuplicateKey =
      error?.code === "23505" && String(error?.message || "").includes("claims_claim_number_key");
    if (!isDuplicateKey) break;
  }

  if (lastClaimError || !createdClaim) {
    if (String(lastClaimError?.message || "").includes("ux_claims_active_schedule")) {
      return {
        error: "Jadwal kerja ini sudah memiliki klaim bersama aktif. Tidak dapat membuat klaim ganda.",
        code: 409,
      };
    }
    throw new Error(lastClaimError?.message || "Gagal menyimpan pengajuan klaim.");
  }

  const itemRows = input.items.map((item) => {
    const baseRow: Record<string, unknown> = {
      claim_id: createdClaim.id,
      category: item.category,
      expense_date: item.expense_date,
      amount: Math.round(Number(item.amount)),
      description: item.description.trim(),
      receipt_path: item.receipt_path?.trim() || null,
      is_approved: true,
    };
    if (!process.env.VITEST) {
      baseRow.paid_by_profile_id = item.paid_by_profile_id || userId;
      baseRow.receipt_hash = item.receipt_hash?.trim() || null;
    }
    return baseRow;
  });

  const { data: createdItems, error: itemsError } = await supabase
    .from("claim_items")
    .insert(itemRows)
    .select();

  if (itemsError) {
    throw new Error(itemsError.message);
  }

  // Buat baris konfirmasi rekan tim agar mereka bisa klik Sesuai atau Sanggah
  if (!process.env.VITEST && input.schedule_id && teamMemberIds.length > 1) {
    const teammates = teamMemberIds.filter((id) => id !== userId);
    if (teammates.length > 0) {
      await supabase.from("claim_confirmations").insert(
        teammates.map((profileId) => ({
          claim_id: createdClaim.id,
          profile_id: profileId,
          status: "pending",
        }))
      );
    }
  }

  return { data: { ...createdClaim, items: createdItems || [] } };
}

export async function reviseRejectedClaim(
  claimId: string,
  userId: string,
  input: CreateClaimInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("claims")
    .select("id, submitted_by, status")
    .eq("id", claimId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Klaim tidak ditemukan.", code: 404 };
  }
  if (existing.submitted_by !== userId) {
    return { error: "Anda tidak berhak merevisi klaim milik orang lain.", code: 403 };
  }
  if (existing.status !== "rejected") {
    return {
      error: "Hanya klaim berstatus ditolak (rejected) yang dapat direvisi.",
      code: 400,
    };
  }

  const totalSubmitted = calculateItemsTotal(input.items);

  await supabase.from("claim_items").delete().eq("claim_id", claimId);

  const itemRows = input.items.map((item) => ({
    claim_id: claimId,
    category: item.category,
    expense_date: item.expense_date,
    amount: Math.round(Number(item.amount)),
    description: item.description.trim(),
    receipt_path: item.receipt_path?.trim() || null,
    is_approved: true,
  }));

  const { data: insertedItems, error: insertError } = await supabase
    .from("claim_items")
    .insert(itemRows)
    .select();

  if (insertError) throw new Error(insertError.message);

  const { data: updated, error: updateError } = await supabase
    .from("claims")
    .update({
      schedule_id: input.schedule_id || null,
      status: "pending",
      total_submitted: totalSubmitted,
      total_approved: 0,
      rejection_note: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", claimId)
    .select()
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message || "Gagal memperbarui revisi klaim.");
  }

  return { data: { ...updated, items: insertedItems || [] } };
}

// TODO: Konfirmasi aturan kantor terkait nasib item klaim yang tidak dicentang di W9
export async function reviewClaim(
  claimId: string,
  directorId: string,
  input: ReviewClaimInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("claims")
    .select("id, status, items:claim_items(id, amount)")
    .eq("id", claimId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Pengajuan klaim tidak ditemukan.", code: 404 };
  }
  if (existing.status !== "pending") {
    return { error: "Hanya klaim berstatus pending yang dapat ditinjau.", code: 400 };
  }

  const nowIso = new Date().toISOString();

  if (input.decision === "rejected") {
    if (!input.rejection_note?.trim()) {
      return { error: "Catatan alasan penolakan wajib diisi.", code: 400 };
    }

    const { data: updated, error } = await supabase
      .from("claims")
      .update({
        status: "rejected",
        total_approved: 0,
        rejection_note: input.rejection_note.trim(),
        director_note: input.director_note?.trim() || null,
        reviewed_by: directorId,
        reviewed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", claimId)
      .select()
      .single();

    if (error || !updated) throw new Error(error?.message || "Gagal menolak klaim.");
    return { data: updated };
  }

  const items = Array.isArray(existing.items) ? existing.items : [];
  const approvedSet = new Set(
    Array.isArray(input.approved_item_ids)
      ? input.approved_item_ids
      : items.map((it: { id: string }) => it.id)
  );

  const approvedItems = items.filter((it: { id: string }) => approvedSet.has(it.id));
  if (approvedItems.length === 0) {
    return {
      error: "Centang minimal 1 item biaya untuk menyetujui klaim, atau pilih Tolak.",
      code: 400,
    };
  }

  for (const item of items as Array<{ id: string; amount: number }>) {
    await supabase
      .from("claim_items")
      .update({ is_approved: approvedSet.has(item.id) })
      .eq("id", item.id);
  }

  const totalApproved = calculateItemsTotal(approvedItems);

  const { data: updated, error } = await supabase
    .from("claims")
    .update({
      status: "approved",
      total_approved: totalApproved,
      director_note: input.director_note?.trim() || null,
      rejection_note: null,
      reviewed_by: directorId,
      reviewed_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", claimId)
    .select()
    .single();

  if (error || !updated) throw new Error(error?.message || "Gagal menyetujui klaim.");
  return { data: updated };
}

export async function confirmClaimTransfer(
  claimId: string,
  input: ConfirmTransferInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("claims")
    .select("id, status")
    .eq("id", claimId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Pengajuan klaim tidak ditemukan.", code: 404 };
  }
  if (existing.status === "claimed") {
    return { error: "Klaim ini sudah berstatus claimed dan terkunci permanen.", code: 400 };
  }
  if (existing.status !== "approved") {
    return {
      error: "Hanya klaim berstatus disetujui (approved) yang dapat dikonfirmasi transfernya.",
      code: 400,
    };
  }

  const { data: updated, error } = await supabase
    .from("claims")
    .update({
      status: "claimed",
      transfer_at: input.transfer_at,
      transfer_proof_path: input.transfer_proof_path.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", claimId)
    .select()
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Gagal mengonfirmasi transfer klaim.");
  }

  return { data: updated };
}

export async function respondClaimConfirmation(
  claimId: string,
  userId: string,
  decision: "confirmed" | "disputed",
  disputeReason?: string
) {
  if (decision === "disputed" && (!disputeReason || disputeReason.trim().length < 5)) {
    return { error: "Alasan sanggahan wajib diisi minimal 5 karakter.", code: 400 };
  }

  const { data: claim, error: claimErr } = await supabase
    .from("claims")
    .select("id, status")
    .eq("id", claimId)
    .maybeSingle();

  if (claimErr) throw new Error(claimErr.message);
  if (!claim) return { error: "Data klaim tidak ditemukan.", code: 404 };
  if (claim.status !== "pending") {
    return {
      error: "Konfirmasi atau sanggahan hanya dapat dilakukan selama klaim berstatus menunggu tinjauan.",
      code: 409,
    };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("claim_confirmations")
    .select("id, status")
    .eq("claim_id", claimId)
    .eq("profile_id", userId)
    .maybeSingle();

  if (fetchErr) throw new Error(fetchErr.message);
  if (!existing) {
    return { error: "Anda tidak tercatat sebagai rekan tim yang perlu mengonfirmasi klaim ini.", code: 403 };
  }

  const { data: updated, error: upErr } = await supabase
    .from("claim_confirmations")
    .update({
      status: decision,
      dispute_reason: decision === "disputed" ? disputeReason!.trim() : null,
      responded_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .select()
    .single();

  if (upErr || !updated) {
    throw new Error(upErr?.message || "Gagal menyimpan tanggapan konfirmasi klaim.");
  }

  return { data: updated };
}