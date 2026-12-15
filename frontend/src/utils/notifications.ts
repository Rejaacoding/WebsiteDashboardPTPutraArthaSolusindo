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
  currentUserId?: string,
  reports: WorkReportItem[] = []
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

  const approvedClaims = claims.filter((c) => c.status === "approved");
  const rejectedClaims = claims.filter((c) => c.status === "rejected");
  const claimedClaims = claims.filter((c) => c.status === "claimed");

  const pendingConfirmations = currentUserId
    ? claims.filter(
        (c) =>
          c.status === "pending" &&
          Array.isArray(c.confirmations) &&
          c.confirmations.some(
            (conf) => conf.profile_id === currentUserId && conf.status === "pending"
          )
      )
    : [];

  const reviewedReports = reports.filter((r) => r.status === "reviewed");
  const invalidReports = reports.filter((r) => r.status === "invalid");

  const badgeCount =
    invitedSchedules.length +
    rejectedSchedules.length +
    approvedSchedules.length +
    approvedClaims.length +
    rejectedClaims.length +
    pendingConfirmations.length +
    reviewedReports.length +
    invalidReports.length;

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
    ...approvedSchedules.map((s) => ({
      id: `sch-app-${s.id}`,
      kind: "report" as const,
      title: `${s.title} disetujui`,
      subtitle: formatScheduleRangeWIB(s.planned_start, s.planned_end),
      to: "/karyawan/laporan-kerja",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...reviewedReports.map((r) => ({
      id: `rep-acc-${r.id}`,
      kind: "report" as const,
      title: `Work report di-ACC Direktur: ${r.schedule?.title || "Laporan kerja"}`,
      subtitle: "Klaim biaya untuk jadwal ini kini terbuka",
      to: "/karyawan/ajukan-klaim",
      actionable: true,
      sortTime: toTimestamp(r.updated_at || r.created_at),
    })),
    ...invalidReports.map((r) => ({
      id: `rep-inv-${r.id}`,
      kind: "report" as const,
      title: `Work report tidak valid: ${r.schedule?.title || "Laporan kerja"}`,
      subtitle: "Melewati batas 2 jam tanpa tindakan · Hubungi Direktur",
      to: "/karyawan/laporan-kerja",
      actionable: true,
      sortTime: toTimestamp(r.auto_invalidated_at || r.updated_at || r.created_at),
    })),
    ...pendingConfirmations.map((c) => ({
      id: `clm-cnf-${c.id}`,
      kind: "claim" as const,
      title: `Konfirmasi klaim tim ${c.claim_number}`,
      subtitle: `${c.submitter?.full_name || "Rekan"} · ${formatRupiah(c.total_submitted)} · Sesuai/Sanggah`,
      to: `/karyawan/klaim-saya?claimId=${encodeURIComponent(c.id)}`,
      actionable: true,
      sortTime: toTimestamp(c.created_at),
    })),
    ...approvedClaims.map((c) => ({
      id: `clm-app-${c.id}`,
      kind: "claim" as const,
      title: `Klaim ${c.claim_number} disetujui (Siap Transfer)`,
      subtitle: `${formatRupiah(c.total_approved)} · Menunggu pencairan Direktur`,
      to: `/karyawan/klaim-saya?claimId=${encodeURIComponent(c.id)}`,
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...rejectedClaims.map((c) => ({
      id: `clm-rej-${c.id}`,
      kind: "claim" as const,
      title: `Klaim ${c.claim_number} ditolak`,
      subtitle: c.schedule?.title || "Pengeluaran umum",
      to: `/karyawan/klaim-saya?claimId=${encodeURIComponent(c.id)}`,
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...claimedClaims.map((c) => ({
      id: `clm-trf-${c.id}`,
      kind: "transfer" as const,
      title: `Klaim ${c.claim_number} sudah ditransfer`,
      subtitle: `${formatRupiah(c.total_approved)} · Claimed`,
      to: `/karyawan/klaim-saya?claimId=${encodeURIComponent(c.id)}`,
      actionable: true,
      sortTime: toTimestamp(c.transfer_at || c.created_at),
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
  ];

  items.sort((a, b) => {
    if (a.actionable !== b.actionable) return a.actionable ? -1 : 1;
    return b.sortTime - a.sortTime;
  });

  return {
    badgeCount,
    items: items.slice(0, 12),
  };
}

export function buildDirekturNotifications(
  schedules: WorkScheduleItem[],
  claims: ExpenseClaimItem[],
  reports: WorkReportItem[]
): NotificationSummary {
  const pendingSchedules = schedules.filter((s) => s.status === "pending");
  const pendingClaims = claims.filter((c) => c.status === "pending");
  const disputedClaims = claims.filter(
    (c) =>
      c.status === "pending" &&
      Array.isArray(c.confirmations) &&
      c.confirmations.some((conf) => conf.status === "disputed")
  );
  const approvedUnpaidClaims = claims.filter((c) => c.status === "approved");
  const submittedReports = reports.filter((r) => r.status === "submitted");
  const invalidReports = reports.filter((r) => r.status === "invalid");

  const badgeCount =
    pendingSchedules.length +
    pendingClaims.length +
    approvedUnpaidClaims.length +
    submittedReports.length +
    invalidReports.length;

  const items: DerivedNotification[] = [
    ...disputedClaims.map((c) => ({
      id: `dir-clm-disp-${c.id}`,
      kind: "claim" as const,
      title: `Klaim ${c.claim_number} disanggah rekan tim`,
      subtitle: `${c.submitter?.full_name || "Karyawan"} · ${formatRupiah(c.total_submitted)}`,
      to: `/direktur/klaim?claimId=${encodeURIComponent(c.id)}`,
      actionable: true,
      sortTime: toTimestamp(c.created_at) + 1000,
    })),
    ...invalidReports.map((r) => ({
      id: `dir-rep-inv-${r.id}`,
      kind: "report" as const,
      title: "Work report tidak valid (lewat 2 jam)",
      subtitle: `${r.submitter?.full_name || "Teknisi"} · ${r.schedule?.title || "Laporan kerja"}`,
      to: "/direktur/laporan-tim",
      actionable: true,
      sortTime: toTimestamp(r.auto_invalidated_at || r.updated_at || r.created_at),
    })),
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
    items: items.slice(0, 12),
  };
}
