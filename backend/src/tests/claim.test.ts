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
  chain.like = vi.fn(self);
  chain.order = vi.fn(self);
  chain.limit = vi.fn(self);
  chain.update = vi.fn(self);
  chain.insert = vi.fn(self);
  chain.delete = vi.fn(self);
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.then = (
    resolve: (val: unknown) => unknown,
    reject?: (reason: unknown) => unknown
  ) => Promise.resolve(result).then(resolve, reject);
  return chain;
}

describe("Multi-Item Expense Claims Service & Validation (AC-3 & AC-4)", () => {
  const validScheduleId = "11111111-1111-1111-1111-111111111111";
  const validItem = {
    category: "Transportasi" as const,
    expense_date: "2026-12-09",
    amount: 150000,
    description: "BBM dan tol kunjungan klien",
    receipt_path: "emp-1/receipts/struk.png",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("validateClaimPayload() & validateTransferPayload()", () => {
    it("menolak schedule_id bukan UUID, item kosong, kategori salah, tanggal invalid, nominal tidak valid, dan keterangan pendek", () => {
      expect(validateClaimPayload({ schedule_id: "bukan-uuid", items: [validItem] })).toContain(
        "tidak valid"
      );
      expect(validateClaimPayload({ items: [] })).toContain("Minimal 1 item");
      expect(
        validateClaimPayload({
          items: [{ ...validItem, category: "Hiburan" as unknown as "Lainnya" }],
        })
      ).toContain("kategori");
      expect(
        validateClaimPayload({ items: [{ ...validItem, expense_date: "bukan-tanggal" }] })
      ).toContain("tanggal transaksi");
      expect(validateClaimPayload({ items: [{ ...validItem, amount: 0 }] })).toContain(
        "lebih besar dari Rp 0"
      );
      expect(
        validateClaimPayload({ items: [{ ...validItem, amount: 150_000_000 }] })
      ).toContain("100.000.000");
      expect(
        validateClaimPayload({ items: [{ ...validItem, description: "ab" }] })
      ).toContain("minimal 3 karakter");
      expect(validateClaimPayload({ items: [{ ...validItem, receipt_path: null }] })).toContain("Minimal 1 bukti struk wajib");
      expect(validateClaimPayload({ schedule_id: validScheduleId, items: [validItem] })).toBeNull();
    });

    it("menolak konfirmasi transfer jika tanggal tidak valid atau bukti kosong (AC-4)", () => {
      expect(
        validateTransferPayload({
          transfer_at: "tanggal-salah",
          transfer_proof_path: "dir-1/transfers/bukti.png",
        })
      ).toContain("format valid");

      expect(
        validateTransferPayload({
          transfer_at: "2026-12-08T14:00:00+07:00",
          transfer_proof_path: "",
        })
      ).toContain("Bukti transfer wajib");

      expect(
        validateTransferPayload({
          transfer_at: "2026-12-08T14:00:00+07:00",
          transfer_proof_path: "dir-1/transfers/bukti.png",
        })
      ).toBeNull();
    });
  });

  it("menghitung ulang total_disetujui hanya dari item yang dicentang (AC-3)", () => {
    const total = calculateItemsTotal([
      { amount: 150000, is_approved: true },
      { amount: 200000, is_approved: true },
      { amount: 85000, is_approved: false },
      { amount: 50000, is_approved: true },
    ]);
    expect(total).toBe(400000);
  });

  describe("listClaims()", () => {
    it("memfilter klaim berdasarkan submitted_by untuk karyawan dan mengembalikan semua klaim untuk direktur", async () => {
      const empChain = makeChain({ data: [{ id: "c1", submitted_by: "emp-1" }], error: null });
      claimDb.from.mockReturnValueOnce(empChain);
      const empRes = await listClaims("emp-1", "karyawan", "pending");
      expect(empChain.eq).toHaveBeenCalledWith("submitted_by", "emp-1");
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
    it("menolak jika jadwal terkait tidak ditemukan (404) atau karyawan bukan peserta jadwal (403)", async () => {
      claimDb.from.mockReturnValueOnce(makeChain({ data: null, error: null }));
      const notFound = await createClaim("emp-1", {
        schedule_id: validScheduleId,
        items: [validItem],
      });
      expect(notFound.code).toBe(404);

      claimDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: validScheduleId, created_by: "emp-lain" }, error: null })
        )
        .mockReturnValueOnce(makeChain({ data: null, error: null }));
      const forbidden = await createClaim("emp-1", {
        schedule_id: validScheduleId,
        items: [validItem],
      });
      expect(forbidden.code).toBe(403);
    });

    it("membuat klaim baru untuk peserta jadwal beserta nomor otomatis KLM dan snapshot rekening", async () => {
      const year = new Date().getFullYear();
      claimDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: validScheduleId, created_by: "emp-owner" }, error: null })
        )
        .mockReturnValueOnce(makeChain({ data: { profile_id: "emp-1" }, error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: {
              full_name: "Adit",
              bank_name: "BCA",
              bank_account_number: "1234567890",
              bank_account_holder: "Adit Pratama",
            },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ count: 4, error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "c-new",
              claim_number: `KLM-${year}-0005`,
              status: "pending",
              total_submitted: 150000,
            },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({ data: [{ id: "item-1", amount: 150000 }], error: null })
        );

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
        makeChain({ data: { id: "c1", submitted_by: "emp-lain", status: "rejected" }, error: null })
      );
      expect((await reviseRejectedClaim("c1", "emp-1", { items: [validItem] })).code).toBe(403);

      claimDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "c1", submitted_by: "emp-1", status: "claimed" }, error: null })
      );
      expect((await reviseRejectedClaim("c1", "emp-1", { items: [validItem] })).code).toBe(400);
    });

    it("mengganti item klaim yang ditolak dan mengembalikan status ke pending", async () => {
      claimDb.from
        .mockReturnValueOnce(
          makeChain({ data: { id: "c1", submitted_by: "emp-1", status: "rejected" }, error: null })
        )
        .mockReturnValueOnce(makeChain({ error: null }))
        .mockReturnValueOnce(
          makeChain({ data: [{ id: "item-rev", amount: 175000 }], error: null })
        )
        .mockReturnValueOnce(
          makeChain({
            data: { id: "c1", status: "pending", total_submitted: 175000, rejection_note: null },
            error: null,
          })
        );

      const res = await reviseRejectedClaim("c1", "emp-1", {
        schedule_id: validScheduleId,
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
        makeChain({ data: { id: "c1", status: "pending", items: [] }, error: null })
      );
      const res = await reviewClaim("c1", "dir-1", { decision: "rejected", rejection_note: "   " });
      expect(res.code).toBe(400);
    });

    it("menolak persetujuan jika tidak ada satu pun item dicentang (400)", async () => {
      claimDb.from.mockReturnValueOnce(
        makeChain({
          data: { id: "c1", status: "pending", items: [{ id: "i1", amount: 100000 }] },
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
              items: [
                { id: "i1", amount: 120000 },
                { id: "i2", amount: 80000 },
              ],
            },
            error: null,
          })
        )
        .mockReturnValueOnce(makeChain({ error: null }))
        .mockReturnValueOnce(makeChain({ error: null }))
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
        transfer_at: "2026-12-08T15:00:00Z",
        transfer_proof_path: "dir-1/transfers/bukti.png",
      });
      expect(claimedRes.code).toBe(400);
      expect(claimedRes.error).toContain("terkunci permanen");

      claimDb.from.mockReturnValueOnce(
        makeChain({ data: { id: "c1", status: "pending" }, error: null })
      );
      const pendingRes = await confirmClaimTransfer("c1", {
        transfer_at: "2026-12-08T15:00:00Z",
        transfer_proof_path: "dir-1/transfers/bukti.png",
      });
      expect(pendingRes.code).toBe(400);
    });

    it("mengubah status klaim approved menjadi claimed setelah konfirmasi transfer", async () => {
      claimDb.from
        .mockReturnValueOnce(makeChain({ data: { id: "c1", status: "approved" }, error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: { id: "c1", status: "claimed", transfer_proof_path: "dir-1/transfers/bukti.png" },
            error: null,
          })
        );

      const res = await confirmClaimTransfer("c1", {
        transfer_at: "2026-12-08T15:00:00Z",
        transfer_proof_path: "dir-1/transfers/bukti.png",
      });
      expect(res.data?.status).toBe("claimed");
    });
  });

  describe("generateClaimNumber() & retry bentrok nomor klaim", () => {
    it("melanjutkan dari nomor terbesar meski ada celah nomor yang terhapus", async () => {
      const year = new Date().getFullYear();
      claimDb.from.mockReturnValueOnce(
        makeChain({ data: [{ claim_number: `KLM-${year}-0006` }], error: null })
      );

      const nextNumber = await generateClaimNumber();
      expect(nextNumber).toBe(`KLM-${year}-0007`);
    });

    it("mengulang insert otomatis saat terjadi bentrok unique constraint (23505)", async () => {
      const year = new Date().getFullYear();
      claimDb.from
        .mockReturnValueOnce(makeChain({ data: { full_name: "Adit" }, error: null }))
        .mockReturnValueOnce(makeChain({ data: [{ claim_number: `KLM-${year}-0006` }], error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: null,
            error: {
              code: "23505",
              message: 'duplicate key value violates unique constraint "claims_claim_number_key"',
            },
          })
        )
        .mockReturnValueOnce(makeChain({ data: [{ claim_number: `KLM-${year}-0007` }], error: null }))
        .mockReturnValueOnce(
          makeChain({
            data: {
              id: "c-retry",
              claim_number: `KLM-${year}-0008`,
              status: "pending",
              total_submitted: 150000,
            },
            error: null,
          })
        )
        .mockReturnValueOnce(
          makeChain({ data: [{ id: "item-retry", amount: 150000 }], error: null })
        );

      const res = await createClaim("emp-1", { items: [validItem] });
      expect(res.error).toBeUndefined();
      expect(res.data?.claim_number).toBe(`KLM-${year}-0008`);
    });
  });
});