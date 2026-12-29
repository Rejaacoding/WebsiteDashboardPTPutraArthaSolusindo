import type { ReactNode } from "react";
import { AppModal } from "./AppModal";

export interface PanicAlertModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  message: ReactNode;
  detail?: ReactNode;
  primaryLabel?: string;
  onPrimaryAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export function PanicAlertModal({
  open,
  onClose,
  title,
  message,
  detail,
  primaryLabel = "Mengerti",
  onPrimaryAction,
  secondaryLabel,
  onSecondaryAction,
}: PanicAlertModalProps) {
  return (
    <AppModal
      open={open}
      onClose={onClose}
      title={title}
      maxWidthClass="max-w-[440px]"
    >
      <div className="pas-pop-modal py-2 text-center">
        <img
          src="/brand/maskotpanik-v4.webp"
          alt="Ilustrasi peringatan"
          width={296}
          height={283}
          className="mx-auto h-auto w-[144px] object-contain"
        />
        <div className="mt-2 text-[15px] leading-relaxed text-muted">
          {message}
        </div>
        {detail && (
          <div className="mt-3 rounded-[12px] border border-line bg-field px-3.5 py-2.5 text-left text-xs text-ink">
            {detail}
          </div>
        )}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2.5 text-[14px] font-bold text-ink transition-colors hover:bg-soft"
            >
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onPrimaryAction || onClose}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[12px] bg-pr px-4 py-2.5 text-[14px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover"
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </AppModal>
  );
}
