import { Router } from "express";
import {
  authenticateToken,
  authorizeRole,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import {
  checkScheduleConflict,
  completeSchedule,
  validateCompleteSchedulePayload,
  createSchedule,
  listColleagueSchedules,
  listEmployees,
  listSchedules,
  reviewSchedule,
  softDeleteSchedule,
  submitSchedule,
  updateSchedule,
  validateSchedulePayload,
} from "../services/schedule.service";

const router = Router();

/**
 * @openapi
 * /api/schedules/employees:
 *   get:
 *     summary: Ambil daftar karyawan untuk pilihan rekan kerja opsional (W2)
 *     tags: [Schedules]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Daftar karyawan aktif
 */
router.get("/employees", authenticateToken, async (_req, res) => {
  try {
    const employees = await listEmployees();
    res.json({ data: employees });
  } catch (err) {
    console.error("[schedules] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

/**
 * @openapi
 * /api/schedules/check-conflict:
 *   get:
 *     summary: Cek bentrok waktu pengajuan jadwal (W2)
 *     tags: [Schedules]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: planned_start
 *         required: true
 *         schema:
 *           type: string
 *           example: 2026-12-09T09:00:00+07:00
 *       - in: query
 *         name: planned_end
 *         required: true
 *         schema:
 *           type: string
 *           example: 2026-12-09T15:00:00+07:00
 *     responses:
 *       200:
 *         description: Hasil pemeriksaan bentrok jadwal
 */
router.get("/colleague/:employeeId", authenticateToken, async (req: AuthRequest, res) => {
  const employeeId = String(req.params.employeeId || "").trim();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(employeeId)) {
    res.status(400).json({ message: "ID karyawan tidak valid." });
    return;
  }

  try {
    const schedules = await listColleagueSchedules(employeeId);
    res.json({ data: schedules });
  } catch (err) {
    console.error("[schedules] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

router.get("/check-conflict", authenticateToken, async (req: AuthRequest, res) => {
  const plannedStart = String(req.query.planned_start || "");
  const plannedEnd = String(req.query.planned_end || "");
  const excludeId = req.query.exclude_id ? String(req.query.exclude_id) : undefined;
  const rawPartners = req.query.participant_ids ? String(req.query.participant_ids) : "";
  const participantIds = rawPartners
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!plannedStart || !plannedEnd) {
    res.status(400).json({ message: "Parameter planned_start dan planned_end wajib diisi." });
    return;
  }

  try {
    const result = await checkScheduleConflict(
      req.user!.id,
      plannedStart,
      plannedEnd,
      excludeId,
      participantIds
    );
    res.json(result);
  } catch (err) {
    console.error("[schedules] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

/**
 * @openapi
 * /api/schedules:
 *   get:
 *     summary: Ambil daftar jadwal kerja (W1 Karyawan, W8 Antrean, W11 Kalender Tim)
 *     tags: [Schedules]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         required: false
 *         schema:
 *           type: string
 *           enum: [draft, pending, approved, rejected, completed]
 *     responses:
 *       200:
 *         description: Daftar jadwal kerja sesuai hak akses peran
 */
router.get("/", authenticateToken, async (req: AuthRequest, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : undefined;
  const includeDeleted = String(req.query.include_deleted || "").toLowerCase() === "true";

  try {
    const schedules = await listSchedules(
      req.user!.id,
      req.user!.role,
      statusFilter,
      includeDeleted
    );
    res.json({ data: schedules });
  } catch (err) {
    console.error("[schedules] error:", err);
    res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
  }
});

/**
 * @openapi
 * /api/schedules:
 *   post:
 *     summary: Ajukan jadwal kerja baru sebagai draft atau langsung pending (W2)
 *     tags: [Schedules]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, client_location, category, planned_start, planned_end]
 *             properties:
 *               title:
 *                 type: string
 *                 example: Instalasi Kabel & Access Point Klien PSP
 *               client_location:
 *                 type: string
 *                 example: PT PSP Surabaya
 *               category:
 *                 type: string
 *                 example: Instalasi
 *               planned_start:
 *                 type: string
 *                 example: 2026-12-09T09:00:00+07:00
 *               planned_end:
 *                 type: string
 *                 example: 2026-12-09T15:00:00+07:00
 *               description:
 *                 type: string
 *                 example: Penarikan kabel UTP dan konfigurasi AP lantai 2
 *               submit_now:
 *                 type: boolean
 *                 example: true
 *               participant_ids:
 *                 type: array
 *                 example: []
 *                 items:
 *                   type: string
 *     responses:
 *       201:
 *         description: Jadwal kerja berhasil disimpan
 *       400:
 *         description: Input tidak valid
 */
router.post(
  "/",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateSchedulePayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const conflictCheck = await checkScheduleConflict(
        req.user!.id,
        req.body.planned_start,
        req.body.planned_end,
        undefined,
        Array.isArray(req.body.participant_ids) ? req.body.participant_ids : []
      );

      if (conflictCheck.has_conflict) {
        const firstPartner = conflictCheck.conflicts.find((c) => c.is_partner);
        const message = firstPartner
          ? `Maaf, ${firstPartner.conflict_user_name} sudah memiliki jadwal "${firstPartner.title}" pada waktu yang beririsan. Silakan hubungi ${firstPartner.conflict_user_name} atau ubah jadwal.`
          : "Jadwal kerja bentrok dengan jadwal aktif Anda yang lain. Silakan pilih waktu berbeda.";
        res.status(409).json({
          message,
          conflicts: conflictCheck.conflicts,
        });
        return;
      }

      const created = await createSchedule(req.user!.id, req.body);
      res.status(201).json({
        message: req.body.submit_now
          ? "Jadwal kerja dikirim untuk persetujuan Direktur."
          : "Jadwal kerja disimpan sebagai draft.",
        data: created,
      });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/schedules/{id}:
 *   put:
 *     summary: Ubah jadwal draft atau revisi jadwal yang ditolak (W1 / W2)
 *     tags: [Schedules]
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
 *             required: [title, client_location, category, planned_start, planned_end]
 *             properties:
 *               title:
 *                 type: string
 *               client_location:
 *                 type: string
 *               category:
 *                 type: string
 *               planned_start:
 *                 type: string
 *               planned_end:
 *                 type: string
 *               description:
 *                 type: string
 *               submit_now:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Jadwal berhasil diperbarui
 */
router.put(
  "/:id",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateSchedulePayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await updateSchedule(String(req.params.id), req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Jadwal berhasil diperbarui.", data: result.data });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/schedules/{id}/submit:
 *   patch:
 *     summary: Kirim pengajuan jadwal dari draft atau rejected menjadi pending (W1 / W2)
 *     tags: [Schedules]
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
 *         description: Jadwal berhasil dikirim ke Direktur
 */
router.patch(
  "/:id/submit",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    try {
      const result = await submitSchedule(String(req.params.id), req.user!.id);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Jadwal dikirim ke Direktur.", data: result.data });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/schedules/{id}/approve:
 *   patch:
 *     summary: Direktur menyetujui pengajuan jadwal kerja (W8)
 *     tags: [Schedules]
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
 *         description: Jadwal disetujui dan tampil di kalender
 */
router.patch(
  "/:id/approve",
  authenticateToken,
  authorizeRole("direktur"),
  async (req, res) => {
    try {
      const result = await reviewSchedule(String(req.params.id), "approved");
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Jadwal kerja disetujui.", data: result.data });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/schedules/{id}/reject:
 *   patch:
 *     summary: Direktur menolak pengajuan jadwal kerja dengan alasan wajib (W8)
 *     tags: [Schedules]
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
 *                 example: Prioritaskan kunjungan darurat ke klien lain terlebih dahulu.
 *     responses:
 *       200:
 *         description: Jadwal ditolak dan dikembalikan ke karyawan untuk revisi
 *       400:
 *         description: Alasan penolakan belum diisi
 */
router.patch(
  "/:id/reject",
  authenticateToken,
  authorizeRole("direktur"),
  async (req, res) => {
    try {
      const result = await reviewSchedule(
        String(req.params.id),
        "rejected",
        req.body?.rejection_note
      );
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Jadwal kerja ditolak.", data: result.data });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);


/**
 * @openapi
 * /api/schedules/{id}/complete:
 *   patch:
 *     summary: Karyawan menandai jadwal selesai dan mengisi jam aktual (W4)
 *     tags: [Schedules]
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
 *         description: Jadwal selesai dan akses Work Report (W5) terbuka
 */
router.patch(
  "/:id/complete",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    const validationError = validateCompleteSchedulePayload(req.body);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    try {
      const result = await completeSchedule(String(req.params.id), req.user!.id, req.body);
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({
        message: "Pekerjaan berhasil ditandai selesai dan langsung tercatat di kalender serta tampilan Direktur.",
        data: result.data,
      });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

/**
 * @openapi
 * /api/schedules/{id}:
 *   delete:
 *     summary: Soft delete jadwal kerja oleh PIC (is_deleted = true, terkunci jika sudah completed)
 *     tags: [Schedules]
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
 *               delete_reason:
 *                 type: string
 *                 example: Klien membatalkan jadwal instalasi
 *     responses:
 *       200:
 *         description: Jadwal berhasil dihapus (soft delete)
 */
router.delete(
  "/:id",
  authenticateToken,
  authorizeRole("karyawan"),
  async (req: AuthRequest, res) => {
    try {
      const result = await softDeleteSchedule(
        String(req.params.id),
        req.user!.id,
        req.body?.delete_reason
      );
      if (result.error) {
        res.status(result.code || 400).json({ message: result.error });
        return;
      }

      res.json({ message: "Jadwal kerja berhasil dihapus.", data: result.data });
    } catch (err) {
      console.error("[schedules] error:", err);
      res.status(500).json({ message: "Terjadi kesalahan pada server. Silakan coba sesaat lagi." });
    }
  }
);

export default router;