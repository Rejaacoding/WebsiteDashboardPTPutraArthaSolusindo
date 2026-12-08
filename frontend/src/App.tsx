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
  Receipt,
  LayoutDashboard,
  Users,
  ShieldCheck,
  FileSpreadsheet,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import {
  apiRequest,
  clearSession,
  getStoredToken,
  getStoredUser,
} from "./lib/api";
import type { UserProfile } from "./types/api";
import { UserAvatar } from "./components/ui/UserAvatar";
import { LoginPage } from "./pages/LoginPage";
import { KalenderKaryawanPage } from "./pages/karyawan/KalenderKaryawanPage";
import { AjukanJadwalPage } from "./pages/karyawan/AjukanJadwalPage";
import { LaporanKerjaPage } from "./pages/karyawan/LaporanKerjaPage";
import { AjukanKlaimPage } from "./pages/karyawan/AjukanKlaimPage";
import { KlaimSayaPage } from "./pages/karyawan/KlaimSayaPage";
import { ProfilKaryawanPage } from "./pages/karyawan/ProfilKaryawanPage";
import { RingkasanDirekturPage } from "./pages/direktur/RingkasanDirekturPage";
import { PersetujuanPage } from "./pages/direktur/PersetujuanPage";
import { LaporanTimPage } from "./pages/direktur/LaporanTimPage";
import { KlaimTimPage } from "./pages/direktur/KlaimTimPage";
import { KalenderTimPage } from "./pages/direktur/KalenderTimPage";

interface NavItem {
  path: string;
  label: string;
  icon: typeof Calendar;
  matchPaths?: string[];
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const karyawanMenus: NavItem[] = [
    { path: "/karyawan/kalender", label: "Kalender", icon: Calendar },
    { path: "/karyawan/ajukan-jadwal", label: "Pengajuan", icon: FilePlus },
    { path: "/karyawan/laporan-kerja", label: "Work report", icon: FileCheck2 },
    {
      path: "/karyawan/klaim-saya",
      label: "Klaim",
      icon: Receipt,
      matchPaths: ["/karyawan/klaim-saya", "/karyawan/ajukan-klaim"],
    },
  ];

  const direkturMenus: NavItem[] = [
    { path: "/direktur/persetujuan", label: "Persetujuan", icon: ShieldCheck },
    { path: "/direktur/kalender-tim", label: "Kalender tim", icon: Users },
    { path: "/direktur/klaim", label: "Klaim & transfer", icon: Receipt },
    {
      path: "/direktur/laporan-tim",
      label: "Work report tim",
      icon: FileSpreadsheet,
    },
    { path: "/direktur/ringkasan", label: "Rekap", icon: LayoutDashboard },
  ];

  const menus = user.role === "karyawan" ? karyawanMenus : direkturMenus;
  const isProfileActive = location.pathname === "/karyawan/profil";
  const showLabels = mobileMenuOpen || !collapsed;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#FAF8F6] text-[#1C1917]">
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-[#1C1917]/40 backdrop-blur-[1px] md:hidden"
        />
      )}

      <aside
        aria-label="Navigasi samping"
        className={`${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } ${
          collapsed ? "md:w-[76px]" : "md:w-64"
        } fixed inset-y-0 left-0 z-50 flex h-full w-64 shrink-0 flex-col overflow-hidden border-r border-orange-200/70 bg-gradient-to-b from-orange-50/90 via-orange-50/45 to-white/95 backdrop-blur-sm transition-[transform,width] duration-200 md:relative md:z-auto md:translate-x-0`}
      >
        {showLabels && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 select-none overflow-hidden"
          >
            <img
              src="/logoindustri.jpg"
              alt=""
              width={72}
              height={72}
              className="absolute -right-3 top-20 h-[72px] w-[72px] rotate-12 object-contain opacity-[0.06] mix-blend-multiply"
            />
            <img
              src="/logoindustri.jpg"
              alt=""
              width={72}
              height={72}
              className="absolute -left-4 top-1/2 h-[72px] w-[72px] -translate-y-1/2 -rotate-12 object-contain opacity-[0.06] mix-blend-multiply"
            />
            <img
              src="/logoindustri.jpg"
              alt=""
              width={72}
              height={72}
              className="absolute bottom-20 right-2 h-[72px] w-[72px] rotate-6 object-contain opacity-[0.06] mix-blend-multiply"
            />
          </div>
        )}

        <div
          className={`relative z-10 flex items-center border-b border-orange-200/60 py-3.5 ${
            showLabels ? "justify-between gap-2 px-3.5" : "flex-col gap-2 px-2"
          }`}
        >
          <div
            className={`flex min-w-0 items-center ${
              showLabels ? "gap-2.5" : "justify-center"
            }`}
          >
            <img
              src="/logoindustri.jpg"
              alt="Logo PT Putra Artha Solusindo"
              width={40}
              height={40}
              className={`${
                showLabels ? "h-10 w-10" : "h-9 w-9"
              } shrink-0 rounded-lg border border-orange-200/70 bg-white object-contain p-0.5 shadow-xs`}
            />
            {showLabels && (
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold leading-tight text-[#1C1917]">
                  Dashboard Manajemen
                </h2>
                <p className="truncate text-xs text-stone-500">
                  PT Putra Artha Solusindo
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Buka sidebar" : "Tutup sidebar"}
            title={collapsed ? "Buka sidebar" : "Tutup sidebar"}
            onClick={() => setCollapsed((prev) => !prev)}
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-orange-100/70 hover:text-[#1C1917] md:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            aria-label="Tutup navigasi"
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-orange-100/70 hover:text-[#1C1917] md:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          aria-label="Menu utama"
          className={`relative z-10 flex-1 space-y-1 overflow-y-auto py-3 ${
            showLabels ? "px-2.5" : "px-2"
          }`}
        >
          {menus.map((item) => {
            const Icon = item.icon;
            const active = item.matchPaths
              ? item.matchPaths.includes(location.pathname)
              : location.pathname === item.path;

            return (
              <Link
                key={item.path}
                to={item.path}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex min-h-[40px] items-center rounded-r-lg rounded-l-sm py-2 text-sm transition-colors ${
                  showLabels ? "gap-2.5 px-3" : "justify-center px-2"
                } ${
                  active
                    ? "border-l-2 border-orange-600 bg-orange-100/80 font-semibold text-orange-900"
                    : "border-l-2 border-transparent font-medium text-[#57534E] hover:bg-white/75 hover:text-[#1C1917]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-orange-700" : "text-[#78716C]"
                  }`}
                  aria-hidden="true"
                />
                {showLabels && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="relative z-10 mt-auto border-t border-orange-200/60 p-2.5">
          {showLabels ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-orange-200/60 bg-white/85 p-1.5 backdrop-blur-xs">
              {user.role === "karyawan" ? (
                <Link
                  to="/karyawan/profil"
                  title="Profil & Rekening"
                  aria-label={`Profil ${user.full_name}`}
                  aria-current={isProfileActive ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors ${
                    isProfileActive
                      ? "bg-orange-50 text-orange-800"
                      : "hover:bg-[#F5F1EC]"
                  }`}
                >
                  <UserAvatar name={user.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1C1917]">
                      {user.full_name}
                    </p>
                    <p
                      className={`truncate text-[11px] ${
                        isProfileActive
                          ? "font-medium text-orange-800"
                          : "text-[#57534E]"
                      }`}
                    >
                      {user.jabatan || "Profil & Rekening"}
                    </p>
                  </div>
                </Link>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5">
                  <UserAvatar name={user.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1C1917]">
                      {user.full_name}
                    </p>
                    <p className="truncate text-[11px] text-[#57534E]">
                      Direktur
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={onLogout}
                title="Keluar"
                aria-label="Keluar"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              {user.role === "karyawan" ? (
                <Link
                  to="/karyawan/profil"
                  title={`${user.full_name} - Profil & Rekening`}
                  aria-label={`Profil ${user.full_name}`}
                  aria-current={isProfileActive ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                    isProfileActive
                      ? "border-orange-300 bg-orange-100/80"
                      : "border-transparent hover:bg-white/80"
                  }`}
                >
                  <UserAvatar name={user.full_name} size="sm" />
                </Link>
              ) : (
                <div
                  title={`${user.full_name} (Direktur)`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
                >
                  <UserAvatar name={user.full_name} size="sm" />
                </div>
              )}

              <button
                type="button"
                onClick={onLogout}
                title="Keluar"
                aria-label="Keluar"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#57534E] transition-colors hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E7E0D8] bg-white px-3 py-2 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Buka navigasi"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E7E0D8] bg-white text-[#1C1917] transition-colors hover:bg-[#F5F1EC]"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <img
              src="/logoindustri.jpg"
              alt="Logo PT Putra Artha Solusindo"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-md border border-[#E7E0D8] bg-white object-contain"
            />
            <span className="truncate text-sm font-bold text-[#1C1917]">
              Dashboard Manajemen
            </span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#E7E0D8] bg-white px-3 py-2 text-xs font-semibold text-[#57534E] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {children}
        </main>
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
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F6] px-4 text-sm font-medium text-[#57534E]">
        Memeriksa sesi pengguna...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={(loggedInUser) => setUser(loggedInUser)} />;
  }

  const defaultHome =
    user.role === "karyawan" ? "/karyawan/kalender" : "/direktur/ringkasan";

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
          <Route
            path="/karyawan/profil"
            element={
              user.role === "karyawan" ? (
                <ProfilKaryawanPage
                  user={user}
                  onProfileUpdated={(updated) => setUser(updated)}
                />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />

          {/* Rute Direktur */}
          <Route
            path="/direktur/ringkasan"
            element={
              user.role === "direktur" ? (
                <RingkasanDirekturPage />
              ) : (
                <Navigate to={defaultHome} replace />
              )
            }
          />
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
