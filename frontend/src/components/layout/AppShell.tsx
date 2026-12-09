import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Banknote,
  Bell,
  Calendar,
  ChevronLeft,
  ClipboardCheck,
  FileBarChart2,
  FilePlus2,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import type {
  ExpenseClaimItem,
  UserProfile,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";
import {
  buildDirekturNotifications,
  buildKaryawanNotifications,
  type NotificationKind,
  type NotificationSummary,
} from "../../utils/notifications";

const UserContext = createContext<UserProfile | null>(null);

export function useCurrentUser(): UserProfile {
  const user = useContext(UserContext);
  if (!user) {
    throw new Error("useCurrentUser must be used inside AppShell.");
  }
  return user;
}

interface NavItem {
  path: string;
  label: string;
  icon: typeof Calendar;
  matchPaths?: string[];
}

const KARYAWAN_MENUS: NavItem[] = [
  { path: "/karyawan/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/karyawan/kalender", label: "Kalender Kerja", icon: Calendar },
  { path: "/karyawan/ajukan-jadwal", label: "Pengajuan", icon: FilePlus2 },
  {
    path: "/karyawan/laporan-kerja",
    label: "Laporan kerja",
    icon: ClipboardCheck,
  },
  {
    path: "/karyawan/klaim-saya",
    label: "Klaim",
    icon: Receipt,
    matchPaths: ["/karyawan/klaim-saya", "/karyawan/ajukan-klaim"],
  },
];

const DIREKTUR_MENUS: NavItem[] = [
  { path: "/direktur/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/direktur/persetujuan", label: "Persetujuan", icon: ShieldCheck },
  { path: "/direktur/kalender-tim", label: "Kalender tim", icon: Users },
  { path: "/direktur/klaim", label: "Klaim & transfer", icon: Banknote },
  {
    path: "/direktur/laporan-tim",
    label: "Laporan tim",
    icon: FileSpreadsheet,
  },
  { path: "/direktur/ringkasan", label: "Ringkasan", icon: FileBarChart2 },
];

const ROUTE_TITLES: Record<string, string> = {
  "/karyawan/dashboard": "Dashboard",
  "/karyawan/kalender": "Kalender Kerja",
  "/karyawan/ajukan-jadwal": "Ajukan jadwal kerja",
  "/karyawan/laporan-kerja": "Laporan kerja",
  "/karyawan/klaim-saya": "Klaim saya",
  "/karyawan/ajukan-klaim": "Ajukan klaim",
  "/karyawan/profil": "Profil & Rekening",
  "/direktur/dashboard": "Dashboard",
  "/direktur/persetujuan": "Persetujuan",
  "/direktur/kalender-tim": "Kalender tim",
  "/direktur/klaim": "Klaim & transfer",
  "/direktur/laporan-tim": "Laporan tim",
  "/direktur/ringkasan": "Ringkasan",
};

function NotificationIcon({ kind }: { kind: NotificationKind }) {
  if (kind === "claim") {
    return <Receipt className="h-[19px] w-[19px]" aria-hidden="true" />;
  }
  if (kind === "transfer") {
    return <Banknote className="h-[19px] w-[19px]" aria-hidden="true" />;
  }
  if (kind === "report") {
    return <ClipboardCheck className="h-[19px] w-[19px]" aria-hidden="true" />;
  }
  return <FilePlus2 className="h-[19px] w-[19px]" aria-hidden="true" />;
}

export function AppShell({
  user,
  onLogout,
  children,
}: {
  user: UserProfile;
  onLogout: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState(false);
  const [notifSummary, setNotifSummary] = useState<NotificationSummary>({
    badgeCount: 0,
    items: [],
  });

  const mainRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const prevMobileOpenRef = useRef(false);

  const menus = user.role === "karyawan" ? KARYAWAN_MENUS : DIREKTUR_MENUS;

  const activePageLabel = useMemo(() => {
    return (
      ROUTE_TITLES[location.pathname] ||
      menus.find((m) => m.path === location.pathname)?.label ||
      "Dashboard"
    );
  }, [location.pathname, menus]);

  useEffect(() => {
    document.title = `${activePageLabel} | Dashboard Manajemen`;
    mainRef.current?.focus({ preventScroll: true });
    setNotifOpen(false);
  }, [location.pathname, activePageLabel]);

  useEffect(() => {
    if (prevMobileOpenRef.current && !mobileOpen) {
      hamburgerRef.current?.focus();
    }
    prevMobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!notifOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotifOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [notifOpen]);

  const fetchNotifications = useCallback(async () => {
    setNotifLoading(true);
    setNotifError(false);

    try {
      if (user.role === "karyawan") {
        const [schRes, clmRes] = await Promise.all([
          apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
          apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
        ]);
        setNotifSummary(
          buildKaryawanNotifications(schRes.data || [], clmRes.data || [])
        );
      } else {
        const [schRes, clmRes, repRes] = await Promise.all([
          apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
          apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
          apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        ]);
        setNotifSummary(
          buildDirekturNotifications(
            schRes.data || [],
            clmRes.data || [],
            repRes.data || []
          )
        );
      }
    } catch {
      setNotifError(true);
    } finally {
      setNotifLoading(false);
    }
  }, [user.role]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications, location.pathname]);

  useEffect(() => {
    function handleDataUpdated() {
      void fetchNotifications();
    }

    window.addEventListener("pas:data-updated", handleDataUpdated);
    return () => {
      window.removeEventListener("pas:data-updated", handleDataUpdated);
    };
  }, [fetchNotifications]);

  const showLabels = mobileOpen || !collapsed;
  const isProfileActive = location.pathname === "/karyawan/profil";

  return (
    <UserContext.Provider value={user}>
      <div className="relative flex min-h-screen w-full bg-bg text-ink">
        {mobileOpen && (
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-40 bg-[#17110c]/45 lg:hidden"
          />
        )}

        <aside
          id="app-sidebar"
          aria-label="Navigasi samping"
          className={`fixed inset-y-0 left-0 z-50 flex w-[260px] shrink-0 flex-col border-r border-line transition-[transform,width] duration-200 lg:sticky lg:top-0 lg:z-20 lg:h-screen ${
            mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          } ${collapsed ? "lg:w-[84px]" : "lg:w-[240px]"}`}
          style={{
            background: "linear-gradient(170deg, var(--sb1), var(--sb2))",
          }}
        >
          <div className="relative flex flex-1 flex-col overflow-y-auto overflow-x-hidden px-3.5 py-5">
            {!collapsed && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden select-none overflow-hidden lg:block"
              >
                <img
                  src="/brand/fox-logo.png"
                  alt=""
                  width={64}
                  height={64}
                  className="pas-sidebar-fox absolute left-3 top-24 h-16 w-16 object-contain opacity-[0.15]"
                />
                <img
                  src="/brand/fox-logo.png"
                  alt=""
                  width={56}
                  height={56}
                  className="pas-sidebar-fox absolute right-3 top-64 h-14 w-14 object-contain opacity-[0.15]"
                  style={{ animationDelay: "-3s" }}
                />
                <img
                  src="/brand/fox-logo.png"
                  alt=""
                  width={60}
                  height={60}
                  className="pas-sidebar-fox absolute left-6 top-[430px] h-[60px] w-[60px] object-contain opacity-[0.15]"
                  style={{ animationDelay: "-6s" }}
                />
                <img
                  src="/brand/fox-logo.png"
                  alt=""
                  width={72}
                  height={72}
                  className="pas-sidebar-fox absolute bottom-44 right-3 h-[72px] w-[72px] object-contain opacity-[0.15]"
                  style={{ animationDelay: "-9s" }}
                />
              </div>
            )}

            <div
              className={`relative z-10 mb-5 flex items-center ${
                showLabels ? "justify-between gap-2.5" : "justify-center"
              }`}
            >
              <div
                className={`flex min-w-0 items-center ${
                  showLabels ? "gap-2.5" : "justify-center"
                }`}
              >
                <img
                  src="/brand/fox-logo.png"
                  alt="Logo PT Putra Artha Solusindo"
                  width={44}
                  height={44}
                  className="h-11 w-11 shrink-0 object-contain"
                />
                {showLabels && (
                  <span className="text-[15px] font-extrabold leading-[1.15] text-ink">
                    Dashboard
                    <br />
                    Manajemen
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Tutup menu navigasi"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-line bg-card/85 text-ink hover:bg-card lg:hidden"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav
              id="sidebar-nav"
              aria-label="Menu utama"
              className="relative z-10 flex flex-1 flex-col gap-1.5"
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
                    onClick={() => setMobileOpen(false)}
                    className={`flex min-h-[44px] items-center rounded-[12px] transition-colors ${
                      showLabels
                        ? "gap-3 px-3.5 py-2.5"
                        : "justify-center px-2 py-2.5"
                    } ${
                      active
                        ? "bg-pr font-bold text-ink"
                        : "font-semibold text-ink hover:bg-white/60"
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {showLabels && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="relative z-10 mt-6 pt-3">
              {user.role === "karyawan" ? (
                <Link
                  to="/karyawan/profil"
                  aria-label={`Profil ${user.full_name}`}
                  aria-current={isProfileActive ? "page" : undefined}
                  title={showLabels ? "Profil & Rekening" : user.full_name}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center rounded-[16px] border transition-colors ${
                    showLabels ? "gap-2.5 p-2.5" : "justify-center p-1.5"
                  } ${
                    isProfileActive
                      ? "border-pr bg-card"
                      : "border-line bg-white/70 hover:bg-card"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-[54px] w-[54px] shrink-0 rounded-full border-2 border-pr bg-card bg-no-repeat"
                    style={{
                      backgroundImage: "url('/brand/avatar-sprite.png')",
                      backgroundSize: "200% 100%",
                      backgroundPosition: "0% 0",
                    }}
                  />
                  {showLabels && (
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">
                        {user.full_name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {user.jabatan || "Profil & Rekening"}
                      </p>
                    </div>
                  )}
                </Link>
              ) : (
                <div
                  title={user.full_name}
                  className={`flex items-center rounded-[16px] border border-line bg-white/70 ${
                    showLabels ? "gap-2.5 p-2.5" : "justify-center p-1.5"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-[54px] w-[54px] shrink-0 rounded-full border-2 border-pr bg-card bg-no-repeat"
                    style={{
                      backgroundImage: "url('/brand/avatar-sprite.png')",
                      backgroundSize: "200% 100%",
                      backgroundPosition: "100% 0",
                    }}
                  />
                  {showLabels && (
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">
                        {user.full_name}
                      </p>
                      <p className="truncate text-xs text-muted">Direktur</p>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onLogout}
                title="Keluar"
                aria-label="Keluar"
                className={`mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-line bg-card text-sm font-bold text-ink transition-colors hover:bg-soft ${
                  showLabels ? "px-3.5" : "px-2"
                }`}
              >
                <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {showLabels && <span>Keluar</span>}
              </button>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls="sidebar-nav"
            aria-label={collapsed ? "Buka sidebar" : "Ciutkan sidebar"}
            title={collapsed ? "Buka sidebar" : "Ciutkan sidebar"}
            onClick={() => setCollapsed((prev) => !prev)}
            className="absolute -right-[22px] top-7 z-30 hidden h-11 w-11 items-center justify-center rounded-full focus-visible:outline-offset-0 lg:inline-flex"
          >
            <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-line bg-card text-ink shadow-md transition-transform hover:bg-soft">
              <ChevronLeft
                className={`h-4 w-4 transition-transform duration-200 ${
                  collapsed ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
          </button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-card px-4 py-3 lg:px-7">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                ref={hamburgerRef}
                type="button"
                aria-expanded={mobileOpen}
                aria-controls="app-sidebar"
                aria-label="Buka menu navigasi"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-line bg-card text-ink hover:bg-soft lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <p className="truncate text-sm text-muted">
                <span className="hidden sm:inline">Dashboard Manajemen › </span>
                <strong className="font-bold text-ink">{activePageLabel}</strong>
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {user.role === "karyawan" && (
                <>
                  <Link
                    to="/karyawan/laporan-kerja"
                    className="hidden min-h-[44px] items-center gap-2 rounded-[12px] border border-line bg-card px-3.5 py-2 text-[13px] font-bold text-ink transition-colors hover:bg-soft sm:inline-flex"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Cek laporan kerja</span>
                  </Link>
                  <Link
                    to="/karyawan/ajukan-jadwal"
                    className="hidden min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-3.5 py-2 text-[13px] font-bold text-ink transition-colors hover:bg-pr-hover sm:inline-flex"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Ajukan jadwal kerja</span>
                  </Link>
                </>
              )}

              <div ref={notifContainerRef} className="relative">
                <button
                  type="button"
                  aria-expanded={notifOpen}
                  aria-controls="notif-popover"
                  aria-label={
                    notifSummary.badgeCount > 0
                      ? `Notifikasi (${notifSummary.badgeCount} perlu tindakan)`
                      : "Notifikasi"
                  }
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="relative inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-line bg-card text-ink transition-colors hover:bg-soft"
                >
                  <Bell className="h-5 w-5" aria-hidden="true" />
                  {notifSummary.badgeCount > 0 && (
                    <span className="pas-badge-ping absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-badge px-1 text-[11px] font-bold leading-none text-white">
                      {notifSummary.badgeCount > 99
                        ? "99+"
                        : notifSummary.badgeCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    id="notif-popover"
                    role="region"
                    aria-label="Daftar notifikasi"
                    className="absolute right-0 top-[54px] z-30 w-[min(390px,calc(100vw-24px))] rounded-[18px] border border-line bg-card p-4 shadow-popover"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h2 className="text-[15px] font-extrabold text-ink">
                        Notifikasi
                      </h2>
                      {notifSummary.badgeCount > 0 && (
                        <span className="rounded-full bg-soft px-2.5 py-0.5 text-[11px] font-bold text-ink">
                          {notifSummary.badgeCount} perlu tindakan
                        </span>
                      )}
                    </div>

                    {notifLoading && notifSummary.items.length === 0 ? (
                      <p className="py-4 text-sm text-muted">
                        Memuat ringkasan notifikasi...
                      </p>
                    ) : notifError && notifSummary.items.length === 0 ? (
                      <div className="rounded-[12px] bg-err px-3 py-2.5 text-xs font-semibold text-nt">
                        Gagal memuat notifikasi terbaru.
                      </div>
                    ) : notifSummary.items.length === 0 ? (
                      <p className="border-t border-line py-4 text-sm text-muted">
                        Semua pengajuan sudah tertangani.
                      </p>
                    ) : (
                      <div className="divide-y divide-line border-t border-line">
                        {notifSummary.items.map((item) => (
                          <Link
                            key={item.id}
                            to={item.to}
                            onClick={() => setNotifOpen(false)}
                            className="relative flex min-h-[44px] items-start gap-3 py-3 pr-4 transition-colors hover:bg-field"
                          >
                            <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-soft text-ink">
                              <NotificationIcon kind={item.kind} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-bold leading-snug text-ink">
                                {item.title}
                              </span>
                              <span className="block truncate text-xs text-muted">
                                {item.subtitle}
                              </span>
                            </span>
                            {item.actionable && (
                              <span
                                aria-hidden="true"
                                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-pr"
                              />
                            )}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          <main
            ref={mainRef}
            tabIndex={-1}
            className="min-w-0 flex-1 px-4 py-5 focus:outline-none lg:px-7 lg:py-6"
          >
            {children}
          </main>
        </div>
      </div>
    </UserContext.Provider>
  );
}
