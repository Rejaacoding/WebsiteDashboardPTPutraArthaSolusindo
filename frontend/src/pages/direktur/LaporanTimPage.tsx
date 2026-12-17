import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  MapPin,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PrivateThumbnailGrid } from "../../components/ui/PrivateThumbnailGrid";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { openPrivateAttachment } from "../../lib/storage";
import type {
  ReportResultStatus,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

type TeamReportFilter = "all" | "in_progress" | "completed" | "edited" | "deleted";

const FILTER_TABS: { key: TeamReportFilter; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Selesai" },
  { key: "edited", label: "Diedit" },
  { key: "deleted", label: "Dihapus" },
];

function formatDurationMinutes(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "-";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} menit`;
  if (m === 0) return `${h} jam`;
  return `${h} jam ${m} menit`;
}

function getResultMeta(status?: ReportResultStatus): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  if (status === "sebagian") return { label: "Sebagian", tone: "warning" };
  if (status === "perlu_kunjungan_ulang") {
    return { label: "Perlu Kunjungan Ulang", tone: "danger" };
  }
  return { label: "Tuntas", tone: "success" };
}

export function LaporanTimPage() {
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<TeamReportFilter>("all");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [schRes, repRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules?include_deleted=true"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      setSchedules(schRes.data || []);
      setReports((repRes.data || []).filter((r) => r.status !== "draft"));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memuat laporan tim.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onRealtime = () => { void loadData(); };
    window.addEventListener("pas:realtime-updated", onRealtime);
    return () => window.removeEventListener("pas:realtime-updated", onRealtime);
  }, [loadData]);

  const reportsBySchedule = useMemo(() => {
    const map = new Map<string, WorkReportItem[]>();
    for (const rep of reports) {
      const list = map.get(rep.schedule_id) || [];
      list.push(rep);
      map.set(rep.schedule_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    return map;
  }, [reports]);

  // Basis item yang ditampilkan di Laporan Tim:
  // - Jadwal aktif yang approved/completed atau memiliki alasan edit
  // - Jadwal soft delete (khusus tab Dihapus)
  const activeSchedules = useMemo(
    () =>
      schedules
        .filter(
          (s) =>
            s.is_deleted !== true &&
            (["approved", "completed"].includes(s.status) || Boolean(s.edit_reason))
        )
        .sort(
          (a, b) =>
            new Date(b.edited_at || b.planned_start).getTime() -
            new Date(a.edited_at || a.planned_start).getTime()
        ),
    [schedules]
  );

  const deletedSchedules = useMemo(
    () =>
      schedules
        .filter((s) => s.is_deleted === true)
        .sort(
          (a, b) =>
            new Date(b.deleted_at || b.planned_start).getTime() -
            new Date(a.deleted_at || a.planned_start).getTime()
        ),
    [schedules]
  );

  const counts = useMemo(
    () => ({
      all: activeSchedules.length,
      in_progress: activeSchedules.filter((s) => s.status === "approved").length,
      completed: activeSchedules.filter((s) => s.status === "completed").length,
      edited: activeSchedules.filter((s) => Boolean(s.edit_reason)).length,
      deleted: deletedSchedules.length,
    }),
    [activeSchedules, deletedSchedules]
  );

  const filteredItems = useMemo(() => {
    if (activeFilter === "deleted") return deletedSchedules;
    if (activeFilter === "in_progress") {
      return activeSchedules.filter((s) => s.status === "approved");
    }
    if (activeFilter === "completed") {
      return activeSchedules.filter((s) => s.status === "completed");
    }
    if (activeFilter === "edited") {
      return activeSchedules.filter((s) => Boolean(s.edit_reason));
    }
    return activeSchedules;
  }, [activeFilter, activeSchedules, deletedSchedules]);

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Laporan Tim (Work Report)"
        subtitle="Pantau progres harian, histori pekerjaan selesai, dan alasan perubahan jadwal tim (mode lihat)."
        mascot="m3"
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Muat ulang
          </button>
        }
      />

      {errorMsg && <ErrorAlert message={errorMsg} onRetry={() => void loadData()} />}

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter laporan tim"
        className="flex w-fit max-w-full flex-wrap items-center gap-1.5 rounded-[14px] bg-soft p-1.5"
      >
        {FILTER_TABS.map((tab) => {
          const active = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveFilter(tab.key)}
              className={`inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-[10px] px-3.5 py-1.5 text-xs font-bold transition-colors ${
                active ? "bg-pr text-ink shadow-xs" : "text-muted hover:text-ink"
              }`}
            >
              <span>{tab.label}</span>
              <span className="rounded-full bg-card/80 px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                {counts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingCardSkeleton rows={4} label="Memuat laporan tim..." />
      ) : filteredItems.length === 0 ? (
        <EmptyStateCard
          icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada data pada filter ini"
          description="Pekerjaan yang berjalan, selesai, diedit, atau dihapus akan tercatat otomatis di sini."
          action={
            activeFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className="inline-flex min-h-[40px] cursor-pointer items-center rounded-[10px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Lihat Semua
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredItems.map((sch) => {
            const logs = reportsBySchedule.get(sch.id) || [];
            const members = [
              ...(sch.creator
                ? [{ id: sch.creator.id, name: sch.creator.full_name, isPic: true }]
                : []),
              ...(sch.participants || []).map((p) => ({
                id: p.id,
                name: p.full_name,
                isPic: false,
              })),
            ];

            return (
              <article
                key={sch.id}
                className="rounded-[16px] border border-line bg-card p-4 sm:p-5 space-y-3.5"
              >
                {/* Header Kartu Pekerjaan */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <UserAvatar
                      name={sch.creator?.full_name || "Karyawan"}
                      userId={sch.creator?.id || sch.created_by}
                      avatarUrl={sch.creator?.avatar_url || undefined}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <h2 className="break-words text-sm font-extrabold text-ink">{sch.title}</h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        <span className="inline-flex items-center gap-1 font-semibold text-ink">
                          <MapPin className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                          {sch.client_location}
                        </span>
                        <span>·</span>
                        <span>
                          {formatDateTimeWIB(sch.planned_start)} - {formatDateTimeWIB(sch.planned_end)}
                        </span>
                      </p>
                      {members.length > 0 && (
                        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            Tim:{" "}
                            {members
                              .map((m) => (m.isPic ? `${m.name} (PIC)` : m.name))
                              .join(", ")}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {sch.is_deleted ? (
                      <StatusPill tone="danger">Dihapus</StatusPill>
                    ) : sch.status === "completed" ? (
                      <StatusPill tone="success">Selesai</StatusPill>
                    ) : sch.status === "approved" ? (
                      <StatusPill tone="info">In Progress</StatusPill>
                    ) : (
                      <StatusPill tone="warning">Menunggu Persetujuan</StatusPill>
                    )}

                    {sch.edit_reason && !sch.is_deleted && (
                      <StatusPill tone="warning">Diedit</StatusPill>
                    )}
                  </div>
                </div>

                {/* Alasan Edit (maks 5 kata) */}
                {sch.edit_reason && (
                  <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
                    <Edit3 className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <span className="font-extrabold">Alasan edit:</span>
                    <span>{sch.edit_reason}</span>
                    {sch.edited_at && (
                      <span className="ml-auto text-[11px] text-amber-800">
                        {formatDateTimeWIB(sch.edited_at)}
                      </span>
                    )}
                  </div>
                )}

                {/* Alasan Soft Delete */}
                {sch.is_deleted && (
                  <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-900">
                    <Trash2 className="h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
                    <span className="font-extrabold">Alasan hapus:</span>
                    <span>{sch.delete_reason || "Dihapus oleh PIC dari kalender"}</span>
                    {sch.deleted_at && (
                      <span className="ml-auto text-[11px] text-red-800">
                        {formatDateTimeWIB(sch.deleted_at)}
                      </span>
                    )}
                  </div>
                )}

                {/* Daftar Log Progres Harian Work Report */}
                {!sch.is_deleted && (
                  <div className="border-t border-line pt-3">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                      Log Work Report ({logs.length})
                    </p>
                    {logs.length === 0 ? (
                      <p className="mt-1.5 text-xs text-muted">
                        Belum ada log Work Report yang dikirim PIC.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-2.5">
                        {logs.map((rep, idx) => {
                          const resMeta = getResultMeta(rep.result_status);
                          const logNum = logs.length - idx;
                          return (
                            <div
                              key={rep.id}
                              className="rounded-[12px] border border-line bg-field p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="rounded-full bg-pr/20 px-2 py-0.5 text-[10px] font-extrabold text-pr-text">
                                    Log #{logNum}
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-bold text-ink">
                                    <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                                    {formatDateTimeWIB(rep.actual_start)} -{" "}
                                    {formatDateTimeWIB(rep.actual_end)}
                                  </span>
                                  <span className="rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold text-muted">
                                    Durasi: {formatDurationMinutes(rep.duration_minutes)}
                                  </span>
                                </div>
                                <StatusPill tone={resMeta.tone}>{resMeta.label}</StatusPill>
                              </div>

                              <p className="whitespace-pre-wrap text-xs text-ink">{rep.summary}</p>

                              {rep.issues_found && (
                                <p className="text-[11px] text-muted">
                                  <strong className="text-ink">Kendala:</strong> {rep.issues_found}
                                </p>
                              )}

                              {rep.photo_paths && rep.photo_paths.length > 0 && (
                                <PrivateThumbnailGrid
                                  paths={rep.photo_paths}
                                  bucket="receipts-and-reports"
                                  compact
                                />
                              )}

                              {rep.document_path && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openPrivateAttachment(
                                      "receipts-and-reports",
                                      rep.document_path!
                                    )
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-ctrl-border bg-card px-2.5 py-1.5 text-[11px] font-bold text-ink hover:bg-soft"
                                >
                                  <FileText className="h-3.5 w-3.5 text-pr-text" aria-hidden="true" />
                                  Buka Berita Acara
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
