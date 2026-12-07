import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import type { JwtUserPayload, UserRole } from "../types";

export interface AuthRequest extends Request {
  user?: JwtUserPayload;
}

export function authenticateToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    res.status(401).json({ message: "Token autentikasi tidak ditemukan." });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ message: "Konfigurasi JWT_SECRET belum diatur." });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret) as JwtUserPayload;
    req.user = decoded;
    next();
  } catch {
    res.status(403).json({ message: "Token tidak valid atau sudah kedaluwarsa." });
  }
}

export function authorizeRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: "Pengguna belum terautentikasi." });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        message: `Akses ditolak. Fitur ini khusus peran: ${allowedRoles.join(", ")}.`,
      });
      return;
    }

    next();
  };
}
