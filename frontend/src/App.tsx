import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
} from "react-router-dom";
import {
  Calendar,
  FilePlus,
  CalendarOff,
  Receipt,
  ClipboardCheck,
  Users,
  ShieldCheck,
  LogOut,
} from "lucide-react";
import {
  apiRequest,
  clearSession,
  getStoredToken,
  getStoredUser,
} from "./lib/api";
import type { UserProfile } from "./types/api";
import { LoginPage } from "./pages/LoginPage";
import { KalenderKaryawanPage } from "./pages/karyawan/KalenderKaryawanPage";
import { AjukanJadwalPage } from "./pages/karyawan/AjukanJadwalPage";
import { PersetujuanPage } from "./pages/direktur/PersetujuanPage";
import { KalenderTimPage } from "./pages/direktur/KalenderTimPage";

function PlaceholderScreen({ code, title }: { code: string; title: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <span className="inline-block rounded bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
        {code}
      </span>
      <h1 className="mt-2 text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-500">
        Akan dikerjakan pada Fase 3–5 setelah Demo 1 (Jadwal Kerja) selesai diuji.
      </p>
    </div>
  );
}

function DashboardLayout({
  user,
  onLogout,
  children,
}: {
  user: UserProfile;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const location = useLocation();

  const karyawanMenus = [
    { path: "/karyawan/kalender", label: "Kalender Kerja (W1)", icon: Calendar },
    { path: "/karyawan/ajukan-jadwal", label: "Ajukan Jadwal (W2)", icon: FilePlus },
    { path: "/karyawan/ajukan-cuti", label: "Ajukan Cuti (W3)", icon: CalendarOff },
    { path: "/karyawan/ajukan-klaim", label: "Ajukan Klaim (W6)", icon: Receipt },
    { path: "/karyawan/klaim-saya", label: "Klaim Saya (W7)", icon: ClipboardCheck },
  ];

  const direkturMenus = [
    { path: "/direktur/persetujuan", label: "Persetujuan (W8)", icon: ShieldCheck },
    { path: "/direktur/kalender-tim", label: "Kalender Tim (W11)", icon: Users },
  ];

  const menus = user.role === "karyawan" ? karyawanMenus : direkturMenus;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="w-64 border-r border-slate-200 bg-white p-4">
        <div className="mb-6 border-b border-slate-100 pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Internal System
          </p>
          <h2 className="text-sm font-bold text-slate-900">
            Dasboard Manajemen PTPutraArthaSolusindo
          </h2>
        </div>

        <nav className="space-y-1">
          {menus.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
          <div className="text-sm text-slate-600">
            Masuk sebagai <strong className="text-slate-900">{user.full_name}</strong>{" "}
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">
              {user.role}
            </span>
          </div>

          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() =>
    getStoredUser<UserProfile>()
  );
  const [checkingSession, setCheckingSession] = useState<boolean>(
    Boolean(getStoredToken())
  );

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingSession(false);
      return;
    }

    apiRequest<{ user: UserProfile }>("/api/auth/me")
      .then((res) => setUser(res.user))
      .catch(() => {
        clearSession();
        setUser(null);
      })
      .finally(() => setCheckingSession(false));
  }, []);

  function handleLogout() {
    clearSession();
    setUser(null);
  }

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Memeriksa sesi pengguna...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={(loggedInUser) => setUser(loggedInUser)} />;
  }

  const defaultHome =
    user.role === "karyawan" ? "/karyawan/kalender" : "/direktur/persetujuan";

  return (
    <BrowserRouter>
      <DashboardLayout user={user} onLogout={handleLogout}>
        <Routes>
          <Route path="/" element={<Navigate to={defaultHome} replace />} />

          {/* Rute Karyawan */}
          <Route
            path="/karyawan/kalender"
            element={
              user.role === "karyawan" ? (
                <KalenderKaryawanPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/karyawan/ajukan-jadwal"
            element={
              user.role === "karyawan" ? (
                <AjukanJadwalPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/karyawan/ajukan-cuti"
            element={<PlaceholderScreen code="W3" title="Ajukan Cuti" />}
          />
          <Route
            path="/karyawan/ajukan-klaim"
            element={<PlaceholderScreen code="W6" title="Ajukan Klaim Biaya" />}
          />
          <Route
            path="/karyawan/klaim-saya"
            element={<PlaceholderScreen code="W7" title="Daftar Klaim Saya" />}
          />

          {/* Rute Direktur */}
          <Route
            path="/direktur/persetujuan"
            element={
              user.role === "direktur" ? (
                <PersetujuanPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/direktur/kalender-tim"
            element={
              user.role === "direktur" ? (
                <KalenderTimPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />

          <Route path="*" element={<Navigate to={defaultHome} replace />} />
        </Routes>
      </DashboardLayout>
    </BrowserRouter>
  );
}
