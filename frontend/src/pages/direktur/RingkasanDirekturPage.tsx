import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BarChart3, Download, RefreshCw } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import type { ExpenseClaimItem } from "../../types/api";

interface SummaryResponse {
  queues: {
    pending_schedules: number;
    unreviewed_reports: number;
    pending_claims: number;
    approved_unpaid_claims: number;
  };
  totals: {
    completed_schedules: number;
    active_schedules: number;
    pendingAmount: number;
    approvedUnpaidAmount: number;
    paidAmount: number;
  };
  technicians: Array<{
    name: string;
    completed: number;
    active: number;
  }>;
}

export function RingkasanDirekturPage() {
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<SummaryResponse>("/api/dashboard/summary");
      setSummary(res);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Gagal memuat ringkasan eksekutif."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function handleExportClaimsCsv() {
    setExporting(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims");
      const rows = res.data || [];
      const headers = [
        "Nomor Klaim",
        "Nama Karyawan",
        "Status",
        "Total Diajukan (IDR)",
        "Total Disetujui (IDR)",
        "Bank",
        "No Rekening",
      ];
      const csvLines = [
        headers.join(","),
        ...rows.map((c) => {
          const bank = c.bank_snapshot || c.submitter;
          return [
            `"${c.claim_number}"`,
            `"${(c.submitter?.full_name || "").replace(/"/g, '""')}"`,
            c.status,
            c.total_submitted,
            c.total_approved,
            `"${bank?.bank_name || "-"}"`,
            `"${bank?.bank_account_number || "-"}"`,
          ].join(",");
        }),
      ];

      const blob = new Blob([csvLines.join("\n")], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rekap-klaim-ptpas-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengekspor CSV."
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Ringkasan Eksekutif Operasional"
        subtitle="Pantau antrean persetujuan jadwal, Work Report, dan pencairan klaim tim lapangan."
        mascot="m3"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadSummary()}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-line bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Muat ulang</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportClaimsCsv()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {exporting ? "Menyiapkan CSV..." : "Unduh Rekap Klaim (CSV)"}
              </span>
            </button>
          </div>
        }
      />

      {errorMessage && (
        <ErrorAlert
          message={errorMessage}
          onRetry={() => void loadSummary()}
        />
      )}

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <LoadingCardSkeleton
                key={idx}
                rows={1}
                label="Memuat indikator antrean..."
              />
            ))}
          </div>
          <LoadingCardSkeleton
            rows={4}
            label="Memuat rekapitulasi teknisi..."
          />
        </div>
      ) : !summary ? (
        <EmptyStateCard
          icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
          title="Data ringkasan belum tersedia"
          description="Coba muat ulang untuk mengambil data operasional terbaru."
          action={
            <button
              type="button"
              onClick={() => void loadSummary()}
              className="inline-flex min-h-[44px] items-center rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
            >
              Muat ulang ringkasan
            </button>
          }
        />
      ) : (
        <>
          {/* 4 Queue KPI Link Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              to="/direktur/persetujuan"
              className="group rounded-[18px] border border-line bg-card p-5 transition-colors hover:border-[#17110c] hover:bg-field"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  Jadwal Menunggu
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-ink">
                {summary.queues.pending_schedules}
              </p>
            </Link>

            <Link
              to="/direktur/laporan-tim"
              className="group rounded-[18px] border border-line bg-card p-5 transition-colors hover:border-[#17110c] hover:bg-field"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  Work Report Masuk
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-ink">
                {summary.queues.unreviewed_reports}
              </p>
            </Link>

            <Link
              to="/direktur/klaim"
              className="group rounded-[18px] border border-line bg-card p-5 transition-colors hover:border-[#17110c] hover:bg-field"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  Klaim Tinjauan
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-pr-text">
                {summary.queues.pending_claims}
              </p>
            </Link>

            <Link
              to="/direktur/klaim"
              className="group rounded-[18px] border border-line bg-card p-5 transition-colors hover:border-[#17110c] hover:bg-field"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  Klaim Siap Transfer
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-infot">
                {summary.queues.approved_unpaid_claims}
              </p>
            </Link>
          </div>

          {/* 3 Financial Total Cards */}
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            <div className="rounded-[18px] border border-line bg-card p-5">
              <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                Klaim Menunggu Verifikasi
              </p>
              <p className="mt-2 text-2xl font-extrabold text-ink">
                {formatRupiah(summary.totals.pendingAmount)}
              </p>
            </div>

            <div className="rounded-[18px] border border-line bg-card p-5">
              <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                Disetujui (Siap Transfer)
              </p>
              <p className="mt-2 text-2xl font-extrabold text-infot">
                {formatRupiah(summary.totals.approvedUnpaidAmount)}
              </p>
            </div>

            <div className="rounded-[18px] border border-line bg-card p-5">
              <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                Total Sudah Ditransfer (Claimed)
              </p>
              <p className="mt-2 text-2xl font-extrabold text-okt">
                {formatRupiah(summary.totals.paidAmount)}
              </p>
            </div>
          </div>

          {/* Technician Recap Table */}
          <section className="overflow-hidden rounded-[18px] border border-line bg-card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-base font-extrabold text-ink">
                Rekapitulasi Pekerjaan per Teknisi
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Ringkasan jumlah jadwal aktif dan pekerjaan selesai setiap anggota tim.
              </p>
            </div>

            {summary.technicians.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm font-semibold text-muted">
                Belum ada data jadwal teknisi.
              </div>
            ) : (
              <>
                {/* Desktop Table (>= 640px) */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-line bg-soft text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
                        <th scope="col" className="py-3 pl-5 pr-3">
                          Nama Teknisi
                        </th>
                        <th scope="col" className="px-3 py-3">
                          Jadwal Aktif / Pending
                        </th>
                        <th scope="col" className="py-3 pl-3 pr-5">
                          Pekerjaan Selesai
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {summary.technicians.map((tech) => (
                        <tr
                          key={tech.name}
                          className="transition-colors hover:bg-field"
                        >
                          <td className="py-3 pl-5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar name={tech.name} size="sm" />
                              <span className="text-sm font-bold text-ink">
                                {tech.name}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-sm font-semibold text-muted">
                            {tech.active}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-sm font-extrabold text-okt">
                            {tech.completed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards (< 640px) */}
                <div className="divide-y divide-line sm:hidden">
                  {summary.technicians.map((tech) => (
                    <div key={tech.name} className="space-y-2.5 px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={tech.name} size="sm" />
                        <span className="text-sm font-extrabold text-ink">
                          {tech.name}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-[12px] bg-field p-2.5 text-xs">
                        <div>
                          <p className="text-[11px] font-semibold text-muted">
                            Jadwal Aktif / Pending
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-ink">
                            {tech.active}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold text-muted">
                            Pekerjaan Selesai
                          </p>
                          <p className="mt-0.5 text-sm font-extrabold text-okt">
                            {tech.completed}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
