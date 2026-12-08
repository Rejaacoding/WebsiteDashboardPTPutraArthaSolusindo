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
      if (!objectPath.startsWith(`${userId}/`)) {
        return { error: "Anda tidak memiliki izin mengakses berkas ini.", code: 403 };
      }
    } else if (bucket === "transfer-proofs") {
      const { data: claimOwner } = await supabase
        .from("claims")
        .select("id")
        .eq("submitted_by", userId)
        .eq("transfer_proof_path", objectPath)
        .maybeSingle();

      if (!claimOwner) {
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