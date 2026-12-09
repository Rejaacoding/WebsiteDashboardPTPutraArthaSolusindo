import type { ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

export function LoadingCardSkeleton({
  rows = 3,
  label = "Memuat data...",
  className = "",
}: {
  rows?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`rounded-[18px] border border-line bg-card p-5 ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>
      <div className="mb-4 h-5 w-40 animate-pulse rounded-lg bg-soft" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-11 w-full animate-pulse rounded-[12px] bg-field"
          />
        ))}
      </div>
    </div>
  );
}

export function EmptyStateCard({
  icon,
  title,
  description,
  action,
  className = "",
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-[18px] border border-line bg-card px-5 py-10 text-center ${className}`.trim()}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[14px] bg-soft text-ink">
        {icon}
      </div>
      <h3 className="text-base font-bold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorAlert({
  message,
  onRetry,
  retryLabel = "Coba lagi",
  className = "",
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#9a1b1b]/20 bg-[#fddede] px-4 py-3 text-[#9a1b1b] ${className}`.trim()}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="text-sm font-semibold leading-snug">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[12px] border border-[#9a1b1b]/30 bg-card px-3.5 py-2 text-xs font-bold text-[#9a1b1b] transition-colors hover:bg-[#fff5f5]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}
