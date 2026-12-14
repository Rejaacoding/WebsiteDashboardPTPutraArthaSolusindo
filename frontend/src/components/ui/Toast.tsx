import { useEffect, useRef, useState } from "react";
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
  durationMs = 5000,
}: {
  message: string | null;
  tone?: "success" | "danger";
  onClose: () => void;
  durationMs?: number;
}) {
  const [paused, setPaused] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  useEffect(() => {
    setDragOffset({ x: 0, y: 0 });
    setDragging(false);
    setPaused(false);
  }, [message]);

  useEffect(() => {
    if (!message || durationMs <= 0 || paused || dragging) return;
    const timer = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs, paused, dragging, onClose]);

  if (!message) return null;

  const isDanger = tone === "danger";
  const dragOpacity = Math.max(
    0.35,
    1 - (Math.abs(dragOffset.x) + Math.abs(Math.min(0, dragOffset.y))) / 180
  );

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    setDragOffset({ x: dx, y: dy < 0 ? dy : dy * 0.25 });
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    startRef.current = null;
    setDragging(false);

    if (dy < -36 || Math.abs(dx) > 64) {
      onClose();
      return;
    }
    setDragOffset({ x: 0, y: 0 });
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-3 z-[80] flex justify-center sm:inset-x-auto sm:right-5 sm:top-5 sm:justify-end"
    >
      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
          opacity: dragOpacity,
        }}
        className={`pointer-events-auto flex w-full max-w-[400px] touch-none select-none items-center gap-3 rounded-[16px] border px-4 py-3 shadow-popover backdrop-blur-md ${
          dragging ? "" : "transition-all duration-200"
        } ${
          isDanger
            ? "border-[#9a1b1b]/25 bg-[#fddede]/95 text-[#9a1b1b]"
            : "border-[#0d5a2c]/25 bg-[#d6f3e0]/95 text-[#0d5a2c]"
        }`}
      >
        {isDanger ? (
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <p className="min-w-0 flex-1 text-sm font-bold leading-snug">{message}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="inline-flex h-10 w-10 -my-1.5 -mr-1.5 shrink-0 items-center justify-center rounded-[10px] transition-colors hover:bg-black/5"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
