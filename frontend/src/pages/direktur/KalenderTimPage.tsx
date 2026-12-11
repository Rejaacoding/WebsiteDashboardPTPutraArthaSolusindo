import { useCallback, useEffect, useMemo, useState } from "react";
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
  Receipt,
  RefreshCw,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { useWibClock } from "../../lib/useWibClock";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_NAMES_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTH_NAMES_FULL = [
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
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(
    wib.getUTCDate()
  )}`;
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

function addDaysToKey(key: string, days: number): string {
  const dt = parseDateKey(key);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toDateKey(dt);
}

function getMondayKey(key: string): string {
  const dt = parseDateKey(key);
  const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return toDateKey(dt);
}

function diffDateKeys(aKey: string, bKey: string): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round(
    (parseDateKey(aKey).getTime() - parseDateKey(bKey).getTime()) / msPerDay
  );
}

function formatTimeWIB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${pad2(wib.getUTCHours())}:${pad2(wib.getUTCMinutes())}`;
}

function formatDayShort(key: string): string {
  const dt = parseDateKey(key);
  return `${dt.getUTCDate()} ${MONTH_NAMES_FULL[dt.getUTCMonth()].slice(0, 3)}`;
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

interface PositionedBar {
  schedule: WorkScheduleItem;
  startCol: number; // 0..13
  endCol: number; // 0..13
  lane: number;
}

function packBarsIntoLanes(
  items: WorkScheduleItem[],
  windowStartKey: string,
  windowEndKey: string
): { bars: PositionedBar[]; laneCount: number } {
  const visible: Array<{
    schedule: WorkScheduleItem;
    startCol: number;
    endCol: number;
  }> = [];

  for (const item of items) {
    const rawStartKey = getWibDateKey(item.planned_start);
    const rawEndKey = getWibDateKey(item.planned_end) || rawStartKey;
    if (!rawStartKey) continue;
    const safeEndKey = rawEndKey < rawStartKey ? rawStartKey : rawEndKey;

    if (safeEndKey < windowStartKey || rawStartKey > windowEndKey) continue;

    const startCol = Math.max(0, diffDateKeys(rawStartKey, windowStartKey));
    const endCol = Math.min(13, diffDateKeys(safeEndKey, windowStartKey));
    if (endCol < startCol) continue;

    visible.push({ schedule: item, startCol, endCol });
  }

  visible.sort((a, b) => a.startCol - b.startCol || b.endCol - a.endCol);

  const laneEnds: number[] = [];
  const bars: PositionedBar[] = [];

  for (const entry of visible) {
    let assignedLane = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (entry.startCol > laneEnds[i]) {
        assignedLane = i;
        laneEnds[i] = entry.endCol;
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = laneEnds.length;
      laneEnds.push(entry.endCol);
    }
    bars.push({
      schedule: entry.schedule,
      startCol: entry.startCol,
      endCol: entry.endCol,
      lane: assignedLane,
    });
  }

  return { bars, laneCount: Math.max(1, laneEnds.length) };
}

interface ActivityEntry {
  id: string;
  kind: "claim" | "transfer" | "report" | "schedule";
  title: string;
  subtitle: string;
  to: string;
  sortTime: number;
}

function ActivityIcon({ kind }: { kind: ActivityEntry["kind"] }) {
  if (kind === "claim") {
    return <Receipt className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  if (kind === "transfer") {
    return <Banknote className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  if (kind === "report") {
    return <ClipboardCheck className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
  return <Calendar className="h-[18px] w-[18px]" aria-hidden="true" />;
}

export function KalenderTimPage() {
  const wibClockLabel = useWibClock();
  const todayKey = useMemo(() => getTodayWibKey(), []);

  const [allSchedules, setAllSchedules] = useState<WorkScheduleItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");
  const [windowStartKey, setWindowStartKey] = useState<string>(() =>
    getMondayKey(getTodayWibKey())
  );
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detailSchedule, setDetailSchedule] = useState<WorkScheduleItem | null>(
    null
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [schRes, clmRes, repRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      setAllSchedules(schRes.data || []);
      setClaims(clmRes.data || []);
      setReports(repRes.data || []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat kalender tim."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const calendarSchedules = useMemo(
    () =>
      allSchedules.filter((item) =>
        ["approved", "completed", "pending"].includes(item.status)
      ),
    [allSchedules]
  );

  const dayKeys = useMemo(
    () => Array.from({ length: 14 }, (_, idx) => addDaysToKey(windowStartKey, idx)),
    [windowStartKey]
  );

  const windowEndKey = dayKeys[13];

  const rangeLabel = useMemo(() => {
    const startDt = parseDateKey(dayKeys[0]);
    const endDt = parseDateKey(windowEndKey);
    if (
      startDt.getUTCMonth() === endDt.getUTCMonth() &&
      startDt.getUTCFullYear() === endDt.getUTCFullYear()
    ) {
      return `${startDt.getUTCDate()}-${endDt.getUTCDate()} ${MONTH_NAMES_FULL[endDt.getUTCMonth()]} ${endDt.getUTCFullYear()}`;
    }
    return `${startDt.getUTCDate()} ${MONTH_NAMES_FULL[startDt.getUTCMonth()].slice(0, 3)} - ${endDt.getUTCDate()} ${MONTH_NAMES_FULL[endDt.getUTCMonth()].slice(0, 3)} ${endDt.getUTCFullYear()}`;
  }, [dayKeys, windowEndKey]);

  const employees = useMemo(() => {
    const map = new Map<string, { id: string; name: string; jabatan: string }>();
    for (const s of calendarSchedules) {
      const id = s.creator?.id || s.created_by;
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: s.creator?.full_name || "Karyawan",
          jabatan: s.creator?.jabatan || "Tim Lapangan",
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [calendarSchedules]);

  const visibleEmployees = useMemo(() => {
    if (selectedEmployee === "all") return employees;
    return employees.filter((e) => e.id === selectedEmployee);
  }, [employees, selectedEmployee]);

  const employeeRows = useMemo(() => {
    return visibleEmployees.map((emp) => {
      const empSchedules = calendarSchedules.filter(
        (s) => (s.creator?.id || s.created_by) === emp.id
      );
      const { bars, laneCount } = packBarsIntoLanes(
        empSchedules,
        windowStartKey,
        windowEndKey
      );
      return {
        employee: emp,
        bars,
        laneCount,
      };
    });
  }, [visibleEmployees, calendarSchedules, windowStartKey, windowEndKey]);

  const hasAnyBarsInWindow = useMemo(
    () => employeeRows.some((row) => row.bars.length > 0),
    [employeeRows]
  );

  const recentActivities = useMemo<ActivityEntry[]>(() => {
    const entries: ActivityEntry[] = [];

    for (const c of claims) {
      if (c.status === "pending") {
        entries.push({
          id: `act-clm-pen-${c.id}`,
          kind: "claim",
          title: `Klaim baru · ${formatRupiah(c.total_submitted)}`,
          subtitle: `${c.submitter?.full_name || "Karyawan"} · ${c.schedule?.title || c.claim_number}`,
          to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}`,
          sortTime: new Date(c.created_at).getTime() || 0,
        });
      } else if (c.status === "approved") {
        entries.push({
          id: `act-clm-trf-${c.id}`,
          kind: "transfer",
          title: `Siap ditransfer · ${formatRupiah(c.total_approved)}`,
          subtitle: `${c.submitter?.full_name || "Karyawan"} · ${c.claim_number}`,
          to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}&action=transfer`,
          sortTime: new Date(c.reviewed_at || c.created_at).getTime() || 0,
        });
      }
    }

    for (const r of reports) {
      if (r.status === "submitted" || r.status === "reviewed") {
        entries.push({
          id: `act-rep-${r.id}`,
          kind: "report",
          title:
            r.status === "submitted"
              ? "Work report menunggu tinjauan"
              : "Work report sudah ditinjau",
          subtitle: `${r.submitter?.full_name || "Teknisi"} · ${r.schedule?.title || "Laporan kerja"}`,
          to: "/direktur/laporan-tim",
          sortTime: new Date(r.created_at).getTime() || 0,
        });
      }
    }

    for (const s of calendarSchedules) {
      if (s.status === "pending") {
        entries.push({
          id: `act-sch-pen-${s.id}`,
          kind: "schedule",
          title: `Pengajuan jadwal · ${s.title}`,
          subtitle: `${s.creator?.full_name || "Karyawan"} · ${formatDateTimeWIB(s.planned_start)}`,
          to: "/direktur/persetujuan",
          sortTime: new Date(s.planned_start).getTime() || 0,
        });
      } else if (s.status === "completed") {
        entries.push({
          id: `act-sch-cmp-${s.id}`,
          kind: "schedule",
          title: `Jadwal selesai · ${s.title}`,
          subtitle: `${s.creator?.full_name || "Karyawan"} · ${s.client_location}`,
          to: "/direktur/laporan-tim",
          sortTime: new Date(s.actual_end || s.planned_end).getTime() || 0,
        });
      }
    }

    return entries.sort((a, b) => b.sortTime - a.sortTime).slice(0, 6);
  }, [claims, reports, calendarSchedules]);

  return (
    <div className="space-y-4 pb-8">
      <PageHeader
        title="Kalender tim"
        subtitle={wibClockLabel}
        mascot="m4"
        actions={
          <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-line bg-card px-3 py-2 text-xs font-bold text-ink">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="pas-event-chip inline-block h-3.5 w-3.5 rounded-[4px]"
                style={{ ["--event-color" as string]: "var(--c-instalasi)" }}
              />
              Jadwal disetujui
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="pas-event-chip inline-block h-3.5 w-3.5 rounded-[4px]"
                style={{ ["--event-color" as string]: "var(--pending)" }}
              />
              Menunggu
            </span>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="2 pekan sebelumnya"
            onClick={() => setWindowStartKey((prev) => addDaysToKey(prev, -14))}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setWindowStartKey(getMondayKey(todayKey))}
            className="inline-flex min-h-[44px] items-center rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
          >
            Hari ini
          </button>
          <button
            type="button"
            aria-label="2 pekan berikutnya"
            onClick={() => setWindowStartKey((prev) => addDaysToKey(prev, 14))}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="ml-1 text-sm font-extrabold text-ink">
            {rangeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="kalender-tim-employee-filter" className="sr-only">
            Filter anggota tim
          </label>
          <select
            id="kalender-tim-employee-filter"
            aria-label="Filter anggota tim"
            value={selectedEmployee}
            onChange={(e) => setSelectedEmployee(e.target.value)}
            className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-xs font-bold text-ink transition-colors focus:border-pr focus:outline-none"
          >
            <option value="all">Semua Anggota Tim</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Muat ulang</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <ErrorAlert message={errorMessage} onRetry={() => void loadData()} />
      )}

      {loading ? (
        <LoadingCardSkeleton rows={5} label="Memuat jadwal tim..." />
      ) : (employeeRows.length === 0 || (selectedEmployee === "all" && !hasAnyBarsInWindow)) ? (
        <EmptyStateCard
          icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
          title="Belum ada jadwal tim untuk ditampilkan"
          description="Jadwal kerja yang diajukan atau disetujui akan muncul pada rentang 2 pekan ini."
        />
      ) : (
        <>
          {/* >= 768px: 14-day Gantt matrix with contained horizontal scroll */}
          <div className="hidden w-full min-w-0 overflow-x-auto rounded-[18px] border border-line bg-card md:block">
            <div className="min-w-[1040px]">
              <div className="grid grid-cols-[200px_1fr] border-b border-line bg-field">
                <div className="sticky left-0 z-10 flex items-center border-r border-line bg-field px-4 py-3 text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
                  Karyawan
                </div>
                <div className="grid grid-cols-[repeat(14,minmax(0,1fr))]">
                  {dayKeys.map((key) => {
                    const dt = parseDateKey(key);
                    const isToday = key === todayKey;
                    const weekday = dt.getUTCDay();
                    const isWeekend = weekday === 0 || weekday === 6;

                    return (
                      <div
                        key={key}
                        className={`flex flex-col items-center justify-center border-r border-line py-2.5 last:border-r-0 ${
                          isToday
                            ? "bg-pr text-ink"
                            : isWeekend
                              ? "bg-soft/40 text-muted"
                              : "text-ink"
                        }`}
                      >
                        <span className="text-[10px] font-bold uppercase">
                          {DAY_NAMES_SHORT[weekday]}
                        </span>
                        <span className="mt-0.5 text-xs font-extrabold">
                          {dt.getUTCDate()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="divide-y divide-line">
                {employeeRows.map(({ employee, bars, laneCount }) => {
                  const rowHeightPx = Math.max(68, laneCount * 40 + 18);

                  return (
                    <div
                      key={employee.id}
                      className="grid grid-cols-[200px_1fr]"
                      style={{ minHeight: `${rowHeightPx}px` }}
                    >
                      <div className="sticky left-0 z-10 flex items-center gap-2.5 border-r border-line bg-card px-4 py-3">
                        <UserAvatar
                          name={employee.name}
                          size="sm"
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-ink">
                            {employee.name}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {employee.jabatan}
                          </p>
                        </div>
                      </div>

                      <div className="relative">
                        <div className="grid h-full grid-cols-[repeat(14,minmax(0,1fr))]">
                          {dayKeys.map((key) => {
                            const dt = parseDateKey(key);
                            const isToday = key === todayKey;
                            const isWeekend =
                              dt.getUTCDay() === 0 || dt.getUTCDay() === 6;

                            return (
                              <div
                                key={key}
                                className={`h-full border-r border-line last:border-r-0 ${
                                  isToday
                                    ? "bg-soft/45"
                                    : isWeekend
                                      ? "bg-field"
                                      : "bg-card"
                                }`}
                              />
                            );
                          })}
                        </div>

                        <div className="pointer-events-none absolute inset-0 py-2">
                          {bars.map((bar) => {
                            const leftPct = (bar.startCol / 14) * 100;
                            const widthPct =
                              ((bar.endCol - bar.startCol + 1) / 14) * 100;
                            const isPending = bar.schedule.status === "pending";
                            const eventColor = isPending
                              ? "var(--pending)"
                              : getCategoryColor(bar.schedule.category);

                            return (
                              <button
                                key={bar.schedule.id}
                                type="button"
                                onClick={() => setDetailSchedule(bar.schedule)}
                                title={`${bar.schedule.title} (${bar.schedule.client_location})`}
                                style={{
                                  left: `calc(${leftPct}% + 3px)`,
                                  width: `calc(${widthPct}% - 6px)`,
                                  top: `${9 + bar.lane * 38}px`,
                                  ["--event-color" as string]: eventColor,
                                }}
                                className="pas-event-chip pointer-events-auto absolute flex h-[34px] items-center gap-1.5 overflow-hidden rounded-[10px] px-2.5 text-left text-[11px] font-bold transition hover:brightness-95"
                              >
                                <span className="truncate">
                                  {bar.schedule.title}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* < 768px (K9): Per-employee vertical schedule cards */}
          <div className="space-y-3 md:hidden">
            {employeeRows.map(({ employee, bars }) => (
              <section
                key={employee.id}
                className="rounded-[18px] border border-line bg-card p-4"
              >
                <div className="flex items-center gap-2.5 border-b border-line pb-3">
                  <UserAvatar name={employee.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-extrabold text-ink">
                      {employee.name}
                    </h2>
                    <p className="truncate text-xs text-muted">
                      {employee.jabatan}
                    </p>
                  </div>
                  <StatusPill tone="neutral">{bars.length} jadwal</StatusPill>
                </div>

                {bars.length === 0 ? (
                  <p className="mt-3 rounded-[12px] bg-field px-3 py-2.5 text-xs text-muted">
                    Tidak ada jadwal pada rentang 2 pekan ini.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {bars.map((bar) => {
                      const isPending = bar.schedule.status === "pending";
                      const eventColor = isPending
                        ? "var(--pending)"
                        : getCategoryColor(bar.schedule.category);
                      const startKey = getWibDateKey(bar.schedule.planned_start);
                      const endKey =
                        getWibDateKey(bar.schedule.planned_end) || startKey;
                      const rangeText =
                        startKey === endKey
                          ? `${formatDayShort(startKey)} · ${formatTimeWIB(bar.schedule.planned_start)}-${formatTimeWIB(bar.schedule.planned_end)} WIB`
                          : `${formatDayShort(startKey)} sampai ${formatDayShort(endKey)}`;

                      return (
                        <button
                          key={bar.schedule.id}
                          type="button"
                          onClick={() => setDetailSchedule(bar.schedule)}
                          style={{ ["--event-color" as string]: eventColor }}
                          className="pas-event-chip flex min-h-[48px] w-full flex-col justify-center rounded-[12px] px-3 py-2 text-left transition hover:brightness-95"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-extrabold text-ink">
                              {bar.schedule.title}
                            </span>
                            <span className="shrink-0 text-[11px] font-bold text-muted">
                              {isPending ? "Menunggu" : bar.schedule.category}
                            </span>
                          </div>
                          <span className="mt-0.5 truncate text-[11px] font-semibold text-muted">
                            {rangeText} · {bar.schedule.client_location}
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

      {/* K7: Full-width Aktivitas terbaru card */}
      <section className="pas-stagger-in w-full rounded-[18px] border border-line bg-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-extrabold text-ink">
              Aktivitas terbaru
            </h2>
            <p className="text-xs text-muted">
              Ringkasan klaim, work report, dan pengajuan jadwal tim terbaru
            </p>
          </div>

          <Link
            to="/direktur/persetujuan"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
          >
            <span>Lihat semua persetujuan</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {loading ? (
          <LoadingCardSkeleton
            rows={3}
            label="Memuat aktivitas terbaru..."
            className="border-0 p-0"
          />
        ) : recentActivities.length === 0 ? (
          <EmptyStateCard
            icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
            title="Belum ada aktivitas terbaru"
            description="Aktivitas klaim, laporan kerja, dan jadwal tim akan tampil di sini."
            className="border-0 py-6"
          />
        ) : (
          <div className="divide-y divide-line">
            {recentActivities.map((item) => (
              <Link
                key={item.id}
                to={item.to}
                className="flex min-h-[52px] items-center gap-3 rounded-[12px] px-2 py-3 transition-colors hover:bg-soft"
              >
                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-soft text-ink">
                  <ActivityIcon kind={item.kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-ink">
                    {item.title}
                  </p>
                  <p className="truncate text-xs text-muted">{item.subtitle}</p>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        )}
      </section>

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
                      ? "accent"
                      : "success"
                }
              >
                {detailSchedule.status === "pending"
                  ? "Menunggu"
                  : detailSchedule.status === "completed"
                    ? "Selesai"
                    : "Disetujui"}
              </StatusPill>
            </div>

            <div className="space-y-2.5 text-xs text-muted">
              <p className="flex items-center gap-2">
                <MapPin
                  className="h-4 w-4 shrink-0 text-pr-text"
                  aria-hidden="true"
                />
                <span className="font-bold text-ink">
                  {detailSchedule.client_location}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="font-medium text-ink">
                  {formatDateTimeWIB(detailSchedule.planned_start)} sampai{" "}
                  {formatDateTimeWIB(detailSchedule.planned_end)}
                </span>
              </p>
            </div>

            {detailSchedule.description && (
              <div className="rounded-[14px] border border-line bg-field p-3.5 text-xs text-ink">
                {detailSchedule.description}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
              {detailSchedule.status === "pending" && (
                <Link
                  to="/direktur/persetujuan"
                  className="inline-flex min-h-[44px] items-center rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  Proses di Persetujuan
                </Link>
              )}
              <button
                type="button"
                onClick={() => setDetailSchedule(null)}
                className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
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
