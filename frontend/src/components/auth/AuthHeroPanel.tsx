import { useEffect, useState } from "react";

interface AuthHeroPanelProps {
  variant: "login" | "reset";
}

function useIsDesktopHero(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 960px)").matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 960px)");
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

export function AuthHeroPanel({ variant }: AuthHeroPanelProps) {
  const isDesktop = useIsDesktopHero();
  if (!isDesktop) return null;

  return (
    <>
      <div
        aria-hidden="true"
        className="flex w-[164px] shrink-0 flex-col items-center justify-between py-5 pl-1 pr-2 xl:w-[186px]"
      >
        <div className="pas-bob-login flex w-full flex-col items-center">
          <div className="pas-pop-bubble relative mb-2.5 whitespace-nowrap rounded-[14px] border border-line bg-white px-3 py-1.5 text-[12px] font-bold text-ink shadow-[0_8px_20px_rgba(60,25,0,0.14)]">
            <span>Semangat kerja!</span>
            <span
              aria-hidden="true"
              className="absolute -bottom-[6px] left-1/2 h-[12px] w-[12px] -translate-x-1/2 rotate-45 border-b border-r border-line bg-white"
            />
          </div>
          <img
            src="/brand/login-laptop-fox-opt.png"
            alt=""
            width={240}
            height={240}
            decoding="async"
            className="h-auto w-[104px] drop-shadow-[0_8px_12px_rgba(120,50,0,0.2)] xl:w-[118px]"
          />
        </div>

        <div
          className="pas-bob-login flex w-full flex-col items-center"
          style={{ animationDelay: "-2s" }}
        >
          <div
            className="pas-pop-bubble relative mb-2.5 whitespace-nowrap rounded-[14px] border border-line bg-white px-2.5 py-1.5 text-[12px] font-bold text-ink shadow-[0_8px_20px_rgba(60,25,0,0.14)]"
            style={{ animationDelay: "0.7s" }}
          >
            <span>Pantau kerjamu sekarang</span>
            <span
              aria-hidden="true"
              className="absolute -bottom-[6px] left-1/2 h-[12px] w-[12px] -translate-x-1/2 rotate-45 border-b border-r border-line bg-white"
            />
          </div>
          <img
            src="/brand/login-board-fox-opt.png"
            alt=""
            width={280}
            height={204}
            decoding="async"
            className="h-auto w-[118px] drop-shadow-[0_8px_12px_rgba(120,50,0,0.2)] xl:w-[134px]"
          />
        </div>
      </div>

      <aside
        aria-label={
          variant === "login"
            ? "Dokumentasi lapangan PT Putra Artha Solusindo"
            : "Dokumentasi lapangan dan bantuan kata sandi PT Putra Artha Solusindo"
        }
        className="relative my-[14px] mr-[14px] min-w-0 flex-[1.08] overflow-hidden rounded-[28px] bg-sb1"
      >
        <img
          src="/brand/assetpas-hero.jpg"
          alt="Dokumentasi pekerjaan lapangan tim PT Putra Artha Solusindo"
          width={1200}
          height={960}
          fetchPriority="high"
          className="h-full w-full object-cover object-center"
        />
      </aside>
    </>
  );
}
