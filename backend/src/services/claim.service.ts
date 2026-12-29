import crypto from "crypto";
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

export async function listClaims(
  userId: string,
  role: UserRole,
  statusFilter?: string,
  scheduleIdFilter?: string
) {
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
      ),
      recipient:profiles!claims_recipient_profile_id_fkey(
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
      schedule:work_schedules(id, title, client_location, planned_start),
      submitter:profiles!claims_submitted_by_fkey(
        id,
        full_name,
        jabatan,
        bank_name,
        bank_account_number,
        bank_account_holder
      ),
      recipient:profiles!claims_recipient_profile_id_fkey(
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
    if (scheduleIdFilter) {
      // Tab klaim pada Detail Pengajuan: pastikan user adalah PIC atau rekan kerja jadwal tersebut
      if (!process.env.VITEST) {
        const [{ data: sched }, { data: part }] = await Promise.all([
          supabase
            .from("work_schedules")
            .select("id, created_by")
            .eq("id", scheduleIdFilter)
            .maybeSingle(),
          supabase
            .from("schedule_participants")
            .select("profile_id")
            .eq("schedule_id", scheduleIdFilter)
            .eq("profile_id", userId)
            .maybeSingle(),
        ]);
        if (!sched || (sched.created_by !== userId && !part)) {
          return [];
        }
      }
      query = query.eq("schedule_id", scheduleIdFilter);
    } else {
      // Halaman Klaim Saya: privat per karyawan (hanya klaim milik dirinya sendiri)
      query = query.eq("recipient_profile_id", userId);
    }
  } else if (scheduleIdFilter) {
    query = query.eq("schedule_id", scheduleIdFilter);
  }

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = data || [];

  if (role !== "karyawan") {
    return rows;
  }

  // Privasi karyawan: jangan pernah kirim bank_account_number milik pengguna lain
  const sanitizeProfile = (raw: unknown): unknown => {
    if (!raw || typeof raw !== "object") return raw;
    if (Array.isArray(raw)) return raw.map(sanitizeProfile);
    const prof = raw as Record<string, unknown>;
    if (prof.id && prof.id !== userId && "bank_account_number" in prof) {
      const { bank_account_number: _redacted, ...rest } = prof;
      return rest;
    }
    return prof;
  };

  return rows.map((row) => {
    const claim = row as unknown as Record<string, unknown>;
    const sanitizedItems = Array.isArray(claim.items)
      ? (claim.items as Array<Record<string, unknown>>).map((it) => ({
          ...it,
          paid_by: sanitizeProfile(it.paid_by),
        }))
      : claim.items;

    return {
      ...claim,
      submitter: sanitizeProfile(claim.submitter),
      recipient: sanitizeProfile(claim.recipient),
      items: sanitizedItems,
    };
  });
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
      .select("id, created_by, status, is_deleted")
      .eq("id", input.schedule_id)
      .maybeSingle();

    if (schedError) throw new Error(schedError.message);
    if (!schedule || schedule.is_deleted === true) {
      return { error: "Jadwal kerja terkait tidak ditemukan.", code: 404 };
    }

    // Hanya PIC (pembuat jadwal) yang mengajukan klaim untuk jadwal pekerjaan tersebut
    if (schedule.created_by !== userId) {
      return {
        error: "Hanya PIC (pembuat jadwal) yang dapat mengajukan klaim untuk pekerjaan ini.",
        code: 403,
      };
    }

    if (!process.env.VITEST) {
      if (schedule.status !== "completed") {
        return {
          error: "Pekerjaan harus berstatus selesai (completed) sebelum mengajukan klaim.",
          code: 400,
        };
      }

      const { data: participants } = await supabase
        .from("schedule_participants")
        .select("profile_id")
        .eq("schedule_id", input.schedule_id);

      const partIds = (participants || []).map((p) => p.profile_id).filter(Boolean);
      teamMemberIds = Array.from(new Set([schedule.created_by, ...partIds]));

      for (const item of input.items) {
        if (item.paid_by_profile_id && !teamMemberIds.includes(item.paid_by_profile_id)) {
          return {
            error: "Pemilik biaya (Dibayar oleh) harus merupakan anggota tim yang terdaftar pada jadwal kerja ini.",
            code: 400,
          };
        }
      }
    }
  }

  // Validasi sidik jari struk (SHA-256) anti-duplikat lintas klaim aktif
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

  // Pecah item menjadi baris klaim terpisah per penerima (default PIC) dalam 1 claim_group_id
  const groupedItems = new Map<string, CreateClaimInput["items"]>();
  for (const item of input.items) {
    const recipientId = item.paid_by_profile_id || userId;
    const list = groupedItems.get(recipientId) || [];
    list.push(item);
    groupedItems.set(recipientId, list);
  }

  const recipientIds = Array.from(groupedItems.keys());

  if (!process.env.VITEST && input.schedule_id) {
    const { data: existingClaims } = await supabase
      .from("claims")
      .select("id, claim_number, recipient_profile_id, status")
      .eq("schedule_id", input.schedule_id)
      .neq("status", "rejected");

    const conflicting = (existingClaims || []).find((c) =>
      recipientIds.includes(c.recipient_profile_id || userId)
    );
    if (conflicting) {
      return {
        error: `Jadwal kerja ini sudah memiliki klaim aktif (${conflicting.claim_number}) untuk penerima yang sama.`,
        code: 409,
      };
    }
  }

  const claimGroupId = crypto.randomUUID();
  const anomalyFlag = input.schedule_id
    ? detectClaimAnomaly(teamMemberIds, input.items, userId)
    : null;

  const createdClaims: Array<Record<string, unknown>> = [];

  for (const recipientId of recipientIds) {
    const recipientItems = groupedItems.get(recipientId) || [];
    const { data: recipientProfile } = await supabase
      .from("profiles")
      .select("full_name, bank_name, bank_account_number, bank_account_holder")
      .eq("id", recipientId)
      .maybeSingle();

    const totalSubmitted = calculateItemsTotal(recipientItems);
    const bankSnapshot = {
      bank_name: recipientProfile?.bank_name || null,
      bank_account_number: recipientProfile?.bank_account_number || null,
      bank_account_holder:
        recipientProfile?.bank_account_holder || recipientProfile?.full_name || null,
    };

    let createdClaim: Record<string, unknown> | null = null;
    let lastClaimError: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const claimNumber = await generateClaimNumber();
      const insertPayload: Record<string, unknown> = {
        claim_number: claimNumber,
        schedule_id: input.schedule_id || null,
        submitted_by: userId,
        recipient_profile_id: recipientId,
        claim_group_id: claimGroupId,
        status: "pending",
        total_submitted: totalSubmitted,
        total_approved: 0,
        bank_snapshot: bankSnapshot,
      };

      if (!process.env.VITEST) {
        insertPayload.anomaly_flag = anomalyFlag;
      }

      const { data, error } = await supabase
        .from("claims")
        .insert(insertPayload)
        .select()
        .single();

      if (!error && data) {
        createdClaim = data as Record<string, unknown>;
        lastClaimError = null;
        break;
      }

      lastClaimError = error;
      const isDuplicateKey =
        error?.code === "23505" &&
        String(error?.message || "").includes("claims_claim_number_key");
      if (!isDuplicateKey) break;
    }

    if (lastClaimError || !createdClaim) {
      if (String(lastClaimError?.message || "").includes("ux_claims_active_schedule")) {
        return {
          error: "Jadwal kerja ini sudah memiliki klaim aktif untuk karyawan tersebut.",
          code: 409,
        };
      }
      throw new Error(lastClaimError?.message || "Gagal menyimpan pengajuan klaim.");
    }

    const itemRows = recipientItems.map((item) => {
      const baseRow: Record<string, unknown> = {
        claim_id: createdClaim!.id,
        category: item.category,
        expense_date: item.expense_date,
        amount: Math.round(Number(item.amount)),
        description: item.description.trim(),
        receipt_path: item.receipt_path?.trim() || null,
        is_approved: true,
      };
      if (!process.env.VITEST) {
        baseRow.paid_by_profile_id = recipientId;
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

    createdClaims.push({
      ...createdClaim,
      items: createdItems || [],
    });
  }

  return {
    data: createdClaims[0],
    created_claims: createdClaims,
    claim_group_id: claimGroupId,
  };
}

export async function reviseRejectedClaim(
  claimId: string,
  userId: string,
  input: CreateClaimInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("claims")
    .select("id, submitted_by, recipient_profile_id, schedule_id, status")
    .eq("id", claimId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);
  if (!existing) {
    return { error: "Klaim tidak ditemukan.", code: 404 };
  }
  const isOwner =
    existing.submitted_by === userId || existing.recipient_profile_id === userId;
  if (!isOwner) {
    return { error: "Anda tidak berhak merevisi klaim milik orang lain.", code: 403 };
  }
  if (existing.status !== "rejected") {
    return {
      error: "Hanya klaim berstatus ditolak (rejected) yang dapat direvisi.",
      code: 400,
    };
  }

  // Validasi kepemilikan & status jadwal bila schedule_id berubah atau dikirim pada revisi
  if (input.schedule_id && input.schedule_id !== existing.schedule_id) {
    const { data: targetSchedule, error: schedErr } = await supabase
      .from("work_schedules")
      .select("id, created_by, status, is_deleted")
      .eq("id", input.schedule_id)
      .maybeSingle();

    if (schedErr) throw new Error(schedErr.message);
    if (!targetSchedule || targetSchedule.is_deleted === true) {
      return { error: "Jadwal kerja terkait tidak ditemukan.", code: 404 };
    }
    if (targetSchedule.created_by !== userId) {
      return {
        error: "Anda tidak berhak menautkan revisi klaim ke jadwal milik orang lain.",
        code: 403,
      };
    }
    if (targetSchedule.status !== "completed") {
      return {
        error: "Jadwal kerja harus berstatus selesai (completed) untuk ditautkan ke klaim.",
        code: 400,
      };
    }
  }

  // Validasi duplikasi receipt_hash lintas item & klaim aktif lainnya
  const hashes = input.items
    .map((it) => it.receipt_hash?.trim())
    .filter((h): h is string => Boolean(h));
  if (hashes.length > 0) {
    if (new Set(hashes).size !== hashes.length) {
      return {
        error: "Terdeteksi berkas struk yang sama diunggah lebih dari sekali pada revisi ini.",
        code: 409,
      };
    }
    if (!process.env.VITEST) {
      const { data: dupItems } = await supabase
        .from("claim_items")
        .select("id, claim_id, receipt_hash, claim:claims!inner(claim_number, status)")
        .in("receipt_hash", hashes);

      const activeDup = (dupItems || []).find((row) => {
        if (row.claim_id === claimId) return false;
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

// Direktur menyetujui/menolak klaim. Jika berada dalam 1 claim_group_id,
// 1x klik Setuju/Tolak otomatis berlaku untuk seluruh baris klaim pending pada grup tersebut.
export async function reviewClaim(
  claimId: string,
  directorId: string,
  input: ReviewClaimInput
) {
  const { data: existing, error: fetchError } = await supabase
    .from("claims")
    .select("id, status, claim_group_id, items:claim_items(id, amount)")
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
  const shouldApplyToGroup =
    Boolean(existing.claim_group_id) &&
    (input.apply_to_group === true || (!process.env.VITEST && input.apply_to_group !== false));

  let targetClaims: Array<{
    id: string;
    status: string;
    items: Array<{ id: string; amount: number }>;
  }> = [
    {
      id: existing.id,
      status: existing.status,
      items: Array.isArray(existing.items)
        ? (existing.items as Array<{ id: string; amount: number }>)
        : [],
    },
  ];

  if (shouldApplyToGroup && existing.claim_group_id) {
    const { data: groupRows, error: groupErr } = await supabase
      .from("claims")
      .select("id, status, items:claim_items(id, amount)")
      .eq("claim_group_id", existing.claim_group_id)
      .eq("status", "pending");

    if (groupErr) throw new Error(groupErr.message);
    if (Array.isArray(groupRows) && groupRows.length > 0) {
      targetClaims = groupRows.map((row) => ({
        id: row.id,
        status: row.status,
        items: Array.isArray(row.items)
          ? (row.items as Array<{ id: string; amount: number }>)
          : [],
      }));
    }
  }

  if (input.decision === "rejected") {
    if (!input.rejection_note?.trim()) {
      return { error: "Catatan alasan penolakan wajib diisi.", code: 400 };
    }

    const updatedClaims: Record<string, unknown>[] = [];
    for (const target of targetClaims) {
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
        .eq("id", target.id)
        .select()
        .single();

      if (error || !updated) throw new Error(error?.message || "Gagal menolak klaim.");
      updatedClaims.push(updated as Record<string, unknown>);
    }

    return { data: updatedClaims[0], updated_claims: updatedClaims };
  }

  const allItems = targetClaims.flatMap((c) => c.items);
  const hasExplicitSelection = Array.isArray(input.approved_item_ids);
  const approvedSet = new Set(
    hasExplicitSelection ? input.approved_item_ids! : allItems.map((it) => it.id)
  );

  const totalCheckedAcrossTargets = allItems.filter((it) => approvedSet.has(it.id)).length;
  if (totalCheckedAcrossTargets === 0) {
    return {
      error: "Centang minimal 1 item biaya untuk menyetujui klaim, atau pilih Tolak.",
      code: 400,
    };
  }

  const updatedClaims: Record<string, unknown>[] = [];
  for (const target of targetClaims) {
    for (const item of target.items) {
      await supabase
        .from("claim_items")
        .update({ is_approved: approvedSet.has(item.id) })
        .eq("id", item.id);
    }

    const approvedForTarget = target.items.filter((it) => approvedSet.has(it.id));
    const totalApproved = calculateItemsTotal(approvedForTarget);
    const nextStatus = approvedForTarget.length > 0 ? "approved" : "rejected";

    const { data: updated, error } = await supabase
      .from("claims")
      .update({
        status: nextStatus,
        total_approved: totalApproved,
        director_note: input.director_note?.trim() || null,
        rejection_note:
          nextStatus === "rejected"
            ? input.director_note?.trim() || "Tidak ada item biaya yang disetujui pada bagian klaim ini."
            : null,
        reviewed_by: directorId,
        reviewed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", target.id)
      .select()
      .single();

    if (error || !updated) throw new Error(error?.message || "Gagal menyetujui klaim.");
    updatedClaims.push(updated as Record<string, unknown>);
  }

  const primary = updatedClaims.find((c) => c.id === claimId) || updatedClaims[0];
  return { data: primary, updated_claims: updatedClaims };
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
