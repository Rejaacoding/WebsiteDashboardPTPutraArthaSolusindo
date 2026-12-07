import { Router } from "express";
import { loginUser, getUserProfile } from "../services/auth.service";
import { authenticateToken, type AuthRequest } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Login pengguna (Karyawan atau Direktur)
 *     tags: [Auth]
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
 *                 example: adit@pas.local
 *               password:
 *                 type: string
 *                 example: demo123
 *     responses:
 *       200:
 *         description: Login berhasil dan mengembalikan token JWT serta profil pengguna
 *       400:
 *         description: Email atau password kosong
 *       401:
 *         description: Email atau password salah
 */
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ message: "Email dan password wajib diisi." });
    return;
  }

  try {
    const result = await loginUser(email, password);
    if (!result) {
      res.status(401).json({ message: "Email atau password tidak sesuai." });
      return;
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({
      message: "Terjadi kesalahan pada server saat proses login.",
      detail: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     summary: Ambil profil pengguna yang sedang login
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Data profil lengkap pengguna aktif
 *       401:
 *         description: Token tidak ditemukan
 *       403:
 *         description: Token tidak valid
 */
router.get("/me", authenticateToken, async (req: AuthRequest, res) => {
  if (!req.user) {
    res.status(401).json({ message: "Sesi tidak valid." });
    return;
  }

  const profile = await getUserProfile(req.user.id);
  if (!profile) {
    res.status(404).json({ message: "Profil pengguna tidak ditemukan." });
    return;
  }

  res.json({ user: profile });
});

export default router;
