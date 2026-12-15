import { clearFormDraft, loadFormDraft, saveFormDraft } from "../../lib/activityPersistence";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Save,
  Send,
  X,
} from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { AppModal } from "../../components/ui/AppModal";
import { PanicAlertModal } from "../../components/ui/PanicAlertModal";
import { SleepingFoxEmpty } from "../../components/ui/StateBlocks";
import { PageHeader } from "../../components/ui/PageHeader";
import { ErrorAlert } from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB, fromLocalDateTimeInputToWIB } from "../../lib/date";
import type { AvailabilityStatus, ScheduleStatus, WorkScheduleItem } from "../../types/api";

interface EmployeeOption {
  id: string;
  full_name: string;
  email?: string | null;
  jabatan: string | null;
  availability_status?: AvailabilityStatus | null;
  status_start_time?: string | null;
  status_end_time?: string | null;
  status_days?: number | null;
  status_note?: string | null;
}

interface ConflictItem {
  id: string;
  title: string;
  client_location: string;
  planned_start: string;
  planned_end: string;
  status: string;
  conflict_user_id?: string;
  conflict_user_name?: string;
  conflict_user_email?: string | null;
  is_partner?: boolean;
}

function formatAvailabilityLabel(emp?: EmployeeOption | null): string {
  if (!emp || !emp.availability_status) return "Bekerja";
  const map: Record<AvailabilityStatus, string> = {
    bekerja: "Bekerja",
    beristirahat: "Beristirahat",
    libur: "Libur",
    sakit: "Sakit",
    izin: "Izin",
  };
  const base = map[emp.availability_status] || "Bekerja";
  if (
    (emp.availability_status === "bekerja" || emp.availability_status === "beristirahat") &&
    emp.status_start_time &&
    emp.status_end_time
  ) {
    return `${base} · ${emp.status_start_time}-${emp.status_end_time}`;
  }
  if (emp.status_days) {
    return `${base} · ${emp.status_days} hari`;
  }
  return base;
}

type FieldErrorKey = "title" | "clientLocation" | "plannedStart" | "plannedEnd" | "description";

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

function formatSelectedDateTitle(key: string): string {
  const dt = parseDateKey(key);
  return `${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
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

function statusPillMeta(status: ScheduleStatus | string): {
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

function computeClientConflicts(
  schedules: WorkScheduleItem[],
  startIso: string,
  endIso: string
): ConflictItem[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return [];
  return schedules
    .filter((s) => s.status === "approved" || s.status === "pending")
    .filter((s) => {
      const sStart = new Date(s.planned_start).getTime();
      const sEnd = new Date(s.planned_end).getTime();
      return sStart < endMs && sEnd > startMs;
    })
    .map((s) => ({
      id: s.id,
      title: s.title,
      client_location: s.client_location,
      planned_start: s.planned_start,
      planned_end: s.planned_end,
      status: s.status,
    }));
}

function formatDurationLabel(startStr: string, endStr: string): string | null {
  if (!startStr || !endStr) return null;
  const startMs = new Date(fromLocalDateTimeInputToWIB(startStr)).getTime();
  const endMs = new Date(fromLocalDateTimeInputToWIB(endStr)).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return null;
  }
  const diffMin = Math.round((endMs - startMs) / 60_000);
  const days = Math.floor(diffMin / (60 * 24));
  const remHours = Math.floor((diffMin % (60 * 24)) / 60);
  const remMins = diffMin % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} hari`);
  if (remHours > 0) parts.push(`${remHours} jam`);
  if (remMins > 0 && days === 0) parts.push(`${remMins} menit`);
  return parts.join(" ") || "< 1 menit";
}

function hasWeekendInRangeWib(startIso: string, endIso: string): boolean {
  const startKey = getWibDateKey(startIso);
  const endKey = getWibDateKey(endIso) || startKey;
  if (!startKey) return false;
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endKey && guard < 62) {
    const day = new Date(`${cursor}T00:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) return true;
    const next = new Date(`${cursor}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    cursor = next.toISOString().slice(0, 10);
    guard++;
  }
  return false;
}
function getTodayWibMinInput(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}T00:00`;
}
export function AjukanJadwalPage() {
  const currentUser = useCurrentUser();
  const navigate = useNavigate();
  const todayKey = useMemo(() => getTodayWibKey(), []);

  const [title, setTitle] = useState("");
  const [clientLocation, setClientLocation] = useState("");
  const [category, setCategory] = useState("Instalasi");
  const [plannedStart, setPlannedStart] = useState("");
  const [plannedEnd, setPlannedEnd] = useState("");
  const [description, setDescription] = useState("");
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(
    []
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const scheduleDraftKey = `pas_draft_schedule_${currentUser.id}`;
  const [draftHydrated, setDraftHydrated] = useState(false);

  useEffect(() => {
    const saved = loadFormDraft<{
      title?: string;
      clientLocation?: string;
      category?: string;
      plannedStart?: string;
      plannedEnd?: string;
      description?: string;
      selectedParticipants?: string[];
    }>(scheduleDraftKey);
    if (saved && !title && !clientLocation && !description) {
      if (saved.title) setTitle(saved.title);
      if (saved.clientLocation) setClientLocation(saved.clientLocation);
      if (saved.category) setCategory(saved.category);
      if (saved.plannedStart) setPlannedStart(saved.plannedStart);
      if (saved.plannedEnd) setPlannedEnd(saved.plannedEnd);
      if (saved.description) setDescription(saved.description);
      if (Array.isArray(saved.selectedParticipants)) setSelectedParticipants(saved.selectedParticipants);
    }
    setDraftHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleDraftKey]);

  useEffect(() => {
    if (!draftHydrated) return;
    if (!title && !clientLocation && !plannedStart && !plannedEnd && !description && selectedParticipants.length === 0) {
      clearFormDraft(scheduleDraftKey);
      return;
    }
    saveFormDraft(scheduleDraftKey, {
      title,
      clientLocation,
      category,
      plannedStart,
      plannedEnd,
      description,
      selectedParticipants,
    });
  }, [draftHydrated, scheduleDraftKey, title, clientLocation, category, plannedStart, plannedEnd, description, selectedParticipants]);

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<FieldErrorKey, string>>
  >({});

  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loadingEmployees, setLoadingEmployees] = useState(true);

  const [mySchedules, setMySchedules] = useState<WorkScheduleItem[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(true);
  const [schedulesError, setSchedulesError] = useState<string | null>(null);

  const [, setConflicts] = useState<ConflictItem[]>([]);
  const [checkingConflict, setCheckingConflict] = useState(false);
  const [weekendConfirmOpen, setWeekendConfirmOpen] = useState(false);
  const [, setConflictCheckError] = useState<string | null>(
    null
  );
  const [, setUsedClientFallback] = useState(false);

  const [confirmModal, setConfirmModal] = useState<
    "none" | "no-conflict" | "conflict"
  >("none");
  const [modalConflicts, setModalConflicts] = useState<ConflictItem[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(
    () => {
      const dt = parseDateKey(todayKey);
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    }
  );
  const [calendarTargetId, setCalendarTargetId] = useState<string>("me");
  const [colleagueSchedules, setColleagueSchedules] = useState<WorkScheduleItem[]>([]);
  const [loadingColleagueSchedules, setLoadingColleagueSchedules] = useState(false);
  const [panicError, setPanicError] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    if (calendarTargetId === "me") {
      setColleagueSchedules([]);
      return;
    }
    let cancelled = false;
    setLoadingColleagueSchedules(true);
    apiRequest<{ data: WorkScheduleItem[] }>(`/api/schedules/colleague/${calendarTargetId}`)
      .then((res) => {
        if (!cancelled) setColleagueSchedules(res.data || []);
      })
      .catch(() => {
        if (!cancelled) setColleagueSchedules([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingColleagueSchedules(false);
      });
    return () => {
      cancelled = true;
    };
  }, [calendarTargetId]);

  const loadReferenceData = useCallback(async () => {
    setLoadingEmployees(true);
    apiRequest<{ data: EmployeeOption[] }>("/api/schedules/employees")
      .then((res) => setEmployees(res.data || []))
      .catch(() => setEmployees([]))
      .finally(() => setLoadingEmployees(false));

    setLoadingSchedules(true);
    setSchedulesError(null);
    apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules")
      .then((res) => setMySchedules(res.data || []))
      .catch((err) => {
        setMySchedules([]);
        setSchedulesError(
          err instanceof Error ? err.message : "Gagal memuat agenda pribadi."
        );
      })
      .finally(() => setLoadingSchedules(false));
  }, []);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  // Exclude logged-in user from colleague picker
  const selectableEmployees = useMemo(
    () => employees.filter((emp) => emp.id !== currentUser.id),
    [employees, currentUser.id]
  );

  const unselectedEmployees = useMemo(
    () =>
      selectableEmployees.filter(
        (emp) => !selectedParticipants.includes(emp.id)
      ),
    [selectableEmployees, selectedParticipants]
  );

  const selectedEmployeeObjects = useMemo(
    () =>
      selectableEmployees.filter((emp) =>
        selectedParticipants.includes(emp.id)
      ),
    [selectableEmployees, selectedParticipants]
  );

  useEffect(() => {
    if (!plannedStart) return;
    const datePart = plannedStart.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      setSelectedDateKey(datePart);
      const dt = parseDateKey(datePart);
      setMiniMonth({ year: dt.getUTCFullYear(), month: dt.getUTCMonth() });
    }
  }, [plannedStart]);

  const isInvalidRange = useMemo(() => {
    if (!plannedStart || !plannedEnd) return false;
    const startIso = fromLocalDateTimeInputToWIB(plannedStart);
    const endIso = fromLocalDateTimeInputToWIB(plannedEnd);
    return new Date(endIso).getTime() <= new Date(startIso).getTime();
  }, [plannedStart, plannedEnd]);

  const durationText = useMemo(
    () => formatDurationLabel(plannedStart, plannedEnd),
    [plannedStart, plannedEnd]
  );

  useEffect(() => {
    if (!plannedStart || !plannedEnd || isInvalidRange) {
      setConflicts([]);
      setConflictCheckError(null);
      setUsedClientFallback(false);
      return;
    }

    let cancelled = false;
    const startIso = fromLocalDateTimeInputToWIB(plannedStart);
    const endIso = fromLocalDateTimeInputToWIB(plannedEnd);

    const timer = setTimeout(() => {
      setCheckingConflict(true);
      setConflictCheckError(null);
      setUsedClientFallback(false);

      const query = new URLSearchParams({
        planned_start: startIso,
        planned_end: endIso,
      });
      if (selectedParticipants.length > 0) {
        query.set("participant_ids", selectedParticipants.join(","));
      }

      apiRequest<{ has_conflict: boolean; conflicts: ConflictItem[] }>(
        `/api/schedules/check-conflict?${query.toString()}`
      )
        .then((res) => {
          if (cancelled) return;
          setConflicts(res.conflicts || []);
          setConflictCheckError(null);
          setUsedClientFallback(false);
        })
        .catch((err) => {
          if (cancelled) return;
          if (!loadingSchedules && !schedulesError) {
            const localMatches = computeClientConflicts(
              mySchedules,
              startIso,
              endIso
            );
            setConflicts(localMatches);
            setUsedClientFallback(true);
            setConflictCheckError(null);
          } else {
            setConflicts([]);
            setConflictCheckError(
              err instanceof Error
                ? err.message
                : "Gagal memeriksa bentrok jadwal."
            );
          }
        })
        .finally(() => {
          if (!cancelled) setCheckingConflict(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    plannedStart,
    plannedEnd,
    isInvalidRange,
    loadingSchedules,
    schedulesError,
    mySchedules,
  ]);

  function clearFieldError(key: FieldErrorKey) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function validateForm(): boolean {
    const next: Partial<Record<FieldErrorKey, string>> = {};
    if (!title.trim()) {
      next.title = "Nama pekerjaan wajib diisi.";
    }
    if (!clientLocation.trim()) {
      next.clientLocation = "Klien atau lokasi wajib diisi.";
    }
    const minStartMs = new Date(fromLocalDateTimeInputToWIB(getTodayWibMinInput())).getTime();
    if (!plannedStart) {
      next.plannedStart = "Waktu mulai wajib diisi.";
    } else if (new Date(fromLocalDateTimeInputToWIB(plannedStart)).getTime() < minStartMs) {
      next.plannedStart =
        "Tanggal mulai tidak boleh di hari atau tahun sebelumnya. Pilih hari ini atau tanggal ke depan.";
    }
    if (!plannedEnd) {
      next.plannedEnd = "Waktu selesai rencana wajib diisi.";
    } else if (plannedStart && isInvalidRange) {
      next.plannedEnd =
        "Waktu selesai rencana harus lebih akhir daripada waktu mulai.";
    }

    if (!description.trim() || description.trim().length < 5) {
      next.description = "Deskripsi pekerjaan wajib diisi minimal 5 karakter.";
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function toggleParticipant(id: string) {
    setSelectedParticipants((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function runConflictCheckAndOpenModal(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!validateForm()) return;

    const startIso = fromLocalDateTimeInputToWIB(plannedStart);
    const endIso = fromLocalDateTimeInputToWIB(plannedEnd);
    if (hasWeekendInRangeWib(startIso, endIso)) {
      setWeekendConfirmOpen(true);
      return;
    }

    await proceedConflictCheck();
  }
  async function proceedConflictCheck() {
    const startIso = fromLocalDateTimeInputToWIB(plannedStart);
    const endIso = fromLocalDateTimeInputToWIB(plannedEnd);

    setCheckingConflict(true);
    setConflictCheckError(null);
    setUsedClientFallback(false);

    try {
      const query = new URLSearchParams({
        planned_start: startIso,
        planned_end: endIso,
      });
      if (selectedParticipants.length > 0) {
        query.set("participant_ids", selectedParticipants.join(","));
      }
      const res = await apiRequest<{
        has_conflict: boolean;
        conflicts: ConflictItem[];
      }>(`/api/schedules/check-conflict?${query.toString()}`);

      const found = res.conflicts || [];
      setConflicts(found);
      setModalConflicts(found);
      setConfirmModal(found.length > 0 ? "conflict" : "no-conflict");
    } catch (err) {
      if (!loadingSchedules && !schedulesError) {
        const localMatches = computeClientConflicts(
          mySchedules,
          startIso,
          endIso
        );
        setConflicts(localMatches);
        setUsedClientFallback(true);
        setModalConflicts(localMatches);
        setConfirmModal(localMatches.length > 0 ? "conflict" : "no-conflict");
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : "Gagal memeriksa ketersediaan jadwal. Coba lagi.";
        setConflictCheckError(msg);
        setErrorMsg(msg);
      }
    } finally {
      setCheckingConflict(false);
    }
  }

  async function executeSaveSchedule(submitNow: boolean) {
    if (!validateForm()) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest("/api/schedules", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          client_location: clientLocation.trim(),
          category,
          planned_start: fromLocalDateTimeInputToWIB(plannedStart),
          planned_end: fromLocalDateTimeInputToWIB(plannedEnd),
          description,
          submit_now: submitNow,
          participant_ids: selectedParticipants,
        }),
      });
      setConfirmModal("none");
      clearFormDraft(scheduleDraftKey);
      window.dispatchEvent(new Event("pas:data-updated"));
      navigate("/karyawan/kalender");
    } catch (err) {
      setConfirmModal("none");
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan jadwal kerja."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const viewedColleague = useMemo(
    () =>
      calendarTargetId === "me"
        ? null
        : employees.find((emp) => emp.id === calendarTargetId) || null,
    [calendarTargetId, employees]
  );

  const activeCalendarSchedules = useMemo(
    () => (calendarTargetId === "me" ? mySchedules : colleagueSchedules),
    [calendarTargetId, mySchedules, colleagueSchedules]
  );

  const eventDateStatus = useMemo(() => {
    const map = new Map<string, "scheduled" | "pending">();
    for (const s of activeCalendarSchedules) {
      if (!["approved", "pending"].includes(s.status)) continue;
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

  const agendaForDate = useMemo(
    () =>
      activeCalendarSchedules
        .filter(
          (s) =>
            ["approved", "pending"].includes(s.status) &&
            scheduleOccursOnDate(s, selectedDateKey)
        )
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() -
            new Date(b.planned_start).getTime()
        ),
    [activeCalendarSchedules, selectedDateKey]
  );

  const miniGrid = useMemo(
    () => getMonthGrid(miniMonth.year, miniMonth.month),
    [miniMonth]
  );

  function shiftMiniMonth(delta: number) {
    setMiniMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }

  const startWibPreview = plannedStart
    ? formatDateTimeWIB(fromLocalDateTimeInputToWIB(plannedStart))
    : "";
  const endWibPreview = plannedEnd
    ? formatDateTimeWIB(fromLocalDateTimeInputToWIB(plannedEnd))
    : "";

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="Ajukan jadwal kerja"
        subtitle="Pengajuan akan dikirim ke Direktur untuk disetujui"
        mascot="m4"
        actions={<StatusPill tone="neutral">Draft</StatusPill>}
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <form
          noValidate
          onSubmit={(e) => void runConflictCheckAndOpenModal(e)}
          className="space-y-4 rounded-[18px] border border-line bg-card p-5"
        >
          <div>
            <label
              htmlFor="sched-title"
              className="block text-xs font-bold text-ink"
            >
              Nama pekerjaan *
            </label>
            <input
              id="sched-title"
              type="text"
              required
              value={title}
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={
                fieldErrors.title ? "err-sched-title" : undefined
              }
              onChange={(e) => {
                setTitle(e.target.value);
                clearFieldError("title");
              }}
              placeholder="Contoh: Instalasi Kabel & Access Point"
              className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink placeholder:text-placeholder focus:border-pr focus:outline-none"
            />
            {fieldErrors.title && (
              <p
                id="err-sched-title"
                className="mt-1 text-xs font-semibold text-nt"
              >
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sched-location"
                className="block text-xs font-bold text-ink"
              >
                Klien / lokasi *
              </label>
              <input
                id="sched-location"
                type="text"
                required
                value={clientLocation}
                aria-invalid={Boolean(fieldErrors.clientLocation)}
                aria-describedby={
                  fieldErrors.clientLocation ? "err-sched-location" : undefined
                }
                onChange={(e) => {
                  setClientLocation(e.target.value);
                  clearFieldError("clientLocation");
                }}
                placeholder="Contoh: PT PSP Surabaya"
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink placeholder:text-placeholder focus:border-pr focus:outline-none"
              />
              {fieldErrors.clientLocation && (
                <p
                  id="err-sched-location"
                  className="mt-1 text-xs font-semibold text-nt"
                >
                  {fieldErrors.clientLocation}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sched-category"
                className="block text-xs font-bold text-ink"
              >
                Kategori *
              </label>
              <select
                id="sched-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink focus:border-pr focus:outline-none"
              >
                <option value="Instalasi">Instalasi</option>
                <option value="Perawatan">Perawatan / Maintenance</option>
                <option value="Survey">Survey Lokasi</option>
                <option value="Troubleshooting">Troubleshooting</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sched-start"
                className="block text-xs font-bold text-ink"
              >
                Mulai (WIB) *
              </label>
              <input
                id="sched-start"
                type="datetime-local"
                min={getTodayWibMinInput()}
                required
                value={plannedStart}
                aria-invalid={Boolean(fieldErrors.plannedStart)}
                aria-describedby={
                  fieldErrors.plannedStart ? "err-sched-start" : undefined
                }
                onChange={(e) => {
                  setPlannedStart(e.target.value);
                  clearFieldError("plannedStart");
                }}
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink focus:border-pr focus:outline-none"
              />
              {fieldErrors.plannedStart && (
                <p
                  id="err-sched-start"
                  className="mt-1 text-xs font-semibold text-nt"
                >
                  {fieldErrors.plannedStart}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sched-end"
                className="block text-xs font-bold text-ink"
              >
                Selesai (rencana) *
              </label>
              <input
                id="sched-end"
                type="datetime-local"
                min={plannedStart || getTodayWibMinInput()}
                required
                value={plannedEnd}
                aria-invalid={Boolean(fieldErrors.plannedEnd)}
                aria-describedby={
                  fieldErrors.plannedEnd ? "err-sched-end" : undefined
                }
                onChange={(e) => {
                  setPlannedEnd(e.target.value);
                  clearFieldError("plannedEnd");
                }}
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink focus:border-pr focus:outline-none"
              />
              {fieldErrors.plannedEnd && (
                <p
                  id="err-sched-end"
                  className="mt-1 text-xs font-semibold text-nt"
                >
                  {fieldErrors.plannedEnd}
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-muted">
            {durationText ? `Durasi ${durationText} · ` : ""}
            Tanggal & jam selesai bisa disesuaikan lagi saat pekerjaan ditandai
            selesai.
          </p>

          <div>
            <label
              htmlFor="sched-desc"
              className="block text-xs font-bold text-ink"
            >
              Deskripsi pekerjaan *
            </label>
            <textarea
              id="sched-desc"
              rows={3}
              value={description}
              onChange={(e) => { setDescription(e.target.value); clearFieldError("description"); }}
              placeholder="Rincian perangkat, kebutuhan kabel, atau kontak PIC klien..."
              className="mt-1.5 w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink placeholder:text-placeholder focus:border-pr focus:outline-none"
            />
            {fieldErrors.description && (
              <p role="alert" className="mt-1 text-xs font-semibold text-nt">{fieldErrors.description}</p>
            )}
          </div>

          <div>
            <span className="block text-xs font-bold text-ink">
              Rekan kerja{" "}
              <span className="font-semibold text-muted">(opsional)</span>
            </span>

            {loadingEmployees ? (
              <p className="mt-2 text-xs text-muted">
                Memuat daftar rekan kerja...
              </p>
            ) : selectableEmployees.length === 0 ? (
              <p className="mt-2 text-xs text-muted">
                Belum ada daftar rekan kerja lain yang tersedia.
              </p>
            ) : (
              <div className="mt-2 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedEmployeeObjects.map((emp) => (
                    <span
                      key={emp.id}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-full bg-ok py-1 pl-1.5 pr-2 text-xs font-bold text-okt"
                    >
                      <UserAvatar name={emp.full_name} size="sm" />
                      <span>{emp.full_name}</span>
                      <button
                        type="button"
                        onClick={() => toggleParticipant(emp.id)}
                        aria-label={`Hapus ${emp.full_name}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-okt transition-colors hover:bg-okt/15"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  ))}

                  <button
                    type="button"
                    aria-expanded={pickerOpen}
                    onClick={() => setPickerOpen((prev) => !prev)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-dashed border-pr bg-soft px-3.5 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-sb1"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Tambah rekan
                  </button>
                </div>

                {pickerOpen && (
                  <div className="rounded-[14px] border border-line bg-field p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        Pilih rekan kerja lapangan
                      </span>
                      <button
                        type="button"
                        onClick={() => setPickerOpen(false)}
                        className="text-xs font-bold text-pr-text hover:underline"
                      >
                        Selesai
                      </button>
                    </div>
                    {unselectedEmployees.length === 0 ? (
                      <p className="text-xs text-muted">
                        Semua rekan kerja sudah dipilih.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {unselectedEmployees.map((emp) => (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => toggleParticipant(emp.id)}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-ctrl-border bg-card px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-pr hover:bg-soft"
                          >
                            <UserAvatar name={emp.full_name} size="sm" />
                            <span>
                              {emp.full_name}
                              {emp.jabatan ? ` · ${emp.jabatan}` : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <ErrorAlert
              message={errorMsg}
              onRetry={() => void loadReferenceData()}
            />
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
            <button
              type="button"
              disabled={submitting || checkingConflict}
              onClick={() => void executeSaveSchedule(false)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
            >
              <Save className="h-4 w-4 text-muted" aria-hidden="true" />
              Simpan draft
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => navigate("/karyawan/kalender")}
              className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-muted transition-colors hover:bg-soft hover:text-ink disabled:opacity-50"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={submitting || checkingConflict}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {checkingConflict
                ? "Memeriksa bentrok..."
                : submitting
                  ? "Mengirim..."
                  : "Kirim untuk ajukan"}
            </button>
          </div>
        </form>
          <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
            <h2 className="text-[15px] font-extrabold text-ink">
              Setelah dikirim
            </h2>
            <ol className="relative mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
              {/* Garis penghubung horizontal penuh dari langkah 1 ke 3 (desktop) */}
              <span
                aria-hidden="true"
                className="pointer-events-none hidden md:block absolute left-3.5 right-3.5 top-[14px] h-[2px] bg-line"
              />
              {[
                {
                  step: 1,
                  title: "Direktur menerima notifikasi",
                  desc: "Pengajuan masuk ke daftar persetujuan Direktur",
                },
                {
                  step: 2,
                  title: "Disetujui atau ditolak (dengan alasan)",
                  desc: "Pemeriksaan ketersediaan dan agenda tim",
                },
                {
                  step: 3,
                  title: "Anda menerima notifikasi hasilnya",
                  desc: "Jadwal disetujui siap dijalankan dan dilaporkan",
                },
              ].map((item, idx) => {
                const desktopAlign =
                  idx === 0
                    ? "md:items-start md:text-left"
                    : idx === 1
                      ? "md:items-center md:text-center"
                      : "md:items-end md:text-right";

                return (
                  <li
                    key={item.step}
                    className={`relative flex items-start gap-3 md:flex-col md:gap-2.5 ${desktopAlign}`}
                  >
                    {/* Garis penghubung vertikal (mobile) */}
                    {idx < 2 && (
                      <span
                        aria-hidden="true"
                        className="md:hidden absolute left-[13px] top-[28px] -bottom-4 w-[2px] bg-line"
                      />
                    )}

                    <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-pr text-xs font-extrabold text-ink">
                      {item.step}
                    </span>

                    <div className="min-w-0">
                      <p className="text-[13px] font-extrabold leading-snug text-ink">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                        {item.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="pas-stagger-in flex h-full flex-col rounded-[18px] border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-extrabold text-ink">
                  {viewedColleague
                    ? `Kalender · ${viewedColleague.full_name}`
                    : `Kalender saya · ${currentUser.full_name}`}
                </h2>
                <p className="text-xs text-muted">
                  {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
                </p>
              </div>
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

            <div className="mt-3 space-y-2 rounded-[12px] border border-line bg-field p-2.5">
              <label
                htmlFor="calendar-colleague-select"
                className="block text-[11px] font-bold text-muted"
              >
                Lihat kalender rekan kerja
              </label>
              <select
                id="calendar-colleague-select"
                value={calendarTargetId}
                onChange={(e) => setCalendarTargetId(e.target.value)}
                className="min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-card px-3 py-1.5 text-xs font-bold text-ink focus:border-pr focus:outline-none"
              >
                <option value="me">Saya ({currentUser.full_name})</option>
                {employees
                  .filter((emp) => emp.id !== currentUser.id)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({formatAvailabilityLabel(emp)})
                    </option>
                  ))}
              </select>
              {viewedColleague && (
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-muted">
                  <span className="font-semibold text-ink">
                    Status: {formatAvailabilityLabel(viewedColleague)}
                  </span>
                  {loadingColleagueSchedules && <span>Memuat jadwal...</span>}
                </div>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-xs">
              {DAY_INITIAL.map((letter, i) => (
                <div
                  key={`${letter}-${i}`}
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
                    onClick={() => setSelectedDateKey(cell.key)}
                    aria-label={`Pilih tanggal ${formatSelectedDateTitle(cell.key)}`}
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

            <div className="mt-2.5 flex items-center gap-4 text-[11px] font-semibold text-muted">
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

            <div className="mt-3.5 border-t border-line pt-3.5">
              <div className="flex items-center gap-1.5">
                <CalendarIcon
                  className="h-3.5 w-3.5 text-pr-text"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-extrabold text-ink">
                  Agenda {formatSelectedDateTitle(selectedDateKey)}
                </h3>
              </div>

              {loadingSchedules ? (
                <p className="mt-2.5 text-xs text-muted">
                  Memuat agenda pribadi...
                </p>
              ) : schedulesError ? (
                <p role="alert" className="mt-2.5 text-xs font-semibold text-nt">
                  {schedulesError}
                </p>
              ) : agendaForDate.length === 0 ? (
                <SleepingFoxEmpty compact title="Belum ada agenda pada tanggal ini" className="mt-3 flex-1 rounded-[12px] border border-dashed border-line bg-field" />
              ) : (
                <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                  {agendaForDate.map((item) => {
                    const meta = statusPillMeta(item.status);
                    return (
                      <div
                        key={item.id}
                        className="rounded-[12px] border border-line bg-field p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-[2px]"
                              style={{
                                backgroundColor: getCategoryColor(
                                  item.category
                                ),
                              }}
                            />
                            {formatTimeWIB(item.planned_start)} -{" "}
                            {formatTimeWIB(item.planned_end)} WIB
                          </span>
                          <StatusPill tone={meta.tone}>
                            {meta.label}
                          </StatusPill>
                        </div>
                        <p className="mt-1 font-bold text-ink">{item.title}</p>
                        <p className="mt-0.5 truncate text-[11px] text-muted">
                          {item.client_location}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          
        </aside>
      </div>

      {/* Modal: Jadwal tidak bentrok */}
      <AppModal
        open={confirmModal === "no-conflict"}
        onClose={() => setConfirmModal("none")}
        title="Jadwal tidak bentrok"
        maxWidthClass="max-w-[460px]"
      >
        <div className="text-center">
          <div className="pas-pop-modal mx-auto mb-3 flex h-[72px] w-[72px] items-center justify-center rounded-full bg-ok text-okt">
            <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
          </div>
          <p className="text-sm text-muted">
            Jadwal tidak tumpang tindih dengan jadwal lain.
          </p>

          <div className="mt-4 rounded-[14px] border border-line bg-field p-3.5 text-left">
            <p className="text-sm font-bold text-ink">{title.trim()}</p>
            <p className="mt-1 text-xs text-muted">
              {startWibPreview} sampai {endWibPreview}
            </p>
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void executeSaveSchedule(true)}
              className="min-h-[44px] w-full rounded-[12px] bg-pr px-4 py-2.5 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover disabled:translate-y-0 disabled:opacity-50"
            >
              {submitting ? "Mengirim..." : "Lanjut kirim untuk ajukan"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmModal("none")}
              className="min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-card px-4 py-2.5 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-soft disabled:translate-y-0 disabled:opacity-50"
            >
              Ubah jadwal
            </button>
          </div>
        </div>
      </AppModal>

      {/* Modal: Jadwal bentrok */}
            <AppModal
        open={weekendConfirmOpen}
        onClose={() => setWeekendConfirmOpen(false)}
        title="Konfirmasi hari libur"
        subtitle="Tanggal pengajuan mencakup hari Sabtu atau Minggu."
      >
        <div className="space-y-4">
          <p className="text-sm font-semibold text-ink">
            Apakah Anda yakin untuk mengajukan kerja di hari libur?
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setWeekendConfirmOpen(false)}
              className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekendConfirmOpen(false);
                void proceedConflictCheck();
              }}
              className="min-h-[44px] rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
            >
              Ya, lanjutkan
            </button>
          </div>
        </div>
      </AppModal>

      {(() => {
        const partnerConflict = modalConflicts.find((c) => c.is_partner);
        const partnerName = partnerConflict?.conflict_user_name || "";
        const partnerEmail =
          partnerConflict?.conflict_user_email ||
          employees.find((emp) => emp.id === partnerConflict?.conflict_user_id)?.email ||
          "";

        return (
          <PanicAlertModal
            open={confirmModal === "conflict"}
            onClose={() => setConfirmModal("none")}
            title={
              partnerConflict
                ? `Jadwal bentrok dengan ${partnerName}`
                : "Jadwal kerja bentrok"
            }
            message={
              partnerConflict ? (
                <>
                  Maaf, <strong className="text-ink">{partnerName}</strong> sudah
                  memiliki jadwal lain pada waktu yang beririsan. Silakan hubungi{" "}
                  <strong className="text-ink">{partnerName}</strong> terlebih
                  dahulu untuk koordinasi atau ubah jadwal.
                </>
              ) : (
                "Jadwal ini tumpang tindih dengan jadwal aktif Anda yang lain. Sistem menahan pengajuan hingga waktunya disesuaikan."
              )
            }
            detail={
              <div className="divide-y divide-line">
                {modalConflicts.map((c) => (
                  <div key={`${c.id}-${c.conflict_user_id || "self"}`} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-nt" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-bold text-ink">
                        {c.title}
                        {c.is_partner && c.conflict_user_name ? ` (${c.conflict_user_name})` : ""}
                      </p>
                      <p className="mt-0.5 text-muted">
                        {c.client_location} · {formatDateTimeWIB(c.planned_start)} -{" "}
                        {formatDateTimeWIB(c.planned_end)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            }
            primaryLabel="Ubah jadwal"
            onPrimaryAction={() => setConfirmModal("none")}
            secondaryLabel={partnerConflict ? `Hubungi ${partnerName}` : undefined}
            onSecondaryAction={
              partnerConflict
                ? () => {
                    const subject = encodeURIComponent(
                      `Koordinasi Bentrok Jadwal: ${title.trim() || "Pengajuan Jadwal"}`
                    );
                    const body = encodeURIComponent(
                      `Halo ${partnerName}, jadwal "${title.trim()}" beririsan dengan jadwal "${partnerConflict.title}". Mohon koordinasi penyesuaian waktunya.`
                    );
                    if (partnerEmail) {
                      window.location.href = `mailto:${partnerEmail}?subject=${subject}&body=${body}`;
                    } else {
                      setConfirmModal("none");
                      setPanicError({
                        title: `Koordinasi dengan ${partnerName}`,
                        message: `Silakan hubungi ${partnerName} melalui grup kantor untuk menyelaraskan jadwal "${partnerConflict.title}".`,
                      });
                    }
                  }
                : undefined
            }
          />
        );
      })()}

      <PanicAlertModal
        open={Boolean(panicError)}
        onClose={() => setPanicError(null)}
        title={panicError?.title || "Perhatian"}
        message={panicError?.message || ""}
        primaryLabel="Mengerti"
      />
    </div>
  );
}
