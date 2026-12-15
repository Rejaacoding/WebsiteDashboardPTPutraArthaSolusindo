import { describe, expect, it } from "vitest";
import { detectClaimAnomaly } from "../services/claim.service";

describe("Klaim Bersama Anti-Bawa-Kabur (detectClaimAnomaly)", () => {
  it("tidak menandai anomali pada jadwal 1 orang", () => {
    const flag = detectClaimAnomaly(["u1"], [{ paid_by_profile_id: "u1", amount: 50000 }], "u1");
    expect(flag).toBeNull();
  });

  it("menandai single_recipient_on_team_schedule bila jadwal tim 100% ke 1 rekening", () => {
    const flag = detectClaimAnomaly(
      ["u1", "u2", "u3"],
      [
        { paid_by_profile_id: "u1", amount: 75000 },
        { paid_by_profile_id: "u1", amount: 50000 },
      ],
      "u1"
    );
    expect(flag).toBe("single_recipient_on_team_schedule");
  });

  it("menandai anomali bila paid_by_profile_id kosong pada jadwal tim (fallback ke pengaju)", () => {
    const flag = detectClaimAnomaly(
      ["u1", "u2"],
      [{ paid_by_profile_id: null, amount: 120000 }],
      "u1"
    );
    expect(flag).toBe("single_recipient_on_team_schedule");
  });

  it("tidak menandai anomali bila item dibagi ke lebih dari 1 anggota tim", () => {
    const flag = detectClaimAnomaly(
      ["u1", "u2"],
      [
        { paid_by_profile_id: "u1", amount: 60000 },
        { paid_by_profile_id: "u2", amount: 45000 },
      ],
      "u1"
    );
    expect(flag).toBeNull();
  });
});
