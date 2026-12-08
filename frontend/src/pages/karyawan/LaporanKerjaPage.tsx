import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MapPin,
  Save,
  Upload,
  X,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { toLocalDateTimeInput } from "../../lib/format";
import { openPrivateAttachment, uploadPrivateAttachment } from "../../lib/storage";
import type { ReportResultStatus, WorkReportItem, WorkScheduleItem } from "../../types/api";
import { AppModal } from "../../components/ui/AppModal";
import { StatusPill } from "../../components/ui/StatusPill";

function formatOverdueDuration(diffMs: number): string {
  const totalMinutes = Math.round(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} jam ${minutes} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${minutes} menit`;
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

export function LaporanKerjaPage() {
  const [approvedSchedules, setApprovedSchedules] = useState<WorkScheduleItem[]>([]);
  const [completedSchedules, setCompletedSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // State Modal Tandai Pekerjaan Selesai
  const [w4Schedule, setW4Schedule] = useState<WorkScheduleItem | null>(null);
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [completing, setCompleting] = useState(false);

  // State Form Work Report
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [summary, setSummary] = useState("");
  const [resultStatus, setResultStatus] = useState<ReportResultStatus>("tuntas");
  const [technicalNotes, setTechnicalNotes] = useState("");
  const [issuesFound, setIssuesFound] = useState("");
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [documentPath, setDocumentPath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function loadData() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [approvedRes, completedRes, reportRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules?status=approved"),
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules?status=completed"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      const completedList = completedRes.data || [];
      const reportList = reportRes.data || [];
      setApprovedSchedules(approvedRes.data || []);
      setCompletedSchedules(completedList);
      setReports(reportList);

      const submittedIds = new Set(
        reportList.filter((r) => r.status !== "draft").map((r) => r.schedule_id)
      );
      const pendingW5 = completedList.filter((s) => !submittedIds.has(s.id));
      if (pendingW5.length > 0 && !selectedScheduleId) {
        selectScheduleForW5(pendingW5[0].id, reportList);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat data pekerjaan."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  function selectScheduleForW5(scheduleId: string, existingReports = reports) {
    setSelectedScheduleId(scheduleId);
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
  }

  function openW4Modal(schedule: WorkScheduleItem) {
    setW4Schedule(schedule);
    setActualStart(toLocalDateTimeInput(schedule.planned_start));
    setActualEnd(toLocalDateTimeInput(schedule.planned_end));
    setChangeReason("");
    setErrorMessage(null);
  }

  const w4DiffInfo = useMemo(() => {
    if (!w4Schedule || !actualStart || !actualEnd) {
      return { isTimeChanged: false, overdueMs: 0 };
    }
    const planStart = new Date(w4Schedule.planned_start).getTime();
    const planEnd = new Date(w4Schedule.planned_end).getTime();
    const actStart = new Date(actualStart).getTime();
    const actEnd = new Date(actualEnd).getTime();
    if (Number.isNaN(actStart) || Number.isNaN(actEnd)) {
      return { isTimeChanged: false, overdueMs: 0 };
    }
    const isTimeChanged =
      Math.abs(planStart - actStart) > 60_000 || Math.abs(planEnd - actEnd) > 60_000;
    const overdueMs = actEnd - planEnd > 60_000 ? actEnd - planEnd : 0;
    return { isTimeChanged, overdueMs };
  }, [w4Schedule, actualStart, actualEnd]);

  async function handleCompleteW4(event: FormEvent) {
    event.preventDefault();
    if (!w4Schedule) return;
    setCompleting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/schedules/${w4Schedule.id}/complete`,
        {
          method: "PATCH",
          body: JSON.stringify({
            actual_start: new Date(actualStart).toISOString(),
            actual_end: new Date(actualEnd).toISOString(),
            actual_change_reason: w4DiffInfo.isTimeChanged ? changeReason : undefined,
          }),
        }
      );
      const finishedId = w4Schedule.id;
      setW4Schedule(null);
      setSuccessMessage(res.message);
      await loadData();
      selectScheduleForW5(finishedId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menandai jadwal selesai."
      );
    } finally {
      setCompleting(false);
    }
  }

  async function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "receipts-and-reports",
        "reports"
      );
      setPhotoPaths((prev) => [...prev, uploaded.path]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengunggah foto dokumentasi."
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleDocumentUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "receipts-and-reports",
        "reports"
      );
      setDocumentPath(uploaded.path);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengunggah berita acara."
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleSaveReport(submitNow: boolean) {
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          schedule_id: selectedScheduleId,
          summary,
          result_status: resultStatus,
          technical_notes: technicalNotes || undefined,
          issues_found: issuesFound || undefined,
          photo_paths: photoPaths,
          document_path: documentPath,
          submit_now: submitNow,
        }),
      });
      setSuccessMessage(res.message);
      if (submitNow) {
        setSelectedScheduleId("");
        setSummary("");
        setTechnicalNotes("");
        setIssuesFound("");
        setPhotoPaths([]);
        setDocumentPath(null);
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

  const submittedScheduleIds = useMemo(
    () =>
      new Set(reports.filter((r) => r.status !== "draft").map((r) => r.schedule_id)),
    [reports]
  );

  const eligibleW5Schedules = useMemo(
    () => completedSchedules.filter((s) => !submittedScheduleIds.has(s.id)),
    [completedSchedules, submittedScheduleIds]
  );

  const selectedScheduleObj = useMemo(
    () => eligibleW5Schedules.find((s) => s.id === selectedScheduleId) || null,
    [eligibleW5Schedules, selectedScheduleId]
  );

  return (
    <div className="space-y-6 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Penyelesaian Pekerjaan & Work Report
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Tandai jadwal yang disetujui sebagai selesai terlebih dahulu, lalu lengkapi Work Report beserta minimal 1 foto dokumentasi.
          </p>
        </div>
        <img
          src="/mascots/work-report.png"
          alt="Maskot PT Putra Artha Solusindo"
          width={64}
          height={64}
          className="hidden h-16 w-16 shrink-0 object-contain sm:block"
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm text-[#047857]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Bagian 1: Jadwal Aktif Siap Ditandai Selesai */}
      <section className="rounded-xl border border-[#E7E0D8] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1C1917]">
              1. Jadwal aktif siap ditandai selesai
            </h2>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Konfirmasi waktu aktual lapangan sebelum mengisi Work Report.
            </p>
          </div>
          <StatusPill tone="accent">{approvedSchedules.length} aktif</StatusPill>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-[#78716C]">Memuat jadwal disetujui...</p>
        ) : approvedSchedules.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-[#D6CCC2] bg-[#FAF8F6] px-4 py-5 text-center text-sm text-[#78716C]">
            Tidak ada jadwal berstatus disetujui yang menunggu penyelesaian.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {approvedSchedules.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-4 transition-colors hover:border-[#EA580C]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusPill tone="success">Disetujui</StatusPill>
                    <span className="text-xs font-medium text-[#78716C]">
                      {item.category}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-[#1C1917]">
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
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => openW4Modal(item)}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412] sm:w-auto"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Tandai pekerjaan selesai
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bagian 2: Formulir Work Report (2-Column) */}
      <section className="rounded-xl border border-[#E7E0D8] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1C1917]">
              2. Formulir Work Report
            </h2>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Lengkapi ringkasan pekerjaan, status hasil, foto dokumentasi, dan berita acara.
            </p>
          </div>
          {eligibleW5Schedules.length > 0 && (
            <StatusPill tone="warning">
              {eligibleW5Schedules.length} menunggu laporan
            </StatusPill>
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-[#78716C]">Memuat formulir Work Report...</p>
        ) : eligibleW5Schedules.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#D6CCC2] bg-[#FAF8F6] p-6 text-center text-sm text-[#57534E]">
            Formulir Work Report terkunci hingga minimal satu jadwal ditandai selesai melalui langkah 1 di atas.
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveReport(true);
            }}
            className="mt-5 space-y-5"
          >
            {/* Schedule selector */}
            <div className="rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-4">
              <label
                htmlFor="w5-schedule"
                className="block text-xs font-bold uppercase tracking-wide text-[#57534E]"
              >
                Jadwal pekerjaan selesai
              </label>
              <select
                id="w5-schedule"
                required
                value={selectedScheduleId}
                onChange={(e) => selectScheduleForW5(e.target.value)}
                className="mt-1.5 w-full cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm font-medium text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
              >
                <option value="">-- Pilih jadwal selesai --</option>
                {eligibleW5Schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} - {s.client_location}
                  </option>
                ))}
              </select>

              {selectedScheduleObj && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E0D8] pt-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        {selectedScheduleObj.title}
                      </h3>
                      <StatusPill tone="success">Selesai</StatusPill>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#57534E]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#78716C]" aria-hidden="true" />
                        {selectedScheduleObj.client_location}
                      </span>
                      <span>{selectedScheduleObj.category}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#78716C]" aria-hidden="true" />
                        {formatDateTimeWIB(
                          selectedScheduleObj.actual_start || selectedScheduleObj.planned_start
                        )}{" "}
                        -{" "}
                        {formatDateTimeWIB(
                          selectedScheduleObj.actual_end || selectedScheduleObj.planned_end
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2-Column Work Report Body */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
              {/* Left Column: Ringkasan, Hasil Pill Toggle, Catatan Teknis, Kendala, Actions */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="w5-summary"
                    className="block text-sm font-semibold text-[#1C1917]"
                  >
                    Ringkasan pekerjaan *
                  </label>
                  <textarea
                    id="w5-summary"
                    rows={4}
                    required
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Jelaskan perangkat terpasang, konfigurasi, dan hasil pengujian lapangan..."
                    className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#EA580C] focus:outline-none"
                  />
                </div>

                {/* Pill Toggle Hasil */}
                <div>
                  <span className="block text-sm font-semibold text-[#1C1917]">
                    Hasil
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Hasil pekerjaan"
                    className="mt-2 flex flex-wrap gap-2"
                  >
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
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setResultStatus(opt.value)}
                          className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? "bg-[#C2410C] text-white shadow-xs"
                              : "border border-[#D6CCC2] bg-white text-[#57534E] hover:border-[#EA580C] hover:bg-[#FFF7ED] hover:text-[#9A3412]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="w5-tech"
                    className="block text-sm font-semibold text-[#1C1917]"
                  >
                    Catatan teknis (Opsional)
                  </label>
                  <input
                    id="w5-tech"
                    type="text"
                    value={technicalNotes}
                    onChange={(e) => setTechnicalNotes(e.target.value)}
                    placeholder="IP perangkat, topologi, atau serial number"
                    className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#EA580C] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="w5-issues"
                    className="block text-sm font-semibold text-[#1C1917]"
                  >
                    Kendala (Opsional)
                  </label>
                  <textarea
                    id="w5-issues"
                    rows={2}
                    value={issuesFound}
                    onChange={(e) => setIssuesFound(e.target.value)}
                    placeholder="Kosongkan jika pekerjaan berjalan lancar tanpa kendala"
                    className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#EA580C] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-[#E7E0D8] pt-4">
                  <button
                    type="button"
                    disabled={submitting || uploading || !selectedScheduleId}
                    onClick={() => void handleSaveReport(false)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#D6CCC2] bg-white px-4 py-2.5 text-sm font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Save className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
                    Simpan draft
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || uploading || !selectedScheduleId}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#C2410C] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {submitting ? "Mengirim..." : "Kirim work report"}
                  </button>
                </div>
              </div>

              {/* Right Column: Foto Dokumentasi Grid + Berita Acara Card */}
              <div className="space-y-4">
                {/* Foto Dokumentasi Card */}
                <div className="rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Camera className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        Foto dokumentasi
                      </h3>
                    </div>
                    <span className="text-xs font-semibold text-[#57534E]">
                      {photoPaths.length} foto
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#78716C]">
                    Wajib min. 1 foto · JPG, PNG, WebP, atau PDF maks 3 MB.
                  </p>

                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {photoPaths.map((path, idx) => (
                      <div
                        key={path}
                        className="group relative flex flex-col justify-between rounded-lg border border-[#E7E0D8] bg-white p-2.5 shadow-2xs"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void openPrivateAttachment("receipts-and-reports", path)
                          }
                          className="flex cursor-pointer flex-col items-start gap-1.5 text-left"
                        >
                          <div className="flex h-12 w-full items-center justify-center rounded-md bg-orange-50 text-[#C2410C]">
                            <ImageIcon className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <span className="w-full truncate text-xs font-semibold text-[#1C1917] group-hover:text-[#C2410C]">
                            Foto #{idx + 1}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#78716C]">
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            Lihat file
                          </span>
                        </button>

                        <button
                          type="button"
                          aria-label={`Hapus foto ${idx + 1}`}
                          onClick={() =>
                            setPhotoPaths((prev) => prev.filter((p) => p !== path))
                          }
                          className="absolute right-1.5 top-1.5 cursor-pointer rounded-full bg-white/90 p-1 text-[#78716C] shadow-xs hover:bg-red-50 hover:text-red-700"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}

                    <label
                      htmlFor="w5-photo"
                      className={`flex min-h-[104px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D6CCC2] bg-white px-3 py-3 text-center text-xs font-semibold text-[#C2410C] transition-colors hover:border-[#EA580C] hover:bg-orange-50/70 ${
                        uploading ? "pointer-events-none opacity-60" : ""
                      }`}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>{uploading ? "Mengunggah..." : "+ Unggah"}</span>
                      <input
                        id="w5-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        disabled={uploading}
                        onChange={(e) => void handlePhotoUpload(e)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {/* Berita Acara Card */}
                <div className="rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-4">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-[#1C1917]">
                      Berita acara
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-[#78716C]">
                    Opsional · Dokumen pendukung atau BAST bertanda tangan (maks 3 MB).
                  </p>

                  <label
                    htmlFor="w5-doc"
                    className={`mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#D6CCC2] bg-white px-3 py-2.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC] ${
                      uploading ? "pointer-events-none opacity-60" : ""
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5 text-[#57534E]" aria-hidden="true" />
                    <span>
                      {documentPath ? "Ganti dokumen berita acara" : "Unggah berita acara"}
                    </span>
                    <input
                      id="w5-doc"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      disabled={uploading}
                      onChange={(e) => void handleDocumentUpload(e)}
                      className="sr-only"
                    />
                  </label>

                  {documentPath && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#E7E0D8] bg-white px-3 py-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          void openPrivateAttachment(
                            "receipts-and-reports",
                            documentPath
                          )
                        }
                        className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 font-semibold text-[#C2410C] hover:underline"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{documentPath.split("/").pop()}</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus berita acara"
                        onClick={() => setDocumentPath(null)}
                        className="cursor-pointer rounded p-1 text-[#78716C] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Bagian 3: Riwayat Work Report */}
      <section className="rounded-xl border border-[#E7E0D8] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#1C1917]">
            Riwayat Work Report
          </h2>
          <span className="text-xs font-semibold text-[#78716C]">
            {reports.length} laporan
          </span>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-[#78716C]">Memuat riwayat laporan...</p>
        ) : reports.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-[#D6CCC2] bg-[#FAF8F6] px-4 py-6 text-center text-sm text-[#78716C]">
            Belum ada Work Report tersimpan.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {reports.map((report) => {
              const statusTone =
                report.status === "reviewed"
                  ? "success"
                  : report.status === "draft"
                  ? "neutral"
                  : "warning";
              const statusText =
                report.status === "reviewed"
                  ? "Sudah Ditinjau"
                  : report.status === "draft"
                  ? "Draft"
                  : "Terkirim";

              return (
                <div
                  key={report.id}
                  className="space-y-2 rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-[#1C1917]">
                      {report.schedule?.title || "Pekerjaan Lapangan"}
                    </h3>
                    <div className="flex items-center gap-2">
                      <StatusPill tone="accent">
                        {resultLabel(report.result_status)}
                      </StatusPill>
                      <StatusPill tone={statusTone}>{statusText}</StatusPill>
                    </div>
                  </div>

                  <p className="text-xs text-[#57534E]">
                    Lokasi: {report.schedule?.client_location || "-"} · Waktu aktual:{" "}
                    {formatDateTimeWIB(report.actual_start)} -{" "}
                    {formatDateTimeWIB(report.actual_end)}
                  </p>

                  <p className="text-sm text-[#1C1917]">{report.summary}</p>

                  {report.issues_found && (
                    <p className="text-xs text-[#57534E]">
                      <strong className="text-[#1C1917]">Kendala:</strong>{" "}
                      {report.issues_found}
                    </p>
                  )}

                  {report.director_note && (
                    <div className="rounded-lg border border-[#E7E0D8] bg-white px-3 py-2 text-xs text-[#57534E]">
                      <strong className="text-[#1C1917]">Catatan Direktur:</strong>{" "}
                      {report.director_note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {Array.isArray(report.photo_paths) &&
                      report.photo_paths.map((path, idx) => (
                        <button
                          key={path}
                          type="button"
                          onClick={() =>
                            void openPrivateAttachment("receipts-and-reports", path)
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6CCC2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] transition-colors hover:border-[#EA580C] hover:bg-[#FFF7ED]"
                        >
                          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          Lihat Foto #{idx + 1}
                        </button>
                      ))}

                    {report.document_path && (
                      <button
                        type="button"
                        onClick={() =>
                          void openPrivateAttachment(
                            "receipts-and-reports",
                            report.document_path as string
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6CCC2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F1EC]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
                        Lihat Berita Acara
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Tandai Pekerjaan Selesai */}
      <AppModal
        open={Boolean(w4Schedule)}
        onClose={() => setW4Schedule(null)}
        title="Tandai pekerjaan selesai"
        subtitle={
          w4Schedule
            ? `${w4Schedule.title} · ${w4Schedule.client_location}`
            : undefined
        }
      >
        {w4Schedule && (
          <form onSubmit={handleCompleteW4} className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#57534E]">
              <div className="min-w-0">
                <span className="font-semibold text-[#1C1917]">Jadwal rencana: </span>
                {formatDateTimeWIB(w4Schedule.planned_start)} -{" "}
                {formatDateTimeWIB(w4Schedule.planned_end)}
              </div>
              <img
                src="/mascots/selesai-modal.png"
                alt="Maskot PT Putra Artha Solusindo"
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 object-contain"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="w4-start"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Waktu mulai aktual
                </label>
                <input
                  id="w4-start"
                  type="datetime-local"
                  required
                  value={actualStart}
                  onChange={(e) => setActualStart(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="w4-end"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Waktu selesai aktual
                </label>
                <input
                  id="w4-end"
                  type="datetime-local"
                  required
                  value={actualEnd}
                  onChange={(e) => setActualEnd(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
            </div>

            {w4DiffInfo.overdueMs > 0 && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    Selesai melewati rencana ({formatOverdueDuration(w4DiffInfo.overdueMs)})
                  </p>
                  <p className="mt-0.5">
                    Cantumkan alasan perubahan jam aktual agar terekam di Work Report.
                  </p>
                </div>
              </div>
            )}

            {w4DiffInfo.isTimeChanged && (
              <div>
                <label
                  htmlFor="w4-reason"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Alasan perubahan *
                </label>
                <input
                  id="w4-reason"
                  type="text"
                  required
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Contoh: Menunggu teknisi gedung membuka akses panel"
                  className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#E7E0D8] pt-4">
              <button
                type="button"
                onClick={() => setW4Schedule(null)}
                className="cursor-pointer rounded-lg border border-[#D6CCC2] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={completing}
                className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {completing ? "Menyimpan..." : "Simpan & isi work report"}
              </button>
            </div>
          </form>
        )}
      </AppModal>
    </div>
  );
}
