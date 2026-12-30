import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import {
  ApiError,
  apiRequest,
  clearSession,
  getStoredToken,
  getStoredUser,
  saveSession,
} from "./lib/api";
import { LoginPage } from "./pages/LoginPage";
import type { UserProfile } from "./types/api";

const AppShell = lazy(() =>
  import("./components/layout/AppShell").then((m) => ({ default: m.AppShell }))
);
const ResetPasswordPage = lazy(() =>
  import("./pages/ResetPasswordPage").then((m) => ({
    default: m.ResetPasswordPage,
  }))
);

const DashboardDirekturPage = lazy(() =>
  import("./pages/direktur/DashboardDirekturPage").then((m) => ({
    default: m.DashboardDirekturPage,
  }))
);
const KalenderTimPage = lazy(() =>
  import("./pages/direktur/KalenderTimPage").then((m) => ({
    default: m.KalenderTimPage,
  }))
);
const KlaimTimPage = lazy(() =>
  import("./pages/direktur/KlaimTimPage").then((m) => ({
    default: m.KlaimTimPage,
  }))
);
const LaporanTimPage = lazy(() =>
  import("./pages/direktur/LaporanTimPage").then((m) => ({
    default: m.LaporanTimPage,
  }))
);
const PersetujuanPage = lazy(() =>
  import("./pages/direktur/PersetujuanPage").then((m) => ({
    default: m.PersetujuanPage,
  }))
);
const RingkasanDirekturPage = lazy(() =>
  import("./pages/direktur/RingkasanDirekturPage").then((m) => ({
    default: m.RingkasanDirekturPage,
  }))
);

const AjukanJadwalPage = lazy(() =>
  import("./pages/karyawan/AjukanJadwalPage").then((m) => ({
    default: m.AjukanJadwalPage,
  }))
);
const AjukanKlaimPage = lazy(() =>
  import("./pages/karyawan/AjukanKlaimPage").then((m) => ({
    default: m.AjukanKlaimPage,
  }))
);
const DashboardKaryawanPage = lazy(() =>
  import("./pages/karyawan/DashboardKaryawanPage").then((m) => ({
    default: m.DashboardKaryawanPage,
  }))
);
const KalenderKaryawanPage = lazy(() =>
  import("./pages/karyawan/KalenderKaryawanPage").then((m) => ({
    default: m.KalenderKaryawanPage,
  }))
);
const KlaimSayaPage = lazy(() =>
  import("./pages/karyawan/KlaimSayaPage").then((m) => ({
    default: m.KlaimSayaPage,
  }))
);
const LaporanKerjaPage = lazy(() =>
  import("./pages/karyawan/LaporanKerjaPage").then((m) => ({
    default: m.LaporanKerjaPage,
  }))
);
const ProfilKaryawanPage = lazy(() =>
  import("./pages/karyawan/ProfilKaryawanPage").then((m) => ({
    default: m.ProfilKaryawanPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div role="status" aria-busy="true" className="space-y-4 py-2">
      <div className="h-10 w-64 animate-pulse rounded-[12px] bg-soft" />
      <div className="h-48 w-full animate-pulse rounded-[18px] bg-soft" />
    </div>
  );
}

function FullScreenLoading({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 text-[15px] font-semibold text-muted">
      {label}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    if (!getStoredToken()) return null;
    return getStoredUser<UserProfile>();
  });
  // Render shell secara optimistik bila token + profil lokal tersedia; validasi /api/auth/me tetap jalan di background (fail-closed jika 401).
  const [checkingSession, setCheckingSession] = useState<boolean>(
    () => Boolean(getStoredToken()) && !getStoredUser<UserProfile>()
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const tokenAtStart = getStoredToken();

    if (!tokenAtStart) {
      setCheckingSession(false);
      return () => {
        mountedRef.current = false;
      };
    }

    apiRequest<{ user: UserProfile }>("/api/auth/me")
      .then((res) => {
        if (!mountedRef.current || getStoredToken() !== tokenAtStart) return;
        saveSession(tokenAtStart, res.user);
        setUser(res.user);
      })
      .catch((err) => {
        if (!mountedRef.current || getStoredToken() !== tokenAtStart) return;
        // Hapus sesi hanya jika server secara eksplisit menolak token (401/403).
        // Jangan hapus sesi saat request terputus karena refresh cepat atau error transien (429/5xx).
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearSession();
          setUser(null);
        }
      })
      .finally(() => {
        if (mountedRef.current) {
          setCheckingSession(false);
        }
      });

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleLoginSuccess = useCallback((loggedInUser: UserProfile) => {
    setUser(loggedInUser);
    const tokenAtStart = getStoredToken();
    if (!tokenAtStart) return;

    apiRequest<{ user: UserProfile }>("/api/auth/me")
      .then((res) => {
        if (!mountedRef.current || getStoredToken() !== tokenAtStart) return;
        saveSession(tokenAtStart, res.user);
        setUser(res.user);
      })
      .catch(() => {
        // Ignore transient network errors right after login without wiping the fresh session.
      });
  }, []);

  const handleProfileUpdated = useCallback((updated: UserProfile) => {
    setUser(updated);
    const token = getStoredToken();
    if (token) {
      saveSession(token, updated);
    }
  }, []);

  const handleLogout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  if (checkingSession) {
    return <FullScreenLoading label="Memeriksa sesi pengguna..." />;
  }

  if (!user) {
    return (
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={<LoginPage onLoginSuccess={handleLoginSuccess} />}
          />
          <Route
            path="/atur-ulang-kata-sandi"
            element={
              <Suspense fallback={<FullScreenLoading label="Memuat halaman..." />}>
                <ResetPasswordPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    );
  }

  const defaultHome =
    user.role === "karyawan" ? "/karyawan/dashboard" : "/direktur/dashboard";

  return (
    <BrowserRouter>
      <Suspense fallback={<FullScreenLoading label="Memuat ruang kerja..." />}>
        <AppShell user={user} onLogout={handleLogout}>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<Navigate to={defaultHome} replace />} />
              <Route
                path="/login"
                element={<Navigate to={defaultHome} replace />}
              />
              <Route
                path="/atur-ulang-kata-sandi"
                element={<Navigate to={defaultHome} replace />}
              />

              <Route
                path="/karyawan/dashboard"
                element={
                  user.role === "karyawan" ? (
                    <DashboardKaryawanPage />
                  ) : (
                    <Navigate to={defaultHome} replace />
                  )
                }
              />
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
                      onProfileUpdated={handleProfileUpdated}
                    />
                  ) : (
                    <Navigate to={defaultHome} replace />
                  )
                }
              />

              <Route
                path="/direktur/dashboard"
                element={
                  user.role === "direktur" ? (
                    <DashboardDirekturPage />
                  ) : (
                    <Navigate to={defaultHome} replace />
                  )
                }
              />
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
                path="/direktur/profil"
                element={
                  user.role === "direktur" ? (
                    <ProfilKaryawanPage
                      user={user}
                      onProfileUpdated={handleProfileUpdated}
                    />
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
          </Suspense>
        </AppShell>
      </Suspense>
    </BrowserRouter>
  );
}
