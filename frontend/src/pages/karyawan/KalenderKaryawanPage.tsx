import { useWibClock } from "../../lib/useWibClock";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  MapPin,
  Plus,
  Send,
  Lock,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { MascotSprite } from "../../components/ui/MascotSprite";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  SleepingFoxEmpty,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { apiRequest } from "../../lib/api";
import {
  formatDateTimeWIB,
  fromLocalDateTimeInputToWIB,
  toLocalDateTimeInput,
} from "../../lib/date";
import type { ScheduleStatus, WorkScheduleItem } from "../../types/api";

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
const HOURS = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
  18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5,
];
const HOUR_HEIGHT = 56;
const GRID_START_HOUR = 6;
const GRID_START_MIN = 0;
const GRID_END_MIN = 24 * 60;

function toGridOffsetMinutes(wibMinOfDay: number): number {
  const shifted = wibMinOfDay - GRID_START_HOUR * 60;
  return shifted >= 0 ? shifted : shifted + 24 * 60;
}

const CATEGORY_LEGEND = [
  { label: "Instalasi", color: "#ff8a2b", bg: "#ffe4cf" },
  { label: "Perawatan", color: "#8b5cf6", bg: "#e8defd" },
  { label: "Survey", color: "#3b82f6", bg: "#dce9ff" },
  { label: "Troubleshooting", color: "#ef4444", bg: "#fde1e1" },
  { label: "Lainnya", color: "#8a7a6e", bg: "#eee6df" },
] as const;

const EDIT_CATEGORIES = [
  { value: "Instalasi", label: "Instalasi" },
  { value: "Perawatan", label: "Perawatan / Maintenance" },
  { value: "Survey", label: "Survey Lokasi" },
  { value: "Troubleshooting", label: "Troubleshooting" },
  { value: "Lainnya", label: "Lainnya" },
] as const;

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
  if (Number.isNaN(d.getTime())) return GRID_START_MIN;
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


function formatWeekSpanBadge(weekDates: string[]): string {
  if (weekDates.length < 7) return "";
  const start = parseDateKey(weekDates[0]);
  const end = parseDateKey(weekDates[6]);
  const sDay = start.getUTCDate();
  const eDay = end.getUTCDate();
  const sMonth = MONTH_NAMES[start.getUTCMonth()].slice(0, 3);
  const eMonth = MONTH_NAMES[end.getUTCMonth()].slice(0, 3);
  if (start.getUTCMonth() === end.getUTCMonth()) {
    return `Pekan ${sDay} - ${eDay} ${eMonth}`;
  }
  return `Pekan ${sDay} ${sMonth} - ${eDay} ${eMonth}`;
}

function formatFullDateLabel(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  const dayName = DAY_SHORT[(dt.getUTCDay() + 6) % 7];
  return `${dayName}, ${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()]}`;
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
  const endKey = getWibDateKey(item.planned_end);
  if (!startKey) return false;
  if (!endKey || endKey < startKey) return startKey === dateKey;
  return dateKey >= startKey && dateKey <= endKey;
}

function getCategoryStyle(category: string): { accent: string; bg: string } {
  const key = category.trim().toLowerCase();
  if (key.includes("instalasi")) return { accent: "#ff8a2b", bg: "#ffe4cf" };
  if (key.includes("survey") || key.includes("survei")) return { accent: "#3b82f6", bg: "#dce9ff" };
  if (key.includes("perawatan") || key.includes("maintenance") || key.includes("review")) {
    return { accent: "#8b5cf6", bg: "#e8defd" };
  }
  if (key.includes("troubleshooting") || key.includes("rapat") || key.includes("perbaikan")) {
    return { accent: "#ef4444", bg: "#fde1e1" };
  }
  return { accent: "#8a7a6e", bg: "#eee6df" };
}

function getCategoryColor(category: string): string {
  return getCategoryStyle(category).accent;
}


interface PositionedDayEvent {
  ev: WorkScheduleItem;
  topPx: number;
  heightPx: number;
  colIdx: number;
  colCount: number;
}

function layoutDayEvents(events: WorkScheduleItem[]): PositionedDayEvent[] {
  if (events.length === 0) return [];

  const items = events
    .map((ev) => {
      const startOff = toGridOffsetMinutes(getWibMinutesOfDay(ev.planned_start));
      let endOff = toGridOffsetMinutes(getWibMinutesOfDay(ev.planned_end));
      if (endOff <= startOff) {
        endOff = Math.min(GRID_END_MIN, startOff + 60);
      }
      const clampedStart = Math.max(GRID_START_MIN, Math.min(GRID_END_MIN - 30, startOff));
      const clampedEnd = Math.max(clampedStart + 45, Math.min(GRID_END_MIN, endOff));
      return {
        ev,
        startMin: clampedStart,
        endMin: clampedEnd,
        topPx: (clampedStart / 60) * HOUR_HEIGHT,
        heightPx: Math.max(48, ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT - 4),
        colIdx: 0,
        colCount: 1,
      };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const clusters: Array<typeof items> = [];
  let currentCluster: typeof items = [];
  let clusterMaxEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMin < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  for (const cluster of clusters) {
    const colEnds: number[] = [];
    for (const item of cluster) {
      let placedCol = colEnds.findIndex((endMin) => endMin <= item.startMin);
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[placedCol] = item.endMin;
      }
      item.colIdx = placedCol;
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const item of cluster) {
      item.colCount = totalCols;
    }
  }

  return items;
}

function statusMeta(status: ScheduleStatus): {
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

function formatOverdueDuration(diffMs: number): string {
  const totalMinutes = Math.round(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} jam ${minutes} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${minutes} menit`;
}

function notifyDataUpdated() {
  window.dispatchEvent(new Event("pas:data-updated"));
}

type CalendarView = "week" | "month" | "agenda";

export function KalenderKaryawanPage() {
  const navigate = useNavigate();
  const todayKey = useMemo(() => getTodayWibKey(), []);
  const wibClockLabel = useWibClock();

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<CalendarView>("week");

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [weekAnchorKey, setWeekAnchorKey] = useState<string>(todayKey);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(
    () => {
      const dt = parseDateKey(todayKey);
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    }
  );
  const [statusFilter, setStatusFilter] = useState<"all" | ScheduleStatus>(
    "all"
  );

  // State modal edit/revisi jadwal (draft atau rejected)
  const [editingItem, setEditingItem] = useState<WorkScheduleItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCategory, setEditCategory] = useState("Instalasi");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // State modal Tandai Pekerjaan Selesai (approved schedule)
  const [completingItem, setCompletingItem] = useState<WorkScheduleItem | null>(
    null
  );
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [submittingComplete, setSubmittingComplete] = useState(false);

  // State modal detail untuk pending / completed
  const [detailItem, setDetailItem] = useState<WorkScheduleItem | null>(null);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ data: WorkScheduleItem[] }>(
        "/api/schedules"
      );
      setSchedules(res.data || []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat daftar jadwal kerja."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  function openEditModal(item: WorkScheduleItem) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditLocation(item.client_location);
    setEditCategory(item.category);
    setEditStart(toLocalDateTimeInput(item.planned_start));
    setEditEnd(toLocalDateTimeInput(item.planned_end));
    setEditDesc(item.description || "");
    setEditError(null);
  }

  function openCompleteModal(item: WorkScheduleItem) {
    if (Date.now() < new Date(item.planned_end).getTime()) {
      setErrorMsg("Pekerjaan belum mencapai waktu selesai rencana (" + formatDateTimeWIB(item.planned_end) + ").");
      return;
    }
    setCompletingItem(item);
    setActualStart(toLocalDateTimeInput(item.planned_start));
    setActualEnd(toLocalDateTimeInput(item.planned_end));
    setChangeReason("");
    setCompleteError(null);
  }

  function handleScheduleClick(item: WorkScheduleItem) {
    if (item.status === "draft" || item.status === "rejected") {
      openEditModal(item);
    } else {
      setDetailItem(item);
    }
  }

  async function handleUpdateAndResubmit(submitNow: boolean, e?: FormEvent) {
    if (e) e.preventDefault();
    if (!editingItem) return;

    const startIso = fromLocalDateTimeInputToWIB(editStart);
    const endIso = fromLocalDateTimeInputToWIB(editEnd);
    if (
      !editTitle.trim() ||
      !editLocation.trim() ||
      !editStart ||
      !editEnd ||
      new Date(endIso).getTime() <= new Date(startIso).getTime()
    ) {
      setEditError(
        "Lengkapi seluruh bidang wajib dan pastikan waktu selesai lebih akhir dari waktu mulai."
      );
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/schedules/${editingItem.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle.trim(),
          client_location: editLocation.trim(),
          category: editCategory,
          planned_start: startIso,
          planned_end: endIso,
          description: editDesc,
          submit_now: submitNow,
        }),
      });
      setEditingItem(null);
      setFeedbackMsg(
        submitNow
          ? "Jadwal berhasil diperbarui dan dikirim ulang untuk persetujuan."
          : "Perubahan jadwal tersimpan sebagai draft."
      );
      notifyDataUpdated();
      await loadSchedules();
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Gagal memperbarui jadwal."
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickSubmit(id: string) {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/schedules/${id}/submit`, { method: "PATCH" });
      setFeedbackMsg("Pengajuan jadwal berhasil dikirim ke Direktur.");
      notifyDataUpdated();
      await loadSchedules();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengirim pengajuan."
      );
    }
  }

  const completeDiffInfo = useMemo(() => {
    if (!completingItem || !actualStart || !actualEnd) {
      return { isTimeChanged: false, overdueMs: 0 };
    }
    const planStart = new Date(completingItem.planned_start).getTime();
    const planEnd = new Date(completingItem.planned_end).getTime();
    const actStart = new Date(
      fromLocalDateTimeInputToWIB(actualStart)
    ).getTime();
    const actEnd = new Date(fromLocalDateTimeInputToWIB(actualEnd)).getTime();
    if (Number.isNaN(actStart) || Number.isNaN(actEnd)) {
      return { isTimeChanged: false, overdueMs: 0 };
    }
    const isTimeChanged =
      Math.abs(planStart - actStart) > 60_000 ||
      Math.abs(planEnd - actEnd) > 60_000;
    const overdueMs = actEnd - planEnd > 60_000 ? actEnd - planEnd : 0;
    return { isTimeChanged, overdueMs };
  }, [completingItem, actualStart, actualEnd]);

  async function handleCompleteSchedule(e: FormEvent) {
    e.preventDefault();
    if (!completingItem) return;

    const actStartIso = fromLocalDateTimeInputToWIB(actualStart);
    const actEndIso = fromLocalDateTimeInputToWIB(actualEnd);
    if (
      !actualStart ||
      !actualEnd ||
      new Date(actEndIso).getTime() <= new Date(actStartIso).getTime()
    ) {
      setCompleteError(
        "Waktu selesai aktual harus lebih akhir daripada waktu mulai aktual."
      );
      return;
    }
    if (completeDiffInfo.isTimeChanged && !changeReason.trim()) {
      setCompleteError(
        "Mohon cantumkan alasan perubahan waktu aktual."
      );
      return;
    }

    const completedId = completingItem.id;
    setSubmittingComplete(true);
    setCompleteError(null);
    setErrorMsg(null);
    try {
      await apiRequest<{ message: string }>(
        `/api/schedules/${completedId}/complete`,
        {
          method: "PATCH",
          body: JSON.stringify({
            actual_start: actStartIso,
            actual_end: actEndIso,
            actual_change_reason: completeDiffInfo.isTimeChanged
              ? changeReason.trim()
              : undefined,
          }),
        }
      );
      setCompletingItem(null);
      notifyDataUpdated();
      navigate("/karyawan/laporan-kerja", {
        state: { completedScheduleId: completedId },
      });
    } catch (err) {
      setCompleteError(
        err instanceof Error ? err.message : "Gagal menandai jadwal selesai."
      );
    } finally {
      setSubmittingComplete(false);
    }
  }

  const weekDates = useMemo(() => getWeekDates(weekAnchorKey), [weekAnchorKey]);

  const calendarSchedules = useMemo(
    () =>
      schedules.filter((s) =>
        ["approved", "pending"].includes(s.status)
      ),
    [schedules]
  );

  const actionRequired = useMemo(
    () => schedules.filter((s) => ["rejected", "draft"].includes(s.status)),
    [schedules]
  );

  const filteredList = useMemo(() => {
    if (statusFilter === "all") return schedules;
    return schedules.filter((s) => s.status === statusFilter);
  }, [schedules, statusFilter]);

  const eventDateStatus = useMemo(() => {
    const map = new Map<string, "scheduled" | "pending">();
    for (const s of calendarSchedules) {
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
  }, [calendarSchedules]);

  const selectedDateSchedules = useMemo(
    () =>
      schedules
        .filter((s) => scheduleOccursOnDate(s, selectedDateKey))
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        ),
    [schedules, selectedDateKey]
  );

  const weeklyCategoryBreakdown = useMemo(() => {
    const weekStart = weekDates[0];
    const weekEnd = weekDates[6];
    const totals = new Map<string, number>();
    let grandTotalHours = 0;

    for (const item of calendarSchedules) {
      const itemStartKey = getWibDateKey(item.planned_start);
      const itemEndKey = getWibDateKey(item.planned_end) || itemStartKey;
      if (itemEndKey < weekStart || itemStartKey > weekEnd) continue;

      const startMs = new Date(item.planned_start).getTime();
      const endMs = new Date(item.planned_end).getTime();
      const durationHours = Math.max(0.5, (endMs - startMs) / 3_600_000);
      const cat = item.category || "Lainnya";
      totals.set(cat, (totals.get(cat) || 0) + durationHours);
      grandTotalHours += durationHours;
    }

    const items = Array.from(totals.entries())
      .map(([category, hours]) => ({
        category,
        hours: Math.round(hours * 10) / 10,
        percent:
          grandTotalHours > 0
            ? Math.round((hours / grandTotalHours) * 100)
            : 0,
      }))
      .sort((a, b) => b.hours - a.hours);

    return {
      items,
      totalHours: Math.round(grandTotalHours * 10) / 10,
    };
  }, [calendarSchedules, weekDates]);

  const miniGrid = useMemo(
    () => getMonthGrid(miniMonth.year, miniMonth.month),
    [miniMonth]
  );

  function jumpToToday() {
    setSelectedDateKey(todayKey);
    setWeekAnchorKey(todayKey);
    const dt = parseDateKey(todayKey);
    setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
  }

  function shiftWeek(deltaDays: number) {
    const nextAnchor = addDays(weekAnchorKey, deltaDays);
    setWeekAnchorKey(nextAnchor);
    setSelectedDateKey(nextAnchor);
    const dt = parseDateKey(nextAnchor);
    setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
  }

  function shiftMiniMonth(delta: number) {
    setMiniMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }

  function selectMiniDate(dateKey: string) {
    setSelectedDateKey(dateKey);
    setWeekAnchorKey(dateKey);
    const dt = parseDateKey(dateKey);
    setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
  }

  const agendaSection = (
    <div className="space-y-4">
      {actionRequired.length > 0 && (
        <section className="pas-stagger-in rounded-[18px] border border-pending/40 bg-warn/55 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-wat">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-extrabold">
              Perlu Tindakan ({actionRequired.length})
            </h2>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {actionRequired.map((item) => {
              const meta = statusMeta(item.status);
              return (
                <div
                  key={item.id}
                  className="rounded-[14px] border border-line bg-card p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusPill tone={meta.tone}>
                      {item.status === "rejected"
                        ? "Ditolak Direktur"
                        : "Draft"}
                    </StatusPill>
                    <span className="text-xs font-semibold text-muted">
                      {item.category}
                    </span>
                  </div>

                  <h3 className="mt-2 text-sm font-bold text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.client_location}</span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {formatDateTimeWIB(item.planned_start)} -{" "}
                      {formatDateTimeWIB(item.planned_end)}
                    </span>
                  </p>

                  {item.rejection_note && (
                    <div className="mt-2.5 rounded-[12px] bg-err px-3 py-2 text-xs text-nt">
                      <strong>Catatan Direktur:</strong> {item.rejection_note}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Revisi Jadwal
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickSubmit(item.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Kirim Ulang
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-extrabold text-ink">
            Semua Jadwal Kerja ({filteredList.length})
          </h2>

          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter status jadwal"
          >
            {(
              [
                { key: "all", label: "Semua" },
                { key: "approved", label: "Disetujui" },
                { key: "pending", label: "Menunggu" },
                { key: "completed", label: "Selesai" },
                { key: "draft", label: "Draft" },
                { key: "rejected", label: "Ditolak" },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? "bg-pr text-ink"
                      : "border border-line bg-field text-muted hover:bg-soft hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="mt-4">
            <LoadingCardSkeleton rows={4} label="Memuat daftar jadwal..." />
          </div>
        ) : filteredList.length === 0 ? (
          <div className="mt-4">
            <EmptyStateCard
              icon={<CalendarIcon className="h-5 w-5" aria-hidden="true" />}
              title="Belum ada jadwal pada status ini"
              description="Ajukan jadwal kerja baru atau ubah filter status untuk melihat jadwal lainnya."
              action={
                <Link
                  to="/karyawan/ajukan-jadwal"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Ajukan jadwal
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-3 divide-y divide-line">
            {filteredList.map((item) => {
              const meta = statusMeta(item.status);
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                      <span
                        className="inline-flex items-center rounded-full border-l-4 bg-soft px-2.5 py-0.5 text-[11px] font-bold text-ink"
                        style={{ borderLeftColor: getCategoryColor(item.category) }}
                      >
                        {item.category}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">
                      {item.client_location} ·{" "}
                      {formatDateTimeWIB(item.planned_start)} -{" "}
                      {formatDateTimeWIB(item.planned_end)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.status === "approved" &&
                      (Date.now() < new Date(item.planned_end).getTime() ? (
                        <span
                          title={`Terbuka otomatis pada ${formatDateTimeWIB(item.planned_end)}`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-soft/70 px-3.5 py-2 text-xs font-bold text-muted opacity-80"
                        >
                          <Lock className="h-4 w-4" aria-hidden="true" />
                          <span>Work Report dikunci</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCompleteModal(item)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Tandai selesai
                        </button>
                      ))}
                    {item.status === "completed" && (
                      <Link
                        to="/karyawan/laporan-kerja"
                        state={{ completedScheduleId: item.id }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        <FileText
                          className="h-4 w-4 text-pr-text"
                          aria-hidden="true"
                        />
                        Work Report
                      </Link>
                    )}
                    {(item.status === "draft" || item.status === "rejected") && (
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                        Revisi
                      </button>
                    )}
                    {item.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => setDetailItem(item)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        Detail
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        title="Kalender Kerja"
        subtitle={wibClockLabel}
        mascot="m3"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="tablist"
              aria-label="Tampilan kalender"
              className="inline-flex rounded-[12px] bg-soft p-1"
            >
              {(
                [
                  { key: "week", label: "Minggu" },
                  { key: "month", label: "Bulan" },
                  { key: "agenda", label: "Agenda" },
                ] as const
              ).map((v) => {
                const selected = activeView === v.key;
                return (
                  <button
                    key={v.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveView(v.key)}
                    className={`min-h-[38px] rounded-[9px] px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? "bg-pr text-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {v.label}
                    {v.key === "agenda" && actionRequired.length > 0 && (
                      <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-badge px-1.5 text-[11px] font-bold text-white">
                        {actionRequired.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <Link
              to="/karyawan/ajukan-jadwal"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajukan jadwal
            </Link>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORY_LEGEND.map((cat) => (
            <span
              key={cat.label}
              className="inline-flex items-center gap-2 rounded-full border border-line bg-field px-3 py-1 text-xs font-bold text-ink"
            >
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-[4px]"
                style={{ backgroundColor: cat.color }}
              />
              {cat.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-field px-3 py-1 text-xs font-bold text-ink">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-[4px] border-2 border-dashed border-[#b57d00] bg-[#ffe8bd]"
            />
            Menunggu persetujuan
          </span>

        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden rounded-full bg-field px-2.5 py-1 text-xs font-semibold text-muted sm:inline">
            {formatWeekSpanBadge(weekDates)}
          </span>
          <button
            type="button"
            aria-label="Minggu sebelumnya"
            onClick={() => shiftWeek(-7)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={jumpToToday}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
          >
            Hari ini
          </button>
          <button
            type="button"
            aria-label="Minggu berikutnya"
            onClick={() => shiftWeek(7)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <ErrorAlert message={errorMsg} onRetry={() => void loadSchedules()} />
      )}

      {feedbackMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-okt/20 bg-ok px-4 py-3 text-sm font-semibold text-okt"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="order-2 space-y-4 xl:order-1">
          <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold text-ink">
                {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
              </h2>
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

            <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-xs">
              {DAY_INITIAL.map((letter, idx) => (
                <div
                  key={`${letter}-${idx}`}
                  className="py-1 text-[11px] font-bold text-muted"
                >
                  {letter}
                </div>
              ))}
              {miniGrid.map((cell) => {
                const isSelected = cell.key === selectedDateKey;
                const isToday = cell.key === todayKey;
                const dotKind = eventDateStatus.get(cell.key);
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => selectMiniDate(cell.key)}
                    aria-label={`Pilih tanggal ${formatFullDateLabel(cell.key)}`}
                    aria-pressed={isSelected}
                    className={`flex min-h-[36px] flex-col items-center justify-center rounded-full text-xs transition-colors ${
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
          </section>

          <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold text-ink">
                {selectedDateKey === todayKey
                  ? "Acara hari ini"
                  : "Agenda tanggal"}
              </h2>
              <span className="text-xs font-semibold text-muted">
                {formatFullDateLabel(selectedDateKey)}
              </span>
            </div>

            {loading ? (
              <p className="mt-3 text-xs text-muted">Memuat agenda...</p>
            ) : selectedDateSchedules.length === 0 ? (
              <SleepingFoxEmpty compact title="Tidak ada jadwal pada tanggal ini" />
            ) : (
              <ul className="mt-2.5 divide-y divide-line">
                {selectedDateSchedules.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleScheduleClick(item)}
                      className="flex min-h-[44px] w-full items-start gap-2.5 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-soft"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-[3px]"
                        style={{
                          backgroundColor:
                            item.status === "pending"
                              ? "var(--pending)"
                              : getCategoryColor(item.category),
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-ink">
                          {item.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-muted">
                          {formatTimeWIB(item.planned_start)} -{" "}
                          {formatTimeWIB(item.planned_end)} WIB ·{" "}
                          {item.client_location}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold text-ink">
                Rincian waktu · Minggu ini
              </h2>
              <span className="shrink-0 whitespace-nowrap text-xs font-extrabold tabular-nums text-pr-text">
                {weeklyCategoryBreakdown.totalHours} jam
              </span>
            </div>

            {weeklyCategoryBreakdown.items.length === 0 ? (
              <SleepingFoxEmpty compact title="Belum ada jam kerja terjadwal pada minggu ini" />
            ) : (
              <div className="mt-3 space-y-3">
                {weeklyCategoryBreakdown.items.map((row) => (
                  <div key={row.category}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-ink">{row.category}</span>
                      <span className="font-semibold text-muted">
                        {row.hours} jam
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-soft">
                      <div
                        className="pas-bar-grow h-full rounded-full"
                        style={{
                          width: `${row.percent}%`,
                          backgroundColor: getCategoryColor(row.category),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        <div className="order-1 min-w-0 xl:order-2">
          {activeView === "week" && (
            <>
              <section className="pas-stagger-in hidden overflow-hidden rounded-[18px] border border-line bg-card p-4 md:block sm:p-5">
                {loading ? (
                  <LoadingCardSkeleton
                    rows={5}
                    label="Memuat jadwal kalender mingguan..."
                  />
                ) : (
                  <>
                    {(() => {
                      const weekStartKey = weekDates[0];
                      const weekEndKey = weekDates[6];
                      const gridHeightPx = HOURS.length * HOUR_HEIGHT;
                      const colExpr = "((100% - 36px) / 7)";

                      // 1. Jadwal lintas hari (> 1 hari): 1 blok utuh menyambung, dipaketkan ke baris non-overlap
                      const rawMultiDay = calendarSchedules
                        .map((ev) => {
                          const sKey = getWibDateKey(ev.planned_start);
                          const eKey = getWibDateKey(ev.planned_end) || sKey;
                          if (!sKey || eKey <= sKey) return null;
                          if (eKey < weekStartKey || sKey > weekEndKey) return null;

                          const clampedStartKey =
                            sKey < weekStartKey ? weekStartKey : sKey;
                          const clampedEndKey =
                            eKey > weekEndKey ? weekEndKey : eKey;
                          const startIdx = weekDates.indexOf(clampedStartKey);
                          const endIdx = weekDates.indexOf(clampedEndKey);
                          if (startIdx < 0 || endIdx < 0) return null;

                          return {
                            ev,
                            startIdx,
                            endIdx,
                            spanCols: endIdx - startIdx + 1,
                            startKey: sKey,
                            endKey: eKey,
                          };
                        })
                        .filter(
                          (item): item is NonNullable<typeof item> => item !== null
                        )
                        .sort((a, b) => a.startIdx - b.startIdx || b.spanCols - a.spanCols);

                      const multiDayLanes: Array<typeof rawMultiDay> = [];
                      for (const item of rawMultiDay) {
                        let placed = false;
                        for (const lane of multiDayLanes) {
                          if (lane[lane.length - 1].endIdx < item.startIdx) {
                            lane.push(item);
                            placed = true;
                            break;
                          }
                        }
                        if (!placed) {
                          multiDayLanes.push([item]);
                        }
                      }

                      // 2. Jadwal 1 hari per kolom tanggal pada grid 24 jam (06:00 -> 06:00)
                      const singleDayBlocks = weekDates.flatMap((dateKey, dayIdx) => {
                        const dayEvents = calendarSchedules.filter((s) => {
                          const sKey = getWibDateKey(s.planned_start);
                          const eKey = getWibDateKey(s.planned_end) || sKey;
                          return sKey === dateKey && eKey === dateKey;
                        });
                        return layoutDayEvents(dayEvents).map((pos) => ({
                          ...pos,
                          dayIdx,
                          dateKey,
                        }));
                      });

                      return (
                        <div className="overflow-x-auto">
                          <div className="min-w-[760px]">
                            <div className="max-h-[620px] overflow-y-auto pr-1">
                              {/* Header 7 hari sticky */}
                              <div className="sticky top-0 z-40 bg-card pb-2 pt-0.5 shadow-[0_2px_6px_rgba(23,17,12,0.04)]">
                                <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] gap-1.5">
                                  <div className="flex items-center justify-center text-[11px] font-bold text-muted">
                                    WIB
                                  </div>
                                  {weekDates.map((dateKey, idx) => {
                                    const dt = parseDateKey(dateKey);
                                    const isToday = dateKey === todayKey;
                                    const isSelected = dateKey === selectedDateKey;
                                    return (
                                      <button
                                        key={dateKey}
                                        type="button"
                                        onClick={() => setSelectedDateKey(dateKey)}
                                        className={`min-h-[52px] rounded-[12px] px-1 py-2 text-center transition-colors ${
                                          isToday
                                            ? "bg-pr text-ink"
                                            : isSelected
                                              ? "border border-pr bg-soft text-ink"
                                              : "bg-soft text-ink hover:bg-sb1"
                                        }`}
                                      >
                                        <span className="block text-[13px] font-extrabold leading-tight">
                                          {DAY_SHORT[idx]}
                                        </span>
                                        <span className="block text-[13px] font-semibold leading-tight">
                                          {dt.getUTCDate()}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Jalur Lintas Hari (1 blok utuh menyambung, label Lanjut hari tepat di tengah vertikal) */}
                                {multiDayLanes.length > 0 && (
                                  <div className="mt-2 grid grid-cols-[56px_minmax(0,1fr)] items-center gap-1.5 border-y border-line bg-field/70 py-2">
                                    <div className="flex flex-col items-center justify-center gap-2 text-center text-[10px] font-bold leading-none text-muted">
                                      <span className="block">Lanjut</span>
                                      <span className="block">hari</span>
                                    </div>
                                    <div className="space-y-1.5">
                                      {multiDayLanes.map((lane, laneIdx) => (
                                        <div
                                          key={`lane-${laneIdx}`}
                                          className="grid grid-cols-7 items-stretch gap-1.5"
                                        >
                                          {lane.map(
                                            ({ ev, startIdx, spanCols, startKey, endKey }) => {
                                              const theme = getCategoryStyle(ev.category);
                                              const isPending = ev.status === "pending";
                                              const sDt = parseDateKey(startKey);
                                              const eDt = parseDateKey(endKey);
                                              const dateRangeLabel = `${sDt.getUTCDate()}-${eDt.getUTCDate()} ${MONTH_NAMES[eDt.getUTCMonth()].slice(0, 3)}`;

                                              const cardStyle: React.CSSProperties = {
                                                gridColumn: `${startIdx + 1} / span ${spanCols}`,
                                                background: isPending
                                                  ? "repeating-linear-gradient(135deg,#fff4d6 0 8px,#ffe8bd 8px 16px)"
                                                  : theme.bg,
                                                border: isPending
                                                  ? "1.5px dashed #b57d00"
                                                  : "1px solid rgba(23, 17, 12, 0.14)",
                                              };

                                              return (
                                                <button
                                                  key={`multi-${ev.id}`}
                                                  type="button"
                                                  onClick={() => handleScheduleClick(ev)}
                                                  style={cardStyle}
                                                  title={`${ev.title} (${dateRangeLabel}, ${formatTimeWIB(ev.planned_start)} - ${formatTimeWIB(ev.planned_end)} WIB)`}
                                                  className="flex min-h-[48px] w-full items-stretch overflow-hidden rounded-[10px] text-left shadow-[0_1px_2px_rgba(23,17,12,0.06)] transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                                                >
                                                  <span
                                                    aria-hidden="true"
                                                    className="w-[4px] shrink-0 self-stretch"
                                                    style={{ backgroundColor: theme.accent }}
                                                  />
                                                  <div className="flex min-w-0 flex-1 flex-col justify-center px-2.5 py-1.5">
                                                    <div className="flex w-full items-center justify-between gap-2">
                                                      <span className="truncate text-[12px] font-extrabold leading-tight text-ink">
                                                        {ev.title}
                                                      </span>
                                                      <span className="shrink-0 whitespace-nowrap rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#4a3b30]">
                                                        {dateRangeLabel} · {formatTimeWIB(ev.planned_start)}-{formatTimeWIB(ev.planned_end)}
                                                      </span>
                                                    </div>
                                                    <div className="mt-0.5 flex w-full items-center justify-between gap-2 text-[11px] font-semibold text-[#4a3b30]">
                                                      <span className="truncate">
                                                        {ev.client_location} · {ev.category}
                                                      </span>
                                                      {isPending && (
                                                        <span className="shrink-0 whitespace-nowrap rounded bg-[#ffe8bd] px-1.5 py-0.5 text-[10px] font-extrabold text-[#6a3800]">
                                                          Menunggu
                                                        </span>
                                                      )}
                                                    </div>
                                                  </div>
                                                </button>
                                              );
                                            }
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Grid Jam 24 Jam Penuh (06:00 -> 06:00) */}
                              <div className="grid grid-cols-[56px_minmax(0,1fr)] gap-1.5 pt-1">
                                <div>
                                  {HOURS.map((hour) => (
                                    <div
                                      key={hour}
                                      style={{ height: `${HOUR_HEIGHT}px` }}
                                      className="pr-2 pt-0.5 text-right text-[11px] font-semibold tabular-nums text-muted"
                                    >
                                      {pad2(hour)}:00
                                    </div>
                                  ))}
                                  <div className="pr-2 text-right text-[11px] font-semibold tabular-nums text-muted">
                                    06:00
                                  </div>
                                </div>

                                <div
                                  className="relative"
                                  style={{ height: `${gridHeightPx}px` }}
                                >
                                  <div className="grid h-full grid-cols-7 gap-1.5">
                                    {weekDates.map((dateKey) => (
                                      <div
                                        key={dateKey}
                                        style={{
                                          backgroundColor: "#ffffff",
                                          backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR_HEIGHT - 1}px, var(--line) ${HOUR_HEIGHT - 1}px ${HOUR_HEIGHT}px)`,
                                        }}
                                        className="h-full rounded-[8px]"
                                      />
                                    ))}
                                  </div>

                                  {singleDayBlocks.map(
                                    ({
                                      ev,
                                      dayIdx,
                                      dateKey,
                                      topPx,
                                      heightPx,
                                      colIdx,
                                      colCount,
                                    }) => {
                                      const theme = getCategoryStyle(ev.category);
                                      const isPending = ev.status === "pending";
                                      const isCompact = colCount > 1;

                                      const cardStyle: React.CSSProperties = {
                                        top: `${topPx + 2}px`,
                                        height: `${heightPx}px`,
                                        left: `calc(${dayIdx} * (${colExpr} + 6px) + (${colIdx} / ${colCount}) * ${colExpr} + 1.5px)`,
                                        width: `calc((1 / ${colCount}) * ${colExpr} - 3px)`,
                                        background: isPending
                                          ? "repeating-linear-gradient(135deg,#fff4d6 0 8px,#ffe8bd 8px 16px)"
                                          : theme.bg,
                                        border: isPending
                                          ? "1.5px dashed #b57d00"
                                          : "1px solid rgba(23, 17, 12, 0.14)",
                                      };

                                      return (
                                        <button
                                          key={`${ev.id}-${dateKey}`}
                                          type="button"
                                          onClick={() => handleScheduleClick(ev)}
                                          style={cardStyle}
                                          title={`${ev.title} (${formatTimeWIB(
                                            ev.planned_start
                                          )} - ${formatTimeWIB(ev.planned_end)} WIB)`}
                                          className="box-border absolute z-10 flex items-stretch rounded-[10px] text-left shadow-[0_1px_2px_rgba(23,17,12,0.06)] transition-shadow hover:z-20 hover:shadow-[0_4px_12px_rgba(23,17,12,0.12)] focus-visible:z-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                                        >
                                          <span
                                            aria-hidden="true"
                                            className={`${isCompact ? "w-[3px]" : "w-[4px]"} shrink-0 self-stretch rounded-l-[9px]`}
                                            style={{ backgroundColor: theme.accent }}
                                          />
                                          <div
                                            className={`min-w-0 flex-1 ${
                                              isCompact ? "px-1.5 py-1" : "px-2 py-1.5"
                                            }`}
                                          >
                                            <div style={{ top: `${64 + (multiDayLanes.length > 0 ? 18 + multiDayLanes.length * 54 : 0)}px` }} className="sticky flex flex-col items-start">
                                              <span
                                                className={`w-full font-extrabold leading-tight text-ink ${
                                                  isCompact
                                                    ? "line-clamp-2 break-words text-[11px]"
                                                    : "line-clamp-2 text-[13px]"
                                                }`}
                                              >
                                                {ev.title}
                                              </span>
                                              <span
                                                className={`mt-0.5 max-w-full truncate font-semibold tabular-nums text-[#4a3b30] ${
                                                  isCompact
                                                    ? "text-[10px] tracking-tight"
                                                    : "text-[11px]"
                                                }`}
                                              >
                                                {colCount >= 3
                                                  ? formatTimeWIB(ev.planned_start)
                                                  : `${formatTimeWIB(ev.planned_start)}-${formatTimeWIB(ev.planned_end)}`}
                                              </span>
                                              {isPending && (
                                                <span
                                                  className={`mt-1 max-w-full truncate rounded bg-[#ffe8bd] font-extrabold text-[#6a3800] ${
                                                    isCompact
                                                      ? "px-1 py-0.5 text-[9px]"
                                                      : "px-1.5 py-0.5 text-[10px]"
                                                  }`}
                                                >
                                                  Menunggu
                                                </span>
                                              )}
                                              {heightPx >= 110 && !isPending && !isCompact && (
                                                <span className="mt-0.5 w-full truncate text-[11px] text-[#4a3b30]">
                                                  {ev.client_location}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        </button>
                                      );
                                    }
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
                      <span>
                        Klik jadwal disetujui untuk menandai pekerjaan selesai.
                      </span>
                      <span>{calendarSchedules.length} jadwal aktif</span>
                    </div>
                  </>
                )}
              </section>

              <div className="md:hidden">{agendaSection}</div>
            </>
          )}

          {activeView === "month" && (
            <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-4 sm:p-5">
              {loading ? (
                <LoadingCardSkeleton rows={5} label="Memuat kalender bulan..." />
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="text-base font-extrabold text-ink">
                      {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
                    </h2>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Bulan sebelumnya"
                        onClick={() => shiftMiniMonth(-1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink hover:bg-soft"
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Bulan berikutnya"
                        onClick={() => shiftMiniMonth(1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] border border-ctrl-border bg-card text-ink hover:bg-soft"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center">
                    {DAY_SHORT.map((d) => (
                      <div
                        key={d}
                        className="py-1.5 text-[11px] font-bold text-muted"
                      >
                        {d}
                      </div>
                    ))}
                    {miniGrid.map((cell) => {
                      const dayEvents = calendarSchedules.filter((s) =>
                        scheduleOccursOnDate(s, cell.key)
                      );
                      const isToday = cell.key === todayKey;
                      const isSelected = cell.key === selectedDateKey;
                      return (
                        <div
                          key={cell.key}
                          className={`min-h-[54px] rounded-[12px] border p-1 text-left transition-colors sm:min-h-[92px] sm:p-1.5 ${
                            isSelected
                              ? "border-pr bg-soft/60"
                              : cell.inMonth
                                ? "border-line bg-card"
                                : "border-line/50 bg-field"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedDateKey(cell.key)}
                            aria-label={`Tanggal ${formatFullDateLabel(cell.key)}, ${dayEvents.length} jadwal`}
                            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                              isToday
                                ? "bg-pr text-ink"
                                : cell.inMonth
                                  ? "text-ink hover:bg-soft"
                                  : "text-out-month"
                            }`}
                          >
                            {cell.day}
                          </button>

                          <div className="mt-1 hidden space-y-1 sm:block">
                            {dayEvents.slice(0, 2).map((ev) => (
                              <button
                                key={`${cell.key}-${ev.id}`}
                                type="button"
                                onClick={() => handleScheduleClick(ev)}
                                style={
                                  {
                                    "--event-color":
                                      ev.status === "pending"
                                        ? "var(--pending)"
                                        : getCategoryColor(ev.category),
                                  } as React.CSSProperties
                                }
                                className="pas-event-chip block w-full truncate rounded-[6px] px-1.5 py-0.5 text-left text-[11px] font-bold"
                              >
                                {ev.title}
                              </button>
                            ))}
                            {dayEvents.length > 2 && (
                              <span className="block px-1 text-[10px] font-bold text-muted">
                                +{dayEvents.length - 2} lagi
                              </span>
                            )}
                          </div>

                          {dayEvents.length > 0 && (
                            <div className="mt-1 flex justify-center gap-0.5 sm:hidden">
                              {dayEvents.slice(0, 3).map((ev) => (
                                <span
                                  key={`${cell.key}-dot-${ev.id}`}
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{
                                    backgroundColor:
                                      ev.status === "pending"
                                        ? "var(--pending)"
                                        : getCategoryColor(ev.category),
                                  }}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {activeView === "agenda" && agendaSection}
        </div>
      </div>

      {/* Modal W4: Tandai Pekerjaan Selesai */}
      <AppModal
        open={Boolean(completingItem)}
        onClose={() => setCompletingItem(null)}
        title="Tandai pekerjaan selesai"
        subtitle={
          completingItem
            ? `${completingItem.title} · ${completingItem.client_location}`
            : undefined
        }
      >
        {completingItem && (
          <form onSubmit={handleCompleteSchedule} className="space-y-4">
            <div className="flex items-center gap-3 rounded-[14px] border border-line bg-field p-3">
              <MascotSprite frame="m24" size="sm" />
              <div className="min-w-0 flex-1 text-xs text-muted">
                <p className="font-bold text-ink">Jadwal rencana</p>
                <p className="mt-0.5">
                  {formatDateTimeWIB(completingItem.planned_start)} -{" "}
                  {formatDateTimeWIB(completingItem.planned_end)}
                </p>
              </div>
            </div>

            {completeError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] bg-err px-3.5 py-2.5 text-xs font-semibold text-nt"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{completeError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="cal-actual-start"
                  className="block text-xs font-bold text-ink"
                >
                  Waktu mulai aktual (WIB)
                </label>
                <input
                  id="cal-actual-start"
                  type="datetime-local"
                  required
                  value={actualStart}
                  onChange={(e) => setActualStart(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="cal-actual-end"
                  className="block text-xs font-bold text-ink"
                >
                  Waktu selesai aktual (WIB)
                </label>
                <input
                  id="cal-actual-end"
                  type="datetime-local"
                  required
                  value={actualEnd}
                  onChange={(e) => setActualEnd(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
            </div>

            {completeDiffInfo.overdueMs > 0 && (
              <div className="flex items-start gap-2.5 rounded-[12px] bg-warn px-3.5 py-2.5 text-xs text-wat">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-bold">
                    Selesai melewati rencana (
                    {formatOverdueDuration(completeDiffInfo.overdueMs)})
                  </p>
                  <p className="mt-0.5">
                    Mohon cantumkan alasan perubahan waktu aktual di bawah ini.
                  </p>
                </div>
              </div>
            )}

            {completeDiffInfo.isTimeChanged && (
              <div>
                <label
                  htmlFor="cal-change-reason"
                  className="block text-xs font-bold text-ink"
                >
                  Alasan perubahan *
                </label>
                <input
                  id="cal-change-reason"
                  type="text"
                  required
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Contoh: Menunggu akses ruang server dari PIC klien"
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <Link
                to="/karyawan/laporan-kerja"
                className="inline-flex min-h-[44px] items-center text-xs font-bold text-pr-text hover:underline"
              >
                Buka halaman Work Report
              </Link>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingItem(null)}
                  className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingComplete}
                  className="min-h-[44px] rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
                >
                  {submittingComplete
                    ? "Menyimpan..."
                    : "Simpan & isi work report"}
                </button>
              </div>
            </div>
          </form>
        )}
      </AppModal>

      {/* Modal Revisi Jadwal (Draft / Rejected) */}
      <AppModal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title="Revisi Pengajuan Jadwal"
        subtitle={
          editingItem
            ? `${editingItem.category} · ${editingItem.client_location}`
            : undefined
        }
      >
        {editingItem && (
          <form
            onSubmit={(e) => void handleUpdateAndResubmit(true, e)}
            className="space-y-3.5"
          >
            {editError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] bg-err px-3.5 py-2.5 text-xs font-semibold text-nt"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="edit-title"
                className="block text-xs font-bold text-ink"
              >
                Nama Pekerjaan
              </label>
              <input
                id="edit-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-loc"
                  className="block text-xs font-bold text-ink"
                >
                  Klien / Lokasi
                </label>
                <input
                  id="edit-loc"
                  type="text"
                  required
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-cat"
                  className="block text-xs font-bold text-ink"
                >
                  Kategori
                </label>
                <select
                  id="edit-cat"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                >
                  {EDIT_CATEGORIES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-start"
                  className="block text-xs font-bold text-ink"
                >
                  Mulai (WIB)
                </label>
                <input
                  id="edit-start"
                  type="datetime-local"
                  required
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-end"
                  className="block text-xs font-bold text-ink"
                >
                  Selesai (WIB)
                </label>
                <input
                  id="edit-end"
                  type="datetime-local"
                  required
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-desc"
                className="block text-xs font-bold text-ink"
              >
                Deskripsi
              </label>
              <textarea
                id="edit-desc"
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1 w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleUpdateAndResubmit(false)}
                className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
              >
                Simpan sebagai Draft
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[44px] rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover disabled:opacity-50"
              >
                {savingEdit ? "Menyimpan..." : "Simpan & Kirim Ulang"}
              </button>
            </div>
          </form>
        )}
      </AppModal>

      {/* Modal Detail Jadwal (Pending / Completed) */}
      <AppModal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.title || "Detail Jadwal"}
        subtitle={
          detailItem
            ? `${detailItem.category} · ${detailItem.client_location}`
            : undefined
        }
      >
        {detailItem && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <StatusPill tone={statusMeta(detailItem.status).tone}>
                {statusMeta(detailItem.status).label}
              </StatusPill>
            </div>
            <div className="space-y-2 rounded-[14px] border border-line bg-field p-3.5 text-xs text-muted">
              <p>
                <strong className="text-ink">Waktu rencana:</strong>{" "}
                {formatDateTimeWIB(detailItem.planned_start)} -{" "}
                {formatDateTimeWIB(detailItem.planned_end)}
              </p>
              {detailItem.actual_start && detailItem.actual_end && (
                <p>
                  <strong className="text-ink">Waktu aktual:</strong>{" "}
                  {formatDateTimeWIB(detailItem.actual_start)} -{" "}
                  {formatDateTimeWIB(detailItem.actual_end)}
                </p>
              )}
              {detailItem.description && (
                <p className="pt-1 text-ink">{detailItem.description}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Tutup
              </button>
              {detailItem.status === "completed" ? (
                <Link
                  to="/karyawan/laporan-kerja"
                  state={{ completedScheduleId: detailItem.id }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Buka Work Report
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-[44px] cursor-not-allowed items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-soft/75 px-4 py-2 text-xs font-bold text-muted opacity-80"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Work Report dikunci
                </button>
              )}
            </div>
          </div>
        )}
      </AppModal>
    </div>
  );
}
