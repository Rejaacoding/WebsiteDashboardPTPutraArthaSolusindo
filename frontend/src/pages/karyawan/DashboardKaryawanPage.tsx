import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MapPin,
  MoreVertical,
  Plus,
} from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  SleepingFoxEmpty,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { useWibClock } from "../../lib/useWibClock";
import { formatRupiah } from "../../lib/format";
import type {
  ClaimStatus,
  ExpenseClaimItem,
  ReportResultStatus,
  ScheduleStatus,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const DAY_INITIAL = ["S", "S", "R", "K", "J", "S", "M"];
const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getTodayWibKey(): string {
  const wib = new Date(Date.now() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(
    wib.getUTCDate()
  )}`;
}

function getWibDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(
    wib.getUTCDate()
  )}`;
}


function formatTimeWIB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${pad2(wib.getUTCHours())}:${pad2(wib.getUTCMinutes())}`;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function toDateKey(utcDate: Date): string {
  return `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(
    utcDate.getUTCDate()
  )}`;
}

function addDays(key: string, days: number): string {
  const dt = parseDateKey(key);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toDateKey(dt);
}

function getWeekDates(anchorKey: string): string[] {
  const dt = parseDateKey(anchorKey);
  const dayOfWeek = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dayOfWeek);
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(dt.getTime());
    cur.setUTCDate(dt.getUTCDate() + i);
    return toDateKey(cur);
  });
}

function getMonthGrid(
  year: number,
  monthIndex: number
): Array<{ key: string; inMonth: boolean; day: number; isWeekend: boolean }> {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = (first.getUTCDay() + 6) % 7;
  const gridStart = new Date(Date.UTC(year, monthIndex, 1 - startOffset));
  return Array.from({ length: 42 }, (_, i) => {
    const cur = new Date(gridStart.getTime());
    cur.setUTCDate(gridStart.getUTCDate() + i);
    const weekday = (cur.getUTCDay() + 6) % 7;
    return {
      key: toDateKey(cur),
      inMonth: cur.getUTCMonth() === monthIndex,
      day: cur.getUTCDate(),
      isWeekend: weekday >= 5,
    };
  });
}

function scheduleOccursOnDate(item: WorkScheduleItem, dateKey: string): boolean {
  const startKey = getWibDateKey(item.planned_start);
  const endKey = getWibDateKey(item.planned_end) || startKey;
  if (!startKey) return false;
  return dateKey >= startKey && dateKey <= endKey;
}

function formatShortDate(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  return `${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCFullYear()}`;
}

function formatShortRangeWIB(startIso: string, endIso: string): string {
  const sKey = getWibDateKey(startIso);
  const eKey = getWibDateKey(endIso);
  if (!sKey) return "-";
  const sDt = parseDateKey(sKey);
  const sMonth = MONTH_NAMES[sDt.getUTCMonth()].slice(0, 3);
  if (!eKey || sKey === eKey) {
    return `${sDt.getUTCDate()} ${sMonth} · ${formatTimeWIB(startIso)} - ${formatTimeWIB(endIso)} WIB`;
  }
  const eDt = parseDateKey(eKey);
  const eMonth = MONTH_NAMES[eDt.getUTCMonth()].slice(0, 3);
  if (sMonth === eMonth) {
    return `${sDt.getUTCDate()} - ${eDt.getUTCDate()} ${sMonth}`;
  }
  return `${sDt.getUTCDate()} ${sMonth} - ${eDt.getUTCDate()} ${eMonth}`;
}

function getCategoryColor(category: string): string {
  switch (category) {
    case "Instalasi":
      return "var(--c-instalasi)";
    case "Survey":
      return "var(--c-survey)";
    case "Rapat":
      return "var(--c-rapat)";
    case "Review":
      return "var(--c-review)";
    default:
      return "var(--muted)";
  }
}

function scheduleStatusMeta(status: ScheduleStatus): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case "approved":
      return { label: "Disetujui", tone: "success" };
    case "completed":
      return { label: "Selesai", tone: "accent" };
    case "pending":
      return { label: "Menunggu", tone: "warning" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Draft", tone: "neutral" };
  }
}

function claimStatusMeta(status: ClaimStatus): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case "claimed":
      return { label: "Claimed", tone: "success" };
    case "approved":
      return { label: "Disetujui", tone: "info" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Menunggu", tone: "warning" };
  }
}

function reportResultLabel(result?: ReportResultStatus): string {
  switch (result) {
    case "sebagian":
      return "Sebagian";
    case "perlu_kunjungan_ulang":
      return "Perlu kunjungan ulang";
    default:
      return "Tuntas";
  }
}

function extractFilename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

type ScheduleTabKey = "today" | "week" | "pending";

function getWibGreeting(): string {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).format(new Date());
  const hour = Number.parseInt(hourStr, 10);
  if (hour >= 4 && hour <= 10) return "Selamat pagi";
  if (hour >= 11 && hour <= 17) return "Selamat siang";
  return "Selamat malam";
}
export function DashboardKaryawanPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const todayKey = useMemo(() => getTodayWibKey(), []);
  const wibClockLabel = useWibClock();

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ScheduleTabKey>("today");
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(
    () => {
      const dt = parseDateKey(todayKey);
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    }
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [schRes, repRes, clmRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
      ]);
      setSchedules(schRes.data || []);
      setReports(repRes.data || []);
      setClaims(clmRes.data || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat ringkasan dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCalendarSchedules = useMemo(
    () =>
      schedules.filter((s) =>
        ["approved", "completed", "pending"].includes(s.status)
      ),
    [schedules]
  );

  const todaySchedules = useMemo(
    () =>
      activeCalendarSchedules
        .filter((s) => scheduleOccursOnDate(s, todayKey))
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        ),
    [activeCalendarSchedules, todayKey]
  );

  const weekDates = useMemo(() => getWeekDates(todayKey), [todayKey]);

  const weekRows = useMemo(
    () =>
      weekDates.map((dateKey, idx) => {
        const dt = parseDateKey(dateKey);
        const dayEvents = activeCalendarSchedules
          .filter((s) => scheduleOccursOnDate(s, dateKey))
          .sort(
            (a, b) =>
              new Date(a.planned_start).getTime() -
              new Date(b.planned_start).getTime()
          );
        return {
          dateKey,
          label: `${DAY_SHORT[idx]} ${dt.getUTCDate()}`,
          events: dayEvents,
        };
      }),
    [weekDates, activeCalendarSchedules]
  );

  const pendingSchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.status === "pending")
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        ),
    [schedules]
  );

  const eventDateStatus = useMemo(() => {
    const map = new Map<string, "scheduled" | "pending">();
    for (const s of activeCalendarSchedules) {
      const startKey = getWibDateKey(s.planned_start);
      const endKey = getWibDateKey(s.planned_end) || startKey;
      if (!startKey) continue;
      const kind = s.status === "pending" ? "pending" : "scheduled";
      let cursor = startKey;
      let guard = 0;
      while (cursor <= endKey && guard < 31) {
        if (kind === "scheduled" || !map.has(cursor)) {
          map.set(cursor, kind);
        }
        cursor = addDays(cursor, 1);
        guard += 1;
      }
    }
    return map;
  }, [activeCalendarSchedules]);

  const miniGrid = useMemo(
    () => getMonthGrid(miniMonth.year, miniMonth.month),
    [miniMonth]
  );

  const selectedDateAgenda = useMemo(
    () =>
      activeCalendarSchedules
        .filter((s) => scheduleOccursOnDate(s, selectedDateKey))
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        ),
    [activeCalendarSchedules, selectedDateKey]
  );

  const latestSubmissions = useMemo(
    () =>
      [...schedules]
        .sort(
          (a, b) =>
            new Date(b.planned_start).getTime() -
            new Date(a.planned_start).getTime()
        )
        .slice(0, 2),
    [schedules]
  );

  const latestReport = useMemo(() => {
    if (reports.length === 0) return null;
    return [...reports].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )[0];
  }, [reports]);

  const claimStats = useMemo(() => {
    const totalSubmitted = claims.reduce(
      (sum, c) => sum + Number(c.total_submitted || 0),
      0
    );
    const sumByStatus = {
      claimed: 0,
      approved: 0,
      pending: 0,
      rejected: 0,
    };
    for (const c of claims) {
      if (c.status === "claimed") {
        sumByStatus.claimed += Number(c.total_approved || c.total_submitted || 0);
      } else if (c.status === "approved") {
        sumByStatus.approved += Number(
          c.total_approved || c.total_submitted || 0
        );
      } else if (c.status === "pending") {
        sumByStatus.pending += Number(c.total_submitted || 0);
      } else if (c.status === "rejected") {
        sumByStatus.rejected += Number(c.total_submitted || 0);
      }
    }
    const pct = (amount: number) =>
      totalSubmitted > 0
        ? Math.min(100, Math.round((amount / totalSubmitted) * 100))
        : 0;

    const latestClaim =
      claims.length > 0
        ? [...claims].sort(
            (a, b) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          )[0]
        : null;

    return {
      totalSubmitted,
      count: claims.length,
      bars: [
        {
          key: "claimed",
          label: "Claimed",
          amount: sumByStatus.claimed,
          percent: pct(sumByStatus.claimed),
          color: "var(--ok-btn)",
        },
        {
          key: "approved",
          label: "Disetujui",
          amount: sumByStatus.approved,
          percent: pct(sumByStatus.approved),
          color: "var(--pr)",
        },
        {
          key: "pending",
          label: "Menunggu",
          amount: sumByStatus.pending,
          percent: pct(sumByStatus.pending),
          color: "var(--pending)",
        },
        {
          key: "rejected",
          label: "Ditolak",
          amount: sumByStatus.rejected,
          percent: pct(sumByStatus.rejected),
          color: "var(--badge)",
        },
      ],
      latestClaim,
    };
  }, [claims]);

  function shiftMiniMonth(delta: number) {
    setMiniMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }

  const tabOrder = ["today", "week", "pending"] as const;

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabOrder.length;
    if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabOrder.length) % tabOrder.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabOrder.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextKey = tabOrder[nextIndex];
    setActiveTab(nextKey);
    document.getElementById(`dash-tab-${nextKey}`)?.focus();
  }

  const greetingText = `${getWibGreeting()}, ${user.full_name} \uD83D\uDC4B\uD83C\uDFFB`;

  return (
    <div className="space-y-[18px] pb-6">
      <PageHeader
        title="Dashboard"
        subtitle={greetingText}
        mascot="m0"
        variant="dashboard"
      />

      {error && (
        <ErrorAlert message={error} onRetry={() => void loadData()} />
      )}

      {loading ? (
        <div className="space-y-[18px]">
          <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <LoadingCardSkeleton rows={4} label="Memuat daftar jadwal kerja..." />
            <LoadingCardSkeleton rows={4} label="Memuat kalender bulan..." />
          </div>
          <div className="grid grid-cols-1 gap-[18px] md:grid-cols-2 xl:grid-cols-3">
            <LoadingCardSkeleton rows={3} label="Memuat pengajuan..." />
            <LoadingCardSkeleton rows={3} label="Memuat laporan kerja..." />
            <LoadingCardSkeleton rows={3} label="Memuat klaim..." />
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-stretch gap-[18px] bg-transparent lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <section className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[19px] font-extrabold leading-tight text-ink">
                    Tugas hari ini
                  </h2>
                  <span className="inline-flex h-[28px] min-w-[28px] items-center justify-center rounded-full bg-soft px-2.5 text-[13px] font-extrabold text-ink">
                    {todaySchedules.length}
                  </span>
                </div>

                <Link
                  to="/karyawan/kalender?view=agenda"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-[10px] px-2 text-[14px] font-extrabold text-pr-text transition-colors hover:bg-soft/70 hover:underline"
                >
                  <span>Lihat semua</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-3">
                <div
                  role="tablist"
                  aria-label="Filter jadwal kerja"
                  className="inline-flex w-full gap-1 rounded-[12px] bg-soft p-1 sm:w-auto"
                >
                  {(
                    [
                      { key: "today", label: "Hari ini" },
                      { key: "week", label: "Pekan ini" },
                      { key: "pending", label: "Menunggu" },
                    ] as const
                  ).map((tab, idx) => {
                    const selected = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        id={`dash-tab-${tab.key}`}
                        type="button"
                        role="tab"
                        tabIndex={selected ? 0 : -1}
                        aria-selected={selected}
                        aria-controls={`dash-panel-${tab.key}`}
                        onClick={() => setActiveTab(tab.key)}
                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                        className={`min-h-[38px] flex-1 rounded-[10px] px-3.5 py-1.5 text-[14px] font-bold transition-colors sm:flex-none ${
                          selected
                            ? "bg-pr text-ink"
                            : "text-ink hover:bg-white/60"
                        }`}
                      >
                        {tab.label}
                        {tab.key === "pending" && pendingSchedules.length > 0 && (
                          <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-card px-1.5 text-[12px] font-extrabold text-ink">
                            {pendingSchedules.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeTab === "today" && (
                <div
                  key="today"
                  id="dash-panel-today"
                  role="tabpanel"
                  aria-labelledby="dash-tab-today"
                  className="pas-tab-panel mt-4 flex flex-1 flex-col"
                >
                  {todaySchedules.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-6 text-center">
                      <img
                        src="/brand/maskot-tidur-empty-state.png?v=3"
                        alt=""
                        width={760}
                        height={732}
                        className="h-auto w-[146px] object-contain"
                      />
                      <p className="text-[19px] font-extrabold text-ink">
                        Belum ada jadwal hari ini
                      </p>
                      <p className="mb-2 max-w-[360px] text-[15px] text-muted">
                        Jadwal kerja yang sudah disetujui akan muncul di sini.
                      </p>
                      <Link
                        to="/karyawan/ajukan-jadwal"
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] bg-pr px-5 py-2.5 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover"
                      >
                        <Plus className="h-[17px] w-[17px]" strokeWidth={2.2} aria-hidden="true" />
                        <span>Ajukan jadwal kerja</span>
                      </Link>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col">
                      <ul className="divide-y divide-line">
                        {todaySchedules.map((item) => {
                          const startKey = getWibDateKey(item.planned_start);
                          const endKey =
                            getWibDateKey(item.planned_end) || startKey;
                          const isCompleted = item.status === "completed";
                          const isPending = item.status === "pending";
                          const catColor = isPending
                            ? "var(--pending)"
                            : getCategoryColor(item.category);
                          const timeRangeText =
                            startKey === todayKey && endKey === todayKey
                              ? `${formatTimeWIB(item.planned_start)} - ${formatTimeWIB(item.planned_end)} WIB`
                              : formatShortRangeWIB(
                                  item.planned_start,
                                  item.planned_end
                                );

                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate("/karyawan/kalender?view=agenda")
                                }
                                className="group flex w-full items-start gap-3.5 rounded-[12px] px-2 py-3.5 text-left transition-colors hover:bg-field"
                              >
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${
                                    isCompleted
                                      ? "border-[#1a7a42] bg-[#1a7a42] text-white"
                                      : isPending
                                        ? "border-dashed border-[#a36f00] bg-warn/40 text-wat"
                                        : "border-ctrl-border bg-white text-muted group-hover:border-pr"
                                  }`}
                                >
                                  {isCompleted ? (
                                    <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
                                  ) : isPending ? (
                                    <Clock className="h-3.5 w-3.5" strokeWidth={2.2} />
                                  ) : null}
                                </span>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <h3
                                      className={`text-[16px] font-bold leading-snug ${
                                        isCompleted
                                          ? "text-muted line-through"
                                          : "text-ink"
                                      }`}
                                    >
                                      {item.title}
                                    </h3>
                                    <ChevronRight
                                      className="mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                                      aria-hidden="true"
                                    />
                                  </div>

                                  <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#fff1e4] px-2.5 py-1 text-[13px] font-semibold text-ink">
                                      <MapPin
                                        className="h-3.5 w-3.5 shrink-0 text-pr-text"
                                        aria-hidden="true"
                                      />
                                      <span className="max-w-[200px] truncate">
                                        {item.client_location}
                                      </span>
                                    </span>

                                    <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-soft/75 px-2.5 py-1 text-[13px] font-semibold text-ink">
                                      <span
                                        aria-hidden="true"
                                        className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                                        style={{ backgroundColor: catColor }}
                                      />
                                      <span>{item.category}</span>
                                    </span>

                                    <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-line bg-field px-2.5 py-1 text-[13px] font-semibold text-muted">
                                      <Clock
                                        className="h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                      <span>{timeRangeText}</span>
                                    </span>
                                  </div>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="mt-auto pt-2">
                        <Link
                          to="/karyawan/ajukan-jadwal"
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-2 text-[14px] font-extrabold text-pr-text transition-colors hover:bg-soft/70 hover:underline"
                        >
                          <Plus className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                          <span>Tambah jadwal kerja</span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {activeTab === "week" && (
                <div
                  key="week"
                  id="dash-panel-week"
                  role="tabpanel"
                  aria-labelledby="dash-tab-week"
                  className="pas-tab-panel mt-4 flex flex-1 flex-col divide-y divide-line"
                >
                  {weekRows.map((row) => (
                    <div
                      key={row.dateKey}
                      className="flex flex-1 items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-bold text-ink">
                          {row.label}
                          {row.dateKey === todayKey && (
                            <span className="ml-2 rounded-full bg-soft px-2.5 py-0.5 text-[12px] font-bold text-pr-text">
                              Hari ini
                            </span>
                          )}
                        </p>
                        <p
                          title={
                            row.events.length === 0
                              ? "Tidak ada jadwal"
                              : row.events.map((e) => e.title).join(", ")
                          }
                          className="truncate text-[13px] text-muted"
                        >
                          {row.events.length === 0
                            ? "Tidak ada jadwal"
                            : row.events.map((e) => e.title).join(", ")}
                        </p>
                      </div>
                      <StatusPill tone="neutral">
                        {row.events.length} acara
                      </StatusPill>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === "pending" && (
                <div
                  key="pending"
                  id="dash-panel-pending"
                  role="tabpanel"
                  aria-labelledby="dash-tab-pending"
                  className="pas-tab-panel mt-4 flex flex-1 flex-col"
                >
                  {pendingSchedules.length === 0 ? (
                    <EmptyStateCard
                      icon={
                        <CalendarIcon className="h-5 w-5" aria-hidden="true" />
                      }
                      title="Tidak ada jadwal menunggu"
                      description="Semua pengajuan jadwal kerja Anda sudah ditinjau."
                    />
                  ) : (
                    <div className="divide-y divide-line">
                      {pendingSchedules.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <p
                              title={item.title}
                              className="truncate text-[15px] font-bold text-ink"
                            >
                              {item.title}
                            </p>
                            <p className="truncate text-[13px] text-muted">
                              {item.client_location} {"\u00B7"}{" "}
                              {formatShortRangeWIB(
                                item.planned_start,
                                item.planned_end
                              )}
                            </p>
                          </div>
                          <StatusPill tone="warning">Menunggu</StatusPill>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            <section
              className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.1s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-extrabold text-ink">
                    {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
                  </h2>
                  <p className="text-[13px] font-medium text-muted">{wibClockLabel}</p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Bulan sebelumnya"
                    onClick={() => shiftMiniMonth(-1)}
                    className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
                  >
                    <ChevronLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Bulan berikutnya"
                    onClick={() => shiftMiniMonth(1)}
                    className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
                  >
                    <ChevronRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-[3px] text-center text-[14px]">
                {DAY_INITIAL.map((letter, idx) => (
                  <div
                    key={`${letter}-${idx}`}
                    className="py-1 text-[13px] font-bold text-muted"
                  >
                    {letter}
                  </div>
                ))}

                {miniGrid.map((cell) => {
                  const isToday = cell.key === todayKey;
                  const isSelected = cell.key === selectedDateKey;
                  const dotKind = eventDateStatus.get(cell.key);
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => setSelectedDateKey(cell.key)}
                      aria-label={`Pilih tanggal ${formatShortDate(cell.key)}`}
                      aria-pressed={isSelected}
                      className={`relative flex aspect-square min-h-[36px] flex-col items-center justify-center rounded-full text-[14px] transition-colors ${
                        isSelected
                          ? "bg-pr font-extrabold text-ink"
                          : isToday
                            ? "border-2 border-pr bg-soft font-extrabold text-ink"
                            : !cell.inMonth
                              ? "text-out-month hover:bg-field"
                              : cell.isWeekend
                                ? "text-muted hover:bg-soft"
                                : "font-semibold text-ink hover:bg-soft"
                      }`}
                    >
                      <span>{cell.day}</span>
                      <span
                        aria-hidden="true"
                        className={`absolute bottom-[3px] h-[5px] w-[5px] rounded-full ${
                          dotKind === "scheduled"
                            ? isSelected
                              ? "bg-ink"
                              : "bg-pr-text"
                            : dotKind === "pending"
                              ? "bg-pending"
                              : "bg-transparent"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[13px] font-semibold text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-pr-text"
                  />
                  Terjadwal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-pending"
                  />
                  Menunggu
                </span>
              </div>

              <div className="mt-4 flex flex-1 flex-col border-t border-line pt-3">
                <h3 className="text-[14px] font-extrabold text-ink">
                  {selectedDateKey === todayKey
                    ? "Acara hari ini"
                    : `Acara pada ${formatShortDate(selectedDateKey)}`}
                </h3>

                {selectedDateAgenda.length === 0 ? (
                  <SleepingFoxEmpty
                    compact
                    title={
                      selectedDateKey === todayKey
                        ? "Belum ada acara hari ini"
                        : "Belum ada acara pada tanggal ini"
                    }
                    className="flex-1"
                  />
                ) : (
                  <ul className="mt-2 flex flex-1 flex-col justify-around gap-2">
                    {selectedDateAgenda.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-[15px]"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                            style={{
                              backgroundColor:
                                item.status === "pending"
                                  ? "var(--pending)"
                                  : getCategoryColor(item.category),
                            }}
                          />
                          <span title={item.title} className="truncate">
                            {item.title}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] text-muted">
                          {formatTimeWIB(item.planned_start)} -{" "}
                          {formatTimeWIB(item.planned_end)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-[18px] md:grid-cols-2 xl:grid-cols-3">
            <section className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-extrabold text-ink">
                  Pengajuan
                </h2>
                <Link
                  to="/karyawan/ajukan-jadwal"
                  aria-label="Buka Pengajuan"
                  title="Buka Pengajuan"
                  className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
                >
                  <MoreVertical className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                </Link>
              </div>

              <p className="text-[26px] font-extrabold leading-tight text-ink">
                {pendingSchedules.length}{" "}
                <span className="text-[14px] font-semibold text-muted">
                  menunggu
                </span>
              </p>

              {latestSubmissions.length === 0 ? (
                <SleepingFoxEmpty
                  compact
                  title="Belum ada pengajuan jadwal kerja"
                  className="my-3 rounded-[12px] bg-field"
                />
              ) : (
                <div className="my-3 divide-y divide-line">
                  {latestSubmissions.map((item) => {
                    const meta = scheduleStatusMeta(item.status);
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p
                            title={item.title}
                            className="truncate text-[15px] font-bold text-ink"
                          >
                            {item.title}
                          </p>
                          <p className="truncate text-[13px] text-muted">
                            {formatShortRangeWIB(
                              item.planned_start,
                              item.planned_end
                            )}
                          </p>
                        </div>
                        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                      </div>
                    );
                  })}
                </div>
              )}

              <Link
                to="/karyawan/ajukan-jadwal"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2.5 text-[15px] font-bold text-ink transition-all duration-200 hover:translate-x-[3px] hover:bg-soft"
              >
                <span>Lihat pengajuan</span>
                <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
              </Link>
            </section>

            <section
              className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.1s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-extrabold text-ink">
                  Laporan kerja
                </h2>
                <Link
                  to="/karyawan/laporan-kerja"
                  aria-label="Buka Laporan kerja"
                  title="Buka Laporan kerja"
                  className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
                >
                  <MoreVertical className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                </Link>
              </div>

              {!latestReport ? (
                <SleepingFoxEmpty
                  compact
                  title="Belum ada laporan kerja yang dibuat"
                  className="my-3 rounded-[12px] bg-field"
                />
              ) : (
                <>
                  <p className="text-[26px] font-extrabold leading-tight text-ink">
                    {latestReport.status === "reviewed"
                      ? "Ditinjau"
                      : latestReport.status === "submitted"
                        ? "Terkirim"
                        : "Draft"}{" "}
                    <span className="text-[14px] font-semibold text-muted">
                      {reportResultLabel(latestReport.result_status)}
                    </span>
                  </p>

                  <div className="my-3 divide-y divide-line">
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p
                          title={latestReport.schedule?.title || "Work Report"}
                          className="truncate text-[15px] font-bold text-ink"
                        >
                          {latestReport.schedule?.title || "Work Report"}
                        </p>
                        <p className="truncate text-[13px] text-muted">
                          {formatDateTimeWIB(latestReport.actual_end)}
                        </p>
                      </div>
                      <StatusPill
                        tone={
                          latestReport.status === "draft" ? "warning" : "success"
                        }
                      >
                        {latestReport.status === "draft" ? "Draft" : "Terisi"}
                      </StatusPill>
                    </div>

                    <div className="flex items-center justify-between gap-2 py-2.5 text-[15px]">
                      <div>
                        <p className="font-bold text-ink">Foto dokumentasi</p>
                        <p className="text-[13px] text-muted">
                          {(latestReport.photo_paths || []).length} foto
                        </p>
                      </div>
                      <span className="font-bold text-ink">
                        {(latestReport.photo_paths || []).length} file
                      </span>
                    </div>

                    {latestReport.document_path && (
                      <div className="flex items-center justify-between gap-2 py-2.5 text-[15px]">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-ink">Berita acara</p>
                          <p className="truncate text-[13px] text-muted">
                            {extractFilename(latestReport.document_path)}
                          </p>
                        </div>
                        <StatusPill tone="warning">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          PDF
                        </StatusPill>
                      </div>
                    )}

                    {latestReport.issues_found && (
                      <div className="py-2.5 text-[15px]">
                        <p className="font-bold text-ink">Kendala</p>
                        <p className="line-clamp-2 text-[13px] text-muted">
                          {latestReport.issues_found}
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}

              <Link
                to="/karyawan/laporan-kerja"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2.5 text-[15px] font-bold text-ink transition-all duration-200 hover:translate-x-[3px] hover:bg-soft"
              >
                <span>Lihat laporan kerja</span>
                <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
              </Link>
            </section>

            <section
              className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.2s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-extrabold text-ink">Klaim</h2>
                <Link
                  to="/karyawan/klaim-saya"
                  aria-label="Buka Klaim"
                  title="Buka Klaim"
                  className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
                >
                  <MoreVertical className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                </Link>
              </div>

              <p className="text-[26px] font-extrabold leading-tight text-ink">
                {formatRupiah(claimStats.totalSubmitted)}{" "}
                <span className="text-[14px] font-semibold text-muted">
                  {claimStats.count} klaim
                </span>
              </p>

              <div className="my-3 space-y-2.5">
                {claimStats.bars.map((bar) => (
                  <div
                    key={bar.key}
                    className="grid grid-cols-[84px_minmax(0,1fr)_118px] items-center gap-2.5 text-[15px]"
                  >
                    <span className="font-semibold text-ink">{bar.label}</span>
                    <div className="h-[7px] w-full overflow-hidden rounded-[9px] bg-soft">
                      <div
                        className="pas-bar-grow h-full rounded-[9px]"
                        style={{
                          width: `${bar.percent}%`,
                          backgroundColor: bar.color,
                        }}
                      />
                    </div>
                    <span className="whitespace-nowrap text-right font-bold text-ink">
                      {formatRupiah(bar.amount)}
                    </span>
                  </div>
                ))}
              </div>

              {claimStats.latestClaim && (
                <div className="mb-3 flex items-center justify-between gap-2 border-t border-line py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-ink">
                      {claimStats.latestClaim.claim_number}
                    </p>
                    <p
                      title={
                        claimStats.latestClaim.schedule?.title ||
                        "Pengeluaran umum"
                      }
                      className="truncate text-[13px] text-muted"
                    >
                      {claimStats.latestClaim.schedule?.title ||
                        "Pengeluaran umum"}
                    </p>
                  </div>
                  <StatusPill
                    tone={claimStatusMeta(claimStats.latestClaim.status).tone}
                  >
                    {claimStatusMeta(claimStats.latestClaim.status).label}
                  </StatusPill>
                </div>
              )}

              <Link
                to="/karyawan/klaim-saya"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2.5 text-[15px] font-bold text-ink transition-all duration-200 hover:translate-x-[3px] hover:bg-soft"
              >
                <span>Lihat klaim</span>
                <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
              </Link>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
