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
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <img
            src="/logo-pas.jpg"
            alt="Logo PT Putra Artha Solusindo"
            width={44}
            height={44}
            className="h-11 w-11 rounded-lg object-contain border border-slate-100 bg-white p-1"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">
              PT Putra Artha Solusindo
            </p>
            <h1 className="text-lg font-semibold text-slate-900">
              Dasboard Manajemen
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-500">
          Masuk menggunakan akun Karyawan atau Direktur.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              placeholder="nama@pas.local"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              placeholder="Masukkan password"
            />
          </div>

          {errorMessage && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Memproses..." : "Masuk"}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-600">Akun Simulasi Pengembangan:</p>
          <p>Karyawan: adit@pas.local / demo123</p>
          <p>Direktur: hanif@pas.local / demo123</p>
        </div>
      </div>
    </div>
  );
}