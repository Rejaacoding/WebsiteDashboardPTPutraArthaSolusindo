import { beforeEach, describe, expect, it, vi } from "vitest";

const scheduleDb = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("../config/supabase", () => ({
  supabase: {
    from: scheduleDb.from,
  },
}));

import {
  checkScheduleConflict,
  completeSchedule,
  createSchedule,
  hasTimeOverlap,
  listEmployees,
  listSchedules,
  reviewSchedule,
  submitSchedule,
  updateSchedule,
  validateCompleteSchedulePayload,
  validateSchedulePayload,
} from "../services/schedule.service";

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.select = vi.fn(self);
  chain.eq = vi.fn(self);
  chain.neq = vi.fn(self);
  chain.in = vi.fn(self);
  chain.order = vi.fn(self);
  chain.insert = vi.fn(self);
  chain.update = vi.fn(self);
  chain.delete = vi.fn(self);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.then = (
    resolve: (value: unknown) => unknown,
    reject?: (reason: unknown) => unknown
  ) => Promise.resolve(result).then(resolve, reject);
  return chain;
}

describe("Schedule Service - Unit Tests Lengkap (W1, W2, W4, W8, W11)", () => {
  const validUuid1 = "11111111-1111-1111-1111-111111111111";
  const validUuid2 = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("hasTimeOverlap()", () => {
    it("mengembalikan true jika rentang waktu saling bertabrakan", () => {
      expect(
        hasTimeOverlap(
          "2027-06-15T09:00:00+07:00",
          "2026-12-09T13:00:00+07:00",
          "2026-12-09T11:00:00+07:00",
          "2027-06-15T15:00:00+07:00"
        )
      ).toBe(true);
    });

    it("mengembalikan false jika jadwal berurutan tepat di jam selesai atau format tidak valid", () => {
      expect(
        hasTimeOverlap(
          "2027-06-15T09:00:00+07:00",
          "2027-06-15T12:00:00+07:00",
          "2027-06-15T12:00:00+07:00",
          "2027-06-15T15:00:00+07:00"
        )
      ).toBe(false);

      expect(
        hasTimeOverlap("invalid-date", "2027-06-15T12:00:00+07:00", "2026-12-09T10:00:00+07:00", "2026-12-09T11:00:00+07:00")
      ).toBe(false);
    });
  });

  describe("validateSchedulePayload() & validateCompleteSchedulePayload()", () => {
    it("meloloskan input jadwal valid beserta participant_ids UUID", () => {
      const err = validateSchedulePayload({
        title: "Instalasi Kabel Klien PSP",
        client_location: "PT PSP Surabaya",
        category: "Instalasi",
        planned_start: "2027-06-15T09:00:00+07:00",
        planned_end: "2027-06-15T14:00:00+07:00",
        description: "Instalasi kabel LAN dan access point ruang server",
        participant_ids: [validUuid1],
      });
      expect(err).toBeNull();
      expect(validateSchedulePayload({ title: "A", client_location: "B", category: "Instalasi", planned_start: "2027-06-15T09:00:00+07:00", planned_end: "2027-06-15T12:00:00+07:00", description: "" })).toContain("Deskripsi pekerjaan wajib");
    });

    it("menolak kolom wajib kosong, format tanggal salah, jam terbalik, dan UUID tidak valid", () => {
      expect(validateSchedulePayload({ title: "" })).toBe("Nama pekerjaan wajib diisi.");
      expect(validateSchedulePayload({ title: "A", client_location: "" })).toBe(
        "Klien atau lokasi wajib diisi."
      );
      expect(
        validateSchedulePayload({ title: "A", client_location: "B", category: "" })
      ).toBe("Kategori pekerjaan wajib diisi.");
      expect(
        validateSchedulePayload({
          title: "A",
          client_location: "B",
          category: "Instalasi",
          planned_start: "bukan-tanggal",
          planned_end: "2027-06-15T12:00:00+07:00",
        })
      ).toBe("Format tanggal dan jam tidak valid.");
      expect(
        validateSchedulePayload({
          title: "A",
          client_location: "B",
          category: "Instalasi",
          planned_start: "2027-06-15T14:00:00+07:00",
          planned_end: "2027-06-15T12:00:00+07:00",
        })
      ).toBe("Waktu selesai rencana harus lebih akhir dari waktu mulai.");
      expect(
        validateSchedulePayload({
          title: "A",
          client_location: "B",
          category: "Instalasi",
          planned_start: "2027-06-15T09:00:00+07:00",
          planned_end: "2027-06-15T12:00:00+07:00",
          participant_ids: ["bukan-uuid"],
        })
      ).toContain("UUID");
    });

    it("memvalidasi payload penyelesaian W4 (validateCompleteSchedulePayload)", () => {
      expect(validateCompleteSchedulePayload({})).toContain("wajib diisi");
      expect(
        validateCompleteSchedulePayload({
          actual_start: "invalid",
          actual_end: "2027-06-15T12:00:00+07:00",
        })
      ).toContain("tidak valid");
      expect(
        validateCompleteSchedulePayload({
          actual_start: "2027-06-15T15:00:00+07:00",
          actual_end: "2027-06-15T12:00:00+07:00",
        })
      ).toContain("lebih akhir");
      expect(
        validateCompleteSchedulePayload({
          actual_start: "2027-06-15T09:00:00+07:00",
          actual_end: "2027-06-15T12:00:00+07:00",
        })
      ).toBeNull();
    });
  });

  describe("checkScheduleConflict() & listSchedules() & listEmployees()", () => {
    it("mendeteksi jadwal bentrok dan meneruskan excludeScheduleId", async () => {
      const chain = makeChain({
        data: [
          {
            id: "s-1",
            title: "Instalasi CCTV",
            client_location: "Surabaya",
            planned_start: "2026-01-10T08:00:00+07:00",
            planned_end: "2026-01-10T12:00:00+07:00",
            status: "approved",
          },
        ],
        error: null,
      });
      scheduleDb.from.mockReturnValueOnce(chain);

      const res = await checkScheduleConflict(
        "emp-1",
        "2026-01-10T10:00:00+07:00",
        "2026-01-10T14:00:00+07:00",
        "s-self"
      );
      expect(chain.neq).toHaveBeenCalledWith("id", "s-self");
      expect(res.has_conflict).toBe(true);
      expect(res.conflicts).toHaveLength(1);
    });

    it("memfilter jadwal sesuai peran karyawan (pemilik atau peserta) vs direktur (semua)", async () => {
      const mockRows = [
        { id: "s1", created_by: "emp-1", schedule_participants: [] },
        { id: "s2", created_by: "emp-2", schedule_participants: [{ profile_id: "emp-1" }] },
        { id: "s3", created_by: "emp-3", schedule_participants: [] },
      ];

      scheduleDb.from.mockReturnValueOnce(makeChain({ data: mockRows, error: null }));
      const empRows = await listSchedules("emp-1", "karyawan", "approved");
      expect(empRows.map((r) => r.id)).toEqual(["s1", "s2"]);

      scheduleDb.from.mockReturnValueOnce(makeChain({ data: mockRows, error: null }));
      const dirRows = await listSchedules("dir-1", "direktur");
      expect(dirRows).toHaveLength(3);
    });

    it("mengambil daftar karyawan untuk pilihan rekan kerja", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: [{ id: "emp-1", full_name: "Adit", role: "karyawan" }], error: null })
      );
      const employees = await listEmployees();
      expect(employees).toHaveLength(1);
    });
  });

  describe("createSchedule(), updateSchedule(), & submitSchedule()", () => {
    it("membuat jadwal pending beserta peserta unik (tanpa menyertakan pembuat sendiri)", async () => {
      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-new", status: "pending", title: "Survey" }, error: null })
        )
        .mockReturnValueOnce(makeChain({ error: null }));

      const created = await createSchedule(validUuid1, {
        title: "Survey",
        client_location: "Sidoarjo",
        category: "Survey",
        planned_start: "2026-12-11T08:00:00+07:00",
        planned_end: "2026-12-11T11:00:00+07:00",
        participant_ids: [validUuid1, validUuid2, validUuid2],
        submit_now: true,
      });

      expect(created.status).toBe("pending");
      expect(created.participant_ids).toEqual([validUuid2]);
    });

    it("menolak update jadwal jika tidak ditemukan (404), bukan pemilik (403), atau sudah approved (400)", async () => {
      const baseInput = {
        title: "Revisi",
        client_location: "Sidoarjo",
        category: "Instalasi",
        planned_start: "2026-12-11T08:00:00+07:00",
        planned_end: "2026-12-11T11:00:00+07:00",
        submit_now: true,
      };

      scheduleDb.from.mockReturnValueOnce(makeChain({ data: null, error: null }));
      expect((await updateSchedule("s-404", "emp-1", baseInput)).code).toBe(404);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-lain", status: "draft" }, error: null })
      );
      expect((await updateSchedule("s-1", "emp-1", baseInput)).code).toBe(403);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-1", status: "approved" }, error: null })
      );
      expect((await updateSchedule("s-1", "emp-1", baseInput)).code).toBe(400);
    });

    it("memperbarui jadwal rejected menjadi pending dan memperbarui peserta", async () => {
      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-1", created_by: validUuid1, status: "rejected" }, error: null })
        )
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-1", status: "pending", rejection_note: null }, error: null })
        )
        .mockReturnValueOnce(makeChain({ error: null }))
        .mockReturnValueOnce(makeChain({ error: null }));

      const res = await updateSchedule("s-1", validUuid1, {
        title: "Revisi CCTV",
        client_location: "Surabaya",
        category: "Instalasi",
        planned_start: "2026-12-12T08:00:00+07:00",
        planned_end: "2026-12-12T12:00:00+07:00",
        participant_ids: [validUuid2],
        submit_now: true,
      });
      expect(res.data?.status).toBe("pending");
    });

    it("mengirim jadwal draft ke pending serta menolak submit milik orang lain atau sudah approved", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-lain", status: "draft" }, error: null })
      );
      expect((await submitSchedule("s-1", "emp-1")).code).toBe(403);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-1", status: "approved" }, error: null })
      );
      expect((await submitSchedule("s-1", "emp-1")).code).toBe(400);

      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-1", created_by: "emp-1", status: "draft" }, error: null })
        )
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-1", status: "pending" }, error: null })
        );
      const ok = await submitSchedule("s-1", "emp-1");
      expect(ok.data?.status).toBe("pending");
    });
  });

  describe("reviewSchedule() & completeSchedule()", () => {
    it("menolak reject tanpa alasan (400), menolak non-pending (400), dan menyetujui pending", async () => {
      expect((await reviewSchedule("s-1", "rejected", "   ")).code).toBe(400);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", status: "draft" }, error: null })
      );
      expect((await reviewSchedule("s-1", "approved")).code).toBe(400);

      scheduleDb.from
        .mockReturnValueOnce(makeChain({ data: { id: "s-1", status: "pending" }, error: null }))
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-1", status: "rejected", rejection_note: "Bentrok" }, error: null })
        );
      const rejected = await reviewSchedule("s-1", "rejected", "Bentrok");
      expect(rejected.data?.status).toBe("rejected");
    });

    it("menolak W4 complete jika bukan anggota (403), bukan approved (400), atau jam berubah tanpa alasan (400)", async () => {
      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "s-1",
              created_by: "emp-lain",
              planned_start: "2026-01-10T08:00:00+07:00",
              planned_end: "2026-01-10T12:00:00+07:00",
              status: "approved",
            },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: null, error: null }));

      const forbidden = await completeSchedule("s-1", "emp-1", {
        actual_start: "2026-01-10T08:00:00+07:00",
        actual_end: "2026-01-10T12:00:00+07:00",
      });
      expect(forbidden.code).toBe(403);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({
          data: {
            id: "s-1",
            created_by: "emp-1",
            planned_start: "2026-01-10T08:00:00+07:00",
            planned_end: "2026-01-10T12:00:00+07:00",
            status: "pending",
          },
          error: null,
        })
      );
      const notApproved = await completeSchedule("s-1", "emp-1", {
        actual_start: "2026-01-10T08:00:00+07:00",
        actual_end: "2026-01-10T12:00:00+07:00",
      });
      expect(notApproved.code).toBe(400);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({
          data: {
            id: "s-1",
            created_by: "emp-1",
            planned_start: "2026-01-10T08:00:00+07:00",
            planned_end: "2026-01-10T12:00:00+07:00",
            status: "approved",
          },
          error: null,
        })
      );
      const missingReason = await completeSchedule("s-1", "emp-1", {
        actual_start: "2026-01-10T08:00:00+07:00",
        actual_end: "2026-01-10T14:00:00+07:00",
      });
      expect(missingReason.code).toBe(400);
      expect(missingReason.error).toContain("Alasan perubahan jam");
    });

    it("menyelesaikan jadwal W4 untuk peserta terdaftar dan menghitung selisih durasi (+90 menit)", async () => {
      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "s-1",
              created_by: "emp-owner",
              planned_start: "2026-01-10T08:00:00+07:00",
              planned_end: "2026-01-10T12:00:00+07:00",
              status: "approved",
            },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: { profile_id: "emp-member" }, error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: { id: "s-1", status: "completed" },
            error: null,
          })
        );

      const res = await completeSchedule("s-1", "emp-member", {
        actual_start: "2026-01-10T08:00:00+07:00",
        actual_end: "2026-01-10T13:30:00+07:00",
        actual_change_reason: "Tambahan penarikan kabel UTP",
      });
      expect(res.error).toBeUndefined();
      expect(res.data?.status).toBe("completed");
      expect(res.data?.duration_diff_minutes).toBe(90);
    });
  });

  describe("Aturan ketat waktu: anti-backdate & kunci W4 sebelum planned_end", () => {
    it("menolak pengajuan jadwal pada tahun atau hari sebelumnya (2018)", () => {
      const err = validateSchedulePayload({
        title: "Instalasi Lama",
        client_location: "Klien Lama",
        category: "Instalasi",
        planned_start: "2018-10-28T12:00:00+07:00",
        planned_end: "2018-10-30T10:00:00+07:00",
      });
      expect(err).toContain("hari atau tahun sebelumnya");
    });

    it("menolak W4 completeSchedule (400) jika waktu sekarang belum mencapai planned_end", async () => {
      const futureStart = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const futureEnd = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
      scheduleDb.from.mockReturnValueOnce(
        makeChain({
          data: {
            id: "s-future",
            created_by: "emp-1",
            planned_start: futureStart,
            planned_end: futureEnd,
            status: "approved",
          },
          error: null,
        })
      );

      const locked = await completeSchedule("s-future", "emp-1", {
        actual_start: futureStart,
        actual_end: futureEnd,
      });
      expect(locked.code).toBe(400);
      expect(locked.error).toContain("belum mencapai waktu selesai rencana");
    });
  });
});
