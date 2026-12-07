import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Save, Send } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { fromLocalDateTimeInputToWIB, formatDateTimeWIB } from "../../lib/date";

interface EmployeeOption {
  id: string;
  full_name: string;
  jabatan: string | null;
}

interface ConflictItem {
  id: string;
  title: string;
  client_location: string;
  planned_start: string;
  planned_end: string;
  status: string;
}

export function AjukanJadwalPage() {
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [clientLocation, setClientLocation] = useState("");
  const [category, setCategory] = useState("Instalasi");
  const [plannedStart, setPlannedStart] = useState("");
  const [plannedEnd, setPlannedEnd] = useState("");
  const [description, setDescription] = useState("");
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);

  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [checkingConflict, setCheckingConflict] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ data: EmployeeOption[] }>("/api/schedules/employees")
      .then((res) => setEmployees(res.data || []))
      .catch(() => setEmployees([]));
  }, []);

  useEffect(() => {
    if (!plannedStart || !plannedEnd) {
      setConflicts([]);
      return;
    }

    const startIso = fromLocalDateTimeInputToWIB(plannedStart);
    const endIso = fromLocalDateTimeInputToWIB(plannedEnd);

    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setConflicts([]);
      return;
    }

    const timer = setTimeout(() => {
      setCheckingConflict(true);
      const query = new URLSearchParams({
        planned_start: startIso,
        planned_end: endIso,
      });

      apiRequest<{ has_conflict: boolean; conflicts: ConflictItem[] }>(
        `/api/schedules/check-conflict?${query.toString()}`
      )
        .then((res) => setConflicts(res.conflicts || []))
        .catch(() => setConflicts([]))
        .finally(() => setCheckingConflict(false));
    }, 350);

    return () => clearTimeout(timer);
  }, [plannedStart, plannedEnd]);

  function toggleParticipant(id: string) {
    setSelectedParticipants((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSave(submitNow: boolean, e?: FormEvent) {
    if (e) e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    try {
      await apiRequest("/api/schedules", {
        method: "POST",
        body: JSON.stringify({
          title,
          client_location: clientLocation,
          category,
          planned_start: fromLocalDateTimeInputToWIB(plannedStart),
          planned_end: fromLocalDateTimeInputToWIB(plannedEnd),
          description,
          submit_now: submitNow,
          participant_ids: selectedParticipants,
        }),
      });

      navigate("/karyawan/kalender");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan jadwal kerja."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <span className="inline-block rounded bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
          Layar W2
        </span>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Ajukan Jadwal Kerja
        </h1>
        <p className="text-sm text-slate-500">
          Isi rencana pekerjaan lapangan atau kantor, lalu simpan sebagai draf atau kirim untuk persetujuan Direktur.
        </p>
      </div>

      <form
        onSubmit={(e) => handleSave(true, e)}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <label className="block text-sm font-medium text-slate-700">
            Nama Pekerjaan *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Instalasi Kabel & Access Point Klien PSP"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Klien / Lokasi *
            </label>
            <input
              type="text"
              required
              value={clientLocation}
              onChange={(e) => setClientLocation(e.target.value)}
              placeholder="Contoh: PT PSP Surabaya"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Kategori Pekerjaan *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
              <option value="Instalasi">Instalasi</option>
              <option value="Perawatan">Perawatan / Maintenance</option>
              <option value="Survey">Survey Lokasi</option>
              <option value="Troubleshooting">Troubleshooting</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Waktu Mulai Rencana (WIB) *
            </label>
            <input
              type="datetime-local"
              required
              value={plannedStart}
              onChange={(e) => setPlannedStart(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Waktu Selesai Rencana (WIB) *
            </label>
            <input
              type="datetime-local"
              required
              value={plannedEnd}
              onChange={(e) => setPlannedEnd(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        {checkingConflict && (
          <p className="text-xs text-slate-500">Memeriksa ketersediaan jadwal...</p>
        )}

        {conflicts.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Terdeteksi Bentrok dengan Jadwal Anda Sebelumnya:
            </div>
            <ul className="mt-1.5 list-disc pl-5 text-xs space-y-1">
              {conflicts.map((c) => (
                <li key={c.id}>
                  <strong>{c.title}</strong> ({c.client_location}) —{" "}
                  {formatDateTimeWIB(c.planned_start)} s/d{" "}
                  {formatDateTimeWIB(c.planned_end)} [{c.status.toUpperCase()}]
                </li>
              ))}
            </ul>
          </div>
        )}

        {!checkingConflict && plannedStart && plannedEnd && conflicts.length === 0 && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Rentang waktu tersedia (tidak bentrok dengan jadwal aktif Anda).
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700">
            Rekan Kerja Terlibat (Opsional)
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {employees.map((emp) => {
              const checked = selectedParticipants.includes(emp.id);
              return (
                <button
                  type="button"
                  key={emp.id}
                  onClick={() => toggleParticipant(emp.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    checked
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {emp.full_name} {emp.jabatan ? `(${emp.jabatan})` : ""}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            Catatan / Detail Pekerjaan (Opsional)
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Rincian perangkat, kebutuhan kabel, atau kontak PIC klien..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            Simpan Draft
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting ? "Mengirim..." : "Kirim untuk Approval"}
          </button>
        </div>
      </form>
    </div>
  );
}
