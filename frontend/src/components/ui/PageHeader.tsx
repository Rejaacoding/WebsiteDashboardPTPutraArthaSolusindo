import type { ReactNode } from "react";
import { MascotSprite, type MascotFrame } from "./MascotSprite";

export function PageHeader({
  title,
  subtitle,
  mascot,
  actions,
  variant = "default",
}: {
  title: string;
  subtitle?: string;
  mascot: MascotFrame;
  actions?: ReactNode;
  variant?: "default" | "dashboard";
}) {
  const headingClass =
    variant === "dashboard"
      ? "text-[30px] font-extrabold leading-[1.12] tracking-[-0.5px] text-ink sm:text-[42px]"
      : "text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] text-ink sm:text-[34px]";

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className={headingClass}>{title}</h1>
        {subtitle && (
          <p
            className={
              variant === "dashboard"
                ? "mt-1 text-[18px] font-semibold leading-[1.35] text-ink sm:text-[20px]"
                : "mt-1 text-[16px] leading-[1.4] text-muted"
            }
          >
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {actions}
        <MascotSprite
          frame={mascot}
          size="lg"
          className="hidden sm:inline-block"
        />
      </div>
    </div>
  );
}
