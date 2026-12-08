import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { StatusPill } from "../../components/ui/StatusPill";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import { openPrivateAttachment } from "../../lib/storage";
import type { ClaimStatus, ExpenseClaimItem } from "../../types/api";

type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "accent";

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
  const navigate = useNavigate();
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | ClaimStatus>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [openingAttachment, setOpeningAttachment] = useState<string | null>(null);

  const fetchClaims = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims");
      setClaims(res.data || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat daftar klaim.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchClaims();
  }, [fetchClaims]);

  const filteredClaims = useMemo(
    () => (statusFilter === "all" ? claims : claims.filter((c) => c.status === statusFilter)),
    [claims, statusFilter]
  );

  useEffect(() => {
    if (filteredClaims.length === 0) {
      setSelectedId(null);
      return;
    }
    const stillVisible = filteredClaims.some((c) => c.id === selectedId);
    if (!stillVisible) {
      setSelectedId(filteredClaims[0].id);
    }
  }, [filteredClaims, selectedId]);

  const selectedClaim = useMemo(
    () => filteredClaims.find((c) => c.id === selectedId) ?? null,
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
          if (c.status === "claimed") acc.claimed += Number(c.total_approved) || 0;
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
        err instanceof Error ? err.message : "Gagal membuka lampiran. Silakan coba lagi."
      );
    } finally {
      setOpeningAttachment(null);
    }
  }

  return (
    <div className="space-y-4 pb-6">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1C1917] sm:text-2xl">
            Klaim saya
          </h1>
          <p className="mt-0.5 text-sm text-[#57534E]">
            {loading
              ? "Memuat daftar klaim..."
              : `${claims.length} klaim · ${formatRupiah(summary.totalSubmitted)}`}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <img
            src="/mascots/klaim-saya.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
          <Link
            to="/karyawan/ajukan-klaim"
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C] sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Ajukan klaim
          </Link>
        </div>
      </div>

      {/* Error alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchClaims()}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat ulang
          </button>
        </div>
      )}

      {attachmentError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]"
        >
          <span>{attachmentError}</span>
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            className="cursor-pointer font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter status klaim">
        {FILTER_TABS.map((tab) => {
          const isActive = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setStatusFilter(tab.key)}
              className={`cursor-pointer inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                isActive
                  ? "bg-[#C2410C] text-white"
                  : "border border-[#E7E0D8] bg-white text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                  isActive ? "bg-white/20 text-white" : "bg-[#F5F1EC] text-[#57534E]"
                }`}
              >
                {statusCounts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Content: Loading / Empty / Master-Detail (~62% / ~38%) */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)]" aria-busy="true">
          <div className="space-y-3 rounded-xl border border-[#E7E0D8] bg-white p-5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 animate-pulse rounded-lg bg-[#F5F1EC]" />
            ))}
          </div>
          <div className="space-y-3 rounded-xl border border-[#E7E0D8] bg-white p-5">
            <div className="h-24 animate-pulse rounded-lg bg-[#F5F1EC]" />
            <div className="h-32 animate-pulse rounded-lg bg-[#F5F1EC]" />
          </div>
        </div>
      ) : claims.length === 0 ? (
        <div className="rounded-xl border border-[#E7E0D8] bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF7ED] text-[#C2410C]">
            <Receipt className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#1C1917]">
            Belum ada pengajuan klaim
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#57534E]">
            Ajukan biaya perjalanan dinas, konsumsi, atau material lapangan beserta foto struk untuk ditinjau Direktur.
          </p>
          <Link
            to="/karyawan/ajukan-klaim"
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#9A3412]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Ajukan klaim pertama
          </Link>
        </div>
      ) : filteredClaims.length === 0 ? (
        <div className="rounded-xl border border-[#E7E0D8] bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-[#1C1917]">
            Tidak ada data klaim pada filter status ini.
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="cursor-pointer mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
          >
            Tampilkan semua klaim
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)]">
          {/* Left (~62%): Master List / Table */}
          <div className="rounded-xl border border-[#E7E0D8] bg-white overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E7E0D8] bg-[#F5F1EC] text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                    <th className="px-4 py-3">No. Klaim</th>
                    <th className="px-4 py-3">Pekerjaan</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E0D8] text-sm">
                  {filteredClaims.map((claim) => {
                    const meta = STATUS_META[claim.status];
                    const isSelected = claim.id === selectedClaim?.id;
                    const displayTotal =
                      claim.total_approved > 0 ? claim.total_approved : claim.total_submitted;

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
                        className={`cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#C2410C] ${
                          isSelected
                            ? "bg-orange-50/70 shadow-[inset_3px_0_0_#EA580C]"
                            : "bg-white hover:bg-[#FAF8F6]"
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-semibold text-[#C2410C]">
                          {claim.claim_number}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#1C1917] line-clamp-1">
                            {claim.schedule ? claim.schedule.title : "Pengeluaran umum"}
                          </p>
                          <p className="text-xs text-[#57534E] line-clamp-1">
                            {claim.schedule
                              ? claim.schedule.client_location
                              : `${(claim.items || []).length} item biaya`}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-[#1C1917]">
                          {formatRupiah(displayTotal)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-[#57534E]">
                          {formatShortDate(claim.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <StatusPill tone={meta.tone}>{meta.shortLabel}</StatusPill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (< 640px, no horizontal overflow) */}
            <div className="divide-y divide-[#E7E0D8] sm:hidden">
              {filteredClaims.map((claim) => {
                const meta = STATUS_META[claim.status];
                const isSelected = claim.id === selectedClaim?.id;
                const displayTotal =
                  claim.total_approved > 0 ? claim.total_approved : claim.total_submitted;

                return (
                  <button
                    key={claim.id}
                    type="button"
                    onClick={() => setSelectedId(claim.id)}
                    aria-pressed={isSelected}
                    className={`cursor-pointer block w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected
                        ? "bg-orange-50/70 shadow-[inset_3px_0_0_#EA580C]"
                        : "bg-white hover:bg-[#FAF8F6]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#C2410C]">
                        {claim.claim_number}
                      </span>
                      <StatusPill tone={meta.tone}>{meta.shortLabel}</StatusPill>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#1C1917]">
                      {claim.schedule ? claim.schedule.title : "Pengeluaran umum"}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-[#57534E]">
                      <span>{formatShortDate(claim.created_at)}</span>
                      <span className="font-bold text-[#1C1917]">
                        {formatRupiah(displayTotal)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right (~38%): Detail Panel */}
          <aside className="lg:sticky lg:top-6">
            {selectedClaim ? (
              <div className="rounded-xl border border-[#E7E0D8] bg-white p-5 space-y-5">
                {/* Warm Highlight Summary Card */}
                <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-[#9A3412]">
                      {selectedClaim.claim_number}
                    </span>
                    <StatusPill tone={STATUS_META[selectedClaim.status].tone}>
                      {STATUS_META[selectedClaim.status].fullLabel}
                    </StatusPill>
                  </div>

                  <div>
                    <p className="text-2xl font-bold text-[#1C1917]">
                      {formatRupiah(
                        selectedClaim.total_approved > 0
                          ? selectedClaim.total_approved
                          : selectedClaim.total_submitted
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-[#57534E]">
                      Diajukan: {formatRupiah(selectedClaim.total_submitted)}
                      {selectedClaim.total_approved > 0 && (
                        <span className="ml-1.5 font-semibold text-[#047857]">
                          · Disetujui: {formatRupiah(selectedClaim.total_approved)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="border-t border-[#FED7AA] pt-2.5 text-xs text-[#57534E]">
                    <p className="font-semibold text-[#1C1917]">
                      {selectedClaim.schedule
                        ? selectedClaim.schedule.title
                        : "Pengeluaran umum (tanpa jadwal spesifik)"}
                    </p>
                    {selectedClaim.schedule && (
                      <p className="mt-0.5">{selectedClaim.schedule.client_location}</p>
                    )}
                    <p className="mt-1 text-[#78716C]">
                      Diajukan {formatDateTimeWIB(selectedClaim.created_at)}
                    </p>
                  </div>
                </div>

                {/* Rejection / Director Notes */}
                {selectedClaim.rejection_note && (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                    <p className="font-semibold">Alasan penolakan</p>
                    <p className="mt-0.5">{selectedClaim.rejection_note}</p>
                  </div>
                )}

                {selectedClaim.director_note && (
                  <div className="rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#1C1917]">
                    <p className="font-semibold text-[#57534E]">Catatan Direktur</p>
                    <p className="mt-0.5">{selectedClaim.director_note}</p>
                  </div>
                )}

                {/* Itemized Expense List */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
                      Rincian item biaya
                    </h2>
                    <span className="text-xs text-[#78716C]">
                      {(selectedClaim.items || []).length} item
                    </span>
                  </div>

                  <ul className="divide-y divide-[#E7E0D8] rounded-lg border border-[#E7E0D8] bg-[#FAF8F6]">
                    {(selectedClaim.items || []).map((item) => (
                      <li key={item.id} className="p-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1C1917] border border-[#E7E0D8]">
                                {item.category}
                              </span>
                              <span className="text-[11px] text-[#57534E]">
                                {item.expense_date}
                              </span>
                              {!item.is_approved && (
                                <span className="rounded bg-[#FEF2F2] border border-[#FECACA] px-1.5 py-0.5 text-[11px] font-medium text-[#B91C1C]">
                                  Tidak dicentang Direktur
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-[#1C1917] break-words">
                              {item.description}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-bold text-[#1C1917]">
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
                            className="cursor-pointer inline-flex items-center gap-1 text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] underline disabled:opacity-50"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            {openingAttachment === item.receipt_path
                              ? "Membuka struk..."
                              : "Lihat bukti struk"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Vertical Riwayat Timeline */}
                <div className="space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
                    Riwayat
                  </h2>
                  <ol className="relative ml-2.5 border-l-2 border-[#E7E0D8] space-y-4 pl-5">
                    {/* Step 1: Diajukan */}
                    <li className="relative">
                      <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ECFDF5] text-[#047857] ring-4 ring-white">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <p className="text-xs font-semibold text-[#1C1917]">Diajukan</p>
                      <p className="text-[11px] text-[#57534E]">
                        {formatDateTimeWIB(selectedClaim.created_at)}
                      </p>
                    </li>

                    {/* Step 2: Persetujuan / Penolakan */}
                    {selectedClaim.status === "rejected" ? (
                      <li className="relative">
                        <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#FEF2F2] text-[#B91C1C] ring-4 ring-white">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-xs font-semibold text-[#B91C1C]">
                          Ditolak Direktur
                        </p>
                        <p className="text-[11px] text-[#57534E]">
                          {selectedClaim.reviewed_at
                            ? formatDateTimeWIB(selectedClaim.reviewed_at)
                            : "Perlu revisi sebelum dikirim ulang"}
                        </p>
                      </li>
                    ) : selectedClaim.status === "pending" ? (
                      <li className="relative">
                        <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#FFFBEB] text-[#B45309] ring-4 ring-white">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-xs font-semibold text-[#B45309]">
                          Menunggu persetujuan Direktur
                        </p>
                        <p className="text-[11px] text-[#57534E]">
                          Sedang dalam antrean peninjauan
                        </p>
                      </li>
                    ) : (
                      <li className="relative">
                        <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ECFDF5] text-[#047857] ring-4 ring-white">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-xs font-semibold text-[#1C1917]">
                          Disetujui Direktur
                        </p>
                        <p className="text-[11px] text-[#57534E]">
                          {selectedClaim.reviewed_at
                            ? `${formatDateTimeWIB(selectedClaim.reviewed_at)} · `
                            : ""}
                          Nominal disetujui {formatRupiah(selectedClaim.total_approved)}
                        </p>
                      </li>
                    )}

                    {/* Step 3: Ditransfer / Claimed (when not rejected) */}
                    {selectedClaim.status !== "rejected" && (
                      <li className="relative">
                        {selectedClaim.status === "claimed" ? (
                          <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ECFDF5] text-[#047857] ring-4 ring-white">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <span className="absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#F5F1EC] text-[#78716C] ring-4 ring-white">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                        <p
                          className={`text-xs font-semibold ${
                            selectedClaim.status === "claimed"
                              ? "text-[#047857]"
                              : "text-[#57534E]"
                          }`}
                        >
                          Ditransfer / Claimed
                        </p>
                        <p className="text-[11px] text-[#57534E]">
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

                {/* Action Buttons */}
                {(selectedClaim.status === "rejected" ||
                  (selectedClaim.status === "claimed" && selectedClaim.transfer_proof_path)) && (
                  <div className="flex flex-col gap-2 border-t border-[#E7E0D8] pt-4">
                    {selectedClaim.status === "rejected" && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/karyawan/ajukan-klaim", {
                            state: { reviseClaim: selectedClaim },
                          })
                        }
                        className="cursor-pointer inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Revisi & kirim ulang
                      </button>
                    )}

                    {selectedClaim.status === "claimed" && selectedClaim.transfer_proof_path && (
                      <button
                        type="button"
                        disabled={openingAttachment === selectedClaim.transfer_proof_path}
                        onClick={() =>
                          void handleOpenAttachment(
                            "transfer-proofs",
                            selectedClaim.transfer_proof_path!
                          )
                        }
                        className="cursor-pointer inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-semibold text-[#047857] transition-colors hover:bg-[#D1FAE5] disabled:opacity-50"
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        {openingAttachment === selectedClaim.transfer_proof_path
                          ? "Membuka bukti transfer..."
                          : "Lihat bukti transfer"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E7E0D8] bg-white p-6 text-center text-sm text-[#57534E]">
                Pilih salah satu klaim di daftar untuk melihat rincian.
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
