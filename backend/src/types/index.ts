export type UserRole = "karyawan" | "direktur";

export type ScheduleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "completed";

export type ReportStatus = "draft" | "submitted" | "reviewed";
export type ReportResultStatus = "tuntas" | "sebagian" | "perlu_kunjungan_ulang";
export type ClaimStatus = "pending" | "approved" | "rejected" | "claimed";
export type LeaveStatus = "pending" | "approved" | "rejected";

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
  is_deleted?: boolean;
  deleted_at?: string | null;
  delete_reason?: string | null;
  edit_reason?: string | null;
  edited_at?: string | null;
  work_reports_count?: number;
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
  edit_reason?: string;
}

export interface CompleteScheduleInput {
  actual_start?: string;
  actual_end?: string;
  actual_change_reason?: string;
}

export interface CreateReportInput {
  schedule_id: string;
  summary: string;
  result_status?: ReportResultStatus;
  technical_notes?: string;
  issues_found?: string;
  photo_paths?: string[];
  document_path?: string | null;
  actual_start?: string;
  actual_end?: string;
  submit_now?: boolean;
}

export interface ClaimItemInput {
  category: string;
  expense_date: string;
  amount: number;
  description: string;
  receipt_path?: string | null;
  paid_by_profile_id?: string | null;
  receipt_hash?: string | null;
}

export interface CreateClaimInput {
  schedule_id?: string | null;
  items: ClaimItemInput[];
}

export interface ReviewClaimInput {
  decision: "approved" | "rejected";
  approved_item_ids?: string[];
  director_note?: string;
  rejection_note?: string;
  apply_to_group?: boolean;
}

export interface ConfirmTransferInput {
  transfer_at: string;
  transfer_proof_path: string;
}

export interface CreateLeaveInput {
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
}
