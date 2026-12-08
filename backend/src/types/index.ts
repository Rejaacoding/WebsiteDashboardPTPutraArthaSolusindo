export type UserRole = "karyawan" | "direktur";

export type ScheduleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export type ReportStatus = "submitted" | "reviewed";

export interface JwtUserPayload {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
}

export interface WorkSchedule {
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
  actual_start: string | null;
  actual_end: string | null;
  actual_change_reason: string | null;
  created_at: string;
  updated_at: string;
  participant_ids?: string[];
}

export interface CreateScheduleInput {
  title: string;
  client_location: string;
  category: string;
  planned_start: string;
  planned_end: string;
  description?: string;
  submit_now?: boolean;
  participant_ids?: string[];
}

export interface WorkReport {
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
  updated_at: string;
}

export interface CreateReportInput {
  schedule_id: string;
  summary: string;
  technical_notes?: string;
  issues_found?: string;
  evidence_url?: string;
  actual_start: string;
  actual_end: string;
  actual_change_reason?: string;
}