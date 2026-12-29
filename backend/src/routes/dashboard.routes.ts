import { Router } from "express";
import { supabase } from "../config/supabase";
import { authenticateToken, authorizeRole } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @openapi
 * /api/dashboard/summary:
 *   get:
 *     summary: Ambil ringkasan antrean operasional, statistik teknisi, dan rekap klaim untuk Direktur
 *     tags: [Dashboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Data ringkasan eksekutif
 */
router.get(
  "/summary",
  authenticateToken,
  authorizeRole("direktur"),
  async (_req, res) => {
    try {
      const [schedulesRes, reportsRes, claimsRes] = await Promise.all([
        supabase
          .from("work_schedules")
          .select("id, status, is_deleted, created_by, creator:profiles!work_schedules_created_by_fkey(full_name)")
          .or("is_deleted.is.null,is_deleted.eq.false"),
        supabase.from("work_reports").select("id, status"),
        supabase.from("claims").select("id, status, total_submitted, total_approved"),
      ]);

      if (schedulesRes.error) throw new Error(schedulesRes.error.message);
      if (reportsRes.error) throw new Error(reportsRes.error.message);
      if (claimsRes.error) throw new Error(claimsRes.error.message);

      const schedules = (schedulesRes.data || []).filter((s) => s.is_deleted !== true);
      const reports = reportsRes.data || [];
      const claims = claimsRes.data || [];

      const technicianStats = new Map<string, { name: string; completed: number; active: number }>();
      for (const item of schedules) {
        const creatorObj = Array.isArray(item.creator) ? item.creator[0] : item.creator;
        const name = creatorObj?.full_name || "Teknisi";
        const current = technicianStats.get(item.created_by) || { name, completed: 0, active: 0 };
        if (item.status === "completed") current.completed += 1;
        if (item.status === "approved" || item.status === "pending") current.active += 1;
        technicianStats.set(item.created_by, current);
      }

      const claimTotals = claims.reduce(
        (acc, c) => {
          if (c.status === "pending") acc.pendingAmount += Number(c.total_submitted) || 0;
          if (c.status === "approved") acc.approvedUnpaidAmount += Number(c.total_approved) || 0;
          if (c.status === "claimed") acc.paidAmount += Number(c.total_approved) || 0;
          return acc;
        },
        { pendingAmount: 0, approvedUnpaidAmount: 0, paidAmount: 0 }
      );

      res.json({
        queues: {
          pending_schedules: schedules.filter((s) => s.status === "pending").length,
          unreviewed_reports: reports.filter((r) => r.status === "submitted").length,
          pending_claims: claims.filter((c) => c.status === "pending").length,
          approved_unpaid_claims: claims.filter((c) => c.status === "approved").length,
        },
        totals: {
          completed_schedules: schedules.filter((s) => s.status === "completed").length,
          active_schedules: schedules.filter((s) => s.status === "approved").length,
          ...claimTotals,
        },
        technicians: Array.from(technicianStats.values()),
      });
    } catch (err) {
      console.error("[dashboard/summary] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

export default router;