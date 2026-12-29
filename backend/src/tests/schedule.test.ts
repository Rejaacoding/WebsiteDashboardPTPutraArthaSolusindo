import { beforeEach, describe, expect, it, vi } from "vitest";

const scheduleDb = vi.hoisted(() => ({
  from: vi.fn(),
  createSignedUrls: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("../config/supabase", () => ({
  supabase: {
    from: scheduleDb.from,
    storage: {
      from: () => ({
        createSignedUrls: scheduleDb.createSignedUrls,
        createSignedUrl: scheduleDb.createSignedUrl,
      }),
    },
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
  softDeleteSchedule,
  submitSchedule,
  updateSchedule,
  validateCompleteSchedulePayload,
  validateEditReason,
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
  chain.then = (resolve: (val: unknown) => unknown, reject?: (err: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

describe("Schedule Service - Unit Tests Lengkap (Edit, Soft Delete, & Selesai Khusus PIC)", () => {
  const validUuid1 = "11111111-1111-1111-1111-111111111111";
  const validUuid2 = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("hasTimeOverlap()", () => {
    it("mengembalikan true jika rentang waktu saling bertabrakan", () => {
      expect(
        hasTimeOverlap(
          "2026-12-18T08:00:00+07:00",
          "2026-12-18T12:00:00+07:00",
          "2026-12-18T11:00:00+07:00",
          "2026-12-18T14:00:00+07:00"
        )
      ).toBe(true);
    });

    it("mengembalikan false jika jadwal berurutan tepat di jam selesai atau format tidak valid", () => {
      expect(
        hasTimeOverlap(
          "2026-12-18T08:00:00+07:00",
          "2026-12-18T12:00:00+07:00",
          "2026-12-18T12:00:00+07:00",
          "2026-12-18T15:00:00+07:00"
        )
      ).toBe(false);
      expect(hasTimeOverlap("invalid", "2026-12-18T12:00:00+07:00", "a", "b")).toBe(false);
    });
  });

  describe("validateSchedulePayload(), validateEditReason(), & validateCompleteSchedulePayload()", () => {
    it("meloloskan input jadwal valid beserta deskripsi dan participant_ids UUID", () => {
      const err = validateSchedulePayload({
        title: "Instalasi Kabel Klien PSP",
        client_location: "Surabaya",
        category: "Instalasi",
        description: "Pemasangan kabel jaringan dan konfigurasi access point.",
        planned_start: "2027-06-15T09:00:00+07:00",
        planned_end: "2027-06-15T12:00:00+07:00",
        participant_ids: [validUuid1],
      });
      expect(err).toBeNull();
    });

    it("menolak kolom wajib kosong, backdate, jam terbalik, dan alasan edit lebih dari 5 kata", () => {
      expect(validateSchedulePayload({ title: "" })).toBe("Nama pekerjaan wajib diisi.");
      expect(validateSchedulePayload({ title: "A", client_location: "" })).toBe(
        "Nama klien atau lokasi wajib diisi."
      );
      expect(
        validateSchedulePayload({
          title: "Instalasi Lama",
          client_location: "Surabaya",
          category: "Instalasi",
          description: "Pekerjaan lama di tahun sebelumnya.",
          planned_start: "2018-06-15T09:00:00+07:00",
          planned_end: "2018-06-15T12:00:00+07:00",
        })
      ).toContain("tidak boleh di hari sebelumnya");

      expect(validateEditReason("Klien reschedule ke hari besok", true)).toBeNull();
      expect(validateEditReason("Alasan ini sengaja dibuat lebih dari lima kata", true)).toContain(
        "maksimal 5 kata"
      );
      expect(validateEditReason("   ", true)).toContain("wajib diisi");
    });

    it("memvalidasi payload penyelesaian jadwal (opsional, namun bila diisi harus valid)", () => {
      expect(validateCompleteSchedulePayload({})).toBeNull();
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

  describe("checkScheduleConflict(), listSchedules(), & listEmployees()", () => {
    it("mendeteksi jadwal bentrok dan mengabaikan jadwal yang sudah di-soft delete", async () => {
      const chain = makeChain({
        data: [
          {
            id: "s-aktif",
            title: "Instalasi A",
            client_location: "Sidoarjo",
            planned_start: "2027-06-15T09:00:00+07:00",
            planned_end: "2027-06-15T12:00:00+07:00",
            status: "approved",
            is_deleted: false,
          },
          {
            id: "s-hapus",
            title: "Instalasi Batal",
            client_location: "Surabaya",
            planned_start: "2027-06-15T09:00:00+07:00",
            planned_end: "2027-06-15T12:00:00+07:00",
            status: "approved",
            is_deleted: true,
          },
        ],
        error: null,
      });
      scheduleDb.from.mockReturnValueOnce(chain);

      const res = await checkScheduleConflict(
        "emp-1",
        "2027-06-15T10:00:00+07:00",
        "2027-06-15T11:00:00+07:00",
        "s-self"
      );
      expect(chain.neq).toHaveBeenCalledWith("id", "s-self");
      expect(res.has_conflict).toBe(true);
      expect(res.conflicts).toHaveLength(1);
      expect(res.conflicts[0].id).toBe("s-aktif");
    });

    it("memfilter jadwal is_deleted=false secara default dan mendukung includeDeleted untuk Direktur", async () => {
      const mockRows = [
        { id: "s1", created_by: "emp-1", is_deleted: false, schedule_participants: [] },
        { id: "s2", created_by: "emp-2", is_deleted: true, schedule_participants: [] },
      ];
      scheduleDb.from.mockReturnValueOnce(makeChain({ data: mockRows, error: null }));
      const empRows = await listSchedules("emp-1", "karyawan");
      expect(empRows).toHaveLength(1);

      scheduleDb.from.mockReturnValueOnce(makeChain({ data: mockRows, error: null }));
      const dirActive = await listSchedules("dir-1", "direktur");
      expect(dirActive).toHaveLength(1);

      scheduleDb.from.mockReturnValueOnce(makeChain({ data: mockRows, error: null }));
      const dirAll = await listSchedules("dir-1", "direktur", undefined, true);
      expect(dirAll).toHaveLength(2);
    });

    it("mengambil daftar karyawan untuk pilihan rekan kerja dan Kalender Tim", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: [{ id: "emp-1", full_name: "Adit", role: "karyawan" }], error: null })
      );
      const list = await listEmployees();
      expect(list).toHaveLength(1);
    });
  });

  describe("createSchedule(), updateSchedule(), softDeleteSchedule(), & submitSchedule()", () => {
    it("membuat jadwal pending beserta peserta unik (tanpa menyertakan pembuat sendiri)", async () => {
      scheduleDb.from
        .mockReturnValueOnce(makeChain({ data: { id: "s-new", status: "pending" }, error: null }))
        .mockReturnValueOnce(makeChain({ data: null, error: null }));

      const res = await createSchedule(validUuid1, {
        title: "Instalasi CCTV",
        client_location: "Surabaya",
        category: "Instalasi",
        description: "Pemasangan 4 unit CCTV.",
        planned_start: "2027-06-15T09:00:00+07:00",
        planned_end: "2027-06-15T12:00:00+07:00",
        submit_now: true,
        participant_ids: [validUuid1, validUuid2, validUuid2],
      });
      expect(res.participant_ids).toEqual([validUuid2]);
    });

    it("mengizinkan edit jadwal approved kembali ke pending dengan alasan maks 5 kata dan menolak jadwal completed", async () => {
      const baseInput = {
        title: "Revisi Jadwal",
        client_location: "Surabaya",
        category: "Instalasi",
        description: "Penyesuaian jadwal atas permintaan klien.",
        planned_start: "2027-06-16T09:00:00+07:00",
        planned_end: "2027-06-16T12:00:00+07:00",
        edit_reason: "Klien minta geser besok",
      };

      // Completed ditolak (400)
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-done", created_by: "emp-1", status: "completed", is_deleted: false }, error: null })
      );
      expect((await updateSchedule("s-done", "emp-1", baseInput)).code).toBe(400);

      // Approved tanpa alasan edit ditolak (400)
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-app", created_by: "emp-1", status: "approved", is_deleted: false }, error: null })
      );
      expect((await updateSchedule("s-app", "emp-1", { ...baseInput, edit_reason: "" })).code).toBe(400);

      // Approved dengan alasan <= 5 kata sukses kembali ke pending
      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-app", created_by: "emp-1", status: "approved", is_deleted: false }, error: null })
        )
        .mockReturnValueOnce(
          makeChain({
            data: { id: "s-app", status: "pending", edit_reason: "Klien minta geser besok" },
            error: null,
          })
        );
      const ok = await updateSchedule("s-app", "emp-1", baseInput);
      expect(ok.error).toBeUndefined();
      expect(ok.data?.status).toBe("pending");
    });

    it("melakukan soft delete jadwal (is_deleted=true) oleh PIC dan menolak hapus jadwal completed atau milik orang lain", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-lain", status: "approved", is_deleted: false }, error: null })
      );
      expect((await softDeleteSchedule("s-1", "emp-1")).code).toBe(403);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-2", created_by: "emp-1", status: "completed", is_deleted: false }, error: null })
      );
      expect((await softDeleteSchedule("s-2", "emp-1")).code).toBe(400);

      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-3", created_by: "emp-1", status: "approved", is_deleted: false }, error: null })
        )
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-3", is_deleted: true }, error: null })
        );
      const ok = await softDeleteSchedule("s-3", "emp-1", "Klien batalkan kunjungan");
      expect(ok.error).toBeUndefined();
      expect(ok.data?.is_deleted).toBe(true);
    });

    it("mengirim jadwal draft ke pending serta menolak submit milik orang lain atau sudah approved", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-lain", status: "draft", is_deleted: false }, error: null })
      );
      expect((await submitSchedule("s-1", "emp-1")).code).toBe(403);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", created_by: "emp-1", status: "approved", is_deleted: false }, error: null })
      );
      expect((await submitSchedule("s-1", "emp-1")).code).toBe(400);
    });
  });

  describe("reviewSchedule() & completeSchedule()", () => {
    it("menolak reject tanpa alasan (400), menolak non-pending (400), dan menyetujui pending", async () => {
      expect((await reviewSchedule("s-1", "rejected", "   ")).code).toBe(400);

      scheduleDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "s-1", status: "approved", is_deleted: false }, error: null })
      );
      expect((await reviewSchedule("s-1", "approved")).code).toBe(400);

      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "s-1", status: "pending", is_deleted: false }, error: null })
        )
        .mockReturnValueOnce(makeChain({ data: { id: "s-1", status: "approved" }, error: null }));
      expect((await reviewSchedule("s-1", "approved")).data?.status).toBe("approved");
    });

    it("menolak completeSchedule jika bukan PIC (403) atau belum ada minimal 1 Work Report (400)", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({
          data: {
            id: "s-1",
            created_by: "emp-pic",
            status: "approved",
            is_deleted: false,
            planned_start: "2026-12-17T08:00:00+07:00",
            planned_end: "2026-12-17T12:00:00+07:00",
          },
          error: null,
        })
      );
      expect((await completeSchedule("s-1", "emp-rekan")).code).toBe(403);

      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "s-1",
              created_by: "emp-pic",
              status: "approved",
              is_deleted: false,
              planned_start: "2026-12-17T08:00:00+07:00",
              planned_end: "2026-12-17T12:00:00+07:00",
            },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: [], error: null }));

      const noReport = await completeSchedule("s-1", "emp-pic");
      expect(noReport.code).toBe(400);
      expect(noReport.error).toContain("minimal 1 Work Report");
    });

    it("menyelesaikan jadwal untuk PIC setelah minimal 1 Work Report terisi", async () => {
      scheduleDb.from
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "s-1",
              created_by: "emp-pic",
              status: "approved",
              is_deleted: false,
              planned_start: "2026-12-17T08:00:00+07:00",
              planned_end: "2026-12-17T12:00:00+07:00",
            },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({
            data: [
              {
                id: "rep-1",
                status: "submitted",
                actual_start: "2026-12-17T08:00:00+07:00",
                actual_end: "2026-12-17T13:30:00+07:00",
              },
            ],
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({
            data: { id: "s-1", status: "completed" },
            error: null,
          })
        );

      const res = await completeSchedule("s-1", "emp-pic");
      expect(res.error).toBeUndefined();
      expect(res.data?.status).toBe("completed");
      expect(res.data?.duration_diff_minutes).toBe(90);
    });

    it("listSchedules memakai 1x batch createSignedUrls (tanpa N+1 createSignedUrl) untuk avatar tim", async () => {
      scheduleDb.from.mockReturnValueOnce(
        makeChain({
          data: [
            {
              id: "s-1",
              title: "Instalasi CCTV",
              created_by: "u-1",
              status: "approved",
              is_deleted: false,
              creator: { id: "u-1", full_name: "Adit", jabatan: "Teknisi", role: "karyawan" },
              schedule_participants: [
                {
                  profile_id: "u-2",
                  profile: { id: "u-2", full_name: "Budi", jabatan: "Teknisi", role: "karyawan" },
                },
                {
                  profile_id: "u-3",
                  profile: { id: "u-3", full_name: "Citra", jabatan: "Teknisi", role: "karyawan" },
                },
              ],
            },
          ],
          error: null,
        })
      );

      scheduleDb.createSignedUrls.mockResolvedValueOnce({
        data: [
          { path: "avatars/u-1.jpg", signedUrl: "https://signed.local/u-1", error: null },
          { path: "avatars/u-2.jpg", signedUrl: null, error: "Object not found" },
          { path: "avatars/u-3.jpg", signedUrl: "https://signed.local/u-3", error: null },
        ],
        error: null,
      });

      const rows = await listSchedules("dir-1", "direktur");
      expect(scheduleDb.createSignedUrls).toHaveBeenCalledTimes(1);
      expect(scheduleDb.createSignedUrls).toHaveBeenCalledWith(
        ["avatars/u-1.jpg", "avatars/u-2.jpg", "avatars/u-3.jpg"],
        60 * 60 * 24
      );
      expect(scheduleDb.createSignedUrl).not.toHaveBeenCalled();
      expect(rows[0].creator?.avatar_url).toBe("https://signed.local/u-1");
      expect(rows[0].participants?.[0]?.avatar_url).toBeNull();
      expect(rows[0].participants?.[1]?.avatar_url).toBe("https://signed.local/u-3");
    });
  });
});
