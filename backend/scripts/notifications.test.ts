import { getWibGreeting } from "../../frontend/src/lib/date";
import { describe, expect, it } from "vitest";
import {
  buildDirekturNotifications,
  buildKaryawanNotifications,
} from "../../frontend/src/utils/notifications";

const nowIso = new Date().toISOString();

const sampleSchedules: any[] = [
  { id: "s1", created_by: "u-other", title: "Pasang AP", client_location: "SBY", category: "Instalasi", planned_start: nowIso, planned_end: nowIso, description: null, status: "approved", rejection_note: null, creator: { id: "u-other", full_name: "Damar" } },
  { id: "s2", created_by: "u-adit", title: "Cek Kabel", client_location: "SDA", category: "Survey", planned_start: nowIso, planned_end: nowIso, description: null, status: "rejected", rejection_note: "Revisi jam", creator: { id: "u-adit", full_name: "Adit" } },
  { id: "s3", created_by: "u-adit", title: "Kopi Tuku", client_location: "Gubeng", category: "Instalasi", planned_start: nowIso, planned_end: nowIso, description: null, status: "completed", rejection_note: null, creator: { id: "u-adit", full_name: "Adit" } },
  { id: "s4", created_by: "u-adit", title: "Jadwal Pending", client_location: "SBY", category: "Survey", planned_start: nowIso, planned_end: nowIso, description: null, status: "pending", rejection_note: null, creator: { id: "u-adit", full_name: "Adit" } },
];

const sampleClaims: any[] = [
  { id: "c1", claim_number: "KLM-2026-0010", submitted_by: "u-adit", schedule_id: "s3", status: "approved", total_submitted: 100000, total_approved: 100000, bank_snapshot: null, director_note: null, rejection_note: null, transfer_at: null, transfer_proof_path: null, reviewed_at: nowIso, created_at: nowIso, items: [], schedule: { id: "s3", title: "Kopi Tuku", client_location: "Gubeng" }, submitter: { id: "u-adit", full_name: "Adit" } },
  { id: "c2", claim_number: "KLM-2026-0011", submitted_by: "u-adit", schedule_id: null, status: "rejected", total_submitted: 50000, total_approved: 0, bank_snapshot: null, director_note: null, rejection_note: "Kurang bukti", transfer_at: null, transfer_proof_path: null, reviewed_at: nowIso, created_at: nowIso, items: [], schedule: null, submitter: { id: "u-adit", full_name: "Adit" } },
  { id: "c3", claim_number: "KLM-2026-0012", submitted_by: "u-adit", schedule_id: "s3", status: "claimed", total_submitted: 80000, total_approved: 80000, bank_snapshot: null, director_note: null, rejection_note: null, transfer_at: nowIso, transfer_proof_path: "transfers/x.jpg", reviewed_at: nowIso, created_at: nowIso, items: [], schedule: { id: "s3", title: "Kopi Tuku", client_location: "Gubeng" }, submitter: { id: "u-adit", full_name: "Adit" } },
  { id: "c4", claim_number: "KLM-2026-0013", submitted_by: "u-damar", schedule_id: "s3", status: "pending", total_submitted: 75000, total_approved: 0, bank_snapshot: null, director_note: null, rejection_note: null, transfer_at: null, transfer_proof_path: null, reviewed_at: null, created_at: nowIso, items: [], confirmations: [{ id: "cf1", profile_id: "u-adit", status: "pending", dispute_reason: null, responded_at: null }, { id: "cf2", profile_id: "u-izzani", status: "disputed", dispute_reason: "Bukan saya", responded_at: nowIso }], schedule: { id: "s3", title: "Kopi Tuku", client_location: "Gubeng" }, submitter: { id: "u-damar", full_name: "Damar" } },
];

const sampleReports: any[] = [
  { id: "r1", schedule_id: "s3", submitted_by: "u-adit", summary: "Selesai terpasang", result_status: "tuntas", technical_notes: null, issues_found: null, photo_paths: ["reports/a.jpg"], document_path: null, actual_start: nowIso, actual_end: nowIso, actual_change_reason: null, status: "reviewed", director_note: "Mantap", created_at: nowIso, updated_at: nowIso, schedule: { id: "s3", title: "Kopi Tuku", client_location: "Gubeng" }, submitter: { id: "u-adit", full_name: "Adit" } },
  { id: "r2", schedule_id: "s2", submitted_by: "u-adit", summary: "Otomatis tidak valid", result_status: "sebagian", technical_notes: null, issues_found: "Lewat 2 jam", photo_paths: [], document_path: null, actual_start: nowIso, actual_end: nowIso, actual_change_reason: null, status: "invalid", director_note: null, created_at: nowIso, updated_at: nowIso, schedule: { id: "s2", title: "Cek Kabel", client_location: "SDA" }, submitter: { id: "u-adit", full_name: "Adit" } },
];

describe("Notifikasi Lintas Peran (Karyawan & Direktur)", () => {
  it("menghasilkan seluruh 9 skenario notifikasi Karyawan", () => {
    const kar = buildKaryawanNotifications(sampleSchedules, sampleClaims, "u-adit", sampleReports);
    const titles = kar.items.map((x) => x.title);
    expect(titles.some((t) => t.includes("mengajak kamu untuk bekerja"))).toBe(true);
    expect(titles.some((t) => t.includes("Jadwal perlu revisi"))).toBe(true);
    expect(titles.some((t) => t.includes("disetujui") && !t.includes("Klaim"))).toBe(true);
    expect(titles.some((t) => t.includes("Work report di-ACC Direktur"))).toBe(true);
    expect(titles.some((t) => t.includes("Work report tidak valid"))).toBe(true);
    expect(titles.some((t) => t.includes("Konfirmasi klaim tim"))).toBe(true);
    expect(titles.some((t) => t.includes("disetujui (Siap Transfer)"))).toBe(true);
    expect(titles.some((t) => t.includes("ditolak"))).toBe(true);
    expect(titles.some((t) => t.includes("sudah ditransfer"))).toBe(true);
  });

  it("menghasilkan seluruh 5 skenario notifikasi Direktur", () => {
    const dir = buildDirekturNotifications(sampleSchedules, sampleClaims, sampleReports);
    const titles = dir.items.map((x) => x.title);
    expect(titles.some((t) => t.includes("disanggah rekan tim"))).toBe(true);
    expect(titles.some((t) => t.includes("tidak valid (lewat 2 jam)"))).toBe(true);
    expect(titles.some((t) => t.includes("Pengajuan jadwal baru"))).toBe(true);
    expect(titles.some((t) => t.includes("Klaim baru"))).toBe(true);
    expect(titles.some((t) => t.includes("Siap ditransfer"))).toBe(true);
  });
});

describe("Akurasi Sapaan Waktu WIB (getWibGreeting)", () => {
  it("memetakan Pagi (04-11), Siang (12-14), Sore (15-17), dan Malam (18-03) secara akurat", () => {
    expect(getWibGreeting(new Date("2026-12-15T04:00:00+07:00"))).toBe("Selamat pagi");
    expect(getWibGreeting(new Date("2026-12-15T11:59:00+07:00"))).toBe("Selamat pagi");
    expect(getWibGreeting(new Date("2026-12-15T12:00:00+07:00"))).toBe("Selamat siang");
    expect(getWibGreeting(new Date("2026-12-15T14:59:00+07:00"))).toBe("Selamat siang");
    expect(getWibGreeting(new Date("2026-12-15T15:00:00+07:00"))).toBe("Selamat sore");
    expect(getWibGreeting(new Date("2026-12-15T17:59:00+07:00"))).toBe("Selamat sore");
    expect(getWibGreeting(new Date("2026-12-15T18:00:00+07:00"))).toBe("Selamat malam");
    expect(getWibGreeting(new Date("2026-12-15T03:00:00+07:00"))).toBe("Selamat malam");
  });
});