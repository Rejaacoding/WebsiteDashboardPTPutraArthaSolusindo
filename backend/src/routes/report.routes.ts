import { Router } from "express";
import {
  authenticateToken,
  authorizeRole,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  listReports,
  markReportReviewed,
  saveOrSubmitWorkReport,
  validateReportPayload,
} from "../services/report.service";

const router = Router();

/**
 * @openapi
 * /api/reports:
 *   get:
 *     summary: Ambil daftar Work Report (Karyawan melihat miliknya, Direktur melihat semua)
 *     tags: [Work Reports]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Daftar Work Report
 */
router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  try {
    const reports = await listReports(req.user!.id, req.user!.role);
    res.json({ data: reports });
  } catch (err) {
    console.error("[reports] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

/**
 * @openapi
 * /api/reports:
 *   post:
 *     summary: Tambah log progres Work Report (khusus PIC setelah jadwal disetujui, mendukung input berkali-kali/harian)
 *     tags: [Work Reports]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [schedule_id, summary]
 *             properties:
 *               schedule_id:
 *                 type: string
 *               summary:
 *                 type: string
 *               result_status:
 *                 type: string
 *                 enum: [tuntas, sebagian, perlu_kunjungan_ulang]
 *               technical_notes:
 *                 type: string
 *               issues_found:
 *                 type: string
 *               photo_paths:
 *                 type: array
 *                 items:
 *                   type: string
 *               document_path:
 *                 type: string
 *               actual_start:
 *                 type: string
 *               actual_end:
 *                 type: string
 *               submit_now:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Work Report tersimpan
 *       400:
 *         description: Validasi gagal atau jadwal belum ditandai selesai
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
      const result = await saveOrSubmitWorkReport(req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({
          message: result.error,
          conflict_type: "conflict_type" in result ? result.conflict_type : undefined,
          submitted_by_name: "submitted_by_name" in result ? result.submitted_by_name : undefined,
        });
        return;
      }

      res.status(201).json({
        message:
          req.body.submit_now === false
            ? "Draft Work Report berhasil disimpan."
            : "Work Report berhasil dikirim.",
        data: result.data,
      });
    } catch (err) {
      console.error("[reports] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/reports/{id}/review:
 *   patch:
 *     summary: Direktur menandai Work Report telah ditinjau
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
 *         description: Work Report ditandai sudah ditinjau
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
        res.status(result.code || 400).json({
          message: result.error,
          conflict_type: "conflict_type" in result ? result.conflict_type : undefined,
          submitted_by_name: "submitted_by_name" in result ? result.submitted_by_name : undefined,
        });
        return;
      }

      res.json({ message: "Laporan kerja telah ditinjau.", data: result.data });
    } catch (err) {
      console.error("[reports] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

export default router;