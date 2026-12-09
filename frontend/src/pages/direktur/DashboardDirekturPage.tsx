import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banknote, ShieldCheck, Users } from "lucide-react";
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { apiRequest } from "../../lib/api";
import type { ExpenseClaimItem, WorkScheduleItem } from "../../types/api";

export function DashboardDirekturPage() {
  const user = useCurrentUser();
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [schRes, clmRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
      ]);
      setSchedules(schRes.data || []);
      setClaims(clmRes.data || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat ringkasan direktur."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pendingSchedules = schedules.filter((s) => s.status === "pending");
  const pendingClaims = claims.filter((c) => c.status === "pending");
  const readyTransferClaims = claims.filter((c) => c.status === "approved");

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Selamat datang, ${user.full_name}`}
        mascot="m3"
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
          <LoadingCardSkeleton rows={3} label="Memuat antrean persetujuan..." />
          <LoadingCardSkeleton rows={3} label="Memuat klaim tim..." />
          <LoadingCardSkeleton rows={3} label="Memuat kalender tim..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <section className="rounded-[18px] border border-line bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Persetujuan</h2>
              <ShieldCheck className="h-5 w-5 text-muted" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-ink">
              {pendingSchedules.length + pendingClaims.length}{" "}
              <span className="text-sm font-semibold text-muted">menunggu</span>
            </p>
            <Link
              to="/direktur/persetujuan"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-line bg-card px-4 py-2 text-sm font-bold text-ink hover:bg-soft"
            >
              Lihat persetujuan
            </Link>
          </section>

          <section className="rounded-[18px] border border-line bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Klaim & transfer</h2>
              <Banknote className="h-5 w-5 text-muted" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-ink">
              {readyTransferClaims.length}{" "}
              <span className="text-sm font-semibold text-muted">
                siap transfer
              </span>
            </p>
            <Link
              to="/direktur/klaim"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-line bg-card px-4 py-2 text-sm font-bold text-ink hover:bg-soft"
            >
              Lihat klaim & transfer
            </Link>
          </section>

          <section className="rounded-[18px] border border-line bg-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">Kalender tim</h2>
              <Users className="h-5 w-5 text-muted" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-ink">
              {schedules.length}{" "}
              <span className="text-sm font-semibold text-muted">jadwal</span>
            </p>
            <Link
              to="/direktur/kalender-tim"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-line bg-card px-4 py-2 text-sm font-bold text-ink hover:bg-soft"
            >
              Lihat kalender tim
            </Link>
          </section>
        </div>
      )}
    </div>
  );
}
