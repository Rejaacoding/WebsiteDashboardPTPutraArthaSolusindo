import { Router } from "express";
import { supabase } from "../config/supabase";
import { authenticateToken, authorizeRole } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @openapi
 * /api/dashboard/summary:
 *   get:
 *     summary: Ringkasan statistik operasional, antrean persetujuan, dan rekap klaim untuk Direktur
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
      const [schedulesRes, reportsRes, claimsRes, leavesRes] = await Promise.all([
        supabase
          .from("work_schedules")
          .select("id, status, created_by, creator:profiles!work_schedules_created_by_fkey(full_name)"),
        supabase.from("work_reports").select("id, status"),
        supabase.from("expense_claims").select("id, status, amount, category"),
        supabase.from("leave_requests").select("id, status"),
      ]);

      if (schedulesRes.error) throw new Error(schedulesRes.error.message);
      if (reportsRes.error) throw new Error(reportsRes.error.message);
      if (claimsRes.error) throw new Error(claimsRes.error.message);
      if (leavesRes.error) throw new Error(leavesRes.error.message);

      const schedules = schedulesRes.data || [];
      const reports = reportsRes.data || [];
      const claims = claimsRes.data || [];
      const leaves = leavesRes.data || [];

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
          const val = Number(c.amount) || 0;
          if (c.status === "pending") acc.pendingAmount += val;
          if (c.status === "approved") acc.approvedUnpaidAmount += val;
          if (c.status === "paid") acc.paidAmount += val;
          return acc;
        },
        { pendingAmount: 0, approvedUnpaidAmount: 0, paidAmount: 0 }
      );

      res.json({
        queues: {
          pending_schedules: schedules.filter((s) => s.status === "pending").length,
          unreviewed_reports: reports.filter((r) => r.status === "submitted").length,
          pending_claims: claims.filter((c) => c.status === "pending").length,
          pending_leaves: leaves.filter((l) => l.status === "pending").length,
        },
        totals: {
          completed_schedules: schedules.filter((s) => s.status === "completed").length,
          active_schedules: schedules.filter((s) => s.status === "approved").length,
          ...claimTotals,
        },
        technicians: Array.from(technicianStats.values()),
      });
    } catch (err) {
      res.status(500).json({ message: err instanceof Error ? err.message : "Server error" });
    }
  }
);

export default router;