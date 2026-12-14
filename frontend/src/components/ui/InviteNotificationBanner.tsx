import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Users, X } from "lucide-react";

export interface InvitePopupData {
  id: string;
  title: string;
  subtitle: string;
  to: string;
  badge?: string;
  actionLabel?: string;
  kind?: "invite" | "general";
}

export function InviteNotificationBanner({
  invite,
  onDismiss,
  durationMs = 6000,
}: {
  invite: InvitePopupData;
  onDismiss: (markSeen?: boolean) => void;
  durationMs?: number;
}) {
  const [paused, setPaused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  useEffect(() => {
    setOffset({ x: 0, y: 0 });
    setDragging(false);
    setPaused(false);
  }, [invite.id]);

  useEffect(() => {
    if (durationMs <= 0 || paused || dragging) return;
    const timer = window.setTimeout(() => onDismiss(true), durationMs);
    return () => window.clearTimeout(timer);
  }, [invite.id, durationMs, paused, dragging, onDismiss]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onDismiss(true);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onDismiss]);

  const opacity = Math.max(
    0.35,
    1 - (Math.abs(offset.x) + Math.abs(Math.min(0, offset.y))) / 190
  );

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("a, button")) return;
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    setOffset({ x: dx, y: dy < 0 ? dy : dy * 0.2 });
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (!startRef.current || startRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    startRef.current = null;
    setDragging(false);

    if (dy < -32 || Math.abs(dx) > 64) {
      onDismiss(true);
      return;
    }
    setOffset({ x: 0, y: 0 });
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
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          opacity,
        }}
        className={`pas-pop pointer-events-auto w-full max-w-[380px] touch-none select-none rounded-[18px] border border-pr/40 bg-white/95 p-3.5 shadow-[0_18px_40px_rgba(60,25,0,0.2)] backdrop-blur-md ${
          dragging ? "" : "transition-[transform,opacity] duration-200"
        }`}
      >
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-soft text-pr-text">
            {invite.kind === "invite" ? <Users className="h-5 w-5" aria-hidden="true" /> : <Bell className="h-5 w-5" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-pr-text">
              {invite.badge || "Notifikasi"}
            </p>
            <p className="mt-0.5 text-[14px] font-extrabold leading-snug text-ink">
              {invite.title}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              {invite.subtitle}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link
                to={invite.to}
                onClick={() => onDismiss(true)}
                className="inline-flex min-h-[40px] items-center rounded-[10px] bg-pr px-3.5 py-1.5 text-[12px] font-bold text-ink transition-colors hover:bg-pr-hover"
              >
                {invite.actionLabel || "Lihat detail"}
              </Link>
              <button
                type="button"
                onClick={() => onDismiss(true)}
                className="inline-flex min-h-[40px] items-center rounded-[10px] border border-ctrl-border bg-field px-3.5 py-1.5 text-[12px] font-bold text-ink transition-colors hover:bg-soft"
              >
                Tutup
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi ajakan"
            onClick={() => onDismiss(true)}
            className="inline-flex h-10 w-10 -mr-1.5 -mt-1.5 shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-soft hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Indikator gestur geser untuk mobile */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line sm:hidden"
        />
      </div>
    </div>
  );
}
