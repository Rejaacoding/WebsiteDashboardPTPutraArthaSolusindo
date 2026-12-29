import { Router } from "express";
import {
  authenticateToken,
  authorizeRole,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  confirmClaimTransfer,
  createClaim,
  listClaims,
  reviewClaim,
  respondClaimConfirmation,
  reviseRejectedClaim,
  validateClaimPayload,
  validateTransferPayload,
} from "../services/claim.service";

const router = Router();

/**
 * @openapi
 * /api/claims:
 *   get:
 *     summary: Ambil daftar klaim biaya multi-item beserta rincian item
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         required: false
 *         schema:
 *           type: string
 *           enum: [pending, approved, rejected, claimed]
 *     responses:
 *       200:
 *         description: Daftar klaim biaya
 */
router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : undefined;
  try {
    const claims = await listClaims(req.user!.id, req.user!.role, statusFilter);
    res.json({ data: claims });
  } catch (err) {
    console.error("[claims] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

/**
 * @openapi
 * /api/claims:
 *   post:
 *     summary: Ajukan klaim biaya multi-item dengan nomor otomatis KLM-YYYY-XXXX
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               schedule_id:
 *                 type: string
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [category, expense_date, amount, description]
 *                   properties:
 *                     category:
 *                       type: string
 *                     expense_date:
 *                       type: string
 *                     amount:
 *                       type: number
 *                     description:
 *                       type: string
 *                     receipt_path:
 *                       type: string
 *     responses:
 *       201:
 *         description: Klaim biaya berhasil dibuat
 */
router.post(
  "/",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateClaimPayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await createClaim(req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.status(201).json({
        message: "Pengajuan klaim biaya berhasil dikirim ke Direktur.",
        data: result.data,
        updated_claims: "updated_claims" in result ? result.updated_claims : undefined,
      });
    } catch (err) {
      console.error("[claims] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}:
 *   put:
 *     summary: Revisi dan kirim ulang klaim biaya yang berstatus ditolak
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Revisi klaim berhasil dikirim ulang
 */
router.put(
  "/:id",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateClaimPayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await reviseRejectedClaim(String(req.params.id), req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Revisi klaim berhasil dikirim ulang.", data: result.data });
    } catch (err) {
      console.error("[claims] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}/review:
 *   patch:
 *     summary: Direktur meninjau klaim per item (checkbox) atau menolak dengan catatan
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [decision]
 *             properties:
 *               decision:
 *                 type: string
 *                 enum: [approved, rejected]
 *               approved_item_ids:
 *                 type: array
 *                 items:
 *                   type: string
 *               director_note:
 *                 type: string
 *               rejection_note:
 *                 type: string
 *     responses:
 *       200:
 *         description: Hasil tinjauan klaim tersimpan
 */
router.patch(
  "/:id/review",
  authenticateToken,
  authorizeRole("direktur"),
  async (req: AuthRequest, res) => {
    const decision = req.body?.decision;
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ message: "Keputusan peninjauan harus approved atau rejected." });
      return;
    }

    try {
      const result = await reviewClaim(String(req.params.id), req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({
        message:
          decision === "approved"
            ? "Klaim disetujui sesuai item tercentang."
            : "Klaim ditolak dan dikembalikan untuk revisi.",
        data: result.data,
        updated_claims: "updated_claims" in result ? result.updated_claims : undefined,
      });
    } catch (err) {
      console.error("[claims] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}/transfer:
 *   patch:
 *     summary: Direktur mengonfirmasi transfer dana dan mengunggah bukti transfer (mengunci status ke claimed)
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [transfer_at, transfer_proof_path]
 *             properties:
 *               transfer_at:
 *                 type: string
 *               transfer_proof_path:
 *                 type: string
 *     responses:
 *       200:
 *         description: Status klaim terkunci sebagai claimed
 */
router.patch(
  "/:id/transfer",
  authenticateToken,
  authorizeRole("direktur"),
  async (req, res) => {
    const validationError = validateTransferPayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await confirmClaimTransfer(String(req.params.id), req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({
        message: "Transfer berhasil dikonfirmasi. Status klaim kini claimed (final).",
        data: result.data,
        updated_claims: "updated_claims" in result ? result.updated_claims : undefined,
      });
    } catch (err) {
      console.error("[claims] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}/confirm:
 *   patch:
 *     summary: Rekan tim mengonfirmasi (Sesuai) atau menyanggah (Sanggah) rincian klaim bersama
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [decision]
 *             properties:
 *               decision:
 *                 type: string
 *                 enum: [confirmed, disputed]
 *               dispute_reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Tanggapan rekan tim berhasil disimpan
 */
router.patch("/:id/confirm", authenticateToken, async (req: AuthRequest, res) => {
  const decision = req.body?.decision;
  if (decision !== "confirmed" && decision !== "disputed") {
    res.status(400).json({ message: "Pilihan konfirmasi harus 'confirmed' atau 'disputed'." });
    return;
  }
  try {
    const result = await respondClaimConfirmation(
      String(req.params.id),
      req.user!.id,
      decision,
      req.body?.dispute_reason
    );
    if ("error" in result) {
      res.status(result.code || 400).json({ message: result.error });
      return;
    }
    res.json({
      message:
        decision === "confirmed"
          ? "Konfirmasi Sesuai berhasil dicatat."
          : "Sanggahan berhasil dicatat dan akan ditandai untuk Direktur.",
      data: result.data,
    });
  } catch (err) {
    console.error("[claims] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

export default router;