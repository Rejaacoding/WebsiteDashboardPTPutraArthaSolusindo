import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { AuthCreativeStage } from "../components/auth/AuthCreativeStage";
import { apiRequest, saveSession } from "../lib/api";
import type { UserProfile } from "../types/api";

interface LoginPageProps {
  onLoginSuccess: (user: UserProfile) => void;
}

const REMEMBERED_EMAIL_KEY = "pas_remembered_email";

const FLOATING_LOGOS: ReadonlyArray<{
  left: string;
  top: string;
  size: number;
  delay: string;
}> = [
  { left: "7%", top: "9%", size: 60, delay: "0s" },
  { left: "72%", top: "7%", size: 48, delay: "-3s" },
  { left: "86%", top: "28%", size: 66, delay: "-2s" },
  { left: "16%", top: "38%", size: 44, delay: "-5s" },
  { left: "8%", top: "68%", size: 54, delay: "-4s" },
  { left: "82%", top: "74%", size: 62, delay: "-1s" },
  { left: "28%", top: "86%", size: 52, delay: "-8s" },
  { left: "66%", top: "88%", size: 44, delay: "-6s" },
];

function readRememberedEmail(): string | null {
  try {
    const val = localStorage.getItem(REMEMBERED_EMAIL_KEY);
    return val ? val.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState(
    () => readRememberedEmail() || ""
  );
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(() =>
    Boolean(readRememberedEmail())
  );
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Masuk ke Kantor | PT Putra Artha Solusindo";
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMessage("Email dan kata sandi wajib diisi.");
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

      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBERED_EMAIL_KEY, trimmedEmail);
        } else {
          localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        }
      } catch {
        // Abaikan error penyimpanan pada mode privat browser.
      }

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

  function handleRememberChange(checked: boolean) {
    setRememberMe(checked);
    try {
      if (!checked) {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      } else if (email.trim()) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim().toLowerCase());
      }
    } catch {
      // Abaikan error penyimpanan.
    }
  }

  return (
    <main
      className="relative flex min-h-screen w-full flex-col overflow-hidden text-ink sm:items-center sm:justify-center sm:px-6 sm:py-6"
      style={{
        background: "linear-gradient(170deg, var(--sb1), var(--sb2))",
      }}
    >
      {/* Floating ambient brand logos */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {FLOATING_LOGOS.map((logo, idx) => (
          <img
            key={idx}
            src="/brand/fox-logo-112.png"
            alt=""
            width={logo.size}
            height={logo.size}
            className="pas-float-logo absolute opacity-[0.16]"
            style={{
              left: logo.left,
              top: logo.top,
              width: `${logo.size}px`,
              height: `${logo.size}px`,
              animationDelay: logo.delay,
            }}
          />
        ))}
      </div>
{/* Mobile Top Illustration Stage (visible < 640px) */}
      <div className="relative z-10 sm:hidden">
        <AuthCreativeStage compact />
      </div>

      {/* Card (Desktop: centered rounded card; Mobile: elevated bottom sheet) */}
      <section
        aria-label="Masuk ke Kantor"
        className="pas-stagger-in relative z-20 flex flex-1 flex-col rounded-t-[28px] bg-white shadow-[0_-10px_30px_rgba(120,50,0,0.12)] sm:w-full sm:max-w-[448px] sm:flex-none sm:overflow-hidden sm:rounded-[28px] sm:shadow-[0_24px_60px_rgba(120,50,0,0.22)]"
      >
        {/* Desktop Illustration Stage (visible >= 640px) */}
        <div className="hidden sm:block">
          <AuthCreativeStage />
        </div>

        <div className="flex flex-1 flex-col gap-4 px-6 pb-8 pt-7 sm:px-8 sm:pb-6 sm:pt-1">
          <div className="text-center">
            <h1 className="text-[26px] font-extrabold leading-[1.12] tracking-[-0.02em] text-ink sm:text-[30px]">
              Masuk ke Kantor
            </h1>
            <p className="mt-1.5 text-[15px] text-muted sm:text-[16px]">
              Satu pintu untuk pantau kerja kamu
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-3.5"
            noValidate
          >
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-[14px] font-bold text-ink"
              >
                Email
              </label>
              <div className="flex h-[48px] items-center gap-3 rounded-[16px] border border-ctrl-border bg-field-login px-4 transition-all focus-within:border-ink focus-within:shadow-[0_0_0_3px_rgba(255,100,16,0.18)] sm:h-[50px]">
                <Mail
                  className="h-5 w-5 shrink-0 text-muted"
                  strokeWidth={1.8}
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
                  className="min-w-0 flex-1 bg-transparent text-[16px] font-medium text-ink placeholder:text-placeholder-login focus:outline-none"
                  placeholder="nama@pas.local"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-[14px] font-bold text-ink"
              >
                Kata sandi
              </label>
              <div className="flex h-[48px] items-center gap-2 rounded-[16px] border border-ctrl-border bg-field-login pl-4 pr-1.5 transition-all focus-within:border-ink focus-within:shadow-[0_0_0_3px_rgba(255,100,16,0.18)] sm:h-[50px]">
                <Lock
                  className="h-5 w-5 shrink-0 text-muted"
                  strokeWidth={1.8}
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
                  className="min-w-0 flex-1 bg-transparent text-[16px] font-medium text-ink placeholder:text-placeholder-login focus:outline-none"
                  placeholder="Kata sandi"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  aria-pressed={showPassword}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-muted transition-colors hover:bg-soft hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff
                      className="h-5 w-5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <Eye
                      className="h-5 w-5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="login-remember"
                className="inline-flex min-h-[44px] items-center gap-2.5 text-[15px] font-semibold text-ink"
              >
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => handleRememberChange(e.target.checked)}
                  className="pas-check"
                />
                <span>Ingat saya</span>
              </label>

              <Link
                to="/atur-ulang-kata-sandi"
                className="inline-flex min-h-[44px] items-center text-[15px] font-bold text-pr-text underline underline-offset-4 hover:opacity-80"
              >
                Lupa kata sandi?
              </Link>
            </div>

            {errorMessage && (
              <div
                id="login-error"
                role="alert"
                className="flex items-start gap-2.5 rounded-[12px] border border-nt/25 bg-err px-3.5 py-3 text-[14px] font-semibold text-nt"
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
              className="min-h-[50px] w-full rounded-[16px] bg-pr px-5 text-[17px] font-extrabold text-ink shadow-[0_10px_24px_rgba(255,100,16,0.35)] transition-all hover:-translate-y-0.5 hover:bg-pr-hover hover:shadow-[0_14px_28px_rgba(255,100,16,0.42)] active:translate-y-0 disabled:translate-y-0 disabled:opacity-60"
            >
              {loading ? "Memproses..." : "Masuk"}
            </button>
          </form>
</div>
      </section>
    </main>
  );
}
