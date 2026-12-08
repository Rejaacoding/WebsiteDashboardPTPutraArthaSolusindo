import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowUpRight, Download, RefreshCw } from "lucide-react";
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
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
            Ringkasan Eksekutif Operasional
          </h1>
          <p className="mt-0.5 text-xs text-[#57534E]">
            Pantau antrean persetujuan jadwal, Work Report, dan pencairan klaim tim lapangan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat ulang
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportClaimsCsv()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {exporting ? "Menyiapkan CSV..." : "Unduh Rekap Klaim (CSV)"}
          </button>

          <img
            src="/mascots/rekap.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
        </div>
      </div>

      {/* Error Banner */}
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
            onClick={() => void loadSummary()}
            className="cursor-pointer rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C]"
          >
            Coba lagi
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-xl border border-[#E7E0D8] bg-white"
              />
            ))}
          </div>
          <div className="h-56 animate-pulse rounded-xl border border-[#E7E0D8] bg-white" />
        </div>
      ) : !summary ? (
        <div className="rounded-xl border border-[#E7E0D8] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            Data ringkasan belum tersedia.
          </p>
          <p className="mt-1 text-xs text-[#78716C]">
            Coba muat ulang untuk mengambil data operasional terbaru.
          </p>
        </div>
      ) : (
        <>
          {/* 4 Queue KPI Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              to="/direktur/persetujuan"
              className="group rounded-xl border border-[#E7E0D8] bg-white p-4 transition hover:border-[#EA580C]"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                  Jadwal Menunggu
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-[#78716C] transition group-hover:text-[#C2410C]"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-[#1C1917]">
                {summary.queues.pending_schedules}
              </p>
            </Link>

            <Link
              to="/direktur/laporan-tim"
              className="group rounded-xl border border-[#E7E0D8] bg-white p-4 transition hover:border-[#EA580C]"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                  Work Report Masuk
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-[#78716C] transition group-hover:text-[#C2410C]"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-[#1C1917]">
                {summary.queues.unreviewed_reports}
              </p>
            </Link>

            <Link
              to="/direktur/klaim"
              className="group rounded-xl border border-[#E7E0D8] bg-white p-4 transition hover:border-[#EA580C]"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                  Klaim Tinjauan
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-[#78716C] transition group-hover:text-[#C2410C]"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-[#C2410C]">
                {summary.queues.pending_claims}
              </p>
            </Link>

            <Link
              to="/direktur/klaim"
              className="group rounded-xl border border-[#E7E0D8] bg-white p-4 transition hover:border-[#EA580C]"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                  Klaim Siap Transfer
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-[#78716C] transition group-hover:text-[#C2410C]"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-[#1D4ED8]">
                {summary.queues.approved_unpaid_claims}
              </p>
            </Link>
          </div>

          {/* 3 Financial Totals */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[#E7E0D8] bg-white p-4">
              <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                Klaim Menunggu Verifikasi
              </p>
              <p className="mt-1.5 text-xl font-bold text-[#1C1917]">
                {formatRupiah(summary.totals.pendingAmount)}
              </p>
            </div>

            <div className="rounded-xl border border-[#E7E0D8] bg-white p-4">
              <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                Disetujui (Siap Transfer)
              </p>
              <p className="mt-1.5 text-xl font-bold text-[#1D4ED8]">
                {formatRupiah(summary.totals.approvedUnpaidAmount)}
              </p>
            </div>

            <div className="rounded-xl border border-[#E7E0D8] bg-white p-4">
              <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                Total Sudah Ditransfer (Claimed)
              </p>
              <p className="mt-1.5 text-xl font-bold text-[#047857]">
                {formatRupiah(summary.totals.paidAmount)}
              </p>
            </div>
          </div>

          {/* Technician Recap Table */}
          <div className="rounded-xl border border-[#E7E0D8] bg-white">
            <div className="border-b border-[#E7E0D8] px-4 py-3">
              <h2 className="text-sm font-bold text-[#1C1917]">
                Rekapitulasi Pekerjaan per Teknisi
              </h2>
              <p className="mt-0.5 text-xs text-[#78716C]">
                Ringkasan jumlah jadwal aktif dan pekerjaan selesai setiap anggota tim.
              </p>
            </div>

            {summary.technicians.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-[#78716C]">
                Belum ada data jadwal teknisi.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E0D8] bg-[#F5F1EC] text-[11px] font-semibold tracking-wider text-[#57534E] uppercase">
                      <th className="py-2.5 pl-4 pr-3">Nama Teknisi</th>
                      <th className="px-3 py-2.5">Jadwal Aktif / Pending</th>
                      <th className="py-2.5 pl-3 pr-4">Pekerjaan Selesai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E0D8]">
                    {summary.technicians.map((tech) => (
                      <tr key={tech.name} className="hover:bg-[#FAF8F6]">
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-2">
                            <UserAvatar name={tech.name} size="sm" />
                            <span className="font-semibold text-[#1C1917]">
                              {tech.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[#57534E]">
                          {tech.active}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 font-bold text-[#047857]">
                          {tech.completed}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
