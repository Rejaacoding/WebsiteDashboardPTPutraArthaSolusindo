import { describe, expect, it } from "vitest";
import {
  hasTimeOverlap,
  validateSchedulePayload,
} from "../services/schedule.service";

describe("Schedule Service - Unit Tests (Fase 2)", () => {
  describe("hasTimeOverlap()", () => {
    it("mengembalikan true jika rentang waktu saling bertabrakan", () => {
      const overlap = hasTimeOverlap(
        "2026-12-09T09:00:00+07:00",
        "2026-12-09T13:00:00+07:00",
        "2026-12-09T11:00:00+07:00",
        "2026-12-09T15:00:00+07:00"
      );
      expect(overlap).toBe(true);
    });

    it("mengembalikan false jika jadwal berurutan tepat di jam selesai", () => {
      const overlap = hasTimeOverlap(
        "2026-12-09T09:00:00+07:00",
        "2026-12-09T12:00:00+07:00",
        "2026-12-09T12:00:00+07:00",
        "2026-12-09T15:00:00+07:00"
      );
      expect(overlap).toBe(false);
    });
  });

  describe("validateSchedulePayload()", () => {
    it("meloloskan input jadwal kerja yang valid", () => {
      const err = validateSchedulePayload({
        title: "Instalasi Kabel Klien PSP",
        client_location: "PT PSP Surabaya",
        category: "Instalasi",
        planned_start: "2026-12-09T09:00:00+07:00",
        planned_end: "2026-12-09T14:00:00+07:00",
      });
      expect(err).toBeNull();
    });

    it("menolak jika waktu selesai lebih awal atau sama dengan waktu mulai", () => {
      const err = validateSchedulePayload({
        title: "Maintenance Server",
        client_location: "Kantor Pusat",
        category: "Perawatan",
        planned_start: "2026-12-09T14:00:00+07:00",
        planned_end: "2026-12-09T12:00:00+07:00",
      });
      expect(err).toBe("Waktu selesai rencana harus lebih akhir dari waktu mulai.");
    });

    it("menolak jika kolom wajib kosong", () => {
      const err = validateSchedulePayload({
        title: "",
        client_location: "PT PSP",
        category: "Instalasi",
      });
      expect(err).toBe("Nama pekerjaan wajib diisi.");
    });
  });
});
