import { useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import {
  Calendar,
  FilePlus,
  CalendarOff,
  Receipt,
  ClipboardCheck,
  Users,
  ShieldCheck,
} from "lucide-react";
import type { UserRole } from "./types/database";

function PlaceholderScreen({ code, title }: { code: string; title: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <span className="inline-block rounded bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
        {code}
      </span>
      <h1 className="mt-2 text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-500">
        Kerangka halaman siap diisi komponen UI sesuai alur bisnis PT Putra Artha Solusindo.
      </p>
    </div>
  );
}

function DashboardLayout({
  role,
  setRole,
  children,
}: {
  role: UserRole;
  setRole: (r: UserRole) => void;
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

  const menus = role === "karyawan" ? karyawanMenus : direkturMenus;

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
          <span className="text-sm text-slate-500">
            Mode Tampilan: <strong className="uppercase text-slate-900">{role}</strong>
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setRole("karyawan")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                role === "karyawan"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 text-slate-600"
              }`}
            >
              Simulasi Karyawan
            </button>
            <button
              onClick={() => setRole("direktur")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                role === "direktur"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 text-slate-600"
              }`}
            >
              Simulasi Direktur
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}

export default function App() {
  const [role, setRole] = useState<UserRole>("karyawan");

  return (
    <BrowserRouter>
      <DashboardLayout role={role} setRole={setRole}>
        <Routes>
          <Route
            path="/"
            element={
              <Navigate
                to={role === "karyawan" ? "/karyawan/kalender" : "/direktur/persetujuan"}
                replace
              />
            }
          />
          <Route
            path="/karyawan/kalender"
            element={<PlaceholderScreen code="W1 / W4 / W5" title="Kalender Kerja, Selesai Tugas & Work Report" />}
          />
          <Route
            path="/karyawan/ajukan-jadwal"
            element={<PlaceholderScreen code="W2" title="Ajukan Jadwal Kerja" />}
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
          <Route
            path="/direktur/persetujuan"
            element={<PlaceholderScreen code="W8 / W9 / W10" title="Persetujuan Jadwal, Cuti & Tinjau Klaim" />}
          />
          <Route
            path="/direktur/kalender-tim"
            element={<PlaceholderScreen code="W11" title="Kalender Tim Direktur" />}
          />
        </Routes>
      </DashboardLayout>
    </BrowserRouter>
  );
}
