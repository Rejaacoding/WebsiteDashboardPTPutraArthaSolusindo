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

router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  try {
    const reports = await listReports(req.user!.id, req.user!.role);
    res.json({ data: reports });
  } catch (err) {
    res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
  }
});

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
        res.status(result.code || 400).json({ message: result.error });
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
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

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