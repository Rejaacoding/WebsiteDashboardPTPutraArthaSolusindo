import { useWibClock } from "../../lib/useWibClock";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Banknote,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Receipt,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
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

type QueueTabKey = "all" | "schedule" | "claim";

interface PendingRow {
  id: string;
  kind: "schedule" | "claim";
  employeeName: string;
  title: string;
  metaText: string;
  statusLabel: string;
  statusTone: StatusTone;
  to: string;
  sortTime: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getTodayWibKey(): string {
  const wib = new Date(Date.now() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(
    wib.getUTCDate()
  )}`;
}

function getWibYearMonth(isoString?: string | null): {
  year: number;
  month: number;
} | null {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return { year: wib.getUTCFullYear(), month: wib.getUTCMonth() };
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
    return `${sDt.getUTCDate()} ${sMonth} · ${formatTimeWIB(startIso)}-${formatTimeWIB(endIso)} WIB`;
  }
  const eDt = parseDateKey(eKey);
  const eMonth = MONTH_NAMES[eDt.getUTCMonth()].slice(0, 3);
  if (sMonth === eMonth) {
    return `${sDt.getUTCDate()}-${eDt.getUTCDate()} ${sMonth}`;
  }
  return `${sDt.getUTCDate()} ${sMonth} sampai ${eDt.getUTCDate()} ${eMonth}`;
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
export function DashboardDirekturPage() {
  const wibClockLabel = useWibClock();
  const user = useCurrentUser();
  const todayKey = useMemo(() => getTodayWibKey(), []);

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<QueueTabKey>("all");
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
      const [schRes, clmRes, repRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      setSchedules(schRes.data || []);
      setClaims(clmRes.data || []);
      setReports(repRes.data || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat ringkasan direktur."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

  const pendingClaims = useMemo(
    () =>
      claims
        .filter((c) => c.status === "pending")
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ),
    [claims]
  );

  const readyTransferClaims = useMemo(
    () =>
      claims
        .filter((c) => c.status === "approved")
        .sort(
          (a, b) =>
            new Date(b.reviewed_at || b.created_at).getTime() -
            new Date(a.reviewed_at || a.created_at).getTime()
        ),
    [claims]
  );

  const waitingRows = useMemo<PendingRow[]>(() => {
    const scheduleRows: PendingRow[] = pendingSchedules.map((s) => ({
      id: `sch-${s.id}`,
      kind: "schedule",
      employeeName: s.creator?.full_name || "Karyawan",
      title: s.title,
      metaText: `${s.client_location} · ${formatShortRangeWIB(s.planned_start, s.planned_end)}`,
      statusLabel: "Menunggu",
      statusTone: "warning",
      to: "/direktur/persetujuan",
      sortTime: new Date(s.planned_start).getTime() || 0,
    }));

    const claimPendingRows: PendingRow[] = pendingClaims.map((c) => ({
      id: `clm-pen-${c.id}`,
      kind: "claim",
      employeeName: c.submitter?.full_name || "Karyawan",
      title: c.schedule?.title || c.claim_number,
      metaText: `${c.claim_number} · ${formatRupiah(c.total_submitted)}`,
      statusLabel: "Menunggu",
      statusTone: "warning",
      to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}`,
      sortTime: new Date(c.created_at).getTime() || 0,
    }));

    const claimTransferRows: PendingRow[] = readyTransferClaims.map((c) => ({
      id: `clm-trf-${c.id}`,
      kind: "claim",
      employeeName: c.submitter?.full_name || "Karyawan",
      title: c.schedule?.title || c.claim_number,
      metaText: `${c.claim_number} · ${formatRupiah(c.total_approved)}`,
      statusLabel: "Siap transfer",
      statusTone: "info",
      to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}&action=transfer`,
      sortTime: new Date(c.reviewed_at || c.created_at).getTime() || 0,
    }));

    return [...scheduleRows, ...claimPendingRows, ...claimTransferRows];
  }, [pendingSchedules, pendingClaims, readyTransferClaims]);

  const filteredWaitingRows = useMemo(() => {
    if (activeTab === "schedule") {
      return waitingRows.filter((row) => row.kind === "schedule");
    }
    if (activeTab === "claim") {
      return waitingRows.filter((row) => row.kind === "claim");
    }
    return waitingRows;
  }, [waitingRows, activeTab]);

  const teamCalendarSchedules = useMemo(
    () =>
      schedules.filter((s) =>
        ["approved", "completed", "pending"].includes(s.status)
      ),
    [schedules]
  );

  const eventDateStatus = useMemo(() => {
    const map = new Map<string, "scheduled" | "pending">();
    for (const s of teamCalendarSchedules) {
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
  }, [teamCalendarSchedules]);

  const miniGrid = useMemo(
    () => getMonthGrid(miniMonth.year, miniMonth.month),
    [miniMonth]
  );

  const selectedDateAgenda = useMemo(
    () =>
      teamCalendarSchedules
        .filter((s) => scheduleOccursOnDate(s, selectedDateKey))
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        ),
    [teamCalendarSchedules, selectedDateKey]
  );

  const claimCardStats = useMemo(() => {
    const todayDate = parseDateKey(todayKey);
    const curYear = todayDate.getUTCFullYear();
    const curMonth = todayDate.getUTCMonth();

    const claimedThisMonth = claims.filter((c) => {
      if (c.status !== "claimed") return false;
      const ym = getWibYearMonth(c.transfer_at || c.reviewed_at || c.created_at);
      return Boolean(ym && ym.year === curYear && ym.month === curMonth);
    });

    const pendingTotal = pendingClaims.reduce(
      (sum, c) => sum + Number(c.total_submitted || 0),
      0
    );
    const transferTotal = readyTransferClaims.reduce(
      (sum, c) => sum + Number(c.total_approved || 0),
      0
    );
    const maxTotal = pendingTotal + transferTotal;

    const latestTwoClaims = [...pendingClaims, ...readyTransferClaims]
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 2);

    return {
      claimedThisMonthCount: claimedThisMonth.length,
      pendingTotal,
      transferTotal,
      pendingPct:
        maxTotal > 0 ? Math.min(100, Math.round((pendingTotal / maxTotal) * 100)) : 0,
      transferPct:
        maxTotal > 0 ? Math.min(100, Math.round((transferTotal / maxTotal) * 100)) : 0,
      latestTwoClaims,
    };
  }, [claims, pendingClaims, readyTransferClaims, todayKey]);

  const upcomingSchedules = useMemo(
    () =>
      schedules
        .filter((s) => ["approved", "pending"].includes(s.status))
        .filter((s) => {
          const endKey = getWibDateKey(s.planned_end || s.planned_start);
          return endKey >= todayKey;
        })
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        )
        .slice(0, 3),
    [schedules, todayKey]
  );

  const submittedReportsCount = useMemo(
    () => reports.filter((r) => r.status === "submitted").length,
    [reports]
  );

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
        subtitle={`${getWibGreeting()}, ${user.full_name} \uD83D\uDC4B\uD83C\uDFFB`}
        variant="dashboard"
        mascot="m3"
        actions={
          submittedReportsCount > 0 ? (
            <Link
              to="/direktur/laporan-tim"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
            >
              <ClipboardCheck className="h-4 w-4 text-pr-text" aria-hidden="true" />
              <span>{submittedReportsCount} laporan menunggu tinjauan</span>
            </Link>
          ) : undefined
        }
      />

      {error && (
        <ErrorAlert message={error} onRetry={() => void loadData()} />
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <LoadingCardSkeleton rows={4} label="Memuat pengajuan menunggu..." />
            <LoadingCardSkeleton rows={4} label="Memuat kalender tim..." />
          </div>
          <div className="grid grid-cols-1 items-stretch gap-[18px] md:grid-cols-2 xl:grid-cols-3">
            <LoadingCardSkeleton rows={3} label="Memuat persetujuan..." />
            <LoadingCardSkeleton rows={3} label="Memuat klaim & transfer..." />
            <LoadingCardSkeleton rows={3} label="Memuat jadwal tim..." />
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-stretch gap-[18px] bg-transparent lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <section className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-extrabold text-ink">
                    Pengajuan menunggu
                  </h2>
                  <p className="text-xs text-muted">
                    {waitingRows.length} item perlu tindakan persetujuan atau pencairan
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Filter pengajuan menunggu"
                  className="inline-flex rounded-[10px] bg-soft p-1"
                >
                  {(
                    [
                      { key: "all", label: "Semua", count: waitingRows.length },
                      {
                        key: "schedule",
                        label: "Jadwal",
                        count: pendingSchedules.length,
                      },
                      {
                        key: "claim",
                        label: "Klaim",
                        count: pendingClaims.length + readyTransferClaims.length,
                      },
                    ] as const
                  ).map((tab) => {
                    const selected = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        id={`dir-dash-tab-${tab.key}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`dir-dash-panel-${tab.key}`}
                        onClick={() => setActiveTab(tab.key)}
                        className={`min-h-[38px] rounded-[8px] px-3.5 py-1.5 text-xs font-bold transition-colors ${
                          selected
                            ? "bg-pr text-ink"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {tab.label}
                        {tab.count > 0 && (
                          <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-card px-1.5 text-[11px] font-extrabold text-ink">
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                id={`dir-dash-panel-${activeTab}`}
                role="tabpanel"
                aria-labelledby={`dir-dash-tab-${activeTab}`}
              >
                {filteredWaitingRows.length === 0 ? (
                  <EmptyStateCard
                    icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
                    title="Semua antrean tertangani"
                    description="Tidak ada pengajuan jadwal atau klaim yang menunggu tindakan pada kategori ini."
                    action={
                      <Link
                        to="/direktur/persetujuan"
                        className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        Buka halaman persetujuan
                      </Link>
                    }
                  />
                ) : (
                  <div className="divide-y divide-line">
                    {filteredWaitingRows.slice(0, 6).map((row) => (
                      <Link
                        key={row.id}
                        to={row.to}
                        className="flex min-h-[56px] flex-wrap items-center gap-3 rounded-[12px] px-2 py-3 transition-colors hover:bg-soft sm:flex-nowrap"
                      >
                        <StatusPill
                          tone={row.kind === "schedule" ? "neutral" : "info"}
                          className="min-w-[66px] justify-center uppercase"
                        >
                          {row.kind === "schedule" ? "JADWAL" : "KLAIM"}
                        </StatusPill>

                        <div className="flex min-w-0 items-center gap-2.5 sm:w-[165px] sm:shrink-0">
                          <UserAvatar name={row.employeeName} size="sm" />
                          <span className="truncate text-[13px] font-bold text-ink">
                            {row.employeeName}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                          <p className="truncate text-[13px] font-bold text-ink">
                            {row.title}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {row.metaText}
                          </p>
                        </div>

                        <StatusPill tone={row.statusTone}>
                          {row.statusLabel}
                        </StatusPill>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section
              className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.08s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-extrabold text-ink">
                    Kalender tim
                  </h2>
                  <p className="text-xs text-muted">
                    {MONTH_NAMES[miniMonth.month]} {wibClockLabel}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Bulan sebelumnya"
                    onClick={() => shiftMiniMonth(-1)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Bulan berikutnya"
                    onClick={() => shiftMiniMonth(1)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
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

              <div className="mt-4 border-t border-line pt-3">
                <h3 className="text-xs font-extrabold text-muted">
                  {selectedDateKey === todayKey
                    ? `Hari ini · ${formatShortDate(todayKey)}`
                    : `Agenda · ${formatShortDate(selectedDateKey)}`}
                </h3>

                {selectedDateAgenda.length === 0 ? (
                  <p className="mt-2 rounded-[12px] bg-field px-3 py-2.5 text-xs text-muted">
                    Tidak ada jadwal tim pada tanggal ini.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {selectedDateAgenda.slice(0, 4).map((item) => (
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
                          <span className="truncate">
                            {item.creator?.full_name || "Teknisi"} · {item.title}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">
                          {formatTimeWIB(item.planned_start)}-{formatTimeWIB(item.planned_end)}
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
                <h2 className="text-[15px] font-extrabold text-ink">
                  Persetujuan
                </h2>
                <ShieldCheck className="h-5 w-5 text-muted" aria-hidden="true" />
              </div>

              <p className="text-[26px] font-extrabold leading-tight text-ink">
                {pendingSchedules.length + pendingClaims.length}{" "}
                <span className="text-[13px] font-semibold text-muted">
                  menunggu
                </span>
              </p>

              <div className="mt-3 divide-y divide-line text-[13px]">
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-ink">Jadwal</p>
                    <p className="truncate text-xs text-muted">
                      {pendingSchedules[0]?.creator?.full_name ||
                        "Tidak ada pengajuan baru"}
                    </p>
                  </div>
                  <span className="font-extrabold text-ink">
                    {pendingSchedules.length}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-ink">Klaim</p>
                    <p className="truncate text-xs text-muted">
                      {pendingClaims[0]?.submitter?.full_name ||
                        "Tidak ada klaim menunggu"}
                    </p>
                  </div>
                  <span className="font-extrabold text-ink">
                    {pendingClaims.length}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-bold text-ink">
                      Disetujui, belum transfer
                    </p>
                    <p className="truncate text-xs text-muted">
                      {readyTransferClaims[0]?.submitter?.full_name ||
                        "Semua klaim sudah cair"}
                    </p>
                  </div>
                  <StatusPill tone="info">
                    {readyTransferClaims.length}
                  </StatusPill>
                </div>
              </div>

              <Link
                to="/direktur/persetujuan"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                <span>Lihat persetujuan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <section
              className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.08s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-extrabold text-ink">
                  Klaim & transfer
                </h2>
                <Banknote className="h-5 w-5 text-muted" aria-hidden="true" />
              </div>

              {claimCardStats.latestTwoClaims.length === 0 ? (
                <p className="rounded-[12px] bg-field px-3 py-4 text-center text-xs text-muted">
                  Belum ada klaim yang perlu ditinjau atau ditransfer.
                </p>
              ) : (
                <div className="divide-y divide-line">
                  {claimCardStats.latestTwoClaims.map((claim) => (
                    <div
                      key={claim.id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-ink">
                          {claim.submitter?.full_name || "Karyawan"}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {claim.schedule?.title || claim.claim_number} ·{" "}
                          {formatRupiah(
                            claim.status === "pending"
                              ? claim.total_submitted
                              : claim.total_approved
                          )}
                        </p>
                      </div>
                      <StatusPill
                        tone={claim.status === "pending" ? "warning" : "info"}
                      >
                        {claim.status === "pending"
                          ? "Menunggu"
                          : "Siap Transfer"}
                      </StatusPill>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-2 flex items-center justify-between gap-2 border-t border-line py-2.5 text-[13px]">
                <span className="font-bold text-ink">
                  Klaim selesai bulan ini
                </span>
                <span className="inline-flex items-center gap-1.5 font-extrabold text-ink">
                  <Receipt className="h-4 w-4 text-ok-btn" aria-hidden="true" />
                  {claimCardStats.claimedThisMonthCount}
                </span>
              </div>

              <div className="mb-4 space-y-2.5 pt-1">
                <div className="grid grid-cols-[88px_minmax(0,1fr)_96px] items-center gap-2.5 text-xs">
                  <span className="font-semibold text-ink">Menunggu</span>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-soft">
                    <div
                      className="pas-bar-grow h-full rounded-full bg-pending"
                      style={{ width: `${claimCardStats.pendingPct}%` }}
                    />
                  </div>
                  <span className="text-right font-bold text-ink">
                    {formatRupiah(claimCardStats.pendingTotal)}
                  </span>
                </div>

                <div className="grid grid-cols-[88px_minmax(0,1fr)_96px] items-center gap-2.5 text-xs">
                  <span className="font-semibold text-ink">Siap Transfer</span>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-soft">
                    <div
                      className="pas-bar-grow h-full rounded-full bg-pr"
                      style={{ width: `${claimCardStats.transferPct}%` }}
                    />
                  </div>
                  <span className="text-right font-bold text-ink">
                    {formatRupiah(claimCardStats.transferTotal)}
                  </span>
                </div>
              </div>

              <Link
                to="/direktur/klaim"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                <span>Lihat klaim & transfer</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <section
              className="pas-stagger-in pas-card-hover flex flex-col rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.16s" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-extrabold text-ink">
                  Kalender tim
                </h2>
                <Users className="h-5 w-5 text-muted" aria-hidden="true" />
              </div>

              {upcomingSchedules.length === 0 ? (
                <div className="mb-4 rounded-[12px] bg-field px-3 py-6 text-center text-xs text-muted">
                  <CalendarIcon
                    className="mx-auto mb-2 h-5 w-5 text-muted"
                    aria-hidden="true"
                  />
                  Belum ada jadwal tim mendatang.
                </div>
              ) : (
                <div className="mb-4 divide-y divide-line">
                  {upcomingSchedules.map((sch) => (
                    <div
                      key={sch.id}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-ink">
                          {sch.title} · {sch.creator?.full_name || "Teknisi"}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {formatShortRangeWIB(sch.planned_start, sch.planned_end)}
                        </p>
                      </div>
                      <StatusPill
                        tone={sch.status === "pending" ? "warning" : "success"}
                      >
                        {sch.status === "pending" ? "Menunggu" : "Disetujui"}
                      </StatusPill>
                    </div>
                  ))}
                </div>
              )}

              <Link
                to="/direktur/kalender-tim"
                className="mt-auto inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                <span>Lihat kalender tim</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
