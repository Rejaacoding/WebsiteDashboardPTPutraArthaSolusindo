import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

export function AppModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-lg",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        onClick={(event) => event.stopPropagation()}
        className={`w-full ${maxWidthClass} overflow-hidden rounded-2xl border border-[#E7E0D8] bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E7E0D8] px-5 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-base font-semibold leading-6 text-[#1C1917]"
            >
              {title}
            </h2>
            {subtitle && (
              <p
                id={subtitleId}
                className="mt-0.5 text-sm text-[#57534E]"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Tutup dialog"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-[#F5F1EC] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[calc(100vh-8.5rem)] overflow-y-auto px-5 py-4">
          {children}
        </div>
      </div>
    </div>
  );
}
