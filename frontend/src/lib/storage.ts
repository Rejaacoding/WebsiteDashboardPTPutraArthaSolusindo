import { apiRequest, getStoredToken } from "./api";

export type PrivateBucket = "receipts-and-reports" | "transfer-proofs";
export type PrivateFolder = "reports" | "receipts" | "transfers";

const SIGNED_URL_MEMORY_TTL_MS = 5 * 60 * 1000;
const MAX_SIGNED_URL_CACHE_ENTRIES = 200;
const IMAGE_COMPRESS_THRESHOLD_BYTES = 400 * 1024;
const IMAGE_TARGET_DATAURL_CHARS = 950 * 1024; // ~700 KB biner dalam base64 agar ringan di jaringan mobile
const IMAGE_MAX_DIMENSION = 1600;
const IMAGE_FALLBACK_DIMENSION = 1280;
const IMAGE_QUALITY_STEPS = [0.82, 0.72, 0.62];

interface CachedUrlEntry {
  url: string;
  expiresAt: number;
}

const signedUrlMemoryCache = new Map<string, CachedUrlEntry>();
const inflightSignedUrlRequests = new Map<string, Promise<string | null>>();

// Keyed by session token so switching accounts never exposes cached signed URLs across roles.
function getCacheKey(bucket: PrivateBucket, path: string): string {
  const token = getStoredToken() || "anon";
  return `${token}:${bucket}:${path}`;
}

export function peekCachedSignedUrl(bucket: PrivateBucket, path: string): string | null {
  const key = getCacheKey(bucket, path);
  const cached = signedUrlMemoryCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    signedUrlMemoryCache.delete(key);
    return null;
  }
  return cached.url;
}

function setCachedSignedUrl(bucket: PrivateBucket, path: string, url: string): void {
  if (signedUrlMemoryCache.size >= MAX_SIGNED_URL_CACHE_ENTRIES) {
    const oldestKey = signedUrlMemoryCache.keys().next().value;
    if (oldestKey) {
      signedUrlMemoryCache.delete(oldestKey);
    }
  }
  const key = getCacheKey(bucket, path);
  signedUrlMemoryCache.set(key, {
    url,
    expiresAt: Date.now() + SIGNED_URL_MEMORY_TTL_MS,
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca berkas dari perangkat."));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageDataUrl(
  file: File
): Promise<{ dataUrl: string; mimeType: string; filename: string }> {
  const fallback = async () => ({
    dataUrl: await readFileAsDataUrl(file),
    mimeType: file.type,
    filename: file.name,
  });

  if (
    !file.type.startsWith("image/") ||
    file.size <= IMAGE_COMPRESS_THRESHOLD_BYTES ||
    typeof document === "undefined"
  ) {
    return fallback();
  }

  try {
    const rawDataUrl = await readFileAsDataUrl(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat gambar untuk optimasi."));
      el.src = rawDataUrl;
    });

    const maxSide = Math.max(img.naturalWidth, img.naturalHeight);
    const outputMime = file.type === "image/webp" ? "image/webp" : "image/jpeg";
    const dimensionSteps =
      maxSide > IMAGE_FALLBACK_DIMENSION
        ? [IMAGE_MAX_DIMENSION, IMAGE_FALLBACK_DIMENSION]
        : [IMAGE_MAX_DIMENSION];

    let bestDataUrl = rawDataUrl;

    for (const maxDim of dimensionSteps) {
      const scale = maxSide > maxDim ? maxDim / maxSide : 1;
      const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
      const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return fallback();

      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const quality of IMAGE_QUALITY_STEPS) {
        const candidate = canvas.toDataURL(outputMime, quality);
        if (candidate && candidate.length < bestDataUrl.length) {
          bestDataUrl = candidate;
        }
        if (bestDataUrl.length <= IMAGE_TARGET_DATAURL_CHARS) {
          break;
        }
      }

      if (bestDataUrl.length <= IMAGE_TARGET_DATAURL_CHARS) {
        break;
      }
    }

    if (!bestDataUrl || bestDataUrl.length >= rawDataUrl.length) {
      return { dataUrl: rawDataUrl, mimeType: file.type, filename: file.name };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "");
    const ext = outputMime === "image/webp" ? "webp" : "jpg";
    return {
      dataUrl: bestDataUrl,
      mimeType: outputMime,
      filename: `${baseName}.${ext}`,
    };
  } catch {
    return fallback();
  }
}

export async function uploadPrivateAttachment(
  file: File,
  bucket: PrivateBucket,
  folder: PrivateFolder
): Promise<{ path: string; signed_url: string | null; sha256?: string | null }> {
  if (file.size > 3 * 1024 * 1024) {
    throw new Error("Ukuran berkas melebihi batas maksimum 3 MB.");
  }

  const optimized = await optimizeImageDataUrl(file);
  const res = await apiRequest<{ data: { path: string; signed_url: string | null; sha256?: string | null } }>(
    "/api/storage/upload",
    {
      method: "POST",
      body: JSON.stringify({
        bucket,
        folder,
        filename: optimized.filename,
        mime_type: optimized.mimeType,
        base64_data: optimized.dataUrl,
      }),
    }
  );

  if (res.data?.path && res.data?.signed_url) {
    setCachedSignedUrl(bucket, res.data.path, res.data.signed_url);
  }
  return res.data;
}

export async function getPrivateAttachmentUrl(
  bucket: PrivateBucket,
  path: string
): Promise<string | null> {
  const cached = peekCachedSignedUrl(bucket, path);
  if (cached) return cached;

  const key = getCacheKey(bucket, path);
  const inflight = inflightSignedUrlRequests.get(key);
  if (inflight) return inflight;

  const requestPromise = (async () => {
    try {
      const params = new URLSearchParams({ bucket, path });
      const res = await apiRequest<{ data: { signed_url: string } }>(
        `/api/storage/signed-url?${params.toString()}`
      );
      const url = res.data?.signed_url || null;
      if (url) {
        setCachedSignedUrl(bucket, path, url);
      }
      return url;
    } catch {
      return null;
    } finally {
      inflightSignedUrlRequests.delete(key);
    }
  })();

  inflightSignedUrlRequests.set(key, requestPromise);
  return requestPromise;
}

export async function openPrivateAttachment(
  bucket: PrivateBucket,
  path: string
): Promise<boolean> {
  const signedUrl = await getPrivateAttachmentUrl(bucket, path);
  if (!signedUrl) {
    window.alert("Berkas bukti tidak ditemukan atau tautan sudah kedaluwarsa.");
    return false;
  }
  window.open(signedUrl, "_blank", "noopener,noreferrer");
  return true;
}