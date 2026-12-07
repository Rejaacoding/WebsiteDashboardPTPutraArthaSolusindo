export type UserRole = "karyawan" | "direktur";

export type ApprovalStatus = "pending" | "approved" | "rejected";
export type ScheduleStatus = ApprovalStatus | "completed";
export type ClaimStatus = ApprovalStatus | "claimed";

export interface UserProfile {
  id: string;
  full_name: string;
  role: UserRole;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
}

// W1, W2, W4, W8, W11
export interface WorkSchedule {
  id: string;
  created_by: string;
  title: string;
  location: string | null;
  description: string | null;
  planned_start: string;
  planned_end: string;
  actual_start: string | null;
  actual_end: string | null;
  status: ScheduleStatus;
  rejection_note: string | null;
  participant_ids?: string[];
}

// W1, W3, W8, W11
export interface LeaveRequest {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  reason: string;
  attachment_url: string | null;
  status: ApprovalStatus;
  rejection_note: string | null;
}

// W5
export interface WorkReport {
  id: string;
  schedule_id: string;
  user_id: string;
  summary: string;
  attachment_url: string | null;
  submitted_at: string;
}

// W6, W7, W8, W9, W10
export interface Claim {
  id: string;
  schedule_id: string | null;
  user_id: string;
  total_requested: number;
  total_approved: number | null;
  status: ClaimStatus;
  rejection_note: string | null;
  transfer_proof_url: string | null;
  transferred_at: string | null;
  items?: ClaimItem[];
}

export interface ClaimItem {
  id: string;
  claim_id: string;
  item_name: string;
  amount: number;
  receipt_url: string;
  is_approved: boolean;
}
