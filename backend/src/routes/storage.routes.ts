import crypto from "node:crypto";
import { Router } from "express";
import { authenticateToken, type AuthRequest } from "../middlewares/auth.middleware";
import {
  getAuthorizedSignedUrl,
  uploadPrivateFile,
} from "../services/storage.service";

const router = Router();

/**
 * @openapi
 * /api/storage/upload:
 *   post:
 *     summary: Unggah berkas privat (foto Work Report, struk klaim, atau bukti transfer)
 *     tags: [Storage]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Berkas tersimpan di bucket privat
 */
router.post(
  "/upload",
  (req, res, next) =>
    (req as AuthRequest).user ? next() : authenticateToken(req as AuthRequest, res, next),
  async (req: AuthRequest, res) => {
  try {
    const result = await uploadPrivateFile({
      userId: req.user!.id,
      role: req.user!.role,
      bucket: req.body?.bucket,
      folder: req.body?.folder,
      filename: req.body?.filename,
      mime_type: req.body?.mime_type,
      base64_data: req.body?.base64_data,
    });

    if (result.error) {
      res.status(result.code || 400).json({ message: result.error });
      return;
    }

    let sha256: string | null = null;
    if (typeof req.body?.base64_data === "string" && req.body.base64_data.trim().length > 0) {
      const cleanB64 = req.body.base64_data.replace(/^data:[^;]+;base64,/, "").trim();
      sha256 = crypto.createHash("sha256").update(Buffer.from(cleanB64, "base64")).digest("hex");
    }
    res.status(201).json({
      message: "Berkas berhasil diunggah.",
      data: { ...result.data, sha256 },
    });
  } catch (err) {
    console.error("[storage] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

/**
 * @openapi
 * /api/storage/signed-url:
 *   get:
 *     summary: Ambil signed URL berumur pendek (5 menit) untuk berkas privat
 *     tags: [Storage]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: bucket
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Tautan sementara berhasil dibuat
 */
router.get("/signed-url", authenticateToken, async (req: AuthRequest, res) => {
  const bucket = String(req.query.bucket || "");
  const objectPath = String(req.query.path || "");

  try {
    const result = await getAuthorizedSignedUrl(
      req.user!.id,
      req.user!.role,
      bucket,
      objectPath
    );

    if (result.error) {
      res.status(result.code || 400).json({ message: result.error });
      return;
    }

    res.json({ data: result.data });
  } catch (err) {
    console.error("[storage] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

export default router;