import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import type { WorkReportItem } from "../../types/api";

export function LaporanTimPage() {
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  async function loadReports() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: WorkReportItem[] }>("/api/reports");
      setReports(res.data || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat laporan tim.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReports();
  }, []);

  async function handleReview(reportId: string) {
    setProcessingId(reportId);
    setErrorMessage(null);
    try {
      await apiRequest(`/api/reports/${reportId}/review`, {
        method: "PATCH",
        body: JSON.stringify({ director_note: notesById[reportId] || undefined }),
      });
      await loadReports();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal menandai laporan.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Tinjauan Laporan Kerja Tim (W9)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Periksa hasil realisasi pekerjaan lapangan karyawan dan berikan catatan evaluasi.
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

      {loading ? (
        <p className="text-sm text-slate-500">Memuat daftar laporan masuk...</p>
      ) : reports.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Belum ada laporan kerja lapangan yang dikirim oleh karyawan.
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <div
              key={report.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {report.schedule?.title || "Laporan Pekerjaan"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pelapor: <strong>{report.submitter?.full_name || "Karyawan"}</strong> | Lokasi:{" "}
                    {report.schedule?.client_location || "-"}
                  </p>
                </div>
                <span
                  className={`rounded px-2.5 py-1 text-xs font-semibold ${
                    report.status === "reviewed"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {report.status === "reviewed" ? "Reviewed" : "Submitted"}
                </span>
              </div>

              <p className="text-sm text-slate-700">{report.summary}</p>

              {report.technical_notes && (
                <p className="text-xs text-slate-600">
                  <strong>Catatan Teknis:</strong> {report.technical_notes}
                </p>
              )}

              {report.issues_found && (
                <p className="text-xs text-red-700">
                  <strong>Kendala Lapangan:</strong> {report.issues_found}
                </p>
              )}

              {report.actual_change_reason && (
                <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <strong>Alasan Perubahan Jam Aktual:</strong> {report.actual_change_reason}
                </p>
              )}

              {report.evidence_url && (
                <div>
                  <a
                    href={report.evidence_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-orange-700 underline hover:text-orange-800"
                  >
                    Buka Tautan Dokumentasi Lapangan
                  </a>
                </div>
              )}

              {report.status === "submitted" ? (
                <div className="pt-2 border-t border-slate-100 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    aria-label={`Catatan Direktur untuk ${report.schedule?.title || "laporan"}`}
                    value={notesById[report.id] || ""}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [report.id]: e.target.value }))
                    }
                    placeholder="Catatan Direktur (opsional)..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={processingId === report.id}
                    onClick={() => void handleReview(report.id)}
                    className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {processingId === report.id ? "Menyimpan..." : "Tandai Sudah Ditinjau"}
                  </button>
                </div>
              ) : (
                report.director_note && (
                  <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong>Catatan Direktur:</strong> {report.director_note}
                  </p>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}