import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Eye,
  MapPin,
  Receipt,
  RefreshCw,
  X,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import type { ExpenseClaimItem, WorkScheduleItem } from "../../types/api";

type QueueFilter = "actionable" | "all" | "schedule" | "claim";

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
  tone: "warning" | "success" | "danger" | "info" | "neutral" | "accent";
} {
  switch (status) {
    case "pending":
      return { label: "Menunggu", tone: "warning" };
    case "approved":
      return { label: "Disetujui", tone: "success" };
    case "completed":
      return { label: "Selesai", tone: "success" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Draft", tone: "neutral" };
  }
}

function getClaimStatusMeta(status: ExpenseClaimItem["status"]): {
  label: string;
  tone: "warning" | "success" | "danger" | "info" | "neutral" | "accent";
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

function isSameMonth(isoString: string | null | undefined, now: Date): boolean {
  if (!isoString) return false;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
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

  // Modal rincian pengajuan (Mockup Hal. 9)
  const [detailItem, setDetailItem] = useState<UnifiedQueueItem | null>(null);

  // Modal penolakan jadwal wajib mengisi alasan
  const [rejectTarget, setRejectTarget] = useState<WorkScheduleItem | null>(null);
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
    const now = new Date();
    const pendingSchedules = schedules.filter((s) => s.status === "pending");
    const pendingClaims = claims.filter((c) => c.status === "pending");
    const approvedUnpaidClaims = claims.filter((c) => c.status === "approved");
    const claimedThisMonth = claims.filter(
      (c) =>
        c.status === "claimed" &&
        isSameMonth(c.transfer_at || c.reviewed_at || c.created_at, now)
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
        item.schedule?.client_location ? ` · ${item.schedule.client_location}` : ""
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

  const filteredItems = useMemo(() => {
    return unifiedItems.filter((item) => {
      if (filter === "actionable") {
        return (
          item.status === "pending" ||
          (item.kind === "claim" && item.status === "approved")
        );
      }
      if (filter === "schedule") return item.kind === "schedule";
      if (filter === "claim") return item.kind === "claim";
      return true;
    });
  }, [unifiedItems, filter]);

  async function handleApproveSchedule(schedule: WorkScheduleItem) {
    setProcessingId(schedule.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await apiRequest(`/api/schedules/${schedule.id}/approve`, { method: "PATCH" });
      setSuccessMessage(`Jadwal "${schedule.title}" berhasil disetujui.`);
      setDetailItem(null);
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
      setRejectFormError("Alasan penolakan wajib diisi.");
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
      await loadQueue();
    } catch (err) {
      setRejectFormError(
        err instanceof Error ? err.message : "Gagal menolak jadwal."
      );
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Persetujuan
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Tinjau antrean jadwal kerja dan klaim biaya tim secara terpadu.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadQueue()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E7E0D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Muat ulang
          </button>
          <img
            src="/mascots/persetujuan.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
        </div>
      </div>

      {/* Feedback banners */}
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
            onClick={() => void loadQueue()}
            className="cursor-pointer rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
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

      {/* 3 KPI Cards (compact p-4) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-[#E7E0D8] bg-white p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
            MENUNGGU PERSETUJUAN
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#1C1917]">
            {loading ? "-" : kpi.pendingTotal}
          </p>
          <p className="mt-1 text-xs text-[#57534E]">
            {kpi.pendingSchedulesCount} jadwal · {kpi.pendingClaimsCount} klaim
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E0D8] bg-white p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
            DISETUJUI, BELUM TRANSFER
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#C2410C]">
            {loading ? "-" : kpi.approvedUnpaidCount}
          </p>
          <p className="mt-1 text-xs text-[#57534E]">
            Total {formatRupiah(kpi.approvedUnpaidTotal)} siap dicairkan
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E0D8] bg-white p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
            KLAIM SELESAI BULAN INI
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#047857]">
            {loading ? "-" : kpi.claimedThisMonthCount}
          </p>
          <p className="mt-1 text-xs text-[#57534E]">
            Total {formatRupiah(kpi.claimedThisMonthTotal)} telah ditransfer
          </p>
        </div>
      </div>

      {/* Unified Approval Queue */}
      <div className="rounded-xl border border-[#E7E0D8] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E0D8] px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-[#1C1917]">Daftar pengajuan</h2>
            <p className="text-xs text-[#78716C]">
              Menampilkan {filteredItems.length} pengajuan jadwal dan klaim biaya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter daftar pengajuan">
            {(
              [
                { key: "actionable", label: "Perlu tindakan" },
                { key: "all", label: "Semua" },
                { key: "schedule", label: "Jadwal" },
                { key: "claim", label: "Klaim" },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.key)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#C2410C] text-white"
                      : "border border-[#E7E0D8] bg-[#FAF8F6] text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5 p-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-12 animate-pulse rounded-lg border border-[#E7E0D8] bg-[#FAF8F6]"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-semibold text-[#1C1917]">
              Tidak ada pengajuan untuk filter ini.
            </p>
            <p className="mt-1 text-xs text-[#78716C]">
              Semua antrean persetujuan jadwal dan klaim terbaru sudah diproses.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E7E0D8]">
            {filteredItems.map((entry) => {
              const statusMeta =
                entry.kind === "schedule"
                  ? getScheduleStatusMeta(entry.status)
                  : getClaimStatusMeta(entry.status);
              const isBusy =
                entry.kind === "schedule" && processingId === entry.schedule.id;

              return (
                <div
                  key={entry.id}
                  className="flex flex-col gap-2.5 px-4 py-3 transition hover:bg-[#FAF8F6] lg:flex-row lg:items-center lg:gap-3"
                >
                  {/* Col 1: Type Badge */}
                  <div className="flex items-center justify-between gap-2 lg:w-22 lg:shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase ${
                        entry.kind === "schedule"
                          ? "border border-[#FED7AA] bg-[#FFF7ED] text-[#9A3412]"
                          : "border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                      }`}
                    >
                      {entry.kind === "schedule" ? (
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Receipt className="h-3 w-3" aria-hidden="true" />
                      )}
                      {entry.kind === "schedule" ? "JADWAL" : "KLAIM"}
                    </span>
                    <div className="lg:hidden">
                      <StatusPill tone={statusMeta.tone}>{statusMeta.label}</StatusPill>
                    </div>
                  </div>

                  {/* Col 2: Avatar + Nama */}
                  <div className="flex items-center gap-2 lg:w-44 lg:shrink-0">
                    <UserAvatar name={entry.employeeName} size="sm" className="shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1C1917]">
                        {entry.employeeName}
                      </p>
                      <p className="truncate text-[11px] text-[#78716C]">
                        {entry.employeeRole}
                      </p>
                    </div>
                  </div>

                  {/* Col 3: Judul pekerjaan & tanggal/lokasi */}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1C1917]">
                      {entry.title}
                    </p>
                    <p className="truncate text-[11px] text-[#57534E]">
                      {entry.subtitle}
                    </p>
                  </div>

                  {/* Col 4: Nominal (ONLY render on KLAIM rows; omit completely on JADWAL rows) */}
                  <div className="lg:w-28 lg:shrink-0 lg:text-right">
                    {entry.kind === "claim" && (
                      <span className="text-xs font-bold text-[#1C1917]">
                        {formatRupiah(entry.nominal)}
                      </span>
                    )}
                  </div>

                  {/* Col 5: Status Pill (desktop) */}
                  <div className="hidden lg:flex lg:w-26 lg:shrink-0 lg:justify-center">
                    <StatusPill tone={statusMeta.tone}>{statusMeta.label}</StatusPill>
                  </div>

                  {/* Col 6: Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 lg:shrink-0">
                    <button
                      type="button"
                      onClick={() => setDetailItem(entry)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E7E0D8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC]"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Detail
                    </button>

                    {entry.kind === "schedule" && entry.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openRejectModal(entry.schedule)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] transition hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Tolak
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleApproveSchedule(entry.schedule)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {isBusy ? "Proses..." : "Setujui"}
                        </button>
                      </>
                    )}

                    {entry.kind === "claim" && entry.status === "pending" && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/direktur/klaim?claimId=${entry.claim.id}`)
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412]"
                      >
                        Tinjau
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}

                    {entry.kind === "claim" && entry.status === "approved" && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/direktur/klaim?claimId=${entry.claim.id}&action=transfer`
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412]"
                      >
                        Transfer
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Sheet Modal (Mockup Page 9) */}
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
        maxWidthClass="max-w-xl"
      >
        {detailItem && detailItem.kind === "schedule" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <UserAvatar name={detailItem.employeeName} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-[#1C1917]">
                    {detailItem.employeeName}
                  </p>
                  <p className="text-xs text-[#78716C]">{detailItem.employeeRole}</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <StatusPill tone={getScheduleStatusMeta(detailItem.schedule.status).tone}>
                  {getScheduleStatusMeta(detailItem.schedule.status).label}
                </StatusPill>
                <img
                  src="/mascots/persetujuan-detail.png"
                  alt="Maskot PT Putra Artha Solusindo"
                  width={56}
                  height={56}
                  className="h-14 w-14 shrink-0 object-contain"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E7E0D8] bg-white p-3">
                <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                  Kategori
                </p>
                <p className="mt-1 text-sm font-semibold text-[#1C1917]">
                  {detailItem.schedule.category}
                </p>
              </div>
              <div className="rounded-lg border border-[#E7E0D8] bg-white p-3">
                <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                  Lokasi Klien
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-[#1C1917]">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#C2410C]" aria-hidden="true" />
                  {detailItem.schedule.client_location}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-[#E7E0D8] bg-white p-3">
              <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                Rencana Waktu
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-[#1C1917]">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#78716C]" aria-hidden="true" />
                {formatDateTimeWIB(detailItem.schedule.planned_start)} s/d{" "}
                {formatDateTimeWIB(detailItem.schedule.planned_end)}
              </p>
            </div>

            {detailItem.schedule.description && (
              <div className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] p-3.5">
                <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                  Deskripsi Tugas
                </p>
                <p className="mt-1 text-sm text-[#57534E]">
                  {detailItem.schedule.description}
                </p>
              </div>
            )}

            {detailItem.schedule.rejection_note && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5">
                <p className="text-[11px] font-semibold text-[#B91C1C] uppercase">
                  Alasan Penolakan
                </p>
                <p className="mt-1 text-sm text-[#B91C1C]">
                  {detailItem.schedule.rejection_note}
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E7E0D8] pt-4">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="cursor-pointer rounded-lg border border-[#E7E0D8] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
              >
                Tutup
              </button>
              {detailItem.schedule.status === "pending" && (
                <>
                  <button
                    type="button"
                    disabled={processingId === detailItem.schedule.id}
                    onClick={() => openRejectModal(detailItem.schedule)}
                    className="cursor-pointer rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50"
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    disabled={processingId === detailItem.schedule.id}
                    onClick={() => void handleApproveSchedule(detailItem.schedule)}
                    className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412] disabled:opacity-50"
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <UserAvatar name={detailItem.employeeName} size="sm" />
                <div>
                  <p className="text-sm font-semibold text-[#1C1917]">
                    {detailItem.employeeName}
                  </p>
                  <p className="text-xs text-[#78716C]">{detailItem.employeeRole}</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <StatusPill tone={getClaimStatusMeta(detailItem.claim.status).tone}>
                  {getClaimStatusMeta(detailItem.claim.status).label}
                </StatusPill>
                <img
                  src="/mascots/persetujuan-detail.png"
                  alt="Maskot PT Putra Artha Solusindo"
                  width={56}
                  height={56}
                  className="h-14 w-14 shrink-0 object-contain"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E7E0D8] bg-white p-3">
                <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                  Total Diajukan
                </p>
                <p className="mt-1 text-base font-bold text-[#1C1917]">
                  {formatRupiah(detailItem.claim.total_submitted)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E7E0D8] bg-white p-3">
                <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                  Total Disetujui
                </p>
                <p className="mt-1 text-base font-bold text-[#047857]">
                  {formatRupiah(detailItem.claim.total_approved)}
                </p>
              </div>
            </div>

            {detailItem.claim.schedule && (
              <div className="rounded-lg border border-[#E7E0D8] bg-white p-3">
                <p className="text-[11px] font-semibold text-[#78716C] uppercase">
                  Jadwal Terkait
                </p>
                <p className="mt-1 text-sm font-medium text-[#1C1917]">
                  {detailItem.claim.schedule.title} ·{" "}
                  {detailItem.claim.schedule.client_location}
                </p>
              </div>
            )}

            <div className="rounded-lg border border-[#E7E0D8] bg-white">
              <div className="border-b border-[#E7E0D8] bg-[#F5F1EC] px-3.5 py-2 text-[11px] font-semibold text-[#57534E] uppercase">
                Rincian Item Biaya ({detailItem.claim.items?.length || 0})
              </div>
              <div className="divide-y divide-[#E7E0D8]">
                {(detailItem.claim.items || []).map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#1C1917]">
                        {row.category} · {row.description}
                      </p>
                      <p className="text-[#78716C]">{row.expense_date}</p>
                    </div>
                    <span className="font-semibold text-[#1C1917]">
                      {formatRupiah(row.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E7E0D8] pt-4">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="cursor-pointer rounded-lg border border-[#E7E0D8] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
              >
                Tutup
              </button>
              {detailItem.claim.status === "pending" && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/direktur/klaim?claimId=${detailItem.claim.id}`)
                  }
                  className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412]"
                >
                  Tinjau klaim
                </button>
              )}
              {detailItem.claim.status === "approved" && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/direktur/klaim?claimId=${detailItem.claim.id}&action=transfer`
                    )
                  }
                  className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412]"
                >
                  Lanjut ke Transfer
                </button>
              )}
            </div>
          </div>
        )}
      </AppModal>

      {/* Modal Alasan Penolakan Jadwal */}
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
          {rejectFormError && (
            <div
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
            >
              {rejectFormError}
            </div>
          )}

          <div>
            <label
              htmlFor="reject-schedule-note"
              className="block text-xs font-semibold text-[#1C1917]"
            >
              Alasan Penolakan (Wajib)
            </label>
            <textarea
              id="reject-schedule-note"
              rows={3}
              required
              value={rejectionNote}
              onChange={(e) => {
                setRejectionNote(e.target.value);
                if (rejectFormError) setRejectFormError(null);
              }}
              placeholder="Contoh: Prioritaskan kunjungan darurat ke klien lain terlebih dahulu."
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setRejectTarget(null);
                setRejectFormError(null);
              }}
              className="cursor-pointer rounded-lg border border-[#E7E0D8] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                !rejectionNote.trim() ||
                (rejectTarget ? processingId === rejectTarget.id : false)
              }
              onClick={() => void handleConfirmReject()}
              className="cursor-pointer rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Konfirmasi Tolak
            </button>
          </div>
        </div>
      </AppModal>
    </div>
  );
}
