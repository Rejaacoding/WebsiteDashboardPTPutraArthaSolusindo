import { formatDateTimeWIB } from "../lib/date";
import { formatRupiah } from "../lib/format";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../types/api";

export type NotificationKind = "schedule" | "report" | "claim" | "transfer";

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

function toTimestamp(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = new Date(iso).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function buildKaryawanNotifications(
  schedules: WorkScheduleItem[],
  claims: ExpenseClaimItem[],
  currentUserId: string,
  reports: WorkReportItem[] = []
): NotificationSummary {
  const activeSchedules = schedules.filter((s) => s.is_deleted !== true);

  const invitedSchedules = activeSchedules.filter(
    (s) =>
      s.created_by !== currentUserId &&
      ["pending", "approved"].includes(s.status)
  );
  const rejectedSchedules = activeSchedules.filter(
    (s) => s.created_by === currentUserId && s.status === "rejected"
  );
  const approvedSchedules = activeSchedules.filter(
    (s) => s.created_by === currentUserId && s.status === "approved"
  );

  // Klaim privat: hanya klaim milik user yang sedang login
  const myClaims = claims.filter(
    (c) => (c.recipient_profile_id || c.submitted_by) === currentUserId
  );
  const rejectedClaims = myClaims.filter((c) => c.status === "rejected");
  const approvedClaims = myClaims.filter((c) => c.status === "approved");
  const transferredClaims = myClaims.filter((c) => c.status === "claimed");

  // Log Work Report baru pada proyek yang melibatkan user (bukan dibuat sendiri)
  const teamReports = reports.filter(
    (r) => r.status !== "draft" && r.submitted_by !== currentUserId
  );

  const badgeCount =
    invitedSchedules.length +
    rejectedSchedules.length +
    approvedSchedules.length +
    rejectedClaims.length +
    approvedClaims.length +
    transferredClaims.length;

  const items: DerivedNotification[] = [
    ...invitedSchedules.map((s) => ({
      id: `sch-inv-${s.id}`,
      kind: "schedule" as const,
      title: `${s.creator?.full_name || "Rekan tim"} mengajak kamu untuk bekerja`,
      subtitle: `${s.title} · ${formatDateTimeWIB(s.planned_start)}`,
      to: "/karyawan/kalender",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...rejectedSchedules.map((s) => ({
      id: `sch-rej-${s.id}`,
      kind: "schedule" as const,
      title: `Jadwal perlu revisi: ${s.title}`,
      subtitle: s.rejection_note || s.client_location,
      to: "/karyawan/kalender",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...approvedSchedules.map((s) => ({
      id: `sch-app-${s.id}`,
      kind: "schedule" as const,
      title: `Jadwal "${s.title}" disetujui`,
      subtitle: `${s.client_location} · ${formatDateTimeWIB(s.planned_start)}`,
      to: "/karyawan/kalender",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...teamReports.map((r) => ({
      id: `rep-team-${r.id}`,
      kind: "report" as const,
      title: `Log Work Report baru: ${r.schedule?.title || "Pekerjaan tim"}`,
      subtitle: `${r.submitter?.full_name || "PIC"} · ${r.schedule?.status === "completed" ? "Selesai" : "In Progress"}`,
      to: "/karyawan/laporan-kerja",
      actionable: false,
      sortTime: toTimestamp(r.updated_at || r.created_at),
    })),
    ...rejectedClaims.map((c) => ({
      id: `clm-rej-${c.id}`,
      kind: "claim" as const,
      title: `Klaim ${c.claim_number} ditolak`,
      subtitle: c.rejection_note || formatRupiah(c.total_submitted),
      to: "/karyawan/klaim-saya",
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...approvedClaims.map((c) => ({
      id: `clm-app-${c.id}`,
      kind: "claim" as const,
      title: `Klaim ${c.claim_number} disetujui (Siap Transfer)`,
      subtitle: formatRupiah(c.total_approved || c.total_submitted),
      to: "/karyawan/klaim-saya",
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...transferredClaims.map((c) => ({
      id: `clm-trf-${c.id}`,
      kind: "transfer" as const,
      title: `Klaim ${c.claim_number} sudah ditransfer`,
      subtitle: `${formatRupiah(c.total_approved || c.total_submitted)} · ${formatDateTimeWIB(c.transfer_at || c.reviewed_at || c.created_at)}`,
      to: "/karyawan/klaim-saya",
      actionable: true,
      sortTime: toTimestamp(c.transfer_at || c.reviewed_at || c.created_at),
    })),
  ].sort((a, b) => b.sortTime - a.sortTime);

  return { badgeCount, items };
}

export function buildDirekturNotifications(
  schedules: WorkScheduleItem[],
  claims: ExpenseClaimItem[],
  reports: WorkReportItem[] = []
): NotificationSummary {
  const activeSchedules = schedules.filter((s) => s.is_deleted !== true);
  const pendingSchedules = activeSchedules.filter((s) => s.status === "pending");
  const editedSchedules = activeSchedules.filter((s) => Boolean(s.edit_reason));
  const pendingClaims = claims.filter((c) => c.status === "pending");
  const readyTransferClaims = claims.filter((c) => c.status === "approved");
  const recentReports = reports.filter((r) => r.status !== "draft").slice(0, 5);

  const badgeCount =
    pendingSchedules.length +
    pendingClaims.length +
    readyTransferClaims.length;

  const items: DerivedNotification[] = [
    ...pendingSchedules.map((s) => ({
      id: `dir-sch-${s.id}`,
      kind: "schedule" as const,
      title: `Pengajuan jadwal baru: ${s.title}`,
      subtitle: `${s.creator?.full_name || "Karyawan"} · ${formatDateTimeWIB(s.planned_start)}`,
      to: "/direktur/persetujuan",
      actionable: true,
      sortTime: toTimestamp(s.planned_start),
    })),
    ...editedSchedules.map((s) => ({
      id: `dir-sch-edit-${s.id}`,
      kind: "schedule" as const,
      title: `Jadwal diedit: ${s.title}`,
      subtitle: `${s.creator?.full_name || "Karyawan"} · Alasan: ${s.edit_reason}`,
      to: "/direktur/laporan-tim",
      actionable: false,
      sortTime: toTimestamp(s.edited_at || s.planned_start),
    })),
    ...pendingClaims.map((c) => ({
      id: `dir-clm-p-${c.id}`,
      kind: "claim" as const,
      title: `Klaim baru ${c.claim_number}`,
      subtitle: `${c.recipient?.full_name || c.submitter?.full_name || "Karyawan"} · ${formatRupiah(c.total_submitted)}`,
      to: "/direktur/klaim-tim",
      actionable: true,
      sortTime: toTimestamp(c.created_at),
    })),
    ...readyTransferClaims.map((c) => ({
      id: `dir-clm-a-${c.id}`,
      kind: "transfer" as const,
      title: `Siap ditransfer ${c.claim_number}`,
      subtitle: `${c.recipient?.full_name || c.submitter?.full_name || "Karyawan"} · ${formatRupiah(c.total_approved || c.total_submitted)}`,
      to: "/direktur/klaim-tim",
      actionable: true,
      sortTime: toTimestamp(c.reviewed_at || c.created_at),
    })),
    ...recentReports.map((r) => ({
      id: `dir-rep-${r.id}`,
      kind: "report" as const,
      title: `Log Work Report: ${r.schedule?.title || "Pekerjaan"}`,
      subtitle: `${r.submitter?.full_name || "PIC"} · ${r.schedule?.status === "completed" ? "Selesai" : "In Progress"}`,
      to: "/direktur/laporan-tim",
      actionable: false,
      sortTime: toTimestamp(r.updated_at || r.created_at),
    })),
  ].sort((a, b) => b.sortTime - a.sortTime);

  return { badgeCount, items };
}
