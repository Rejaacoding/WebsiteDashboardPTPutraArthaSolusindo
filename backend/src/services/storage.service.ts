import { supabase } from "../config/supabase";
import type { UserRole } from "../types";

export type AllowedBucket = "receipts-and-reports" | "transfer-proofs";
export type AllowedFolder = "reports" | "receipts" | "transfers";

const MAX_FILE_BYTES = 3 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function detectFileSignature(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.subarray(0, 4).toString("ascii") === "%PDF") {
    return "application/pdf";
  }

  return null;
}

export function validateUploadPayload(input: {
  bucket?: string;
  folder?: string;
  filename?: string;
  mime_type?: string;
  base64_data?: string;
  role: UserRole;
}): { error?: string; buffer?: Buffer; detectedMime?: string; safeName?: string } {
  if (input.bucket !== "receipts-and-reports" && input.bucket !== "transfer-proofs") {
    return { error: "Bucket penyimpanan tidak valid." };
  }

  if (input.bucket === "transfer-proofs" && input.role !== "direktur") {
    return { error: "Hanya Direktur yang diizinkan mengunggah bukti transfer." };
  }

  if (!input.folder || !["reports", "receipts", "transfers"].includes(input.folder)) {
    return { error: "Folder tujuan penyimpanan tidak valid." };
  }

  if (!input.mime_type || !ALLOWED_MIME_TYPES.has(input.mime_type)) {
    return { error: "Format berkas harus JPG, PNG, WEBP, atau PDF." };
  }

  if (!input.base64_data || typeof input.base64_data !== "string") {
    return { error: "Isi berkas wajib disertakan." };
  }

  const stripped = input.base64_data.replace(/^data:[^;]+;base64,/, "").trim();
  const buffer = Buffer.from(stripped, "base64");

  if (buffer.length === 0) {
    return { error: "Berkas kosong atau rusak." };
  }
  if (buffer.length > MAX_FILE_BYTES) {
    return { error: "Ukuran berkas melebihi batas maksimum 3 MB." };
  }

  const detectedMime = detectFileSignature(buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
    return { error: "Isi berkas tidak sesuai dengan format gambar (JPG/PNG/WEBP) atau PDF." };
  }

  const rawName = (input.filename || "dokumen").replace(/[^a-zA-Z0-9._-]/g, "_");
  const safeName = rawName.slice(-80) || "dokumen";

  return { buffer, detectedMime, safeName };
}

export async function uploadPrivateFile(params: {
  userId: string;
  role: UserRole;
  bucket: AllowedBucket;
  folder: AllowedFolder;
  filename: string;
  mime_type: string;
  base64_data: string;
}) {
  const checked = validateUploadPayload(params);
  if (checked.error || !checked.buffer || !checked.detectedMime || !checked.safeName) {
    return { error: checked.error || "Berkas tidak valid.", code: 400 };
  }

  const objectPath = `${params.userId}/${params.folder}/${Date.now()}-${checked.safeName}`;
  const { error } = await supabase.storage
    .from(params.bucket)
    .upload(objectPath, checked.buffer, {
      contentType: checked.detectedMime,
      upsert: false,
    });

  if (error) {
    throw new Error(error.message);
  }

  const { data: signed } = await supabase.storage
    .from(params.bucket)
    .createSignedUrl(objectPath, 300);

  return {
    data: {
      bucket: params.bucket,
      path: objectPath,
      signed_url: signed?.signedUrl || null,
    },
  };
}

async function isScheduleTeamMember(scheduleId: string, userId: string): Promise<boolean> {
  const { data: schedule } = await supabase
    .from("work_schedules")
    .select("created_by")
    .eq("id", scheduleId)
    .maybeSingle();

  if (schedule?.created_by === userId) return true;

  const { data: participant } = await supabase
    .from("schedule_participants")
    .select("profile_id")
    .eq("schedule_id", scheduleId)
    .eq("profile_id", userId)
    .maybeSingle();

  return Boolean(participant);
}

async function isClaimParticipant(
  claim: { id: string; submitted_by?: string | null; recipient_profile_id?: string | null; schedule_id?: string | null },
  userId: string
): Promise<boolean> {
  if (claim.submitted_by === userId || claim.recipient_profile_id === userId) return true;
  if (claim.schedule_id && (await isScheduleTeamMember(claim.schedule_id, userId))) {
    return true;
  }

  const { data: confirmation } = await supabase
    .from("claim_confirmations")
    .select("id")
    .eq("claim_id", claim.id)
    .eq("profile_id", userId)
    .maybeSingle();
  if (confirmation) return true;

  const { data: paidItem } = await supabase
    .from("claim_items")
    .select("id")
    .eq("claim_id", claim.id)
    .eq("paid_by_profile_id", userId)
    .limit(1)
    .maybeSingle();

  return Boolean(paidItem);
}

async function canEmployeeAccessReceiptOrReport(
  userId: string,
  objectPath: string
): Promise<boolean> {
  if (objectPath.startsWith(`${userId}/`)) return true;

  const basename = objectPath.split("/").pop() || "";

  // Cari Work Report yang memuat path persis atau berakhiran nama berkas yang sama
  const { data: reportByPhoto } = await supabase
    .from("work_reports")
    .select("schedule_id, submitted_by, photo_paths, document_path")
    .contains("photo_paths", [objectPath])
    .limit(1)
    .maybeSingle();

  let reportMatch = reportByPhoto;

  if (!reportMatch) {
    const { data: reportByDoc } = await supabase
      .from("work_reports")
      .select("schedule_id, submitted_by, photo_paths, document_path")
      .eq("document_path", objectPath)
      .limit(1)
      .maybeSingle();
    reportMatch = reportByDoc;
  }

  if (!reportMatch && basename) {
    const { data: recentReports } = await supabase
      .from("work_reports")
      .select("schedule_id, submitted_by, photo_paths, document_path")
      .limit(100);

    if (Array.isArray(recentReports)) {
      reportMatch = recentReports.find((row) => {
        const photos = Array.isArray(row.photo_paths) ? row.photo_paths : [];
        return (
          photos.some((p: string) => p === objectPath || p.endsWith(`/${basename}`)) ||
          row.document_path === objectPath ||
          (typeof row.document_path === "string" && row.document_path.endsWith(`/${basename}`))
        );
      }) || null;
    }
  }

  if (reportMatch) {
    if (reportMatch.submitted_by === userId) return true;
    if (reportMatch.schedule_id) {
      return isScheduleTeamMember(reportMatch.schedule_id, userId);
    }
    return false;
  }

  const { data: claimItem } = await supabase
    .from("claim_items")
    .select("claim_id, paid_by_profile_id")
    .eq("receipt_path", objectPath)
    .limit(1)
    .maybeSingle();

  if (!claimItem) return false;
  if (claimItem.paid_by_profile_id === userId) return true;

  const { data: claim } = await supabase
    .from("claims")
    .select("id, submitted_by, recipient_profile_id, schedule_id")
    .eq("id", claimItem.claim_id)
    .maybeSingle();

  return claim ? isClaimParticipant(claim, userId) : false;
}

export async function getAuthorizedSignedUrl(
  userId: string,
  role: UserRole,
  bucket: string,
  objectPath: string
) {
  if (bucket !== "receipts-and-reports" && bucket !== "transfer-proofs") {
    return { error: "Bucket penyimpanan tidak valid.", code: 400 };
  }

  if (!objectPath || objectPath.includes("..")) {
    return { error: "Path berkas tidak valid.", code: 400 };
  }

  if (role !== "direktur") {
    if (bucket === "receipts-and-reports") {
      const allowed = await canEmployeeAccessReceiptOrReport(userId, objectPath);
      if (!allowed) {
        return { error: "Anda tidak memiliki izin mengakses berkas ini.", code: 403 };
      }
    } else if (bucket === "transfer-proofs") {
      const { data: claim } = await supabase
        .from("claims")
        .select("id, submitted_by, recipient_profile_id, schedule_id")
        .eq("transfer_proof_path", objectPath)
        .limit(1)
        .maybeSingle();

      const allowed = claim ? await isClaimParticipant(claim, userId) : false;
      if (!allowed) {
        return { error: "Anda tidak memiliki izin mengakses bukti transfer ini.", code: 403 };
      }
    }
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(objectPath, 300);

  if (error || !data?.signedUrl) {
    return { error: error?.message || "Gagal membuat tautan sementara berkas.", code: 404 };
  }

  return { data: { signed_url: data.signedUrl, expires_in: 300 } };
}
