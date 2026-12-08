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
  FileCheck2,
  CalendarOff,
  Receipt,
  ClipboardCheck,
  Users,
  ShieldCheck,
  FileSpreadsheet,
  CalendarCheck2,
  LogOut,
  Menu,
  X,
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
import { LaporanKerjaPage } from "./pages/karyawan/LaporanKerjaPage";
import { AjukanCutiPage } from "./pages/karyawan/AjukanCutiPage";
import { AjukanKlaimPage } from "./pages/karyawan/AjukanKlaimPage";
import { KlaimSayaPage } from "./pages/karyawan/KlaimSayaPage";
import { PersetujuanPage } from "./pages/direktur/PersetujuanPage";
import { LaporanTimPage } from "./pages/direktur/LaporanTimPage";
import { KlaimTimPage } from "./pages/direktur/KlaimTimPage";
import { CutiTimPage } from "./pages/direktur/CutiTimPage";
import { KalenderTimPage } from "./pages/direktur/KalenderTimPage";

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const karyawanMenus = [
    { path: "/karyawan/kalender", label: "Kalender Kerja (W1)", icon: Calendar },
    { path: "/karyawan/ajukan-jadwal", label: "Ajukan Jadwal (W2)", icon: FilePlus },
    { path: "/karyawan/laporan-kerja", label: "Laporan Kerja (W4)", icon: FileCheck2 },
    { path: "/karyawan/ajukan-cuti", label: "Ajukan Cuti (W3)", icon: CalendarOff },
    { path: "/karyawan/ajukan-klaim", label: "Ajukan Klaim (W6)", icon: Receipt },
    { path: "/karyawan/klaim-saya", label: "Klaim Saya (W7)", icon: ClipboardCheck },
  ];

  const direkturMenus = [
    { path: "/direktur/persetujuan", label: "Persetujuan Jadwal (W8)", icon: ShieldCheck },
    { path: "/direktur/laporan-tim", label: "Laporan Kerja Tim (W9)", icon: FileSpreadsheet },
    { path: "/direktur/klaim", label: "Klaim Biaya (W10)", icon: Receipt },
    { path: "/direktur/cuti", label: "Persetujuan Cuti", icon: CalendarCheck2 },
    { path: "/direktur/kalender-tim", label: "Kalender Tim (W11)", icon: Users },
  ];

  const menus = user.role === "karyawan" ? karyawanMenus : direkturMenus;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`${
          mobileMenuOpen ? "fixed inset-y-0 left-0 z-40 block" : "hidden"
        } w-64 border-r border-slate-200 bg-white p-4 md:block`}
      >
        <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logoindustri.jpg"
              alt="Logo PT Putra Artha Solusindo"
              width={32}
              height={32}
              className="h-8 w-8 rounded border border-slate-100 bg-white object-contain"
            />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-600">
                PT Putra Artha Solusindo
              </p>
              <h2 className="text-xs font-bold text-slate-900">Dasboard Manajemen</h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup navigasi"
            onClick={() => setMobileMenuOpen(false)}
            className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100 md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1">
          {menus.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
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

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Buka navigasi"
              onClick={() => setMobileMenuOpen(true)}
              className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-sm text-slate-600">
              Masuk sebagai <strong className="text-slate-900">{user.full_name}</strong>{" "}
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">
                {user.role}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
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
            path="/karyawan/laporan-kerja"
            element={
              user.role === "karyawan" ? (
                <LaporanKerjaPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/karyawan/ajukan-cuti"
            element={
              user.role === "karyawan" ? (
                <AjukanCutiPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/karyawan/ajukan-klaim"
            element={
              user.role === "karyawan" ? (
                <AjukanKlaimPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/karyawan/klaim-saya"
            element={
              user.role === "karyawan" ? (
                <KlaimSayaPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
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
            path="/direktur/laporan-tim"
            element={
              user.role === "direktur" ? (
                <LaporanTimPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/direktur/klaim"
            element={
              user.role === "direktur" ? (
                <KlaimTimPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
          <Route
            path="/direktur/cuti"
            element={
              user.role === "direktur" ? (
                <CutiTimPage />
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