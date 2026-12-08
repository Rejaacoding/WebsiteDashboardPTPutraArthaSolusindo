import { Router } from "express";
import {
  authenticateToken,
  authorizeRole,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  createLeaveRequest,
  listLeaves,
  reviewLeaveRequest,
  validateLeavePayload,
} from "../services/leave.service";

const router = Router();

/**
 * @openapi
 * /api/leaves:
 *   get:
 *     summary: Ambil daftar pengajuan cuti (Karyawan melihat miliknya, Direktur melihat semua)
 *     tags: [Leave Requests]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         required: false
 *         schema:
 *           type: string
 *           enum: [pending, approved, rejected]
 *     responses:
 *       200:
 *         description: Daftar pengajuan cuti
 */
router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : undefined;
  try {
    const leaves = await listLeaves(req.user!.id, req.user!.role, statusFilter);
    res.json({ data: leaves });
  } catch (err) {
    res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
  }
});

/**
 * @openapi
 * /api/leaves:
 *   post:
 *     summary: Ajukan cuti atau izin baru dengan pengecekan bentrok jadwal kerja (W3)
 *     tags: [Leave Requests]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [leave_type, start_date, end_date, reason]
 *             properties:
 *               leave_type:
 *                 type: string
 *                 example: Cuti Tahunan
 *               start_date:
 *                 type: string
 *                 example: 2026-12-22
 *               end_date:
 *                 type: string
 *                 example: 2026-12-23
 *               reason:
 *                 type: string
 *                 example: Keperluan keluarga di luar kota
 *     responses:
 *       201:
 *         description: Pengajuan cuti berhasil dikirim
 *       409:
 *         description: Bentrok dengan jadwal kerja atau pengajuan cuti lain
 */
router.post(
  "/",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateLeavePayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await createLeaveRequest(req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.status(201).json({
        message: "Pengajuan cuti berhasil dikirim ke Direktur.",
        data: result.data,
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

/**
 * @openapi
 * /api/leaves/{id}/approve:
 *   patch:
 *     summary: Direktur menyetujui pengajuan cuti karyawan
 *     tags: [Leave Requests]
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
 *         description: Pengajuan cuti disetujui
 */
router.patch(
  "/:id/approve",
  authenticateToken,
  authorizeRole("direktur"),
  async (req: AuthRequest, res) => {
    try {
      const result = await reviewLeaveRequest(String(req.params.id), req.user!.id, "approved");
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Pengajuan cuti disetujui.", data: result.data });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

/**
 * @openapi
 * /api/leaves/{id}/reject:
 *   patch:
 *     summary: Direktur menolak pengajuan cuti dengan alasan wajib
 *     tags: [Leave Requests]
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
 *         description: Pengajuan cuti ditolak
 */
router.patch(
  "/:id/reject",
  authenticateToken,
  authorizeRole("direktur"),
  async (req: AuthRequest, res) => {
    try {
      const result = await reviewLeaveRequest(
        String(req.params.id),
        req.user!.id,
        "rejected",
        req.body?.rejection_note
      );
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Pengajuan cuti ditolak.", data: result.data });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

export default router;