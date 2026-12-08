import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import type { LeaveRequestItem, LeaveStatus } from "../../types/api";

const LEAVE_BADGE: Record<LeaveStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
};

export function CutiTimPage() {
  const [leaves, setLeaves] = useState<LeaveRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadLeaves() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: LeaveRequestItem[] }>("/api/leaves");
      setLeaves(res.data || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat pengajuan cuti.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLeaves();
  }, []);

  async function handleDecision(leaveId: string, decision: "approve" | "reject") {
    setBusyId(leaveId);
    setErrorMessage(null);
    try {
      await apiRequest(`/api/leaves/${leaveId}/${decision}`, {
        method: "PATCH",
        body:
          decision === "reject"
            ? JSON.stringify({ rejection_note: rejectNotes[leaveId] || "" })
            : undefined,
      });
      await loadLeaves();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memproses pengajuan cuti.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Persetujuan Cuti Karyawan</h1>
        <p className="mt-1 text-sm text-slate-500">
          Tinjau permohonan cuti atau izin operasional karyawan.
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

      {loading ? (
        <p className="text-sm text-slate-500">Memuat pengajuan cuti tim...</p>
      ) : leaves.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Belum ada pengajuan cuti dari karyawan.
        </div>
      ) : (
        <div className="space-y-4">
          {leaves.map((item) => {
            const badge = LEAVE_BADGE[item.status];
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {item.submitter?.full_name || "Karyawan"} - {item.leave_type}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Jabatan: {item.submitter?.jabatan || "-"} | Tanggal: {item.start_date} s.d.{" "}
                      {item.end_date}
                    </p>
                  </div>
                  <span className={`rounded px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                    {badge.label}
                  </span>
                </div>

                <p className="text-sm text-slate-700">{item.reason}</p>

                {item.status === "pending" && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDecision(item.id, "approve")}
                      className="cursor-pointer rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Setujui Cuti
                    </button>
                    <input
                      type="text"
                      aria-label={`Alasan penolakan cuti ${item.submitter?.full_name || ""}`}
                      value={rejectNotes[item.id] || ""}
                      onChange={(e) =>
                        setRejectNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Alasan penolakan (wajib jika menolak)..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDecision(item.id, "reject")}
                      className="cursor-pointer rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      Tolak
                    </button>
                  </div>
                )}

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
  );
}