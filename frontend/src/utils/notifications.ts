import { formatDateTimeWIB } from "../lib/date";
import { formatRupiah } from "../lib/format";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../types/api";

export type NotificationKind = "schedule" | "claim" | "report" | "transfer";

export interface DerivedNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  subtitle: string;
  to: string;
  actionable: boolean;
  sortTime: number;
}

export interface NotificationSummary {
  badgeCount: number;
  items: DerivedNotification[];
}

function toTimestamp(isoString?: string | null): number {
  if (!isoString) return 0;
  const ms = new Date(isoString).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function formatScheduleRangeWIB(startIso: string, endIso: string): string {
  return `${formatDateTimeWIB(startIso)} sampai ${formatDateTimeWIB(endIso)}`;
}

export function buildKaryawanNotifications(
  schedules: WorkScheduleItem[],
  claims: ExpenseClaimItem[],
  currentUserId?: string
): NotificationSummary {
  const invitedSchedules = currentUserId
    ? schedules.filter(
        (s) =>
          s.created_by !== currentUserId &&
          s.status !== "draft" &&
          s.status !== "rejected"
      )
    : [];
  const rejectedSchedules = schedules.filter((s) => s.status === "rejected");
  const approvedSchedules = schedules.filter((s) => s.status === "approved");
  const pendingSchedules = schedules.filter((s) => s.status === "pending");
  const rejectedClaims = claims.filter((c) => c.status === "rejected");
  const claimedClaims = claims.filter((c) => c.status === "claimed");

  const badgeCount =
    invitedSchedules.length +
    rejectedSchedules.length +
    approvedSchedules.length +
    rejectedClaims.length;

  const items: DerivedNotification[] = [
    ...invitedSchedules.map((s) => {
      const inviterName = s.creator?.full_name || "Rekan kerja";
      return {
        id: `sch-inv-${s.id}`,
        kind: "schedule" as const,
        title: `${inviterName} mengajak kamu untuk bekerja`,
        subtitle: `${s.title} · ${formatScheduleRangeWIB(s.planned_start, s.planned_end)}`,
        to: "/karyawan/kalender?view=agenda",
        actionable: true,
        sortTime: toTimestamp(s.planned_start),
      };
    }),
    ...rejectedSchedules.map((s) => ({
      id: `sch-rej-${s.id}`,
      kind: "schedule" as const,
      title: `Jadwal perlu revisi: ${s.title}`,
      subtitle: formatScheduleRangeWIB(s.planned_start, s.planned_end),
      to: "/karyawan/kalender",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...rejectedClaims.map((c) => ({
      id: `clm-rej-${c.id}`,
      kind: "claim" as const,
      title: `Klaim ${c.claim_number} ditolak`,
      subtitle: c.schedule?.title || "Pengeluaran umum",
      to: "/karyawan/klaim-saya",
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...approvedSchedules.map((s) => ({
      id: `sch-app-${s.id}`,
      kind: "report" as const,
      title: `${s.title} disetujui`,
      subtitle: formatScheduleRangeWIB(s.planned_start, s.planned_end),
      to: "/karyawan/laporan-kerja",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...pendingSchedules.map((s) => ({
      id: `sch-pen-${s.id}`,
      kind: "schedule" as const,
      title: `${s.title} menunggu persetujuan`,
      subtitle: formatScheduleRangeWIB(s.planned_start, s.planned_end),
      to: "/karyawan/kalender",
      actionable: false,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...claimedClaims.map((c) => ({
      id: `clm-trf-${c.id}`,
      kind: "transfer" as const,
      title: `Klaim ${c.claim_number} sudah ditransfer`,
      subtitle: `${formatRupiah(c.total_approved)} · Claimed`,
      to: "/karyawan/klaim-saya",
      actionable: false,
      sortTime: toTimestamp(c.transfer_at || c.created_at),
    })),
  ];

  items.sort((a, b) => {
    if (a.actionable !== b.actionable) return a.actionable ? -1 : 1;
    return b.sortTime - a.sortTime;
  });

  return {
    badgeCount,
    items: items.slice(0, 6),
  };
}

export function buildDirekturNotifications(
  schedules: WorkScheduleItem[],
  claims: ExpenseClaimItem[],
  reports: WorkReportItem[]
): NotificationSummary {
  const pendingSchedules = schedules.filter((s) => s.status === "pending");
  const pendingClaims = claims.filter((c) => c.status === "pending");
  const approvedUnpaidClaims = claims.filter((c) => c.status === "approved");
  const submittedReports = reports.filter((r) => r.status === "submitted");

  const badgeCount =
    pendingSchedules.length +
    pendingClaims.length +
    approvedUnpaidClaims.length +
    submittedReports.length;

  const items: DerivedNotification[] = [
    ...pendingSchedules.map((s) => ({
      id: `dir-sch-${s.id}`,
      kind: "schedule" as const,
      title: "Pengajuan jadwal baru",
      subtitle: `${s.creator?.full_name || "Teknisi"} · ${s.title}`,
      to: "/direktur/persetujuan",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...pendingClaims.map((c) => ({
      id: `dir-clm-${c.id}`,
      kind: "claim" as const,
      title: `Klaim baru · ${formatRupiah(c.total_submitted)}`,
      subtitle: `${c.submitter?.full_name || "Karyawan"} · ${c.claim_number}`,
      to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}`,
      actionable: true,
      sortTime: toTimestamp(c.created_at),
    })),
    ...approvedUnpaidClaims.map((c) => ({
      id: `dir-trf-${c.id}`,
      kind: "transfer" as const,
      title: "Siap ditransfer",
      subtitle: `${c.submitter?.full_name || "Karyawan"} · ${formatRupiah(c.total_approved)}`,
      to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}&action=transfer`,
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...submittedReports.map((r) => ({
      id: `dir-rep-${r.id}`,
      kind: "report" as const,
      title: "Work report menunggu tinjauan",
      subtitle: `${r.submitter?.full_name || "Teknisi"} · ${r.schedule?.title || "Laporan kerja"}`,
      to: "/direktur/laporan-tim",
      actionable: true,
      sortTime: toTimestamp(r.created_at),
    })),
  ];

  items.sort((a, b) => b.sortTime - a.sortTime);

  return {
    badgeCount,
    items: items.slice(0, 6),
  };
}
