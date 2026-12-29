import { Router, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { supabase } from "../config/supabase";
import { detectFileSignature } from "../services/storage.service";
import {
  authenticateToken,
  computePasswordFingerprint,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  loginRateLimiter,
  recordFailedLoginAttempt,
  resetLoginAccountRateLimit,
} from "../middlewares/rateLimit.middleware";

const router = Router();

const AVATAR_BUCKET = "receipts-and-reports";
const MAX_AVATAR_BYTES = 1024 * 1024;
const ALLOWED_AVATAR_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

function avatarObjectPath(userId: string): string {
  return `avatars/${userId}.jpg`;
}

async function getAvatarSignedUrl(userId: string): Promise<string | null> {
  try {
    const storageApi = (supabase as unknown as {
      storage?: {
        from: (bucket: string) => {
          createSignedUrl: (
            path: string,
            expiresIn: number
          ) => Promise<{ data: { signedUrl?: string } | null; error: unknown }>;
        };
      };
    }).storage;

    if (!storageApi) return null;
    const { data, error } = await storageApi
      .from(AVATAR_BUCKET)
      .createSignedUrl(avatarObjectPath(userId), 60 * 60 * 24);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}
interface ProfileRow {
  id: string;
  full_name?: string;
  name?: string;
  email: string;
  role: "karyawan" | "direktur";
  jabatan?: string | null;
  department?: string | null;
  bank_name?: string | null;
  bank_account_number?: string | null;
  bank_account_holder?: string | null;
  password_hash?: string | null;
  password?: string | null;
}

export async function verifyAndUpgradePassword(
  plainPassword: string,
  profile: ProfileRow
): Promise<{ valid: boolean; effectiveHash: string }> {
  const storedHash = (profile.password_hash || profile.password || "").trim();
  if (!storedHash) return { valid: false, effectiveHash: "" };

  const isBcryptHash = /^\$2[aby]\$\d{2}\$/.test(storedHash);
  if (isBcryptHash) {
    const valid = await bcrypt.compare(plainPassword, storedHash);
    return { valid, effectiveHash: storedHash };
  }

  if (plainPassword === storedHash) {
    const upgradedHash = await bcrypt.hash(plainPassword, 12);
    if ("password_hash" in profile) {
      await supabase
        .from("profiles")
        .update({ password_hash: upgradedHash })
        .eq("id", profile.id);
    }
    return { valid: true, effectiveHash: upgradedHash };
  }

  return { valid: false, effectiveHash: storedHash };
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
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login berhasil
 *       401:
 *         description: Email atau password tidak sesuai
 *       429:
 *         description: Terlalu banyak percobaan login
 */
router.post("/login", loginRateLimiter, async (req: Request, res: Response) => {
  const rawEmail = typeof req.body?.email === "string" ? req.body.email : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const email = rawEmail.trim().toLowerCase();

  if (!email || !password) {
    res.status(400).json({ message: "Email dan password wajib diisi." });
    return;
  }

  const jwtSecret = (process.env.JWT_SECRET || "").trim();
  if (!jwtSecret) {
    res.status(503).json({ message: "Konfigurasi keamanan server belum lengkap." });
    return;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, jabatan, password_hash")
    .eq("email", email)
    .maybeSingle<ProfileRow>();

  if (error) {
    res.status(503).json({
      message: "Koneksi ke layanan database sedang terganggu. Silakan coba sesaat lagi.",
    });
    return;
  }

  if (!profile) {
    recordFailedLoginAttempt(req, email);
    res.status(401).json({ message: "Email atau password tidak sesuai." });
    return;
  }

  const { valid: isPasswordValid, effectiveHash } = await verifyAndUpgradePassword(
    password,
    profile
  );
  if (!isPasswordValid) {
    recordFailedLoginAttempt(req, email);
    res.status(401).json({ message: "Email atau password tidak sesuai." });
    return;
  }

  resetLoginAccountRateLimit(req, email);

  const fullName = profile.full_name || profile.name || profile.email;

  const token = jwt.sign(
    {
      id: profile.id,
      sub: profile.id,
      email: profile.email,
      role: profile.role,
      full_name: fullName,
      pwd_fp: computePasswordFingerprint(effectiveHash, jwtSecret),
    },
    jwtSecret,
    { algorithm: "HS256", expiresIn: "24h" }
  );

  const avatarUrl = await getAvatarSignedUrl(profile.id);

  res.json({
    token,
    user: {
      id: profile.id,
      full_name: fullName,
      email: profile.email,
      role: profile.role,
      jabatan: profile.jabatan ?? profile.department ?? null,
      avatar_url: avatarUrl,
    },
  });
});

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     tags:
 *       - Authentication
 *     summary: Ambil profil lengkap pengguna dari sesi JWT aktif
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Profil pengguna aktif
 */
/**
 * @openapi
 * /api/auth/avatars:
 *   get:
 *     tags:
 *       - Authentication
 *     summary: Ambil peta Signed URL foto profil seluruh akun aktif untuk sinkronisasi avatar lintas halaman
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Peta URL foto profil berdasarkan user ID dan nama lengkap
 */
router.get("/avatars", authenticateToken, async (_req: AuthRequest, res: Response) => {
  try {
    const storageApi = (supabase as unknown as {
      storage?: {
        from: (bucket: string) => {
          list: (
            path: string,
            options?: { limit?: number }
          ) => Promise<{ data: Array<{ name: string }> | null; error: unknown }>;
          createSignedUrls: (
            paths: string[],
            expiresIn: number
          ) => Promise<{
            data: Array<{ path: string | null; signedUrl: string; error?: string | null }> | null;
            error: unknown;
          }>;
        };
      };
    }).storage;

    if (!storageApi) {
      res.json({ data: {}, by_name: {} });
      return;
    }

    const { data: files, error: listError } = await storageApi
      .from(AVATAR_BUCKET)
      .list("avatars", { limit: 200 });

    if (listError || !files || files.length === 0) {
      res.json({ data: {}, by_name: {} });
      return;
    }

    const avatarEntries = files
      .filter((f) => typeof f.name === "string" && f.name.endsWith(".jpg"))
      .map((f) => ({
        userId: f.name.replace(/\.jpg$/i, ""),
        path: `avatars/${f.name}`,
      }));

    if (avatarEntries.length === 0) {
      res.json({ data: {}, by_name: {} });
      return;
    }

    const { data: signedList, error: signError } = await storageApi
      .from(AVATAR_BUCKET)
      .createSignedUrls(
        avatarEntries.map((e) => e.path),
        60 * 60 * 24
      );

    if (signError || !signedList) {
      res.json({ data: {}, by_name: {} });
      return;
    }

    const byId: Record<string, string> = {};
    signedList.forEach((item, idx) => {
      const uid = avatarEntries[idx]?.userId;
      if (uid && item?.signedUrl) {
        byId[uid] = item.signedUrl;
      }
    });

    const userIds = Object.keys(byId);
    const byName: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", userIds);

      for (const prof of profiles || []) {
        if (prof.id && prof.full_name && byId[prof.id]) {
          byName[String(prof.full_name).trim().toLowerCase()] = byId[prof.id];
        }
      }
    }

    res.json({ data: byId, by_name: byName });
  } catch {
    res.json({ data: {}, by_name: {} });
  }
});
router.get("/me", authenticateToken, async (req: AuthRequest, res: Response) => {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, jabatan, bank_name, bank_account_number, bank_account_holder, availability_status, status_start_time, status_end_time, status_days, status_note, status_updated_at")
    .eq("id", req.user!.id)
    .maybeSingle();

  if (error || !profile) {
    res.json({
      user: {
        id: req.user!.id,
        email: req.user!.email,
        full_name: req.user!.full_name || req.user!.email,
        role: req.user!.role,
        jabatan: null,
        bank_name: null,
        bank_account_number: null,
        bank_account_holder: null,
      },
    });
    return;
  }

  const avatarUrl = await getAvatarSignedUrl(profile.id);
  res.json({ user: { ...profile, avatar_url: avatarUrl } });
});

/**
 * @openapi
 * /api/auth/profile:
 *   patch:
 *     tags:
 *       - Authentication
 *     summary: Perbarui data rekening pencairan klaim atau kata sandi pengguna
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               bank_name:
 *                 type: string
 *               bank_account_number:
 *                 type: string
 *               bank_account_holder:
 *                 type: string
 *               new_password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Profil berhasil diperbarui
 */
router.patch("/profile", authenticateToken, async (req: AuthRequest, res: Response) => {
  const bankName = typeof req.body?.bank_name === "string" ? req.body.bank_name.trim() : undefined;
  const bankAccountNumber =
    typeof req.body?.bank_account_number === "string"
      ? req.body.bank_account_number.trim()
      : undefined;
  const bankAccountHolder =
    typeof req.body?.bank_account_holder === "string"
      ? req.body.bank_account_holder.trim()
      : undefined;
  const currentPassword =
    typeof req.body?.current_password === "string" ? req.body.current_password : "";
  const newPassword =
    typeof req.body?.new_password === "string" ? req.body.new_password.trim() : "";

  const availabilityStatus =
    typeof req.body?.availability_status === "string"
      ? req.body.availability_status.trim().toLowerCase()
      : undefined;
  const statusStartTime =
    typeof req.body?.status_start_time === "string" ? req.body.status_start_time.trim() : undefined;
  const statusEndTime =
    typeof req.body?.status_end_time === "string" ? req.body.status_end_time.trim() : undefined;
  const statusDaysRaw = req.body?.status_days;
  const statusNote =
    typeof req.body?.status_note === "string" ? req.body.status_note.trim() : undefined;

  if (bankAccountNumber && !/^[0-9\s-]{5,30}$/.test(bankAccountNumber)) {
    res.status(400).json({ message: "Nomor rekening harus berupa angka sepanjang 5 sampai 30 digit." });
    return;
  }

  if (newPassword) {
    if (!currentPassword) {
      res.status(400).json({ message: "Kata sandi saat ini wajib diisi untuk mengubah kata sandi." });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ message: "Kata sandi baru minimal 8 karakter." });
      return;
    }
  }

  const updates: Record<string, string | number | null> = {};
  if (bankName !== undefined) updates.bank_name = bankName || null;
  if (bankAccountNumber !== undefined) updates.bank_account_number = bankAccountNumber || null;
  if (bankAccountHolder !== undefined) updates.bank_account_holder = bankAccountHolder || null;

  if (availabilityStatus !== undefined) {
    const allowedStatuses = ["bekerja", "beristirahat", "libur", "sakit", "izin"];
    if (!allowedStatuses.includes(availabilityStatus)) {
      res.status(400).json({ message: "Status aktivitas tidak valid." });
      return;
    }

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (availabilityStatus === "bekerja" || availabilityStatus === "beristirahat") {
      if (!statusStartTime || !statusEndTime || !timeRegex.test(statusStartTime) || !timeRegex.test(statusEndTime)) {
        res.status(400).json({
          message: `Status ${availabilityStatus} wajib mengisi jam mulai dan jam selesai (format HH:MM).`,
        });
        return;
      }
      updates.availability_status = availabilityStatus;
      updates.status_start_time = statusStartTime;
      updates.status_end_time = statusEndTime;
      updates.status_days = null;
    } else {
      const parsedDays = Number(statusDaysRaw);
      if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 30) {
        res.status(400).json({
          message: `Status ${availabilityStatus} wajib mengisi jumlah hari antara 1 sampai 30 hari.`,
        });
        return;
      }
      updates.availability_status = availabilityStatus;
      updates.status_start_time = null;
      updates.status_end_time = null;
      updates.status_days = parsedDays;
    }

    updates.status_note = statusNote || null;
    updates.status_updated_at = new Date().toISOString();
  }

  let rotatedPasswordHash: string | null = null;
  if (newPassword) {
    const { data: currentProfile, error: currentErr } = await supabase
      .from("profiles")
      .select("id, email, role, full_name, password_hash")
      .eq("id", req.user!.id)
      .maybeSingle<ProfileRow>();

    if (currentErr || !currentProfile) {
      res.status(503).json({ message: "Gagal memverifikasi kata sandi saat ini. Silakan coba sesaat lagi." });
      return;
    }

    const { valid } = await verifyAndUpgradePassword(currentPassword, currentProfile);
    if (!valid) {
      res.status(401).json({ message: "Kata sandi saat ini tidak sesuai." });
      return;
    }

    rotatedPasswordHash = await bcrypt.hash(newPassword, 12);
    updates.password_hash = rotatedPasswordHash;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ message: "Tidak ada perubahan data yang dikirim." });
    return;
  }

  const { data: updated, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", req.user!.id)
    .select("id, email, full_name, role, jabatan, bank_name, bank_account_number, bank_account_holder, availability_status, status_start_time, status_end_time, status_days, status_note, status_updated_at")
    .single();

  if (error || !updated) {
    res.status(500).json({ message: "Gagal memperbarui profil. Silakan coba sesaat lagi." });
    return;
  }

  let rotatedToken: string | undefined;
  if (rotatedPasswordHash) {
    const jwtSecret = (process.env.JWT_SECRET || "").trim();
    if (jwtSecret) {
      rotatedToken = jwt.sign(
        {
          id: updated.id,
          sub: updated.id,
          email: updated.email,
          role: updated.role,
          full_name: updated.full_name || updated.email,
          pwd_fp: computePasswordFingerprint(rotatedPasswordHash, jwtSecret),
        },
        jwtSecret,
        { algorithm: "HS256", expiresIn: "24h" }
      );
    }
  }

  res.json({
    message:
      availabilityStatus !== undefined
        ? "Status aktivitas berhasil diperbarui."
        : newPassword
          ? "Profil rekening dan kata sandi berhasil diperbarui."
          : "Data rekening pencairan berhasil disimpan.",
    ...(rotatedToken ? { token: rotatedToken } : {}),
    user: { ...updated, avatar_url: await getAvatarSignedUrl(updated.id) },
  });
});

/**
 * @openapi
 * /api/auth/avatar:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Unggah foto profil hasil crop (JPG/PNG/WEBP maks 1 MB) ke Supabase Storage
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - base64_data
 *             properties:
 *               base64_data:
 *                 type: string
 *     responses:
 *       200:
 *         description: Foto profil berhasil diperbarui dan disinkronkan lintas perangkat
 *       400:
 *         description: Format atau ukuran berkas tidak valid
 *   delete:
 *     tags:
 *       - Authentication
 *     summary: Hapus foto profil custom dan kembalikan ke avatar maskot bawaan
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Foto profil dikembalikan ke avatar maskot
 */
router.post(
  "/avatar",
  (req, res, next) =>
    (req as AuthRequest).user ? next() : authenticateToken(req as AuthRequest, res, next),
  async (req: AuthRequest, res: Response) => {
  const rawBase64 = typeof req.body?.base64_data === "string" ? req.body.base64_data.trim() : "";
  if (!rawBase64) {
    res.status(400).json({ message: "Data foto profil wajib dikirim." });
    return;
  }

  const stripped = rawBase64.replace(/^data:[^;]+;base64,/, "");
  const buffer = Buffer.from(stripped, "base64");
  if (buffer.length === 0 || buffer.length > MAX_AVATAR_BYTES) {
    res.status(400).json({ message: "Ukuran foto profil setelah crop maksimal 1 MB." });
    return;
  }

  const detectedMime = detectFileSignature(buffer);
  if (!detectedMime || !ALLOWED_AVATAR_MIMES.has(detectedMime)) {
    res.status(400).json({ message: "Format foto profil harus JPG, PNG, atau WEBP yang valid." });
    return;
  }

  const objectPath = avatarObjectPath(req.user!.id);
  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, buffer, {
      contentType: detectedMime,
      upsert: true,
    });

  if (uploadError) {
    res.status(500).json({ message: "Gagal mengunggah foto profil. Silakan coba sesaat lagi." });
    return;
  }

  const avatarUrl = await getAvatarSignedUrl(req.user!.id);
  res.json({
    message: "Foto profil berhasil diperbarui dan disinkronkan ke akun Anda.",
    avatar_url: avatarUrl,
  });
});

router.delete("/avatar", authenticateToken, async (req: AuthRequest, res: Response) => {
  const objectPath = avatarObjectPath(req.user!.id);
  const { error: removeError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .remove([objectPath]);

  if (removeError) {
    res.status(500).json({ message: "Gagal menghapus foto profil. Silakan coba sesaat lagi." });
    return;
  }

  res.json({
    message: "Foto profil dikembalikan ke avatar maskot.",
    avatar_url: null,
  });
});

export default router;