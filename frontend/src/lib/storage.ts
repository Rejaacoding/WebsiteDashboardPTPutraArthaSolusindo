import { apiRequest } from "./api";

export type PrivateBucket = "receipts-and-reports" | "transfer-proofs";
export type PrivateFolder = "reports" | "receipts" | "transfers";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca berkas dari perangkat."));
    reader.readAsDataURL(file);
  });
}

export async function uploadPrivateAttachment(
  file: File,
  bucket: PrivateBucket,
  folder: PrivateFolder
): Promise<{ path: string; signed_url: string | null }> {
  if (file.size > 3 * 1024 * 1024) {
    throw new Error("Ukuran berkas melebihi batas maksimum 3 MB.");
  }

  const base64Data = await readFileAsDataUrl(file);
  const res = await apiRequest<{ data: { path: string; signed_url: string | null } }>(
    "/api/storage/upload",
    {
      method: "POST",
      body: JSON.stringify({
        bucket,
        folder,
        filename: file.name,
        mime_type: file.type,
        base64_data: base64Data,
      }),
    }
  );
  return res.data;
}

export async function openPrivateAttachment(
  bucket: PrivateBucket,
  path: string
): Promise<void> {
  const params = new URLSearchParams({ bucket, path });
  const res = await apiRequest<{ data: { signed_url: string } }>(
    `/api/storage/signed-url?${params.toString()}`
  );
  if (res.data?.signed_url) {
    window.open(res.data.signed_url, "_blank", "noopener,noreferrer");
  }
}