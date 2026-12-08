import { Router, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { supabase } from "../config/supabase";

const router = Router();

interface ProfileRow {
  id: string;
  full_name?: string;
  name?: string;
  email: string;
  role: "karyawan" | "direktur";
  department?: string | null;
  password_hash?: string | null;
  password?: string | null;
}

export async function verifyAndUpgradePassword(
  plainPassword: string,
  profile: ProfileRow
): Promise<boolean> {
  const storedHash = (profile.password_hash || profile.password || "").trim();
  if (!storedHash) return false;

  const isBcryptHash = /^\$2[aby]\$\d{2}\$/.test(storedHash);
  if (isBcryptHash) {
    return bcrypt.compare(plainPassword, storedHash);
  }

  // Upgrade legacy plaintext seed passwords to bcrypt hash on first valid login
  if (plainPassword === storedHash) {
    const upgradedHash = await bcrypt.hash(plainPassword, 12);
    if ("password_hash" in profile) {
      await supabase
        .from("profiles")
        .update({ password_hash: upgradedHash })
        .eq("id", profile.id);
    }
    return true;
  }

  return false;
}

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Login Karyawan atau Direktur untuk mendapatkan JWT Token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 example: adit@pas.local
 *               password:
 *                 type: string
 *                 example: demo123
 *     responses:
 *       200:
 *         description: Login berhasil, mengembalikan JWT token dan profil pengguna
 *       401:
 *         description: Email atau password tidak sesuai
 */
router.post("/login", async (req: Request, res: Response) => {
  const rawEmail = typeof req.body?.email === "string" ? req.body.email : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const email = rawEmail.trim().toLowerCase();

  if (!email || !password) {
    res.status(400).json({ message: "Email dan password wajib diisi." });
    return;
  }

  const jwtSecret = (process.env.JWT_SECRET || "").trim();
  if (!jwtSecret) {
    console.error("[AUTH] JWT_SECRET tidak terkonfigurasi di environment.");
    res.status(503).json({ message: "Konfigurasi keamanan server belum lengkap." });
    return;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .ilike("email", email)
    .maybeSingle<ProfileRow>();

  if (error) {
    console.error("[AUTH] Gagal membaca tabel profiles:", error.message);
    res.status(503).json({
      message: "Koneksi ke layanan database sedang terganggu. Silakan coba sesaat lagi.",
    });
    return;
  }

  if (!profile) {
    res.status(401).json({ message: "Email atau password tidak sesuai." });
    return;
  }

  const isPasswordValid = await verifyAndUpgradePassword(password, profile);
  if (!isPasswordValid) {
    res.status(401).json({ message: "Email atau password tidak sesuai." });
    return;
  }

  const fullName = profile.full_name || profile.name || profile.email;

  const token = jwt.sign(
    {
      id: profile.id,
      sub: profile.id,
      email: profile.email,
      role: profile.role,
      full_name: fullName,
    },
    jwtSecret,
    { expiresIn: "12h" }
  );

  res.json({
    token,
    user: {
      id: profile.id,
      full_name: fullName,
      email: profile.email,
      role: profile.role,
      department: profile.department ?? null,
    },
  });
});

export default router;