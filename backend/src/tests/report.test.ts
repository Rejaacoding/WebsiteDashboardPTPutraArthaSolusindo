import { describe, expect, it } from "vitest";
import { validateReportPayload } from "../services/report.service";

describe("Work Report Payload Validation", () => {
  const validScheduleId = "11111111-1111-1111-1111-111111111111";

  it("menolak jika schedule_id bukan UUID valid", () => {
    const err = validateReportPayload({
      schedule_id: "bukan-uuid",
      summary: "Pemasangan access point dan penarikan kabel UTP selesai.",
      actual_start: "2026-12-10T09:00:00+07:00",
      actual_end: "2026-12-10T15:00:00+07:00",
    });
    expect(err).toContain("Jadwal kerja");
  });

  it("menolak jika ringkasan pekerjaan kurang dari 10 karakter", () => {
    const err = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Selesai",
      actual_start: "2026-12-10T09:00:00+07:00",
      actual_end: "2026-12-10T15:00:00+07:00",
    });
    expect(err).toContain("minimal 10 karakter");
  });

  it("menolak jika waktu selesai aktual lebih awal dari mulai aktual", () => {
    const err = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Instalasi perangkat jaringan utama dan pengujian koneksi.",
      actual_start: "2026-12-10T15:00:00+07:00",
      actual_end: "2026-12-10T09:00:00+07:00",
    });
    expect(err).toContain("lebih akhir");
  });

  it("menerima payload laporan kerja yang valid", () => {
    const err = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Instalasi 4 unit access point Ruijie dan terminasi patch panel selesai.",
      technical_notes: "Sinyal merata di lantai 1 dan lantai 2.",
      evidence_url: "https://drive.google.com/file/d/contoh-dokumentasi",
      actual_start: "2026-12-10T09:00:00+07:00",
      actual_end: "2026-12-10T15:00:00+07:00",
    });
    expect(err).toBeNull();
  });
});