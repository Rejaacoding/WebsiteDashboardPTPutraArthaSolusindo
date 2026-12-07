import { describe, expect, it, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";

const mockMaybeSingle = vi.fn();
const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });

vi.mock("../config/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        ilike: vi.fn(() => ({
          maybeSingle: mockMaybeSingle,
        })),
      })),
      update: vi.fn(() => ({
        eq: mockUpdateEq,
      })),
    })),
  },
}));

import authRoutes from "../routes/auth.routes";

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  return app;
}

describe("Auth Login Route - Regression & Security Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = "test-secret-key-for-unit-test";
  });

  it("mengembalikan 400 jika email atau password kosong", async () => {
    const res = await request(createTestApp())
      .post("/api/auth/login")
      .send({ email: "", password: "" });

    expect(res.status).toBe(400);
  });

  it("mengembalikan 503 jika query Supabase gagal (bukan disamarkan jadi 401)", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: null,
      error: { message: "Invalid API key" },
    });

    const res = await request(createTestApp())
      .post("/api/auth/login")
      .send({ email: "adit@pas.local", password: "demo123" });

    expect(res.status).toBe(503);
  });

  it("berhasil login dengan bcrypt hash dan menormalkan huruf kapital/spasi email", async () => {
    const hash = await bcrypt.hash("demo123", 10);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: "user-1",
        full_name: "Adit Pratama",
        email: "adit@pas.local",
        role: "karyawan",
        department: "Teknis Lapangan",
        password_hash: hash,
      },
      error: null,
    });

    const res = await request(createTestApp())
      .post("/api/auth/login")
      .send({ email: "  ADIT@PAS.LOCAL  ", password: "demo123" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe("adit@pas.local");
  });

  it("mengembalikan 401 jika password salah", async () => {
    const hash = await bcrypt.hash("demo123", 10);
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: "user-1",
        full_name: "Adit Pratama",
        email: "adit@pas.local",
        role: "karyawan",
        password_hash: hash,
      },
      error: null,
    });

    const res = await request(createTestApp())
      .post("/api/auth/login")
      .send({ email: "adit@pas.local", password: "salahpassword" });

    expect(res.status).toBe(401);
  });
});