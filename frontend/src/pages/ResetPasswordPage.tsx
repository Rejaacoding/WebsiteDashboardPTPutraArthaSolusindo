import { useEffect } from "react";
import { ArrowLeft, Headphones } from "lucide-react";
import { Link } from "react-router-dom";
import { AuthCreativeStage } from "../components/auth/AuthCreativeStage";

export function ResetPasswordPage() {
  useEffect(() => {
    document.title = "Atur Ulang Kata Sandi | PT Putra Artha Solusindo";
  }, []);

  return (
    <main
      className="relative flex min-h-screen w-full flex-col overflow-hidden text-ink sm:items-center sm:justify-center sm:px-6 sm:py-6"
      style={{
        background: "linear-gradient(170deg, var(--sb1), var(--sb2))",
      }}
    >
<div className="relative z-10 sm:hidden">
        <AuthCreativeStage compact />
      </div>

      <section
        aria-label="Atur ulang kata sandi"
        className="pas-stagger-in relative z-20 flex flex-1 flex-col rounded-t-[28px] bg-white shadow-[0_-10px_30px_rgba(120,50,0,0.12)] sm:w-full sm:max-w-[448px] sm:flex-none sm:overflow-hidden sm:rounded-[28px] sm:shadow-[0_24px_60px_rgba(120,50,0,0.22)]"
      >
        <div className="hidden sm:block">
          <AuthCreativeStage />
        </div>

        <div className="flex flex-1 flex-col gap-5 px-6 pb-8 pt-7 sm:px-8 sm:pb-6 sm:pt-1">
          <div className="text-center">
            <h1 className="text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] text-ink sm:text-[30px]">
              Atur Ulang Kata Sandi
            </h1>
            <p className="mt-1.5 text-[15px] text-muted">
              Keamanan akun internal dikelola langsung oleh Admin IT kantor.
            </p>
          </div>

          <div className="flex items-start gap-3.5 rounded-[16px] border border-pr/40 bg-pr/15 p-4 text-ink">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-pr text-ink">
              <Headphones className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-[15px] font-bold leading-snug">
              Segera hubungi admin IT untuk mereset kata sandi Anda.
            </p>
          </div>

          <Link
            to="/login"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[16px] border border-ctrl-border bg-card px-5 text-[15px] font-bold text-ink transition-colors hover:bg-soft"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Masuk</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
