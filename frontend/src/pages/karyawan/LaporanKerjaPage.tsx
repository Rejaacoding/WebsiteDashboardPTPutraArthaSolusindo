import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link, useLocation } from "react-router-dom";
import {
  AlertCircle,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  MapPin,
  Plus,
  Receipt,
  Send,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import { PrivateThumbnailGrid } from "../../components/ui/PrivateThumbnailGrid";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
import {
  clearFormDraft,
  loadFormDraft,
  saveFormDraft,
} from "../../lib/activityPersistence";
import { apiRequest } from "../../lib/api";
import {
  formatDateTimeWIB,
  fromLocalDateTimeInputToWIB,
  toLocalDateTimeInput,
} from "../../lib/date";
import {
  openPrivateAttachment,
  uploadPrivateAttachment,
} from "../../lib/storage";
import type {
  ReportResultStatus,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_DOC_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function formatDateWibShort(iso?: string | null): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function formatScheduleDateRange(startIso?: string | null, endIso?: string | null): string {
  const startText = formatDateWibShort(startIso);
  const endText = formatDateWibShort(endIso);
  if (startText === "-") return endText;
  if (endText === "-" || startText === endText) return startText;
  return `${startText} - ${endText}`;
}

function formatDurationMinutes(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "-";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} menit`;
  if (m === 0) return `${h} jam`;
  return `${h} jam ${m} menit`;
}

function isMultiDaySchedule(schedule: WorkScheduleItem): boolean {
  const start = new Date(schedule.planned_start).getTime();
  const end = new Date(schedule.planned_end).getTime();
  return !Number.isNaN(start) && !Number.isNaN(end) && end - start > 24 * 60 * 60 * 1000;
}

function getResultMeta(status?: ReportResultStatus): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  if (status === "sebagian") return { label: "Sebagian", tone: "warning" };
  if (status === "perlu_kunjungan_ulang") {
    return { label: "Perlu Kunjungan Ulang", tone: "danger" };
  }
  return { label: "Tuntas", tone: "success" };
}

export function LaporanKerjaPage() {
  const currentUser = useCurrentUser();
  const location = useLocation();
  const initialScheduleIdRef = useRef<string | undefined>(
    (location.state as { completedScheduleId?: string } | null)?.completedScheduleId
  );

  const draftStorageKey = `pas_draft_work_report_${currentUser.id}`;

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [selectedScheduleId, setSelectedScheduleId] = useState<string>("");
  const [workStart, setWorkStart] = useState<string>("");
  const [workEnd, setWorkEnd] = useState<string>("");
  const [summary, setSummary] = useState<string>("");
  const [resultStatus, setResultStatus] = useState<ReportResultStatus>("tuntas");
  const [issuesFound, setIssuesFound] = useState<string>("");
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [documentPath, setDocumentPath] = useState<string | null>(null);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg(null);
    }
    try {
      const [schRes, repRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      const validSchedules = (schRes.data || []).filter(
        (s) => s.is_deleted !== true && ["approved", "completed"].includes(s.status)
      );
      setSchedules(validSchedules);
      setReports((repRes.data || []).filter((r) => r.status !== "draft"));

      const requestedId = initialScheduleIdRef.current;
      if (requestedId && validSchedules.some((s) => s.id === requestedId)) {
        setSelectedScheduleId(requestedId);
        initialScheduleIdRef.current = undefined;
      } else {
        setSelectedScheduleId((prev) => {
          if (prev && validSchedules.some((s) => s.id === prev)) return prev;
          const firstApprovedPic = validSchedules.find(
            (s) => s.status === "approved" && s.created_by === currentUser.id
          );
          return firstApprovedPic?.id || validSchedules[0]?.id || "";
        });
      }
    } catch (err) {
      if (!silent) {
        setErrorMsg(err instanceof Error ? err.message : "Gagal memuat data Work Report.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [currentUser.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onRealtime = () => { void loadData(true); };
    window.addEventListener("pas:realtime-updated", onRealtime);
    return () => window.removeEventListener("pas:realtime-updated", onRealtime);
  }, [loadData]);

  // Pulihkan draf form dari localStorage per akun
  useEffect(() => {
    const saved = loadFormDraft<{
      summary?: string;
      resultStatus?: ReportResultStatus;
      issuesFound?: string;
      photoPaths?: string[];
      documentPath?: string | null;
    }>(draftStorageKey);
    if (saved) {
      if (saved.summary) setSummary(saved.summary);
      if (saved.resultStatus) setResultStatus(saved.resultStatus);
      if (saved.issuesFound) setIssuesFound(saved.issuesFound);
      if (Array.isArray(saved.photoPaths)) setPhotoPaths(saved.photoPaths);
      if (saved.documentPath !== undefined) setDocumentPath(saved.documentPath);
    }
    setDraftReady(true);
  }, [draftStorageKey]);

  useEffect(() => {
    if (!draftReady) return;
    if (!summary && !issuesFound && photoPaths.length === 0 && !documentPath) {
      clearFormDraft(draftStorageKey);
      return;
    }
    saveFormDraft(draftStorageKey, {
      summary,
      resultStatus,
      issuesFound,
      photoPaths,
      documentPath,
    });
  }, [draftReady, draftStorageKey, summary, resultStatus, issuesFound, photoPaths, documentPath]);

  const selectedSchedule = useMemo(
    () => schedules.find((s) => s.id === selectedScheduleId) || null,
    [schedules, selectedScheduleId]
  );

  // Set default jam mulai & selesai saat berganti jadwal
  useEffect(() => {
    if (!selectedSchedule) return;
    const now = new Date();
    const startDefault = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    setWorkStart(toLocalDateTimeInput(startDefault.toISOString()));
    setWorkEnd(toLocalDateTimeInput(now.toISOString()));
    setFormError(null);
  }, [selectedSchedule?.id]);

  const reportsBySchedule = useMemo(() => {
    const map = new Map<string, WorkReportItem[]>();
    for (const r of reports) {
      const list = map.get(r.schedule_id) || [];
      list.push(r);
      map.set(r.schedule_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    return map;
  }, [reports]);

  const selectedReports = useMemo(
    () => (selectedScheduleId ? reportsBySchedule.get(selectedScheduleId) || [] : []),
    [reportsBySchedule, selectedScheduleId]
  );

  const isSelectedPic = Boolean(
    selectedSchedule && selectedSchedule.created_by === currentUser.id
  );

  const computedDurationMinutes = useMemo(() => {
    if (!workStart || !workEnd) return null;
    const startMs = new Date(fromLocalDateTimeInputToWIB(workStart)).getTime();
    const endMs = new Date(fromLocalDateTimeInputToWIB(workEnd)).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null;
    return Math.round((endMs - startMs) / 60_000);
  }, [workStart, workEnd]);

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploadingPhoto(true);
    setFormError(null);
    try {
      for (const file of files) {
        if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
          throw new Error("Foto dokumentasi harus berformat JPG, PNG, atau WEBP.");
        }
        const uploaded = await uploadPrivateAttachment(
          file,
          "receipts-and-reports",
          "reports"
        );
        if (uploaded?.path) {
          setPhotoPaths((prev) => [...prev, uploaded.path]);
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal mengunggah foto dokumentasi.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleDocUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_DOC_TYPES.has(file.type)) {
      setFormError("Berita acara harus berformat PDF, JPG, PNG, atau WEBP.");
      return;
    }

    setUploadingDoc(true);
    setFormError(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "receipts-and-reports",
        "reports"
      );
      if (uploaded?.path) {
        setDocumentPath(uploaded.path);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal mengunggah berita acara.");
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleAddReport(e: FormEvent) {
    e.preventDefault();
    if (!selectedSchedule || !isSelectedPic) return;

    if (!workStart || !workEnd || !computedDurationMinutes) {
      setFormError("Jam mulai dan jam selesai kerja wajib diisi dengan rentang valid.");
      return;
    }
    if (summary.trim().length < 10) {
      setFormError("Deskripsi pekerjaan wajib diisi minimal 10 karakter.");
      return;
    }
    if (photoPaths.length < 1) {
      setFormError("Unggah minimal 1 foto dokumentasi pekerjaan.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await apiRequest("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          schedule_id: selectedSchedule.id,
          actual_start: fromLocalDateTimeInputToWIB(workStart),
          actual_end: fromLocalDateTimeInputToWIB(workEnd),
          summary: summary.trim(),
          result_status: resultStatus,
          issues_found: issuesFound.trim() || undefined,
          photo_paths: photoPaths,
          document_path: documentPath || undefined,
          submit_now: true,
        }),
      });
      setSummary("");
      setIssuesFound("");
      setPhotoPaths([]);
      setDocumentPath(null);
      clearFormDraft(draftStorageKey);
      setFeedbackMsg("Log Work Report berhasil disimpan dan langsung terlihat oleh Direktur & rekan tim.");
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan Work Report.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteSchedule(schedule: WorkScheduleItem) {
    const logs = reportsBySchedule.get(schedule.id) || [];
    if (logs.length < 1) {
      setFormError("Isi minimal 1 Work Report terlebih dahulu sebelum menandai pekerjaan selesai.");
      return;
    }

    setCompletingId(schedule.id);
    setFormError(null);
    try {
      const firstLog = logs[logs.length - 1];
      const latestLog = logs[0];
      await apiRequest(`/api/schedules/${schedule.id}/complete`, {
        method: "PATCH",
        body: JSON.stringify({
          actual_start: firstLog?.actual_start || schedule.planned_start,
          actual_end: latestLog?.actual_end || schedule.planned_end,
        }),
      });
      setFeedbackMsg(
        `Pekerjaan "${schedule.title}" ditandai selesai. Status di kalender berubah menjadi Selesai dan tombol Klaim kini terbuka.`
      );
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menandai pekerjaan selesai.");
    } finally {
      setCompletingId(null);
    }
  }

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Laporan Kerja (Work Report)"
        subtitle="Catat log progres harian setelah jadwal disetujui. Khusus PIC dapat mengisi laporan dan menandai selesai."
        mascot="m3"
      />

      {errorMsg && <ErrorAlert message={errorMsg} onRetry={() => void loadData()} />}

      {feedbackMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[14px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {feedbackMsg}
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="cursor-pointer underline"
          >
            Tutup
          </button>
        </div>
      )}

      {loading ? (
        <LoadingCardSkeleton rows={4} label="Memuat daftar pekerjaan & Work Report..." />
      ) : schedules.length === 0 ? (
        <EmptyStateCard
          icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada jadwal disetujui"
          description="Work Report baru dapat diisi setelah pengajuan jadwal kerja Anda disetujui Direktur."
          action={
            <Link
              to="/karyawan/ajukan-jadwal"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajukan Jadwal Kerja
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          {/* Kolom Kiri: Daftar Pekerjaan Disetujui & Selesai */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-muted">
              Pilih Pekerjaan ({schedules.length})
            </h2>
            <div className="space-y-2">
              {schedules.map((sch) => {
                const isSelected = sch.id === selectedScheduleId;
                const isPic = sch.created_by === currentUser.id;
                const logCount = (reportsBySchedule.get(sch.id) || []).length;
                return (
                  <button
                    key={sch.id}
                    type="button"
                    onClick={() => setSelectedScheduleId(sch.id)}
                    className={`w-full cursor-pointer rounded-[14px] border p-3.5 text-left transition-colors ${
                      isSelected
                        ? "border-pr bg-pr/10"
                        : "border-line bg-card hover:bg-soft/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="break-words text-xs font-extrabold text-ink">{sch.title}</p>
                      <StatusPill tone={sch.status === "completed" ? "success" : "info"}>
                        {sch.status === "completed" ? "Selesai" : "In Progress"}
                      </StatusPill>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{sch.client_location}</span>
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                      <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {formatScheduleDateRange(sch.planned_start, sch.planned_end)}
                      </span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-ink">
                        {logCount} log laporan
                      </span>
                      <span className="rounded-full bg-field px-2 py-0.5 text-[10px] font-bold text-muted">
                        {isPic ? "Anda PIC" : "Rekan (View)"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Kolom Kanan: Aksi Selesai / Klaim + Form Log Harian + Riwayat Log */}
          {selectedSchedule && (
            <div className="space-y-4">
              {/* Ringkasan Pekerjaan & Tombol Selesai / Klaim */}
              <section className="rounded-[16px] border border-line bg-card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-extrabold text-ink">
                        {selectedSchedule.title}
                      </h2>
                      <StatusPill
                        tone={selectedSchedule.status === "completed" ? "success" : "info"}
                      >
                        {selectedSchedule.status === "completed" ? "Selesai" : "In Progress"}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {selectedSchedule.client_location} ·{" "}
                      {formatDateTimeWIB(selectedSchedule.planned_start)} sampai{" "}
                      {formatDateTimeWIB(selectedSchedule.planned_end)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isSelectedPic && selectedSchedule.status === "approved" && (
                      <button
                        type="button"
                        disabled={selectedReports.length < 1 || completingId === selectedSchedule.id}
                        onClick={() => void handleCompleteSchedule(selectedSchedule)}
                        title={
                          selectedReports.length < 1
                            ? "Isi minimal 1 Work Report terlebih dahulu"
                            : "Tandai pekerjaan ini selesai"
                        }
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {completingId === selectedSchedule.id
                          ? "Menyelesaikan..."
                          : "Tandai Pekerjaan Selesai"}
                      </button>
                    )}

                    {isSelectedPic && selectedSchedule.status === "completed" && (
                      <Link
                        to="/karyawan/ajukan-klaim"
                        state={{ prefillScheduleId: selectedSchedule.id }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                      >
                        <Receipt className="h-4 w-4" aria-hidden="true" />
                        Ajukan Klaim
                      </Link>
                    )}
                  </div>
                </div>

                {isSelectedPic &&
                  selectedSchedule.status === "approved" &&
                  selectedReports.length === 0 && (
                    <p className="mt-3 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                      Tombol <strong>Tandai Pekerjaan Selesai</strong> akan aktif setelah Anda mengirim minimal 1 Work Report di bawah ini.
                    </p>
                  )}

                {isSelectedPic &&
                  selectedSchedule.status === "approved" &&
                  isMultiDaySchedule(selectedSchedule) && (
                    <p className="mt-2 rounded-[10px] border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-950">
                      Pekerjaan ini berlangsung lebih dari 1 hari. Perbarui Work Report minimal 1 kali per hari sebagai catatan progres harian.
                    </p>
                  )}

                {!isSelectedPic && (
                  <p className="mt-3 rounded-[10px] border border-line bg-field px-3 py-2 text-xs font-semibold text-muted">
                    Anda terdaftar sebagai rekan kerja pada proyek ini (akses lihat). Hanya PIC (
                    <strong className="text-ink">
                      {selectedSchedule.creator?.full_name || "Pembuat jadwal"}
                    </strong>
                    ) yang dapat menambahkan Work Report dan menandai pekerjaan selesai.
                  </p>
                )}
              </section>

              {/* Form Tambah Log Work Report (Hanya PIC) */}
              {isSelectedPic && (
                <section className="rounded-[16px] border border-line bg-card p-4 sm:p-5">
                  <h3 className="text-sm font-extrabold text-ink">
                    Tambah Log Work Report ({selectedReports.length + 1})
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Catat jam kerja, deskripsi progres, dan minimal 1 foto dokumentasi (tanpa input item/barang).
                  </p>

                  {formError && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-[10px] bg-err px-3.5 py-2.5 text-xs font-semibold text-nt"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <form onSubmit={(e) => void handleAddReport(e)} className="mt-4 space-y-3.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor="wr-start" className="block text-xs font-bold text-ink">
                          Jam Mulai Kerja (WIB)
                        </label>
                        <input
                          id="wr-start"
                          type="datetime-local"
                          required
                          value={workStart}
                          onChange={(e) => setWorkStart(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-xs font-semibold text-ink focus:border-pr focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="wr-end" className="block text-xs font-bold text-ink">
                          Jam Selesai Kerja (WIB)
                        </label>
                        <input
                          id="wr-end"
                          type="datetime-local"
                          required
                          value={workEnd}
                          onChange={(e) => setWorkEnd(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-xs font-semibold text-ink focus:border-pr focus:outline-none"
                        />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-ink">Durasi Kerja</span>
                        <div className="mt-1 flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-line bg-soft/60 px-3 text-xs font-extrabold text-ink">
                          <Clock className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                          <span>
                            {computedDurationMinutes
                              ? formatDurationMinutes(computedDurationMinutes)
                              : "Rentang tidak valid"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="wr-summary" className="block text-xs font-bold text-ink">
                        Deskripsi Pekerjaan <span className="text-red-600">*</span>
                      </label>
                      <textarea
                        id="wr-summary"
                        rows={3}
                        required
                        placeholder="Jelaskan progres atau pekerjaan yang sudah diselesaikan pada sesi ini (min. 10 karakter)..."
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                        className="mt-1 w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="wr-result" className="block text-xs font-bold text-ink">
                          Status Hasil Sesi Ini
                        </label>
                        <select
                          id="wr-result"
                          value={resultStatus}
                          onChange={(e) => setResultStatus(e.target.value as ReportResultStatus)}
                          className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-xs font-semibold text-ink focus:border-pr focus:outline-none"
                        >
                          <option value="tuntas">Tuntas</option>
                          <option value="sebagian">Sebagian (Berlanjut)</option>
                          <option value="perlu_kunjungan_ulang">Perlu Kunjungan Ulang</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="wr-issues" className="block text-xs font-bold text-ink">
                          Kendala Lapangan (Opsional)
                        </label>
                        <input
                          id="wr-issues"
                          type="text"
                          placeholder="Contoh: Akses ruangan server menunggu izin gedung"
                          value={issuesFound}
                          onChange={(e) => setIssuesFound(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-[10px] border border-ctrl-border bg-field px-3 py-2 text-xs text-ink focus:border-pr focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Foto Dokumentasi (Wajib Minimal 1) */}
                    <div>
                      <span className="block text-xs font-bold text-ink">
                        Foto Dokumentasi <span className="text-red-600">*</span> (min. 1 foto, maks 3 MB)
                      </span>
                      <div className="mt-2">
                        <PrivateThumbnailGrid
                          paths={photoPaths}
                          bucket="receipts-and-reports"
                          onRemove={(path) =>
                            setPhotoPaths((prev) => prev.filter((p) => p !== path))
                          }
                          uploadSlot={
                            <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed border-ctrl-border bg-field text-center text-[11px] font-bold text-muted transition-colors hover:border-pr hover:text-ink">
                              <Camera className="h-4 w-4 text-pr-text" aria-hidden="true" />
                              <span>{uploadingPhoto ? "Mengunggah..." : "Tambah Foto"}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                disabled={uploadingPhoto}
                                onChange={(e) => void handlePhotoUpload(e)}
                                className="sr-only"
                              />
                            </label>
                          }
                        />
                      </div>
                    </div>

                    {/* Berita Acara (Opsional) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line bg-field p-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink">Berita Acara (Opsional)</p>
                        <p className="truncate text-[11px] text-muted">
                          {documentPath ? documentPath.split("/").pop() : "PDF atau foto berita acara jika ada"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {documentPath && (
                          <button
                            type="button"
                            onClick={() => setDocumentPath(null)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] border border-line bg-card text-muted hover:text-red-600"
                            aria-label="Hapus berita acara"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft">
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{uploadingDoc ? "Mengunggah..." : "Unggah Berkas"}</span>
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            disabled={uploadingDoc}
                            onChange={(e) => void handleDocUpload(e)}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end border-t border-line pt-3">
                      <button
                        type="submit"
                        disabled={submitting || uploadingPhoto || uploadingDoc}
                        className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        {submitting ? "Menyimpan..." : "Simpan Log Work Report"}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* Riwayat Log Work Report (Array / Harian) */}
              <section className="rounded-[16px] border border-line bg-card p-4 sm:p-5">
                <h3 className="text-sm font-extrabold text-ink">
                  Riwayat Log Work Report ({selectedReports.length})
                </h3>
                {selectedReports.length === 0 ? (
                  <p className="mt-2 text-xs text-muted">
                    Belum ada catatan Work Report untuk pekerjaan ini.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {selectedReports.map((rep, idx) => {
                      const resMeta = getResultMeta(rep.result_status);
                      const logNumber = selectedReports.length - idx;
                      return (
                        <article
                          key={rep.id}
                          className="rounded-[14px] border border-line bg-field p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-pr/20 px-2.5 py-0.5 text-[11px] font-extrabold text-pr-text">
                                Log #{logNumber}
                              </span>
                              <span className="text-xs font-bold text-ink">
                                {formatDateTimeWIB(rep.actual_start)} -{" "}
                                {formatDateTimeWIB(rep.actual_end)}
                              </span>
                              <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-muted">
                                Durasi: {formatDurationMinutes(rep.duration_minutes)}
                              </span>
                            </div>
                            <StatusPill tone={resMeta.tone}>{resMeta.label}</StatusPill>
                          </div>

                          <p className="whitespace-pre-wrap text-xs text-ink">{rep.summary}</p>

                          {rep.issues_found && (
                            <p className="text-[11px] text-muted">
                              <strong className="text-ink">Kendala:</strong> {rep.issues_found}
                            </p>
                          )}

                          {rep.contributors && rep.contributors.length > 0 && (
                            <p className="flex items-center gap-1.5 text-[11px] text-muted">
                              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                Tim: {rep.contributors.map((c) => c.full_name).join(", ")}
                              </span>
                            </p>
                          )}

                          {rep.photo_paths && rep.photo_paths.length > 0 && (
                            <PrivateThumbnailGrid
                              paths={rep.photo_paths}
                              bucket="receipts-and-reports"
                              compact
                            />
                          )}

                          {rep.document_path && (
                            <button
                              type="button"
                              onClick={() =>
                                void openPrivateAttachment(
                                  "receipts-and-reports",
                                  rep.document_path!
                                )
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-ctrl-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-ink hover:bg-soft"
                            >
                              <FileText className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                              Buka Berita Acara
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
