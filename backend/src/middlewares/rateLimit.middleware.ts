import type { Request, Response, NextFunction } from "express";

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, AttemptRecord>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 15;

export function loginRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === "string"
    ? forwarded.split(",")[0].trim()
    : req.ip || "unknown";

  const now = Date.now();
  const record = attempts.get(ip);

  if (!record || now > record.resetAt) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }

  if (record.count >= MAX_ATTEMPTS) {
    const retrySeconds = Math.ceil((record.resetAt - now) / 1000);
    res.setHeader("Retry-After", String(retrySeconds));
    res.status(429).json({
      message: "Terlalu banyak percobaan masuk. Silakan coba kembali dalam beberapa menit.",
    });
    return;
  }

  record.count += 1;
  next();
}

export function clearLoginRateLimitStore(): void {
  attempts.clear();
}