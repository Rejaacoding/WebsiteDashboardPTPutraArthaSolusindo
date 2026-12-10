import type React from "react";

export type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "accent";

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "bg-ok text-okt",
  warning: "bg-warn text-wat",
  danger: "bg-err text-nt",
  info: "bg-info text-infot",
  accent: "bg-pr text-ink",
  neutral: "bg-soft text-ink",
};

export function StatusPill({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-bold leading-none ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
