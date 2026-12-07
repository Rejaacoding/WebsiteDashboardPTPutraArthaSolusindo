export type UserRole = "karyawan" | "direktur";

export type ScheduleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  jabatan: string | null;
}

export interface WorkScheduleItem {
  id: string;
  created_by: string;
  title: string;
  client_location: string;
  category: string;
  planned_start: string;
  planned_end: string;
  description: string | null;
  status: ScheduleStatus;
  rejection_note: string | null;
  participant_ids?: string[];
  creator?: {
    id: string;
    full_name: string;
    jabatan: string | null;
  };
}
