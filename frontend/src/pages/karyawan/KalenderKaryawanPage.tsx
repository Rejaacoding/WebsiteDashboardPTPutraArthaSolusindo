import { useEffect, useMemo, useState, type FormEvent } from "react";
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
  List,
  MapPin,
  Plus,
  Send,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  formatDateTimeWIB,
  fromLocalDateTimeInputToWIB,
  toLocalDateTimeInput,
} from "../../lib/date";
import type { ScheduleStatus, WorkScheduleItem } from "../../types/api";
import { AppModal } from "../../components/ui/AppModal";
import { StatusPill } from "../../components/ui/StatusPill";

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
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const HOUR_HEIGHT = 54;
const GRID_START_MIN = 8 * 60;
const GRID_END_MIN = 18 * 60;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getTodayWibKey(): string {
  const wib = new Date(Date.now() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(wib.getUTCDate())}`;
}

function getWibDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(wib.getUTCDate())}`;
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

function formatMonthYearHeading(weekDates: string[]): string {
  if (weekDates.length < 7) return "";
  const mid = parseDateKey(weekDates[3]);
  return `${MONTH_NAMES[mid.getUTCMonth()]} ${mid.getUTCFullYear()}`;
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
    return `GMT+7 · Pekan ${sDay}-${eDay} ${eMonth}`;
  }
  return `GMT+7 · Pekan ${sDay} ${sMonth}-${eDay} ${eMonth}`;
}

function formatFullDateLabel(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  const dayName = DAY_SHORT[(dt.getUTCDay() + 6) % 7];
  return `${dayName}, ${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()]}`;
}

function getMonthGrid(
  year: number,
  monthIndex: number
): Array<{ key: string; inMonth: boolean; day: number }> {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = (first.getUTCDay() + 6) % 7;
  const gridStart = new Date(Date.UTC(year, monthIndex, 1 - startOffset));
  return Array.from({ length: 42 }, (_, i) => {
    const cur = new Date(gridStart.getTime());
    cur.setUTCDate(gridStart.getUTCDate() + i);
    return {
      key: toDateKey(cur),
      inMonth: cur.getUTCMonth() === monthIndex,
      day: cur.getUTCDate(),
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

function statusMeta(status: ScheduleStatus): {
  label: string;
  tone: "success" | "warning" | "danger" | "info" | "neutral" | "accent";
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

export function KalenderKaryawanPage() {
  const navigate = useNavigate();
  const todayKey = useMemo(() => getTodayWibKey(), []);

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // View toggle: Kalender (default, single-screen) | Daftar Jadwal
  const [activeView, setActiveView] = useState<"calendar" | "list">("calendar");

  // Calendar navigation state
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [weekAnchorKey, setWeekAnchorKey] = useState<string>(todayKey);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(() => {
    const dt = parseDateKey(todayKey);
    return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
  });
  const [statusFilter, setStatusFilter] = useState<"all" | ScheduleStatus>("all");

  // State modal edit/revisi jadwal (draft atau rejected)
  const [editingItem, setEditingItem] = useState<WorkScheduleItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCategory, setEditCategory] = useState("Instalasi");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // State modal Tandai Pekerjaan Selesai (approved schedule)
  const [completingItem, setCompletingItem] = useState<WorkScheduleItem | null>(null);
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [submittingComplete, setSubmittingComplete] = useState(false);

  // State modal detail untuk pending / completed
  const [detailItem, setDetailItem] = useState<WorkScheduleItem | null>(null);

  async function loadSchedules() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules");
      setSchedules(res.data || []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat daftar jadwal kerja."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSchedules();
  }, []);

  function openEditModal(item: WorkScheduleItem) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditLocation(item.client_location);
    setEditCategory(item.category);
    setEditStart(toLocalDateTimeInput(item.planned_start));
    setEditEnd(toLocalDateTimeInput(item.planned_end));
    setEditDesc(item.description || "");
  }

  function openCompleteModal(item: WorkScheduleItem) {
    setCompletingItem(item);
    setActualStart(toLocalDateTimeInput(item.planned_start));
    setActualEnd(toLocalDateTimeInput(item.planned_end));
    setChangeReason("");
    setErrorMsg(null);
  }

  function handleScheduleClick(item: WorkScheduleItem) {
    if (item.status === "approved") {
      openCompleteModal(item);
    } else if (item.status === "draft" || item.status === "rejected") {
      openEditModal(item);
    } else {
      setDetailItem(item);
    }
  }

  async function handleUpdateAndResubmit(submitNow: boolean, e?: FormEvent) {
    if (e) e.preventDefault();
    if (!editingItem) return;

    setSavingEdit(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/schedules/${editingItem.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle,
          client_location: editLocation,
          category: editCategory,
          planned_start: fromLocalDateTimeInputToWIB(editStart),
          planned_end: fromLocalDateTimeInputToWIB(editEnd),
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
      await loadSchedules();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memperbarui jadwal.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickSubmit(id: string) {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/schedules/${id}/submit`, { method: "PATCH" });
      setFeedbackMsg("Pengajuan jadwal berhasil dikirim ke Direktur.");
      await loadSchedules();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengirim pengajuan.");
    }
  }

  const completeDiffInfo = useMemo(() => {
    if (!completingItem || !actualStart || !actualEnd) {
      return { isTimeChanged: false, overdueMs: 0 };
    }
    const planStart = new Date(completingItem.planned_start).getTime();
    const planEnd = new Date(completingItem.planned_end).getTime();
    const actStart = new Date(fromLocalDateTimeInputToWIB(actualStart)).getTime();
    const actEnd = new Date(fromLocalDateTimeInputToWIB(actualEnd)).getTime();
    if (Number.isNaN(actStart) || Number.isNaN(actEnd)) {
      return { isTimeChanged: false, overdueMs: 0 };
    }
    const isTimeChanged =
      Math.abs(planStart - actStart) > 60_000 || Math.abs(planEnd - actEnd) > 60_000;
    const overdueMs = actEnd - planEnd > 60_000 ? actEnd - planEnd : 0;
    return { isTimeChanged, overdueMs };
  }, [completingItem, actualStart, actualEnd]);

  async function handleCompleteSchedule(e: FormEvent) {
    e.preventDefault();
    if (!completingItem) return;

    setSubmittingComplete(true);
    setErrorMsg(null);
    try {
      await apiRequest<{ message: string }>(
        `/api/schedules/${completingItem.id}/complete`,
        {
          method: "PATCH",
          body: JSON.stringify({
            actual_start: fromLocalDateTimeInputToWIB(actualStart),
            actual_end: fromLocalDateTimeInputToWIB(actualEnd),
            actual_change_reason: completeDiffInfo.isTimeChanged
              ? changeReason
              : undefined,
          }),
        }
      );
      setCompletingItem(null);
      navigate("/karyawan/laporan-kerja");
    } catch (err) {
      setErrorMsg(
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
        ["approved", "completed", "pending"].includes(s.status)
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

  const eventDateSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of calendarSchedules) {
      const startKey = getWibDateKey(s.planned_start);
      const endKey = getWibDateKey(s.planned_end) || startKey;
      if (!startKey) continue;
      let cursor = startKey;
      let guard = 0;
      while (cursor <= endKey && guard < 31) {
        set.add(cursor);
        cursor = addDays(cursor, 1);
        guard += 1;
      }
    }
    return set;
  }, [calendarSchedules]);

  const selectedDateSchedules = useMemo(
    () =>
      schedules
        .filter((s) => scheduleOccursOnDate(s, selectedDateKey))
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() - new Date(b.planned_start).getTime()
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
        percent: grandTotalHours > 0 ? Math.round((hours / grandTotalHours) * 100) : 0,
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
  }

  return (
    <div className="space-y-4 pb-6">
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {feedbackMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm text-[#047857]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Clean Single-Screen 2-Column Layout (~75% Left / 320px Right) */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        {/* Left Main Area (~75%) */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* Top Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E0D8] bg-white px-4 py-3.5 shadow-xs sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
                  {formatMonthYearHeading(weekDates)}
                </h1>
                <span className="rounded-md border border-[#E7E0D8] bg-[#F5F1EC] px-2 py-0.5 text-xs font-medium text-[#57534E]">
                  {formatWeekSpanBadge(weekDates)}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {/* View Toggle: Kalender | Daftar Jadwal */}
                <div
                  role="tablist"
                  aria-label="Tampilan jadwal"
                  className="inline-flex items-center rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeView === "calendar"}
                    onClick={() => setActiveView("calendar")}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      activeView === "calendar"
                        ? "bg-white text-[#1C1917] shadow-2xs"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Kalender
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeView === "list"}
                    onClick={() => setActiveView("list")}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      activeView === "list"
                        ? "bg-white text-[#1C1917] shadow-2xs"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    Daftar Jadwal
                    {actionRequired.length > 0 && (
                      <span className="rounded-full bg-[#C2410C] px-1.5 py-0.2 text-[10px] font-bold text-white">
                        {actionRequired.length}
                      </span>
                    )}
                  </button>
                </div>

                {/* Week Controls */}
                {activeView === "calendar" && (
                  <div className="inline-flex items-center rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] p-0.5">
                    <button
                      type="button"
                      aria-label="Minggu sebelumnya"
                      onClick={() => shiftWeek(-7)}
                      className="cursor-pointer rounded-md p-1 text-[#57534E] transition-colors hover:bg-white hover:text-[#1C1917]"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={jumpToToday}
                      className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-white"
                    >
                      Hari ini
                    </button>
                    <button
                      type="button"
                      aria-label="Minggu berikutnya"
                      onClick={() => shiftWeek(7)}
                      className="cursor-pointer rounded-md p-1 text-[#57534E] transition-colors hover:bg-white hover:text-[#1C1917]"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Link
                to="/karyawan/ajukan-jadwal"
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#9A3412]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Ajukan jadwal
              </Link>
              <img
                src="/mascots/kalender-karyawan.png"
                alt="Maskot PT Putra Artha Solusindo"
                width={64}
                height={64}
                className="hidden h-16 w-16 shrink-0 object-contain sm:block"
              />
            </div>
          </div>

          {/* VIEW 1: Weekly Calendar Grid (Default) */}
          {activeView === "calendar" ? (
            <section className="overflow-hidden rounded-xl border border-[#E7E0D8] bg-white shadow-xs">
              {loading ? (
                <div className="p-10 text-center text-sm text-[#78716C]">
                  Memuat jadwal kalender mingguan...
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-[660px]">
                    {/* Day Column Headers */}
                    <div className="grid grid-cols-[54px_repeat(7,minmax(0,1fr))] border-b border-[#E7E0D8] bg-[#FAF8F6]">
                      <div className="flex items-center justify-center border-r border-[#E7E0D8] py-2.5 text-[11px] font-semibold text-[#78716C]">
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
                            className={`cursor-pointer border-r border-[#E7E0D8] px-1.5 py-2 text-center transition-colors last:border-r-0 ${
                              isSelected ? "bg-orange-50/70" : "hover:bg-[#F5F1EC]"
                            }`}
                          >
                            <div className="text-[11px] font-medium uppercase text-[#78716C]">
                              {DAY_SHORT[idx]}
                            </div>
                            <div
                              className={`mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                                isToday
                                  ? "bg-[#C2410C] text-white"
                                  : isSelected
                                  ? "bg-orange-100 text-[#9A3412]"
                                  : "text-[#1C1917]"
                              }`}
                            >
                              {dt.getUTCDate()}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Hourly Time Grid (08:00 - 17:00) */}
                    <div className="relative grid grid-cols-[54px_repeat(7,minmax(0,1fr))]">
                      {/* Time Gutter */}
                      <div className="border-r border-[#E7E0D8] bg-[#FAF8F6]/60">
                        {HOURS.map((hour) => (
                          <div
                            key={hour}
                            style={{ height: `${HOUR_HEIGHT}px` }}
                            className="border-b border-[#F1ECE6] pr-2 pt-1 text-right text-[11px] font-medium text-[#78716C]"
                          >
                            {pad2(hour)}:00
                          </div>
                        ))}
                      </div>

                      {/* 7 Day Columns */}
                      {weekDates.map((dateKey) => {
                        const dayEvents = calendarSchedules.filter((s) =>
                          scheduleOccursOnDate(s, dateKey)
                        );
                        const isToday = dateKey === todayKey;

                        return (
                          <div
                            key={dateKey}
                            style={{ height: `${HOURS.length * HOUR_HEIGHT}px` }}
                            className={`relative border-r border-[#E7E0D8] last:border-r-0 ${
                              isToday ? "bg-[#FFFBF7]" : "bg-white"
                            }`}
                          >
                            {HOURS.map((hour) => (
                              <div
                                key={hour}
                                style={{ height: `${HOUR_HEIGHT}px` }}
                                className="border-b border-[#F1ECE6]"
                              />
                            ))}

                            {/* Top-Left Aligned Event Blocks */}
                            {dayEvents.map((ev) => {
                              const startKey = getWibDateKey(ev.planned_start);
                              const endKey = getWibDateKey(ev.planned_end) || startKey;
                              const rawStartMin =
                                startKey === dateKey
                                  ? getWibMinutesOfDay(ev.planned_start)
                                  : GRID_START_MIN;
                              const rawEndMin =
                                endKey === dateKey
                                  ? getWibMinutesOfDay(ev.planned_end)
                                  : GRID_END_MIN;

                              const clampedStart = Math.max(
                                GRID_START_MIN,
                                Math.min(GRID_END_MIN - 30, rawStartMin)
                              );
                              const clampedEnd = Math.max(
                                clampedStart + 45,
                                Math.min(GRID_END_MIN, rawEndMin)
                              );

                              const topPx =
                                ((clampedStart - GRID_START_MIN) / 60) * HOUR_HEIGHT;
                              const heightPx = Math.max(
                                46,
                                ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT - 4
                              );

                              const isPending = ev.status === "pending";
                              const blockClass = isPending
                                ? "bg-amber-50 border-l-[3px] border-amber-500 text-stone-900 hover:bg-amber-100"
                                : "bg-orange-50 border-l-[3px] border-orange-500 text-stone-900 hover:bg-orange-100";

                              return (
                                <button
                                  key={`${ev.id}-${dateKey}`}
                                  type="button"
                                  onClick={() => handleScheduleClick(ev)}
                                  style={{
                                    top: `${topPx + 2}px`,
                                    height: `${heightPx}px`,
                                  }}
                                  title={`${ev.title} (${formatTimeWIB(ev.planned_start)} - ${formatTimeWIB(ev.planned_end)})`}
                                  className={`absolute inset-x-1 z-10 flex cursor-pointer flex-col items-start justify-start overflow-hidden rounded-md p-2 text-left shadow-2xs transition-colors ${blockClass}`}
                                >
                                  <span className="line-clamp-2 w-full text-xs font-semibold leading-tight text-stone-900">
                                    {ev.title}
                                  </span>
                                  <span
                                    className={`mt-0.5 text-[11px] font-medium ${
                                      isPending ? "text-amber-800" : "text-orange-800"
                                    }`}
                                  >
                                    {formatTimeWIB(ev.planned_start)} -{" "}
                                    {formatTimeWIB(ev.planned_end)}
                                  </span>
                                  {heightPx >= 76 && (
                                    <span className="mt-0.5 w-full truncate text-[10px] text-stone-600">
                                      {ev.client_location}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Compact Legend Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E0D8] bg-[#FAF8F6] px-4 py-2 text-xs text-[#57534E]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border-l-2 border-orange-500 bg-orange-50" />
                    Disetujui / Selesai
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border-l-2 border-amber-500 bg-amber-50" />
                    Menunggu persetujuan
                  </span>
                </div>
                <span className="text-[11px] text-[#78716C]">
                  Klik jadwal disetujui untuk menandai selesai
                </span>
              </div>
            </section>
          ) : (
            /* VIEW 2: Daftar Jadwal + Perlu Tindakan */
            <div className="space-y-4">
              {actionRequired.length > 0 && (
                <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-amber-900">
                    <AlertCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    <h2 className="text-sm font-bold">
                      Perlu Tindakan ({actionRequired.length})
                    </h2>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {actionRequired.map((item) => {
                      const meta = statusMeta(item.status);
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <StatusPill tone={meta.tone}>
                              {item.status === "rejected" ? "Ditolak Direktur" : "Draft"}
                            </StatusPill>
                            <span className="text-xs font-medium text-[#78716C]">
                              {item.category}
                            </span>
                          </div>

                          <h3 className="mt-2 text-sm font-semibold text-[#1C1917]">
                            {item.title}
                          </h3>
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#57534E]">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#78716C]" aria-hidden="true" />
                            {item.client_location}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#78716C]">
                            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {formatDateTimeWIB(item.planned_start)} -{" "}
                            {formatDateTimeWIB(item.planned_end)}
                          </p>

                          {item.rejection_note && (
                            <div className="mt-2.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                              <strong>Catatan Direktur:</strong> {item.rejection_note}
                            </div>
                          )}

                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6CCC2] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC]"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              Revisi Jadwal
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleQuickSubmit(item.id)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412]"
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

              <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-[#1C1917]">
                    Semua Jadwal Kerja ({filteredList.length})
                  </h2>

                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter status jadwal">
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
                          className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? "bg-[#C2410C] text-white"
                              : "border border-[#E7E0D8] bg-[#FAF8F6] text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {loading ? (
                  <p className="mt-4 text-sm text-[#78716C]">Memuat daftar jadwal...</p>
                ) : filteredList.length === 0 ? (
                  <div className="mt-4 rounded-lg border border-dashed border-[#D6CCC2] bg-[#FAF8F6] p-6 text-center text-sm text-[#78716C]">
                    Belum ada jadwal pada kategori status ini.
                  </div>
                ) : (
                  <div className="mt-3 divide-y divide-[#F1ECE6]">
                    {filteredList.map((item) => {
                      const meta = statusMeta(item.status);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                              <span className="text-xs font-medium text-[#78716C]">
                                {item.category}
                              </span>
                            </div>
                            <h3 className="mt-1 text-sm font-semibold text-[#1C1917]">
                              {item.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-[#57534E]">
                              {item.client_location} · {formatDateTimeWIB(item.planned_start)} -{" "}
                              {formatDateTimeWIB(item.planned_end)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {item.status === "approved" && (
                              <button
                                type="button"
                                onClick={() => openCompleteModal(item)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Tandai selesai
                              </button>
                            )}
                            {item.status === "completed" && (
                              <Link
                                to="/karyawan/laporan-kerja"
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6CCC2] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC]"
                              >
                                <FileText className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
                                Work Report
                              </Link>
                            )}
                            {(item.status === "draft" || item.status === "rejected") && (
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6CCC2] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC]"
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                Revisi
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
          )}
        </div>

        {/* Right Panel (w-full xl:w-80 shrink-0) */}
        <aside className="w-full shrink-0 space-y-4 xl:w-80">
          {/* 1. Mini Monthly Calendar (1-letter weekday headers S S R K J S M) */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#1C1917]">
                {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
              </h2>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label="Bulan sebelumnya"
                  onClick={() => shiftMiniMonth(-1)}
                  className="cursor-pointer rounded-md p-1 text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Bulan berikutnya"
                  onClick={() => shiftMiniMonth(1)}
                  className="cursor-pointer rounded-md p-1 text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-7 gap-y-1 text-center">
              {DAY_INITIAL.map((letter, i) => (
                <div
                  key={`${letter}-${i}`}
                  className="py-1 text-[11px] font-semibold text-[#78716C]"
                >
                  {letter}
                </div>
              ))}
              {miniGrid.map((cell) => {
                const isSelected = cell.key === selectedDateKey;
                const isToday = cell.key === todayKey;
                const hasEvent = eventDateSet.has(cell.key);
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => selectMiniDate(cell.key)}
                    className="flex h-8 cursor-pointer flex-col items-center justify-center"
                  >
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium transition-colors ${
                        isSelected
                          ? "bg-[#C2410C] font-bold text-white"
                          : isToday
                          ? "border border-[#EA580C] bg-orange-50 font-bold text-[#9A3412]"
                          : cell.inMonth
                          ? "text-[#1C1917] hover:bg-[#F5F1EC]"
                          : "text-[#A8A29E] hover:bg-[#FAF8F6]"
                      }`}
                    >
                      {cell.day}
                    </span>
                    <span
                      className={`mt-0.5 h-1 w-1 rounded-full ${
                        hasEvent ? "bg-[#EA580C]" : "bg-transparent"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Acara Hari Ini (Compact List: orange dot + title + time) */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#1C1917]">
                {selectedDateKey === todayKey ? "Acara hari ini" : "Agenda tanggal"}
              </h2>
              <span className="text-xs font-medium text-[#78716C]">
                {formatFullDateLabel(selectedDateKey)}
              </span>
            </div>

            {loading ? (
              <p className="mt-3 text-xs text-[#78716C]">Memuat agenda...</p>
            ) : selectedDateSchedules.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-[#E7E0D8] bg-[#FAF8F6] px-3 py-3 text-center text-xs text-[#78716C]">
                Tidak ada jadwal pada tanggal ini.
              </p>
            ) : (
              <ul className="mt-2.5 divide-y divide-[#F1ECE6]">
                {selectedDateSchedules.map((item) => {
                  const isPending = item.status === "pending";
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleScheduleClick(item)}
                        className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-2 text-left transition-colors hover:bg-[#FAF8F6]"
                      >
                        <span
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            isPending ? "bg-amber-500" : "bg-[#EA580C]"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#1C1917]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#78716C]">
                            {formatTimeWIB(item.planned_start)} -{" "}
                            {formatTimeWIB(item.planned_end)} WIB · {item.client_location}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 3. Rincian Waktu · Minggu Ini */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#1C1917]">
                Rincian waktu · Minggu ini
              </h2>
              <span className="text-xs font-bold text-[#C2410C]">
                {weeklyCategoryBreakdown.totalHours} jam
              </span>
            </div>

            {weeklyCategoryBreakdown.items.length === 0 ? (
              <p className="mt-3 text-xs text-[#78716C]">
                Belum ada jam kerja terjadwal pada minggu ini.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {weeklyCategoryBreakdown.items.map((row) => (
                  <div key={row.category}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1C1917]">
                        {row.category}
                      </span>
                      <span className="font-medium text-[#57534E]">
                        {row.hours} jam
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#F5F1EC]">
                      <div
                        className="h-full rounded-full bg-[#F97316]"
                        style={{ width: `${row.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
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
            <div className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#57534E]">
              <span className="font-semibold text-[#1C1917]">Jadwal rencana: </span>
              {formatDateTimeWIB(completingItem.planned_start)} -{" "}
              {formatDateTimeWIB(completingItem.planned_end)}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="cal-actual-start"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Waktu mulai aktual (WIB)
                </label>
                <input
                  id="cal-actual-start"
                  type="datetime-local"
                  required
                  value={actualStart}
                  onChange={(e) => setActualStart(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="cal-actual-end"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Waktu selesai aktual (WIB)
                </label>
                <input
                  id="cal-actual-end"
                  type="datetime-local"
                  required
                  value={actualEnd}
                  onChange={(e) => setActualEnd(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
            </div>

            {completeDiffInfo.overdueMs > 0 && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    Selesai melewati rencana ({formatOverdueDuration(completeDiffInfo.overdueMs)})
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
                  className="block text-xs font-semibold text-[#1C1917]"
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
                  className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E0D8] pt-4">
              <Link
                to="/karyawan/laporan-kerja"
                className="text-xs font-semibold text-[#C2410C] hover:underline"
              >
                Buka halaman Work Report
              </Link>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingItem(null)}
                  className="cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingComplete}
                  className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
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
            <div>
              <label htmlFor="edit-title" className="block text-xs font-semibold text-[#1C1917]">
                Nama Pekerjaan
              </label>
              <input
                id="edit-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-loc" className="block text-xs font-semibold text-[#1C1917]">
                  Klien / Lokasi
                </label>
                <input
                  id="edit-loc"
                  type="text"
                  required
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-cat" className="block text-xs font-semibold text-[#1C1917]">
                  Kategori
                </label>
                <input
                  id="edit-cat"
                  type="text"
                  required
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-start" className="block text-xs font-semibold text-[#1C1917]">
                  Mulai (WIB)
                </label>
                <input
                  id="edit-start"
                  type="datetime-local"
                  required
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-end" className="block text-xs font-semibold text-[#1C1917]">
                  Selesai (WIB)
                </label>
                <input
                  id="edit-end"
                  type="datetime-local"
                  required
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-desc" className="block text-xs font-semibold text-[#1C1917]">
                Deskripsi
              </label>
              <textarea
                id="edit-desc"
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E7E0D8] pt-3">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleUpdateAndResubmit(false)}
                className="cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC] disabled:opacity-50"
              >
                Simpan sebagai Draft
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412] disabled:opacity-50"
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
            <div className="space-y-1 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] p-3 text-xs text-[#57534E]">
              <p>
                <strong className="text-[#1C1917]">Waktu rencana:</strong>{" "}
                {formatDateTimeWIB(detailItem.planned_start)} -{" "}
                {formatDateTimeWIB(detailItem.planned_end)}
              </p>
              {detailItem.actual_start && detailItem.actual_end && (
                <p>
                  <strong className="text-[#1C1917]">Waktu aktual:</strong>{" "}
                  {formatDateTimeWIB(detailItem.actual_start)} -{" "}
                  {formatDateTimeWIB(detailItem.actual_end)}
                </p>
              )}
              {detailItem.description && (
                <p className="pt-1 text-[#1C1917]">{detailItem.description}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
              >
                Tutup
              </button>
              {detailItem.status === "completed" && (
                <Link
                  to="/karyawan/laporan-kerja"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412]"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Buka Work Report
                </Link>
              )}
            </div>
          </div>
        )}
      </AppModal>
    </div>
  );
}
