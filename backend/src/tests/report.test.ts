import { beforeEach, describe, expect, it, vi } from "vitest";

const reportDb = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("../config/supabase", () => ({
  supabase: {
    from: reportDb.from,
  },
}));

import {
  calculateDurationMinutes,
  markReportReviewed,
  saveOrSubmitWorkReport,
  validateReportPayload,
} from "../services/report.service";

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const fn = () => chain;
  chain.select = fn;
  chain.eq = fn;
  chain.update = fn;
  chain.insert = fn;
  chain.order = fn;
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.single = vi.fn().mockResolvedValue(result);
  return chain;
}

describe("Work Report Service & Validation (Multi-Log Harian Khusus PIC)", () => {
  const validScheduleId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("menghitung durasi kerja otomatis dalam menit dari jam mulai dan selesai", () => {
    expect(
      calculateDurationMinutes("2026-12-17T08:00:00+07:00", "2026-12-17T11:30:00+07:00")
    ).toBe(210);
    expect(
      calculateDurationMinutes("2026-12-17T12:00:00+07:00", "2026-12-17T09:00:00+07:00")
    ).toBeNull();
  });

  it("menolak pengiriman final Work Report tanpa foto dokumentasi atau jam selesai terbalik", () => {
    const errPhoto = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Instalasi 4 titik CCTV dan penarikan kabel UTP selesai.",
      photo_paths: [],
      submit_now: true,
    });
    expect(errPhoto).toContain("Minimal 1 foto");

    const errTime = validateReportPayload({
      schedule_id: validScheduleId,
      summary: "Instalasi 4 titik CCTV dan penarikan kabel UTP selesai.",
      photo_paths: ["emp-1/reports/1.png"],
      actual_start: "2026-12-17T14:00:00+07:00",
      actual_end: "2026-12-17T10:00:00+07:00",
      submit_now: true,
    });
    expect(errTime).toContain("lebih akhir");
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

  it("menolak Work Report jika jadwal belum disetujui Direktur (400)", async () => {
    reportDb.from.mockReturnValueOnce(
      makeChain({
        data: {
          id: validScheduleId,
          created_by: "emp-1",
          status: "pending",
          is_deleted: false,
        },
        error: null,
      })
    );

    const res = await saveOrSubmitWorkReport("emp-1", {
      schedule_id: validScheduleId,
      summary: "Pekerjaan belum disetujui Direktur.",
      photo_paths: ["emp-1/reports/1.png"],
      submit_now: true,
    });
    expect(res.code).toBe(400);
    expect(res.error).toContain("disetujui Direktur");
  });

  it("menolak pengguna yang bukan PIC jadwal (403)", async () => {
    reportDb.from.mockReturnValueOnce(
      makeChain({
        data: {
          id: validScheduleId,
          created_by: "emp-pic",
          status: "approved",
          is_deleted: false,
          planned_start: "2026-12-17T08:00:00+07:00",
          planned_end: "2026-12-17T17:00:00+07:00",
        },
        error: null,
      })
    );

    const res = await saveOrSubmitWorkReport("emp-rekan", {
      schedule_id: validScheduleId,
      summary: "Rekan kerja mencoba mengisi laporan milik PIC.",
      photo_paths: ["emp-rekan/reports/1.png"],
      submit_now: true,
    });
    expect(res.code).toBe(403);
    expect(res.error).toContain("Hanya PIC");
  });

  it("mengizinkan PIC menambah log Work Report saat jadwal berstatus approved beserta durasi otomatis", async () => {
    reportDb.from
      .mockReturnValueOnce(
        makeChain({
          data: {
            id: validScheduleId,
            created_by: "emp-1",
            status: "approved",
            is_deleted: false,
            planned_start: "2026-12-17T08:00:00+07:00",
            planned_end: "2026-12-19T17:00:00+07:00",
            actual_start: null,
            actual_end: null,
            actual_change_reason: null,
          },
          error: null,
        })
      )
      .mockReturnValueOnce(makeChain({ data: null, error: null }))
      .mockReturnValueOnce(
        makeChain({
          data: {
            id: "rep-hari-1",
            status: "submitted",
            schedule_id: validScheduleId,
            duration_minutes: 240,
          },
          error: null,
        })
      );

    const res = await saveOrSubmitWorkReport("emp-1", {
      schedule_id: validScheduleId,
      summary: "Hari 1: penarikan kabel UTP lantai 1 selesai rapi.",
      result_status: "sebagian",
      actual_start: "2026-12-17T08:00:00+07:00",
      actual_end: "2026-12-17T12:00:00+07:00",
      photo_paths: ["emp-1/reports/hari1.png"],
      submit_now: true,
    });
    expect(res.error).toBeUndefined();
    expect(res.data?.status).toBe("submitted");
    expect(res.data?.duration_minutes).toBe(240);
  });

  it("tetap menjaga kompatibilitas markReportReviewed (tolak draft, terima submitted)", async () => {
    reportDb.from.mockReturnValueOnce(
      makeChain({ data: { id: "rep-1", status: "draft" }, error: null })
    );
    const badRes = await markReportReviewed("rep-1", "Catatan");
    expect(badRes.code).toBe(400);

    reportDb.from
      .mockReturnValueOnce(
        makeChain({ data: { id: "rep-1", status: "submitted" }, error: null })
      )
      .mockReturnValueOnce(
        makeChain({ data: { id: "rep-1", status: "reviewed", director_note: "Oke" }, error: null })
      );
    const okRes = await markReportReviewed("rep-1", "Oke");
    expect(okRes.data?.status).toBe("reviewed");
  });
});
