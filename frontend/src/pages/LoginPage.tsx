import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, ChevronDown, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { apiRequest, saveSession } from "../lib/api";
import type { UserProfile } from "../types/api";

interface LoginPageProps {
  onLoginSuccess: (user: UserProfile) => void;
}

const FLOATING_SILHOUETTES = [
  { left: "10%", top: "10%", size: 56, delay: "0s" },
  { left: "44%", top: "18%", size: 40, delay: "-4s" },
  { left: "14%", top: "48%", size: 46, delay: "-7s" },
  { left: "78%", top: "78%", size: 60, delay: "-2s" },
] as const;

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState("adit@pas.local");
  const [password, setPassword] = useState("demo123");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Masuk ke Dashboard | PT Putra Artha Solusindo";
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Email dan password wajib diisi.");
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const result = await apiRequest<{ token: string; user: UserProfile }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email: trimmedEmail, password }),
        }
      );

      saveSession(result.token, result.user);
      onLoginSuccess(result.user);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal masuk ke sistem."
      );
    } finally {
      setLoading(false);
    }
  }

  function applySimulationAccount(targetEmail: string) {
    setEmail(targetEmail);
    setPassword("demo123");
    setErrorMessage(null);
  }

  return (
    <main className="flex min-h-screen w-full flex-col bg-white text-ink min-[900px]:flex-row">
      <section
        aria-label="Masuk ke dashboard"
        className="flex min-w-0 flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:px-12"
      >
        <div className="w-full max-w-[438px]">
          <div className="mb-7 flex items-center gap-3">
            <img
              src="/brand/fox-logo.png"
              alt="PT Putra Artha Solusindo"
              width={60}
              height={60}
              className="h-[60px] w-[60px] shrink-0 object-contain"
            />
            <span className="text-[18px] font-extrabold leading-tight tracking-tight text-ink">
              PT Putra Artha Solusindo
            </span>
          </div>

          <h1 className="text-[30px] font-extrabold leading-[1.12] tracking-[-0.02em] text-ink sm:text-[36px]">
            Masuk ke Dashboard
          </h1>
          <p className="mt-2 text-[15px] text-muted">
            Satu pintu untuk pantau kerja kamu
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-[12px] font-bold text-ink"
              >
                Email
              </label>
              <div className="mt-1.5 flex min-h-[54px] items-center gap-3 rounded-[14px] border border-line bg-field px-4 transition-colors focus-within:border-ink focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-ink">
                <Mail
                  className="h-5 w-5 shrink-0 text-muted"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(errorMessage)}
                  aria-describedby={errorMessage ? "login-error" : undefined}
                  className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink placeholder:text-placeholder focus:outline-none"
                  placeholder="nama@pas.local"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[12px] font-bold text-ink"
              >
                Password
              </label>
              <div className="mt-1.5 flex min-h-[54px] items-center gap-2 rounded-[14px] border border-line bg-field pl-4 pr-1.5 transition-colors focus-within:border-ink focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-ink">
                <Lock
                  className="h-5 w-5 shrink-0 text-muted"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(errorMessage)}
                  aria-describedby={errorMessage ? "login-error" : undefined}
                  className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink placeholder:text-placeholder focus:outline-none"
                  placeholder="Masukkan password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? "Sembunyikan password" : "Tampilkan password"
                  }
                  aria-pressed={showPassword}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-soft hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                id="login-error"
                role="alert"
                className="flex items-start gap-2.5 rounded-[12px] border border-nt/25 bg-err px-3.5 py-3 text-[13px] font-semibold text-nt"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[54px] w-full rounded-[14px] bg-pr px-5 py-3 text-[15px] font-extrabold text-ink shadow-primary-cta transition-all hover:-translate-y-0.5 hover:bg-pr-hover active:translate-y-0 disabled:translate-y-0 disabled:opacity-60"
            >
              {loading ? "Memproses..." : "Masuk"}
            </button>
          </form>

          <details className="group mt-6 rounded-[14px] border border-line bg-field px-4 py-1.5 text-[13px] text-muted">
            <summary className="flex min-h-[44px] list-none items-center justify-between gap-2 font-bold text-ink [&::-webkit-details-marker]:hidden">
              <span>Akun Simulasi Pengembangan</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="space-y-2.5 border-t border-line/70 pb-2.5 pt-3">
              <p className="text-[12px] leading-relaxed text-muted">
                Pilih salah satu akun uji untuk mengisi email dan password
                (<span className="font-semibold text-ink">demo123</span>) secara
                otomatis.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => applySimulationAccount("adit@pas.local")}
                  className="flex min-h-[44px] flex-col items-start justify-center rounded-[12px] border border-line bg-card px-3 py-2 text-left transition-colors hover:border-pr hover:bg-soft/60"
                >
                  <span className="text-[12px] font-bold text-ink">
                    Isi Karyawan
                  </span>
                  <span className="text-[11px] text-muted">
                    adit@pas.local
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => applySimulationAccount("hanif@pas.local")}
                  className="flex min-h-[44px] flex-col items-start justify-center rounded-[12px] border border-line bg-card px-3 py-2 text-left transition-colors hover:border-pr hover:bg-soft/60"
                >
                  <span className="text-[12px] font-bold text-ink">
                    Isi Direktur
                  </span>
                  <span className="text-[11px] text-muted">
                    hanif@pas.local
                  </span>
                </button>
              </div>
            </div>
          </details>
        </div>
      </section>

      <aside
        aria-label="Ilustrasi maskot PT Putra Artha Solusindo"
        className="relative m-3.5 hidden min-h-[600px] min-w-0 flex-[1.05] overflow-hidden rounded-[28px] min-[900px]:flex lg:flex-[1.1]"
        style={{
          background: "linear-gradient(170deg, #ffe3cb, #ffbf8c)",
        }}
      >
        {FLOATING_SILHOUETTES.map((item, idx) => (
          <img
            key={idx}
            src="/brand/fox-logo.png"
            alt=""
            aria-hidden="true"
            width={item.size}
            height={item.size}
            className="pas-sidebar-fox pointer-events-none absolute select-none opacity-[0.16]"
            style={{
              left: item.left,
              top: item.top,
              width: `${item.size}px`,
              height: `${item.size}px`,
              animationDelay: item.delay,
            }}
          />
        ))}

        <div className="pas-stagger-in absolute right-[5%] top-[8%] flex flex-col items-center xl:right-[7%] xl:top-[10%]">
          <div className="relative mb-3.5 whitespace-nowrap rounded-[18px] bg-white px-4 py-3 text-[15px] font-bold text-ink shadow-popover">
            <span>Pantau kerjamu sekarang</span>
            <span
              aria-hidden="true"
              className="absolute -bottom-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 rounded-[3px] bg-white"
            />
          </div>
          <img
            src="/brand/login-board-fox.png"
            alt="Maskot rubah menunjuk papan"
            width={478}
            height={348}
            fetchPriority="high"
            className="h-auto w-[210px] drop-shadow-[0_12px_14px_rgba(120,50,0,0.25)] xl:w-[290px]"
          />
        </div>

        <div
          className="pas-stagger-in absolute bottom-[8%] left-[5%] flex flex-col items-center xl:bottom-auto xl:left-[7%] xl:top-[44%]"
          style={{ animationDelay: "0.12s" }}
        >
          <div className="relative mb-3.5 whitespace-nowrap rounded-[18px] bg-white px-4 py-3 text-[15px] font-bold text-ink shadow-popover">
            <span>Semangat kerja!</span>
            <span
              aria-hidden="true"
              className="absolute -bottom-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 rounded-[3px] bg-white"
            />
          </div>
          <img
            src="/brand/login-laptop-fox.png"
            alt="Maskot rubah dengan laptop"
            width={384}
            height={384}
            fetchPriority="high"
            className="h-auto w-[200px] drop-shadow-[0_12px_14px_rgba(120,50,0,0.25)] xl:w-[265px]"
          />
        </div>
      </aside>
    </main>
  );
}
