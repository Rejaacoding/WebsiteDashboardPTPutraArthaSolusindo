import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, ClipboardCheck, Receipt } from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

export function DashboardKaryawanPage() {
  const user = useCurrentUser();
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [schRes, repRes, clmRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
      ]);
      setSchedules(schRes.data || []);
      setReports(repRes.data || []);
      setClaims(clmRes.data || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat ringkasan dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pendingSchedules = schedules.filter((s) => s.status === "pending");
  const totalClaims = claims.reduce((sum, c) => sum + Number(c.total_submitted || 0), 0);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Selamat datang, ${user.full_name}`}
        mascot="m0"
      />

      {error && (
        <ErrorAlert
          message={error}
          onRetry={() => void loadData()}
          className="mb-4"
        />
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <LoadingCardSkeleton rows={3} label="Memuat jadwal kerja..." />
          <LoadingCardSkeleton rows={3} label="Memuat laporan kerja..." />
          <LoadingCardSkeleton rows={3} label="Memuat klaim..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <section className="rounded-[18px] border border-line bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Pengajuan</h2>
              <Calendar className="h-5 w-5 text-muted" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-ink">
              {pendingSchedules.length}{" "}
              <span className="text-sm font-semibold text-muted">menunggu</span>
            </p>
            <Link
              to="/karyawan/ajukan-jadwal"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-line bg-card px-4 py-2 text-sm font-bold text-ink hover:bg-soft"
            >
              Lihat pengajuan
            </Link>
          </section>

          <section className="rounded-[18px] border border-line bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Laporan kerja</h2>
              <ClipboardCheck className="h-5 w-5 text-muted" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-ink">
              {reports.length}{" "}
              <span className="text-sm font-semibold text-muted">laporan</span>
            </p>
            <Link
              to="/karyawan/laporan-kerja"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-line bg-card px-4 py-2 text-sm font-bold text-ink hover:bg-soft"
            >
              Lihat laporan kerja
            </Link>
          </section>

          <section className="rounded-[18px] border border-line bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Klaim</h2>
              <Receipt className="h-5 w-5 text-muted" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-ink">
              {formatRupiah(totalClaims)}
            </p>
            <Link
              to="/karyawan/klaim-saya"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-line bg-card px-4 py-2 text-sm font-bold text-ink hover:bg-soft"
            >
              Lihat klaim
            </Link>
          </section>
        </div>
      )}
    </div>
  );
}
