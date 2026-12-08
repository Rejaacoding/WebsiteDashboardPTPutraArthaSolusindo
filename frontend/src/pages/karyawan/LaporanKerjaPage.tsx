import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Upload, X, CheckCircle2, FileText } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { toLocalDateTimeInput } from "../../lib/format";
import { openPrivateAttachment, uploadPrivateAttachment } from "../../lib/storage";
import type { ReportResultStatus, WorkReportItem, WorkScheduleItem } from "../../types/api";

export function LaporanKerjaPage() {
  const [approvedSchedules, setApprovedSchedules] = useState<WorkScheduleItem[]>([]);
  const [completedSchedules, setCompletedSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // State Modal W4 (Tandai Selesai & Edit Jam Aktual)
  const [w4Schedule, setW4Schedule] = useState<WorkScheduleItem | null>(null);
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [completing, setCompleting] = useState(false);

  // State Form W5 (Work Report)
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
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat data pekerjaan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setW4Schedule(null);
    }
    if (w4Schedule) {
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }
  }, [w4Schedule]);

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

  const isW4TimeChanged = useMemo(() => {
    if (!w4Schedule || !actualStart || !actualEnd) return false;
    const planStart = new Date(w4Schedule.planned_start).getTime();
    const planEnd = new Date(w4Schedule.planned_end).getTime();
    const actStart = new Date(actualStart).getTime();
    const actEnd = new Date(actualEnd).getTime();
    return Math.abs(planStart - actStart) > 60_000 || Math.abs(planEnd - actEnd) > 60_000;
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
            actual_change_reason: isW4TimeChanged ? changeReason : undefined,
          }),
        }
      );
      const finishedId = w4Schedule.id;
      setW4Schedule(null);
      setSuccessMessage(res.message);
      await loadData();
      selectScheduleForW5(finishedId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal menandai jadwal selesai.");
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
      const uploaded = await uploadPrivateAttachment(file, "receipts-and-reports", "reports");
      setPhotoPaths((prev) => [...prev, uploaded.path]);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengunggah foto dokumentasi.");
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
      const uploaded = await uploadPrivateAttachment(file, "receipts-and-reports", "reports");
      setDocumentPath(uploaded.path);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengunggah berita acara.");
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
        setPhotoPaths([]);
        setDocumentPath(null);
      }
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal menyimpan Work Report.");
    } finally {
      setSubmitting(false);
    }
  }

  const submittedScheduleIds = useMemo(
    () => new Set(reports.filter((r) => r.status !== "draft").map((r) => r.schedule_id)),
    [reports]
  );

  const eligibleW5Schedules = useMemo(
    () => completedSchedules.filter((s) => !submittedScheduleIds.has(s.id)),
    [completedSchedules, submittedScheduleIds]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Penyelesaian Pekerjaan (W4) & Work Report (W5)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Tandai jadwal yang disetujui selesai terlebih dahulu (W4), lalu lengkapi Work Report dengan minimal 1 foto dokumentasi (W5).
        </p>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successMessage}
        </div>
      )}

      {/* Bagian 1: W4 Jadwal Disetujui yang Siap Ditandai Selesai */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          1. Jadwal Aktif Siap Ditandai Selesai (W4)
        </h2>
        {loading ? (
          <p className="mt-3 text-sm text-slate-500">Memuat jadwal disetujui...</p>
        ) : approvedSchedules.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Tidak ada jadwal berstatus approved yang menunggu penyelesaian.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {approvedSchedules.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-500">
                    {item.client_location} | {item.category}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openW4Modal(item)}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Tandai Selesai & Edit Jam (W4)
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bagian 2: W5 Form Work Report (Terkunci sebelum W4 selesai) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          2. Formulir Work Report (W5)
        </h2>

        {eligibleW5Schedules.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            Formulir Work Report terkunci hingga minimal satu jadwal ditandai selesai melalui langkah W4 di atas.
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveReport(true);
            }}
            className="mt-4 space-y-4"
          >
            <div>
              <label htmlFor="w5-schedule" className="block text-sm font-medium text-slate-700">
                Pilih Jadwal Selesai
              </label>
              <select
                id="w5-schedule"
                required
                value={selectedScheduleId}
                onChange={(e) => selectScheduleForW5(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
                <option value="">-- Pilih jadwal --</option>
                {eligibleW5Schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} - {s.client_location}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700">Status Hasil Pekerjaan</span>
              <div className="mt-2 flex flex-wrap gap-3">
                {[
                  { value: "tuntas", label: "Tuntas" },
                  { value: "sebagian", label: "Sebagian" },
                  { value: "perlu_kunjungan_ulang", label: "Perlu Kunjungan Ulang" },
                ].map((opt) => (
                  <label
                    key={opt.value}
                    className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="result-status"
                      value={opt.value}
                      checked={resultStatus === opt.value}
                      onChange={() => setResultStatus(opt.value as ReportResultStatus)}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="w5-summary" className="block text-sm font-medium text-slate-700">
                Ringkasan Hasil Pekerjaan
              </label>
              <textarea
                id="w5-summary"
                rows={3}
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Jelaskan perangkat terpasang, konfigurasi, dan hasil pengujian lapangan..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="w5-tech" className="block text-sm font-medium text-slate-700">
                  Catatan Teknis (Opsional)
                </label>
                <input
                  id="w5-tech"
                  type="text"
                  value={technicalNotes}
                  onChange={(e) => setTechnicalNotes(e.target.value)}
                  placeholder="IP perangkat, topologi, atau serial number"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="w5-issues" className="block text-sm font-medium text-slate-700">
                  Kendala Lapangan (Opsional)
                </label>
                <input
                  id="w5-issues"
                  type="text"
                  value={issuesFound}
                  onChange={(e) => setIssuesFound(e.target.value)}
                  placeholder="Kosongkan jika berjalan lancar"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4">
                <label htmlFor="w5-photo" className="block text-sm font-medium text-slate-700">
                  Foto Dokumentasi (Wajib min. 1 foto, JPG/PNG/PDF maks 3 MB)
                </label>
                <input
                  id="w5-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  disabled={uploading}
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white"
                />
                {photoPaths.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-xs">
                    {photoPaths.map((path, idx) => (
                      <li key={path} className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => void openPrivateAttachment("receipts-and-reports", path)}
                          className="cursor-pointer truncate text-left font-medium text-orange-700 underline"
                        >
                          Foto #{idx + 1} ({path.split("/").pop()})
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus foto ${idx + 1}`}
                          onClick={() => setPhotoPaths((prev) => prev.filter((p) => p !== path))}
                          className="cursor-pointer text-slate-400 hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-4">
                <label htmlFor="w5-doc" className="block text-sm font-medium text-slate-700">
                  Berita Acara / Dokumen Pendukung (Opsional)
                </label>
                <input
                  id="w5-doc"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  disabled={uploading}
                  onChange={(e) => void handleDocumentUpload(e)}
                  className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-800"
                />
                {documentPath && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => void openPrivateAttachment("receipts-and-reports", documentPath)}
                      className="cursor-pointer inline-flex items-center gap-1 truncate font-medium text-slate-800 underline"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      {documentPath.split("/").pop()}
                    </button>
                    <button
                      type="button"
                      aria-label="Hapus berita acara"
                      onClick={() => setDocumentPath(null)}
                      className="cursor-pointer text-slate-400 hover:text-red-600"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={submitting || uploading || !selectedScheduleId}
                onClick={() => void handleSaveReport(false)}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Simpan Draft
              </button>
              <button
                type="submit"
                disabled={submitting || uploading || !selectedScheduleId}
                className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Mengirim..." : "Kirim Work Report"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Bagian 3: Riwayat Work Report */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Riwayat Work Report</h2>
        {reports.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada Work Report tersimpan.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {reports.map((report) => (
              <div key={report.id} className="rounded-lg border border-slate-200 p-4 text-sm space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">
                    {report.schedule?.title || "Pekerjaan Lapangan"}
                  </h3>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-semibold ${
                      report.status === "reviewed"
                        ? "bg-emerald-100 text-emerald-800"
                        : report.status === "draft"
                        ? "bg-slate-100 text-slate-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {report.status === "reviewed"
                      ? "Sudah Ditinjau"
                      : report.status === "draft"
                      ? "Draft"
                      : "Terkirim"}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Hasil: <strong>{report.result_status || "tuntas"}</strong> | Lokasi:{" "}
                  {report.schedule?.client_location || "-"}
                </p>
                <p className="text-slate-700">{report.summary}</p>
                {Array.isArray(report.photo_paths) && report.photo_paths.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {report.photo_paths.map((path, idx) => (
                      <button
                        key={path}
                        type="button"
                        onClick={() => void openPrivateAttachment("receipts-and-reports", path)}
                        className="cursor-pointer rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-orange-700 hover:bg-slate-100"
                      >
                        Lihat Foto #{idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal W4: Tandai Pekerjaan Selesai & Edit Jam Aktual */}
      {w4Schedule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="w4-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="w4-modal-title" className="text-lg font-bold text-slate-900">
                  Tandai Pekerjaan Selesai (W4)
                </h2>
                <p className="text-xs text-slate-500">
                  {w4Schedule.title} - {w4Schedule.client_location}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal W4"
                onClick={() => setW4Schedule(null)}
                className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCompleteW4} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="w4-start" className="block text-sm font-medium text-slate-700">
                    Waktu Mulai Aktual
                  </label>
                  <input
                    id="w4-start"
                    type="datetime-local"
                    required
                    value={actualStart}
                    onChange={(e) => setActualStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="w4-end" className="block text-sm font-medium text-slate-700">
                    Waktu Selesai Aktual
                  </label>
                  <input
                    id="w4-end"
                    type="datetime-local"
                    required
                    value={actualEnd}
                    onChange={(e) => setActualEnd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {isW4TimeChanged && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <label htmlFor="w4-reason" className="block text-sm font-medium text-amber-900">
                    Alasan Perubahan Jam Aktual (Wajib)
                  </label>
                  <input
                    id="w4-reason"
                    type="text"
                    required
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                    placeholder="Contoh: Menunggu teknisi gedung membuka akses panel"
                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setW4Schedule(null)}
                  className="cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={completing}
                  className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {completing ? "Menyimpan..." : "Simpan & Lanjut ke Work Report"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}