import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Download,
  RefreshCw,
} from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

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

type PeriodKey = "month" | "quarter" | "year";

const PERIOD_OPTIONS: ReadonlyArray<{ key: PeriodKey; label: string }> = [
  { key: "month", label: "Bulan ini" },
  { key: "quarter", label: "3 bulan" },
  { key: "year", label: "Tahun 2026" },
];

function isInPeriod(
  isoDate: string | null | undefined,
  period: PeriodKey
): boolean {
  if (!isoDate) return false;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return false;

  const now = new Date();
  if (period === "year") {
    return date.getFullYear() === now.getFullYear();
  }
  if (period === "month") {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth()
    );
  }
  const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  return (
    date >= threeMonthsAgo &&
    date <= new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59)
  );
}

export function RingkasanDirekturPage() {
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [sumRes, schRes, repRes, clmRes] = await Promise.all([
        apiRequest<SummaryResponse>("/api/dashboard/summary"),
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
      ]);
      setSummary(sumRes);
      setSchedules(schRes.data || []);
      setReports(repRes.data || []);
      setClaims(clmRes.data || []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Gagal memuat ringkasan eksekutif dan rekap tim."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredSchedules = useMemo(
    () => schedules.filter((s) => isInPeriod(s.planned_start, period)),
    [schedules, period]
  );

  const filteredReports = useMemo(
    () =>
      reports.filter((r) => isInPeriod(r.actual_end || r.created_at, period)),
    [reports, period]
  );

  const filteredClaims = useMemo(
    () => claims.filter((c) => isInPeriod(c.created_at, period)),
    [claims, period]
  );

  const periodKpi = useMemo(() => {
    const approvedSchedules = filteredSchedules.filter(
      (s) => s.status === "approved" || s.status === "completed"
    ).length;
    const pendingSchedules = filteredSchedules.filter(
      (s) => s.status === "pending"
    ).length;

    const sentReports = filteredReports.filter(
      (r) => r.status === "submitted" || r.status === "reviewed"
    );
    const reviewedReports = sentReports.filter(
      (r) => r.status === "reviewed"
    ).length;

    const totalClaimAmount = filteredClaims.reduce(
      (sum, c) => sum + Number(c.total_submitted || 0),
      0
    );

    return {
      totalSchedules: filteredSchedules.length,
      approvedSchedules,
      pendingSchedules,
      sentReportsCount: sentReports.length,
      reviewedReports,
      totalClaimAmount,
      claimsCount: filteredClaims.length,
    };
  }, [filteredSchedules, filteredReports, filteredClaims]);

  const employeeRows = useMemo(() => {
    const map = new Map<
      string,
      { name: string; schedules: number; reports: number; claimAmount: number }
    >();

    const ensure = (id: string, name: string) => {
      const key = id || name;
      let row = map.get(key);
      if (!row) {
        row = {
          name: name || "Karyawan",
          schedules: 0,
          reports: 0,
          claimAmount: 0,
        };
        map.set(key, row);
      }
      return row;
    };

    for (const s of filteredSchedules) {
      const row = ensure(s.created_by, s.creator?.full_name || "Karyawan");
      row.schedules += 1;
    }

    for (const r of filteredReports) {
      if (r.status === "draft") continue;
      const row = ensure(r.submitted_by, r.submitter?.full_name || "Karyawan");
      row.reports += 1;
    }

    for (const c of filteredClaims) {
      const row = ensure(c.submitted_by, c.submitter?.full_name || "Karyawan");
      row.claimAmount += Number(c.total_submitted || 0);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "id")
    );
  }, [filteredSchedules, filteredReports, filteredClaims]);

  const scheduleBars = useMemo(() => {
    const pending = filteredSchedules.filter((s) => s.status === "pending").length;
    const approved = filteredSchedules.filter((s) => s.status === "approved").length;
    const completed = filteredSchedules.filter((s) => s.status === "completed").length;
    const rejected = filteredSchedules.filter((s) => s.status === "rejected").length;
    const max = Math.max(1, pending, approved, completed, rejected);

    return [
      { key: "pending", label: "Menunggu", count: pending, pct: Math.round((pending / max) * 100), color: "var(--pending)" },
      { key: "approved", label: "Disetujui", count: approved, pct: Math.round((approved / max) * 100), color: "var(--okt)" },
      { key: "completed", label: "Selesai", count: completed, pct: Math.round((completed / max) * 100), color: "var(--infot)" },
      { key: "rejected", label: "Ditolak", count: rejected, pct: Math.round((rejected / max) * 100), color: "var(--nt)" },
    ];
  }, [filteredSchedules]);

  const claimBars = useMemo(() => {
    const sumBy = (status: ExpenseClaimItem["status"]) =>
      filteredClaims
        .filter((c) => c.status === status)
        .reduce((acc, c) => acc + Number(c.total_submitted || 0), 0);

    const pending = sumBy("pending");
    const approved = sumBy("approved");
    const claimed = sumBy("claimed");
    const rejected = sumBy("rejected");
    const max = Math.max(1, pending, approved, claimed, rejected);

    return [
      { key: "pending", label: "Menunggu", amount: pending, pct: Math.round((pending / max) * 100), color: "var(--pending)" },
      { key: "approved", label: "Disetujui", amount: approved, pct: Math.round((approved / max) * 100), color: "var(--infot)" },
      { key: "claimed", label: "Ditransfer", amount: claimed, pct: Math.round((claimed / max) * 100), color: "var(--okt)" },
      { key: "rejected", label: "Ditolak", amount: rejected, pct: Math.round((rejected / max) * 100), color: "var(--nt)" },
    ];
  }, [filteredClaims]);

  function handleExportClaimsCsv() {
    setExporting(true);
    try {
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
        ...claims.map((c) => {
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
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Rekap & Ringkasan Eksekutif"
        subtitle="Pantau antrean persetujuan, hasil akhir keuangan klaim, dan rekap operasional tim."
        mascot="m3"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-soft disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Muat ulang</span>
            </button>

            <button
              type="button"
              disabled={exporting || loading}
              onClick={handleExportClaimsCsv}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-[15px] font-bold text-ink transition-all duration-150 hover:-translate-y-[1px] hover:bg-pr-hover disabled:opacity-50"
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
        <ErrorAlert message={errorMessage} onRetry={() => void loadData()} />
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
          <LoadingCardSkeleton rows={4} label="Memuat rekapitulasi tim..." />
        </div>
      ) : !summary ? (
        <EmptyStateCard
          icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
          title="Data ringkasan belum tersedia"
          description="Coba muat ulang untuk mengambil data operasional terbaru."
          action={
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex min-h-[44px] items-center rounded-[12px] bg-pr px-4 py-2 text-[15px] font-bold text-ink hover:bg-pr-hover"
            >
              Muat ulang ringkasan
            </button>
          }
        />
      ) : (
        <>
          {/* 1. Hasil Akhir Ringkasan Eksekutif (Antrean & Total Keuangan Keseluruhan) */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              to="/direktur/persetujuan"
              className="pas-stagger-in pas-card-hover group rounded-[18px] border border-line bg-card p-[18px] transition-colors hover:border-ink hover:bg-field"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Jadwal Menunggu
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-[30px] font-extrabold text-ink">
                {summary.queues.pending_schedules}
              </p>
            </Link>

            <Link
              to="/direktur/laporan-tim"
              className="pas-stagger-in pas-card-hover group rounded-[18px] border border-line bg-card p-[18px] transition-colors hover:border-ink hover:bg-field"
              style={{ animationDelay: "0.06s" }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Work Report Masuk
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-[30px] font-extrabold text-ink">
                {summary.queues.unreviewed_reports}
              </p>
            </Link>

            <Link
              to="/direktur/klaim"
              className="pas-stagger-in pas-card-hover group rounded-[18px] border border-line bg-card p-[18px] transition-colors hover:border-ink hover:bg-field"
              style={{ animationDelay: "0.12s" }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Klaim Tinjauan
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-[30px] font-extrabold text-pr-text">
                {summary.queues.pending_claims}
              </p>
            </Link>

            <Link
              to="/direktur/klaim"
              className="pas-stagger-in pas-card-hover group rounded-[18px] border border-line bg-card p-[18px] transition-colors hover:border-ink hover:bg-field"
              style={{ animationDelay: "0.18s" }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Klaim Siap Transfer
                </p>
                <ArrowUpRight
                  className="h-4 w-4 text-muted transition-colors group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-[30px] font-extrabold text-infot">
                {summary.queues.approved_unpaid_claims}
              </p>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            <div className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]">
              <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                Klaim Menunggu Verifikasi
              </p>
              <p className="mt-2 text-[26px] font-extrabold text-ink">
                {formatRupiah(summary.totals.pendingAmount)}
              </p>
            </div>

            <div
              className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.1s" }}
            >
              <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                Disetujui (Siap Transfer)
              </p>
              <p className="mt-2 text-[26px] font-extrabold text-infot">
                {formatRupiah(summary.totals.approvedUnpaidAmount)}
              </p>
            </div>

            <div
              className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]"
              style={{ animationDelay: "0.2s" }}
            >
              <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                Total Sudah Ditransfer (Claimed)
              </p>
              <p className="mt-2 text-[26px] font-extrabold text-okt">
                {formatRupiah(summary.totals.paidAmount)}
              </p>
            </div>
          </div>

          {/* 2. Rekapitulasi Pekerjaan per Teknisi (Hasil Akhir Keseluruhan) */}
          <section className="pas-stagger-in overflow-hidden rounded-[18px] border border-line bg-card">
            <div className="border-b border-line px-[18px] py-4">
              <h2 className="text-[16px] font-extrabold text-ink">
                Rekapitulasi Pekerjaan per Teknisi
              </h2>
              <p className="mt-0.5 text-[14px] text-muted">
                Ringkasan jumlah jadwal aktif dan pekerjaan selesai keseluruhan setiap anggota tim.
              </p>
            </div>

            {summary.technicians.length === 0 ? (
              <div className="px-5 py-8 text-center text-[15px] font-semibold text-muted">
                Belum ada data jadwal teknisi.
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full border-collapse text-left text-[15px]">
                    <thead>
                      <tr className="border-b border-line bg-soft text-[13px] font-bold uppercase tracking-[0.05em] text-muted">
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
                          className="transition-colors hover:bg-soft/60"
                        >
                          <td className="py-3 pl-5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar name={tech.name} size="md" />
                              <span className="font-bold text-ink">
                                {tech.name}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3 font-semibold text-muted">
                            {tech.active}
                          </td>
                          <td className="py-3 pl-3 pr-5 font-extrabold text-okt">
                            {tech.completed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-line sm:hidden">
                  {summary.technicians.map((tech) => (
                    <div key={tech.name} className="space-y-2.5 px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={tech.name} size="sm" />
                        <span className="text-[15px] font-extrabold text-ink">
                          {tech.name}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-[12px] bg-field p-2.5 text-[13px]">
                        <div>
                          <p className="font-semibold text-muted">
                            Jadwal Aktif / Pending
                          </p>
                          <p className="mt-0.5 text-[15px] font-bold text-ink">
                            {tech.active}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold text-muted">
                            Pekerjaan Selesai
                          </p>
                          <p className="mt-0.5 text-[15px] font-extrabold text-okt">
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

          {/* 3. Rincian Rekap per Periode (v3 tanpa Cuti) */}
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-extrabold text-ink">
                  Rekap Operasional per Periode
                </h2>
                <p className="text-[14px] text-muted">
                  Ringkasan jadwal kerja, laporan, dan klaim tim berdasarkan rentang waktu.
                </p>
              </div>

              <div
                role="group"
                aria-label="Filter periode rekap"
                className="flex flex-wrap items-center gap-2"
              >
                {PERIOD_OPTIONS.map((opt) => {
                  const active = period === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPeriod(opt.key)}
                      className={`min-h-[40px] rounded-full px-4 py-1.5 text-[13px] font-bold transition-colors ${
                        active
                          ? "bg-pr text-ink"
                          : "bg-soft text-ink hover:bg-sb1"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              <div className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]">
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Jadwal kerja
                </p>
                <p className="mt-1 text-[30px] font-extrabold leading-tight text-ink">
                  {periodKpi.totalSchedules}
                </p>
                <p className="mt-1 text-[13px] font-semibold text-muted">
                  {periodKpi.approvedSchedules} disetujui {"\u00B7"}{" "}
                  {periodKpi.pendingSchedules} menunggu
                </p>
              </div>

              <div
                className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]"
                style={{ animationDelay: "0.1s" }}
              >
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Work report terkirim
                </p>
                <p className="mt-1 text-[30px] font-extrabold leading-tight text-ink">
                  {periodKpi.sentReportsCount}
                </p>
                <p className="mt-1 text-[13px] font-semibold text-muted">
                  {periodKpi.reviewedReports} sudah ditinjau direktur
                </p>
              </div>

              <div
                className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]"
                style={{ animationDelay: "0.2s" }}
              >
                <p className="text-[13px] font-bold uppercase tracking-[0.04em] text-muted">
                  Total klaim
                </p>
                <p className="mt-1 text-[30px] font-extrabold leading-tight text-pr-text">
                  {formatRupiah(periodKpi.totalClaimAmount)}
                </p>
                <p className="mt-1 text-[13px] font-semibold text-muted">
                  {periodKpi.claimsCount} klaim
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <section className="pas-stagger-in overflow-hidden rounded-[18px] border border-line bg-card py-[18px]">
                <div className="mb-3 px-4">
                  <h3 className="text-[16px] font-extrabold text-ink">
                    Rekap per karyawan
                  </h3>
                </div>

                {employeeRows.length === 0 ? (
                  <div className="px-4 py-6">
                    <EmptyStateCard
                      icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
                      title="Belum ada data pada periode ini"
                      description="Ubah filter periode untuk melihat rekap karyawan."
                    />
                  </div>
                ) : (
                  <>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full border-collapse text-left text-[15px]">
                        <thead>
                          <tr className="border-b border-line text-[13px] font-bold uppercase tracking-[0.05em] text-muted">
                            <th scope="col" className="px-4 py-2.5">
                              Karyawan
                            </th>
                            <th scope="col" className="px-3 py-2.5">
                              Jadwal
                            </th>
                            <th scope="col" className="px-3 py-2.5">
                              Work report
                            </th>
                            <th scope="col" className="px-4 py-2.5 text-right">
                              Klaim
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {employeeRows.map((row, idx) => (
                            <tr
                              key={row.name}
                              className={`transition-colors hover:bg-soft ${
                                idx % 2 === 1 ? "bg-field" : "bg-card"
                              }`}
                            >
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-2.5">
                                  <UserAvatar name={row.name} size="md" />
                                  <span className="font-bold text-ink">
                                    {row.name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-3.5 text-ink">
                                {row.schedules}
                              </td>
                              <td className="px-3 py-3.5 text-ink">
                                {row.reports}
                              </td>
                              <td className="px-4 py-3.5 text-right font-bold text-ink">
                                {row.claimAmount > 0
                                  ? formatRupiah(row.claimAmount)
                                  : "-"}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-soft font-extrabold text-ink">
                            <td className="px-4 py-3.5">Total tim</td>
                            <td className="px-3 py-3.5">
                              {periodKpi.totalSchedules}
                            </td>
                            <td className="px-3 py-3.5">
                              {periodKpi.sentReportsCount}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              {formatRupiah(periodKpi.totalClaimAmount)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="divide-y divide-line sm:hidden">
                      {employeeRows.map((row) => (
                        <div key={row.name} className="space-y-2.5 px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar name={row.name} size="sm" />
                            <span className="text-[15px] font-bold text-ink">
                              {row.name}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 rounded-[12px] bg-field p-2.5 text-[13px]">
                            <div>
                              <p className="text-muted">Jadwal</p>
                              <p className="font-bold text-ink">
                                {row.schedules}
                              </p>
                            </div>
                            <div>
                              <p className="text-muted">Report</p>
                              <p className="font-bold text-ink">{row.reports}</p>
                            </div>
                            <div>
                              <p className="text-muted">Klaim</p>
                              <p className="font-bold text-ink">
                                {row.claimAmount > 0
                                  ? formatRupiah(row.claimAmount)
                                  : "-"}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                      <div className="flex items-center justify-between bg-soft px-4 py-3 text-[14px] font-extrabold text-ink">
                        <span>Total tim</span>
                        <span>{formatRupiah(periodKpi.totalClaimAmount)}</span>
                      </div>
                    </div>
                  </>
                )}
              </section>

              <div className="flex flex-col gap-3.5">
                <section
                  className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]"
                  style={{ animationDelay: "0.1s" }}
                >
                  <h3 className="mb-3 text-[16px] font-extrabold text-ink">
                    Status pengajuan
                  </h3>
                  <div className="space-y-3">
                    {scheduleBars.map((bar) => (
                      <div
                        key={bar.key}
                        className="grid grid-cols-[84px_minmax(0,1fr)_44px] items-center gap-2.5 text-[15px]"
                      >
                        <span className="font-semibold text-ink">
                          {bar.label}
                        </span>
                        <div className="h-[7px] w-full overflow-hidden rounded-[9px] bg-soft">
                          <div
                            className="pas-bar-grow h-full rounded-[9px]"
                            style={{
                              width: `${bar.pct}%`,
                              backgroundColor: bar.color,
                            }}
                          />
                        </div>
                        <span className="text-right font-bold text-ink">
                          {bar.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section
                  className="pas-stagger-in rounded-[18px] border border-line bg-card p-[18px]"
                  style={{ animationDelay: "0.2s" }}
                >
                  <h3 className="mb-3 text-[16px] font-extrabold text-ink">
                    Klaim per status
                  </h3>
                  <div className="space-y-3">
                    {claimBars.map((bar) => (
                      <div
                        key={bar.key}
                        className="grid grid-cols-[84px_minmax(0,1fr)_110px] items-center gap-2.5 text-[14px]"
                      >
                        <span className="font-semibold text-ink">
                          {bar.label}
                        </span>
                        <div className="h-[7px] w-full overflow-hidden rounded-[9px] bg-soft">
                          <div
                            className="pas-bar-grow h-full rounded-[9px]"
                            style={{
                              width: `${bar.pct}%`,
                              backgroundColor: bar.color,
                            }}
                          />
                        </div>
                        <span className="whitespace-nowrap text-right font-bold text-ink">
                          {formatRupiah(bar.amount)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <Link
                    to="/direktur/klaim"
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2.5 text-[15px] font-bold text-ink transition-all duration-200 hover:translate-x-[3px] hover:bg-soft"
                  >
                    <span>Lihat klaim &amp; transfer</span>
                    <ArrowRight
                      className="h-[18px] w-[18px]"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </Link>
                </section>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
