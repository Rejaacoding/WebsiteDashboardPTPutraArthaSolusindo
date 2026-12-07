import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Send,
  X,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import {
  formatDateTimeWIB,
  fromLocalDateTimeInputToWIB,
  toLocalDateTimeInput,
} from "../../lib/date";
import type { WorkScheduleItem } from "../../types/api";

export function KalenderKaryawanPage() {
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // State modal edit/revisi jadwal (draft atau rejected)
  const [editingItem, setEditingItem] = useState<WorkScheduleItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCategory, setEditCategory] = useState("Instalasi");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  async function loadSchedules() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules");
      setSchedules(res.data || []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat daftar jadwal kerja."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSchedules();
  }, []);

  function openEditModal(item: WorkScheduleItem) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditLocation(item.client_location);
    setEditCategory(item.category);
    setEditStart(toLocalDateTimeInput(item.planned_start));
    setEditEnd(toLocalDateTimeInput(item.planned_end));
    setEditDesc(item.description || "");
  }

  async function handleUpdateAndResubmit(submitNow: boolean, e?: FormEvent) {
    if (e) e.preventDefault();
    if (!editingItem) return;

    setSavingEdit(true);
    try {
      await apiRequest(`/api/schedules/${editingItem.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle,
          client_location: editLocation,
          category: editCategory,
          planned_start: fromLocalDateTimeInputToWIB(editStart),
          planned_end: fromLocalDateTimeInputToWIB(editEnd),
          description: editDesc,
          submit_now: submitNow,
        }),
      });
      setEditingItem(null);
      await loadSchedules();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal memperbarui jadwal.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickSubmit(id: string) {
    try {
      await apiRequest(`/api/schedules/${id}/submit`, { method: "PATCH" });
      await loadSchedules();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengirim pengajuan.");
    }
  }

  const actionRequired = schedules.filter((s) =>
    ["rejected", "draft"].includes(s.status)
  );
  const pendingSchedules = schedules.filter((s) => s.status === "pending");
  const activeCalendar = schedules.filter((s) =>
    ["approved", "completed"].includes(s.status)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block rounded bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            Layar W1
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Kalender & Jadwal Kerja Saya
          </h1>
          <p className="text-sm text-slate-500">
            Zona waktu tampilan: Asia/Jakarta (WIB). Jadwal tampil di kalender setelah disetujui Direktur.
          </p>
        </div>

        <Link
          to="/karyawan/ajukan-jadwal"
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Ajukan Jadwal Kerja
        </Link>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Panel Perlu Tindakan (Ditolak & Draft) */}
      {actionRequired.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertCircle className="h-5 w-5 text-amber-600" />
            <h2 className="font-semibold">
              Perlu Tindakan ({actionRequired.length})
            </h2>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {actionRequired.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-amber-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      item.status === "rejected"
                        ? "bg-red-100 text-red-700"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {item.status === "rejected" ? "DITOLAK DIREKTUR" : "DRAFT"}
                  </span>
                  <span className="text-xs text-slate-400">{item.category}</span>
                </div>

                <h3 className="mt-2 font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5" />
                  {item.client_location}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  {formatDateTimeWIB(item.planned_start)} -{" "}
                  {formatDateTimeWIB(item.planned_end)}
                </p>

                {item.rejection_note && (
                  <div className="mt-2 rounded bg-red-50 p-2.5 text-xs text-red-800 border border-red-100">
                    <strong>Catatan Direktur:</strong> {item.rejection_note}
                  </div>
                )}

                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => openEditModal(item)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Revisi Jadwal
                  </button>
                  <button
                    onClick={() => handleQuickSubmit(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Kirim Ulang
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Daftar Menunggu Persetujuan */}
      {pendingSchedules.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Menunggu Persetujuan Direktur ({pendingSchedules.length})
          </h2>
          <div className="mt-3 divide-y divide-slate-100">
            {pendingSchedules.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div>
                  <p className="font-medium text-slate-900">{item.title}</p>
                  <p className="text-xs text-slate-500">
                    {item.client_location} • {formatDateTimeWIB(item.planned_start)}
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                  Menunggu Approval
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Kalender Jadwal Kerja Disetujui */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <CalendarIcon className="h-5 w-5 text-slate-700" />
          <h2 className="text-base font-semibold text-slate-900">
            Jadwal Kerja Aktif / Disetujui ({activeCalendar.length})
          </h2>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Memuat jadwal kerja...</p>
        ) : activeCalendar.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Belum ada jadwal kerja yang disetujui pada kalender Anda.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {activeCalendar.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 p-4 hover:border-slate-300"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    {item.status === "completed" ? "SELESAI" : "DISETUJUI"}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {item.category}
                  </span>
                </div>
                <h3 className="mt-2 font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5" />
                  {item.client_location}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  {formatDateTimeWIB(item.planned_start)} s/d{" "}
                  {formatDateTimeWIB(item.planned_end)}
                </p>
                {item.description && (
                  <p className="mt-2 text-xs text-slate-500">{item.description}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal Revisi Jadwal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900">Revisi Pengajuan Jadwal</h3>
              <button
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => handleUpdateAndResubmit(true, e)}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Nama Pekerjaan
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Klien / Lokasi
                  </label>
                  <input
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Kategori
                  </label>
                  <input
                    type="text"
                    required
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Mulai (WIB)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Selesai (WIB)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Deskripsi
                </label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => handleUpdateAndResubmit(false)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Simpan sebagai Draft
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan & Kirim Ulang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
