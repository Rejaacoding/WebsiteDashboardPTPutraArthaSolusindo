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

describe("Work Report Service & Validation (AC-2)", () => {
  const validScheduleId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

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

  it("mengunci Work Report (400) jika jadwal belum ditandai selesai di W4", async () => {
    reportDb.from.mockReturnValueOnce(
      makeChain({
        data: {
          id: validScheduleId,
          created_by: "emp-1",
          status: "approved",
          actual_start: null,
          actual_end: null,
        },
        error: null,
      })
    );

    const res = await saveOrSubmitWorkReport("emp-1", {
      schedule_id: validScheduleId,
      summary: "Pekerjaan selesai di lapangan dengan baik.",
      photo_paths: ["emp-1/reports/1.png"],
      submit_now: true,
    });
    expect(res.code).toBe(400);
    expect(res.error).toContain("W4");
  });

  it("menolak pengguna yang bukan pemilik atau peserta jadwal (403)", async () => {
    reportDb.from
      .mockReturnValueOnce(
        makeChain({
          data: {
            id: validScheduleId,
            created_by: "emp-lain",
            status: "completed",
            actual_start: "2026-12-10T08:00:00Z",
            actual_end: "2026-12-10T12:00:00Z",
          },
          error: null,
        })
      )
      .mockReturnValueOnce(makeChain({ data: null, error: null }));

    const res = await saveOrSubmitWorkReport("emp-1", {
      schedule_id: validScheduleId,
      summary: "Mencoba mengisi laporan jadwal orang lain.",
      photo_paths: ["emp-1/reports/1.png"],
      submit_now: true,
    });
    expect(res.code).toBe(403);
  });

  it("menyimpan Work Report final baru untuk jadwal yang sudah completed", async () => {
    reportDb.from
      .mockReturnValueOnce(
        makeChain({
          data: {
            id: validScheduleId,
            created_by: "emp-1",
            status: "completed",
            actual_start: "2026-12-10T08:00:00Z",
            actual_end: "2026-12-10T12:00:00Z",
            actual_change_reason: null,
          },
          error: null,
        })
      )
      .mockReturnValueOnce(makeChain({ data: null, error: null }))
      .mockReturnValueOnce(
        makeChain({
          data: { id: "rep-1", status: "submitted", schedule_id: validScheduleId },
          error: null,
        })
      );

    const res = await saveOrSubmitWorkReport("emp-1", {
      schedule_id: validScheduleId,
      summary: "Instalasi CCTV selesai dan online di NVR.",
      result_status: "tuntas",
      photo_paths: ["emp-1/reports/1.png"],
      submit_now: true,
    });
    expect(res.error).toBeUndefined();
    expect(res.data?.status).toBe("submitted");
  });

  it("menolak peninjauan Direktur pada laporan yang masih draft (400) dan menyetujui yang submitted", async () => {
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