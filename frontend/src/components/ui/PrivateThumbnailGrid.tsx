import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, ExternalLink, FileText, RefreshCw, X } from "lucide-react";
import {
  getPrivateAttachmentUrl,
  openPrivateAttachment,
  peekCachedSignedUrl,
  type PrivateBucket,
} from "../../lib/storage";

interface ThumbnailEntry {
  status: "loading" | "ready" | "error";
  url: string | null;
}

function isPdfPath(path: string): boolean {
  return /\.pdf(\?.*)?$/i.test(path);
}

function extractFilename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

export function PrivateThumbnailGrid({
  paths,
  bucket,
  onRemove,
  uploadSlot,
  compact = false,
}: {
  paths: string[];
  bucket: PrivateBucket;
  onRemove?: (path: string) => void;
  uploadSlot?: ReactNode;
  compact?: boolean;
}) {
  const [entries, setEntries] = useState<Record<string, ThumbnailEntry>>(() => {
    const initial: Record<string, ThumbnailEntry> = {};
    for (const path of paths) {
      const cachedUrl = peekCachedSignedUrl(bucket, path);
      if (cachedUrl) {
        initial[path] = { status: "ready", url: cachedUrl };
      }
    }
    return initial;
  });

  const inFlightRef = useRef<Set<string>>(new Set());
  // Stabilize array prop dependency so parent re-renders do not retrigger signed URL fetches.
  const pathsKey = useMemo(() => paths.join("|"), [paths]);

  const loadSignedUrl = useCallback(
    async (path: string) => {
      const cacheKey = `${bucket}:${path}`;
      if (inFlightRef.current.has(cacheKey)) return;

      const cachedUrl = peekCachedSignedUrl(bucket, path);
      if (cachedUrl) {
        setEntries((prev) => ({
          ...prev,
          [path]: { status: "ready", url: cachedUrl },
        }));
        return;
      }

      inFlightRef.current.add(cacheKey);
      setEntries((prev) => ({
        ...prev,
        [path]: { status: "loading", url: null },
      }));

      try {
        const signedUrl = await getPrivateAttachmentUrl(bucket, path);
        setEntries((prev) => ({
          ...prev,
          [path]: signedUrl
            ? { status: "ready", url: signedUrl }
            : { status: "error", url: null },
        }));
      } catch {
        setEntries((prev) => ({
          ...prev,
          [path]: { status: "error", url: null },
        }));
      } finally {
        inFlightRef.current.delete(cacheKey);
      }
    },
    [bucket]
  );

  useEffect(() => {
    const currentPaths = pathsKey ? pathsKey.split("|") : [];
    for (const path of currentPaths) {
      if (isPdfPath(path)) continue;
      if (peekCachedSignedUrl(bucket, path)) continue;
      const existing = entries[path];
      if (!existing && !inFlightRef.current.has(`${bucket}:${path}`)) {
        void loadSignedUrl(path);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, pathsKey, loadSignedUrl]);

  return (
    <div className={compact ? "grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6" : "grid grid-cols-2 gap-3 sm:grid-cols-3"}>
      {paths.map((path, index) => {
        const cachedUrl = peekCachedSignedUrl(bucket, path);
        const entry: ThumbnailEntry = cachedUrl
          ? { status: "ready", url: cachedUrl }
          : entries[path] ?? { status: "loading", url: null };
        const filename = extractFilename(path);
        const isPdf = isPdfPath(path);

        return (
          <div
            key={path}
            className="group relative aspect-square overflow-hidden rounded-[16px] border border-line bg-soft"
          >
            {isPdf ? (
              <button
                type="button"
                onClick={() => void openPrivateAttachment(bucket, path)}
                className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 bg-field p-3 text-center transition-colors hover:bg-soft"
              >
                <FileText className="h-7 w-7 text-pr-text" aria-hidden="true" />
                <span className="line-clamp-2 break-all text-xs font-bold text-ink">
                  {filename}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-warn px-2 py-0.5 text-[10px] font-bold text-wat">
                  PDF <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </span>
              </button>
            ) : entry.status === "loading" ? (
              <div
                role="status"
                aria-label={`Memuat pratinjau ${filename}`}
                className="flex h-full w-full animate-pulse flex-col items-center justify-center gap-1 bg-field p-3 text-center text-xs font-semibold text-muted"
              >
                <span>Memuat...</span>
              </div>
            ) : entry.status === "ready" && entry.url ? (
              <button
                type="button"
                onClick={() => void openPrivateAttachment(bucket, path)}
                aria-label={`Buka lampiran ${filename}`}
                className="relative h-full w-full cursor-pointer overflow-hidden bg-field focus-visible:outline-offset-[-3px]"
              >
                <img
                  src={entry.url}
                  alt={`Lampiran ${index + 1}: ${filename}`}
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  onError={() =>
                    setEntries((prev) => ({
                      ...prev,
                      [path]: { status: "error", url: null },
                    }))
                  }
                />
                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#17110c]/70 to-transparent px-2.5 py-2 text-left text-[11px] font-semibold text-white">
                  Buka gambar
                </span>
              </button>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#fff5f5] p-2.5 text-center">
                <AlertCircle
                  className="h-5 w-5 text-nt"
                  aria-hidden="true"
                />
                <span className="text-[11px] font-bold leading-tight text-nt">
                  Gagal memuat pratinjau
                </span>
                <div className="flex w-full flex-col items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void loadSignedUrl(path)}
                    className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1 rounded-[10px] border border-nt/25 bg-card px-2.5 py-1 text-[11px] font-bold text-nt hover:bg-err"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>Coba lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void openPrivateAttachment(bucket, path)}
                    className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1 rounded-[10px] border border-line bg-card px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-soft"
                  >
                    <span>Buka file</span>
                  </button>
                </div>
              </div>
            )}

            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(path)}
                aria-label={`Hapus lampiran ${filename}`}
                className="absolute right-1.5 top-1.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-line bg-card/95 text-ink shadow-sm transition-colors hover:bg-err hover:text-nt"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}

      {uploadSlot}
    </div>
  );
}