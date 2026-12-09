import type { ReactNode } from "react";
import { MascotSprite, type MascotFrame } from "./MascotSprite";

export function PageHeader({
  title,
  subtitle,
  mascot,
  actions,
}: {
  title: string;
  subtitle?: string;
  mascot: MascotFrame;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-extrabold tracking-tight text-ink sm:text-[26px]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {actions}
        <MascotSprite
          frame={mascot}
          size="lg"
          className="-my-3 hidden sm:inline-block"
        />
      </div>
    </div>
  );
}
