import type React from "react";

export type StatusTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"
  | "accent";

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "bg-[#d6f3e0] text-[#0d5a2c]",
  warning: "bg-[#ffe8bd] text-[#6a3800]",
  danger: "bg-[#fddede] text-[#9a1b1b]",
  info: "bg-[#dbeafe] text-[#1e40af]",
  accent: "bg-[#ff6410] text-[#17110c]",
  neutral: "bg-[#ffe6d2] text-[#17110c]",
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
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold leading-none ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
