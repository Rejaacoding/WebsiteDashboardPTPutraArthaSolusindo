import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Receipt,
} from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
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
const AXIS_START_MIN = 8 * 60;
const AXIS_END_MIN = 18 * 60;
const AXIS_SPAN_MIN = AXIS_END_MIN - AXIS_START_MIN;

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

function getWibMinutesOfDay(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return AXIS_START_MIN;
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return wib.getUTCHours() * 60 + wib.getUTCMinutes();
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

export function DashboardKaryawanPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const todayKey = useMemo(() => getTodayWibKey(), []);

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

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Dashboard"
        subtitle={`Selamat datang, ${user.full_name}`}
        mascot="m0"
      />

      {error && (
        <ErrorAlert message={error} onRetry={() => void loadData()} />
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <LoadingCardSkeleton rows={4} label="Memuat daftar jadwal kerja..." />
            <LoadingCardSkeleton rows={4} label="Memuat kalender bulan..." />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <LoadingCardSkeleton rows={3} label="Memuat pengajuan..." />
            <LoadingCardSkeleton rows={3} label="Memuat laporan kerja..." />
            <LoadingCardSkeleton rows={3} label="Memuat klaim..." />
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-extrabold text-ink">
                  Daftar jadwal kerja
                </h2>

                <div
                  role="tablist"
                  aria-label="Filter jadwal kerja"
                  className="inline-flex rounded-[10px] bg-soft p-1"
                >
                  {(
                    [
                      { key: "today", label: "Hari ini" },
                      { key: "week", label: "Pekan ini" },
                      { key: "pending", label: "Menunggu" },
                    ] as const
                  ).map((tab) => {
                    const selected = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        id={`dash-tab-${tab.key}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`dash-panel-${tab.key}`}
                        onClick={() => setActiveTab(tab.key)}
                        className={`min-h-[38px] rounded-[8px] px-3.5 py-1.5 text-xs font-bold transition-colors ${
                          selected
                            ? "bg-pr text-ink"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {tab.label}
                        {tab.key === "pending" && pendingSchedules.length > 0 && (
                          <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-card px-1.5 text-[11px] font-extrabold text-ink">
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
                  id="dash-panel-today"
                  role="tabpanel"
                  aria-labelledby="dash-tab-today"
                >
                  {todaySchedules.length === 0 ? (
                    <EmptyStateCard
                      icon={
                        <CalendarIcon className="h-5 w-5" aria-hidden="true" />
                      }
                      title="Belum ada jadwal hari ini"
                      description="Jadwal kerja aktif atau menunggu persetujuan pada hari ini akan tampil di sini."
                      action={
                        <Link
                          to="/karyawan/ajukan-jadwal"
                          className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                        >
                          Ajukan jadwal kerja
                        </Link>
                      }
                    />
                  ) : (
                    <div className="space-y-1">
                      {todaySchedules.map((item) => {
                        const startKey = getWibDateKey(item.planned_start);
                        const endKey =
                          getWibDateKey(item.planned_end) || startKey;
                        const rawStartMin =
                          startKey === todayKey
                            ? getWibMinutesOfDay(item.planned_start)
                            : AXIS_START_MIN;
                        const rawEndMin =
                          endKey === todayKey
                            ? getWibMinutesOfDay(item.planned_end)
                            : AXIS_END_MIN;

                        const clampedStart = Math.max(
                          AXIS_START_MIN,
                          Math.min(AXIS_END_MIN - 20, rawStartMin)
                        );
                        const clampedEnd = Math.max(
                          clampedStart + 20,
                          Math.min(AXIS_END_MIN, rawEndMin)
                        );

                        const leftPct =
                          ((clampedStart - AXIS_START_MIN) / AXIS_SPAN_MIN) *
                          100;
                        const widthPct = Math.max(
                          5,
                          ((clampedEnd - clampedStart) / AXIS_SPAN_MIN) * 100
                        );
                        const barColor =
                          item.status === "pending"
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
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => navigate("/karyawan/kalender")}
                            className="grid w-full grid-cols-1 items-center gap-2 rounded-[12px] px-2.5 py-2.5 text-left transition-colors hover:bg-soft sm:grid-cols-[160px_minmax(0,1fr)_128px] sm:gap-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-ink">
                                {item.title}
                              </p>
                              <p className="truncate text-xs text-muted">
                                {item.category}
                              </p>
                            </div>

                            <div className="relative h-3 w-full overflow-hidden rounded-full bg-soft">
                              <span
                                className="pas-bar-grow absolute inset-y-0 rounded-full"
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            </div>

                            <span className="text-xs font-semibold text-muted sm:text-right">
                              {timeRangeText}
                            </span>
                          </button>
                        );
                      })}

                      <div className="hidden grid-cols-[160px_minmax(0,1fr)_128px] items-center gap-3 px-2.5 pt-2 text-[11px] font-bold text-muted sm:grid">
                        <span />
                        <div className="flex justify-between">
                          <span>08</span>
                          <span>10</span>
                          <span>12</span>
                          <span>14</span>
                          <span>16</span>
                          <span>18</span>
                        </div>
                        <span />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "week" && (
                <div
                  id="dash-panel-week"
                  role="tabpanel"
                  aria-labelledby="dash-tab-week"
                  className="divide-y divide-line"
                >
                  {weekRows.map((row) => (
                    <div
                      key={row.dateKey}
                      className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-ink">
                          {row.label}
                          {row.dateKey === todayKey && (
                            <span className="ml-2 rounded-full bg-soft px-2 py-0.5 text-[11px] font-bold text-pr-text">
                              Hari ini
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {row.events.length === 0
                            ? "Tidak ada jadwal"
                            : row.events.map((e) => e.title).join(", ")}
                        </p>
                      </div>
                      <StatusPill
                        tone={row.events.length > 0 ? "neutral" : "neutral"}
                      >
                        {row.events.length} acara
                      </StatusPill>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === "pending" && (
                <div
                  id="dash-panel-pending"
                  role="tabpanel"
                  aria-labelledby="dash-tab-pending"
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
                            <p className="truncate text-sm font-bold text-ink">
                              {item.title}
                            </p>
                            <p className="truncate text-xs text-muted">
                              {item.client_location} ·{" "}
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
              className="pas-stagger-in rounded-[18px] border border-line bg-card p-5"
              style={{ animationDelay: "0.08s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-extrabold text-ink">
                    {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
                  </h2>
                  <p className="text-xs text-muted">GMT +7</p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Bulan sebelumnya"
                    onClick={() => shiftMiniMonth(-1)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-line bg-card text-ink transition-colors hover:bg-soft"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Bulan berikutnya"
                    onClick={() => shiftMiniMonth(1)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-line bg-card text-ink transition-colors hover:bg-soft"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {DAY_INITIAL.map((letter, idx) => (
                  <div
                    key={`${letter}-${idx}`}
                    className="py-1 text-[11px] font-bold text-muted"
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
                      className={`relative flex min-h-[38px] flex-col items-center justify-center rounded-full text-xs transition-colors ${
                        isSelected
                          ? "bg-pr font-extrabold text-ink"
                          : isToday
                            ? "border border-pr bg-soft font-extrabold text-ink"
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
                        className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                          dotKind === "scheduled"
                            ? "bg-[#17110c]"
                            : dotKind === "pending"
                              ? "bg-pending"
                              : "bg-transparent"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center gap-4 text-[11px] font-semibold text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-pr"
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

              <div className="mt-4 border-t border-line pt-3">
                <h3 className="text-xs font-extrabold text-muted">
                  {selectedDateKey === todayKey
                    ? "Acara hari ini"
                    : `Acara pada ${formatShortDate(selectedDateKey)}`}
                </h3>

                {selectedDateAgenda.length === 0 ? (
                  <p className="mt-2 rounded-[12px] bg-field px-3 py-2.5 text-xs text-muted">
                    Tidak ada jadwal pada tanggal ini.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {selectedDateAgenda.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-[13px]"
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
                          <span className="truncate">{item.title}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">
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

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <section className="pas-stagger-in flex flex-col rounded-[18px] border border-line bg-card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-extrabold text-ink">
                  Pengajuan
                </h2>
                <CalendarIcon
                  className="h-5 w-5 text-muted"
                  aria-hidden="true"
                />
              </div>

              <p className="text-[26px] font-extrabold leading-tight text-ink">
                {pendingSchedules.length}{" "}
                <span className="text-[13px] font-semibold text-muted">
                  menunggu
                </span>
              </p>

              {latestSubmissions.length === 0 ? (
                <p className="mt-3 rounded-[12px] bg-field px-3 py-4 text-center text-xs text-muted">
                  Belum ada pengajuan jadwal kerja.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-line">
                  {latestSubmissions.map((item) => {
                    const meta = scheduleStatusMeta(item.status);
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold text-ink">
                            {item.title}
                          </p>
                          <p className="truncate text-xs text-muted">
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
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-line bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                <span>Lihat pengajuan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <section
              className="pas-stagger-in flex flex-col rounded-[18px] border border-line bg-card p-5"
              style={{ animationDelay: "0.08s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-extrabold text-ink">
                  Laporan kerja
                </h2>
                <ClipboardCheck
                  className="h-5 w-5 text-muted"
                  aria-hidden="true"
                />
              </div>

              {!latestReport ? (
                <div className="mb-4 rounded-[12px] bg-field px-3 py-6 text-center text-xs text-muted">
                  Belum ada laporan kerja yang dibuat.
                </div>
              ) : (
                <>
                  <p className="text-[26px] font-extrabold leading-tight text-ink">
                    {latestReport.status === "reviewed"
                      ? "Ditinjau"
                      : latestReport.status === "submitted"
                        ? "Terkirim"
                        : "Draft"}{" "}
                    <span className="text-[13px] font-semibold text-muted">
                      {reportResultLabel(latestReport.result_status)}
                    </span>
                  </p>

                  <div className="mt-3 divide-y divide-line">
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-ink">
                          {latestReport.schedule?.title || "Work Report"}
                        </p>
                        <p className="truncate text-xs text-muted">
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

                    <div className="flex items-center justify-between gap-2 py-2.5 text-[13px]">
                      <div>
                        <p className="font-bold text-ink">Foto dokumentasi</p>
                        <p className="text-xs text-muted">
                          {(latestReport.photo_paths || []).length} foto
                        </p>
                      </div>
                      <span className="font-bold text-ink">
                        {(latestReport.photo_paths || []).length} file
                      </span>
                    </div>

                    {latestReport.document_path && (
                      <div className="flex items-center justify-between gap-2 py-2.5 text-[13px]">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-ink">Berita acara</p>
                          <p className="truncate text-xs text-muted">
                            {extractFilename(latestReport.document_path)}
                          </p>
                        </div>
                        <StatusPill tone="warning">
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          PDF
                        </StatusPill>
                      </div>
                    )}

                    {latestReport.issues_found && (
                      <div className="py-2.5 text-[13px]">
                        <p className="font-bold text-ink">Kendala</p>
                        <p className="line-clamp-2 text-xs text-muted">
                          {latestReport.issues_found}
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}

              <Link
                to="/karyawan/laporan-kerja"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-line bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                <span>Lihat laporan kerja</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <section
              className="pas-stagger-in flex flex-col rounded-[18px] border border-line bg-card p-5"
              style={{ animationDelay: "0.16s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-extrabold text-ink">Klaim</h2>
                <Receipt className="h-5 w-5 text-muted" aria-hidden="true" />
              </div>

              <p className="text-[26px] font-extrabold leading-tight text-ink">
                {formatRupiah(claimStats.totalSubmitted)}{" "}
                <span className="text-[13px] font-semibold text-muted">
                  {claimStats.count} klaim
                </span>
              </p>

              <div className="mt-3 space-y-2.5">
                {claimStats.bars.map((bar) => (
                  <div
                    key={bar.key}
                    className="grid grid-cols-[76px_minmax(0,1fr)_96px] items-center gap-2.5 text-xs"
                  >
                    <span className="font-semibold text-ink">{bar.label}</span>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-soft">
                      <div
                        className="pas-bar-grow h-full rounded-full"
                        style={{
                          width: `${bar.percent}%`,
                          backgroundColor: bar.color,
                        }}
                      />
                    </div>
                    <span className="text-right font-bold text-ink">
                      {formatRupiah(bar.amount)}
                    </span>
                  </div>
                ))}
              </div>

              {claimStats.latestClaim && (
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-ink">
                      {claimStats.latestClaim.claim_number}
                    </p>
                    <p className="truncate text-xs text-muted">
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
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-line bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                <span>Lihat klaim</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
