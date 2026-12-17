import type { ScheduleStatus } from "../types/api";

export interface ScheduleStatusStyle {
  key: "pending" | "approved" | "completed";
  label: string;
  shortLabel: string;
  dotColor: string;
  bgColor: string;
  borderColor: string;
  textColor: string;
  pillTone: "warning" | "info" | "success" | "neutral" | "danger";
}

export const CALENDAR_STATUS_LEGEND: ScheduleStatusStyle[] = [
  {
    key: "pending",
    label: "Menunggu persetujuan",
    shortLabel: "Menunggu",
    dotColor: "#d97706",
    bgColor: "#fef3c7",
    borderColor: "#f59e0b",
    textColor: "#78350f",
    pillTone: "warning",
  },
  {
    key: "approved",
    label: "Jadwal disetujui",
    shortLabel: "Disetujui",
    dotColor: "#2563eb",
    bgColor: "#dbeafe",
    borderColor: "#3b82f6",
    textColor: "#1e3a8a",
    pillTone: "info",
  },
  {
    key: "completed",
    label: "Selesai",
    shortLabel: "Selesai",
    dotColor: "#059669",
    bgColor: "#d1fae5",
    borderColor: "#10b981",
    textColor: "#065f46",
    pillTone: "success",
  },
];

export function getScheduleStatusStyle(status: ScheduleStatus): ScheduleStatusStyle {
  if (status === "completed") return CALENDAR_STATUS_LEGEND[2];
  if (status === "approved") return CALENDAR_STATUS_LEGEND[1];
  return CALENDAR_STATUS_LEGEND[0];
}
