import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  FileText,
  Image as ImageIcon,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { openPrivateAttachment } from "../../lib/storage";
import type { WorkReportItem } from "../../types/api";

type ReportFilter = "all" | "submitted" | "reviewed";

function formatResultLabel(status?: WorkReportItem["result_status"]): string {
  if (status === "sebagian") return "Sebagian";
  if (status === "perlu_kunjungan_ulang") return "Perlu kunjungan ulang";
  return "Tuntas";
}

export function LaporanTimPage() {
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ReportFilter>("all");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: WorkReportItem[] }>("/api/reports");
      setReports((res.data || []).filter((r) => r.status !== "draft"));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat laporan tim."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function handleReview(reportId: string) {
    setProcessingId(reportId);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await apiRequest(`/api/reports/${reportId}/review`, {
        method: "PATCH",
        body: JSON.stringify({ director_note: notesById[reportId] || undefined }),
      });
      setSuccessMessage("Work Report berhasil ditandai sudah ditinjau.");
      await loadReports();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menandai laporan."
      );
    } finally {
      setProcessingId(null);
    }
  }

  const counts = useMemo(() => {
    return {
      all: reports.length,
      submitted: reports.filter((r) => r.status === "submitted").length,
      reviewed: reports.filter((r) => r.status === "reviewed").length,
    };
  }, [reports]);

  const filteredReports = useMemo(() => {
    if (statusFilter === "all") return reports;
    return reports.filter((r) => r.status === statusFilter);
  }, [reports, statusFilter]);

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
            Work Report Tim Lapangan
          </h1>
          <p className="mt-0.5 text-xs text-[#57534E]">
            Periksa hasil realisasi pekerjaan lapangan, foto dokumentasi privat, dan catatan kendala teknisi.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat ulang
          </button>
          <img
            src="/mascots/laporan-tim.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
        </div>
      </div>

      {/* Feedback Banners */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="cursor-pointer rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C]"
          >
            Coba lagi
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#047857]"
        >
          {successMessage}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter status work report">
        {(
          [
            { key: "all", label: `Semua (${counts.all})` },
            { key: "submitted", label: `Terkirim (${counts.submitted})` },
            { key: "reviewed", label: `Sudah Ditinjau (${counts.reviewed})` },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(tab.key)}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-[#C2410C] text-white"
                  : "border border-[#E7E0D8] bg-white text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-xl border border-[#E7E0D8] bg-white"
            />
          ))}
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="rounded-xl border border-[#E7E0D8] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            Belum ada Work Report untuk filter ini.
          </p>
          <p className="mt-1 text-xs text-[#78716C]">
            Laporan pekerjaan yang dikirim oleh teknisi akan muncul di sini.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((report) => (
            <div
              key={report.id}
              className="space-y-3 rounded-xl border border-[#E7E0D8] bg-white p-4"
            >
              {/* Report Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <UserAvatar
                    name={report.submitter?.full_name || "Karyawan"}
                    size="md"
                    className="mt-0.5 shrink-0"
                  />
                  <div>
                    <h2 className="text-base font-bold text-[#1C1917]">
                      {report.schedule?.title || "Laporan Pekerjaan"}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#57534E]">
                      <span>
                        Pelapor:{" "}
                        <strong className="text-[#1C1917]">
                          {report.submitter?.full_name || "Karyawan"}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Hasil:{" "}
                        <strong className="text-[#1C1917]">
                          {formatResultLabel(report.result_status)}
                        </strong>
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#78716C]" aria-hidden="true" />
                        {report.schedule?.client_location || "-"}
                      </span>
                    </div>
                  </div>
                </div>

                <StatusPill
                  tone={report.status === "reviewed" ? "success" : "warning"}
                >
                  {report.status === "reviewed" ? "Sudah Ditinjau" : "Terkirim"}
                </StatusPill>
              </div>

              {/* Summary */}
              <p className="text-sm leading-relaxed text-[#1C1917]">
                {report.summary}
              </p>

              {/* Technical notes & issues */}
              {report.technical_notes && (
                <div className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#57534E]">
                  <strong className="text-[#1C1917]">Catatan Teknis:</strong>{" "}
                  {report.technical_notes}
                </div>
              )}

              {report.issues_found && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                  <strong>Kendala Lapangan:</strong> {report.issues_found}
                </div>
              )}

              {report.actual_change_reason && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#B45309]">
                  <strong>Alasan Perubahan Jam Aktual:</strong>{" "}
                  {report.actual_change_reason}
                </div>
              )}

              {/* Private Attachments (Photos + Berita Acara) */}
              {((Array.isArray(report.photo_paths) && report.photo_paths.length > 0) ||
                report.document_path) && (
                <div className="flex flex-wrap gap-2">
                  {Array.isArray(report.photo_paths) &&
                    report.photo_paths.map((path, idx) => (
                      <button
                        key={path}
                        type="button"
                        onClick={() =>
                          void openPrivateAttachment("receipts-and-reports", path)
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-1.5 text-xs font-semibold text-[#9A3412] transition hover:bg-[#FFEDD5]"
                      >
                        <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Lihat Foto Dokumentasi #{idx + 1}
                      </button>
                    ))}

                  {report.document_path && (
                    <button
                      type="button"
                      onClick={() =>
                        void openPrivateAttachment(
                          "receipts-and-reports",
                          report.document_path!
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC]"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      Buka Berita Acara
                    </button>
                  )}
                </div>
              )}

              {/* Director Review Controls */}
              {report.status === "submitted" ? (
                <div className="flex flex-col gap-2.5 border-t border-[#E7E0D8] pt-3.5 sm:flex-row">
                  <input
                    type="text"
                    aria-label={`Catatan Direktur untuk ${
                      report.schedule?.title || "laporan"
                    }`}
                    value={notesById[report.id] || ""}
                    onChange={(e) =>
                      setNotesById((prev) => ({
                        ...prev,
                        [report.id]: e.target.value,
                      }))
                    }
                    placeholder="Catatan Direktur (opsional)..."
                    className="flex-1 rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={processingId === report.id}
                    onClick={() => void handleReview(report.id)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {processingId === report.id
                      ? "Menyimpan..."
                      : "Tandai Sudah Ditinjau"}
                  </button>
                </div>
              ) : (
                report.director_note && (
                  <div className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#57534E]">
                    <strong className="text-[#1C1917]">Catatan Direktur:</strong>{" "}
                    {report.director_note}
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
