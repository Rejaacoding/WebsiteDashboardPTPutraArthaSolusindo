import { useEffect } from "react";
import { Headset } from "lucide-react";
import { Link } from "react-router-dom";
import { AuthHeroPanel } from "../components/auth/AuthHeroPanel";

export function ResetPasswordPage() {
  useEffect(() => {
    document.title = "Atur ulang kata sandi | PT Putra Artha Solusindo";
  }, []);

  return (
    <main className="flex min-h-[560px] w-full flex-col bg-bg text-ink min-[960px]:h-screen min-[960px]:flex-row">
      <section
        aria-label="Atur ulang kata sandi"
        className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto px-5 py-6 sm:px-8"
      >
        <div
          className="flex w-full max-w-[400px] flex-col"
          style={{ gap: "clamp(14px, 2.4vh, 22px)" }}
        >
          <div className="flex items-center gap-3">
            <img
              src="/brand/fox-logo-112.png"
              alt="PT Putra Artha Solusindo"
              width={56}
              height={56}
              className="shrink-0 object-contain"
              style={{
                width: "clamp(44px, 7vh, 56px)",
                height: "clamp(44px, 7vh, 56px)",
              }}
            />
            <span
              className="font-extrabold leading-tight tracking-tight text-ink"
              style={{ fontSize: "clamp(15px, 1.4vw, 18px)" }}
            >
              PT Putra Artha Solusindo
            </span>
          </div>

          <h1
            className="font-extrabold leading-[1.12] tracking-[-0.02em] text-ink"
            style={{ fontSize: "clamp(28px, 4.4vh, 36px)" }}
          >
            Atur ulang kata sandi
          </h1>

          <div
            className="flex items-start gap-4 rounded-[20px] bg-pr text-ink shadow-login-note"
            style={{ padding: "clamp(16px, 3vh, 24px)" }}
          >
            <div
              className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[16px] bg-white text-ink"
              aria-hidden="true"
            >
              <Headset className="h-7 w-7" strokeWidth={2} />
            </div>
            <p
              className="font-extrabold leading-[1.3] text-ink"
              style={{ fontSize: "clamp(18px, 2.6vh, 22px)" }}
            >
              Segera hubungi admin IT untuk mereset kata sandi Anda.
            </p>
          </div>

          <p className="text-center text-[16px] text-muted">
            Ingat kata sandimu?{" "}
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center font-extrabold text-pr-text underline-offset-4 hover:underline"
            >
              Kembali ke Masuk
            </Link>
          </p>
        </div>
      </section>

      <AuthHeroPanel variant="reset" />
    </main>
  );
}
