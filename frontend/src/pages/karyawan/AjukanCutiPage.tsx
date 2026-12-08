import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "../../lib/api";
import type { LeaveRequestItem, LeaveStatus } from "../../types/api";

const LEAVE_TYPES = ["Cuti Tahunan", "Sakit", "Izin Keperluan Mendesak"];

const LEAVE_BADGE: Record<LeaveStatus, { label: string; className: string }> = {
  pending: { label: "Menunggu Persetujuan", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Disetujui", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Ditolak", className: "bg-red-100 text-red-800" },
};

export function AjukanCutiPage() {
  const [leaves, setLeaves] = useState<LeaveRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [leaveType, setLeaveType] = useState(LEAVE_TYPES[0]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  async function loadLeaves() {
    setLoading(true);
    try {
      const res = await apiRequest<{ data: LeaveRequestItem[] }>("/api/leaves");
      setLeaves(res.data || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat riwayat cuti.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLeaves();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>("/api/leaves", {
        method: "POST",
        body: JSON.stringify({
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate,
          reason,
        }),
      });
      setSuccessMessage(res.message);
      setStartDate("");
      setEndDate("");
      setReason("");
      await loadLeaves();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengirim pengajuan cuti.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Ajukan Cuti & Izin (W3)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Sistem otomatis memeriksa bentrok tanggal dengan jadwal pekerjaan lapangan Anda.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <label htmlFor="leave-type" className="block text-sm font-medium text-slate-700">
            Jenis Pengajuan
          </label>
          <select
            id="leave-type"
            value={leaveType}
            onChange={(e) => setLeaveType(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          >
            {LEAVE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="leave-start" className="block text-sm font-medium text-slate-700">
              Tanggal Mulai
            </label>
            <input
              id="leave-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (!endDate) setEndDate(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="leave-end" className="block text-sm font-medium text-slate-700">
              Tanggal Selesai
            </label>
            <input
              id="leave-end"
              type="date"
              required
              min={startDate || undefined}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="leave-reason" className="block text-sm font-medium text-slate-700">
            Keterangan / Alasan Cuti
          </label>
          <textarea
            id="leave-reason"
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Jelaskan alasan pengajuan cuti atau izin Anda..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="cursor-pointer rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Mengirim Pengajuan..." : "Kirim Pengajuan Cuti"}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Riwayat Pengajuan Cuti</h2>
        {loading ? (
          <p className="mt-3 text-sm text-slate-500">Memuat data cuti...</p>
        ) : leaves.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada pengajuan cuti.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {leaves.map((item) => {
              const badge = LEAVE_BADGE[item.status];
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 p-4 text-sm space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">{item.leave_type}</h3>
                      <p className="text-xs text-slate-500">
                        Periode: {item.start_date} s.d. {item.end_date}
                      </p>
                    </div>
                    <span className={`rounded px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-slate-700">{item.reason}</p>
                  {item.rejection_note && (
                    <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
                      <strong>Alasan Penolakan:</strong> {item.rejection_note}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}