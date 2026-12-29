import type { Request, Response, NextFunction } from "express";

interface AttemptRecord {
  count: number;
  resetAt: number;
}

/**
 * In-memory rate limit store khusus endpoint login (per Vercel serverless instance).
 * Hanya menghitung percobaan login yang GAGAL (login sukses dan polling API tidak dihitung).
 * Catatan arsitektur: pada Vercel Serverless, Map ini tersimpan di memori tiap instance
 * dan akan ter-reset saat cold start serta tidak terbagi lintas instance paralel.
 */
const failedAccountAttempts = new Map<string, AttemptRecord>();
const failedIpAttempts = new Map<string, AttemptRecord>();

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_PER_IP_EMAIL = 10;
const MAX_FAILED_PER_IP = 150;
const MAX_STORE_ENTRIES = 2000;

function extractClientIp(req: Request): string {
  const vercelForwarded = req.headers["x-vercel-forwarded-for"];
  if (typeof vercelForwarded === "string" && vercelForwarded.trim()) {
    return vercelForwarded.split(",")[0].trim();
  }

  const forwarded = req.headers["x-forwarded-for"];
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || "unknown";
}

function normalizeEmailFromReq(req: Request): string {
  const raw = typeof req.body?.email === "string" ? req.body.email : "";
  return raw.trim().toLowerCase();
}

function pruneExpired(store: Map<string, AttemptRecord>, now: number): void {
  if (store.size <= MAX_STORE_ENTRIES) return;
  for (const [key, entry] of store.entries()) {
    if (now > entry.resetAt) {
      store.delete(key);
    }
  }
}

function checkLimit(
  store: Map<string, AttemptRecord>,
  key: string,
  maxAttempts: number,
  now: number
): { blocked: boolean; retrySeconds: number } {
  const record = store.get(key);
  if (!record || now > record.resetAt) {
    if (record && now > record.resetAt) {
      store.delete(key);
    }
    return { blocked: false, retrySeconds: 0 };
  }

  if (record.count >= maxAttempts) {
    return {
      blocked: true,
      retrySeconds: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
    };
  }

  return { blocked: false, retrySeconds: 0 };
}

function incrementLimit(
  store: Map<string, AttemptRecord>,
  key: string,
  now: number
): void {
  pruneExpired(store, now);
  const record = store.get(key);
  if (!record || now > record.resetAt) {
    store.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  record.count += 1;
}

export function loginRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = extractClientIp(req);
  const email = normalizeEmailFromReq(req);
  const now = Date.now();

  const ipCheck = checkLimit(failedIpAttempts, ip, MAX_FAILED_PER_IP, now);
  if (ipCheck.blocked) {
    res.setHeader("Retry-After", String(ipCheck.retrySeconds));
    res.status(429).json({
      message: "Terlalu banyak percobaan masuk gagal dari jaringan ini. Silakan coba kembali dalam beberapa menit.",
    });
    return;
  }

  const accountKey = `${ip}::${email || "__anonymous__"}`;
  const accountCheck = checkLimit(
    failedAccountAttempts,
    accountKey,
    MAX_FAILED_PER_IP_EMAIL,
    now
  );
  if (accountCheck.blocked) {
    res.setHeader("Retry-After", String(accountCheck.retrySeconds));
    res.status(429).json({
      message: "Terlalu banyak percobaan masuk gagal untuk akun ini. Silakan coba kembali dalam 15 menit.",
    });
    return;
  }

  next();
}

export function recordFailedLoginAttempt(req: Request, email?: string): void {
  const ip = extractClientIp(req);
  const normalized = (email ?? normalizeEmailFromReq(req)).trim().toLowerCase();
  const now = Date.now();

  incrementLimit(failedIpAttempts, ip, now);
  incrementLimit(failedAccountAttempts, `${ip}::${normalized || "__anonymous__"}`, now);
}

export function resetLoginAccountRateLimit(req: Request, email: string): void {
  const ip = extractClientIp(req);
  const normalized = email.trim().toLowerCase();
  failedAccountAttempts.delete(`${ip}::${normalized || "__anonymous__"}`);
}

export function clearLoginRateLimitStore(): void {
  failedAccountAttempts.clear();
  failedIpAttempts.clear();
}
