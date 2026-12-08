import { useState, type FormEvent } from "react";
import { apiRequest, saveSession } from "../lib/api";
import type { UserProfile } from "../types/api";

interface LoginPageProps {
  onLoginSuccess: (user: UserProfile) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState("adit@pas.local");
  const [password, setPassword] = useState("demo123");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    try {
      const result = await apiRequest<{ token: string; user: UserProfile }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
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

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F6] px-4 py-8">
      <div className="w-full max-w-md rounded-xl border border-[#E7E0D8] bg-white p-6 shadow-sm sm:p-7">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/logoindustri.jpg"
              alt="Logo PT Putra Artha Solusindo"
              width={48}
              height={48}
              className="h-12 w-12 shrink-0 rounded-lg border border-[#E7E0D8] bg-white object-contain p-0.5"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#C2410C]">
                PT Putra Artha Solusindo
              </p>
              <h1 className="text-lg font-bold leading-snug text-[#1C1917]">
                Dashboard Manajemen
              </h1>
            </div>
          </div>

          <img
            src="/mascots/login.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={80}
            height={80}
            className="h-20 w-20 shrink-0 object-contain"
          />
        </div>

        <p className="text-sm text-[#57534E]">
          Masuk menggunakan akun Karyawan atau Direktur untuk mengakses jadwal,
          work report, dan klaim biaya.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-[#1C1917]"
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20"
              placeholder="nama@pas.local"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-[#1C1917]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20"
              placeholder="Masukkan password"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800"
            >
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:opacity-50"
          >
            {loading ? "Memproses..." : "Masuk"}
          </button>
        </form>

        <div className="mt-5 space-y-1 rounded-lg border border-[#E7E0D8] bg-[#F5F1EC] px-3.5 py-2.5 text-xs text-[#57534E]">
          <p className="font-semibold text-[#1C1917]">
            Akun Simulasi Pengembangan
          </p>
          <p>Karyawan: adit@pas.local / demo123</p>
          <p>Direktur: hanif@pas.local / demo123</p>
        </div>
      </div>
    </div>
  );
}
