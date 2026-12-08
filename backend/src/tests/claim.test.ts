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
  reviewClaim,
  validateClaimPayload,
  validateTransferPayload,
} from "../services/claim.service";

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const fn = () => chain;
  chain.select = fn;
  chain.eq = fn;
  chain.update = fn;
  chain.insert = fn;
  chain.delete = fn;
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.then = (resolve: (val: unknown) => void) => resolve(result);
  return chain;
}

describe("Multi-Item Expense Claims Service & Validation (AC-3 & AC-4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("menolak pengajuan klaim tanpa item biaya", () => {
    expect(validateClaimPayload({ items: [] })).toContain("Minimal 1 item");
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

  it("menolak konfirmasi transfer tanpa bukti transfer (AC-4)", () => {
    expect(
      validateTransferPayload({
        transfer_at: "2026-12-08T14:00:00+07:00",
        transfer_proof_path: "",
      })
    ).toContain("Bukti transfer wajib");
  });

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