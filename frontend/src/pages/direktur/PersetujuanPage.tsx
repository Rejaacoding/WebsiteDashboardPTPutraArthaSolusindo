import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Eye,
  MapPin,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { MascotSprite } from "../../components/ui/MascotSprite";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import type { ExpenseClaimItem, WorkScheduleItem } from "../../types/api";

type QueueFilter = "actionable" | "all" | "schedule" | "claim";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

type UnifiedQueueItem =
  | {
      kind: "schedule";
      id: string;
      sortTime: number;
      employeeName: string;
      employeeRole: string;
      title: string;
      subtitle: string;
      status: WorkScheduleItem["status"];
      nominal: number | null;
      schedule: WorkScheduleItem;
    }
  | {
      kind: "claim";
      id: string;
      sortTime: number;
      employeeName: string;
      employeeRole: string;
      title: string;
      subtitle: string;
      status: ExpenseClaimItem["status"];
      nominal: number;
      claim: ExpenseClaimItem;
    };

function getScheduleStatusMeta(status: WorkScheduleItem["status"]): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case "pending":
      return { label: "Menunggu", tone: "warning" };
    case "approved":
      return { label: "Disetujui", tone: "success" };
    case "completed":
      return { label: "Selesai", tone: "accent" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Draft", tone: "neutral" };
  }
}

function getClaimStatusMeta(status: ExpenseClaimItem["status"]): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case "pending":
      return { label: "Menunggu", tone: "warning" };
    case "approved":
      return { label: "Siap Transfer", tone: "info" };
    case "claimed":
      return { label: "Claimed", tone: "success" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
  }
}

function isSameWibMonth(isoString: string | null | undefined): boolean {
  if (!isoString) return false;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return false;
  const itemWib = new Date(d.getTime() + WIB_OFFSET_MS);
  const nowWib = new Date(Date.now() + WIB_OFFSET_MS);
  return (
    itemWib.getUTCFullYear() === nowWib.getUTCFullYear() &&
    itemWib.getUTCMonth() === nowWib.getUTCMonth()
  );
}

export function PersetujuanPage() {
  const navigate = useNavigate();

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>("actionable");
  const [searchQuery, setSearchQuery] = useState("");

  const [detailItem, setDetailItem] = useState<UnifiedQueueItem | null>(null);

  const [rejectTarget, setRejectTarget] = useState<WorkScheduleItem | null>(
    null
  );
  const [rejectionNote, setRejectionNote] = useState("");
  const [rejectFormError, setRejectFormError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [schedulesRes, claimsRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims"),
      ]);
      setSchedules((schedulesRes.data || []).filter((s) => s.status !== "draft"));
      setClaims(claimsRes.data || []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat antrean persetujuan."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const kpi = useMemo(() => {
    const pendingSchedules = schedules.filter((s) => s.status === "pending");
    const pendingClaims = claims.filter((c) => c.status === "pending");
    const approvedUnpaidClaims = claims.filter((c) => c.status === "approved");
    const claimedThisMonth = claims.filter(
      (c) =>
        c.status === "claimed" &&
        isSameWibMonth(c.transfer_at || c.reviewed_at || c.created_at)
    );

    const approvedUnpaidTotal = approvedUnpaidClaims.reduce(
      (sum, c) => sum + Number(c.total_approved || 0),
      0
    );
    const claimedThisMonthTotal = claimedThisMonth.reduce(
      (sum, c) => sum + Number(c.total_approved || 0),
      0
    );

    return {
      pendingTotal: pendingSchedules.length + pendingClaims.length,
      pendingSchedulesCount: pendingSchedules.length,
      pendingClaimsCount: pendingClaims.length,
      approvedUnpaidCount: approvedUnpaidClaims.length,
      approvedUnpaidTotal,
      claimedThisMonthCount: claimedThisMonth.length,
      claimedThisMonthTotal,
    };
  }, [schedules, claims]);

  const unifiedItems = useMemo<UnifiedQueueItem[]>(() => {
    const scheduleRows: UnifiedQueueItem[] = schedules.map((item) => ({
      kind: "schedule",
      id: `schedule-${item.id}`,
      sortTime: new Date(item.planned_start).getTime() || 0,
      employeeName: item.creator?.full_name || "Karyawan",
      employeeRole: item.creator?.jabatan || "Tim Lapangan",
      title: item.title,
      subtitle: `${item.category} · ${item.client_location} · ${formatDateTimeWIB(item.planned_start)}`,
      status: item.status,
      nominal: null,
      schedule: item,
    }));

    const claimRows: UnifiedQueueItem[] = claims.map((item) => ({
      kind: "claim",
      id: `claim-${item.id}`,
      sortTime: new Date(item.created_at).getTime() || 0,
      employeeName: item.submitter?.full_name || "Karyawan",
      employeeRole: item.submitter?.jabatan || "Tim Lapangan",
      title: `${item.claim_number}${item.schedule?.title ? ` · ${item.schedule.title}` : ""}`,
      subtitle: `${item.items?.length || 0} item biaya${
        item.schedule?.client_location
          ? ` · ${item.schedule.client_location}`
          : ""
      }`,
      status: item.status,
      nominal:
        item.status === "pending"
          ? Number(item.total_submitted || 0)
          : Number(item.total_approved || 0),
      claim: item,
    }));

    const statusWeight = (entry: UnifiedQueueItem): number => {
      if (entry.status === "pending") return 0;
      if (entry.kind === "claim" && entry.status === "approved") return 1;
      if (entry.status === "approved") return 2;
      if (entry.status === "claimed" || entry.status === "completed") return 3;
      return 4;
    };

    return [...scheduleRows, ...claimRows].sort((a, b) => {
      const diff = statusWeight(a) - statusWeight(b);
      if (diff !== 0) return diff;
      return b.sortTime - a.sortTime;
    });
  }, [schedules, claims]);

  const tabCounts = useMemo(() => {
    const actionable = unifiedItems.filter(
      (item) =>
        item.status === "pending" ||
        (item.kind === "claim" && item.status === "approved")
    ).length;
    const schedule = unifiedItems.filter(
      (item) => item.kind === "schedule"
    ).length;
    const claim = unifiedItems.filter((item) => item.kind === "claim").length;
    return {
      actionable,
      all: unifiedItems.length,
      schedule,
      claim,
    };
  }, [unifiedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedItems.filter((item) => {
      if (filter === "actionable") {
        const isActionable =
          item.status === "pending" ||
          (item.kind === "claim" && item.status === "approved");
        if (!isActionable) return false;
      } else if (filter === "schedule" && item.kind !== "schedule") {
        return false;
      } else if (filter === "claim" && item.kind !== "claim") {
        return false;
      }

      if (!q) return true;
      return (
        item.employeeName.toLowerCase().includes(q) ||
        item.employeeRole.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });
  }, [unifiedItems, filter, searchQuery]);

  async function handleApproveSchedule(schedule: WorkScheduleItem) {
    setProcessingId(schedule.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await apiRequest(`/api/schedules/${schedule.id}/approve`, {
        method: "PATCH",
      });
      setSuccessMessage(`Jadwal "${schedule.title}" berhasil disetujui.`);
      setDetailItem(null);
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadQueue();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menyetujui jadwal."
      );
    } finally {
      setProcessingId(null);
    }
  }

  function openRejectModal(schedule: WorkScheduleItem) {
    setRejectTarget(schedule);
    setRejectionNote("");
    setRejectFormError(null);
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    if (!rejectionNote.trim()) {
      setRejectFormError("Alasan penolakan wajib diisi sebelum mengirim.");
      return;
    }

    setProcessingId(rejectTarget.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    setRejectFormError(null);

    try {
      await apiRequest(`/api/schedules/${rejectTarget.id}/reject`, {
        method: "PATCH",
        body: JSON.stringify({ rejection_note: rejectionNote.trim() }),
      });
      setSuccessMessage(`Jadwal "${rejectTarget.title}" telah ditolak.`);
      setRejectTarget(null);
      setRejectionNote("");
      setDetailItem(null);
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadQueue();
    } catch (err) {
      setRejectFormError(
        err instanceof Error ? err.message : "Gagal menolak jadwal."
      );
    } finally {
      setProcessingId(null);
    }
  }

  const tabs: Array<{ key: QueueFilter; label: string; count: number }> = [
    { key: "actionable", label: "Perlu tindakan", count: tabCounts.actionable },
    { key: "all", label: "Semua", count: tabCounts.all },
    { key: "schedule", label: "Jadwal", count: tabCounts.schedule },
    { key: "claim", label: "Klaim", count: tabCounts.claim },
  ];

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Persetujuan"
        subtitle="Tinjau antrean jadwal kerja dan klaim biaya tim"
        mascot="m24"
        actions={
          <button
            type="button"
            onClick={() => void loadQueue()}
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
        <ErrorAlert message={errorMessage} onRetry={() => void loadQueue()} />
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-[14px] border border-okt/20 bg-ok px-4 py-3 text-sm font-semibold text-okt"
        >
          {successMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        <div className="pas-stagger-in rounded-[18px] border border-line bg-card p-4">
          <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
            MENUNGGU PERSETUJUAN
          </p>
          <p className="mt-1.5 text-[28px] font-extrabold leading-tight text-ink">
            {loading ? "-" : kpi.pendingTotal}
          </p>
          <p className="mt-1 text-xs text-muted">
            {kpi.pendingSchedulesCount} jadwal · {kpi.pendingClaimsCount} klaim
          </p>
        </div>

        <div
          className="pas-stagger-in rounded-[18px] border border-line bg-card p-4"
          style={{ animationDelay: "0.08s" }}
        >
          <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
            DISETUJUI, BELUM TRANSFER
          </p>
          <p className="mt-1.5 text-[28px] font-extrabold leading-tight text-pr-text">
            {loading ? "-" : kpi.approvedUnpaidCount}
          </p>
          <p className="mt-1 text-xs text-muted">
            Total {formatRupiah(kpi.approvedUnpaidTotal)} siap dicairkan
          </p>
        </div>

        <div
          className="pas-stagger-in rounded-[18px] border border-line bg-card p-4"
          style={{ animationDelay: "0.16s" }}
        >
          <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
            KLAIM SELESAI BULAN INI
          </p>
          <p className="mt-1.5 text-[28px] font-extrabold leading-tight text-okt">
            {loading ? "-" : kpi.claimedThisMonthCount}
          </p>
          <p className="mt-1 text-xs text-muted">
            Total {formatRupiah(kpi.claimedThisMonthTotal)} telah ditransfer
          </p>
        </div>
      </div>

      <section className="pas-stagger-in rounded-[18px] border border-line bg-card">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-[16px] font-extrabold text-ink">
              Daftar pengajuan
            </h2>
            <p className="text-xs text-muted">
              Menampilkan {filteredItems.length} pengajuan jadwal dan klaim biaya.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <div
              role="tablist"
              aria-label="Filter daftar pengajuan"
              className="flex flex-wrap gap-1 rounded-[12px] bg-soft p-1"
            >
              {tabs.map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    id={`persetujuan-tab-${tab.key}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls="persetujuan-tabpanel"
                    onClick={() => setFilter(tab.key)}
                    className={`min-h-[38px] rounded-[9px] px-3 py-1.5 text-xs font-bold transition-colors ${
                      active ? "bg-pr text-ink" : "text-muted hover:text-ink"
                    }`}
                  >
                    {tab.label}{" "}
                    <span className="ml-1 inline-flex min-w-[18px] justify-center rounded-full bg-card/80 px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative min-w-0 sm:w-[250px]">
              <label htmlFor="persetujuan-search" className="sr-only">
                Cari karyawan atau pengajuan
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="persetujuan-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari karyawan atau pengajuan"
                className="min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field pl-10 pr-3.5 text-xs font-semibold text-ink transition-colors focus:border-pr focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div
          id="persetujuan-tabpanel"
          role="tabpanel"
          aria-labelledby={`persetujuan-tab-${filter}`}
        >
          {loading ? (
            <div className="p-5">
              <LoadingCardSkeleton
                rows={4}
                label="Memuat antrean persetujuan..."
                className="border-0 p-0"
              />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-5">
              <EmptyStateCard
                icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
                title="Tidak ada pengajuan untuk filter ini"
                description={
                  searchQuery.trim()
                    ? "Coba ubah kata kunci pencarian atau pilih tab filter lain."
                    : "Semua antrean persetujuan jadwal dan klaim terbaru sudah diproses."
                }
                action={
                  searchQuery.trim() || filter !== "all" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setFilter("all");
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
                    >
                      Tampilkan semua pengajuan
                    </button>
                  ) : undefined
                }
                className="border-0 py-8"
              />
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredItems.map((entry) => {
                const statusMeta =
                  entry.kind === "schedule"
                    ? getScheduleStatusMeta(entry.status)
                    : getClaimStatusMeta(entry.status);
                const isBusy =
                  entry.kind === "schedule" &&
                  processingId === entry.schedule.id;

                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-field lg:flex-row lg:items-center lg:gap-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 lg:w-24 lg:shrink-0">
                      <StatusPill
                        tone={entry.kind === "schedule" ? "neutral" : "info"}
                        className="gap-1.5 uppercase"
                      >
                        {entry.kind === "schedule" ? (
                          <Calendar className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Receipt className="h-3 w-3" aria-hidden="true" />
                        )}
                        {entry.kind === "schedule" ? "JADWAL" : "KLAIM"}
                      </StatusPill>
                      <div className="lg:hidden">
                        <StatusPill tone={statusMeta.tone}>
                          {statusMeta.label}
                        </StatusPill>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 lg:w-48 lg:shrink-0">
                      <UserAvatar
                        name={entry.employeeName}
                        userId={entry.kind === "schedule" ? entry.schedule.created_by : entry.claim.submitted_by}
                        avatarUrl={entry.kind === "schedule" ? entry.schedule.creator?.avatar_url : undefined}
                        size="sm"
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold text-ink">
                          {entry.employeeName}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {entry.employeeRole}
                        </p>
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[13px] font-bold text-ink">
                          {entry.title}
                        </p>
                        {entry.kind === "schedule" &&
                          Array.isArray(entry.schedule.participants) &&
                          entry.schedule.participants.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {entry.schedule.participants.map((partner) => (
                                <span
                                  key={partner.id}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-2 py-0.5 text-[11px] font-bold text-ink"
                                >
                                  <UserAvatar
                                    name={partner.full_name}
                                    userId={partner.id}
                                    role={partner.role || "karyawan"}
                                    avatarUrl={partner.avatar_url}
                                    className="!h-5 !w-5 !border"
                                  />
                                  <span className="max-w-[120px] truncate">
                                    {partner.full_name}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {entry.subtitle}
                      </p>
                    </div>

                    <div className="lg:w-32 lg:shrink-0 lg:text-right">
                      {entry.kind === "claim" && (
                        <span className="text-[13px] font-extrabold text-ink">
                          {formatRupiah(entry.nominal)}
                        </span>
                      )}
                    </div>

                    <div className="hidden lg:flex lg:w-28 lg:shrink-0 lg:justify-center">
                      <StatusPill tone={statusMeta.tone}>
                        {statusMeta.label}
                      </StatusPill>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 lg:shrink-0">
                      <button
                        type="button"
                        onClick={() => setDetailItem(entry)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                        <span>Detail</span>
                      </button>

                      {entry.kind === "schedule" &&
                        entry.status === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openRejectModal(entry.schedule)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-err px-3.5 py-2 text-xs font-bold text-nt transition-colors hover:bg-[#fbd0d0] disabled:opacity-50"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                              <span>Tolak</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleApproveSchedule(entry.schedule)
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
                            >
                              <Check className="h-4 w-4" aria-hidden="true" />
                              <span>{isBusy ? "Proses..." : "Setujui"}</span>
                            </button>
                          </>
                        )}

                      {entry.kind === "claim" && entry.status === "pending" && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/direktur/klaim?claimId=${encodeURIComponent(entry.claim.id)}`
                            )
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                        >
                          <span>Tinjau</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}

                      {entry.kind === "claim" &&
                        entry.status === "approved" && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/direktur/klaim?claimId=${encodeURIComponent(entry.claim.id)}&action=transfer`
                              )
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-ok-btn px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-ok-btn-hover"
                          >
                            <span>Transfer</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <AppModal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={
          detailItem
            ? detailItem.kind === "schedule"
              ? detailItem.schedule.title
              : `Klaim ${detailItem.claim.claim_number}`
            : ""
        }
        subtitle={
          detailItem
            ? `${detailItem.kind === "schedule" ? "Pengajuan Jadwal Kerja" : "Pengajuan Klaim Biaya"} · ${detailItem.employeeName}`
            : undefined
        }
        maxWidthClass="max-w-[520px]"
      >
        {detailItem && detailItem.kind === "schedule" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line bg-field px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <UserAvatar
                  name={detailItem.employeeName}
                  userId={detailItem.schedule.created_by}
                  avatarUrl={detailItem.schedule.creator?.avatar_url}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone="neutral" className="uppercase">
                      JADWAL
                    </StatusPill>
                    <StatusPill
                      tone={
                        getScheduleStatusMeta(detailItem.schedule.status).tone
                      }
                    >
                      {getScheduleStatusMeta(detailItem.schedule.status).label}
                    </StatusPill>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {detailItem.employeeName}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {detailItem.employeeRole}
                      </p>
                    </div>

                    {Array.isArray(detailItem.schedule.participants) &&
                      detailItem.schedule.participants.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 border-l border-line pl-2.5">
                          {detailItem.schedule.participants.map((partner) => (
                            <span
                              key={partner.id}
                              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-xs font-bold text-ink"
                            >
                              <UserAvatar
                                name={partner.full_name}
                                userId={partner.id}
                                role={partner.role || "karyawan"}
                                avatarUrl={partner.avatar_url}
                                size="sm"
                                className="!h-6 !w-6 !border"
                              />
                              <span className="max-w-[130px] truncate">
                                {partner.full_name}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              </div>

              <MascotSprite frame="m0" size="sm" />
            </div>

            <div className="rounded-[14px] border border-line bg-field px-4 py-3 text-xs text-ink">
              <span className="font-bold">Status:</span>{" "}
              {getScheduleStatusMeta(detailItem.schedule.status).label}
            </div>

            <div className="divide-y divide-line rounded-[14px] border border-line bg-card px-4 text-xs">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-muted">Pemohon</span>
                <span className="font-bold text-ink">
                  {detailItem.employeeName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-muted">Kategori</span>
                <span className="font-bold text-ink">
                  {detailItem.schedule.category}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 py-2.5">
                <span className="text-muted">Lokasi Klien</span>
                <span className="inline-flex items-center gap-1.5 text-right font-bold text-ink">
                  <MapPin
                    className="h-3.5 w-3.5 shrink-0 text-pr-text"
                    aria-hidden="true"
                  />
                  {detailItem.schedule.client_location}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 py-2.5">
                <span className="text-muted">Rencana Waktu</span>
                <span className="inline-flex items-center gap-1.5 text-right font-bold text-ink">
                  <Clock
                    className="h-3.5 w-3.5 shrink-0 text-muted"
                    aria-hidden="true"
                  />
                  {formatDateTimeWIB(detailItem.schedule.planned_start)} sampai{" "}
                  {formatDateTimeWIB(detailItem.schedule.planned_end)}
                </span>
              </div>
            </div>

            {detailItem.schedule.description && (
              <div className="rounded-[14px] border border-line bg-field p-3.5">
                <p className="text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
                  Deskripsi Tugas
                </p>
                <p className="mt-1 text-sm text-ink">
                  {detailItem.schedule.description}
                </p>
              </div>
            )}

            {detailItem.schedule.rejection_note && (
              <div className="rounded-[14px] border border-nt/20 bg-err p-3.5">
                <p className="text-[11px] font-bold tracking-[0.05em] text-nt uppercase">
                  Alasan Penolakan
                </p>
                <p className="mt-1 text-sm font-medium text-nt">
                  {detailItem.schedule.rejection_note}
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Tutup
              </button>
              {detailItem.schedule.status === "pending" && (
                <>
                  <button
                    type="button"
                    disabled={processingId === detailItem.schedule.id}
                    onClick={() => openRejectModal(detailItem.schedule)}
                    className="min-h-[44px] rounded-[12px] bg-err px-4 py-2 text-xs font-bold text-nt hover:bg-[#fbd0d0] disabled:opacity-50"
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    disabled={processingId === detailItem.schedule.id}
                    onClick={() =>
                      void handleApproveSchedule(detailItem.schedule)
                    }
                    className="min-h-[44px] rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover disabled:opacity-50"
                  >
                    {processingId === detailItem.schedule.id
                      ? "Memproses..."
                      : "Setujui Jadwal"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {detailItem && detailItem.kind === "claim" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line bg-field px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar name={detailItem.employeeName} size="md" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone="info" className="uppercase">
                      KLAIM
                    </StatusPill>
                    <StatusPill
                      tone={getClaimStatusMeta(detailItem.claim.status).tone}
                    >
                      {getClaimStatusMeta(detailItem.claim.status).label}
                    </StatusPill>
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-ink">
                    {detailItem.employeeName}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {detailItem.employeeRole}
                  </p>
                </div>
              </div>

              <MascotSprite frame="m0" size="sm" />
            </div>

            <div className="rounded-[14px] border border-line bg-field px-4 py-3 text-xs text-ink">
              <span className="font-bold">Status:</span>{" "}
              {getClaimStatusMeta(detailItem.claim.status).label}
            </div>

            <div className="divide-y divide-line rounded-[14px] border border-line bg-card px-4 text-xs">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-muted">Pemohon</span>
                <span className="font-bold text-ink">
                  {detailItem.employeeName}
                </span>
              </div>
              {detailItem.claim.schedule && (
                <div className="flex items-start justify-between gap-3 py-2.5">
                  <span className="text-muted">Pekerjaan</span>
                  <span className="text-right font-bold text-ink">
                    {detailItem.claim.schedule.title} ·{" "}
                    {detailItem.claim.schedule.client_location}
                  </span>
                </div>
              )}
              {(detailItem.claim.items || []).map((row) => (
                <div
                  key={row.id}
                  className="flex items-start justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">
                      {row.description || row.category}
                    </p>
                    <p className="text-[11px] text-muted">
                      {row.category} · {row.expense_date}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-ink">
                    {formatRupiah(row.amount)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="font-bold text-muted">Total Diajukan</span>
                <span className="text-sm font-extrabold text-ink">
                  {formatRupiah(detailItem.claim.total_submitted)}
                </span>
              </div>
              {detailItem.claim.status !== "pending" && (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="font-bold text-muted">Total Disetujui</span>
                  <span className="text-sm font-extrabold text-okt">
                    {formatRupiah(detailItem.claim.total_approved)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Tutup
              </button>
              {detailItem.claim.status === "pending" && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/direktur/klaim?claimId=${encodeURIComponent(detailItem.claim.id)}`
                    )
                  }
                  className="min-h-[44px] rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  Tinjau klaim
                </button>
              )}
              {detailItem.claim.status === "approved" && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/direktur/klaim?claimId=${encodeURIComponent(detailItem.claim.id)}&action=transfer`
                    )
                  }
                  className="min-h-[44px] rounded-[12px] bg-ok-btn px-4 py-2 text-xs font-bold text-white hover:bg-ok-btn-hover"
                >
                  Lanjut ke Transfer
                </button>
              )}
            </div>
          </div>
        )}
      </AppModal>

      <AppModal
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectFormError(null);
        }}
        title="Tolak Pengajuan Jadwal"
        subtitle={
          rejectTarget
            ? `Tuliskan alasan penolakan untuk "${rejectTarget.title}" agar karyawan dapat segera merevisi.`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="reject-schedule-note"
              className="block text-xs font-bold text-ink"
            >
              Alasan Penolakan (Wajib)
            </label>
            <textarea
              id="reject-schedule-note"
              rows={3}
              required
              aria-invalid={Boolean(rejectFormError)}
              aria-describedby={
                rejectFormError ? "reject-schedule-note-error" : undefined
              }
              value={rejectionNote}
              onChange={(e) => {
                setRejectionNote(e.target.value);
                if (rejectFormError) setRejectFormError(null);
              }}
              placeholder="Contoh: Prioritaskan kunjungan darurat ke klien lain terlebih dahulu."
              className="mt-1.5 min-h-[96px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink transition-colors focus:border-pr focus:outline-none"
            />
            {rejectFormError && (
              <p
                id="reject-schedule-note-error"
                role="alert"
                className="mt-1.5 text-xs font-semibold text-nt"
              >
                {rejectFormError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setRejectTarget(null);
                setRejectFormError(null);
              }}
              className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                rejectTarget ? processingId === rejectTarget.id : false
              }
              onClick={() => void handleConfirmReject()}
              className="min-h-[44px] rounded-[12px] bg-badge px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#a31f16] disabled:opacity-50"
            >
              {rejectTarget && processingId === rejectTarget.id
                ? "Memproses..."
                : "Konfirmasi Tolak"}
            </button>
          </div>
        </div>
      </AppModal>
    </div>
  );
}
