import { useEffect, useState } from "react";
import { Calendar, Clock, MapPin, User } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import type { WorkScheduleItem } from "../../types/api";

export function KalenderTimPage() {
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules")
      .then((res) => {
        const approvedOnly = (res.data || []).filter((item) =>
          ["approved", "completed"].includes(item.status)
        );
        setSchedules(approvedOnly);
      })
      .finally(() => setLoading(false));
  }, []);

  const employeeOptions = Array.from(
    new Map(
      schedules
        .filter((s) => s.creator)
        .map((s) => [s.creator!.id, s.creator!.full_name])
    ).entries()
  );

  const filtered =
    selectedEmployee === "all"
      ? schedules
      : schedules.filter((s) => s.created_by === selectedEmployee);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block rounded bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            Layar W11
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Kalender Jadwal Tim
          </h1>
          <p className="text-sm text-slate-500">
            Memantau ketersediaan dan agenda kerja seluruh tim yang telah disetujui.
          </p>
        </div>

        <div>
          <select
            value={selectedEmployee}
            onChange={(e) => setSelectedEmployee(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">Semua Anggota Tim</option>
            {employeeOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Memuat kalender tim...</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          Belum ada jadwal tim berstatus disetujui untuk filter ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <User className="h-3.5 w-3.5 text-slate-500" />
                  {item.creator?.full_name || "Karyawan"}
                </span>
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                  {item.category}
                </span>
              </div>

              <h2 className="mt-2.5 font-bold text-slate-900">{item.title}</h2>

              <div className="mt-2 space-y-1 text-xs text-slate-600">
                <p className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {item.client_location}
                </p>
                <p className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {formatDateTimeWIB(item.planned_start)}
                </p>
                <p className="flex items-center gap-1.5 pl-5 text-slate-400">
                  s/d {formatDateTimeWIB(item.planned_end)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
