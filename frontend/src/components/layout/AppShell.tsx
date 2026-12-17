import { getCookie, setCookie } from "../../lib/activityPersistence";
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
  Home,
  LayoutDashboard,
  LogOut,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Receipt,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { UserAvatar } from "../ui/UserAvatar";
import { InviteNotificationBanner, type InvitePopupData } from "../ui/InviteNotificationBanner";
import { fetchAllSyncedAvatars, setSyncedAvatar } from "../../lib/avatar";
import { apiRequest, invalidateApiCache } from "../../lib/api";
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
  "/direktur/profil": "Profil & Rekening",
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
  const [collapsed, setCollapsed] = useState(() => getCookie("pas_sidebar_collapsed") === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [invitePopup, setInvitePopup] = useState<InvitePopupData | null>(null);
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
        setMobileOpen(false); setMoreMenuOpen(false);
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
      let summary: ReturnType<typeof buildKaryawanNotifications>;

      if (user.role === "karyawan") {
        const [schRes, clmRes, repRes] = await Promise.all([
          apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
          apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
          apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        ]);
        summary = buildKaryawanNotifications(
          schRes.data || [],
          clmRes.data || [],
          user.id,
          repRes.data || []
        );
      } else {
        const [schRes, clmRes, repRes] = await Promise.all([
          apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
          apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
          apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        ]);
        summary = buildDirekturNotifications(
          schRes.data || [],
          clmRes.data || [],
          repRes.data || []
        );
      }

      setNotifSummary(summary);

      const seenKey = `pas_seen_popups_${user.id}`;
      const legacyKey = `pas_seen_invites_${user.id}`;
      const seenSet = new Set<string>();
      try {
        const rawNew = localStorage.getItem(seenKey);
        const rawLegacy = localStorage.getItem(legacyKey);
        if (rawNew) (JSON.parse(rawNew) as string[]).forEach((id) => seenSet.add(id));
        if (rawLegacy) (JSON.parse(rawLegacy) as string[]).forEach((id) => seenSet.add(id));
      } catch {
        // Abaikan error storage pada mode privat
      }

      const candidate =
        (user.role === "karyawan"
          ? summary.items.find((it) => it.id.startsWith("sch-inv-") && !seenSet.has(it.id))
          : undefined) ||
        summary.items.find((it) => it.actionable && !seenSet.has(it.id));

      if (candidate) {
        const isInvite = candidate.id.startsWith("sch-inv-");
        const isTransfer = candidate.id.includes("-trf-");
        const isReport = candidate.id.includes("rep");
        const isClaim = candidate.id.includes("clm");

        const badge = isInvite
          ? "Ajakan jadwal kerja"
          : user.role === "direktur"
            ? isClaim
              ? "Pengajuan klaim masuk"
              : isReport
                ? "Work report masuk"
                : "Persetujuan jadwal"
            : isTransfer
              ? "Dana klaim masuk"
              : isReport
                ? "Pembaruan work report"
                : isClaim
                  ? "Pembaruan klaim"
                  : "Pembaruan jadwal";

        const actionLabel = isInvite
          ? "Lihat jadwal"
          : user.role === "direktur"
            ? "Tinjau sekarang"
            : "Lihat detail";

        setInvitePopup({
          id: candidate.id,
          title: candidate.title,
          subtitle: candidate.subtitle,
          to: candidate.to,
          badge,
          actionLabel,
          kind: isInvite ? "invite" : "general",
        });
      }
    } catch {
      setNotifError(true);
    } finally {
      setNotifLoading(false);
    }
  }, [user.id, user.role]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications, location.pathname]);

  useEffect(() => {
    function handleDataUpdated() {
      void fetchNotifications();
    }

    window.addEventListener("pas:data-updated", handleDataUpdated);
    window.addEventListener("pas:realtime-updated", handleDataUpdated);
    return () => {
      window.removeEventListener("pas:data-updated", handleDataUpdated);
      window.removeEventListener("pas:realtime-updated", handleDataUpdated);
    };
  }, [fetchNotifications]);

  // WebSocket Supabase Realtime untuk pembaruan data & notifikasi tanpa refresh manual
  useEffect(() => {
    let debounceTimer: number | null = null;
    const triggerRealtimeSync = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        invalidateApiCache();
        window.dispatchEvent(new Event("pas:realtime-updated"));
      }, 300);
    };

    let cancelled = false;
    let cleanupChannel: (() => void) | null = null;

    void import("../../lib/supabase").then(({ supabase }) => {
      if (cancelled) return;
      const channel = supabase
        .channel(`pas-realtime-${user.id}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "work_schedules" },
          triggerRealtimeSync
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "work_reports" },
          triggerRealtimeSync
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "claims" },
          triggerRealtimeSync
        )
        .subscribe();

      cleanupChannel = () => {
        void supabase.removeChannel(channel);
      };
    });

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerRealtimeSync();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      cleanupChannel?.();
    };
  }, [user.id]);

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

  const dismissInvitePopup = useCallback(
    (markSeen = true) => {
      setInvitePopup((current) => {
        if (markSeen && current) {
          const seenKey = `pas_seen_popups_${user.id}`;
          try {
            const raw = localStorage.getItem(seenKey);
            const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
            if (!list.includes(current.id)) {
              list.push(current.id);
              localStorage.setItem(seenKey, JSON.stringify(list.slice(-50)));
            }
          } catch {
            // Abaikan error storage pada mode privat
          }
        }
        return null;
      });
    },
    [user.id]
  );
  const showLabels = mobileOpen || !collapsed;
  useEffect(() => {
    void fetchAllSyncedAvatars();
  }, [user.id]);
  useEffect(() => {
    if (user.avatar_url !== undefined) {
      setSyncedAvatar(user.id, user.avatar_url ?? null);
    }
  }, [user.id, user.avatar_url]);

  const profilePath = user.role === "direktur" ? "/direktur/profil" : "/karyawan/profil";
  const isProfileActive = location.pathname === profilePath;

  return (
    <UserContext.Provider value={user}>
      <div className="relative flex min-h-screen w-full bg-bg text-ink">
        <aside
          id="app-sidebar"
          aria-label="Navigasi samping"
          className={`hidden shrink-0 flex-col border-r border-line transition-[width] duration-[250ms] lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:h-screen ${
            collapsed ? "lg:w-[84px]" : "lg:w-[240px]"
          }`}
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

            <div className="relative z-10 flex flex-1 flex-col overflow-y-auto overflow-x-clip px-[14px] py-[22px]">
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
                  const Icon = item.label === "Dashboard" ? Home : item.icon;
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
                <Link
                  to={profilePath}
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
                  <UserAvatar
                    name={user.full_name}
                    role={user.role}
                    userId={user.id} avatarUrl={user.avatar_url}
                    size="lg"
                  />
                  {showLabels && (
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[16px] font-extrabold text-ink">
                        {user.full_name}
                      </p>
                      <p className="truncate text-[13px] text-muted">
                        {user.role === "direktur"
                          ? "Direktur"
                          : user.jabatan || "Karyawan"}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] font-bold text-ink/80">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            user.availability_status === "beristirahat"
                              ? "bg-[#3b82f6]"
                              : user.availability_status === "sakit"
                                ? "bg-nt"
                                : user.availability_status === "izin"
                                  ? "bg-pending"
                                  : user.availability_status === "libur"
                                    ? "bg-muted"
                                    : "bg-okt"
                          }`}
                        />
                        <span className="truncate capitalize">
                          {user.availability_status || "bekerja"}
                        </span>
                      </p>
                    </div>
                  )}
                </Link>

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
            onClick={() => setCollapsed((prev) => { const next = !prev; setCookie("pas_sidebar_collapsed", next ? "1" : "0"); return next; })}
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

        <div className={`flex min-w-0 flex-1 flex-col transition-[padding] duration-[250ms] ${collapsed ? "lg:pl-[84px]" : "lg:pl-[240px]"}`}>
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-card px-4 py-3 lg:px-[28px] lg:py-[12px]">
            <div className="flex min-w-0 items-center gap-2.5">
              <Link
                to={user.role === "karyawan" ? "/karyawan/dashboard" : "/direktur/dashboard"}
                aria-label="Beranda PT Putra Artha Solusindo"
                className="inline-flex shrink-0 items-center gap-2 lg:hidden"
              >
                <img
                  src="/brand/fox-logo-112.png"
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 object-contain"
                />
              </Link>

              <p className="truncate text-[13px] font-extrabold uppercase tracking-[0.04em] text-ink lg:hidden">
                PT PUTRA ARTHA SOLUSINDO
              </p>
              <p className="hidden truncate text-[15px] text-muted lg:block">
                <span>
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
                  onClick={() => { setMobileOpen(false); setMoreMenuOpen(false); setNotifOpen((prev) => !prev); }}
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
                    className="pas-pop fixed inset-x-3 top-[68px] z-50 rounded-[18px] border border-line bg-card p-[18px] shadow-popover sm:absolute sm:inset-x-auto sm:right-0 sm:top-[54px] sm:w-[390px]"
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

              <div className="relative lg:hidden">
                <button
                  ref={hamburgerRef}
                  type="button"
                  aria-expanded={mobileOpen}
                  aria-controls="account-popover"
                  aria-label={`Menu akun ${user.full_name}`}
                  onClick={() => {
                    setNotifOpen(false);
                    setMoreMenuOpen(false);
                    setMobileOpen((prev) => !prev);
                  }}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full p-0.5 transition-transform hover:scale-105"
                >
                  <UserAvatar
                    name={user.full_name}
                    role={user.role}
                    userId={user.id} avatarUrl={user.avatar_url}
                    size="sm"
                    className="h-10 w-10"
                  />
                </button>

                {mobileOpen && (
                  <>
                    <div
                      aria-hidden="true"
                      onClick={() => setMobileOpen(false)}
                      className="fixed inset-0 z-40 bg-transparent"
                    />
                    <div
                      id="account-popover"
                    role="menu"
                    aria-label="Menu akun"
                    className="pas-pop fixed right-3 top-[68px] z-50 w-[min(296px,calc(100vw-24px))] overflow-hidden rounded-[18px] border border-line bg-white shadow-[0_18px_40px_rgba(60,25,0,0.22)] sm:absolute sm:right-0 sm:top-[54px] sm:w-[290px]"
                  >
                    <div className="flex items-center gap-3 bg-field px-4 py-3.5">
                      <UserAvatar
                        name={user.full_name}
                        role={user.role}
                        userId={user.id} avatarUrl={user.avatar_url}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[16px] font-extrabold text-ink">
                          {user.full_name}
                        </p>
                        <p className="truncate text-[12px] text-muted">
                          {user.email}
                        </p>
                        <Link
                          to={profilePath}
                          onClick={() => setMobileOpen(false)}
                          className="mt-1 inline-block text-[12px] font-bold text-pr-text hover:underline"
                        >
                          Kelola profil & foto
                        </Link>
                      </div>
                    </div>

                    <div className="border-t border-line p-2">
                      <Link
                        to={profilePath}
                        role="menuitem"
                        onClick={() => setMobileOpen(false)}
                        className="flex min-h-[44px] items-center gap-3 rounded-[12px] px-3 text-[14px] font-bold text-ink transition-colors hover:bg-field"
                      >
                        <UserCircle2 className="h-[18px] w-[18px] text-muted" aria-hidden="true" />
                        <span>Profil & Rekening</span>
                        <ChevronRight className="ml-auto h-4 w-4 text-muted" aria-hidden="true" />
                      </Link>

                      <div className="mt-1 border-t border-line pt-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMobileOpen(false); setMoreMenuOpen(false);
                            onLogout();
                          }}
                          className="flex min-h-[44px] w-full items-center gap-3 rounded-[12px] px-3 text-[14px] font-bold text-nt transition-colors hover:bg-err/70"
                        >
                          <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
                          <span>Keluar</span>
                        </button>
                      </div>
                    </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          <main
            ref={mainRef}
            tabIndex={-1}
            className="min-w-0 flex-1 px-4 pb-[104px] pt-4 focus:outline-none min-[700px]:px-[28px] min-[700px]:pt-[24px] lg:pb-[28px]"
          >
            <div key={location.pathname}>{children}</div>
          </main>
        </div>

                {user.role === "direktur" && moreMenuOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setMoreMenuOpen(false)}
              className="fixed inset-0 z-40 bg-transparent lg:hidden"
            />
            <div
              id="mobile-more-popover"
              role="menu"
              aria-label="Menu lainnya direktur"
              className="pas-pop fixed bottom-[88px] right-3 z-50 w-[236px] overflow-hidden rounded-[18px] border border-line bg-white p-2 shadow-[0_14px_34px_rgba(60,25,0,0.22)] lg:hidden"
            >
              <p className="px-3 pb-1.5 pt-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted">
                Menu lainnya
              </p>
              <Link
                to="/direktur/laporan-tim"
                role="menuitem"
                onClick={() => setMoreMenuOpen(false)}
                className={`flex min-h-[44px] items-center gap-3 rounded-[12px] px-3 text-[14px] font-bold transition-colors ${
                  location.pathname === "/direktur/laporan-tim"
                    ? "bg-soft text-pr-text"
                    : "text-ink hover:bg-field"
                }`}
              >
                <FileSpreadsheet className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span>Laporan tim</span>
                <ChevronRight className="ml-auto h-4 w-4 text-muted" aria-hidden="true" />
              </Link>
              <Link
                to="/direktur/ringkasan"
                role="menuitem"
                onClick={() => setMoreMenuOpen(false)}
                className={`mt-0.5 flex min-h-[44px] items-center gap-3 rounded-[12px] px-3 text-[14px] font-bold transition-colors ${
                  location.pathname === "/direktur/ringkasan"
                    ? "bg-soft text-pr-text"
                    : "text-ink hover:bg-field"
                }`}
              >
                <FileBarChart2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span>Rekap & Ringkasan</span>
                <ChevronRight className="ml-auto h-4 w-4 text-muted" aria-hidden="true" />
              </Link>
            </div>
          </>
        )}
                {invitePopup && (
          <InviteNotificationBanner
            invite={invitePopup}
            onDismiss={dismissInvitePopup}
          />
        )}
        {/* Mobile Bottom Navigation: Minimal Clean */}
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed inset-x-3 bottom-3 z-40 flex items-stretch rounded-[22px] border border-line bg-white px-1.5 py-1.5 shadow-[0_10px_30px_rgba(60,25,0,0.16)] lg:hidden"
        >
          {(user.role === "karyawan" ? menus : menus.slice(0, 4)).map((item) => {
            const Icon = item.label === "Dashboard" ? Home : item.icon;
            const active =
              location.pathname === item.path ||
              Boolean(item.matchPaths?.includes(location.pathname));
            const shortLabel =
              item.label === "Dashboard"
                ? "Beranda"
                : item.label === "Kalender kerja"
                  ? "Kalender"
                  : item.label === "Laporan kerja"
                    ? "Laporan"
                    : item.label === "Kalender tim"
                      ? "Tim"
                      : item.label === "Klaim & transfer"
                        ? "Klaim"
                        : item.label;

            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={`relative flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] px-1 pb-2.5 pt-1.5 text-[11px] leading-none transition-colors ${
                  active
                    ? "font-extrabold text-pr-text"
                    : "font-semibold text-muted hover:bg-field hover:text-ink"
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                <span className="truncate">{shortLabel}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 left-1/2 h-[3.5px] w-7 -translate-x-1/2 rounded-full bg-pr-hover"
                  />
                )}
              </Link>
            );
          })}

          {user.role === "direktur" && (
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setMobileOpen(false);
                setMoreMenuOpen((prev) => !prev);
              }}
              aria-expanded={moreMenuOpen}
              aria-controls="mobile-more-popover"
              className={`relative flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] px-1 pb-2.5 pt-1.5 text-[11px] leading-none transition-colors ${
                moreMenuOpen ||
                location.pathname === "/direktur/laporan-tim" ||
                location.pathname === "/direktur/ringkasan"
                  ? "font-extrabold text-pr-text"
                  : "font-semibold text-muted hover:bg-field hover:text-ink"
              }`}
            >
              <MoreHorizontal className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
              <span className="truncate">Lainnya</span>
              {(moreMenuOpen ||
                location.pathname === "/direktur/laporan-tim" ||
                location.pathname === "/direktur/ringkasan") && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 left-1/2 h-[3.5px] w-7 -translate-x-1/2 rounded-full bg-pr-hover"
                />
              )}
            </button>
          )}
        </nav>
      </div>
    </UserContext.Provider>
  );
}
