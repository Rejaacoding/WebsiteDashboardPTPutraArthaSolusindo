import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import {
  apiRequest,
  clearSession,
  getStoredToken,
  getStoredUser,
  saveSession,
} from "./lib/api";
import { LoginPage } from "./pages/LoginPage";
import { DashboardDirekturPage } from "./pages/direktur/DashboardDirekturPage";
import { KalenderTimPage } from "./pages/direktur/KalenderTimPage";
import { KlaimTimPage } from "./pages/direktur/KlaimTimPage";
import { LaporanTimPage } from "./pages/direktur/LaporanTimPage";
import { PersetujuanPage } from "./pages/direktur/PersetujuanPage";
import { RingkasanDirekturPage } from "./pages/direktur/RingkasanDirekturPage";
import { AjukanJadwalPage } from "./pages/karyawan/AjukanJadwalPage";
import { AjukanKlaimPage } from "./pages/karyawan/AjukanKlaimPage";
import { DashboardKaryawanPage } from "./pages/karyawan/DashboardKaryawanPage";
import { KalenderKaryawanPage } from "./pages/karyawan/KalenderKaryawanPage";
import { KlaimSayaPage } from "./pages/karyawan/KlaimSayaPage";
import { LaporanKerjaPage } from "./pages/karyawan/LaporanKerjaPage";
import { ProfilKaryawanPage } from "./pages/karyawan/ProfilKaryawanPage";
import type { UserProfile } from "./types/api";

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() =>
    getStoredUser<UserProfile>()
  );
  const [checkingSession, setCheckingSession] = useState<boolean>(
    Boolean(getStoredToken())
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
      .catch(() => {
        if (!mountedRef.current || getStoredToken() !== tokenAtStart) return;
        clearSession();
        setUser(null);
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
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4 text-sm font-semibold text-muted">
        Memeriksa sesi pengguna...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const defaultHome =
    user.role === "karyawan" ? "/karyawan/dashboard" : "/direktur/dashboard";

  return (
    <BrowserRouter>
      <AppShell user={user} onLogout={handleLogout}>
        <Routes>
          <Route path="/" element={<Navigate to={defaultHome} replace />} />

          {/* Rute Karyawan */}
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

          {/* Rute Direktur */}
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
      </AppShell>
    </BrowserRouter>
  );
}
