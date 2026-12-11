import { Calendar, ClipboardCheck, Receipt } from "lucide-react";

interface AuthCreativeStageProps {
  compact?: boolean;
}

export function AuthCreativeStage({ compact = false }: AuthCreativeStageProps) {
  return (
    <div
      className={
        compact
          ? "relative flex w-full flex-col items-center overflow-hidden px-5 pb-2 pt-5"
          : "relative flex w-full flex-col items-center overflow-hidden bg-gradient-to-b from-[#fff2e6] via-[#fff8f2] to-white px-6 pb-2 pt-6"
      }
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[76px] h-[156px] w-[264px] -translate-x-1/2 rounded-[58%_42%_52%_48%/55%_52%_48%_45%] bg-soft/85"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[112px] h-[106px] w-[180px] -translate-x-[25%] rounded-[58%_42%_52%_48%/55%_52%_48%_45%] bg-[#ffd5b4]/70"
      />

      {/* Brand Stack terpusat: Logo di atas, teks PT PUTRA ARTHA / SOLUSINDO tegas */}
      <div className="relative z-20 mx-auto mb-2 flex w-full flex-col items-center justify-center text-center">
        <img
          src="/brand/fox-logo-112.png"
          alt="PT Putra Artha Solusindo"
          width={42}
          height={42}
          className="mx-auto block h-10 w-10 object-contain drop-shadow-[0_4px_10px_rgba(255,100,16,0.22)]"
        />
        <p className="mt-2 text-center text-[12px] font-black uppercase leading-[1.3] tracking-[0.12em] text-ink">
          <span className="block">PT PUTRA ARTHA</span>
          <span className="block">SOLUSINDO</span>
        </p>
      </div>

      {/* Mascot Stage */}
      <div className="relative z-10 flex w-full max-w-[320px] items-center justify-center py-1">
        <div
          aria-hidden="true"
          className="pas-chip-float absolute left-3 top-2 grid h-10 w-10 place-items-center rounded-[13px] border border-line/80 bg-white text-pr-text shadow-[0_8px_18px_rgba(120,50,0,0.14)]"
          style={{ ["--r" as string]: "-8deg" }}
        >
          <Calendar className="h-[17px] w-[17px]" strokeWidth={2} />
        </div>

        <div
          aria-hidden="true"
          className="pas-chip-float absolute right-3 top-1 grid h-10 w-10 place-items-center rounded-[13px] border border-line/80 bg-white text-pr-text shadow-[0_8px_18px_rgba(120,50,0,0.14)]"
          style={{ ["--r" as string]: "9deg", animationDelay: "-1.8s" }}
        >
          <ClipboardCheck className="h-[17px] w-[17px]" strokeWidth={2} />
        </div>

        <div
          aria-hidden="true"
          className="pas-chip-float absolute bottom-2 right-6 grid h-9 w-9 place-items-center rounded-[11px] border border-line/80 bg-white text-pr-text shadow-[0_6px_16px_rgba(120,50,0,0.12)]"
          style={{ ["--r" as string]: "-6deg", animationDelay: "-3.2s" }}
        >
          <Receipt className="h-4 w-4" strokeWidth={2} />
        </div>

        <img
          src="/brand/maskotloginpage-opt.png?v=3"
          alt="Maskot PT Putra Artha Solusindo membawa laptop"
          width={302}
          height={360}
          fetchPriority="high"
          className="pas-bob-login relative z-10 h-auto w-[124px] object-contain drop-shadow-[0_10px_14px_rgba(120,50,0,0.2)] sm:w-[132px]"
        />
      </div>
    </div>
  );
}
