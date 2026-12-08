import { describe, expect, it } from "vitest";
import { validateClaimPayload } from "../services/claim.service";

describe("Expense Claim Payload Validation", () => {
  it("menolak nominal nol atau negatif", () => {
    const err = validateClaimPayload({
      expense_date: "2026-12-10",
      category: "Transportasi",
      description: "Bensin operasional kunjungan klien",
      amount: 0,
    });
    expect(err).toContain("lebih besar dari Rp 0");
  });

  it("menolak kategori di luar daftar yang diizinkan", () => {
    const err = validateClaimPayload({
      expense_date: "2026-12-10",
      category: "Hiburan",
      description: "Pengeluaran tidak sesuai kategori",
      amount: 50000,
    });
    expect(err).toContain("Kategori pengeluaran");
  });

  it("menolak tautan bukti struk dengan protokol tidak aman", () => {
    const err = validateClaimPayload({
      expense_date: "2026-12-10",
      category: "Material Darurat",
      description: "Pembelian konektor RJ45 Cat6",
      amount: 85000,
      receipt_url: "javascript:alert(1)",
    });
    expect(err).toContain("http atau https");
  });

  it("menerima payload klaim pengeluaran yang valid", () => {
    const err = validateClaimPayload({
      schedule_id: "11111111-1111-1111-1111-111111111111",
      expense_date: "2026-12-10",
      category: "Transportasi",
      description: "BBM dan tol perjalanan instalasi jaringan Surabaya",
      amount: 175000,
      receipt_url: "https://drive.google.com/file/d/struk-bbm",
    });
    expect(err).toBeNull();
  });
});