import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import type { WorkScheduleItem } from "../../types/api";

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

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return startOfDay(next);
}

function getMondayOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(d, diff);
}

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diffDays(a: Date, b: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / msPerDay);
}

interface PositionedBar {
  schedule: WorkScheduleItem;
  startCol: number; // 0..13
  endCol: number; // 0..13
  lane: number;
}

function packBarsIntoLanes(
  items: WorkScheduleItem[],
  windowStart: Date,
  windowEnd: Date
): { bars: PositionedBar[]; laneCount: number } {
  const visible: Array<{
    schedule: WorkScheduleItem;
    startCol: number;
    endCol: number;
  }> = [];

  for (const item of items) {
    const rawStart = startOfDay(new Date(item.planned_start));
    const rawEnd = startOfDay(new Date(item.planned_end || item.planned_start));
    if (Number.isNaN(rawStart.getTime())) continue;
    const safeEnd = Number.isNaN(rawEnd.getTime()) || rawEnd < rawStart ? rawStart : rawEnd;

    if (safeEnd < windowStart || rawStart > windowEnd) continue;

    const startCol = Math.max(0, diffDays(rawStart, windowStart));
    const endCol = Math.min(13, diffDays(safeEnd, windowStart));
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

export function KalenderTimPage() {
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");
  const [windowStart, setWindowStart] = useState<Date>(() =>
    getMondayOfWeek(new Date())
  );
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detailSchedule, setDetailSchedule] = useState<WorkScheduleItem | null>(
    null
  );

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules");
      const relevant = (res.data || []).filter((item) =>
        ["approved", "completed", "pending"].includes(item.status)
      );
      setSchedules(relevant);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat kalender tim."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  const todayKey = toDayKey(new Date());

  const days = useMemo(() => {
    return Array.from({ length: 14 }, (_, idx) => addDays(windowStart, idx));
  }, [windowStart]);

  const windowEnd = days[13];

  const rangeLabel = useMemo(() => {
    const start = days[0];
    if (
      start.getMonth() === windowEnd.getMonth() &&
      start.getFullYear() === windowEnd.getFullYear()
    ) {
      return `${start.getDate()}-${windowEnd.getDate()} ${MONTH_NAMES_FULL[windowEnd.getMonth()]} ${windowEnd.getFullYear()}`;
    }
    return `${start.getDate()} ${MONTH_NAMES_FULL[start.getMonth()].slice(0, 3)}-${windowEnd.getDate()} ${MONTH_NAMES_FULL[windowEnd.getMonth()].slice(0, 3)} ${windowEnd.getFullYear()}`;
  }, [days, windowEnd]);

  const employees = useMemo(() => {
    const map = new Map<string, { id: string; name: string; jabatan: string }>();
    for (const s of schedules) {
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
  }, [schedules]);

  const visibleEmployees = useMemo(() => {
    if (selectedEmployee === "all") return employees;
    return employees.filter((e) => e.id === selectedEmployee);
  }, [employees, selectedEmployee]);

  const employeeRows = useMemo(() => {
    return visibleEmployees.map((emp) => {
      const empSchedules = schedules.filter(
        (s) => (s.creator?.id || s.created_by) === emp.id
      );
      const { bars, laneCount } = packBarsIntoLanes(
        empSchedules,
        windowStart,
        windowEnd
      );
      return {
        employee: emp,
        bars,
        laneCount,
      };
    });
  }, [visibleEmployees, schedules, windowStart, windowEnd]);

  return (
    <div className="space-y-4 pb-6">
      {/* Header + Legend + Mascot (Mockup Page 12) */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E7E0D8] bg-white px-4 py-3.5">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
            Kalender tim
          </h1>
          <p className="mt-0.5 text-xs text-[#57534E]">
            {rangeLabel} · Pantau agenda dan ketersediaan seluruh anggota tim.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Legend: Jadwal disetujui & Menunggu */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3 py-2 text-xs font-medium text-[#57534E]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-sm border-l-[3px] border-[#EA580C] bg-[#FFF7ED]"
                aria-hidden="true"
              />
              Jadwal disetujui
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-sm border-l-[3px] border-[#CA8A04] bg-[#FEFCE8]"
                aria-hidden="true"
              />
              Menunggu
            </span>
          </div>

          <img
            src="/mascots/kalender-tim.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E0D8] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="2 pekan sebelumnya"
            onClick={() => setWindowStart((prev) => addDays(prev, -14))}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#E7E0D8] bg-white p-2 text-[#1C1917] transition hover:bg-[#F5F1EC]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setWindowStart(getMondayOfWeek(new Date()))}
            className="cursor-pointer rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC]"
          >
            Hari ini
          </button>
          <button
            type="button"
            aria-label="2 pekan berikutnya"
            onClick={() => setWindowStart((prev) => addDays(prev, 14))}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#E7E0D8] bg-white p-2 text-[#1C1917] transition hover:bg-[#F5F1EC]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="ml-1 text-sm font-bold text-[#1C1917]">
            {rangeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter anggota tim"
            value={selectedEmployee}
            onChange={(e) => setSelectedEmployee(e.target.value)}
            className="cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#C2410C] focus:outline-none"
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
            onClick={() => void loadSchedules()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat ulang
          </button>
        </div>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadSchedules()}
            className="cursor-pointer rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C]"
          >
            Coba lagi
          </button>
        </div>
      )}

      {/* Timeline Matrix */}
      {loading ? (
        <div className="h-72 animate-pulse rounded-xl border border-[#E7E0D8] bg-white" />
      ) : employeeRows.length === 0 ? (
        <div className="rounded-xl border border-[#E7E0D8] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            Belum ada jadwal tim untuk ditampilkan.
          </p>
          <p className="mt-1 text-xs text-[#78716C]">
            Jadwal yang diajukan atau disetujui akan muncul pada matriks 2 pekan ini.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E7E0D8] bg-white">
          <div className="min-w-[1040px]">
            {/* Day Header Row */}
            <div className="grid grid-cols-[210px_1fr] border-b border-[#E7E0D8] bg-[#F5F1EC]">
              <div className="flex items-center border-r border-[#E7E0D8] px-4 py-3 text-[11px] font-bold tracking-wider text-[#57534E] uppercase">
                Anggota Tim
              </div>
              <div className="grid grid-cols-[repeat(14,minmax(0,1fr))]">
                {days.map((day) => {
                  const key = toDayKey(day);
                  const isToday = key === todayKey;
                  const isWeekend = day.getDay() === 0 || day.getDay() === 6;

                  return (
                    <div
                      key={key}
                      className={`flex flex-col items-center justify-center border-r border-[#E7E0D8] py-2.5 last:border-r-0 ${
                        isWeekend ? "bg-[#FAF8F6]" : ""
                      }`}
                    >
                      <span className="text-[10px] font-semibold text-[#78716C] uppercase">
                        {DAY_NAMES_SHORT[day.getDay()]}
                      </span>
                      <span
                        className={`mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          isToday
                            ? "bg-[#C2410C] text-white"
                            : "text-[#1C1917]"
                        }`}
                      >
                        {day.getDate()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Employee Rows */}
            <div className="divide-y divide-[#E7E0D8]">
              {employeeRows.map(({ employee, bars, laneCount }) => {
                const rowHeightPx = Math.max(64, laneCount * 38 + 16);

                return (
                  <div
                    key={employee.id}
                    className="grid grid-cols-[210px_1fr]"
                    style={{ minHeight: `${rowHeightPx}px` }}
                  >
                    {/* Employee Cell */}
                    <div className="flex items-center gap-2.5 border-r border-[#E7E0D8] bg-white px-4 py-3">
                      <UserAvatar
                        name={employee.name}
                        size="sm"
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#1C1917]">
                          {employee.name}
                        </p>
                        <p className="truncate text-[11px] text-[#78716C]">
                          {employee.jabatan}
                        </p>
                      </div>
                    </div>

                    {/* 14-day Grid + Schedule Bars */}
                    <div className="relative">
                      {/* Background day grid lines */}
                      <div className="grid h-full grid-cols-[repeat(14,minmax(0,1fr))]">
                        {days.map((day) => {
                          const key = toDayKey(day);
                          const isToday = key === todayKey;
                          const isWeekend =
                            day.getDay() === 0 || day.getDay() === 6;

                          return (
                            <div
                              key={key}
                              className={`h-full border-r border-[#E7E0D8] last:border-r-0 ${
                                isToday
                                  ? "bg-[#FFF7ED]/60"
                                  : isWeekend
                                  ? "bg-[#FAF8F6]"
                                  : "bg-white"
                              }`}
                            />
                          );
                        })}
                      </div>

                      {/* Bars Overlay */}
                      <div className="pointer-events-none absolute inset-0 py-2">
                        {bars.map((bar) => {
                          const leftPct = (bar.startCol / 14) * 100;
                          const widthPct =
                            ((bar.endCol - bar.startCol + 1) / 14) * 100;
                          const isPending = bar.schedule.status === "pending";

                          return (
                            <button
                              key={bar.schedule.id}
                              type="button"
                              onClick={() => setDetailSchedule(bar.schedule)}
                              title={`${bar.schedule.title} (${bar.schedule.client_location})`}
                              style={{
                                left: `calc(${leftPct}% + 3px)`,
                                width: `calc(${widthPct}% - 6px)`,
                                top: `${8 + bar.lane * 36}px`,
                              }}
                              className={`pointer-events-auto absolute flex h-8 cursor-pointer items-center gap-1.5 overflow-hidden rounded-md border-l-[3px] px-2 text-left text-[11px] font-semibold transition hover:brightness-95 ${
                                isPending
                                  ? "border-[#CA8A04] bg-[#FEFCE8] text-[#854D0E]"
                                  : "border-[#EA580C] bg-[#FFF7ED] text-[#9A3412]"
                              }`}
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
      )}

      {/* Schedule Detail Modal */}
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
            <div className="flex items-center justify-between rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <UserAvatar
                  name={detailSchedule.creator?.full_name || "Karyawan"}
                  size="sm"
                />
                <div>
                  <p className="text-xs font-bold text-[#1C1917]">
                    {detailSchedule.creator?.full_name || "Karyawan"}
                  </p>
                  <p className="text-[11px] text-[#78716C]">
                    {detailSchedule.creator?.jabatan || "Tim Lapangan"}
                  </p>
                </div>
              </div>
              <StatusPill
                tone={
                  detailSchedule.status === "pending" ? "warning" : "success"
                }
              >
                {detailSchedule.status === "pending"
                  ? "Menunggu"
                  : detailSchedule.status === "completed"
                  ? "Selesai"
                  : "Disetujui"}
              </StatusPill>
            </div>

            <div className="space-y-2 text-xs text-[#57534E]">
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#C2410C]" aria-hidden="true" />
                <span className="font-medium text-[#1C1917]">
                  {detailSchedule.client_location}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-[#78716C]" aria-hidden="true" />
                <span>
                  {formatDateTimeWIB(detailSchedule.planned_start)} s/d{" "}
                  {formatDateTimeWIB(detailSchedule.planned_end)}
                </span>
              </p>
            </div>

            {detailSchedule.description && (
              <div className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] p-3 text-xs text-[#57534E]">
                {detailSchedule.description}
              </div>
            )}

            <div className="flex justify-end border-t border-[#E7E0D8] pt-3">
              <button
                type="button"
                onClick={() => setDetailSchedule(null)}
                className="cursor-pointer rounded-lg border border-[#E7E0D8] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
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
