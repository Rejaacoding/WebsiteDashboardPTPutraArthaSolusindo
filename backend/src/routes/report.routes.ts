import { Router } from "express";
import {
  authenticateToken,
  authorizeRole,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  createWorkReport,
  listReports,
  markReportReviewed,
  validateReportPayload,
} from "../services/report.service";

const router = Router();

/**
 * @openapi
 * /api/reports:
 *   get:
 *     summary: Ambil daftar laporan kerja (Karyawan melihat miliknya, Direktur melihat semua)
 *     tags: [Work Reports]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Daftar laporan kerja
 */
router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  try {
    const reports = await listReports(req.user!.id, req.user!.role);
    res.json({ data: reports });
  } catch (err) {
    res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
  }
});

/**
 * @openapi
 * /api/reports:
 *   post:
 *     summary: Kirim laporan realisasi pekerjaan lapangan (W4 / W5)
 *     tags: [Work Reports]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [schedule_id, summary, actual_start, actual_end]
 *             properties:
 *               schedule_id:
 *                 type: string
 *               summary:
 *                 type: string
 *               technical_notes:
 *                 type: string
 *               issues_found:
 *                 type: string
 *               evidence_url:
 *                 type: string
 *               actual_start:
 *                 type: string
 *               actual_end:
 *                 type: string
 *               actual_change_reason:
 *                 type: string
 *     responses:
 *       201:
 *         description: Laporan kerja tersimpan dan jadwal ditandai selesai
 */
router.post(
  "/",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateReportPayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await createWorkReport(req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.status(201).json({
        message: "Laporan kerja berhasil dikirim dan jadwal ditandai selesai.",
        data: result.data,
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

/**
 * @openapi
 * /api/reports/{id}/review:
 *   patch:
 *     summary: Direktur menandai laporan kerja sudah ditinjau (W9)
 *     tags: [Work Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               director_note:
 *                 type: string
 *     responses:
 *       200:
 *         description: Laporan kerja ditandai sudah ditinjau
 */
router.patch(
  "/:id/review",
  authenticateToken,
  authorizeRole("direktur"),
  async (req, res) => {
    try {
      const result = await markReportReviewed(
        String(req.params.id),
        req.body?.director_note
      );
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Laporan kerja telah ditinjau.", data: result.data });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

export default router;