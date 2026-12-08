import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Save,
  Send,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { fromLocalDateTimeInputToWIB, formatDateTimeWIB } from "../../lib/date";
import type { ScheduleStatus, WorkScheduleItem } from "../../types/api";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";

interface EmployeeOption {
  id: string;
  full_name: string;
  jabatan: string | null;
}

interface ConflictItem {
  id: string;
  title: string;
  client_location: string;
  planned_start: string;
  planned_end: string;
  status: string;
}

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
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(wib.getUTCDate())}`;
}

function getWibDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad2(wib.getUTCMonth() + 1)}-${pad2(wib.getUTCDate())}`;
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
  const endKey = getWibDateKey(item.planned_end) || startKey;
  if (!startKey) return false;
  return dateKey >= startKey && dateKey <= endKey;
}

function statusPillMeta(status: ScheduleStatus | string): {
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

export function AjukanJadwalPage() {
  const navigate = useNavigate();
  const todayKey = useMemo(() => getTodayWibKey(), []);

  const [title, setTitle] = useState("");
  const [clientLocation, setClientLocation] = useState("");
  const [category, setCategory] = useState("Instalasi");
  const [plannedStart, setPlannedStart] = useState("");
  const [plannedEnd, setPlannedEnd] = useState("");
  const [description, setDescription] = useState("");
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);

  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loadingEmployees, setLoadingEmployees] = useState(true);

  const [mySchedules, setMySchedules] = useState<WorkScheduleItem[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(true);
  const [schedulesError, setSchedulesError] = useState<string | null>(null);

  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [checkingConflict, setCheckingConflict] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Right sidebar mini calendar state
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [miniMonth, setMiniMonth] = useState<{ year: number; month: number }>(() => {
    const dt = parseDateKey(todayKey);
    return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
  });

  useEffect(() => {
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

  // Sync mini calendar selected date when user picks plannedStart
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

  useEffect(() => {
    if (!plannedStart || !plannedEnd || isInvalidRange) {
      setConflicts([]);
      return;
    }

    const startIso = fromLocalDateTimeInputToWIB(plannedStart);
    const endIso = fromLocalDateTimeInputToWIB(plannedEnd);

    const timer = setTimeout(() => {
      setCheckingConflict(true);
      const query = new URLSearchParams({
        planned_start: startIso,
        planned_end: endIso,
      });

      apiRequest<{ has_conflict: boolean; conflicts: ConflictItem[] }>(
        `/api/schedules/check-conflict?${query.toString()}`
      )
        .then((res) => setConflicts(res.conflicts || []))
        .catch(() => setConflicts([]))
        .finally(() => setCheckingConflict(false));
    }, 350);

    return () => clearTimeout(timer);
  }, [plannedStart, plannedEnd, isInvalidRange]);

  function toggleParticipant(id: string) {
    setSelectedParticipants((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSave(submitNow: boolean, e?: FormEvent) {
    if (e) e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    try {
      await apiRequest("/api/schedules", {
        method: "POST",
        body: JSON.stringify({
          title,
          client_location: clientLocation,
          category,
          planned_start: fromLocalDateTimeInputToWIB(plannedStart),
          planned_end: fromLocalDateTimeInputToWIB(plannedEnd),
          description,
          submit_now: submitNow,
          participant_ids: selectedParticipants,
        }),
      });

      navigate("/karyawan/kalender");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan jadwal kerja."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const eventDateStatus = useMemo(() => {
    const map = new Map<string, "scheduled" | "pending">();
    for (const s of mySchedules) {
      if (!["approved", "completed", "pending"].includes(s.status)) continue;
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
  }, [mySchedules]);

  const agendaForDate = useMemo(
    () =>
      mySchedules
        .filter((s) => scheduleOccursOnDate(s, selectedDateKey))
        .sort(
          (a, b) =>
            new Date(a.planned_start).getTime() - new Date(b.planned_start).getTime()
        ),
    [mySchedules, selectedDateKey]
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

  return (
    <div className="space-y-5 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Ajukan jadwal kerja
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Pengajuan akan dikirim ke Direktur untuk disetujui
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusPill tone="neutral">Draft</StatusPill>
          <img
            src="/mascots/pengajuan-jadwal.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
        </div>
      </div>

      {/* 2-Column Layout */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Left Column: Submission Form */}
        <form
          onSubmit={(e) => void handleSave(true, e)}
          className="space-y-4 rounded-xl border border-[#E7E0D8] bg-white p-5 shadow-xs"
        >
          <div>
            <label
              htmlFor="sched-title"
              className="block text-sm font-semibold text-[#1C1917]"
            >
              Nama pekerjaan *
            </label>
            <input
              id="sched-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Instalasi Kabel & Access Point Klien PSP"
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#EA580C] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sched-location"
                className="block text-sm font-semibold text-[#1C1917]"
              >
                Klien / lokasi *
              </label>
              <input
                id="sched-location"
                type="text"
                required
                value={clientLocation}
                onChange={(e) => setClientLocation(e.target.value)}
                placeholder="Contoh: PT PSP Surabaya"
                className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#EA580C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sched-category"
                className="block text-sm font-semibold text-[#1C1917]"
              >
                Kategori *
              </label>
              <select
                id="sched-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 w-full cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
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
                className="block text-sm font-semibold text-[#1C1917]"
              >
                Mulai (WIB) *
              </label>
              <input
                id="sched-start"
                type="datetime-local"
                required
                value={plannedStart}
                onChange={(e) => setPlannedStart(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sched-end"
                className="block text-sm font-semibold text-[#1C1917]"
              >
                Selesai (rencana) *
              </label>
              <input
                id="sched-end"
                type="datetime-local"
                required
                value={plannedEnd}
                onChange={(e) => setPlannedEnd(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sched-desc"
              className="block text-sm font-semibold text-[#1C1917]"
            >
              Deskripsi pekerjaan (Opsional)
            </label>
            <textarea
              id="sched-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Rincian perangkat, kebutuhan kabel, atau kontak PIC klien..."
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#EA580C] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-sm font-semibold text-[#1C1917]">
              Rekan kerja (Opsional)
            </span>
            {loadingEmployees ? (
              <p className="mt-2 text-xs text-[#78716C]">Memuat daftar rekan kerja...</p>
            ) : employees.length === 0 ? (
              <p className="mt-2 text-xs text-[#78716C]">
                Belum ada daftar rekan kerja lain yang tersedia.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {employees.map((emp) => {
                  const checked = selectedParticipants.includes(emp.id);
                  return (
                    <button
                      type="button"
                      key={emp.id}
                      onClick={() => toggleParticipant(emp.id)}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        checked
                          ? "border-[#C2410C] bg-[#C2410C] text-white"
                          : "border-[#E7E0D8] bg-[#FAF8F6] text-[#1C1917] hover:border-[#EA580C] hover:bg-[#FFF7ED]"
                      }`}
                    >
                      <UserAvatar name={emp.full_name} size="sm" />
                      <span>
                        {emp.full_name}
                        {emp.jabatan ? ` · ${emp.jabatan}` : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E7E0D8] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSave(false)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#D6CCC2] bg-white px-4 py-2 text-sm font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
              Draft
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => navigate("/karyawan/kalender")}
              className="cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-4 py-2 text-sm font-semibold text-[#57534E] transition-colors hover:bg-[#F5F1EC] hover:text-[#1C1917] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={submitting || isInvalidRange}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Mengirim..." : "Kirim untuk ajukan"}
            </button>
          </div>
        </form>

        {/* Right Column: Alur Persetujuan, Unified Kalender Saya + Agenda, Conflict Card */}
        <aside className="space-y-4">
          {/* 1. Alur Persetujuan */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs">
            <h2 className="text-sm font-bold text-[#1C1917]">Alur persetujuan</h2>
            <ol className="mt-3 space-y-3">
              {[
                {
                  step: 1,
                  title: "Anda mengajukan",
                  desc: "Lengkapi detail jadwal kerja & kirim",
                  active: true,
                },
                {
                  step: 2,
                  title: "Direktur meninjau",
                  desc: "Persetujuan jadwal oleh Direktur",
                  active: false,
                },
                {
                  step: 3,
                  title: "Jadwal masuk kalender",
                  desc: "Siap dikerjakan & dilanjutkan ke Work Report",
                  active: false,
                },
              ].map((item, idx) => (
                <li key={item.step} className="relative flex items-start gap-3">
                  {idx < 2 && (
                    <span
                      aria-hidden="true"
                      className="absolute left-3 top-6 h-5 w-px bg-[#E7E0D8]"
                    />
                  )}
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      item.active
                        ? "bg-[#C2410C] text-white"
                        : "border border-[#D6CCC2] bg-[#FAF8F6] text-[#78716C]"
                    }`}
                  >
                    {item.step}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-bold ${
                        item.active ? "text-[#1C1917]" : "text-[#57534E]"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#78716C]">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* 2. Unified Kalender Saya + Agenda [tanggal] */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#1C1917]">Kalender saya</h2>
                <p className="text-xs text-[#78716C]">
                  {MONTH_NAMES[miniMonth.month]} {miniMonth.year}
                </p>
              </div>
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
                const dotKind = eventDateStatus.get(cell.key);
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.key)}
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
                        dotKind === "scheduled"
                          ? "bg-[#EA580C]"
                          : dotKind === "pending"
                          ? "bg-amber-500"
                          : "bg-transparent"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center gap-4 text-[11px] text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#EA580C]" />
                Terjadwal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Menunggu
              </span>
            </div>

            {/* Thin divider + Agenda [tanggal] inside the SAME card */}
            <div className="mt-3.5 border-t border-[#E7E0D8] pt-3.5">
              <div className="flex items-center gap-1.5">
                <CalendarIcon className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
                <h3 className="text-xs font-bold text-[#1C1917]">
                  Agenda {formatSelectedDateTitle(selectedDateKey)}
                </h3>
              </div>

              {loadingSchedules ? (
                <p className="mt-2.5 text-xs text-[#78716C]">Memuat agenda pribadi...</p>
              ) : schedulesError ? (
                <p className="mt-2.5 text-xs text-[#B91C1C]">{schedulesError}</p>
              ) : agendaForDate.length === 0 ? (
                <p className="mt-2.5 rounded-lg border border-dashed border-[#E7E0D8] bg-[#FAF8F6] px-3 py-3 text-center text-xs text-[#78716C]">
                  Belum ada agenda pada tanggal ini.
                </p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {agendaForDate.map((item) => {
                    const meta = statusPillMeta(item.status);
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#9A3412]">
                            {formatTimeWIB(item.planned_start)} -{" "}
                            {formatTimeWIB(item.planned_end)} WIB
                          </span>
                          <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                        </div>
                        <p className="mt-1 font-bold text-[#1C1917]">{item.title}</p>
                        <p className="mt-0.5 truncate text-[11px] text-[#57534E]">
                          {item.client_location}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 3. Conflict Check Card */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#1C1917]">Cek bentrok jadwal</h2>
              <Clock className="h-4 w-4 text-[#78716C]" aria-hidden="true" />
            </div>

            {isInvalidRange ? (
              <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
                <p className="font-semibold">Rentang waktu tidak valid</p>
                <p className="mt-0.5">
                  Waktu selesai rencana harus lebih akhir daripada waktu mulai.
                </p>
              </div>
            ) : !plannedStart || !plannedEnd ? (
              <p className="mt-2.5 text-xs text-[#78716C]">
                Pilih waktu mulai dan selesai rencana untuk memeriksa ketersediaan jadwal secara otomatis.
              </p>
            ) : checkingConflict ? (
              <p className="mt-2.5 text-xs text-[#57534E]">
                Memeriksa ketersediaan jadwal Anda...
              </p>
            ) : conflicts.length > 0 ? (
              <div className="mt-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                  <span>Terdeteksi {conflicts.length} jadwal bentrok</span>
                </div>
                <ul className="mt-2 space-y-2">
                  {conflicts.map((c) => {
                    const meta = statusPillMeta(c.status);
                    return (
                      <li
                        key={c.id}
                        className="rounded-md border border-[#FDE68A] bg-white p-2 text-[#1C1917]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{c.title}</span>
                          <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#57534E]">
                          {c.client_location} · {formatDateTimeWIB(c.planned_start)} -{" "}
                          {formatDateTimeWIB(c.planned_end)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs text-[#047857]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-bold">Tidak bentrok</p>
                  <p className="mt-0.5">
                    Rentang waktu tersedia pada jadwal aktif Anda.
                  </p>
                </div>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
