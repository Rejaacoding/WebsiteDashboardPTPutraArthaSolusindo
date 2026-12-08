import { useEffect, useMemo, useState, type FormEvent } from "react";
import { apiRequest } from "../../lib/api";
import type { WorkReportItem, WorkScheduleItem } from "../../types/api";

function toLocalDateTimeInput(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function LaporanKerjaPage() {
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [summary, setSummary] = useState("");
  const [technicalNotes, setTechnicalNotes] = useState("");
  const [issuesFound, setIssuesFound] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [actualStart, setActualStart] = useState("");
  const [actualEnd, setActualEnd] = useState("");
  const [actualChangeReason, setActualChangeReason] = useState("");

  async function loadData() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [schedRes, reportRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules?status=approved"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      const approvedList = schedRes.data || [];
      setSchedules(approvedList);
      setReports(reportRes.data || []);

      if (approvedList.length > 0 && !selectedScheduleId) {
        const first = approvedList[0];
        setSelectedScheduleId(first.id);
        setActualStart(toLocalDateTimeInput(first.planned_start));
        setActualEnd(toLocalDateTimeInput(first.planned_end));
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat data laporan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  const selectedSchedule = useMemo(
    () => schedules.find((s) => s.id === selectedScheduleId) || null,
    [schedules, selectedScheduleId]
  );

  const isTimeChanged = useMemo(() => {
    if (!selectedSchedule || !actualStart || !actualEnd) return false;
    const planStart = new Date(selectedSchedule.planned_start).getTime();
    const planEnd = new Date(selectedSchedule.planned_end).getTime();
    const actStart = new Date(actualStart).getTime();
    const actEnd = new Date(actualEnd).getTime();
    return Math.abs(planStart - actStart) > 60_000 || Math.abs(planEnd - actEnd) > 60_000;
  }, [selectedSchedule, actualStart, actualEnd]);

  function handleScheduleChange(scheduleId: string) {
    setSelectedScheduleId(scheduleId);
    const target = schedules.find((s) => s.id === scheduleId);
    if (target) {
      setActualStart(toLocalDateTimeInput(target.planned_start));
      setActualEnd(toLocalDateTimeInput(target.planned_end));
      setActualChangeReason("");
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          schedule_id: selectedScheduleId,
          summary,
          technical_notes: technicalNotes || undefined,
          issues_found: issuesFound || undefined,
          evidence_url: evidenceUrl || undefined,
          actual_start: new Date(actualStart).toISOString(),
          actual_end: new Date(actualEnd).toISOString(),
          actual_change_reason: isTimeChanged ? actualChangeReason : undefined,
        }),
      });

      setSuccessMessage(res.message);
      setSummary("");
      setTechnicalNotes("");
      setIssuesFound("");
      setEvidenceUrl("");
      setActualChangeReason("");
      setSelectedScheduleId("");
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengirim laporan kerja.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Laporan Kerja Lapangan (W4 / W5)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Laporkan realisasi hasil pekerjaan dari jadwal yang telah disetujui Direktur.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Formulir Realisasi Pekerjaan</h2>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Memuat daftar jadwal aktif...</p>
        ) : schedules.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            Belum ada jadwal berstatus <strong>approved</strong> yang menunggu laporan kerja.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="report-schedule" className="block text-sm font-medium text-slate-700">
                Pilih Jadwal Disetujui
              </label>
              <select
                id="report-schedule"
                required
                value={selectedScheduleId}
                onChange={(e) => handleScheduleChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
                {schedules.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} - {item.client_location}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="actual-start" className="block text-sm font-medium text-slate-700">
                  Waktu Mulai Aktual
                </label>
                <input
                  id="actual-start"
                  type="datetime-local"
                  required
                  value={actualStart}
                  onChange={(e) => setActualStart(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="actual-end" className="block text-sm font-medium text-slate-700">
                  Waktu Selesai Aktual
                </label>
                <input
                  id="actual-end"
                  type="datetime-local"
                  required
                  value={actualEnd}
                  onChange={(e) => setActualEnd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            {isTimeChanged && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <label
                  htmlFor="change-reason"
                  className="block text-sm font-medium text-amber-900"
                >
                  Alasan Perubahan Jam Realisasi (Wajib karena berbeda dari rencana)
                </label>
                <input
                  id="change-reason"
                  type="text"
                  required
                  value={actualChangeReason}
                  onChange={(e) => setActualChangeReason(e.target.value)}
                  placeholder="Contoh: Menunggu akses ruang server klien dibuka"
                  className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="report-summary" className="block text-sm font-medium text-slate-700">
                Ringkasan Hasil Pekerjaan
              </label>
              <textarea
                id="report-summary"
                rows={3}
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Jelaskan perangkat terpasang, konfigurasi selesai, dan hasil pengujian lapangan..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="technical-notes" className="block text-sm font-medium text-slate-700">
                  Catatan Teknis / Perangkat (Opsional)
                </label>
                <input
                  id="technical-notes"
                  type="text"
                  value={technicalNotes}
                  onChange={(e) => setTechnicalNotes(e.target.value)}
                  placeholder="IP perangkat, topologi, atau serial number"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="issues-found" className="block text-sm font-medium text-slate-700">
                  Kendala Lapangan (Opsional)
                </label>
                <input
                  id="issues-found"
                  type="text"
                  value={issuesFound}
                  onChange={(e) => setIssuesFound(e.target.value)}
                  placeholder="Kosongkan jika berjalan lancar"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="evidence-url" className="block text-sm font-medium text-slate-700">
                Tautan Foto / Berita Acara Dokumentasi (Opsional)
              </label>
              <input
                id="evidence-url"
                type="url"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Mengirim Laporan..." : "Kirim Laporan & Selesaikan Jadwal"}
            </button>
          </form>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Riwayat Laporan Terkirim</h2>
        {reports.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada laporan kerja yang dikirim.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {reports.map((report) => (
              <div
                key={report.id}
                className="rounded-lg border border-slate-200 p-4 text-sm space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">
                    {report.schedule?.title || "Pekerjaan Lapangan"}
                  </h3>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-semibold ${
                      report.status === "reviewed"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {report.status === "reviewed" ? "Sudah Ditinjau Direktur" : "Menunggu Tinjauan"}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Lokasi: {report.schedule?.client_location || "-"}
                </p>
                <p className="text-slate-700">{report.summary}</p>
                {report.director_note && (
                  <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong>Catatan Direktur:</strong> {report.director_note}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}