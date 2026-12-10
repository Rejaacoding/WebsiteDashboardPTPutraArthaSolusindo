import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, ChevronDown, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { AuthHeroPanel } from "../components/auth/AuthHeroPanel";
import { apiRequest, saveSession } from "../lib/api";
import type { UserProfile } from "../types/api";

interface LoginPageProps {
  onLoginSuccess: (user: UserProfile) => void;
}

const REMEMBERED_EMAIL_KEY = "pas_remembered_email";

function readRememberedEmail(): string | null {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY);
  } catch {
    return null;
  }
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState(() => readRememberedEmail() || "adit@pas.local");
  const [password, setPassword] = useState("demo123");
  const [rememberMe, setRememberMe] = useState(() => Boolean(readRememberedEmail()));
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Masuk ke Kantor | PT Putra Artha Solusindo";
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim();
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
        // Ignore storage quota errors in restricted browser modes.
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

  function applySimulationAccount(targetEmail: string) {
    setEmail(targetEmail);
    setPassword("demo123");
    setErrorMessage(null);
  }

  function handleRememberChange(checked: boolean) {
    setRememberMe(checked);
    try {
      if (!checked) {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      } else if (email.trim()) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
      }
    } catch {
      // Ignore storage errors.
    }
  }

  return (
    <main className="flex min-h-[560px] w-full flex-col bg-bg text-ink min-[960px]:h-screen min-[960px]:flex-row">
      <section
        aria-label="Masuk ke Kantor"
        className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto px-5 py-6 sm:px-8"
      >
        <div
          className="flex w-full max-w-[400px] flex-col"
          style={{ gap: "clamp(10px, 2vh, 18px)" }}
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

          <div>
            <h1
              className="font-extrabold leading-[1.12] tracking-[-0.02em] text-ink"
              style={{ fontSize: "clamp(28px, 4.4vh, 36px)" }}
            >
              Masuk ke Kantor
            </h1>
            <p className="mt-1.5 text-[16px] text-muted">
              Satu pintu untuk pantau kerja kamu
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex flex-col"
            style={{ gap: "clamp(10px, 1.8vh, 16px)" }}
            noValidate
          >
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-[14px] font-bold text-ink"
              >
                Email
              </label>
              <div
                className="flex items-center gap-3 rounded-[16px] border border-ctrl-border bg-field-login px-[18px] transition-all focus-within:border-pr focus-within:shadow-[0_0_0_3px_rgba(255,100,16,0.18)]"
                style={{ height: "clamp(48px, 7vh, 56px)" }}
              >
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
              <div
                className="flex items-center gap-2 rounded-[16px] border border-ctrl-border bg-field-login pl-[18px] pr-2 transition-all focus-within:border-pr focus-within:shadow-[0_0_0_3px_rgba(255,100,16,0.18)]"
                style={{ height: "clamp(48px, 7vh, 56px)" }}
              >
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
                className="inline-flex min-h-[44px] items-center gap-2.5 text-[14px] font-semibold text-ink"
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
                className="inline-flex min-h-[44px] items-center text-[14px] font-bold text-pr-text underline-offset-4 hover:underline"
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
              className="w-full rounded-[16px] bg-pr px-5 text-[17px] font-extrabold text-ink shadow-primary-cta transition-all hover:-translate-y-0.5 hover:bg-pr-hover active:translate-y-0 disabled:translate-y-0 disabled:opacity-60"
              style={{ height: "clamp(48px, 7vh, 56px)" }}
            >
              {loading ? "Memproses..." : "Masuk"}
            </button>
          </form>

          <details className="group rounded-[16px] border border-ctrl-border bg-field-login px-4 py-1 text-[14px] text-muted">
            <summary className="flex min-h-[44px] list-none items-center justify-between gap-2 font-bold text-ink [&::-webkit-details-marker]:hidden">
              <span>Akun Simulasi Pengembangan</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="space-y-2.5 border-t border-line pb-3 pt-2.5">
              <p className="text-[13px] leading-relaxed text-muted">
                Pilih salah satu akun uji untuk mengisi email dan kata sandi (
                <span className="font-semibold text-ink">demo123</span>) secara
                otomatis.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => applySimulationAccount("adit@pas.local")}
                  className="flex min-h-[44px] flex-col items-start justify-center rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-left transition-colors hover:border-pr hover:bg-soft/70"
                >
                  <span className="text-[13px] font-bold text-ink">
                    Isi Karyawan
                  </span>
                  <span className="text-[12px] text-muted">adit@pas.local</span>
                </button>
                <button
                  type="button"
                  onClick={() => applySimulationAccount("hanif@pas.local")}
                  className="flex min-h-[44px] flex-col items-start justify-center rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-left transition-colors hover:border-pr hover:bg-soft/70"
                >
                  <span className="text-[13px] font-bold text-ink">
                    Isi Direktur
                  </span>
                  <span className="text-[12px] text-muted">
                    hanif@pas.local
                  </span>
                </button>
              </div>
            </div>
          </details>
        </div>
      </section>

      <AuthHeroPanel variant="login" />
    </main>
  );
}
