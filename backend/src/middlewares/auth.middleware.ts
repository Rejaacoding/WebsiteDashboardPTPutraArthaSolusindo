import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { supabase } from "../config/supabase";
import type { UserRole } from "../types";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  full_name?: string;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

interface JwtClaims {
  id?: string;
  sub?: string;
  email?: string;
  role?: UserRole;
  full_name?: string;
  pwd_fp?: string;
}

export function computePasswordFingerprint(
  passwordHash: string,
  jwtSecret: string
): string {
  return crypto
    .createHmac("sha256", jwtSecret)
    .update(passwordHash.trim())
    .digest("hex")
    .slice(0, 16);
}

function safeEqualFingerprint(expected: string, actual: string): boolean {
  const bufExpected = Buffer.from(expected, "utf8");
  const bufActual = Buffer.from(actual, "utf8");
  if (bufExpected.length !== bufActual.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufExpected, bufActual);
}

export async function authenticateToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    res.status(401).json({ message: "Token autentikasi tidak ditemukan." });
    return;
  }

  const jwtSecret = (process.env.JWT_SECRET || "").trim();
  if (!jwtSecret) {
    res.status(503).json({ message: "Konfigurasi keamanan server belum lengkap." });
    return;
  }

  let decoded: JwtClaims;
  try {
    decoded = jwt.verify(token, jwtSecret, {
      algorithms: ["HS256"],
    }) as JwtClaims;
  } catch {
    res.status(401).json({ message: "Sesi tidak valid atau sudah kedaluwarsa." });
    return;
  }

  const userId = decoded.id || decoded.sub;
  const tokenFp = typeof decoded.pwd_fp === "string" ? decoded.pwd_fp.trim() : "";

  // Fail-closed: token tanpa id, role, atau klaim pwd_fp wajib ditolak 401
  if (!userId || !decoded.role || !tokenFp) {
    res.status(401).json({ message: "Payload token tidak valid atau sudah kedaluwarsa." });
    return;
  }

  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("password_hash")
      .eq("id", userId)
      .maybeSingle<{ password_hash?: string | null }>();

    if (error) {
      res.status(503).json({
        message: "Layanan verifikasi sesi sedang terganggu. Silakan coba sesaat lagi.",
      });
      return;
    }

    const storedHash = (profile?.password_hash || "").trim();
    const expectedFp = storedHash
      ? computePasswordFingerprint(storedHash, jwtSecret)
      : "";

    if (!storedHash || !safeEqualFingerprint(expectedFp, tokenFp)) {
      res.status(401).json({
        message: "Sesi telah berakhir karena kata sandi berubah. Silakan masuk kembali.",
      });
      return;
    }
  } catch {
    res.status(503).json({
      message: "Layanan verifikasi sesi sedang terganggu. Silakan coba sesaat lagi.",
    });
    return;
  }

  req.user = {
    id: userId,
    email: decoded.email || "",
    role: decoded.role,
    full_name: decoded.full_name,
  };
  next();
}

export function authorizeRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      res.status(403).json({ message: "Anda tidak memiliki hak akses untuk tindakan ini." });
      return;
    }
    next();
  };
}
