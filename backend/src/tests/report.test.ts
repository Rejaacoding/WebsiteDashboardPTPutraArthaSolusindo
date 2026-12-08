import { describe, expect, it } from "vitest";
import { validateReportPayload } from "../services/report.service";

describe("Work Report Validation (AC-2)", () => {
  const validScheduleId = "11111111-1111-1111-1111-111111111111";

  it("menolak pengiriman final Work Report tanpa foto dokumentasi", () => {
    const err = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Instalasi 4 titik CCTV dan penarikan kabel UTP selesai.",
      photo_paths: [],
      submit_now: true,
    });
    expect(err).toContain("Minimal 1 foto");
  });

  it("mengizinkan simpan draft Work Report sebelum foto diunggah", () => {
    const err = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Draft laporan sementara pengerjaan instalasi CCTV klien.",
      photo_paths: [],
      submit_now: false,
    });
    expect(err).toBeNull();
  });

  it("menerima pengiriman final Work Report dengan minimal 1 foto", () => {
    const err = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Instalasi perangkat jaringan selesai dan koneksi teruji normal.",
      result_status: "tuntas",
      photo_paths: ["user-1/reports/1733640000-foto1.jpg"],
      submit_now: true,
    });
    expect(err).toBeNull();
  });
});