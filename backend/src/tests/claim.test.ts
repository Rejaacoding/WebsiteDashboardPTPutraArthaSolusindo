import { beforeEach, describe, expect, it, vi } from "vitest";

const claimDb = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("../config/supabase", () => ({
  supabase: {
    from: claimDb.from,
  },
}));

import {
  calculateItemsTotal,
  confirmClaimTransfer,
  createClaim,
  generateClaimNumber,
  listClaims,
  reviewClaim,
  reviseRejectedClaim,
  validateClaimPayload,
  validateTransferPayload,
} from "../services/claim.service";

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.select = vi.fn(self);
  chain.eq = vi.fn(self);
  chain.neq = vi.fn(self);
  chain.in = vi.fn(self);
  chain.like = vi.fn(self);
  chain.order = vi.fn(self);
  chain.limit = vi.fn(self);
  chain.insert = vi.fn(self);
  chain.update = vi.fn(self);
  chain.delete = vi.fn(self);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.then = (resolve: (val: unknown) => unknown, reject?: (err: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

describe("Multi-Item Expense Claims Service & Validation (AC-3, AC-4, Split Per Karyawan)", () => {
  const validScheduleId = "11111111-1111-1111-1111-111111111111";
  const validItem = {
    category: "Transportasi",
    expense_date: "2026-12-15",
    amount: 120000,
    description: "BBM dan tol kunjungan klien Surabaya",
    receipt_path: "emp-1/receipts/struk.png",
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("validateClaimPayload() & validateTransferPayload()", () => {
    it("menolak schedule_id bukan UUID, item kosong, kategori salah, tanggal invalid, nominal tidak valid, dan keterangan pendek", () => {
      expect(validateClaimPayload({ schedule_id: "bukan-uuid", items: [validItem] })).toContain(
        "tidak valid"
      );
      expect(validateClaimPayload({ items: [] })).toContain("Minimal 1 item");
      expect(validateClaimPayload({ items: [{ ...validItem, category: "Liburan" }] })).toContain(
        "kategori"
      );
      expect(validateClaimPayload({ items: [{ ...validItem, expense_date: "15-12-2026" }] })).toContain(
        "tanggal"
      );
      expect(validateClaimPayload({ items: [{ ...validItem, amount: 0 }] })).toContain("nominal");
      expect(validateClaimPayload({ items: [{ ...validItem, description: "ab" }] })).toContain(
        "keterangan"
      );
      expect(validateClaimPayload({ items: [{ ...validItem, receipt_path: "" }] })).toContain(
        "struk"
      );
      expect(validateClaimPayload({ schedule_id: validScheduleId, items: [validItem] })).toBeNull();
    });

    it("menolak konfirmasi transfer jika tanggal tidak valid atau bukti kosong (AC-4)", () => {
      expect(
        validateTransferPayload({ transfer_at: "", transfer_proof_path: "dir/transfers/a.png" })
      ).toContain("Tanggal");
      expect(
        validateTransferPayload({ transfer_at: "2026-12-15T10:00:00+07:00", transfer_proof_path: "" })
      ).toContain("Bukti transfer");
      expect(
        validateTransferPayload({
          transfer_at: "2026-12-15T10:00:00+07:00",
          transfer_proof_path: "dir/transfers/a.png",
        })
      ).toBeNull();
    });
  });

  it("menghitung ulang total_disetujui hanya dari item yang dicentang (AC-3)", () => {
    const total = calculateItemsTotal([
      { amount: 150000, is_approved: true },
      { amount: 75000, is_approved: false },
      { amount: 50000 },
    ]);
    expect(total).toBe(200000);
  });

  describe("listClaims()", () => {
    it("memfilter klaim berdasarkan recipient_profile_id untuk karyawan dan mengembalikan semua klaim untuk direktur", async () => {
      const empChain = makeChain({ data: [{ id: "c1", recipient_profile_id: "emp-1" }], error: null });
      claimDb.from.mockReturnValueOnce(empChain);
      const empRes = await listClaims("emp-1", "karyawan", "pending");
      expect(empChain.eq).toHaveBeenCalledWith("recipient_profile_id", "emp-1");
      expect(empChain.eq).toHaveBeenCalledWith("status", "pending");
      expect(empRes).toHaveLength(1);

      const dirChain = makeChain({ data: [{ id: "c1" }, { id: "c2" }], error: null });
      claimDb.from.mockReturnValueOnce(dirChain);
      const dirRes = await listClaims("dir-1", "direktur");
      expect(dirChain.eq).not.toHaveBeenCalled();
      expect(dirRes).toHaveLength(2);
    });
  });

  describe("createClaim()", () => {
    it("menolak jika jadwal terkait tidak ditemukan (404) atau karyawan bukan PIC jadwal (403)", async () => {
      claimDb.from.mockReturnValueOnce(makeChain({ data: null, error: null }));
      const notFound = await createClaim("emp-1", {
        schedule_id: validScheduleId,
        items: [validItem],
      });
      expect(notFound.code).toBe(404);

      claimDb.from.mockReturnValueOnce(
        makeChain({
          data: { id: validScheduleId, created_by: "emp-lain", status: "completed", is_deleted: false },
          error: null,
        })
      );
      const forbidden = await createClaim("emp-1", {
        schedule_id: validScheduleId,
        items: [validItem],
      });
      expect(forbidden.code).toBe(403);
    });

    it("membuat klaim baru untuk PIC jadwal beserta nomor otomatis KLM dan snapshot rekening", async () => {
      const year = new Date().getFullYear();
      claimDb.from
        .mockReturnValueOnce(
          makeChain({
            data: { id: validScheduleId, created_by: "emp-1", status: "completed", is_deleted: false },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({
            data: {
              full_name: "Mas Adit",
              bank_name: "BCA",
              bank_account_number: "1234567890",
              bank_account_holder: "Aditya",
            },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({ data: [{ claim_number: `KLM-${year}-0004` }], error: null })
        )
        .mockReturnValueOnce(
          makeChain({
            data: { id: "clm-5", claim_number: `KLM-${year}-0005`, status: "pending" },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: [{ id: "it-1", amount: 120000 }], error: null }));

      const res = await createClaim("emp-1", {
        schedule_id: validScheduleId,
        items: [validItem],
      });
      expect(res.error).toBeUndefined();
      expect(res.data?.claim_number).toBe(`KLM-${year}-0005`);
      expect(res.data?.items).toHaveLength(1);
    });
  });

  describe("reviseRejectedClaim()", () => {
    it("menolak revisi jika klaim tidak ada (404), bukan pemilik (403), atau status bukan rejected (400)", async () => {
      claimDb.from.mockReturnValueOnce(makeChain({ data: null, error: null }));
      expect((await reviseRejectedClaim("c-404", "emp-1", { items: [validItem] })).code).toBe(404);

      claimDb.from.mockReturnValueOnce(
        makeChain({
          data: { id: "c-1", submitted_by: "emp-lain", recipient_profile_id: "emp-lain", status: "rejected" },
          error: null,
        })
      );
      expect((await reviseRejectedClaim("c-1", "emp-1", { items: [validItem] })).code).toBe(403);

      claimDb.from.mockReturnValueOnce(
        makeChain({
          data: { id: "c-1", submitted_by: "emp-1", recipient_profile_id: "emp-1", status: "approved" },
          error: null,
        })
      );
      expect((await reviseRejectedClaim("c-1", "emp-1", { items: [validItem] })).code).toBe(400);
    });

    it("mengganti item klaim yang ditolak dan mengembalikan status ke pending", async () => {
      claimDb.from
        .mockReturnValueOnce(
          makeChain({
            data: { id: "c-1", submitted_by: "emp-1", recipient_profile_id: "emp-1", status: "rejected" },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: null, error: null }))
        .mockReturnValueOnce(makeChain({ data: [{ id: "it-new", amount: 175000 }], error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: { id: "c-1", status: "pending", total_submitted: 175000 },
            error: null,
          })
        );

      const res = await reviseRejectedClaim("c-1", "emp-1", {
        items: [{ ...validItem, amount: 175000 }],
      });
      expect(res.error).toBeUndefined();
      expect(res.data?.status).toBe("pending");
      expect(res.data?.total_submitted).toBe(175000);
    });
  });

  describe("reviewClaim() & confirmClaimTransfer()", () => {
    it("menolak keputusan reject Direktur tanpa catatan penolakan (400)", async () => {
      claimDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "c1", status: "pending", claim_group_id: null, items: [] }, error: null })
      );
      const res = await reviewClaim("c1", "dir-1", { decision: "rejected", rejection_note: "   " });
      expect(res.code).toBe(400);
    });

    it("menolak persetujuan jika tidak ada satu pun item dicentang (400)", async () => {
      claimDb.from.mockReturnValueOnce(
        makeChain({
          data: {
            id: "c1",
            status: "pending",
            claim_group_id: null,
            items: [{ id: "i1", amount: 100000 }],
          },
          error: null,
        })
      );
      const res = await reviewClaim("c1", "dir-1", {
        decision: "approved",
        approved_item_ids: [],
      });
      expect(res.code).toBe(400);
    });

    it("menghitung ulang total_approved di server sesuai item tercentang", async () => {
      claimDb.from
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "c1",
              status: "pending",
              claim_group_id: null,
              items: [
                { id: "i1", amount: 120000 },
                { id: "i2", amount: 80000 },
              ],
            },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: null, error: null }))
        .mockReturnValueOnce(makeChain({ data: null, error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: { id: "c1", status: "approved", total_approved: 120000 },
            error: null,
          })
        );

      const res = await reviewClaim("c1", "dir-1", {
        decision: "approved",
        approved_item_ids: ["i1"],
        director_note: "Hanya item 1 disetujui",
      });
      expect(res.error).toBeUndefined();
      expect(res.data?.total_approved).toBe(120000);
    });

    it("menolak konfirmasi transfer jika status sudah claimed atau masih pending", async () => {
      claimDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "c1", status: "claimed" }, error: null })
      );
      const claimedRes = await confirmClaimTransfer("c1", {
        transfer_at: "2026-12-16T10:00:00+07:00",
        transfer_proof_path: "dir-1/transfers/bukti.png",
      });
      expect(claimedRes.code).toBe(400);
      expect(claimedRes.error).toContain("terkunci permanen");

      claimDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "c1", status: "pending" }, error: null })
      );
      const pendingRes = await confirmClaimTransfer("c1", {
        transfer_at: "2026-12-16T10:00:00+07:00",
        transfer_proof_path: "dir-1/transfers/bukti.png",
      });
      expect(pendingRes.code).toBe(400);
    });

    it("mengubah status klaim approved menjadi claimed setelah konfirmasi transfer", async () => {
      claimDb.from
        .mockReturnValueOnce(makeChain({ data: { id: "c1", status: "approved" }, error: null }))
        .mockReturnValueOnce(makeChain({ data: { id: "c1", status: "claimed" }, error: null }));

      const res = await confirmClaimTransfer("c1", {
        transfer_at: "2026-12-16T10:00:00+07:00",
        transfer_proof_path: "dir-1/transfers/bukti.png",
      });
      expect(res.data?.status).toBe("claimed");
    });
  });

  describe("generateClaimNumber() & retry bentrok nomor klaim", () => {
    it("melanjutkan dari nomor terbesar meski ada celah nomor yang terhapus", async () => {
      const year = new Date().getFullYear();
      claimDb.from.mockReturnValueOnce(
        makeChain({
          data: [{ claim_number: `KLM-${year}-0006` }, { claim_number: `KLM-${year}-0002` }],
          error: null,
        })
      );

      const nextNumber = await generateClaimNumber();
      expect(nextNumber).toBe(`KLM-${year}-0007`);
    });

    it("mengulang insert otomatis saat terjadi bentrok unique constraint (23505)", async () => {
      const year = new Date().getFullYear();
      claimDb.from
        .mockReturnValueOnce(
          makeChain({ data: { full_name: "Mas Adit", bank_name: "BCA" }, error: null })
        )
        .mockReturnValueOnce(
          makeChain({ data: [{ claim_number: `KLM-${year}-0006` }], error: null })
        )
        .mockReturnValueOnce(
          makeChain({
            data: null,
            error: { code: "23505", message: "duplicate key value violates unique constraint claims_claim_number_key" },
          })
        )
        .mockReturnValueOnce(
          makeChain({ data: [{ claim_number: `KLM-${year}-0007` }], error: null })
        )
        .mockReturnValueOnce(
          makeChain({
            data: { id: "clm-8", claim_number: `KLM-${year}-0008`, status: "pending" },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: [{ id: "it-8", amount: 120000 }], error: null }));

      const res = await createClaim("emp-1", { items: [validItem] });
      expect(res.error).toBeUndefined();
      expect(res.data?.claim_number).toBe(`KLM-${year}-0008`);
    });
  });

  describe("Split Klaim Per Karyawan & 1x Approve Grup (claim_group_id)", () => {
    it("memecah 1 pengajuan klaim multi-orang menjadi 2 row terpisah dengan claim_group_id sama", async () => {
      const year = new Date().getFullYear();
      claimDb.from
        .mockReturnValueOnce(
          makeChain({
            data: { id: validScheduleId, created_by: "pic-1", status: "completed", is_deleted: false },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({ data: { full_name: "Mas Adit", bank_name: "BCA", bank_account_number: "111" }, error: null })
        )
        .mockReturnValueOnce(makeChain({ data: [], error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: { id: "clm-a", claim_number: `KLM-${year}-0001`, recipient_profile_id: "pic-1" },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: [{ id: "it-a", amount: 50000 }], error: null }))
        .mockReturnValueOnce(
          makeChain({ data: { full_name: "Izzani", bank_name: "Mandiri", bank_account_number: "222" }, error: null })
        )
        .mockReturnValueOnce(
          makeChain({ data: [{ claim_number: `KLM-${year}-0001` }], error: null })
        )
        .mockReturnValueOnce(
          makeChain({
            data: { id: "clm-b", claim_number: `KLM-${year}-0002`, recipient_profile_id: "rekan-2" },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: [{ id: "it-b", amount: 75000 }], error: null }));

      const res = await createClaim("pic-1", {
        schedule_id: validScheduleId,
        items: [
          { ...validItem, amount: 50000, paid_by_profile_id: "pic-1" },
          { ...validItem, amount: 75000, paid_by_profile_id: "rekan-2" },
        ],
      });

      expect(res.error).toBeUndefined();
      expect(res.created_claims).toHaveLength(2);
      expect(res.claim_group_id).toBeTruthy();
    });

    it("menyetujui seluruh row pending dalam 1 claim_group_id cukup dengan 1x reviewClaim", async () => {
      claimDb.from
        .mockReturnValueOnce(
          makeChain({
            data: { id: "clm-a", status: "pending", claim_group_id: "grp-1", items: [{ id: "i1", amount: 50000 }] },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({
            data: [
              { id: "clm-a", status: "pending", items: [{ id: "i1", amount: 50000 }] },
              { id: "clm-b", status: "pending", items: [{ id: "i2", amount: 75000 }] },
            ],
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ data: null, error: null }))
        .mockReturnValueOnce(makeChain({ data: { id: "clm-a", status: "approved", total_approved: 50000 }, error: null }))
        .mockReturnValueOnce(makeChain({ data: null, error: null }))
        .mockReturnValueOnce(makeChain({ data: { id: "clm-b", status: "approved", total_approved: 75000 }, error: null }));

      const res = await reviewClaim("clm-a", "dir-1", {
        decision: "approved",
        apply_to_group: true,
      });

      expect(res.error).toBeUndefined();
      expect(res.updated_claims).toHaveLength(2);
    });
  });
});
