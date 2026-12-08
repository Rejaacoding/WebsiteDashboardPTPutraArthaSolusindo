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
  reviseRejectedClaim,
  validateClaimPayload,
  validateTransferPayload,
} from "../services/claim.service";

const router = Router();

router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : undefined;
  try {
    const claims = await listClaims(req.user!.id, req.user!.role, statusFilter);
    res.json({ data: claims });
  } catch (err) {
    res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
  }
});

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
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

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
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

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
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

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
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

export default router;