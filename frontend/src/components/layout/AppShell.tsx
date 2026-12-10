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

interface FloatingLogoSpec {
  left: number;
  top: number;
  size: number;
  delay: string;
  duration: string;
}

const SIDEBAR_FLOATING_LOGOS: readonly FloatingLogoSpec[] = [
  { left: 14, top: 90, size: 64, delay: "0s", duration: "14s" },
  { left: 150, top: 250, size: 64, delay: "-3s", duration: "14s" },
  { left: 30, top: 430, size: 64, delay: "-6s", duration: "14s" },
  { left: 140, top: 600, size: 80, delay: "-9s", duration: "14s" },
  { left: 150, top: 60, size: 44, delay: "0s", duration: "11s" },
  { left: 20, top: 230, size: 40, delay: "-2s", duration: "12s" },
  { left: 160, top: 430, size: 52, delay: "-5s", duration: "16s" },
  { left: 18, top: 610, size: 46, delay: "-7s", duration: "14s" },
  { left: 100, top: 790, size: 62, delay: "-4s", duration: "15s" },
  { left: 22, top: 820, size: 40, delay: "-8s", duration: "10s" },
  { left: 100, top: 160, size: 34, delay: "-6s", duration: "14s" },
  { left: 100, top: 520, size: 36, delay: "-9s", duration: "13s" },
];

const KARYAWAN_MENUS: NavItem[] = [
  { path: "/karyawan/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/karyawan/kalender", label: "Kalender kerja", icon: Calendar },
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
  { path: "/direktur/ringkasan", label: "Rekap", icon: FileBarChart2 },
];

const ROUTE_TITLES: Record<string, string> = {
  "/karyawan/dashboard": "Dashboard",
  "/karyawan/kalender": "Kalender kerja",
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
  "/direktur/ringkasan": "Rekap",
};

function NotificationIcon({ kind }: { kind: NotificationKind }) {
  if (kind === "claim") {
    return <Receipt className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />;
  }
  if (kind === "transfer") {
    return <Banknote className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />;
  }
  if (kind === "report") {
    return <ClipboardCheck className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />;
  }
  return <FilePlus2 className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />;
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
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => new Set());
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
    document.title = `${activePageLabel} | PT Putra Artha Solusindo`;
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

    function handleScroll(event: Event) {
      const target = event.target;
      if (
        target instanceof Node &&
        notifContainerRef.current?.contains(target)
      ) {
        return;
      }
      setNotifOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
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

  const unreadCount = useMemo(() => {
    return notifSummary.items.filter(
      (item) => item.actionable && !readNotifIds.has(item.id)
    ).length;
  }, [notifSummary.items, readNotifIds]);

  const markNotifRead = useCallback((id: string) => {
    setReadNotifIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const markAllNotifRead = useCallback(() => {
    setReadNotifIds(new Set(notifSummary.items.map((item) => item.id)));
  }, [notifSummary.items]);

  const showLabels = mobileOpen || !collapsed;
  const isProfileActive = location.pathname === "/karyawan/profil";

  return (
    <UserContext.Provider value={user}>
      <div className="relative flex min-h-screen w-full bg-bg text-ink">
        {mobileOpen && (
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-40 bg-[rgba(10,5,0,0.55)] lg:hidden"
          />
        )}

        <aside
          id="app-sidebar"
          aria-label="Navigasi samping"
          className={`fixed inset-y-0 left-0 z-50 flex w-[240px] shrink-0 flex-col border-r border-line transition-[transform,width] duration-[250ms] lg:sticky lg:top-0 lg:z-20 lg:h-screen ${
            mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          } ${collapsed ? "lg:w-[84px]" : "lg:w-[240px]"}`}
          style={{
            background: "linear-gradient(170deg, var(--sb1), var(--sb2))",
          }}
        >
          <div className="relative flex flex-1 flex-col overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 select-none overflow-hidden"
            >
              {SIDEBAR_FLOATING_LOGOS.map((item, index) => (
                <img
                  key={index}
                  src="/brand/fox-logo-112.png"
                  alt=""
                  width={item.size}
                  height={item.size}
                  className="pas-sidebar-fox absolute object-contain opacity-[0.15]"
                  style={{
                    left: `${item.left}px`,
                    top: `${item.top}px`,
                    width: `${item.size}px`,
                    height: `${item.size}px`,
                    animationDelay: item.delay,
                    animationDuration: item.duration,
                  }}
                />
              ))}
            </div>

            <div className="relative z-10 flex flex-1 flex-col overflow-y-auto overflow-x-hidden px-[14px] py-[22px]">
              <div
                className={`mb-6 flex items-center ${
                  showLabels ? "justify-between gap-2.5" : "justify-center"
                }`}
              >
                <div
                  className={`flex min-w-0 items-center ${
                    showLabels ? "gap-2.5" : "justify-center"
                  }`}
                >
                  <img
                    src="/brand/fox-logo-112.png"
                    alt="Logo PT Putra Artha Solusindo"
                    width={44}
                    height={44}
                    className="h-[44px] w-[44px] shrink-0 object-contain"
                  />
                  {showLabels && (
                    <span className="text-[16px] font-extrabold uppercase leading-[1.15] tracking-tight text-ink">
                      PT PUTRA ARTHA
                      <br />
                      SOLUSINDO
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Tutup menu navigasi"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-ctrl-border bg-card/85 text-ink hover:bg-card lg:hidden"
                >
                  <X className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>

              <nav
                id="sidebar-nav"
                aria-label="Menu utama"
                className="flex flex-col gap-1.5"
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
                      className={`flex min-h-[44px] items-center rounded-[12px] text-[15px] transition-all duration-150 hover:translate-x-[3px] ${
                        showLabels
                          ? "gap-3 px-[14px] py-[11px]"
                          : "justify-center px-2 py-[11px]"
                      } ${
                        active
                          ? "bg-pr font-bold text-ink"
                          : "font-semibold text-ink hover:bg-white/60"
                      }`}
                    >
                      <Icon
                        className="h-5 w-5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      {showLabels && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-auto pt-5">
                {user.role === "karyawan" ? (
                  <Link
                    to="/karyawan/profil"
                    aria-label={`Profil ${user.full_name}`}
                    aria-current={isProfileActive ? "page" : undefined}
                    title={showLabels ? "Profil & Rekening" : user.full_name}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center rounded-[16px] border transition-colors ${
                      showLabels ? "gap-2.5 p-[12px]" : "justify-center p-1.5"
                    } ${
                      isProfileActive
                        ? "border-pr bg-card"
                        : "border-line bg-white/60 hover:bg-card"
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
                        <p className="truncate text-[15px] font-bold text-ink">
                          {user.full_name}
                        </p>
                        <p className="truncate text-[13px] text-muted">
                          {user.jabatan || "Karyawan"}
                        </p>
                      </div>
                    )}
                  </Link>
                ) : (
                  <div
                    title={user.full_name}
                    className={`flex items-center rounded-[16px] border border-line bg-white/60 ${
                      showLabels ? "gap-2.5 p-[12px]" : "justify-center p-1.5"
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
                        <p className="truncate text-[15px] font-bold text-ink">
                          {user.full_name}
                        </p>
                        <p className="truncate text-[13px] text-muted">
                          Direktur
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={onLogout}
                  title="Keluar"
                  aria-label="Keluar"
                  className={`mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-ctrl-border bg-card text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-soft ${
                    showLabels ? "px-3.5" : "px-2"
                  }`}
                >
                  <LogOut
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  {showLabels && <span>Keluar</span>}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls="sidebar-nav"
            aria-label={collapsed ? "Buka sidebar" : "Ciutkan sidebar"}
            title={collapsed ? "Buka sidebar" : "Ciutkan sidebar"}
            onClick={() => setCollapsed((prev) => !prev)}
            className="absolute -right-[16px] top-[34px] z-30 hidden h-[30px] w-[30px] items-center justify-center rounded-full border border-ctrl-border bg-card text-ink shadow-md transition-all duration-[250ms] hover:bg-soft lg:inline-flex"
          >
            <ChevronLeft
              className={`h-4 w-4 transition-transform duration-[250ms] ${
                collapsed ? "rotate-180" : ""
              }`}
              strokeWidth={2}
              aria-hidden="true"
            />
          </button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-card px-4 py-3 lg:px-[28px] lg:py-[12px]">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                ref={hamburgerRef}
                type="button"
                aria-expanded={mobileOpen}
                aria-controls="app-sidebar"
                aria-label="Buka menu navigasi"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink hover:bg-soft lg:hidden"
              >
                <Menu className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              </button>

              <p className="truncate text-[15px] text-muted">
                <span className="hidden sm:inline">
                  {user.full_name} {"\u203A"}{" "}
                </span>
                <strong className="font-bold text-ink">{activePageLabel}</strong>
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {user.role === "karyawan" && (
                <>
                  <Link
                    to="/karyawan/laporan-kerja"
                    className="hidden min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-soft sm:inline-flex"
                  >
                    <ClipboardCheck
                      className="h-[18px] w-[18px]"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Cek laporan kerja</span>
                  </Link>
                  <Link
                    to="/karyawan/ajukan-jadwal"
                    className="hidden min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover sm:inline-flex"
                  >
                    <Plus
                      className="h-[18px] w-[18px]"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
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
                    unreadCount > 0
                      ? `Notifikasi (${unreadCount} belum dibaca)`
                      : "Notifikasi"
                  }
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="relative inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-soft"
                >
                  <Bell className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="pas-badge-ping absolute -right-1.5 -top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-badge px-1.5 text-[13px] font-bold leading-none text-white">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    id="notif-popover"
                    role="region"
                    aria-label="Daftar notifikasi"
                    className="pas-pop absolute right-0 top-[54px] z-30 w-[min(390px,calc(100vw-24px))] rounded-[18px] border border-line bg-card p-[18px] shadow-popover"
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <h2 className="text-[16px] font-extrabold text-ink">
                        Notifikasi
                      </h2>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotifRead}
                          className="inline-flex min-h-[36px] items-center rounded-[10px] px-2 text-[13px] font-bold text-pr-text transition-colors hover:bg-soft"
                        >
                          Tandai dibaca
                        </button>
                      )}
                    </div>

                    {notifLoading && notifSummary.items.length === 0 ? (
                      <p className="border-t border-line py-4 text-[14px] text-muted">
                        Memuat ringkasan notifikasi...
                      </p>
                    ) : notifError && notifSummary.items.length === 0 ? (
                      <div
                        role="alert"
                        className="rounded-[12px] bg-err px-3 py-2.5 text-[13px] font-semibold text-nt"
                      >
                        Gagal memuat notifikasi terbaru.
                      </div>
                    ) : notifSummary.items.length === 0 ? (
                      <p className="border-t border-line py-4 text-[14px] text-muted">
                        Semua pengajuan sudah tertangani.
                      </p>
                    ) : (
                      <div className="max-h-[360px] divide-y divide-line overflow-y-auto border-t border-line">
                        {notifSummary.items.map((item) => {
                          const isUnread =
                            item.actionable && !readNotifIds.has(item.id);
                          return (
                            <Link
                              key={item.id}
                              to={item.to}
                              onClick={() => {
                                markNotifRead(item.id);
                                setNotifOpen(false);
                              }}
                              className="relative flex min-h-[44px] items-start gap-3 py-3 pr-2 transition-colors hover:bg-soft/60"
                            >
                              <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px] bg-soft text-ink">
                                <NotificationIcon kind={item.kind} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-bold leading-snug text-ink">
                                  {item.title}
                                </span>
                                <span className="block truncate text-[13px] text-muted">
                                  {item.subtitle}
                                </span>
                              </span>
                              {isUnread && (
                                <span
                                  aria-label="Belum dibaca"
                                  className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-pr-text"
                                />
                              )}
                            </Link>
                          );
                        })}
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
            className="min-w-0 flex-1 px-4 py-4 focus:outline-none min-[700px]:px-[28px] min-[700px]:py-[24px]"
          >
            <div key={location.pathname}>{children}</div>
          </main>
        </div>
      </div>
    </UserContext.Provider>
  );
}
