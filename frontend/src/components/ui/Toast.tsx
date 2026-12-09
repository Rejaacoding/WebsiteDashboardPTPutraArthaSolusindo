import { useEffect } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to execCommand below when Clipboard API is blocked.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ToastBanner({
  message,
  tone = "success",
  onClose,
  durationMs = 3500,
}: {
  message: string | null;
  tone?: "success" | "danger";
  onClose: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    if (!message || durationMs <= 0) return;
    const timer = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs, onClose]);

  if (!message) return null;

  const isDanger = tone === "danger";

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-[60] flex max-w-[min(420px,calc(100vw-2rem))] justify-end"
    >
      <div
        className={`pointer-events-auto flex items-center gap-3 rounded-[14px] border px-4 py-3 shadow-popover ${
          isDanger
            ? "border-[#9a1b1b]/25 bg-[#fddede] text-[#9a1b1b]"
            : "border-[#0d5a2c]/25 bg-[#d6f3e0] text-[#0d5a2c]"
        }`}
      >
        {isDanger ? (
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <p className="text-sm font-bold leading-snug">{message}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="inline-flex h-11 w-11 -my-2 -mr-2 shrink-0 items-center justify-center rounded-[10px] transition-colors hover:bg-black/5"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
