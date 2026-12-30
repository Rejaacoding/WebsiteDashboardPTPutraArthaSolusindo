import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  MapPin,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { AppModal } from "../../components/ui/AppModal";
import { ErrorAlert, LoadingCardSkeleton } from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import {
  formatDateTimeWIB,
  fromLocalDateTimeInputToWIB,
  toLocalDateTimeInput,
} from "../../lib/date";
import {
  CALENDAR_STATUS_LEGEND,
  getScheduleStatusStyle,
} from "../../lib/scheduleStatus";
import { useWibClock } from "../../lib/useWibClock";
import type { WorkScheduleItem } from "../../types/api";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const DAY_FULL = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const DAY_INITIAL = ["S", "S", "R", "K", "J", "S", "M"];
const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const HOURS = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
  18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5,
];
const HOUR_HEIGHT = 48;
const GRID_START_HOUR = 6;
const EDIT_CATEGORIES = [
  { value: "Instalasi", label: "Instalasi" },
  { value: "Perawatan", label: "Perawatan / Maintenance" },
  { value: "Survey", label: "Survey Lokasi" },
  { value: "Troubleshooting", label: "Troubleshooting" },
  { value: "Lainnya", label: "Lainnya" },
] as const;

type CalendarView = "week" | "month";

interface PositionedDayEvent {
  ev: WorkScheduleItem;
  topPx: number;
  heightPx: number;
  col: number;
  totalCols: number;
}

interface MemberItem {
  id: string;
  name: string;
  jabatan: string;
  avatar_url?: string | null;
}

interface DayBubbleState {
  dateKey: string;
  left: number;
  top: number;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function notifyDataUpdated() {
  window.dispatchEvent(new Event("pas:data-updated"));
}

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

function getWibMinutesOfDay(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return GRID_START_HOUR * 60;
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return wib.getUTCHours() * 60 + wib.getUTCMinutes();
}

function toGridOffsetMinutes(wibMinOfDay: number): number {
  const shifted = wibMinOfDay - GRID_START_HOUR * 60;
  return shifted >= 0 ? shifted : shifted + 24 * 60;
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
  return `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(utcDate.getUTCDate())}`;
}

function addDays(key: string, days: number): string {
  const dt = parseDateKey(key);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toDateKey(dt);
}

function getWeekDates(anchorKey: string): string[] {
  const dt = parseDateKey(anchorKey);
  const dow = dt.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + offset);
  const mondayKey = toDateKey(dt);
  return Array.from({ length: 7 }, (_, i) => addDays(mondayKey, i));
}

function formatWeekSpan(weekDates: string[]): string {
  const sDt = parseDateKey(weekDates[0]);
  const eDt = parseDateKey(weekDates[6]);
  if (sDt.getUTCMonth() === eDt.getUTCMonth() && sDt.getUTCFullYear() === eDt.getUTCFullYear()) {
    return `${sDt.getUTCDate()}-${eDt.getUTCDate()} ${MONTHS[eDt.getUTCMonth()]} ${eDt.getUTCFullYear()}`;
  }
  return `${sDt.getUTCDate()} ${MONTHS[sDt.getUTCMonth()].slice(0, 3)} - ${eDt.getUTCDate()} ${MONTHS[eDt.getUTCMonth()].slice(0, 3)} ${eDt.getUTCFullYear()}`;
}

function formatFullDateLabel(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  const dayIdx = dt.getUTCDay() === 0 ? 6 : dt.getUTCDay() - 1;
  return `${DAY_SHORT[dayIdx]}, ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}`;
}

function formatDayHeading(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  return `${DAY_FULL[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCFullYear()}`;
}

function getMonthGrid(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const dow = first.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  const start = new Date(Date.UTC(year, month, 1 + offset));
  const totalDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((Math.abs(offset) + totalDays) / 7) * 7;

  return Array.from({ length: totalCells }, (_, i) => {
    const dt = new Date(start.getTime());
    dt.setUTCDate(start.getUTCDate() + i);
    const d = dt.getUTCDay();
    return {
      key: toDateKey(dt),
      day: dt.getUTCDate(),
      inMonth: dt.getUTCMonth() === month,
      isWeekend: d === 0 || d === 6,
    };
  });
}

function scheduleOccursOnDate(item: WorkScheduleItem, dateKey: string): boolean {
  const sKey = getWibDateKey(item.planned_start);
  const eKey = getWibDateKey(item.planned_end) || sKey;
  if (!sKey) return false;
  return dateKey >= sKey && dateKey <= eKey;
}

function layoutDayEvents(events: WorkScheduleItem[]): PositionedDayEvent[] {
  const normalized = events
    .map((ev) => {
      const startOff = toGridOffsetMinutes(getWibMinutesOfDay(ev.planned_start));
      let endOff = toGridOffsetMinutes(getWibMinutesOfDay(ev.planned_end));
      if (endOff <= startOff) endOff = Math.min(24 * 60, startOff + 60);
      return { ev, startOff, endOff };
    })
    .sort((a, b) => a.startOff - b.startOff || b.endOff - a.endOff);

  const placed: Array<{ ev: WorkScheduleItem; startOff: number; endOff: number; col: number }> = [];
  const colEnds: number[] = [];

  for (const item of normalized) {
    let col = colEnds.findIndex((end) => end <= item.startOff);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(item.endOff);
    } else {
      colEnds[col] = item.endOff;
    }
    placed.push({ ...item, col });
  }

  return placed.map((item) => {
    const overlapping = placed.filter(
      (other) => other.startOff < item.endOff && item.startOff < other.endOff
    );
    const totalCols = Math.max(1, ...overlapping.map((o) => o.col + 1));
    const topPx = (item.startOff / 60) * HOUR_HEIGHT;
    const heightPx = Math.max(36, ((item.endOff - item.startOff) / 60) * HOUR_HEIGHT);
    return { ev: item.ev, topPx, heightPx, col: item.col, totalCols };
  });
}

function getScheduleMembers(schedule: WorkScheduleItem): MemberItem[] {
  const map = new Map<string, MemberItem>();
  const picId = schedule.creator?.id || schedule.created_by;
  if (picId) {
    map.set(picId, {
      id: picId,
      name: schedule.creator?.full_name || "PIC",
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

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function MemberAvatarStack({
  members,
  sizeClass = "!h-4 !w-4",
}: {
  members: MemberItem[];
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
        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full border border-white bg-ink/80 px-0.5 text-[8px] font-extrabold text-white">
          +{overflow}
        </span>
      )}
    </span>
  );
}

export function KalenderKaryawanPage() {
  const currentUser = useCurrentUser();
  const todayKey = useMemo(() => getTodayWibKey(), []);
  const wibClockLabel = useWibClock();

  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const weekStickyHeaderRef = useRef<HTMLDivElement | null>(null);
  const [weekStickyHeight, setWeekStickyHeight] = useState(52);

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<CalendarView>("month");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [weekAnchorKey, setWeekAnchorKey] = useState<string>(todayKey);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(() => {
    const dt = parseDateKey(todayKey);
    return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
  });

  // Bubble Popover Detail Harian (View Bulan)
  const [dayBubble, setDayBubble] = useState<DayBubbleState | null>(null);

  // Modal Detail Jadwal
  const [detailItem, setDetailItem] = useState<WorkScheduleItem | null>(null);

  // Modal Edit Jadwal + Pop-up Alasan Edit (maks 5 kata)
  const [editingItem, setEditingItem] = useState<WorkScheduleItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCategory, setEditCategory] = useState("Instalasi");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const [reasonModalOpen, setReasonModalOpen] = useState(false);
  const [editReason, setEditReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal Konfirmasi Soft Delete
  const [deletingItem, setDeletingItem] = useState<WorkScheduleItem | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [submittingDelete, setSubmittingDelete] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (deletingItem) setDeletingItem(null);
      else if (reasonModalOpen) setReasonModalOpen(false);
      else if (editingItem) setEditingItem(null);
      else if (detailItem) setDetailItem(null);
      else if (dayBubble) setDayBubble(null);
      else if (isFullscreen) setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deletingItem, reasonModalOpen, editingItem, detailItem, dayBubble, isFullscreen]);

  // Tutup bubble otomatis saat scroll di luar bubble agar tidak melayang tertinggal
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

  const loadSchedules = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg(null);
    }
    try {
      const res = await apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules");
      setSchedules(res.data || []);
    } catch (err) {
      if (!silent) {
        setErrorMsg(err instanceof Error ? err.message : "Gagal memuat daftar jadwal kerja.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  useEffect(() => {
    const onRealtime = () => { void loadSchedules(true); };
    window.addEventListener("pas:realtime-updated", onRealtime);
    return () => window.removeEventListener("pas:realtime-updated", onRealtime);
  }, [loadSchedules]);

  // Pekerjaan selesai (completed) TETAP tampil di kalender; hanya hilang jika soft delete.
  const calendarSchedules = useMemo(
    () =>
      schedules.filter(
        (s) =>
          s.is_deleted !== true &&
          ["pending", "approved", "completed"].includes(s.status)
      ),
    [schedules]
  );

  const weekDates = useMemo(() => getWeekDates(weekAnchorKey), [weekAnchorKey]);
  const miniGrid = useMemo(() => getMonthGrid(miniMonth.year, miniMonth.month), [miniMonth]);
  const monthRowCount = Math.max(5, Math.ceil(miniGrid.length / 7));

  const schedulesByDateKey = useMemo(() => {
    const map = new Map<string, WorkScheduleItem[]>();
    for (const cell of miniGrid) map.set(cell.key, []);
    for (const s of calendarSchedules) {
      for (const cell of miniGrid) {
        if (scheduleOccursOnDate(s, cell.key)) {
          map.get(cell.key)?.push(s);
        }
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(a.planned_start).getTime() - new Date(b.planned_start).getTime());
    }
    return map;
  }, [calendarSchedules, miniGrid]);

  const eventDateStatus = useMemo(() => {
    const map = new Map<string, "completed" | "approved" | "pending">();
    for (const s of calendarSchedules) {
      const sKey = getWibDateKey(s.planned_start);
      const eKey = getWibDateKey(s.planned_end) || sKey;
      if (!sKey) continue;
      const kind =
        s.status === "completed" ? "completed" : s.status === "approved" ? "approved" : "pending";
      let cursor = sKey;
      let guard = 0;
      while (cursor <= eKey && guard < 31) {
        if (!map.has(cursor) || kind === "approved") {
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
      calendarSchedules
        .filter((s) => scheduleOccursOnDate(s, selectedDateKey))
        .sort((a, b) => new Date(a.planned_start).getTime() - new Date(b.planned_start).getTime()),
    [calendarSchedules, selectedDateKey]
  );

  const weeklyBreakdown = useMemo(() => {
    const weekStart = weekDates[0];
    const weekEnd = weekDates[6];
    const totals = new Map<string, number>();
    let grandTotalHours = 0;

    for (const item of calendarSchedules) {
      const sKey = getWibDateKey(item.planned_start);
      const eKey = getWibDateKey(item.planned_end) || sKey;
      if (eKey < weekStart || sKey > weekEnd) continue;
      const startMs = new Date(item.planned_start).getTime();
      const endMs = new Date(item.planned_end).getTime();
      const hours = Math.max(0.5, (endMs - startMs) / 3_600_000);
      const label = getScheduleStatusStyle(item.status).shortLabel;
      totals.set(label, (totals.get(label) || 0) + hours);
      grandTotalHours += hours;
    }

    const items = Array.from(totals.entries()).map(([label, hours]) => ({
      label,
      hours: Math.round(hours * 10) / 10,
      percent: grandTotalHours > 0 ? Math.round((hours / grandTotalHours) * 100) : 0,
    }));

    return { items, totalHours: Math.round(grandTotalHours * 10) / 10 };
  }, [calendarSchedules, weekDates]);

  // Hitung multi-day lanes & single-day blocks untuk view Minggu
  const weekData = useMemo(() => {
    const weekStartKey = weekDates[0];
    const weekEndKey = weekDates[6];
    const rawMultiDay = calendarSchedules
      .map((ev) => {
        const sKey = getWibDateKey(ev.planned_start);
        const eKey = getWibDateKey(ev.planned_end) || sKey;
        if (!sKey || eKey <= sKey) return null;
        if (eKey < weekStartKey || sKey > weekEndKey) return null;
        const clampedStart = sKey < weekStartKey ? weekStartKey : sKey;
        const clampedEnd = eKey > weekEndKey ? weekEndKey : eKey;
        const startIdx = weekDates.indexOf(clampedStart);
        const endIdx = weekDates.indexOf(clampedEnd);
        if (startIdx < 0 || endIdx < 0) return null;
        return { ev, startIdx, endIdx, spanCols: endIdx - startIdx + 1 };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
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
      if (!placed) multiDayLanes.push([item]);
    }

    const singleDayBlocks = weekDates.flatMap((dateKey, dayIdx) => {
      const dayEvents = calendarSchedules.filter((s) => {
        const sKey = getWibDateKey(s.planned_start);
        const eKey = getWibDateKey(s.planned_end) || sKey;
        return sKey === dateKey && eKey === dateKey;
      });
      return layoutDayEvents(dayEvents).map((pos) => ({ ...pos, dayIdx, dateKey }));
    });

    return { multiDayLanes, singleDayBlocks };
  }, [calendarSchedules, weekDates]);

  // Ukur tinggi sticky header minggu + jalur Lanjut Hari agar label jadwal 1 hari selalu menempel tepat di bawahnya
  useEffect(() => {
    if (activeView !== "week") return;
    const el = weekStickyHeaderRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setWeekStickyHeight(h);
    };
    updateHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeView, weekData.multiDayLanes.length, sidebarOpen, isFullscreen]);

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

  function handlePrevPeriod() {
    setDayBubble(null);
    if (activeView === "month") {
      setMiniMonth((prev) => {
        const d = new Date(Date.UTC(prev.year, prev.month - 1, 1));
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
      });
    } else {
      const nextAnchor = addDays(weekAnchorKey, -7);
      setWeekAnchorKey(nextAnchor);
      setSelectedDateKey(nextAnchor);
      const dt = parseDateKey(nextAnchor);
      setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
    }
  }

  function handleNextPeriod() {
    setDayBubble(null);
    if (activeView === "month") {
      setMiniMonth((prev) => {
        const d = new Date(Date.UTC(prev.year, prev.month + 1, 1));
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
      });
    } else {
      const nextAnchor = addDays(weekAnchorKey, 7);
      setWeekAnchorKey(nextAnchor);
      setSelectedDateKey(nextAnchor);
      const dt = parseDateKey(nextAnchor);
      setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
    }
  }

  function shiftMiniMonth(delta: number) {
    setDayBubble(null);
    setMiniMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }

  function selectMiniDate(dateKey: string) {
    setDayBubble(null);
    setSelectedDateKey(dateKey);
    setWeekAnchorKey(dateKey);
    const dt = parseDateKey(dateKey);
    setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
  }

  function openEditFromDetail(item: WorkScheduleItem) {
    setDetailItem(null);
    setEditingItem(item);
    setEditTitle(item.title);
    setEditLocation(item.client_location);
    setEditCategory(item.category || "Instalasi");
    setEditStart(toLocalDateTimeInput(item.planned_start));
    setEditEnd(toLocalDateTimeInput(item.planned_end));
    setEditDesc(item.description || "");
    setEditError(null);
    setEditReason("");
    setReasonError(null);
  }

  function handleEditFormContinue(e: FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    if (!editTitle.trim() || !editLocation.trim()) {
      setEditError("Nama pekerjaan dan klien/lokasi wajib diisi.");
      return;
    }
    if (!editDesc.trim() || editDesc.trim().length < 5) {
      setEditError("Deskripsi pekerjaan wajib diisi minimal 5 karakter.");
      return;
    }
    if (!editStart || !editEnd) {
      setEditError("Waktu mulai dan rencana selesai wajib diisi.");
      return;
    }
    const startIso = fromLocalDateTimeInputToWIB(editStart);
    const endIso = fromLocalDateTimeInputToWIB(editEnd);
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setEditError("Waktu rencana selesai harus lebih akhir dari waktu mulai.");
      return;
    }

    setEditError(null);
    setReasonError(null);
    setReasonModalOpen(true);
  }

  async function handleConfirmEditWithReason(e: FormEvent) {
    e.preventDefault();
    if (!editingItem) return;

    const trimmedReason = editReason.trim();
    const words = countWords(trimmedReason);
    if (!trimmedReason) {
      setReasonError("Alasan perubahan jadwal wajib diisi (maksimal 5 kata).");
      return;
    }
    if (words > 5) {
      setReasonError(`Alasan maksimal 5 kata (saat ini ${words} kata).`);
      return;
    }

    setSavingEdit(true);
    setReasonError(null);
    try {
      const plannedStart = fromLocalDateTimeInputToWIB(editStart);
      const plannedEnd = fromLocalDateTimeInputToWIB(editEnd);
      await apiRequest(`/api/schedules/${editingItem.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle.trim(),
          client_location: editLocation.trim(),
          category: editCategory,
          planned_start: plannedStart,
          planned_end: plannedEnd,
          description: editDesc.trim(),
          participant_ids: editingItem.participant_ids || [],
          submit_now: true,
          edit_reason: trimmedReason,
        }),
      });
      const wasApproved = editingItem.status === "approved";
      setReasonModalOpen(false);
      setEditingItem(null);
      setFeedbackMsg(
        wasApproved
          ? "Jadwal berhasil diperbarui dan dikirim ulang untuk persetujuan Direktur."
          : "Jadwal kerja berhasil diperbarui."
      );
      notifyDataUpdated();
      await loadSchedules();
    } catch (err) {
      setReasonError(err instanceof Error ? err.message : "Gagal menyimpan perubahan jadwal.");
    } finally {
      setSavingEdit(false);
    }
  }

  function openDeleteFromDetail(item: WorkScheduleItem) {
    setDetailItem(null);
    setDeletingItem(item);
    setDeleteReason("");
    setDeleteError(null);
  }

  async function handleConfirmDelete(e: FormEvent) {
    e.preventDefault();
    if (!deletingItem) return;
    const trimmed = deleteReason.trim();
    if (trimmed && countWords(trimmed) > 5) {
      setDeleteError("Alasan penghapusan maksimal 5 kata.");
      return;
    }

    setSubmittingDelete(true);
    setDeleteError(null);
    try {
      await apiRequest(`/api/schedules/${deletingItem.id}`, {
        method: "DELETE",
        body: JSON.stringify({ delete_reason: trimmed || undefined }),
      });
      setDeletingItem(null);
      setFeedbackMsg("Jadwal kerja berhasil dihapus dari kalender.");
      notifyDataUpdated();
      await loadSchedules();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Gagal menghapus jadwal kerja.");
    } finally {
      setSubmittingDelete(false);
    }
  }

  const bubbleSchedules = useMemo(
    () => (dayBubble ? schedulesByDateKey.get(dayBubble.dateKey) || [] : []),
    [dayBubble, schedulesByDateKey]
  );

  const detailMembers = useMemo(
    () => (detailItem ? getScheduleMembers(detailItem) : []),
    [detailItem]
  );

  const isDetailPic = Boolean(detailItem && detailItem.created_by === currentUser.id);
  const canEditOrDeleteDetail = Boolean(
    detailItem && isDetailPic && detailItem.status !== "completed"
  );
  const canOpenWorkReport = Boolean(
    detailItem && (detailItem.status === "approved" || detailItem.status === "completed")
  );
  const canOpenClaim = Boolean(
    detailItem && isDetailPic && detailItem.status === "completed"
  );

  const periodTitle =
    activeView === "month"
      ? `${MONTHS[miniMonth.month]} ${miniMonth.year}`
      : formatWeekSpan(weekDates);

  const editReasonWords = countWords(editReason);
  const maxVisibleMonthEvents = isFullscreen ? 3 : 2;

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex h-screen w-screen flex-col bg-card"
          : "space-y-3"
      }
    >
      {/* Header Ringkas (disembunyikan saat Full Screen) */}
      {!isFullscreen && (
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-ink">Kalender Kerja</h1>
            <p className="text-[11px] font-medium text-muted">{wibClockLabel}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/karyawan/laporan-kerja"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-soft"
            >
              <FileText className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
              Isi Work Report
            </Link>
            <Link
              to="/karyawan/ajukan-jadwal"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-pr px-3.5 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Ajukan jadwal
            </Link>
          </div>
        </header>
      )}

      {!isFullscreen && errorMsg && (
        <ErrorAlert message={errorMsg} onRetry={() => void loadSchedules()} />
      )}

      {!isFullscreen && feedbackMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[12px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {feedbackMsg}
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="cursor-pointer text-[11px] underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Surface Utama Kalender */}
      <div
        className={
          isFullscreen
            ? "flex min-h-0 flex-1 flex-col bg-card"
            : "flex flex-col overflow-hidden rounded-[16px] border border-line bg-card shadow-xs"
        }
        style={!isFullscreen ? { height: "calc(100vh - 156px)", minHeight: "530px" } : undefined}
      >
        {/* Topbar 1 Baris */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-card px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {!isFullscreen && (
              <button
                type="button"
                onClick={() => {
                  setDayBubble(null);
                  setSidebarOpen((p) => !p);
                }}
                aria-label={sidebarOpen ? "Tutup panel kalender kiri" : "Buka panel kalender kiri"}
                aria-expanded={sidebarOpen}
                title={sidebarOpen ? "Tutup panel kiri agar kalender lebih lega" : "Tampilkan panel kiri"}
                className="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-ctrl-border bg-field text-ink transition-colors hover:bg-soft xl:inline-flex"
              >
                {sidebarOpen ? (
                  <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={activeView === "month" ? "Bulan sebelumnya" : "Minggu sebelumnya"}
                onClick={handlePrevPeriod}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <h2 className="px-1 text-sm font-extrabold tracking-tight text-ink sm:text-base">
                {periodTitle}
              </h2>
              <button
                type="button"
                aria-label={activeView === "month" ? "Bulan berikutnya" : "Minggu berikutnya"}
                onClick={handleNextPeriod}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-ctrl-border bg-card text-ink transition-colors hover:bg-soft"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="hidden items-center gap-2.5 border-l border-line pl-2.5 text-[11px] font-semibold lg:flex">
              {CALENDAR_STATUS_LEGEND.map((item) => (
                <span key={item.key} className="inline-flex items-center gap-1 text-ink">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.dotColor }}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Tampilan kalender kerja"
            className="inline-flex rounded-[9px] border border-line bg-field p-0.5"
          >
            {(
              [
                { key: "week", label: "Minggu" },
                { key: "month", label: "Bulan" },
              ] as const
            ).map((v) => (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={activeView === v.key}
                onClick={() => {
                  setDayBubble(null);
                  setActiveView(v.key);
                }}
                className={`min-h-[30px] cursor-pointer rounded-[7px] px-3 text-xs font-bold transition-colors ${
                  activeView === v.key ? "bg-pr text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {isFullscreen && (
              <>
                <Link
                  to="/karyawan/laporan-kerja"
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ctrl-border bg-card px-2.5 text-xs font-bold text-ink hover:bg-soft"
                >
                  <FileText className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                  <span className="hidden sm:inline">Work Report</span>
                </Link>
                <Link
                  to="/karyawan/ajukan-jadwal"
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-pr px-2.5 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Ajukan</span>
                </Link>
              </>
            )}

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
                <>
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Layar Penuh</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Legend ringkas di layar < lg */}
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-field/60 px-3 py-1.5 text-[11px] font-semibold lg:hidden">
          {CALENDAR_STATUS_LEGEND.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1 text-ink">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: item.dotColor }}
                aria-hidden="true"
              />
              {item.label}
            </span>
          ))}
        </div>

        {/* Body: Animated Collapsible Left Sidebar + Kalender Utama */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {!isFullscreen && (
            <aside
              aria-hidden={!sidebarOpen}
              className={`hidden shrink-0 overflow-x-hidden overflow-y-auto bg-field/40 transition-[width,opacity,padding] duration-200 ease-out motion-reduce:transition-none xl:flex xl:flex-col ${
                sidebarOpen
                  ? "w-[252px] border-r border-line p-3 opacity-100"
                  : "pointer-events-none w-0 border-r-0 p-0 opacity-0"
              }`}
            >
              <div className="flex w-[227px] flex-col gap-3">
                {/* Kalender Kecil */}
                <section className="rounded-[12px] border border-line bg-card p-3">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="text-xs font-extrabold text-ink">
                      {MONTHS[miniMonth.month]} {miniMonth.year}
                    </h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        tabIndex={sidebarOpen ? 0 : -1}
                        aria-label="Bulan kalender kecil sebelumnya"
                        onClick={() => shiftMiniMonth(-1)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[7px] border border-ctrl-border bg-card text-ink hover:bg-soft"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        tabIndex={sidebarOpen ? 0 : -1}
                        aria-label="Bulan kalender kecil berikutnya"
                        onClick={() => shiftMiniMonth(1)}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[7px] border border-ctrl-border bg-card text-ink hover:bg-soft"
                      >
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 grid grid-cols-7 gap-0.5 text-center">
                    {DAY_INITIAL.map((letter, idx) => (
                      <div key={`${letter}-${idx}`} className="py-0.5 text-[10px] font-bold text-muted">
                        {letter}
                      </div>
                    ))}
                    {miniGrid.map((cell) => {
                      const isSelected = cell.key === selectedDateKey;
                      const isToday = cell.key === todayKey;
                      const dotStatus = eventDateStatus.get(cell.key);
                      const dotColor = dotStatus
                        ? getScheduleStatusStyle(dotStatus).dotColor
                        : "transparent";

                      return (
                        <button
                          key={cell.key}
                          type="button"
                          tabIndex={sidebarOpen ? 0 : -1}
                          onClick={() => selectMiniDate(cell.key)}
                          aria-label={`Pilih tanggal ${formatFullDateLabel(cell.key)}`}
                          className={`flex h-7 cursor-pointer flex-col items-center justify-center rounded-full text-[11px] transition-colors ${
                            isSelected
                              ? "bg-pr font-extrabold text-ink"
                              : isToday
                                ? "border border-pr bg-soft font-extrabold text-ink"
                                : !cell.inMonth
                                  ? "text-out-month hover:bg-field"
                                  : "font-semibold text-ink hover:bg-soft"
                          }`}
                        >
                          <span className="leading-none">{cell.day}</span>
                          <span
                            aria-hidden="true"
                            className="mt-0.5 h-1 w-1 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Acara Hari Ini / Tanggal Dipilih */}
                <section className="rounded-[12px] border border-line bg-card p-3">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="text-xs font-extrabold text-ink">
                      {selectedDateKey === todayKey ? "Acara hari ini" : "Agenda tanggal"}
                    </h3>
                    <span className="text-[10px] font-semibold text-muted">
                      {formatFullDateLabel(selectedDateKey)}
                    </span>
                  </div>
                  {selectedDateSchedules.length === 0 ? (
                    <p className="mt-2 text-[11px] text-muted">Tidak ada jadwal pada tanggal ini.</p>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {selectedDateSchedules.map((sch) => {
                        const style = getScheduleStatusStyle(sch.status);
                        return (
                          <button
                            key={`side-${sch.id}`}
                            type="button"
                            tabIndex={sidebarOpen ? 0 : -1}
                            onClick={() => setDetailItem(sch)}
                            style={{ borderLeftColor: style.dotColor }}
                            className="w-full cursor-pointer rounded-[8px] border border-line border-l-[3px] bg-field px-2 py-1.5 text-left transition-colors hover:bg-soft/60"
                          >
                            <p className="break-words text-[11px] font-extrabold text-ink">{sch.title}</p>
                            <p className="mt-0.5 text-[10px] text-muted">
                              {formatTimeWIB(sch.planned_start)}-{formatTimeWIB(sch.planned_end)} WIB · {style.shortLabel}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Rincian Waktu Minggu Ini */}
                <section className="rounded-[12px] border border-line bg-card p-3">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="text-xs font-extrabold text-ink">Rincian waktu minggu ini</h3>
                    <span className="text-[11px] font-extrabold text-pr-text">
                      {weeklyBreakdown.totalHours} jam
                    </span>
                  </div>
                  {weeklyBreakdown.items.length === 0 ? (
                    <p className="mt-2 text-[11px] text-muted">Belum ada jadwal di minggu ini.</p>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {weeklyBreakdown.items.map((row) => (
                        <div key={row.label} className="text-[11px]">
                          <div className="flex justify-between font-semibold text-ink">
                            <span>{row.label}</span>
                            <span className="text-muted">{row.hours} jam</span>
                          </div>
                          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-soft">
                            <div
                              className="h-full rounded-full bg-pr"
                              style={{ width: `${Math.min(100, row.percent)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </aside>
          )}

          {/* Area Kalender Utama (Minggu / Bulan) */}
          <div className="min-h-0 min-w-0 flex-1 overflow-auto">
            {loading ? (
              <div className="p-4">
                <LoadingCardSkeleton rows={5} label="Memuat kalender kerja..." />
              </div>
            ) : activeView === "month" ? (
              /* ===== VIEW BULAN (STICKY HEADER HARI + AVATAR + BUBBLE POPOVER) ===== */
              <div className="flex min-h-full min-w-[700px] flex-col">
                <div className="sticky top-0 z-20 grid shrink-0 grid-cols-7 border-b border-line bg-field">
                  {DAY_SHORT.map((d, idx) => (
                    <div
                      key={d}
                      className={`border-r border-line px-2 py-1.5 text-right text-[11px] font-bold uppercase tracking-wider last:border-r-0 ${
                        idx >= 5 ? "text-pr-text" : "text-muted"
                      }`}
                    >
                      {d}
                    </div>
                  ))}
                </div>

                <div
                  className="grid flex-1 grid-cols-7"
                  style={{ gridTemplateRows: `repeat(${monthRowCount}, minmax(94px, 1fr))` }}
                >
                  {miniGrid.map((cell) => {
                    const dayEvents = schedulesByDateKey.get(cell.key) || [];
                    const shown = dayEvents.slice(0, maxVisibleMonthEvents);
                    const hiddenCount = dayEvents.length - shown.length;
                    const isToday = cell.key === todayKey;
                    const isSelectedDay = dayBubble?.dateKey === cell.key;

                    return (
                      <div
                        key={cell.key}
                        onClick={(e) => {
                          setSelectedDateKey(cell.key);
                          if (dayEvents.length > 0) openDayBubble(cell.key, e);
                          else setDayBubble(null);
                        }}
                        className={`flex flex-col border-b border-r border-line p-1.5 transition-colors last:border-r-0 ${
                          dayEvents.length > 0 ? "cursor-pointer" : ""
                        } ${
                          isSelectedDay
                            ? "bg-pr/15 ring-1 ring-inset ring-pr"
                            : !cell.inMonth
                              ? "bg-field text-out-month"
                              : "bg-card hover:bg-soft/25"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          {dayEvents.length > 0 ? (
                            <span className="text-[10px] font-bold text-muted">
                              {dayEvents.length}
                            </span>
                          ) : (
                            <span />
                          )}
                          <span
                            className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1 text-[11px] font-extrabold ${
                              isToday
                                ? "bg-pr text-ink"
                                : cell.inMonth
                                  ? "text-ink"
                                  : "text-out-month"
                            }`}
                          >
                            {cell.day}
                          </span>
                        </div>

                        <div className="flex-1 space-y-1">
                          {shown.map((ev) => {
                            const style = getScheduleStatusStyle(ev.status);
                            const members = getScheduleMembers(ev);
                            return (
                              <button
                                key={`${cell.key}-${ev.id}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDateKey(cell.key);
                                  openDayBubble(cell.key, e);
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
                                    {ev.title}
                                  </p>
                                  <p className="mt-0.5 text-[9.5px] font-semibold leading-tight opacity-85">
                                    {formatTimeWIB(ev.planned_start)}-{formatTimeWIB(ev.planned_end)} WIB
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
                                setSelectedDateKey(cell.key);
                                openDayBubble(cell.key, e);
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
            ) : (
              /* ===== VIEW MINGGU (STICKY HEADER HARI + JALUR LANJUT HARI + STICKY LABEL JADWAL 1 HARI) ===== */
              <div className="min-w-[720px]">
                <div
                  ref={weekStickyHeaderRef}
                  className="sticky top-0 z-30 border-b border-line bg-card shadow-xs"
                >
                  <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))] bg-field">
                    <div className="flex items-center justify-center border-r border-line py-2 text-[10px] font-bold text-muted">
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
                          className={`cursor-pointer border-r border-line py-1.5 text-center transition-colors last:border-r-0 ${
                            isToday
                              ? "bg-pr text-ink"
                              : isSelected
                                ? "bg-soft text-ink"
                                : "text-ink hover:bg-soft/60"
                          }`}
                        >
                          <span className="block text-[10px] font-bold uppercase">
                            {DAY_SHORT[idx]}
                          </span>
                          <span className="block text-xs font-extrabold">{dt.getUTCDate()}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Jalur Lanjut Hari */}
                  {weekData.multiDayLanes.length > 0 && (
                    <div className="grid grid-cols-[52px_minmax(0,1fr)] items-center border-t border-line bg-field/60 py-1.5">
                      <div className="px-1 text-center text-[9.5px] font-bold leading-tight text-muted">
                        Lanjut hari
                      </div>
                      <div className="space-y-1 pr-1">
                        {weekData.multiDayLanes.map((lane, laneIdx) => (
                          <div key={`lane-${laneIdx}`} className="grid grid-cols-7 gap-1">
                            {lane.map((item) => {
                              const style = getScheduleStatusStyle(item.ev.status);
                              return (
                                <button
                                  key={item.ev.id}
                                  type="button"
                                  onClick={() => setDetailItem(item.ev)}
                                  style={{
                                    gridColumn: `${item.startIdx + 1} / span ${item.spanCols}`,
                                    backgroundColor: style.bgColor,
                                    borderLeftColor: style.dotColor,
                                    color: style.textColor,
                                  }}
                                  className="cursor-pointer rounded-[6px] border-l-[3px] px-2 py-1 text-left transition hover:brightness-95"
                                >
                                  <span className="block break-words text-[11px] font-extrabold leading-tight">
                                    {item.ev.title}
                                  </span>
                                  <span className="block text-[9.5px] font-semibold opacity-85">
                                    {formatTimeWIB(item.ev.planned_start)}-{formatTimeWIB(item.ev.planned_end)} WIB · {style.shortLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Grid 24 Jam */}
                <div className="relative grid grid-cols-[52px_repeat(7,minmax(0,1fr))]">
                  {/* Kolom Jam */}
                  <div className="border-r border-line bg-field/30">
                    {HOURS.map((h) => (
                      <div
                        key={h}
                        style={{ height: `${HOUR_HEIGHT}px` }}
                        className="border-b border-line/60 pr-1.5 pt-1 text-right text-[10px] font-semibold text-muted"
                      >
                        {pad2(h)}:00
                      </div>
                    ))}
                  </div>

                  {/* 7 Kolom Hari */}
                  {weekDates.map((dateKey, dayIdx) => {
                    const blocks = weekData.singleDayBlocks.filter((b) => b.dayIdx === dayIdx);
                    const isToday = dateKey === todayKey;
                    return (
                      <div
                        key={`col-${dateKey}`}
                        className={`relative border-r border-line last:border-r-0 ${
                          isToday ? "bg-pr/5" : ""
                        }`}
                        style={{ height: `${HOURS.length * HOUR_HEIGHT}px` }}
                      >
                        {HOURS.map((h) => (
                          <div
                            key={`${dateKey}-${h}`}
                            style={{ height: `${HOUR_HEIGHT}px` }}
                            className="border-b border-line/50"
                          />
                        ))}

                        {blocks.map((block) => {
                          const style = getScheduleStatusStyle(block.ev.status);
                          const widthPct = 100 / block.totalCols;
                          const leftPct = block.col * widthPct;
                          return (
                            <button
                              key={block.ev.id}
                              type="button"
                              onClick={() => setDetailItem(block.ev)}
                              style={{
                                top: `${block.topPx + 2}px`,
                                height: `${block.heightPx - 4}px`,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                backgroundColor: style.bgColor,
                                borderLeftColor: style.dotColor,
                                color: style.textColor,
                              }}
                              className="absolute z-10 flex cursor-pointer flex-col items-start justify-start overflow-clip rounded-[7px] border-l-[3px] px-1.5 py-1 text-left transition hover:z-20 hover:brightness-95"
                            >
                              {/* Label sticky agar tetap terlihat saat jadwal 1 hari yang panjang di-scroll ke bawah */}
                              <div
                                className="sticky w-full"
                                style={{ top: `${weekStickyHeight + 4}px` }}
                              >
                                <p className="break-words text-[10.5px] font-extrabold leading-tight">
                                  {block.ev.title}
                                </p>
                                <p className="mt-0.5 text-[9.5px] font-semibold opacity-85">
                                  {formatTimeWIB(block.ev.planned_start)}-{formatTimeWIB(block.ev.planned_end)} WIB
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bubble Popover Detail Harian (View Bulan: Normal & Full Screen) */}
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
                  {bubbleSchedules.length} jadwal · klik jadwal untuk detail & aksi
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
                      setDetailItem(sch);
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

      {/* Modal Detail Jadwal (Daftar Rekan Kerja + Tombol: Tutup, Work Report / Klaim, Edit, Hapus) */}
      <AppModal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.title || "Detail Jadwal"}
        subtitle={detailItem ? `${detailItem.category} · ${detailItem.client_location}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {detailItem && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <StatusPill tone={getScheduleStatusStyle(detailItem.status).pillTone}>
                {getScheduleStatusStyle(detailItem.status).label}
              </StatusPill>
              {!isDetailPic && (
                <span className="text-[11px] font-semibold text-muted">
                  Akses lihat (Rekan kerja)
                </span>
              )}
            </div>

            <div className="space-y-2 rounded-[14px] border border-line bg-field p-3.5 text-xs text-muted">
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-pr-text" aria-hidden="true" />
                <span className="font-bold text-ink">{detailItem.client_location}</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="font-medium text-ink">
                  {formatDateTimeWIB(detailItem.planned_start)} sampai{" "}
                  {formatDateTimeWIB(detailItem.planned_end)}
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

            {detailItem.description && (
              <div className="rounded-[14px] border border-line bg-field p-3.5 text-xs text-ink">
                <p className="mb-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  Deskripsi pekerjaan
                </p>
                <p className="whitespace-pre-wrap">{detailItem.description}</p>
              </div>
            )}

            {detailItem.edit_reason && (
              <div className="rounded-[12px] border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <span className="font-extrabold">Alasan edit terakhir: </span>
                <span>{detailItem.edit_reason}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="min-h-[40px] cursor-pointer rounded-[10px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Tutup
              </button>

              {canOpenWorkReport && (
                <Link
                  to="/karyawan/laporan-kerja"
                  state={{ completedScheduleId: detailItem.id }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-field px-3.5 py-2 text-xs font-bold text-ink hover:bg-soft"
                >
                  <FileText className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                  Work Report
                </Link>
              )}

              {canOpenClaim && (
                <Link
                  to="/karyawan/ajukan-klaim"
                  state={{ prefillScheduleId: detailItem.id }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-pr px-3.5 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  Klaim
                </Link>
              )}

              {canEditOrDeleteDetail && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditFromDetail(detailItem)}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-pr px-3.5 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => openDeleteFromDetail(detailItem)}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Hapus
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </AppModal>

      {/* Modal Form Edit Jadwal */}
      <AppModal
        open={Boolean(editingItem) && !reasonModalOpen}
        onClose={() => setEditingItem(null)}
        title="Edit Pengajuan Jadwal"
        subtitle={editingItem ? `${editingItem.category} · ${editingItem.client_location}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {editingItem && (
          <form onSubmit={handleEditFormContinue} className="space-y-3">
            {editError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] bg-err px-3 py-2 text-xs font-semibold text-nt"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label htmlFor="emp-edit-title" className="block text-xs font-bold text-ink">
                Nama Pekerjaan
              </label>
              <input
                id="emp-edit-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="emp-edit-loc" className="block text-xs font-bold text-ink">
                  Klien / Lokasi
                </label>
                <input
                  id="emp-edit-loc"
                  type="text"
                  required
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="emp-edit-cat" className="block text-xs font-bold text-ink">
                  Kategori
                </label>
                <select
                  id="emp-edit-cat"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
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
                <label htmlFor="emp-edit-start" className="block text-xs font-bold text-ink">
                  Mulai (WIB)
                </label>
                <input
                  id="emp-edit-start"
                  type="datetime-local"
                  required
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="emp-edit-end" className="block text-xs font-bold text-ink">
                  Rencana Selesai (WIB)
                </label>
                <input
                  id="emp-edit-end"
                  type="datetime-local"
                  required
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="emp-edit-desc" className="block text-xs font-bold text-ink">
                Deskripsi Pekerjaan
              </label>
              <textarea
                id="emp-edit-desc"
                rows={2}
                required
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="min-h-[40px] cursor-pointer rounded-[10px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] cursor-pointer rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
              >
                Lanjut Isi Alasan Edit
              </button>
            </div>
          </form>
        )}
      </AppModal>

      {/* Pop-up Alasan Edit Jadwal (Maksimal 5 Kata) */}
      <AppModal
        open={reasonModalOpen}
        onClose={() => setReasonModalOpen(false)}
        title="Alasan Perubahan Jadwal"
        subtitle="Ringkas maksimal 5 kata agar terbaca jelas di Laporan Tim Direktur"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmEditWithReason(e)} className="space-y-3">
          {reasonError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] bg-err px-3 py-2 text-xs font-semibold text-nt"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{reasonError}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="emp-edit-reason" className="text-xs font-bold text-ink">
                Alasan edit
              </label>
              <span
                className={`text-[11px] font-bold ${
                  editReasonWords > 5 ? "text-red-600" : "text-muted"
                }`}
              >
                {editReasonWords}/5 kata
              </span>
            </div>
            <input
              id="emp-edit-reason"
              type="text"
              required
              autoFocus
              placeholder="Contoh: Klien minta geser besok"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
            />
            {editingItem?.status === "approved" && (
              <p className="mt-1.5 text-[11px] text-muted">
                Karena jadwal ini sudah disetujui, status akan kembali ke Menunggu persetujuan Direktur.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => setReasonModalOpen(false)}
              className="min-h-[40px] cursor-pointer rounded-[10px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={savingEdit || editReasonWords === 0 || editReasonWords > 5}
              className="min-h-[40px] cursor-pointer rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover disabled:opacity-50"
            >
              {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
            </button>
          </div>
        </form>
      </AppModal>

      {/* Pop-up Konfirmasi Soft Delete Jadwal */}
      <AppModal
        open={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        title="Yakin ingin menghapus jadwal ini?"
        subtitle={deletingItem ? deletingItem.title : undefined}
        maxWidthClass="max-w-md"
      >
        {deletingItem && (
          <form onSubmit={(e) => void handleConfirmDelete(e)} className="space-y-3">
            {deleteError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] bg-err px-3 py-2 text-xs font-semibold text-nt"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{deleteError}</span>
              </div>
            )}

            <p className="text-xs text-muted">
              Jadwal akan dihapus dari kalender Anda, rekan kerja, dan kalender Direktur (soft delete).
            </p>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="emp-delete-reason" className="text-xs font-bold text-ink">
                  Alasan hapus (opsional)
                </label>
                <span
                  className={`text-[11px] font-bold ${
                    countWords(deleteReason) > 5 ? "text-red-600" : "text-muted"
                  }`}
                >
                  {countWords(deleteReason)}/5 kata
                </span>
              </div>
              <input
                id="emp-delete-reason"
                type="text"
                placeholder="Contoh: Klien batal pemasangan"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                disabled={submittingDelete}
                onClick={() => setDeletingItem(null)}
                className="min-h-[40px] cursor-pointer rounded-[10px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submittingDelete || countWords(deleteReason) > 5}
                className="min-h-[40px] cursor-pointer rounded-[10px] bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {submittingDelete ? "Menghapus..." : "Ya, Hapus Jadwal"}
              </button>
            </div>
          </form>
        )}
      </AppModal>
    </div>
  );
}
