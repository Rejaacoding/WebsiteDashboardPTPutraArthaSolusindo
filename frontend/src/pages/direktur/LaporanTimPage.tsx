import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ClipboardList, FileText, MapPin, RefreshCw } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PrivateThumbnailGrid } from "../../components/ui/PrivateThumbnailGrid";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { ToastBanner } from "../../components/ui/Toast";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { openPrivateAttachment } from "../../lib/storage";
import type { WorkReportItem } from "../../types/api";

type ReportFilter = "all" | "submitted" | "reviewed";

const FILTER_TABS: { key: ReportFilter; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "submitted", label: "Terkirim" },
  { key: "reviewed", label: "Sudah Ditinjau" },
];

function getResultMeta(status?: WorkReportItem["result_status"]): {
  label: string;
  tone: StatusTone;
} {
  if (status === "sebagian") return { label: "Sebagian", tone: "warning" };
  if (status === "perlu_kunjungan_ulang") {
    return { label: "Perlu kunjungan ulang", tone: "danger" };
  }
  return { label: "Tuntas", tone: "success" };
}

export function LaporanTimPage() {
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "danger";
  } | null>(null);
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
    try {
      await apiRequest(`/api/reports/${reportId}/review`, {
        method: "PATCH",
        body: JSON.stringify({
          director_note: (notesById[reportId] || "").trim() || undefined,
        }),
      });
      setToast({
        message: "Work Report berhasil ditandai sudah ditinjau.",
        tone: "success",
      });
      window.dispatchEvent(new Event("pas:data-updated"));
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
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Work Report Tim Lapangan"
        subtitle="Periksa hasil realisasi pekerjaan lapangan, foto dokumentasi privat, dan catatan kendala teknisi."
        mascot="m4"
        actions={
          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Muat ulang</span>
          </button>
        }
      />

      {errorMessage && (
        <ErrorAlert
          message={errorMessage}
          onRetry={() => void loadReports()}
        />
      )}

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter status work report"
        className="flex w-fit max-w-full flex-wrap items-center gap-1.5 rounded-[14px] bg-soft p-1.5"
      >
        {FILTER_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(tab.key)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors ${
                active ? "bg-pr text-ink" : "text-ink hover:bg-card/70"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  active ? "bg-card/90 text-ink" : "bg-card text-muted"
                }`}
              >
                {counts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <LoadingCardSkeleton rows={4} label="Memuat work report tim..." />
          <LoadingCardSkeleton rows={4} label="Memuat work report tim..." />
        </div>
      ) : filteredReports.length === 0 ? (
        <EmptyStateCard
          icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada Work Report untuk filter ini"
          description={
            statusFilter === "all"
              ? "Laporan pekerjaan yang dikirim oleh teknisi akan muncul di sini."
              : "Pilih filter Semua untuk melihat seluruh Work Report yang sudah dikirim."
          }
          action={
            statusFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className="inline-flex min-h-[44px] items-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                Tampilkan semua laporan
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredReports.map((report) => {
            const resultMeta = getResultMeta(report.result_status);
            const photoPaths = Array.isArray(report.photo_paths)
              ? report.photo_paths
              : [];

            return (
              <article
                key={report.id}
                className="space-y-4 rounded-[18px] border border-line bg-card p-5"
              >
                {/* Report Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <UserAvatar
                      userId={report.submitter?.id}
                      name={report.submitter?.full_name || "Karyawan"}
                      size="md"
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <h2 className="text-base font-extrabold text-ink">
                        {report.schedule?.title || "Laporan Pekerjaan"}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        <span>
                          Pelapor:{" "}
                          <strong className="text-ink">
                            {report.submitter?.full_name || "Karyawan"}
                          </strong>
                          {report.submitter?.jabatan
                            ? ` (${report.submitter.jabatan})`
                            : ""}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{report.schedule?.client_location || "-"}</span>
                        </span>
                        <span>·</span>
                        <span>Dikirim {formatDateTimeWIB(report.created_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={resultMeta.tone}>
                      {resultMeta.label}
                    </StatusPill>
                    <StatusPill
                      tone={
                        report.status === "reviewed"
                          ? "success"
                          : report.status === "invalid"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {report.status === "reviewed"
                        ? "Sudah Ditinjau"
                        : report.status === "invalid"
                          ? "Tidak Valid · Lewat 2 Jam"
                          : "Terkirim"}
                    </StatusPill>
                  </div>
                </div>

                {/* Rekan Kontributor Jadwal */}
                {report.contributors && report.contributors.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-line bg-field px-3.5 py-2.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-[0.04em] text-muted">
                      Tim kontributor ({report.contributors.length}):
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {report.contributors.map((member) => (
                        <span
                          key={member.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pl-1 pr-2.5 text-xs font-bold text-ink"
                        >
                          <UserAvatar
                            userId={member.id}
                            name={member.full_name}
                            size="sm"
                            className="h-6 w-6 border"
                          />
                          <span>{member.full_name}</span>
                          {member.jabatan && (
                            <span className="text-[11px] font-normal text-muted">
                              ({member.jabatan})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {report.status === "invalid" && (
                  <div
                    role="alert"
                    className="rounded-[14px] border border-nt/25 bg-err px-4 py-3 text-xs font-semibold text-nt"
                  >
                    <strong>Work Report Tidak Valid (Otomatis):</strong> Karyawan melewati batas 2 jam setelah rencana waktu selesai tanpa mengisi tambahan waktu maupun Work Report. Segera hubungi pelapor atau perwakilan tim di atas.
                  </div>
                )}

                {/* Summary */}
                <p className="text-sm leading-relaxed text-ink">
                  {report.summary}
                </p>

                {/* Technical notes, issues, and actual duration change reason */}
                {(report.technical_notes ||
                  report.issues_found ||
                  report.actual_change_reason) && (
                  <div className="space-y-2.5">
                    {report.technical_notes && (
                      <div className="rounded-[14px] border border-line bg-field px-4 py-3 text-xs text-muted">
                        <strong className="text-ink">Catatan Teknis:</strong>{" "}
                        {report.technical_notes}
                      </div>
                    )}

                    {report.issues_found && (
                      <div className="rounded-[14px] border border-[#9a1b1b]/20 bg-err px-4 py-3 text-xs text-nt">
                        <strong>Kendala Lapangan:</strong>{" "}
                        {report.issues_found}
                      </div>
                    )}

                    {report.actual_change_reason && (
                      <div className="rounded-[14px] border border-[#6a3800]/20 bg-warn px-4 py-3 text-xs text-wat">
                        <strong>Alasan Perubahan Jam Aktual:</strong>{" "}
                        {report.actual_change_reason}
                      </div>
                    )}
                  </div>
                )}

                {/* Photos & Berita Acara */}
                {(photoPaths.length > 0 || report.document_path) && (
                  <div className="space-y-3 border-t border-line pt-4">
                    {photoPaths.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-bold text-muted">
                          Foto Dokumentasi ({photoPaths.length})
                        </p>
                        <div className={photoPaths.length === 1 ? "max-w-[220px]" : ""}>
                          <PrivateThumbnailGrid
                            paths={photoPaths}
                            bucket="receipts-and-reports"
                            compact={photoPaths.length > 1}
                          />
                        </div>
                      </div>
                    )}

                    {report.document_path && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            void openPrivateAttachment(
                              "receipts-and-reports",
                              report.document_path!
                            )
                          }
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-field px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                        >
                          <FileText
                            className="h-4 w-4 text-pr-text"
                            aria-hidden="true"
                          />
                          <span>Buka Berita Acara</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Director Review Controls */}
                {(report.status === "submitted" || report.status === "invalid") ? (
                  <div className="flex flex-col gap-2.5 border-t border-line pt-4 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label
                        htmlFor={`report-note-${report.id}`}
                        className="block text-xs font-bold text-ink"
                      >
                        Catatan Direktur (opsional)
                      </label>
                      <input
                        id={`report-note-${report.id}`}
                        type="text"
                        value={notesById[report.id] || ""}
                        onChange={(e) =>
                          setNotesById((prev) => ({
                            ...prev,
                            [report.id]: e.target.value,
                          }))
                        }
                        placeholder="Tambahkan catatan tinjauan untuk teknisi..."
                        className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink placeholder:text-placeholder"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={processingId === report.id}
                      onClick={() => void handleReview(report.id)}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-ok-btn px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-ok-btn-hover disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {processingId === report.id
                          ? "Menyimpan..."
                          : "Tandai Sudah Ditinjau"}
                      </span>
                    </button>
                  </div>
                ) : (
                  report.director_note && (
                    <div className="rounded-[14px] border border-line bg-field px-4 py-3 text-xs text-muted">
                      <strong className="text-ink">Catatan Direktur:</strong>{" "}
                      {report.director_note}
                    </div>
                  )
                )}
              </article>
            );
          })}
        </div>
      )}

      <ToastBanner
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />
    </div>
  );
}
