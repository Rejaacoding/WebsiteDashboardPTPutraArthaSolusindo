import { useEffect, useState } from "react";
import { Check, Clock, MapPin, User, X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import type { WorkScheduleItem } from "../../types/api";

export function PersetujuanPage() {
  const [pendingList, setPendingList] = useState<WorkScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Modal penolakan wajib mengisi alasan
  const [rejectTarget, setRejectTarget] = useState<WorkScheduleItem | null>(null);
  const [rejectionNote, setRejectionNote] = useState("");

  async function loadPending() {
    setLoading(true);
    try {
      const res = await apiRequest<{ data: WorkScheduleItem[] }>(
        "/api/schedules?status=pending"
      );
      setPendingList(res.data || []);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal memuat antrean persetujuan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPending();
  }, []);

  async function handleApprove(id: string) {
    setProcessingId(id);
    try {
      await apiRequest(`/api/schedules/${id}/approve`, { method: "PATCH" });
      await loadPending();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menyetujui jadwal.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    if (!rejectionNote.trim()) {
      alert("Alasan penolakan wajib diisi.");
      return;
    }

    setProcessingId(rejectTarget.id);
    try {
      await apiRequest(`/api/schedules/${rejectTarget.id}/reject`, {
        method: "PATCH",
        body: JSON.stringify({ rejection_note: rejectionNote.trim() }),
      });
      setRejectTarget(null);
      setRejectionNote("");
      await loadPending();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menolak jadwal.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-block rounded bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
          Layar W8
        </span>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Antrean Persetujuan Jadwal Kerja
        </h1>
        <p className="text-sm text-slate-500">
          Tinjau pengajuan rencana kerja tim sebelum masuk ke kalender operasional.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Memuat daftar pengajuan...</p>
      ) : pendingList.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="font-medium text-slate-700">
            Tidak ada pengajuan jadwal yang menunggu persetujuan.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Semua pengajuan terbaru sudah diproses.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {pendingList.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <User className="h-3.5 w-3.5" />
                    {item.creator?.full_name || "Karyawan"}
                    {item.creator?.jabatan ? ` (${item.creator.jabatan})` : ""}
                  </span>
                  <span className="rounded bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                    {item.category}
                  </span>
                </div>

                <h2 className="mt-3 text-lg font-bold text-slate-900">
                  {item.title}
                </h2>

                <div className="mt-2 space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {item.client_location}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {formatDateTimeWIB(item.planned_start)} s/d{" "}
                    {formatDateTimeWIB(item.planned_end)}
                  </p>
                </div>

                {item.description && (
                  <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                    {item.description}
                  </p>
                )}
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  disabled={processingId === item.id}
                  onClick={() => {
                    setRejectTarget(item);
                    setRejectionNote("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                  Tolak
                </button>

                <button
                  disabled={processingId === item.id}
                  onClick={() => handleApprove(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Setujui Jadwal
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Alasan Penolakan */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Tolak Pengajuan Jadwal
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Tuliskan alasan penolakan untuk <strong>{rejectTarget.title}</strong>{" "}
              agar karyawan dapat segera merevisi.
            </p>

            <textarea
              rows={3}
              required
              value={rejectionNote}
              onChange={(e) => setRejectionNote(e.target.value)}
              placeholder="Contoh: Prioritaskan kunjungan darurat ke klien lain terlebih dahulu."
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!rejectionNote.trim() || processingId === rejectTarget.id}
                onClick={handleConfirmReject}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
