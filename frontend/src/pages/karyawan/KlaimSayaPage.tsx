import { useCurrentUser } from "../../components/layout/AppShell";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Plus,
  Receipt,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import { openPrivateAttachment } from "../../lib/storage";
import type { ClaimStatus, ExpenseClaimItem } from "../../types/api";

const STATUS_META: Record<
  ClaimStatus,
  { shortLabel: string; fullLabel: string; tone: StatusTone }
> = {
  pending: {
    shortLabel: "Menunggu",
    fullLabel: "Menunggu peninjauan",
    tone: "warning",
  },
  approved: {
    shortLabel: "Disetujui",
    fullLabel: "Disetujui, menunggu transfer",
    tone: "info",
  },
  claimed: {
    shortLabel: "Claimed",
    fullLabel: "Sudah ditransfer",
    tone: "success",
  },
  rejected: {
    shortLabel: "Ditolak",
    fullLabel: "Ditolak, perlu revisi",
    tone: "danger",
  },
};

const FILTER_TABS: { key: "all" | ClaimStatus; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "pending", label: "Menunggu" },
  { key: "approved", label: "Disetujui" },
  { key: "claimed", label: "Claimed" },
  { key: "rejected", label: "Ditolak" },
];

function formatShortDate(isoString: string): string {
  if (!isoString) return "-";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function KlaimSayaPage() {
  const currentUser = useCurrentUser();
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [confirmFeedback, setConfirmFeedback] = useState<string | null>(null);
  const navigate = useNavigate();
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | ClaimStatus>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [openingAttachment, setOpeningAttachment] = useState<string | null>(
    null
  );

  const fetchClaims = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims");
      setClaims(res.data || []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat daftar klaim."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchClaims();
  }, [fetchClaims]);

  const filteredClaims = useMemo(
    () =>
      statusFilter === "all"
        ? claims
        : claims.filter((c) => c.status === statusFilter),
    [claims, statusFilter]
  );

  const selectedClaim = useMemo(
    () =>
      filteredClaims.find((c) => c.id === selectedId) ??
      filteredClaims[0] ??
      null,
    [filteredClaims, selectedId]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<"all" | ClaimStatus, number> = {
      all: claims.length,
      pending: 0,
      approved: 0,
      claimed: 0,
      rejected: 0,
    };
    for (const c of claims) {
      counts[c.status] += 1;
    }
    return counts;
  }, [claims]);

  const summary = useMemo(
    () =>
      claims.reduce(
        (acc, c) => {
          acc.totalSubmitted += Number(c.total_submitted) || 0;
          if (c.status === "claimed") {
            acc.claimed += Number(c.total_approved) || 0;
          }
          return acc;
        },
        { totalSubmitted: 0, claimed: 0 }
      ),
    [claims]
  );

  async function handleOpenAttachment(
    bucket: "receipts-and-reports" | "transfer-proofs",
    path: string
  ) {
    setAttachmentError(null);
    setOpeningAttachment(path);
    try {
      await openPrivateAttachment(bucket, path);
    } catch (err) {
      setAttachmentError(
        err instanceof Error
          ? err.message
          : "Gagal membuka lampiran. Silakan coba lagi."
      );
    } finally {
      setOpeningAttachment(null);
    }
  }

  async function handleConfirmDecision(
    claimId: string,
    decision: "confirmed" | "disputed"
  ) {
    if (decision === "disputed" && disputeReason.trim().length < 5) {
      setConfirmFeedback("Isi alasan sanggahan minimal 5 karakter.");
      return;
    }
    setConfirmBusy(true);
    setConfirmFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/claims/${claimId}/confirm`,
        {
          method: "PATCH",
          body: JSON.stringify({
            decision,
            dispute_reason: decision === "disputed" ? disputeReason.trim() : undefined,
          }),
        }
      );
      setDisputeOpen(false);
      setDisputeReason("");
      setConfirmFeedback(res.message);
      window.dispatchEvent(new Event("pas:data-updated"));
      await fetchClaims();
    } catch (err) {
      setConfirmFeedback(
        err instanceof Error ? err.message : "Gagal menyimpan konfirmasi klaim."
      );
    } finally {
      setConfirmBusy(false);
    }
  }
  return (
    <div className="space-y-4 pb-8">
      <PageHeader
        title="Klaim saya"
        subtitle={
          loading
            ? "Memuat daftar klaim..."
            : `${claims.length} klaim · ${formatRupiah(summary.totalSubmitted)} total`
        }
        mascot="m2"
        actions={
          <Link
            to="/karyawan/ajukan-klaim"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-pr-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Ajukan klaim</span>
          </Link>
        }
      />

      {errorMessage && (
        <ErrorAlert
          message={errorMessage}
          onRetry={() => void fetchClaims()}
        />
      )}

      {attachmentError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-[14px] border border-[#9a1b1b]/20 bg-err px-4 py-3 text-xs font-semibold text-nt"
        >
          <span>{attachmentError}</span>
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            aria-label="Tutup pesan kesalahan lampiran"
            className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] hover:bg-card/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter status klaim"
        className="flex flex-wrap items-center gap-1.5 rounded-[14px] bg-soft p-1.5 w-fit max-w-full"
      >
        {FILTER_TABS.map((tab) => {
          const isActive = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setStatusFilter(tab.key)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors ${
                isActive
                  ? "bg-pr text-ink"
                  : "text-ink hover:bg-card/70"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  isActive ? "bg-card/90 text-ink" : "bg-card text-muted"
                }`}
              >
                {statusCounts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      {loading ? (
        <div
          className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)]"
          aria-busy="true"
        >
          <LoadingCardSkeleton rows={4} label="Memuat daftar klaim..." />
          <LoadingCardSkeleton rows={3} label="Memuat rincian klaim..." />
        </div>
      ) : claims.length === 0 ? (
        <EmptyStateCard
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada pengajuan klaim"
          description="Ajukan biaya transportasi, konsumsi, akomodasi, atau material lapangan beserta bukti struk untuk ditinjau Direktur."
          action={
            <Link
              to="/karyawan/ajukan-klaim"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-pr-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Ajukan klaim pertama</span>
            </Link>
          }
        />
      ) : filteredClaims.length === 0 ? (
        <EmptyStateCard
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Tidak ada klaim pada filter status ini"
          description="Ubah filter ke Semua untuk melihat seluruh riwayat klaim Anda."
          action={
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
            >
              Tampilkan semua klaim
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)]">
          {/* Left: Master List / Table */}
          <section className="pas-stagger-in overflow-hidden rounded-[18px] border border-line bg-card">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="text-sm font-extrabold text-ink">Daftar klaim</h2>
              <span className="text-xs font-semibold text-muted">
                {filteredClaims.length} ditampilkan
              </span>
            </div>

            {/* Desktop Table (>= 640px) */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-field text-[11px] font-bold uppercase tracking-[0.05em] text-muted">
                    <th scope="col" className="px-4 py-3">
                      No. Klaim
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Pekerjaan
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Total
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Tanggal
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {filteredClaims.map((claim) => {
                    const meta = STATUS_META[claim.status];
                    const isSelected = claim.id === selectedClaim?.id;
                    const displayTotal =
                      claim.total_approved > 0
                        ? claim.total_approved
                        : claim.total_submitted;

                    return (
                      <tr
                        key={claim.id}
                        tabIndex={0}
                        aria-selected={isSelected}
                        onClick={() => setSelectedId(claim.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedId(claim.id);
                          }
                        }}
                        className={`cursor-pointer transition-colors focus-visible:outline-offset-[-3px] ${
                          isSelected
                            ? "bg-soft/75 shadow-[inset_4px_0_0_#ff6410]"
                            : "bg-card hover:bg-field"
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-extrabold text-pr-text">
                          {claim.claim_number}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="line-clamp-1 font-bold text-ink">
                            {claim.schedule
                              ? claim.schedule.title
                              : "Pengeluaran umum"}
                          </p>
                          <p className="line-clamp-1 text-xs text-muted">
                            {claim.schedule
                              ? claim.schedule.client_location
                              : `${(claim.items || []).length} item biaya`}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-extrabold text-ink">
                          {formatRupiah(displayTotal)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted">
                          {formatShortDate(claim.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <StatusPill tone={meta.tone}>
                            {meta.shortLabel}
                          </StatusPill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (< 640px) */}
            <div className="divide-y divide-line sm:hidden">
              {filteredClaims.map((claim) => {
                const meta = STATUS_META[claim.status];
                const isSelected = claim.id === selectedClaim?.id;
                const displayTotal =
                  claim.total_approved > 0
                    ? claim.total_approved
                    : claim.total_submitted;

                return (
                  <button
                    key={claim.id}
                    type="button"
                    onClick={() => setSelectedId(claim.id)}
                    aria-pressed={isSelected}
                    className={`block min-h-[44px] w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected
                        ? "bg-soft/75 shadow-[inset_4px_0_0_#ff6410]"
                        : "bg-card hover:bg-field"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-pr-text">
                        {claim.claim_number}
                      </span>
                      <StatusPill tone={meta.tone}>
                        {meta.shortLabel}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-sm font-bold text-ink">
                      {claim.schedule
                        ? claim.schedule.title
                        : "Pengeluaran umum"}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-muted">
                      <span>{formatShortDate(claim.created_at)}</span>
                      <span className="font-extrabold text-ink">
                        {formatRupiah(displayTotal)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right: Sticky Detail Panel */}
          <aside className="space-y-4 lg:sticky lg:top-20">
            {selectedClaim ? (
              <>
                {/* --pr Orange Highlight Card (#17110c text ONLY) */}
                <div className="rounded-[18px] bg-pr p-5 text-ink">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold tracking-wide text-ink">
                      {selectedClaim.claim_number}
                    </span>
                    <StatusPill tone={STATUS_META[selectedClaim.status].tone}>
                      {STATUS_META[selectedClaim.status].fullLabel}
                    </StatusPill>
                  </div>

                  <p className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight text-ink">
                    {formatRupiah(
                      selectedClaim.total_approved > 0
                        ? selectedClaim.total_approved
                        : selectedClaim.total_submitted
                    )}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-ink/90">
                    Diajukan: {formatRupiah(selectedClaim.total_submitted)}
                    {selectedClaim.total_approved > 0 &&
                      ` · Disetujui: ${formatRupiah(selectedClaim.total_approved)}`}
                  </p>

                  <div className="mt-3 border-t border-ink/20 pt-3 text-xs text-ink">
                    <p className="font-bold">
                      {selectedClaim.schedule
                        ? selectedClaim.schedule.title
                        : "Pengeluaran umum (tanpa jadwal spesifik)"}
                    </p>
                    {selectedClaim.schedule && (
                      <p className="mt-0.5 text-ink/90">
                        {selectedClaim.schedule.client_location}
                      </p>
                    )}
                    <p className="mt-1 text-ink/85">
                      Diajukan {formatDateTimeWIB(selectedClaim.created_at)}
                    </p>
                  </div>
                </div>

                {/* Detail Card: Notes + Itemized Expenses + Timeline + Actions */}
                <div className="space-y-5 rounded-[18px] border border-line bg-card p-5">
                  {selectedClaim.rejection_note && (
                    <div className="rounded-[14px] border border-[#9a1b1b]/20 bg-err px-3.5 py-3 text-xs text-nt">
                      <p className="font-extrabold">Alasan penolakan</p>
                      <p className="mt-0.5 leading-relaxed">
                        {selectedClaim.rejection_note}
                      </p>
                    </div>
                  )}

                  {selectedClaim.director_note && (
                    <div className="rounded-[14px] border border-line bg-field px-3.5 py-3 text-xs text-ink">
                      <p className="font-extrabold text-muted">
                        Catatan Direktur
                      </p>
                      <p className="mt-0.5 leading-relaxed">
                        {selectedClaim.director_note}
                      </p>
                    </div>
                  )}

                  {selectedClaim.anomaly_flag === "single_recipient_on_team_schedule" && (
                    <div className="rounded-[14px] border border-[#6a3800]/20 bg-warn px-3.5 py-2.5 text-xs font-semibold text-wat">
                      <strong>Perhatian:</strong> Diklaim penuh oleh 1 orang pada jadwal kerja tim. Pastikan rincian pemilik biaya di bawah sudah sesuai.
                    </div>
                  )}

                  {selectedClaim.confirmations && selectedClaim.confirmations.length > 0 && (
                    <div className="space-y-3 rounded-[14px] border border-line bg-field p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-ink">
                          Konfirmasi rekan tim ({selectedClaim.confirmations.length})
                        </span>
                        {selectedClaim.team_confirmation_deadline && selectedClaim.status === "pending" && (
                          <span className="text-[11px] text-muted">
                            Batas sanggah: {formatDateTimeWIB(selectedClaim.team_confirmation_deadline)}
                          </span>
                        )}
                      </div>

                      <ul className="space-y-1.5">
                        {selectedClaim.confirmations.map((conf) => (
                          <li key={conf.id} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {conf.profile?.full_name || "Rekan tim"}
                              {conf.dispute_reason ? ` · "${conf.dispute_reason}"` : ""}
                            </span>
                            <StatusPill
                              tone={
                                conf.status === "confirmed"
                                  ? "success"
                                  : conf.status === "disputed"
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {conf.status === "confirmed"
                                ? "Sesuai"
                                : conf.status === "disputed"
                                  ? "Disanggah"
                                  : "Menunggu"}
                            </StatusPill>
                          </li>
                        ))}
                      </ul>

                      {selectedClaim.status === "pending" &&
                        selectedClaim.confirmations.some((c) => c.profile_id === currentUser.id) && (
                          <div className="space-y-2 border-t border-line pt-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={confirmBusy}
                                onClick={() => void handleConfirmDecision(selectedClaim.id, "confirmed")}
                                className="inline-flex min-h-[40px] items-center rounded-[10px] bg-ok-btn px-3.5 py-1.5 text-xs font-bold text-white hover:bg-ok-btn-hover disabled:opacity-50"
                              >
                                Sesuai
                              </button>
                              <button
                                type="button"
                                disabled={confirmBusy}
                                onClick={() => setDisputeOpen((prev) => !prev)}
                                className="inline-flex min-h-[40px] items-center rounded-[10px] border border-nt/30 bg-err px-3.5 py-1.5 text-xs font-bold text-nt hover:bg-err/80 disabled:opacity-50"
                              >
                                Sanggah
                              </button>
                            </div>

                            {disputeOpen && (
                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  value={disputeReason}
                                  onChange={(e) => setDisputeReason(e.target.value)}
                                  placeholder="Jelaskan item mana yang dibayarkan oleh rekan lain atau tidak sesuai..."
                                  className="w-full rounded-[10px] border border-ctrl-border bg-card p-2.5 text-xs text-ink"
                                />
                                <button
                                  type="button"
                                  disabled={confirmBusy}
                                  onClick={() => void handleConfirmDecision(selectedClaim.id, "disputed")}
                                  className="inline-flex min-h-[40px] items-center rounded-[10px] bg-nt px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                                >
                                  {confirmBusy ? "Mengirim..." : "Kirim sanggahan"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                      {confirmFeedback && (
                        <p className="font-semibold text-ink">{confirmFeedback}</p>
                      )}
                    </div>
                  )}

                  {/* Itemized Expense List */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
                        Rincian item biaya
                      </h3>
                      <span className="text-xs font-semibold text-muted">
                        {(selectedClaim.items || []).length} item
                      </span>
                    </div>

                    <ul className="divide-y divide-line rounded-[14px] border border-line bg-field">
                      {(selectedClaim.items || []).map((item) => (
                        <li key={item.id} className="space-y-2 p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusPill tone="neutral">
                                  {item.category}
                                </StatusPill>
                                <span className="text-[11px] font-medium text-muted">
                                  {item.expense_date}
                                </span>
                                {item.paid_by?.full_name && (
                                  <StatusPill tone="info">
                                    Dibayar: {item.paid_by.full_name}
                                  </StatusPill>
                                )}
                                {!item.is_approved && (
                                  <StatusPill tone="danger">
                                    Tidak disetujui
                                  </StatusPill>
                                )}
                              </div>
                              <p className="mt-1.5 break-words text-xs font-semibold text-ink">
                                {item.description}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-extrabold text-ink">
                              {formatRupiah(item.amount)}
                            </span>
                          </div>

                          {item.receipt_path && (
                            <button
                              type="button"
                              disabled={openingAttachment === item.receipt_path}
                              onClick={() =>
                                void handleOpenAttachment(
                                  "receipts-and-reports",
                                  item.receipt_path!
                                )
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-3 py-1.5 text-xs font-bold text-pr-text transition-colors hover:bg-soft disabled:opacity-50"
                            >
                              <FileText
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>
                                {openingAttachment === item.receipt_path
                                  ? "Membuka struk..."
                                  : "Lihat bukti struk"}
                              </span>
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 3-Step Riwayat Timeline */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
                      Riwayat
                    </h3>
                    <ol className="relative ml-2.5 space-y-4 border-l-2 border-line pl-5">
                      <li className="relative">
                        <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-ok text-okt ring-4 ring-card">
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </span>
                        <p className="text-xs font-bold text-ink">Diajukan</p>
                        <p className="text-[11px] text-muted">
                          {formatDateTimeWIB(selectedClaim.created_at)}
                        </p>
                      </li>

                      {selectedClaim.status === "rejected" ? (
                        <li className="relative">
                          <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-err text-nt ring-4 ring-card">
                            <XCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </span>
                          <p className="text-xs font-bold text-nt">
                            Ditolak Direktur
                          </p>
                          <p className="text-[11px] text-muted">
                            {selectedClaim.reviewed_at
                              ? formatDateTimeWIB(selectedClaim.reviewed_at)
                              : "Perlu revisi sebelum dikirim ulang"}
                          </p>
                        </li>
                      ) : selectedClaim.status === "pending" ? (
                        <li className="relative">
                          <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-warn text-wat ring-4 ring-card">
                            <Clock
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </span>
                          <p className="text-xs font-bold text-wat">
                            Menunggu persetujuan Direktur
                          </p>
                          <p className="text-[11px] text-muted">
                            Sedang dalam antrean peninjauan
                          </p>
                        </li>
                      ) : (
                        <li className="relative">
                          <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-ok text-okt ring-4 ring-card">
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </span>
                          <p className="text-xs font-bold text-ink">
                            Disetujui Direktur
                          </p>
                          <p className="text-[11px] text-muted">
                            {selectedClaim.reviewed_at
                              ? `${formatDateTimeWIB(selectedClaim.reviewed_at)} · `
                              : ""}
                            Nominal disetujui{" "}
                            {formatRupiah(selectedClaim.total_approved)}
                          </p>
                        </li>
                      )}

                      {selectedClaim.status !== "rejected" && (
                        <li className="relative">
                          {selectedClaim.status === "claimed" ? (
                            <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-ok text-okt ring-4 ring-card">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </span>
                          ) : (
                            <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-soft text-muted ring-4 ring-card">
                              <Clock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                          <p
                            className={`text-xs font-bold ${
                              selectedClaim.status === "claimed"
                                ? "text-okt"
                                : "text-muted"
                            }`}
                          >
                            Ditransfer · Claimed
                          </p>
                          <p className="text-[11px] text-muted">
                            {selectedClaim.status === "claimed"
                              ? selectedClaim.transfer_at
                                ? formatDateTimeWIB(selectedClaim.transfer_at)
                                : "Dana sudah ditransfer"
                              : selectedClaim.status === "approved"
                                ? "Menunggu proses transfer dana"
                                : "Menunggu tahap persetujuan"}
                          </p>
                        </li>
                      )}
                    </ol>
                  </div>

                  {/* Revisi Action when Rejected */}
                  {selectedClaim.status === "rejected" && (
                    <div className="border-t border-line pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/karyawan/ajukan-klaim", {
                            state: { reviseClaim: selectedClaim },
                          })
                        }
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-pr px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-pr-hover"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        <span>Revisi & kirim ulang</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Bukti Transfer Card when Claimed */}
                {selectedClaim.status === "claimed" &&
                  selectedClaim.transfer_proof_path && (
                    <div className="rounded-[18px] border border-line bg-card p-5">
                      <h3 className="text-sm font-extrabold text-ink">
                        Bukti transfer
                      </h3>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-field p-3.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-soft text-ink">
                            <ImageIcon
                              className="h-5 w-5"
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-ink">
                              {selectedClaim.bank_snapshot?.bank_name
                                ? `${selectedClaim.bank_snapshot.bank_name}${
                                    selectedClaim.bank_snapshot
                                      .bank_account_number
                                      ? ` · ${selectedClaim.bank_snapshot.bank_account_number}`
                                      : ""
                                  }`
                                : "Transfer rekening tercatat"}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted">
                              {selectedClaim.transfer_at
                                ? formatDateTimeWIB(selectedClaim.transfer_at)
                                : "Dana sudah ditransfer"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={
                            openingAttachment ===
                            selectedClaim.transfer_proof_path
                          }
                          onClick={() =>
                            void handleOpenAttachment(
                              "transfer-proofs",
                              selectedClaim.transfer_proof_path!
                            )
                          }
                          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
                        >
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>
                            {openingAttachment ===
                            selectedClaim.transfer_proof_path
                              ? "Membuka..."
                              : "Lihat bukti transfer"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
              </>
            ) : (
              <div className="rounded-[18px] border border-line bg-card p-6 text-center text-sm text-muted">
                Pilih salah satu klaim di daftar untuk melihat rincian.
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
