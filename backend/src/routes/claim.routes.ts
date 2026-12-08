import { Router } from "express";
import {
  authenticateToken,
  authorizeRole,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  createClaim,
  listClaims,
  markClaimPaid,
  reviewClaim,
  validateClaimPayload,
} from "../services/claim.service";

const router = Router();

/**
 * @openapi
 * /api/claims:
 *   get:
 *     summary: Ambil daftar klaim pengeluaran (Karyawan melihat miliknya, Direktur melihat semua)
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         required: false
 *         schema:
 *           type: string
 *           enum: [pending, approved, rejected, paid]
 *     responses:
 *       200:
 *         description: Daftar klaim pengeluaran
 */
router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : undefined;
  try {
    const claims = await listClaims(req.user!.id, req.user!.role, statusFilter);
    res.json({ data: claims });
  } catch (err) {
    res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
  }
});

/**
 * @openapi
 * /api/claims:
 *   post:
 *     summary: Ajukan klaim pengeluaran operasional baru (W6)
 *     tags: [Expense Claims]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [expense_date, category, description, amount]
 *             properties:
 *               schedule_id:
 *                 type: string
 *               expense_date:
 *                 type: string
 *                 example: 2026-12-10
 *               category:
 *                 type: string
 *                 example: Transportasi
 *               description:
 *                 type: string
 *                 example: BBM perjalanan survei lokasi klien Surabaya
 *               amount:
 *                 type: number
 *                 example: 150000
 *               receipt_url:
 *                 type: string
 *     responses:
 *       201:
 *         description: Pengajuan klaim berhasil dikirim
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
        message: "Pengajuan klaim pengeluaran berhasil dikirim ke Direktur.",
        data: result.data,
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}/approve:
 *   patch:
 *     summary: Direktur menyetujui pengajuan klaim pengeluaran (W10)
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
 *         description: Klaim disetujui
 */
router.patch(
  "/:id/approve",
  authenticateToken,
  authorizeRole("direktur"),
  async (req: AuthRequest, res) => {
    try {
      const result = await reviewClaim(String(req.params.id), req.user!.id, "approved");
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Pengajuan klaim disetujui.", data: result.data });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}/reject:
 *   patch:
 *     summary: Direktur menolak pengajuan klaim dengan alasan wajib (W10)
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
 *             required: [rejection_note]
 *             properties:
 *               rejection_note:
 *                 type: string
 *     responses:
 *       200:
 *         description: Klaim ditolak
 */
router.patch(
  "/:id/reject",
  authenticateToken,
  authorizeRole("direktur"),
  async (req: AuthRequest, res) => {
    try {
      const result = await reviewClaim(
        String(req.params.id),
        req.user!.id,
        "rejected",
        req.body?.rejection_note
      );
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Pengajuan klaim ditolak.", data: result.data });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

/**
 * @openapi
 * /api/claims/{id}/mark-paid:
 *   patch:
 *     summary: Direktur menandai klaim yang disetujui telah ditransfer ke rekening karyawan (W10)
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
 *         description: Klaim ditandai sudah dibayar
 */
router.patch(
  "/:id/mark-paid",
  authenticateToken,
  authorizeRole("direktur"),
  async (req, res) => {
    try {
      const result = await markClaimPaid(String(req.params.id));
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Klaim ditandai sudah dicairkan.", data: result.data });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

export default router;