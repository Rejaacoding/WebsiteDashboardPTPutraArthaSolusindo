import { clearFormDraft, loadFormDraft, saveFormDraft } from "../../lib/activityPersistence";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useLocation } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  MapPin,
  Save,
  Send,
  Upload,
  X,
  Lock,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { PanicAlertModal } from "../../components/ui/PanicAlertModal";
import { MascotSprite } from "../../components/ui/MascotSprite";
import { PageHeader } from "../../components/ui/PageHeader";
import { PrivateThumbnailGrid } from "../../components/ui/PrivateThumbnailGrid";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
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

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function validateAttachmentFile(file: File): string | null {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
    return "Format berkas harus JPG, PNG, WEBP, atau PDF.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "Ukuran berkas melebihi batas maksimum 3 MB.";
  }
  return null;
}

function formatOverdueDuration(diffMs: number): string {
  const totalMinutes = Math.round(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} jam ${minutes} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${minutes} menit`;
}

function formatCompactOverdue(diffMs: number): string {
  const totalMinutes = Math.round(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `+${hours}j ${minutes}m`;
  if (hours > 0) return `+${hours}j`;
  return `+${minutes}m`;
}

function resultLabel(status?: ReportResultStatus): string {
  switch (status) {
    case "sebagian":
      return "Sebagian";
    case "perlu_kunjungan_ulang":
      return "Perlu kunjungan ulang";
    default:
      return "Tuntas";
  }
}

function extractFileName(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

export function LaporanKerjaPage() {
  const location = useLocation();
  const initialScheduleIdRef = useRef<string | undefined>(
    (location.state as { completedScheduleId?: string } | null)
      ?.completedScheduleId
  );

  const [approvedSchedules, setApprovedSchedules] = useState<
    WorkScheduleItem[]
  >([]);
  const [completedSchedules, setCompletedSchedules] = useState<
    WorkScheduleItem[]
  >([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // W4 Modal: Tandai Pekerjaan Selesai
  const [w4Schedule, setW4Schedule] = useState<WorkScheduleItem | null>(null);
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [w4Error, setW4Error] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  // W5 Form: Work Report
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [summary, setSummary] = useState("");
  const [resultStatus, setResultStatus] =
    useState<ReportResultStatus>("tuntas");
  const [technicalNotes, setTechnicalNotes] = useState("");
  const [issuesFound, setIssuesFound] = useState("");
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [documentPath, setDocumentPath] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  // Success popup modal
  const [submittedTitle, setSubmittedTitle] = useState<string | null>(null);
  const [lockedAlert, setLockedAlert] = useState<WorkScheduleItem | null>(null);
  const [duplicateReportInfo, setDuplicateReportInfo] = useState<{ title: string; message: string } | null>(null);
  const reportDraftKey = "pas_draft_work_report";
  const [reportDraftReady, setReportDraftReady] = useState(false);

  useEffect(() => {
    const saved = loadFormDraft<{
      selectedScheduleId?: string;
      summary?: string;
      resultStatus?: "tuntas" | "sebagian" | "perlu_kunjungan_ulang";
      technicalNotes?: string;
      issuesFound?: string;
      photoPaths?: string[];
      documentPath?: string | null;
    }>(reportDraftKey);
    if (saved) {
      if (saved.selectedScheduleId) setSelectedScheduleId(saved.selectedScheduleId);
      if (saved.summary) setSummary(saved.summary);
      if (saved.resultStatus) setResultStatus(saved.resultStatus);
      if (saved.technicalNotes) setTechnicalNotes(saved.technicalNotes);
      if (saved.issuesFound) setIssuesFound(saved.issuesFound);
      if (Array.isArray(saved.photoPaths)) setPhotoPaths(saved.photoPaths);
      if (saved.documentPath !== undefined) setDocumentPath(saved.documentPath);
    }
    setReportDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!reportDraftReady) return;
    if (!summary && !technicalNotes && !issuesFound && photoPaths.length === 0 && !documentPath) {
      clearFormDraft(reportDraftKey);
      return;
    }
    saveFormDraft(reportDraftKey, {
      selectedScheduleId,
      summary,
      resultStatus,
      technicalNotes,
      issuesFound,
      photoPaths,
      documentPath,
    });
  }, [reportDraftReady, selectedScheduleId, summary, resultStatus, technicalNotes, issuesFound, photoPaths, documentPath]);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | "unsupported">(() => (
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  ));

  const applyDraftToForm = useCallback(
    (scheduleId: string, existingReports: WorkReportItem[]) => {
      setSelectedScheduleId(scheduleId);
      setSummaryError(null);
      setPhotoError(null);
      setDocError(null);
      const draft = existingReports.find(
        (r) => r.schedule_id === scheduleId && r.status === "draft"
      );
      if (draft) {
        setSummary(draft.summary);
        setResultStatus(draft.result_status || "tuntas");
        setTechnicalNotes(draft.technical_notes || "");
        setIssuesFound(draft.issues_found || "");
        setPhotoPaths(Array.isArray(draft.photo_paths) ? draft.photo_paths : []);
        setDocumentPath(draft.document_path || null);
      } else {
        setSummary("");
        setResultStatus("tuntas");
        setTechnicalNotes("");
        setIssuesFound("");
        setPhotoPaths([]);
        setDocumentPath(null);
      }
    },
    []
  );

  const loadData = useCallback(
    async (preferredScheduleId?: string) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const [approvedRes, completedRes, reportRes] = await Promise.all([
          apiRequest<{ data: WorkScheduleItem[] }>(
            "/api/schedules?status=approved"
          ),
          apiRequest<{ data: WorkScheduleItem[] }>(
            "/api/schedules?status=completed"
          ),
          apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        ]);
        const completedList = completedRes.data || [];
        const reportList = reportRes.data || [];
        setApprovedSchedules(approvedRes.data || []);
        setCompletedSchedules(completedList);
        setReports(reportList);

        const submittedIds = new Set(
          reportList
            .filter((r) => r.status !== "draft")
            .map((r) => r.schedule_id)
        );
        const pendingW5 = completedList.filter((s) => !submittedIds.has(s.id));

        const targetId =
          preferredScheduleId &&
          pendingW5.some((s) => s.id === preferredScheduleId)
            ? preferredScheduleId
            : selectedScheduleId &&
                pendingW5.some((s) => s.id === selectedScheduleId)
              ? selectedScheduleId
              : pendingW5[0]?.id || "";

        if (targetId && targetId !== selectedScheduleId) {
          applyDraftToForm(targetId, reportList);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Gagal memuat data pekerjaan."
        );
      } finally {
        setLoading(false);
      }
    },
    [applyDraftToForm, selectedScheduleId]
  );

  useEffect(() => {
    const preferred = initialScheduleIdRef.current;
    initialScheduleIdRef.current = undefined;
    void loadData(preferred);
    // Run initial fetch once on mount, using optional navigation state schedule ID.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openW4Modal(schedule: WorkScheduleItem) {
    if (Date.now() < new Date(schedule.planned_end).getTime()) return;
    setW4Schedule(schedule);
    setActualStart(toLocalDateTimeInput(schedule.planned_start));
    setActualEnd(toLocalDateTimeInput(schedule.planned_end));
    setChangeReason("");
    setW4Error(null);
  }

  const w4DiffInfo = useMemo(() => {
    if (!w4Schedule || !actualStart || !actualEnd) {
      return { isTimeChanged: false, overdueMs: 0, invalidRange: false };
    }
    const planStart = new Date(w4Schedule.planned_start).getTime();
    const planEnd = new Date(w4Schedule.planned_end).getTime();
    const actStart = new Date(fromLocalDateTimeInputToWIB(actualStart)).getTime();
    const actEnd = new Date(fromLocalDateTimeInputToWIB(actualEnd)).getTime();
    if (Number.isNaN(actStart) || Number.isNaN(actEnd)) {
      return { isTimeChanged: false, overdueMs: 0, invalidRange: false };
    }
    const invalidRange = actEnd <= actStart;
    const isTimeChanged =
      Math.abs(planStart - actStart) > 60_000 ||
      Math.abs(planEnd - actEnd) > 60_000;
    const overdueMs = actEnd - planEnd > 60_000 ? actEnd - planEnd : 0;
    return { isTimeChanged, overdueMs, invalidRange };
  }, [w4Schedule, actualStart, actualEnd]);

  async function handleCompleteW4(event: FormEvent) {
    event.preventDefault();
    if (!w4Schedule) return;

    if (!actualStart || !actualEnd) {
      setW4Error("Waktu mulai dan waktu selesai aktual wajib diisi.");
      return;
    }
    if (w4DiffInfo.invalidRange) {
      setW4Error("Waktu selesai aktual harus lebih akhir daripada waktu mulai.");
      return;
    }
    if (w4DiffInfo.isTimeChanged && !changeReason.trim()) {
      setW4Error(
        "Alasan perubahan wajib diisi karena waktu aktual berbeda dari rencana."
      );
      return;
    }

    setCompleting(true);
    setW4Error(null);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/schedules/${w4Schedule.id}/complete`,
        {
          method: "PATCH",
          body: JSON.stringify({
            actual_start: fromLocalDateTimeInputToWIB(actualStart),
            actual_end: fromLocalDateTimeInputToWIB(actualEnd),
            actual_change_reason: w4DiffInfo.isTimeChanged
              ? changeReason.trim()
              : undefined,
          }),
        }
      );
      const finishedId = w4Schedule.id;
      setW4Schedule(null);
      setSuccessMessage(res.message);
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadData(finishedId);
    } catch (err) {
      setW4Error(
        err instanceof Error ? err.message : "Gagal menandai jadwal selesai."
      );
    } finally {
      setCompleting(false);
    }
  }

  async function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const validationErr = validateAttachmentFile(file);
    if (validationErr) {
      setPhotoError(validationErr);
      return;
    }

    setUploadingPhoto(true);
    setPhotoError(null);
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "receipts-and-reports",
        "reports"
      );
      setPhotoPaths((prev) => [...prev, uploaded.path]);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : "Gagal mengunggah foto dokumentasi."
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleDocumentUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const validationErr = validateAttachmentFile(file);
    if (validationErr) {
      setDocError(validationErr);
      return;
    }

    setUploadingDoc(true);
    setDocError(null);
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "receipts-and-reports",
        "reports"
      );
      setDocumentPath(uploaded.path);
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : "Gagal mengunggah berita acara."
      );
    } finally {
      setUploadingDoc(false);
    }
  }

  const submittedScheduleIds = useMemo(
    () =>
      new Set(
        reports.filter((r) => r.status !== "draft").map((r) => r.schedule_id)
      ),
    [reports]
  );
  const eligibleW5Schedules = useMemo(
    () => completedSchedules.filter((s) => !submittedScheduleIds.has(s.id)),
    [completedSchedules, submittedScheduleIds]
  );

  
  useEffect(() => {
    if (notifPermission !== "granted" || typeof window === "undefined" || !("Notification" in window)) {
      return;
    }
    const dueSchedules = [
      ...approvedSchedules.filter((s) => Date.now() >= new Date(s.planned_end).getTime()),
      ...eligibleW5Schedules,
    ];
    for (const sched of dueSchedules) {
      const key = `pas_wr_browser_notified_${sched.id}`;
      try {
        if (sessionStorage.getItem(key)) continue;
        sessionStorage.setItem(key, "1");
        new Notification("Segera isi Work Report", {
          body: `Pekerjaan "${sched.title}" sudah melewati waktu rencana. Segera isi Work Report atau tambah waktu pengerjaan sebelum terkunci otomatis dalam 2 jam.`,
          icon: "/brand/fox-logo-112.png",
        });
      } catch {
        // Abaikan jika browser membatasi Notification constructor
      }
    }
  }, [notifPermission, approvedSchedules, eligibleW5Schedules]);

const selectedScheduleObj = useMemo(
    () =>
      eligibleW5Schedules.find((s) => s.id === selectedScheduleId) || null,
    [eligibleW5Schedules, selectedScheduleId]
  );

  const selectedOverdueMs = useMemo(() => {
    if (!selectedScheduleObj?.actual_end || !selectedScheduleObj.planned_end) {
      return 0;
    }
    const diff =
      new Date(selectedScheduleObj.actual_end).getTime() -
      new Date(selectedScheduleObj.planned_end).getTime();
    return diff > 60_000 ? diff : 0;
  }, [selectedScheduleObj]);

  async function handleSaveReport(submitNow: boolean) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setSummaryError(null);
    setPhotoError(null);

    if (!selectedScheduleId) {
      setErrorMessage("Pilih jadwal kerja yang sudah selesai terlebih dahulu.");
      return;
    }

    let hasValidationError = false;
    if (summary.trim().length < 10) {
      setSummaryError("Ringkasan pekerjaan wajib diisi minimal 10 karakter.");
      hasValidationError = true;
    }
    if (submitNow && photoPaths.length < 1) {
      setPhotoError(
        "Minimal 1 foto dokumentasi wajib diunggah sebelum mengirim Work Report."
      );
      hasValidationError = true;
    }
    if (hasValidationError) return;

    const capturedTitle = selectedScheduleObj?.title || "Pekerjaan Lapangan";
    setSubmitting(true);

    try {
      const res = await apiRequest<{ message: string }>("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          schedule_id: selectedScheduleId,
          summary: summary.trim(),
          result_status: resultStatus,
          technical_notes: technicalNotes.trim() || undefined,
          issues_found: issuesFound.trim() || undefined,
          photo_paths: photoPaths,
          document_path: documentPath,
          submit_now: submitNow,
        }),
      });

      window.dispatchEvent(new Event("pas:data-updated"));

      if (submitNow) {
        setSelectedScheduleId("");
        setSummary("");
        setResultStatus("tuntas");
        setTechnicalNotes("");
        setIssuesFound("");
        setPhotoPaths([]);
        setDocumentPath(null);
        clearFormDraft(reportDraftKey);
        setSubmittedTitle(capturedTitle);
      } else {
        setSuccessMessage(res.message);
      }
      await loadData();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menyimpan Work Report."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Laporan kerja"
        subtitle={
          selectedScheduleObj
            ? `${selectedScheduleObj.title} · ${selectedScheduleObj.client_location}`
            : "Tandai jadwal disetujui sebagai selesai, lalu lengkapi Work Report dan foto dokumentasi."
        }
        mascot="m24"
        actions={
          selectedScheduleObj ? (
            <StatusPill tone="success">Siap dilaporkan</StatusPill>
          ) : approvedSchedules.length > 0 ? (
            <StatusPill tone="accent">
              {approvedSchedules.length} jadwal aktif
            </StatusPill>
          ) : undefined
        }
      />

      {notifPermission === "default" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-pr/30 bg-soft/70 px-4 py-3 text-xs text-ink">
          <p className="font-semibold">
            Aktifkan notifikasi browser agar Anda mendapat pengingat otomatis untuk mengisi Work Report atau menambah waktu sebelum terkunci dalam 2 jam.
          </p>
          <button
            type="button"
            onClick={() => {
              if ("Notification" in window) {
                void Notification.requestPermission().then((perm) => setNotifPermission(perm));
              }
            }}
            className="inline-flex min-h-[38px] shrink-0 items-center rounded-[10px] bg-pr px-3.5 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
          >
            Aktifkan pengingat browser
          </button>
        </div>
      )}

      {errorMessage && (
        <ErrorAlert message={errorMessage} onRetry={() => void loadData()} />
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-[#0d5a2c]/20 bg-ok px-4 py-3 text-sm font-semibold text-okt"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Section 1: Jadwal aktif siap ditandai selesai */}
      <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              1. Jadwal aktif siap ditandai selesai
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Konfirmasi waktu aktual lapangan sebelum mengisi Work Report.
            </p>
          </div>
          <StatusPill tone="accent">{approvedSchedules.length} aktif</StatusPill>
        </div>

        {loading ? (
          <div className="mt-4">
            <LoadingCardSkeleton
              rows={2}
              label="Memuat jadwal disetujui..."
              className="border-0 p-0"
            />
          </div>
        ) : approvedSchedules.length === 0 ? (
          <div className="mt-4">
            <EmptyStateCard
              icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada jadwal disetujui yang menunggu penyelesaian"
              description="Jadwal kerja yang sudah disetujui Direktur akan tampil di sini agar bisa ditandai selesai."
              className="border-dashed bg-field py-7"
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {approvedSchedules.map((item) => {
              const isLocked = nowMs < new Date(item.planned_end).getTime();
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-[14px] border border-line bg-field p-4 transition-colors hover:border-pr"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <StatusPill tone={isLocked ? "info" : "success"}>
                        {isLocked ? "Sedang berlangsung" : "Siap diselesaikan"}
                      </StatusPill>
                      <span className="text-xs font-bold text-muted">
                        {item.category}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-sm font-extrabold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.client_location}</span>
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                      <Clock
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {formatDateTimeWIB(item.planned_start)} sampai{" "}
                        {formatDateTimeWIB(item.planned_end)}
                      </span>
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    {isLocked ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setLockedAlert(item)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-ctrl-border bg-soft/70 px-4 py-2 text-xs font-bold text-muted transition-colors hover:border-pr hover:bg-soft hover:text-ink sm:w-auto"
                        >
                          <Lock className="h-4 w-4" aria-hidden="true" />
                          <span>Work Report dikunci</span>
                        </button>
                        <p className="text-[12px] font-medium text-muted">
                          Terbuka otomatis pada{" "}
                          <strong className="text-ink">
                            {formatDateTimeWIB(item.planned_end)}
                          </strong>
                        </p>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openW4Modal(item)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover sm:w-auto"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>Tandai pekerjaan selesai</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Formulir Work Report */}
      <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-ink">
              2. Formulir Work Report
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Lengkapi ringkasan pekerjaan, status hasil, foto dokumentasi, dan
              berita acara.
            </p>
          </div>
          {eligibleW5Schedules.length > 0 && (
            <StatusPill tone="warning">
              {eligibleW5Schedules.length} menunggu laporan
            </StatusPill>
          )}
        </div>

        {loading ? (
          <div className="mt-4">
            <LoadingCardSkeleton
              rows={4}
              label="Memuat formulir Work Report..."
              className="border-0 p-0"
            />
          </div>
        ) : eligibleW5Schedules.length === 0 ? (
          <div className="mt-4">
            <div
              role="status"
              className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-line bg-field px-5 py-8 text-center"
            >
              <img
                src="/brand/maskotpanik-v2.png"
                alt="Ilustrasi tidak bisa mengisi Work Report"
                width={128}
                height={128}
                className="mx-auto h-auto w-[124px] object-contain"
              />
              <h3 className="mt-3 text-[16px] font-extrabold text-ink">
                Tidak bisa mengisi Work Report
              </h3>
              <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted">
                {approvedSchedules.length > 0
                  ? "Jadwal kerja Anda masih berlangsung atau belum melewati waktu selesai rencana. Tandai pekerjaan selesai terlebih dahulu pada bagian 1 di atas setelah pekerjaan berakhir agar formulir Work Report terbuka."
                  : "Belum ada jadwal kerja yang sudah ditandai selesai. Selesaikan jadwal kerja yang disetujui Direktur terlebih dahulu agar formulir Work Report terbuka."}
              </p>
            </div>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveReport(true);
            }}
            className="mt-5 space-y-5"
          >
            {/* Schedule Selector + Metadata Bar */}
            <div className="rounded-[14px] border border-line bg-field p-4">
              <label
                htmlFor="w5-schedule"
                className="block text-xs font-bold uppercase tracking-wide text-muted"
              >
                Jadwal pekerjaan selesai
              </label>
              <select
                id="w5-schedule"
                required
                value={selectedScheduleId}
                onChange={(e) => applyDraftToForm(e.target.value, reports)}
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-sm font-semibold text-ink focus:border-pr focus:outline-none"
              >
                <option value="">-- Pilih jadwal selesai --</option>
                {eligibleW5Schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} - {s.client_location}
                  </option>
                ))}
              </select>

              {selectedScheduleObj && (
                <div className="mt-4 grid grid-cols-1 gap-4 border-t border-line pt-3.5 sm:grid-cols-3">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-muted">
                      Mulai
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-ink">
                      {formatDateTimeWIB(
                        selectedScheduleObj.actual_start ||
                          selectedScheduleObj.planned_start
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-muted">
                      Selesai Aktual
                    </span>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-ink">
                        {formatDateTimeWIB(
                          selectedScheduleObj.actual_end ||
                            selectedScheduleObj.planned_end
                        )}
                      </p>
                      {selectedOverdueMs > 0 && (
                        <StatusPill tone="warning">
                          {formatCompactOverdue(selectedOverdueMs)}
                        </StatusPill>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-muted">
                      Lokasi
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-ink">
                      {selectedScheduleObj.client_location}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* 2-Column Body */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
              {/* Left Column */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="w5-summary"
                    className="block text-xs font-bold text-ink"
                  >
                    Ringkasan pekerjaan *
                  </label>
                  <textarea
                    id="w5-summary"
                    rows={5}
                    required
                    aria-invalid={Boolean(summaryError)}
                    aria-describedby={
                      summaryError ? "w5-summary-error" : "w5-summary-hint"
                    }
                    value={summary}
                    onChange={(e) => {
                      setSummary(e.target.value);
                      if (summaryError && e.target.value.trim().length >= 10) {
                        setSummaryError(null);
                      }
                    }}
                    placeholder="Jelaskan perangkat terpasang, konfigurasi, dan hasil pengujian lapangan..."
                    className={`mt-1.5 min-h-[140px] w-full rounded-[12px] border bg-field px-3.5 py-2.5 text-sm text-ink focus:outline-none ${
                      summaryError
                        ? "border-[#9a1b1b]"
                        : "border-ctrl-border focus:border-pr"
                    }`}
                  />
                  <p id="w5-summary-hint" className="mt-1 text-xs text-muted">
                    Minimal 10 karakter untuk simpan draft maupun kirim work
                    report.
                  </p>
                  {summaryError && (
                    <p
                      id="w5-summary-error"
                      role="alert"
                      className="mt-1 text-xs font-semibold text-nt"
                    >
                      {summaryError}
                    </p>
                  )}
                </div>

                {/* Custom Radio Group: Hasil */}
                <fieldset>
                  <legend className="block text-xs font-bold text-ink">
                    Hasil pekerjaan
                  </legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(
                      [
                        { value: "tuntas", label: "Tuntas" },
                        { value: "sebagian", label: "Sebagian" },
                        {
                          value: "perlu_kunjungan_ulang",
                          label: "Perlu kunjungan ulang",
                        },
                      ] as const
                    ).map((opt) => {
                      const active = resultStatus === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
                            active
                              ? "border-[#17110c] bg-soft text-ink"
                              : "border-ctrl-border bg-card text-muted hover:bg-field hover:text-ink"
                          }`}
                        >
                          <input
                            type="radio"
                            name="w5-result-status"
                            value={opt.value}
                            checked={active}
                            onChange={() => setResultStatus(opt.value)}
                            className="pas-radio"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div>
                  <label
                    htmlFor="w5-tech"
                    className="block text-xs font-bold text-ink"
                  >
                    Catatan teknis (opsional)
                  </label>
                  <input
                    id="w5-tech"
                    type="text"
                    value={technicalNotes}
                    onChange={(e) => setTechnicalNotes(e.target.value)}
                    placeholder="IP perangkat, topologi, atau serial number"
                    className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="w5-issues"
                    className="block text-xs font-bold text-ink"
                  >
                    Kendala (opsional)
                  </label>
                  <textarea
                    id="w5-issues"
                    rows={3}
                    value={issuesFound}
                    onChange={(e) => setIssuesFound(e.target.value)}
                    placeholder="Kosongkan jika pekerjaan berjalan lancar tanpa kendala"
                    className="mt-1.5 min-h-[96px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink focus:border-pr focus:outline-none"
                  />
                </div>

                <p className="text-xs text-muted">
                  Setelah report terkirim, Anda dapat mengajukan klaim biaya
                  terkait pekerjaan ini di halaman Ajukan klaim.
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      uploadingPhoto ||
                      uploadingDoc ||
                      !selectedScheduleId
                    }
                    onClick={() => void handleSaveReport(false)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>Simpan draft</span>
                  </button>
                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      uploadingPhoto ||
                      uploadingDoc ||
                      !selectedScheduleId
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-5 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {submitting ? "Mengirim..." : "Kirim work report"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Right Column: Foto Dokumentasi + Berita Acara */}
              <div className="flex h-full flex-col gap-4">
                <div className="flex flex-1 flex-col rounded-[16px] border border-line bg-field p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Camera
                        className="h-4 w-4 text-pr-text"
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-extrabold text-ink">
                        Foto dokumentasi
                      </h3>
                    </div>
                    <StatusPill
                      tone={photoPaths.length > 0 ? "success" : "neutral"}
                    >
                      {photoPaths.length} foto
                    </StatusPill>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Wajib min. 1 lampiran untuk kirim · JPG, PNG, WEBP, atau PDF
                    maks 3 MB per file.
                  </p>

                  <div className="mt-3 flex flex-1 flex-col">
                    {photoPaths.length === 0 ? (
                      <label
                        htmlFor="w5-photo"
                        className="flex min-h-[260px] w-full flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-pr/65 bg-card px-6 py-8 text-center transition-colors hover:border-pr hover:bg-soft/45"
                      >
                        <Upload className="h-6 w-6 text-ink" aria-hidden="true" />
                        <span className="text-sm font-bold text-ink">
                          {uploadingPhoto ? "Mengunggah..." : "Unggah"}
                        </span>
                        <input
                          id="w5-photo"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          disabled={uploadingPhoto}
                          onChange={(e) => void handlePhotoUpload(e)}
                          className="sr-only"
                        />
                      </label>
                    ) : (
                      <PrivateThumbnailGrid
                        paths={photoPaths}
                        bucket="receipts-and-reports"
                        onRemove={(path) =>
                          setPhotoPaths((prev) => prev.filter((p) => p !== path))
                        }
                        uploadSlot={
                          <label
                            htmlFor="w5-photo"
                            className="flex aspect-square min-h-[104px] w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[16px] border-2 border-dashed border-pr/65 bg-card p-3 text-center text-xs font-bold text-ink transition-colors hover:border-pr hover:bg-soft/45"
                          >
                            <Upload className="h-5 w-5" aria-hidden="true" />
                            <span>
                              {uploadingPhoto ? "Mengunggah..." : "Unggah"}
                            </span>
                            <input
                              id="w5-photo"
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              disabled={uploadingPhoto}
                              onChange={(e) => void handlePhotoUpload(e)}
                              className="sr-only"
                            />
                          </label>
                        }
                      />
                    )}
                  </div>

                  {photoError && (
                    <p
                      role="alert"
                      className="mt-2.5 text-xs font-semibold text-nt"
                    >
                      {photoError}
                    </p>
                  )}
                </div>

                {/* Berita Acara */}
                <div className="mt-auto rounded-[16px] border border-line bg-field p-4">
                  <div className="flex items-center gap-2">
                    <FileText
                      className="h-4 w-4 text-pr-text"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-extrabold text-ink">
                      Berita acara{" "}
                      <span className="font-semibold text-muted">
                        (opsional)
                      </span>
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Dokumen pendukung atau BAST bertanda tangan (JPG, PNG, WEBP,
                    atau PDF, maks 3 MB).
                  </p>

                  <label
                    htmlFor="w5-doc"
                    className={`mt-3 flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft ${
                      uploadingDoc ? "pointer-events-none opacity-60" : ""
                    }`}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {uploadingDoc
                        ? "Mengunggah dokumen..."
                        : documentPath
                          ? "Ganti dokumen berita acara"
                          : "Unggah berita acara"}
                    </span>
                    <input
                      id="w5-doc"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      disabled={uploadingDoc}
                      onChange={(e) => void handleDocumentUpload(e)}
                      className="sr-only"
                    />
                  </label>

                  {docError && (
                    <p
                      role="alert"
                      className="mt-2 text-xs font-semibold text-nt"
                    >
                      {docError}
                    </p>
                  )}

                  {documentPath && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-[12px] border border-line bg-card px-3 py-2">
                      <button
                        type="button"
                        onClick={() =>
                          void openPrivateAttachment(
                            "receipts-and-reports",
                            documentPath
                          )
                        }
                        className="inline-flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold text-pr-text hover:underline"
                      >
                        <StatusPill tone="warning">PDF/Dokumen</StatusPill>
                        <span className="truncate text-ink">
                          {extractFileName(documentPath)}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus berita acara"
                        onClick={() => setDocumentPath(null)}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-err hover:text-nt"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Section 3: Riwayat Work Report */}
      <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink">
            Riwayat Work Report
          </h2>
          <StatusPill tone="neutral">{reports.length} laporan</StatusPill>
        </div>

        {loading ? (
          <div className="mt-4">
            <LoadingCardSkeleton
              rows={3}
              label="Memuat riwayat laporan..."
              className="border-0 p-0"
            />
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-4">
            <EmptyStateCard
              icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada Work Report tersimpan"
              description="Work report yang disimpan sebagai draft atau sudah dikirim akan tercatat di sini."
              className="border-dashed bg-field py-7"
            />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {reports.map((report) => {
              const statusTone =
                report.status === "reviewed"
                  ? "success"
                  : report.status === "invalid"
                    ? "danger"
                    : report.status === "draft"
                      ? "neutral"
                      : "warning";
              const statusText =
                report.status === "reviewed"
                  ? "Approved · Sudah Ditinjau"
                  : report.status === "invalid"
                    ? "Tidak Valid · Lewat 2 Jam"
                    : report.status === "draft"
                      ? "Draft"
                      : "Terkirim";
              const reportPhotos = Array.isArray(report.photo_paths)
                ? report.photo_paths
                : [];

              return (
                <article
                  key={report.id}
                  className="space-y-3 rounded-[14px] border border-line bg-field p-4 text-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-ink">
                        {report.schedule?.title || "Pekerjaan Lapangan"}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted">
                        Lokasi: {report.schedule?.client_location || "-"} ·
                        Waktu aktual: {formatDateTimeWIB(report.actual_start)}{" "}
                        sampai {formatDateTimeWIB(report.actual_end)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill tone="accent">
                        {resultLabel(report.result_status)}
                      </StatusPill>
                      <StatusPill tone={statusTone}>{statusText}</StatusPill>
                    </div>
                  </div>

                  {(report.submitter?.full_name || (report.contributors && report.contributors.length > 1)) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      {report.submitter?.full_name && (
                        <span>
                          Dikirim oleh: <strong className="text-ink">{report.submitter.full_name}</strong>
                        </span>
                      )}
                      {report.contributors && report.contributors.length > 1 && (
                        <span>
                          Tim kontributor:{" "}
                          <strong className="text-ink">
                            {report.contributors.map((c) => c.full_name).join(", ")}
                          </strong>
                        </span>
                      )}
                    </div>
                  )}

                  <p className="text-sm leading-relaxed text-ink">
                    {report.summary}
                  </p>

                  {report.technical_notes && (
                    <p className="text-xs text-muted">
                      <strong className="text-ink">Catatan teknis:</strong>{" "}
                      {report.technical_notes}
                    </p>
                  )}

                  {report.issues_found && (
                    <p className="text-xs text-muted">
                      <strong className="text-ink">Kendala:</strong>{" "}
                      {report.issues_found}
                    </p>
                  )}

                  {report.director_note && (
                    <div className="rounded-[12px] border border-line bg-card px-3.5 py-2.5 text-xs text-muted">
                      <strong className="text-ink">Catatan Direktur:</strong>{" "}
                      {report.director_note}
                    </div>
                  )}

                  {reportPhotos.length > 0 && (
                    <div className="pt-1">
                      <PrivateThumbnailGrid
                        paths={reportPhotos}
                        bucket="receipts-and-reports"
                      />
                    </div>
                  )}

                  {report.document_path && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void openPrivateAttachment(
                            "receipts-and-reports",
                            report.document_path as string
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        <FileText
                          className="h-4 w-4 text-pr-text"
                          aria-hidden="true"
                        />
                        <span>
                          Lihat Berita Acara (
                          {extractFileName(report.document_path)})
                        </span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* W4 Modal: Tandai Pekerjaan Selesai */}
      <AppModal
        open={Boolean(w4Schedule)}
        onClose={() => setW4Schedule(null)}
        title="Tandai pekerjaan selesai"
        subtitle={
          w4Schedule
            ? `${w4Schedule.title} · ${w4Schedule.client_location}`
            : undefined
        }
        maxWidthClass="max-w-[480px]"
      >
        {w4Schedule && (
          <form onSubmit={handleCompleteW4} className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line bg-field px-3.5 py-3 text-xs text-muted">
              <div className="min-w-0">
                <span className="block font-bold text-ink">
                  Jadwal rencana
                </span>
                <p className="mt-0.5">
                  {formatDateTimeWIB(w4Schedule.planned_start)} sampai{" "}
                  {formatDateTimeWIB(w4Schedule.planned_end)}
                </p>
              </div>
              <MascotSprite frame="m24" size="sm" />
            </div>

            {w4Error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] border border-[#9a1b1b]/20 bg-err px-3.5 py-2.5 text-xs font-semibold text-nt"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{w4Error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="w4-start"
                  className="block text-xs font-bold text-ink"
                >
                  Waktu mulai aktual (WIB)
                </label>
                <input
                  id="w4-start"
                  type="datetime-local"
                  required
                  value={actualStart}
                  onChange={(e) => setActualStart(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="w4-end"
                  className="block text-xs font-bold text-ink"
                >
                  Waktu selesai aktual (WIB)
                </label>
                <input
                  id="w4-end"
                  type="datetime-local"
                  required
                  value={actualEnd}
                  onChange={(e) => setActualEnd(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
            </div>

            {w4DiffInfo.overdueMs > 0 && (
              <div className="flex items-start gap-2.5 rounded-[14px] bg-warn px-3.5 py-3 text-xs text-wat">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-bold">
                    Lewat {formatOverdueDuration(w4DiffInfo.overdueMs)} dari
                    rencana.
                  </p>
                  <p className="mt-0.5">
                    Berikan alasan perubahan jam aktual di bawah agar terekam di
                    Work Report.
                  </p>
                </div>
              </div>
            )}

            {w4DiffInfo.isTimeChanged && (
              <div>
                <label
                  htmlFor="w4-reason"
                  className="block text-xs font-bold text-ink"
                >
                  Alasan perubahan *
                </label>
                <input
                  id="w4-reason"
                  type="text"
                  required
                  aria-describedby="w4-reason-hint"
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Contoh: Menunggu teknisi gedung membuka akses panel"
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
                <p id="w4-reason-hint" className="mt-1 text-xs text-muted">
                  Wajib diisi karena jam aktual berbeda lebih dari 1 menit dari
                  rencana.
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setW4Schedule(null)}
                className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={completing}
                className="min-h-[44px] rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
              >
                {completing ? "Menyimpan..." : "Simpan & isi work report"}
              </button>
            </div>
          </form>
        )}
      </AppModal>

      {/* Modal Peringatan: Work Report masih dikunci */}
      <PanicAlertModal
        open={Boolean(lockedAlert)}
        onClose={() => setLockedAlert(null)}
        title="Tidak bisa mengisi Work Report"
        message={
          lockedAlert ? (
            <>
              Pekerjaan <strong className="text-ink">{lockedAlert.title}</strong>{" "}
              masih berlangsung dan belum mencapai waktu selesai rencana, sehingga
              formulir Work Report belum dapat diisi.
            </>
          ) : (
            ""
          )
        }
        detail={
          lockedAlert ? (
            <div className="space-y-1">
              <p className="font-bold text-ink">{lockedAlert.client_location}</p>
              <p className="text-muted">
                Terbuka otomatis pada{" "}
                <strong className="text-ink">
                  {formatDateTimeWIB(lockedAlert.planned_end)}
                </strong>
                . Setelah terbuka, klik <strong>Tandai pekerjaan selesai</strong>{" "}
                terlebih dahulu untuk membuka formulir Work Report.
              </p>
            </div>
          ) : undefined
        }
        primaryLabel="Mengerti"
      />

      {/* Modal Informasi: Work report sudah dikirim oleh rekan kerja */}
      <AppModal
        open={Boolean(duplicateReportInfo)}
        onClose={() => setDuplicateReportInfo(null)}
        title="Work report sudah dikirim"
        maxWidthClass="max-w-[440px]"
      >
        <div className="pas-pop-modal py-2 text-center">
          <MascotSprite frame="m24" size="xl" className="mx-auto" />
          <p className="mt-2 text-[15px] text-muted">
            {duplicateReportInfo?.message}
          </p>
          <p className="mt-2 text-xs text-muted">
            Riwayat Work Report untuk <strong className="text-ink">{duplicateReportInfo?.title}</strong> kini otomatis tampil pada bagian Riwayat Work Report di bawah.
          </p>
          <button
            type="button"
            onClick={() => setDuplicateReportInfo(null)}
            className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] bg-pr px-4 py-2.5 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover"
          >
            Tutup
          </button>
        </div>
      </AppModal>

      {/* Success Modal: Work report berhasil dikirim */}
      <AppModal
        open={Boolean(submittedTitle)}
        onClose={() => setSubmittedTitle(null)}
        title="Work report berhasil dikirim"
        maxWidthClass="max-w-[440px]"
      >
        <div className="pas-pop-modal py-2 text-center">
          <MascotSprite frame="m24" size="xl" className="mx-auto" />
          <p className="mt-2 text-[15px] text-muted">
            Work report <strong className="text-ink">{submittedTitle}</strong>{" "}
            sudah terkirim ke Direktur untuk ditinjau.
          </p>
          <button
            type="button"
            onClick={() => setSubmittedTitle(null)}
            className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] bg-pr px-4 py-2.5 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover"
          >
            Tutup
          </button>
        </div>
      </AppModal>
    </div>
  );
}
