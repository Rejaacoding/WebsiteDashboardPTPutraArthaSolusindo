import { clearLoginRateLimitStore } from "../middlewares/rateLimit.middleware";
import { describe, expect, it, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const mockMaybeSingle = vi.fn();
const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });

vi.mock("../config/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: mockMaybeSingle,
        })),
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
import { authenticateToken, type AuthRequest } from "../middlewares/auth.middleware";

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.get("/api/me", authenticateToken, (req: AuthRequest, res) => {
    res.json({ user: req.user });
  });
  return app;
}

describe("Auth Login & JWT Middleware Regression Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearLoginRateLimitStore();
    process.env.JWT_SECRET = "test-secret-key-for-unit-test";
  });

  it("mengembalikan 400 jika email atau password kosong", async () => {
    const res = await request(createTestApp())
      .post("/api/auth/login")
      .send({ email: "", password: "" });

    expect(res.status).toBe(400);
  });

  it("mengembalikan 503 jika query Supabase gagal", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: null,
      error: { message: "Database connection failed" },
    });

    const res = await request(createTestApp())
      .post("/api/auth/login")
      .send({ email: "adit@pas.local", password: "demo123" });

    expect(res.status).toBe(503);
  });

  it("menerbitkan JWT dengan id dan sub yang terbaca oleh authenticateToken", async () => {
    const hash = await bcrypt.hash("demo123", 10);
    mockMaybeSingle.mockResolvedValue({
      data: {
        id: "11111111-1111-1111-1111-111111111111",
        full_name: "Adit Pratama",
        email: "adit@pas.local",
        role: "karyawan",
        password_hash: hash,
      },
      error: null,
    });

    const app = createTestApp();
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "  ADIT@PAS.LOCAL  ", password: "demo123" });

    expect(loginRes.status).toBe(200);
    const decoded = jwt.decode(loginRes.body.token) as Record<string, unknown>;
    expect(decoded.id).toBe("11111111-1111-1111-1111-111111111111");
    expect(decoded.sub).toBe("11111111-1111-1111-1111-111111111111");

    const meRes = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${loginRes.body.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.id).toBe("11111111-1111-1111-1111-111111111111");
  });
});