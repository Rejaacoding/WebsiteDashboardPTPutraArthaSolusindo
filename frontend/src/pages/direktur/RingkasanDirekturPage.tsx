import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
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

  useEffect(() => {
    apiRequest<SummaryResponse>("/api/dashboard/summary")
      .then((res) => setSummary(res))
      .catch((err) =>
        setErrorMessage(err instanceof Error ? err.message : "Gagal memuat ringkasan eksekutif.")
      )
      .finally(() => setLoading(false));
  }, []);

  async function handleExportClaimsCsv() {
    setExporting(true);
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

      const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rekap-klaim-ptpas-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengekspor CSV.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Ringkasan Eksekutif Operasional</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pantau antrean persetujuan jadwal, Work Report, dan pencairan klaim tim lapangan.
          </p>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportClaimsCsv()}
          className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {exporting ? "Menyiapkan CSV..." : "Unduh Rekap Klaim (CSV)"}
        </button>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {loading || !summary ? (
        <p className="text-sm text-slate-500">Memuat ringkasan operasional...</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link to="/direktur/persetujuan" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-400">
              <p className="text-xs font-medium uppercase text-slate-500">Jadwal Menunggu (W8)</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{summary.queues.pending_schedules}</p>
            </Link>
            <Link to="/direktur/laporan-tim" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-400">
              <p className="text-xs font-medium uppercase text-slate-500">Work Report Masuk</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{summary.queues.unreviewed_reports}</p>
            </Link>
            <Link to="/direktur/klaim" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-400">
              <p className="text-xs font-medium uppercase text-slate-500">Klaim Tinjauan (W9)</p>
              <p className="mt-1 text-2xl font-bold text-orange-600">{summary.queues.pending_claims}</p>
            </Link>
            <Link to="/direktur/klaim" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-400">
              <p className="text-xs font-medium uppercase text-slate-500">Klaim Siap Transfer (W10)</p>
              <p className="mt-1 text-2xl font-bold text-blue-700">{summary.queues.approved_unpaid_claims}</p>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Klaim Menunggu Verifikasi</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{formatRupiah(summary.totals.pendingAmount)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Disetujui (Siap Transfer)</p>
              <p className="mt-1 text-xl font-bold text-blue-700">{formatRupiah(summary.totals.approvedUnpaidAmount)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">Total Sudah Ditransfer (Claimed)</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">{formatRupiah(summary.totals.paidAmount)}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Rekapitulasi Pekerjaan per Teknisi</h2>
            {summary.technicians.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Belum ada data jadwal teknisi.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 pr-4">Nama Teknisi</th>
                      <th className="py-2 px-4">Jadwal Aktif / Pending</th>
                      <th className="py-2 pl-4">Pekerjaan Selesai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.technicians.map((tech) => (
                      <tr key={tech.name}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{tech.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{tech.active}</td>
                        <td className="py-2.5 pl-4 font-semibold text-emerald-700">{tech.completed}</td>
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