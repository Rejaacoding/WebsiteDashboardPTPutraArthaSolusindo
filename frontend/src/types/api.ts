export type UserRole = "karyawan" | "direktur";

export type ScheduleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export type ReportStatus = "submitted" | "reviewed";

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
  actual_start?: string | null;
  actual_end?: string | null;
  actual_change_reason?: string | null;
  participant_ids?: string[];
  creator?: {
    id: string;
    full_name: string;
    jabatan: string | null;
  };
}

export interface WorkReportItem {
  id: string;
  schedule_id: string;
  submitted_by: string;
  summary: string;
  technical_notes: string | null;
  issues_found: string | null;
  evidence_url: string | null;
  actual_start: string;
  actual_end: string;
  actual_change_reason: string | null;
  status: ReportStatus;
  director_note: string | null;
  created_at: string;
  schedule?: {
    id: string;
    title: string;
    client_location: string;
    category: string;
    planned_start: string;
    planned_end: string;
    status: ScheduleStatus;
  };
  submitter?: {
    id: string;
    full_name: string;
    jabatan: string | null;
  };
}