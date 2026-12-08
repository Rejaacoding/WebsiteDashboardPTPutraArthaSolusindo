import { describe, expect, it } from "vitest";
import { validateLeavePayload } from "../services/leave.service";

describe("Leave Request Payload Validation", () => {
  it("menolak jika tanggal selesai lebih awal dari tanggal mulai", () => {
    const err = validateLeavePayload({
      leave_type: "Cuti Tahunan",
      start_date: "2026-12-24",
      end_date: "2026-12-22",
      reason: "Keperluan keluarga",
    });
    expect(err).toContain("tidak boleh lebih awal");
  });

  it("menolak jenis cuti di luar daftar resmi", () => {
    const err = validateLeavePayload({
      leave_type: "Liburan Tanpa Izin",
      start_date: "2026-12-22",
      end_date: "2026-12-23",
      reason: "Istirahat di rumah",
    });
    expect(err).toContain("Jenis cuti");
  });

  it("menerima pengajuan cuti dengan data yang lengkap dan valid", () => {
    const err = validateLeavePayload({
      leave_type: "Cuti Tahunan",
      start_date: "2026-12-22",
      end_date: "2026-12-23",
      reason: "Mengurus administrasi keluarga di luar kota",
    });
    expect(err).toBeNull();
  });
});