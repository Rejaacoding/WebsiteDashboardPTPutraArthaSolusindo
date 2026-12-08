export type UserRole = "karyawan" | "direktur";

export type ScheduleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export type ReportStatus = "submitted" | "reviewed";
export type ClaimStatus = "pending" | "approved" | "rejected" | "paid";
export type LeaveStatus = "pending" | "approved" | "rejected";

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

export interface ExpenseClaimItem {
  id: string;
  submitted_by: string;
  schedule_id: string | null;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  receipt_url: string | null;
  status: ClaimStatus;
  rejection_note: string | null;
  reviewed_at: string | null;
  paid_at: string | null;
  created_at: string;
  schedule?: {
    id: string;
    title: string;
    client_location: string;
    planned_start: string;
  } | null;
  submitter?: {
    id: string;
    full_name: string;
    jabatan: string | null;
    bank_name: string | null;
    bank_account_number: string | null;
    bank_account_holder: string | null;
  };
}

export interface LeaveRequestItem {
  id: string;
  submitted_by: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  rejection_note: string | null;
  created_at: string;
  submitter?: {
    id: string;
    full_name: string;
    jabatan: string | null;
  };
}