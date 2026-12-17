export type UserRole = "karyawan" | "direktur";
export type AvailabilityStatus = "bekerja" | "beristirahat" | "libur" | "sakit" | "izin";

export type ScheduleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export type ReportStatus = "draft" | "submitted" | "reviewed" | "invalid";
export type ReportResultStatus = "tuntas" | "sebagian" | "perlu_kunjungan_ulang";
export type ClaimStatus = "pending" | "approved" | "rejected" | "claimed";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  jabatan: string | null;
  bank_name?: string | null;
  bank_account_number?: string | null;
  bank_account_holder?: string | null;
  avatar_url?: string | null;
  availability_status?: AvailabilityStatus | null;
  status_start_time?: string | null;
  status_end_time?: string | null;
  status_days?: number | null;
  status_note?: string | null;
  status_updated_at?: string | null;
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
  is_deleted?: boolean;
  deleted_at?: string | null;
  delete_reason?: string | null;
  edit_reason?: string | null;
  edited_at?: string | null;
  work_reports_count?: number;
  participant_ids?: string[];
  participants?: Array<{
    id: string;
    full_name: string;
    jabatan: string | null;
    role?: UserRole;
    avatar_url?: string | null;
    availability_status?: AvailabilityStatus | null;
    status_start_time?: string | null;
    status_end_time?: string | null;
    status_days?: number | null;
    status_note?: string | null;
    status_updated_at?: string | null;
  }>;
  creator?: {
    id: string;
    full_name: string;
    jabatan: string | null;
    role?: UserRole;
    avatar_url?: string | null;
    availability_status?: AvailabilityStatus | null;
    status_start_time?: string | null;
    status_end_time?: string | null;
    status_days?: number | null;
    status_note?: string | null;
    status_updated_at?: string | null;
  };
}

export interface WorkReportItem {
  id: string;
  schedule_id: string;
  submitted_by: string;
  summary: string;
  result_status?: ReportResultStatus;
  technical_notes: string | null;
  issues_found: string | null;
  photo_paths?: string[];
  document_path?: string | null;
  actual_start: string;
  actual_end: string;
  duration_minutes?: number | null;
  actual_change_reason: string | null;
  status: ReportStatus;
  auto_invalidated_at?: string | null;
  updated_at?: string | null;
  contributors?: Array<{ id: string; full_name: string; jabatan?: string | null }>;
  director_note: string | null;
  created_at: string;
  schedule?: {
    id: string;
    created_by?: string;
    title: string;
    client_location: string;
    category: string;
    planned_start: string;
    planned_end: string;
    actual_start?: string | null;
    actual_end?: string | null;
    edit_reason?: string | null;
    edited_at?: string | null;
    is_deleted?: boolean;
    deleted_at?: string | null;
    delete_reason?: string | null;
    status: ScheduleStatus;
  };
  submitter?: {
    id: string;
    full_name: string;
    jabatan: string | null;
  };
}

export interface ClaimItemRow {
  id: string;
  claim_id: string;
  category: string;
  expense_date: string;
  amount: number;
  description: string;
  receipt_path: string | null;
  is_approved: boolean;
  paid_by_profile_id?: string | null;
  receipt_hash?: string | null;
  paid_by?: {
    id: string;
    full_name: string;
    jabatan?: string | null;
    bank_name?: string | null;
    bank_account_number?: string | null;
    bank_account_holder?: string | null;
  } | null;
}

export interface ClaimConfirmationRow {
  id: string;
  profile_id: string;
  status: "pending" | "confirmed" | "disputed";
  dispute_reason: string | null;
  responded_at: string | null;
  profile?: {
    id: string;
    full_name: string;
    jabatan?: string | null;
  } | null;
}

export interface BankSnapshot {
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
}

export interface ExpenseClaimItem {
  id: string;
  claim_number: string;
  claim_group_id?: string | null;
  submitted_by: string;
  recipient_profile_id?: string | null;
  schedule_id: string | null;
  status: ClaimStatus;
  total_submitted: number;
  total_approved: number;
  bank_snapshot: BankSnapshot | null;
  director_note: string | null;
  rejection_note: string | null;
  transfer_at: string | null;
  transfer_proof_path: string | null;
  reviewed_at: string | null;
  created_at: string;
  anomaly_flag?: string | null;
  team_confirmation_deadline?: string | null;
  confirmations?: ClaimConfirmationRow[];
  items: ClaimItemRow[];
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
  recipient?: {
    id: string;
    full_name: string;
    jabatan: string | null;
    bank_name: string | null;
    bank_account_number: string | null;
    bank_account_holder: string | null;
  } | null;
}

export type LeaveStatus = "pending" | "approved" | "rejected";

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
