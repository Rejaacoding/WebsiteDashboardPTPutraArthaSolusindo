import { describe, expect, it, vi } from "vitest";
import request from "supertest";

vi.mock("../config/supabase", () => ({
  supabase: {
    from: vi.fn(),
    storage: { from: vi.fn() },
  },
}));

import app from "../server";

describe("Conditional express.json body limit (Batch 3C TDD)", () => {
  it("menolak payload JSON > 1 MB pada endpoint umum dengan 413 Payload Too Large", async () => {
    const oversizedText = "x".repeat(1_200_000); // ~1.2 MB
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ email: "user@pas.local", password: oversizedText }));

    expect(res.status).toBe(413);
  });

  it("TIDAK menolak 413 payload base64 ~1.37 MB pada POST /api/auth/avatar", async () => {
    const avatarPayload = "A".repeat(1_430_000); // ~1.37 MiB base64
    const res = await request(app)
      .post("/api/auth/avatar")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ base64_data: avatarPayload }));

    // Tanpa token harus masuk middleware auth (401), bukan ditolak body parser (413)
    expect(res.status).not.toBe(413);
    expect(res.status).toBe(401);
  });

  it("TIDAK menolak 413 payload base64 ~4 MB pada POST /api/storage/upload", async () => {
    const uploadPayload = "A".repeat(4_100_000); // ~3.91 MiB (~4.1 MB) base64
    const res = await request(app)
      .post("/api/storage/upload")
      .set("Content-Type", "application/json")
      .send(
        JSON.stringify({
          bucket: "receipts-and-reports",
          folder: "receipts",
          filename: "nota.pdf",
          mime_type: "application/pdf",
          base64_data: uploadPayload,
        })
      );

    // Tanpa token harus masuk middleware auth (401), bukan ditolak body parser (413)
    expect(res.status).not.toBe(413);
    expect(res.status).toBe(401);
  });
});
