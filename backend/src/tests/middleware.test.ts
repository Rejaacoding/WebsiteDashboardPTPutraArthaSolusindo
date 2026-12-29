import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { authenticateToken, authorizeRole, type AuthRequest } from "../middlewares/auth.middleware";
import {
  clearLoginRateLimitStore,
  loginRateLimiter,
  recordFailedLoginAttempt,
} from "../middlewares/rateLimit.middleware";

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    headers: {} as Record<string, string>,
    setHeader(key: string, val: string) {
      this.headers[key] = val;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("Auth & Rate Limit Middleware", () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    clearLoginRateLimitStore();
    process.env.JWT_SECRET = "unit-test-jwt-secret";
  });

  afterEach(() => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  });

  it("menolak request tanpa header Authorization (401)", () => {
    const req = { headers: {} } as AuthRequest;
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    authenticateToken(req, res as unknown as Response, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("mengembalikan 503 jika JWT_SECRET belum dikonfigurasi", () => {
    delete process.env.JWT_SECRET;
    const req = { headers: { authorization: "Bearer token-apa-saja" } } as AuthRequest;
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    authenticateToken(req, res as unknown as Response, next);
    expect(res.statusCode).toBe(503);
    expect(next).not.toHaveBeenCalled();
  });

  it("menolak token JWT rusak atau tidak valid (401/403)", () => {
    const req = { headers: { authorization: "Bearer token-tidak-valid" } } as AuthRequest;
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    authenticateToken(req, res as unknown as Response, next);
    expect([401, 403]).toContain(res.statusCode);
    expect(next).not.toHaveBeenCalled();
  });

  it("menolak akses jika peran tidak sesuai authorizeRole (403)", () => {
    const req = {
      user: { id: "u1", email: "adit@pas.local", full_name: "Adit", role: "karyawan" },
    } as AuthRequest;
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    authorizeRole("direktur")(req, res as unknown as Response, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("mengizinkan akses jika peran sesuai authorizeRole", () => {
    const req = {
      user: { id: "u2", email: "hanif@pas.local", full_name: "Hanif", role: "direktur" },
    } as AuthRequest;
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    authorizeRole("direktur")(req, res as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("memblokir percobaan login gagal ke-11 untuk pasangan IP+email yang sama dengan status 429", () => {
    const req = {
      headers: { "x-forwarded-for": "10.10.10.5" },
      ip: "10.10.10.5",
      body: { email: "adit@pas.local" },
    } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;

    for (let i = 0; i < 10; i += 1) {
      const res = createMockRes();
      loginRateLimiter(req, res as unknown as Response, next);
      expect(res.statusCode).toBe(200);
      recordFailedLoginAttempt(req, "adit@pas.local");
    }

    const blockedRes = createMockRes();
    loginRateLimiter(req, blockedRes as unknown as Response, next);
    expect(blockedRes.statusCode).toBe(429);
    expect(blockedRes.headers["Retry-After"]).toBeDefined();
    expect(next).toHaveBeenCalledTimes(10);
  });
});