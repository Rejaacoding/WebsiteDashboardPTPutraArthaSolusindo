import { describe, expect, it } from "vitest";
import {
  calculateItemsTotal,
  validateClaimPayload,
  validateTransferPayload,
} from "../services/claim.service";

describe("Multi-Item Expense Claims (AC-3 & AC-4)", () => {
  it("menolak pengajuan klaim tanpa item biaya", () => {
    const err = validateClaimPayload({ items: [] });
    expect(err).toContain("Minimal 1 item");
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

  it("menolak konfirmasi transfer W10 tanpa bukti transfer (AC-4)", () => {
    const err = validateTransferPayload({
      transfer_at: "2026-12-08T14:00:00+07:00",
      transfer_proof_path: "",
    });
    expect(err).toContain("Bukti transfer wajib");
  });

  it("menerima payload klaim multi-item yang valid", () => {
    const err = validateClaimPayload({
      items: [
        {
          category: "Transportasi",
          expense_date: "2026-12-08",
          amount: 120000,
          description: "BBM operasional ke lokasi klien",
        },
        {
          category: "Material Darurat",
          expense_date: "2026-12-08",
          amount: 75000,
          description: "Konektor RJ45 Cat6",
        },
      ],
    });
    expect(err).toBeNull();
  });
});