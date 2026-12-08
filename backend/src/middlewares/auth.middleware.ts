import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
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
}

export function authenticateToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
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

  try {
    const decoded = jwt.verify(token, jwtSecret) as JwtClaims;
    const userId = decoded.id || decoded.sub;

    if (!userId || !decoded.role) {
      res.status(401).json({ message: "Payload token tidak valid." });
      return;
    }

    req.user = {
      id: userId,
      email: decoded.email || "",
      role: decoded.role,
      full_name: decoded.full_name,
    };
    next();
  } catch {
    res.status(401).json({ message: "Sesi tidak valid atau sudah kedaluwarsa." });
  }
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