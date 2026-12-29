import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Banknote,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  MapPin,
  Maximize2,
  Minimize2,
  Receipt,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
  SleepingFoxEmpty,
} from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import {
  CALENDAR_STATUS_LEGEND,
  getScheduleStatusStyle,
} from "../../lib/scheduleStatus";
import { useWibClock } from "../../lib/useWibClock";
import type {
  ExpenseClaimItem,
  UserProfile,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const DAY_FULL = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const WEEK_MON_FIRST = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

type TeamCalendarMode = "month" | "week";

interface EmployeeSummary {
  id: string;
  name: string;
  jabatan: string;
  avatar_url?: string | null;
}

interface PlacedBar {
  schedule: WorkScheduleItem;
  startCol: number;
  endCol: number;
  lane: number;
}

interface DayBubbleState {
  dateKey: string;
  left: number;
  top: number;
}

interface ActivityEntry {
  id: string;
  kind: "claim" | "report" | "schedule";
  title: string;
  subtitle: string;
  to: string;
  timestamp: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function getTodayWibKey(): string {
  const wib = new Date(Date.now() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(wib.getUTCDate())}`;
}

function getWibDateKey(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(wib.getUTCDate())}`;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function toDateKey(utcDate: Date): string {
  return `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(utcDate.getUTCDate())}`;
}

function addDaysToKey(key: string, days: number): string {
  const dt = parseDateKey(key);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toDateKey(dt);
}

function getMondayKey(key: string): string {
  const dt = parseDateKey(key);
  const day = dt.getUTCDay();
  dt.setUTCDate(dt.getUTCDate() + (day === 0 ? -6 : 1 - day));
  return toDateKey(dt);
}

function diffDateKeys(aKey: string, bKey: string): number {
  return Math.round((parseDateKey(aKey).getTime() - parseDateKey(bKey).getTime()) / 86_400_000);
}

function formatTimeWIB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${pad2(wib.getUTCHours())}:${pad2(wib.getUTCMinutes())}`;
}

function formatDayShort(key: string): string {
  const dt = parseDateKey(key);
  return `${DAY_SHORT[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()].slice(0, 3)}`;
}

function formatDayHeading(key: string): string {
  const dt = parseDateKey(key);
  return `${DAY_FULL[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCFullYear()}`;
}

function getScheduleMembers(schedule: WorkScheduleItem): EmployeeSummary[] {
  const map = new Map<string, EmployeeSummary>();
  const picId = schedule.creator?.id || schedule.created_by;
  if (picId) {
    map.set(picId, {
      id: picId,
      name: schedule.creator?.full_name || "Karyawan",
      jabatan: schedule.creator?.jabatan || "Tim Lapangan",
      avatar_url: schedule.creator?.avatar_url ?? null,
    });
  }
  for (const p of schedule.participants || []) {
    if (p?.id && !map.has(p.id)) {
      map.set(p.id, {
        id: p.id,
        name: p.full_name,
        jabatan: p.jabatan || "Tim Lapangan",
        avatar_url: p.avatar_url ?? null,
      });
    }
  }
  return Array.from(map.values());
}

function isEmployeeInSchedule(schedule: WorkScheduleItem, employeeId: string): boolean {
  if ((schedule.creator?.id || schedule.created_by) === employeeId) return true;
  if (Array.isArray(schedule.participant_ids) && schedule.participant_ids.includes(employeeId)) {
    return true;
  }
  return Array.isArray(schedule.participants)
    ? schedule.participants.some((p) => p.id === employeeId)
    : false;
}

function packBarsIntoLanes(
  schedules: WorkScheduleItem[],
  startKeyWin: string,
  endKeyWin: string
): { bars: PlacedBar[]; laneCount: number } {
  const raw: Array<{ schedule: WorkScheduleItem; startCol: number; endCol: number }> = [];
  for (const s of schedules) {
    const sk = getWibDateKey(s.planned_start);
    const ek = getWibDateKey(s.planned_end) || sk;
    if (!sk || ek < startKeyWin || sk > endKeyWin) continue;
    const cs = sk < startKeyWin ? startKeyWin : sk;
    const ce = ek > endKeyWin ? endKeyWin : ek;
    const startCol = Math.max(0, Math.min(6, diffDateKeys(cs, startKeyWin)));
    const endCol = Math.max(startCol, Math.min(6, diffDateKeys(ce, startKeyWin)));
    raw.push({ schedule: s, startCol, endCol });
  }
  raw.sort((a, b) => a.startCol - b.startCol || b.endCol - a.endCol);
  const laneEnds: number[] = [];
  const bars: PlacedBar[] = [];
  for (const bar of raw) {
    let lane = laneEnds.findIndex((last) => last < bar.startCol);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(bar.endCol);
    } else {
      laneEnds[lane] = bar.endCol;
    }
    bars.push({ ...bar, lane });
  }
  return { bars, laneCount: Math.max(1, laneEnds.length) };
}

function buildMonthGridKeys(year: number, monthIndex: number): string[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const dow = firstDay.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  const gridStart = new Date(Date.UTC(year, monthIndex, 1 + offset));
  const totalDays = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((Math.abs(offset) + totalDays) / 7) * 7;

  return Array.from({ length: totalCells }, (_, idx) => {
    const dt = new Date(gridStart.getTime());
    dt.setUTCDate(gridStart.getUTCDate() + idx);
    return toDateKey(dt);
  });
}

// Memakai UserAvatar dengan avatarUrl={m.avatar_url || undefined} agar selalu sinkron dengan cache & AVATAR_UPDATED_EVENT
function MemberAvatarStack({
  members,
  sizeClass = "!h-5 !w-5",
}: {
  members: EmployeeSummary[];
  sizeClass?: string;
}) {
  const shown = members.slice(0, 3);
  const overflow = members.length - shown.length;
  return (
    <span className="inline-flex shrink-0 items-center -space-x-1.5">
      {shown.map((m) => (
        <span key={m.id} title={m.name} className="inline-flex rounded-full">
          <UserAvatar
            name={m.name}
            userId={m.id}
            avatarUrl={m.avatar_url || undefined}
            size="sm"
            className={`${sizeClass} !border !border-white`}
          />
        </span>
      ))}
      {overflow > 0 && (
        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full border border-white bg-ink/80 px-1 text-[9px] font-extrabold text-white">
          +{overflow}
        </span>
      )}
    </span>
  );
}

function renderActivityIcon(kind: ActivityEntry["kind"]) {
  if (kind === "claim") return <Receipt className="h-4 w-4" aria-hidden="true" />;
  if (kind === "report") return <ClipboardCheck className="h-4 w-4" aria-hidden="true" />;
  return <Calendar className="h-4 w-4" aria-hidden="true" />;
}

export function KalenderTimPage() {
  const wibClockLabel = useWibClock();
  const todayKey = useMemo(() => getTodayWibKey(), []);
  const todayDt = useMemo(() => parseDateKey(todayKey), [todayKey]);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  const [viewMode, setViewMode] = useState<TeamCalendarMode>("month");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [monthCursor, setMonthCursor] = useState({
    year: todayDt.getUTCFullYear(),
    month: todayDt.getUTCMonth(),
  });
  const [weekStartKey, setWeekStartKey] = useState(() => getMondayKey(todayKey));

  const [allSchedules, setAllSchedules] = useState<WorkScheduleItem[]>([]);
  const [registeredEmployees, setRegisteredEmployees] = useState<UserProfile[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState("all");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detailSchedule, setDetailSchedule] = useState<WorkScheduleItem | null>(null);
  const [dayBubble, setDayBubble] = useState<DayBubbleState | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (detailSchedule) setDetailSchedule(null);
      else if (dayBubble) setDayBubble(null);
      else if (isFullscreen) setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailSchedule, dayBubble, isFullscreen]);

  // Tutup bubble otomatis saat halaman atau grid kalender di-scroll agar tidak melayang tertinggal
  useEffect(() => {
    if (!dayBubble) return;
    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && bubbleRef.current && bubbleRef.current.contains(target)) {
        return;
      }
      setDayBubble(null);
    };
    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, [dayBubble]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [schRes, empRes, clmRes, repRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: UserProfile[] }>("/api/schedules/employees"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      setAllSchedules(schRes.data || []);
      setRegisteredEmployees(empRes.data || []);
      setClaims(clmRes.data || []);
      setReports(repRes.data || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat kalender tim.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onRealtime = () => { void loadData(); };
    window.addEventListener("pas:realtime-updated", onRealtime);
    return () => window.removeEventListener("pas:realtime-updated", onRealtime);
  }, [loadData]);

  const calendarSchedules = useMemo(
    () =>
      allSchedules.filter(
        (item) =>
          item.is_deleted !== true &&
          ["approved", "completed", "pending"].includes(item.status)
      ),
    [allSchedules]
  );

  const employees = useMemo(() => {
    const map = new Map<string, EmployeeSummary>();
    for (const emp of registeredEmployees) {
      map.set(emp.id, {
        id: emp.id,
        name: emp.full_name || "Karyawan",
        jabatan: emp.jabatan || "Tim Lapangan",
        avatar_url: emp.avatar_url ?? null,
      });
    }
    for (const s of calendarSchedules) {
      for (const m of getScheduleMembers(s)) {
        const prev = map.get(m.id);
        if (!prev) map.set(m.id, m);
        else if (!prev.avatar_url && m.avatar_url) map.set(m.id, { ...prev, avatar_url: m.avatar_url });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [registeredEmployees, calendarSchedules]);

  const visibleEmployees = useMemo(
    () => (selectedEmployee === "all" ? employees : employees.filter((e) => e.id === selectedEmployee)),
    [employees, selectedEmployee]
  );

  const filteredSchedules = useMemo(
    () =>
      selectedEmployee === "all"
        ? calendarSchedules
        : calendarSchedules.filter((s) => isEmployeeInSchedule(s, selectedEmployee)),
    [calendarSchedules, selectedEmployee]
  );

  // View Bulan (1 Bulan Penuh)
  const monthGridKeys = useMemo(
    () => buildMonthGridKeys(monthCursor.year, monthCursor.month),
    [monthCursor]
  );
  const monthRowCount = Math.max(5, Math.ceil(monthGridKeys.length / 7));
  const monthLabel = `${MONTHS[monthCursor.month]} ${monthCursor.year}`;

  const schedulesByDateKey = useMemo(() => {
    const map = new Map<string, WorkScheduleItem[]>();
    for (const key of monthGridKeys) map.set(key, []);
    for (const s of filteredSchedules) {
      const sk = getWibDateKey(s.planned_start);
      const ek = getWibDateKey(s.planned_end) || sk;
      if (!sk) continue;
      for (const key of monthGridKeys) {
        if (key >= sk && key <= ek) map.get(key)?.push(s);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(a.planned_start).getTime() - new Date(b.planned_start).getTime());
    }
    return map;
  }, [filteredSchedules, monthGridKeys]);

  // View Minggu (1 Minggu / 7 Hari: Sen-Min)
  const weekDayKeys = useMemo(
    () => Array.from({ length: 7 }, (_, idx) => addDaysToKey(weekStartKey, idx)),
    [weekStartKey]
  );
  const weekEndKey = weekDayKeys[6];

  const weekRangeLabel = useMemo(() => {
    const sDt = parseDateKey(weekDayKeys[0]);
    const eDt = parseDateKey(weekEndKey);
    if (sDt.getUTCMonth() === eDt.getUTCMonth() && sDt.getUTCFullYear() === eDt.getUTCFullYear()) {
      return `${sDt.getUTCDate()}-${eDt.getUTCDate()} ${MONTHS[eDt.getUTCMonth()]} ${eDt.getUTCFullYear()}`;
    }
    return `${sDt.getUTCDate()} ${MONTHS[sDt.getUTCMonth()].slice(0, 3)} - ${eDt.getUTCDate()} ${MONTHS[eDt.getUTCMonth()].slice(0, 3)} ${eDt.getUTCFullYear()}`;
  }, [weekDayKeys, weekEndKey]);

  const employeeRows = useMemo(
    () =>
      visibleEmployees.map((emp) => {
        const empSchedules = calendarSchedules.filter((s) => isEmployeeInSchedule(s, emp.id));
        const { bars, laneCount } = packBarsIntoLanes(empSchedules, weekStartKey, weekEndKey);
        return { employee: emp, bars, laneCount };
      }),
    [visibleEmployees, calendarSchedules, weekStartKey, weekEndKey]
  );

  const recentActivities = useMemo<ActivityEntry[]>(() => {
    const entries: ActivityEntry[] = [];
    for (const c of claims) {
      if (c.status === "pending" || c.status === "approved") {
        entries.push({
          id: `clm-${c.id}`,
          kind: "claim",
          title: `${c.status === "pending" ? "Klaim menunggu" : "Siap ditransfer"} · ${formatRupiah(c.status === "approved" ? c.total_approved || c.total_submitted : c.total_submitted)}`,
          subtitle: `${c.recipient?.full_name || c.submitter?.full_name || "Karyawan"} · ${c.claim_number}`,
          to: "/direktur/klaim-tim",
          timestamp: c.reviewed_at || c.created_at,
        });
      }
    }
    for (const r of reports) {
      if (r.status !== "draft") {
        entries.push({
          id: `rep-${r.id}`,
          kind: "report",
          title: `Log Work Report · ${r.schedule?.title || "Pekerjaan"}`,
          subtitle: `${r.submitter?.full_name || "Karyawan"} · ${r.schedule?.status === "completed" ? "Selesai" : "In Progress"}`,
          to: "/direktur/laporan-tim",
          timestamp: r.created_at,
        });
      }
    }
    for (const s of calendarSchedules) {
      if (s.status === "pending" || s.status === "completed") {
        entries.push({
          id: `sch-${s.id}`,
          kind: "schedule",
          title: `${s.status === "pending" ? "Pengajuan jadwal" : "Pekerjaan selesai"} · ${s.title}`,
          subtitle: `${s.creator?.full_name || "Karyawan"} · ${s.client_location}`,
          to: s.status === "pending" ? "/direktur/persetujuan" : "/direktur/laporan-tim",
          timestamp: s.status === "completed" ? s.actual_end || s.planned_end : s.planned_start,
        });
      }
    }
    return entries
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 5);
  }, [claims, reports, calendarSchedules]);

  function openDayBubble(dateKey: string, event: MouseEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const w = 330;
    const h = 320;
    const m = 12;
    let left = rect.right + 8;
    if (left + w > window.innerWidth - m) left = Math.max(m, rect.left - w - 8);
    let top = rect.top;
    if (top + h > window.innerHeight - m) top = Math.max(m, window.innerHeight - h - m);
    setDayBubble({ dateKey, left, top });
  }

  function handlePrev() {
    setDayBubble(null);
    if (viewMode === "month") {
      setMonthCursor((p) => (p.month === 0 ? { year: p.year - 1, month: 11 } : { year: p.year, month: p.month - 1 }));
    } else {
      setWeekStartKey((p) => addDaysToKey(p, -7));
    }
  }

  function handleNext() {
    setDayBubble(null);
    if (viewMode === "month") {
      setMonthCursor((p) => (p.month === 11 ? { year: p.year + 1, month: 0 } : { year: p.year, month: p.month + 1 }));
    } else {
      setWeekStartKey((p) => addDaysToKey(p, 7));
    }
  }

  const bubbleSchedules = useMemo(
    () => (dayBubble ? schedulesByDateKey.get(dayBubble.dateKey) || [] : []),
    [dayBubble, schedulesByDateKey]
  );

  const bubbleMemberCount = useMemo(() => {
    const ids = new Set<string>();
    for (const s of bubbleSchedules) for (const m of getScheduleMembers(s)) ids.add(m.id);
    return ids.size;
  }, [bubbleSchedules]);

  const detailMembers = useMemo(
    () => (detailSchedule ? getScheduleMembers(detailSchedule) : []),
    [detailSchedule]
  );

  const maxVisibleMonthEvents = isFullscreen ? 3 : 2;

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex h-screen w-screen flex-col bg-card"
          : "space-y-3"
      }
    >
      {/* Header Ringkas (tanpa teks jumlah anggota terdaftar) */}
      {!isFullscreen && (
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-ink">Kalender Tim</h1>
            <p className="text-[11px] font-medium text-muted">{wibClockLabel}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-muted">
            {CALENDAR_STATUS_LEGEND.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5 text-ink">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.dotColor }}
                  aria-hidden="true"
                />
                {item.label}
              </span>
            ))}
          </div>
        </header>
      )}

      {/* Surface Kalender Minimalis ala macOS Calendar */}
      <div
        className={
          isFullscreen
            ? "flex min-h-0 flex-1 flex-col bg-card"
            : "flex flex-col overflow-hidden rounded-[16px] border border-line bg-card shadow-xs"
        }
        style={!isFullscreen ? { height: "calc(100vh - 156px)", minHeight: "520px" } : undefined}
      >
        {/* Topbar 1 Baris: Kiri (< Tanggal > + legend saat fullscreen) | Tengah (Minggu/Bulan) | Kanan (Filter + Fullscreen + Refresh) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-card px-3.5 py-2">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={viewMode === "month" ? "Bulan sebelumnya" : "Minggu sebelumnya"}
                onClick={handlePrev}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <h2 className="px-1 text-sm font-extrabold tracking-tight text-ink sm:text-base">
                {viewMode === "month" ? monthLabel : weekRangeLabel}
              </h2>
              <button
                type="button"
                aria-label={viewMode === "month" ? "Bulan berikutnya" : "Minggu berikutnya"}
                onClick={handleNext}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isFullscreen && (
              <div className="hidden items-center gap-2.5 border-l border-line pl-3 text-[11px] font-semibold lg:flex">
                {CALENDAR_STATUS_LEGEND.map((item) => (
                  <span key={item.key} className="inline-flex items-center gap-1 text-ink">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: item.dotColor }}
                      aria-hidden="true"
                    />
                    {item.shortLabel}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Mode tampilan kalender tim"
            className="inline-flex rounded-[9px] border border-line bg-field p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "week"}
              onClick={() => {
                setViewMode("week");
                setDayBubble(null);
              }}
              className={`min-h-[30px] cursor-pointer rounded-[7px] px-3 text-xs font-bold transition-colors ${
                viewMode === "week" ? "bg-pr text-ink" : "text-muted hover:text-ink"
              }`}
            >
              Minggu
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "month"}
              onClick={() => {
                setViewMode("month");
                setDayBubble(null);
              }}
              className={`min-h-[30px] cursor-pointer rounded-[7px] px-3 text-xs font-bold transition-colors ${
                viewMode === "month" ? "bg-pr text-ink" : "text-muted hover:text-ink"
              }`}
            >
              Bulan
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <label htmlFor="kalender-tim-employee-filter" className="sr-only">
              Filter anggota tim
            </label>
            <select
              id="kalender-tim-employee-filter"
              aria-label="Filter anggota tim"
              value={selectedEmployee}
              onChange={(e) => {
                setSelectedEmployee(e.target.value);
                setDayBubble(null);
              }}
              className="min-h-[32px] cursor-pointer rounded-[8px] border border-ctrl-border bg-field px-2.5 text-xs font-semibold text-ink focus:border-pr focus:outline-none"
            >
              <option value="all">Semua ({employees.length})</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setDayBubble(null);
                setIsFullscreen((p) => !p);
              }}
              aria-label={isFullscreen ? "Keluar layar penuh" : "Layar penuh kalender"}
              title={isFullscreen ? "Keluar layar penuh (Esc)" : "Layar penuh"}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[8px] border border-ctrl-border bg-card px-2.5 text-xs font-bold text-ink transition-colors hover:bg-soft"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Keluar</span>
                </>
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              aria-label="Muat ulang kalender"
              title="Muat ulang"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3">
            <ErrorAlert message={errorMessage} onRetry={() => void loadData()} />
          </div>
        )}

        {loading ? (
          <div className="p-4">
            <LoadingCardSkeleton rows={5} label="Memuat kalender tim..." />
          </div>
        ) : viewMode === "month" ? (
          /* ===== VIEW BULAN (STICKY HEADER HARI + AVATAR TERSINKRON + BUBBLE POPOVER) ===== */
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="flex min-h-full min-w-[740px] flex-col">
              <div className="sticky top-0 z-20 grid shrink-0 grid-cols-7 border-b border-line bg-field">
                {WEEK_MON_FIRST.map((dayName, idx) => (
                  <div
                    key={dayName}
                    className={`border-r border-line px-2 py-1.5 text-right text-[11px] font-bold uppercase tracking-wider last:border-r-0 ${
                      idx >= 5 ? "text-pr-text" : "text-muted"
                    }`}
                  >
                    {dayName}
                  </div>
                ))}
              </div>

              <div
                className="grid flex-1 grid-cols-7"
                style={{ gridTemplateRows: `repeat(${monthRowCount}, minmax(94px, 1fr))` }}
              >
                {monthGridKeys.map((dateKey) => {
                  const dt = parseDateKey(dateKey);
                  const isCurrentMonth = dt.getUTCMonth() === monthCursor.month;
                  const isToday = dateKey === todayKey;
                  const isSelectedDay = dayBubble?.dateKey === dateKey;
                  const daySchedules = schedulesByDateKey.get(dateKey) || [];
                  const shown = daySchedules.slice(0, maxVisibleMonthEvents);
                  const hiddenCount = daySchedules.length - shown.length;

                  return (
                    <div
                      key={dateKey}
                      onClick={(e) => {
                        if (daySchedules.length > 0) openDayBubble(dateKey, e);
                        else setDayBubble(null);
                      }}
                      className={`flex flex-col border-b border-r border-line p-1.5 transition-colors last:border-r-0 ${
                        daySchedules.length > 0 ? "cursor-pointer" : ""
                      } ${
                        isSelectedDay
                          ? "bg-pr/15 ring-1 ring-inset ring-pr"
                          : !isCurrentMonth
                            ? "bg-field text-out-month"
                            : "bg-card hover:bg-soft/25"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between">
                        {daySchedules.length > 0 ? (
                          <span className="text-[10px] font-bold text-muted">
                            {daySchedules.length}
                          </span>
                        ) : (
                          <span />
                        )}
                        <span
                          className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1 text-[11px] font-extrabold ${
                            isToday
                              ? "bg-pr text-ink"
                              : isCurrentMonth
                                ? "text-ink"
                                : "text-out-month"
                          }`}
                        >
                          {dt.getUTCDate() === 1
                            ? `${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()].slice(0, 3)}`
                            : dt.getUTCDate()}
                        </span>
                      </div>

                      <div className="flex-1 space-y-1">
                        {shown.map((sch) => {
                          const style = getScheduleStatusStyle(sch.status);
                          const members = getScheduleMembers(sch);
                          return (
                            <button
                              key={`${dateKey}-${sch.id}`}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDayBubble(dateKey, e);
                              }}
                              style={{
                                backgroundColor: style.bgColor,
                                borderLeftColor: style.dotColor,
                                color: style.textColor,
                              }}
                              className="flex w-full cursor-pointer items-center justify-between gap-1 rounded-[6px] border-l-[3px] px-1.5 py-1 text-left transition hover:brightness-95"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-[10.5px] font-extrabold leading-tight">
                                  {sch.title}
                                </p>
                                <p className="mt-0.5 break-words text-[9.5px] font-semibold leading-tight opacity-85">
                                  {formatTimeWIB(sch.planned_start)}-{formatTimeWIB(sch.planned_end)} WIB
                                </p>
                              </div>
                              <MemberAvatarStack members={members} sizeClass="!h-4 !w-4" />
                            </button>
                          );
                        })}

                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDayBubble(dateKey, e);
                            }}
                            className="w-full cursor-pointer rounded px-1 text-left text-[10px] font-extrabold text-pr-text hover:underline"
                          >
                            +{hiddenCount} lainnya
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : employeeRows.length === 0 ? (
          <div className="p-4">
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
              title="Belum ada anggota tim terdaftar"
              description="Tambahkan akun karyawan agar jadwal tim tampil pada tampilan mingguan."
            />
          </div>
        ) : (
          /* ===== VIEW MINGGU (1 MINGGU / 7 HARI, GARIS PENUH TANPA SPOT KOSONG) ===== */
          <>
            <div className="hidden min-h-0 flex-1 overflow-auto md:flex md:flex-col">
              <div className="flex min-h-full min-w-[820px] flex-col">
                <div className="sticky top-0 z-20 grid shrink-0 grid-cols-[185px_1fr] border-b border-line bg-field">
                  <div className="sticky left-0 z-30 flex items-center border-r border-line bg-field px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                    Karyawan ({employeeRows.length})
                  </div>
                  <div className="grid grid-cols-7">
                    {weekDayKeys.map((key) => {
                      const dt = parseDateKey(key);
                      const isToday = key === todayKey;
                      const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
                      return (
                        <div
                          key={key}
                          className={`border-r border-line px-2 py-1.5 text-center last:border-r-0 ${
                            isToday
                              ? "bg-pr text-ink"
                              : isWeekend
                                ? "bg-soft/60 text-muted"
                                : "text-ink"
                          }`}
                        >
                          <p className="text-[10px] font-bold uppercase">
                            {DAY_SHORT[dt.getUTCDay()]}
                          </p>
                          <p className="text-xs font-extrabold">{dt.getUTCDate()}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-1 flex-col divide-y divide-line">
                  {employeeRows.map(({ employee, bars, laneCount }) => {
                    const laneHeight = 54;
                    const rowHeight = Math.max(72, laneCount * laneHeight + 14);
                    return (
                      <div
                        key={employee.id}
                        className="grid shrink-0 grid-cols-[185px_1fr]"
                        style={{ minHeight: `${rowHeight}px` }}
                      >
                        <div className="sticky left-0 z-10 flex items-center gap-2 border-r border-line bg-card px-3 py-2">
                          <UserAvatar
                            name={employee.name}
                            userId={employee.id}
                            avatarUrl={employee.avatar_url || undefined}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-ink">
                              {employee.name}
                            </p>
                            <p className="truncate text-[10px] text-muted">{employee.jabatan}</p>
                          </div>
                        </div>

                        <div className="relative">
                          <div className="grid h-full grid-cols-7">
                            {weekDayKeys.map((key) => {
                              const dt = parseDateKey(key);
                              const isToday = key === todayKey;
                              const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
                              return (
                                <div
                                  key={key}
                                  className={`border-r border-line last:border-r-0 ${
                                    isToday ? "bg-pr/10" : isWeekend ? "bg-soft/40" : ""
                                  }`}
                                />
                              );
                            })}
                          </div>

                          <div className="pointer-events-none absolute inset-0 py-1.5">
                            {bars.map((bar) => {
                              const leftPct = (bar.startCol / 7) * 100;
                              const widthPct = ((bar.endCol - bar.startCol + 1) / 7) * 100;
                              const style = getScheduleStatusStyle(bar.schedule.status);
                              return (
                                <button
                                  key={bar.schedule.id}
                                  type="button"
                                  onClick={() => setDetailSchedule(bar.schedule)}
                                  title={`${bar.schedule.title} (${formatTimeWIB(bar.schedule.planned_start)}-${formatTimeWIB(bar.schedule.planned_end)} WIB · ${style.label})`}
                                  style={{
                                    left: `calc(${leftPct}% + 3px)`,
                                    width: `calc(${widthPct}% - 6px)`,
                                    top: `${6 + bar.lane * laneHeight}px`,
                                    minHeight: `${laneHeight - 6}px`,
                                    backgroundColor: style.bgColor,
                                    borderLeftColor: style.dotColor,
                                    borderColor: style.borderColor,
                                    color: style.textColor,
                                  }}
                                  className="pointer-events-auto absolute flex cursor-pointer flex-col justify-center rounded-[8px] border border-l-[3px] px-2 py-1 text-left transition hover:z-20 hover:brightness-95"
                                >
                                  <span className="break-words text-[11px] font-extrabold leading-tight">
                                    {bar.schedule.title}
                                  </span>
                                  <span className="mt-0.5 text-[10px] font-semibold leading-tight opacity-85">
                                    {formatTimeWIB(bar.schedule.planned_start)}-{formatTimeWIB(bar.schedule.planned_end)} WIB · {style.shortLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Filler grid vertikal agar tidak ada ruang putih kosong saat layar penuh */}
                  <div className="grid min-h-[48px] flex-1 grid-cols-[185px_1fr]">
                    <div className="border-r border-line bg-field/30" />
                    <div className="grid grid-cols-7">
                      {weekDayKeys.map((key) => {
                        const dt = parseDateKey(key);
                        const isToday = key === todayKey;
                        const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
                        return (
                          <div
                            key={`fill-${key}`}
                            className={`border-r border-line last:border-r-0 ${
                              isToday ? "bg-pr/5" : isWeekend ? "bg-soft/30" : ""
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile (< 768px) */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 md:hidden">
              {employeeRows.map(({ employee, bars }) => (
                <section key={employee.id} className="rounded-[14px] border border-line bg-card p-3">
                  <div className="flex items-center gap-2 border-b border-line pb-2">
                    <UserAvatar
                      name={employee.name}
                      userId={employee.id}
                      avatarUrl={employee.avatar_url || undefined}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-xs font-extrabold text-ink">{employee.name}</h3>
                      <p className="truncate text-[11px] text-muted">{employee.jabatan}</p>
                    </div>
                    <StatusPill tone="neutral">{bars.length} jadwal</StatusPill>
                  </div>
                  {bars.length === 0 ? (
                    <SleepingFoxEmpty compact title="Kosong pada minggu ini" />
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {bars.map((bar) => {
                        const style = getScheduleStatusStyle(bar.schedule.status);
                        const sk = getWibDateKey(bar.schedule.planned_start);
                        const ek = getWibDateKey(bar.schedule.planned_end) || sk;
                        return (
                          <button
                            key={bar.schedule.id}
                            type="button"
                            onClick={() => setDetailSchedule(bar.schedule)}
                            style={{
                              backgroundColor: style.bgColor,
                              borderLeftColor: style.dotColor,
                              color: style.textColor,
                            }}
                            className="flex w-full cursor-pointer flex-col rounded-[10px] border-l-[3px] px-2.5 py-2 text-left"
                          >
                            <span className="break-words text-xs font-extrabold">{bar.schedule.title}</span>
                            <span className="mt-0.5 text-[11px] font-semibold opacity-85">
                              {sk === ek
                                ? `${formatDayShort(sk)} · ${formatTimeWIB(bar.schedule.planned_start)}-${formatTimeWIB(bar.schedule.planned_end)} WIB`
                                : `${formatDayShort(sk)} sampai ${formatDayShort(ek)}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Aktivitas Terbaru (disembunyikan saat Full Screen) */}
      {!isFullscreen && (
        <section className="rounded-[16px] border border-line bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-ink">Aktivitas terbaru</h2>
              <p className="text-[11px] text-muted">
                Ringkasan klaim, log Work Report, dan pengajuan jadwal tim terbaru
              </p>
            </div>
            <Link
              to="/direktur/persetujuan"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft"
            >
              <span>Lihat semua persetujuan</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {recentActivities.length === 0 ? (
            <div className="mt-3">
              <SleepingFoxEmpty compact title="Belum ada aktivitas terbaru" />
            </div>
          ) : (
            <div className="mt-3 divide-y divide-line">
              {recentActivities.map((act) => (
                <Link
                  key={act.id}
                  to={act.to}
                  className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-soft/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-soft text-pr-text">
                      {act.kind === "claim" ? (
                        <Banknote className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        renderActivityIcon(act.kind)
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold text-ink">{act.title}</p>
                      <p className="truncate text-[11px] text-muted">{act.subtitle}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Bubble Popover Detail Harian (dengan avatar karyawan & otomatis tutup saat scroll) */}
      {dayBubble && (
        <>
          <div
            className="fixed inset-0 z-[55]"
            onClick={() => setDayBubble(null)}
            aria-hidden="true"
          />
          <div
            ref={bubbleRef}
            role="dialog"
            aria-label={`Jadwal tanggal ${formatDayHeading(dayBubble.dateKey)}`}
            style={{ left: `${dayBubble.left}px`, top: `${dayBubble.top}px` }}
            className="fixed z-[60] w-[330px] max-w-[calc(100vw-24px)] rounded-[16px] border border-line bg-card p-3.5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-line pb-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-ink">
                  {formatDayHeading(dayBubble.dateKey)}
                </h3>
                <p className="mt-0.5 text-[11px] font-medium text-muted">
                  {bubbleSchedules.length} jadwal · {bubbleMemberCount} anggota bertugas
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup rincian tanggal"
                onClick={() => setDayBubble(null)}
                className="-mr-2 -mt-1.5 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-soft hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 max-h-[260px] divide-y divide-line overflow-y-auto">
              {bubbleSchedules.map((sch) => {
                const style = getScheduleStatusStyle(sch.status);
                const members = getScheduleMembers(sch);
                const memberText = members.map((m) => m.name).join(", ");
                return (
                  <button
                    key={`bubble-${sch.id}`}
                    type="button"
                    onClick={() => {
                      setDayBubble(null);
                      setDetailSchedule(sch);
                    }}
                    className="flex w-full cursor-pointer items-start gap-2.5 py-2.5 text-left transition-colors hover:bg-soft/40"
                  >
                    <span
                      className="mt-0.5 h-9 w-1 shrink-0 rounded-full"
                      style={{ backgroundColor: style.dotColor }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-xs font-extrabold text-ink">{sch.title}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {formatTimeWIB(sch.planned_start)} sampai {formatTimeWIB(sch.planned_end)} · {memberText}
                      </p>
                    </div>
                    <MemberAvatarStack members={members} sizeClass="!h-6 !w-6" />
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Modal Detail Jadwal (avatar tersinkron + ikon profil pada daftar Anggota Tim) */}
      <AppModal
        open={Boolean(detailSchedule)}
        onClose={() => setDetailSchedule(null)}
        title={detailSchedule ? detailSchedule.title : ""}
        subtitle={
          detailSchedule
            ? `${detailSchedule.creator?.full_name || "Karyawan"} · ${detailSchedule.category}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {detailSchedule && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line bg-field px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar
                  name={detailSchedule.creator?.full_name || "Karyawan"}
                  userId={detailSchedule.creator?.id || detailSchedule.created_by}
                  avatarUrl={detailSchedule.creator?.avatar_url || undefined}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">
                    {detailSchedule.creator?.full_name || "Karyawan"}
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    {detailSchedule.creator?.jabatan || "Tim Lapangan"}
                  </p>
                </div>
              </div>
              <StatusPill
                tone={
                  detailSchedule.status === "pending"
                    ? "warning"
                    : detailSchedule.status === "completed"
                      ? "success"
                      : "info"
                }
              >
                {getScheduleStatusStyle(detailSchedule.status).label}
              </StatusPill>
            </div>

            <div className="space-y-2.5 text-xs text-muted">
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-pr-text" aria-hidden="true" />
                <span className="font-bold text-ink">{detailSchedule.client_location}</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="font-medium text-ink">
                  {formatDateTimeWIB(detailSchedule.planned_start)} sampai{" "}
                  {formatDateTimeWIB(detailSchedule.planned_end)}
                </span>
              </p>
            </div>

            <div className="rounded-[14px] border border-line bg-field p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                <Users className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                Anggota tim ({detailMembers.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {detailMembers.map((member, idx) => (
                  <span
                    key={member.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card py-1 pl-1.5 pr-2.5 text-xs font-bold text-ink"
                  >
                    <UserAvatar
                      name={member.name}
                      userId={member.id}
                      avatarUrl={member.avatar_url || undefined}
                      size="sm"
                      className="!h-5 !w-5 !border"
                    />
                    <span>{member.name}</span>
                    {idx === 0 && (
                      <span className="rounded-full bg-pr/20 px-1.5 py-0.5 text-[10px] font-extrabold text-pr-text">
                        PIC
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>

            {detailSchedule.description && (
              <div className="rounded-[14px] border border-line bg-field p-3.5 text-xs text-ink">
                <p className="mb-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  Deskripsi pekerjaan
                </p>
                <p className="whitespace-pre-wrap">{detailSchedule.description}</p>
              </div>
            )}

            {detailSchedule.edit_reason && (
              <div className="rounded-[14px] border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <span className="font-extrabold">Alasan edit jadwal: </span>
                <span>{detailSchedule.edit_reason}</span>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
              {detailSchedule.status === "pending" && (
                <Link
                  to="/direktur/persetujuan"
                  className="inline-flex min-h-[40px] items-center rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  Proses di Persetujuan
                </Link>
              )}
              <Link
                to="/direktur/laporan-tim"
                className="inline-flex min-h-[40px] items-center rounded-[10px] border border-ctrl-border bg-field px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Lihat Work Report
              </Link>
              <button
                type="button"
                onClick={() => setDetailSchedule(null)}
                className="min-h-[40px] cursor-pointer rounded-[10px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </AppModal>
    </div>
  );
}
