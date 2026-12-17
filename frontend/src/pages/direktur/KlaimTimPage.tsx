import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Banknote,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Receipt,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { MascotSprite } from "../../components/ui/MascotSprite";
import { PageHeader } from "../../components/ui/PageHeader";
import {
  EmptyStateCard,
  ErrorAlert,
  LoadingCardSkeleton,
} from "../../components/ui/StateBlocks";
import { StatusPill, type StatusTone } from "../../components/ui/StatusPill";
import { copyToClipboard, ToastBanner } from "../../components/ui/Toast";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import {
  formatDateTimeWIB,
  fromLocalDateTimeInputToWIB,
  toLocalDateTimeInput,
} from "../../lib/date";
import { formatRupiah } from "../../lib/format";
import {
  getPrivateAttachmentUrl,
  openPrivateAttachment,
  uploadPrivateAttachment,
} from "../../lib/storage";
import type { ClaimItemRow, ClaimStatus, ExpenseClaimItem } from "../../types/api";

type StatusFilter = "all" | ClaimStatus;

const STATUS_META: Record<ClaimStatus, { label: string; tone: StatusTone }> = {
  pending: { label: "Menunggu", tone: "warning" },
  approved: { label: "Siap Transfer", tone: "info" },
  claimed: { label: "Claimed", tone: "success" },
  rejected: { label: "Ditolak", tone: "danger" },
};

const FILTER_TABS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "pending", label: "Menunggu" },
  { key: "approved", label: "Siap Transfer" },
  { key: "claimed", label: "Claimed" },
  { key: "rejected", label: "Ditolak" },
];

const ALLOWED_PROOF_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_PROOF_BYTES = 3 * 1024 * 1024;

function isPdfPath(path: string): boolean {
  return /\.pdf(\?.*)?$/i.test(path);
}

function formatShortExpenseDate(dateValue: string): string {
  if (!dateValue) return "-";
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return dateValue;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function KlaimTimPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClaimId = searchParams.get("claimId");
  const queryAction = searchParams.get("action");

  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "danger";
  } | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(
    queryClaimId
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const appliedQueryClaimRef = useRef<string | null>(null);

  const [checkedByClaim, setCheckedByClaim] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [notesByClaim, setNotesByClaim] = useState<Record<string, string>>({});
  const [noteErrorByClaim, setNoteErrorByClaim] = useState<
    Record<string, string>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Receipt preview signed URL state
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingPreviewPath, setLoadingPreviewPath] = useState<string | null>(
    null
  );
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewImageError, setPreviewImageError] = useState(false);

  // Transfer Confirmation Modal (480px)
  const [transferClaim, setTransferClaim] = useState<ExpenseClaimItem | null>(
    null
  );
  const [transferAt, setTransferAt] = useState("");
  const [transferProofPath, setTransferProofPath] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [transferModalError, setTransferModalError] = useState<string | null>(
    null
  );
  const [missingBankWarning, setMissingBankWarning] = useState<{
    names: string[];
    action: "approve" | "transfer";
    claim: ExpenseClaimItem;
  } | null>(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims");
      const list = res.data || [];
      setClaims(list);

      const initialChecks: Record<string, Record<string, boolean>> = {};
      for (const claim of list) {
        initialChecks[claim.id] = {};
        for (const item of claim.items || []) {
          initialChecks[claim.id][item.id] = item.is_approved !== false;
        }
      }
      setCheckedByClaim(initialChecks);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memuat daftar klaim tim."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  useEffect(() => {
    const onRealtime = () => { void loadClaims(); };
    window.addEventListener("pas:realtime-updated", onRealtime);
    return () => window.removeEventListener("pas:realtime-updated", onRealtime);
  }, [loadClaims]);

  // Honor ?claimId= updates once per query param when navigated from notifications
  useEffect(() => {
    if (!queryClaimId || claims.length === 0) return;
    if (appliedQueryClaimRef.current === queryClaimId) return;
    const matched = claims.find((c) => c.id === queryClaimId);
    if (!matched) return;
    appliedQueryClaimRef.current = queryClaimId;
    setSelectedClaimId(matched.id);
    setSelectedItemId(null);
    setStatusFilter("all");
  }, [queryClaimId, claims]);

  const filteredClaims = useMemo(() => {
    if (statusFilter === "all") return claims;
    return claims.filter((c) => c.status === statusFilter);
  }, [claims, statusFilter]);

  const activeClaim = useMemo(() => {
    if (filteredClaims.length === 0) return null;
    if (selectedClaimId) {
      const found = filteredClaims.find((c) => c.id === selectedClaimId);
      if (found) return found;
    }
    if (queryClaimId) {
      const fromQuery = filteredClaims.find((c) => c.id === queryClaimId);
      if (fromQuery) return fromQuery;
    }
    return (
      filteredClaims.find((c) => c.status === "pending") || filteredClaims[0]
    );
  }, [filteredClaims, selectedClaimId, queryClaimId]);

  const openTransferModal = useCallback((claim: ExpenseClaimItem, forceOpen = false) => {
    const hasBank = Boolean(
      claim.bank_snapshot?.bank_account_number?.trim() ||
        claim.recipient?.bank_account_number?.trim() ||
        claim.submitter?.bank_account_number?.trim()
    );
    if (!forceOpen && !hasBank) {
      const recName = claim.recipient?.full_name || claim.submitter?.full_name || "Karyawan";
      setMissingBankWarning({ names: [recName], action: "transfer", claim });
      return;
    }
    setTransferClaim(claim);
    setTransferAt(toLocalDateTimeInput(new Date().toISOString()));
    setTransferProofPath("");
    setTransferModalError(null);
  }, []);

  // Auto-open transfer modal when navigated with ?claimId=...&action=transfer
  useEffect(() => {
    if (
      queryAction === "transfer" &&
      activeClaim &&
      activeClaim.id === queryClaimId &&
      activeClaim.status === "approved"
    ) {
      openTransferModal(activeClaim);
      const next = new URLSearchParams(searchParams);
      next.delete("action");
      setSearchParams(next, { replace: true });
    }
  }, [
    queryAction,
    queryClaimId,
    activeClaim,
    openTransferModal,
    searchParams,
    setSearchParams,
  ]);

  const selectedItem: ClaimItemRow | null = useMemo(() => {
    const items = activeClaim?.items || [];
    if (items.length === 0) return null;
    if (selectedItemId) {
      const found = items.find((it) => it.id === selectedItemId);
      if (found) return found;
    }
    return items.find((it) => Boolean(it.receipt_path)) || items[0];
  }, [activeClaim, selectedItemId]);

  const fetchPreviewUrl = useCallback(async (path: string) => {
    setLoadingPreviewPath(path);
    setPreviewError(null);
    setPreviewImageError(false);
    try {
      const signedUrl = await getPrivateAttachmentUrl(
        "receipts-and-reports",
        path
      );
      if (signedUrl) {
        setSignedUrls((prev) => ({ ...prev, [path]: signedUrl }));
      } else {
        setPreviewError("Tautan pratinjau bukti tidak tersedia.");
      }
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "Gagal memuat pratinjau bukti."
      );
    } finally {
      setLoadingPreviewPath(null);
    }
  }, []);

  useEffect(() => {
    const path = selectedItem?.receipt_path;
    if (!path) {
      setPreviewError(null);
      setPreviewImageError(false);
      return;
    }
    if (signedUrls[path]) {
      setPreviewError(null);
      setPreviewImageError(false);
      return;
    }
    void fetchPreviewUrl(path);
  }, [selectedItem?.receipt_path, signedUrls, fetchPreviewUrl]);

  function toggleItem(claimId: string, itemId: string) {
    setCheckedByClaim((prev) => ({
      ...prev,
      [claimId]: {
        ...(prev[claimId] || {}),
        [itemId]: !prev[claimId]?.[itemId],
      },
    }));
  }

  async function handleReview(
    claim: ExpenseClaimItem,
    decision: "approved" | "rejected",
    bypassBankWarning = false
  ) {
    if (decision === "approved" && !bypassBankWarning) {
      const targetClaims = claim.claim_group_id
        ? claims.filter(
            (c) => c.claim_group_id === claim.claim_group_id && c.status === "pending"
          )
        : [claim];
      const missingNames = Array.from(
        new Set(
          targetClaims
            .filter(
              (c) =>
                !(
                  c.bank_snapshot?.bank_account_number?.trim() ||
                  c.recipient?.bank_account_number?.trim() ||
                  c.submitter?.bank_account_number?.trim()
                )
            )
            .map((c) => c.recipient?.full_name || c.submitter?.full_name || "Karyawan")
        )
      );
      if (missingNames.length > 0) {
        setMissingBankWarning({ names: missingNames, action: "approve", claim });
        return;
      }
    }
    const note = (notesByClaim[claim.id] || "").trim();
    if (decision === "rejected" && !note) {
      const msg =
        "Catatan atau alasan penolakan wajib diisi saat menolak klaim.";
      setNoteErrorByClaim((prev) => ({ ...prev, [claim.id]: msg }));
      setErrorMessage(msg);
      return;
    }

    const pendingGroupClaims = claim.claim_group_id
      ? claims.filter(
          (c) => c.claim_group_id === claim.claim_group_id && c.status === "pending"
        )
      : [claim];

    const approvedItemIds = pendingGroupClaims.flatMap((c) => {
      const cmap = checkedByClaim[c.id] || {};
      return (c.items || []).filter((it) => cmap[it.id] !== false).map((it) => it.id);
    });

    if (decision === "approved" && approvedItemIds.length === 0) {
      setErrorMessage(
        "Centang minimal satu item biaya untuk menyetujui klaim."
      );
      return;
    }

    setBusyId(claim.id);
    setErrorMessage(null);
    setNoteErrorByClaim((prev) => ({ ...prev, [claim.id]: "" }));

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/claims/${claim.id}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            decision,
            approved_item_ids:
              decision === "approved" ? approvedItemIds : undefined,
            apply_to_group: true,
            director_note: note || undefined,
            rejection_note: decision === "rejected" ? note : undefined,
          }),
        }
      );
      setToast({ message: res.message, tone: "success" });
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadClaims();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memproses tinjauan klaim."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleProofUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_PROOF_TYPES.has(file.type)) {
      setTransferModalError(
        "Format bukti transfer harus JPG, PNG, WEBP, atau PDF."
      );
      event.target.value = "";
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setTransferModalError("Ukuran bukti transfer maksimal 3 MB.");
      event.target.value = "";
      return;
    }

    setUploadingProof(true);
    setTransferModalError(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "transfer-proofs",
        "transfers"
      );
      setTransferProofPath(uploaded.path);
    } catch (err) {
      setTransferModalError(
        err instanceof Error
          ? err.message
          : "Gagal mengunggah bukti transfer."
      );
    } finally {
      setUploadingProof(false);
      event.target.value = "";
    }
  }

  async function handleCopyValue(rawValue: string, label: string) {
    const ok = await copyToClipboard(rawValue);
    if (ok) {
      setToast({ message: `${label} disalin ke clipboard.`, tone: "success" });
    } else {
      setToast({
        message: `Gagal menyalin ${label.toLowerCase()}.`,
        tone: "danger",
      });
    }
  }

  async function handleConfirmTransfer(event: FormEvent) {
    event.preventDefault();
    if (!transferClaim) return;

    const wibTransferAt = fromLocalDateTimeInputToWIB(transferAt);
    if (!wibTransferAt) {
      setTransferModalError("Tanggal dan jam transfer wajib diisi.");
      return;
    }
    if (!transferProofPath) {
      setTransferModalError("Bukti transfer wajib diunggah terlebih dahulu.");
      return;
    }

    setBusyId(transferClaim.id);
    setTransferModalError(null);
    setErrorMessage(null);

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/claims/${transferClaim.id}/transfer`,
        {
          method: "PATCH",
          body: JSON.stringify({
            transfer_at: wibTransferAt,
            transfer_proof_path: transferProofPath,
          }),
        }
      );
      setTransferClaim(null);
      setToast({ message: res.message, tone: "success" });
      window.dispatchEvent(new Event("pas:data-updated"));
      await loadClaims();
    } catch (err) {
      setTransferModalError(
        err instanceof Error ? err.message : "Gagal mengonfirmasi transfer."
      );
    } finally {
      setBusyId(null);
    }
  }

  const countsByStatus = useMemo(() => {
    return {
      all: claims.length,
      pending: claims.filter((c) => c.status === "pending").length,
      approved: claims.filter((c) => c.status === "approved").length,
      claimed: claims.filter((c) => c.status === "claimed").length,
      rejected: claims.filter((c) => c.status === "rejected").length,
    };
  }, [claims]);

  const activeCheckMap = activeClaim
    ? checkedByClaim[activeClaim.id] || {}
    : {};
  const approvedCount = activeClaim
    ? (activeClaim.items || []).filter((it) => activeCheckMap[it.id]).length
    : 0;
  const totalItemCount = activeClaim ? (activeClaim.items || []).length : 0;
  const dynamicTotal = activeClaim
    ? (activeClaim.items || []).reduce(
        (sum, it) => (activeCheckMap[it.id] ? sum + Number(it.amount || 0) : sum),
        0
      )
    : 0;
  const activeBank = activeClaim
    ? activeClaim.bank_snapshot || activeClaim.submitter
    : null;
  const transferBank = transferClaim
    ? transferClaim.bank_snapshot || transferClaim.submitter
    : null;
  const transferAccountNumber = (transferBank?.bank_account_number || "").trim();

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Klaim & Transfer Tim"
        subtitle="Verifikasi item biaya dan struk karyawan, lalu catat bukti transfer pencairan."
        mascot="m3"
        actions={
          <button
            type="button"
            onClick={() => void loadClaims()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Muat ulang</span>
          </button>
        }
      />

      {errorMessage && (
        <ErrorAlert
          message={errorMessage}
          onRetry={() => void loadClaims()}
        />
      )}

      {/* Status Filter Bar */}
      <div
        role="tablist"
        aria-label="Filter status klaim tim"
        className="flex w-fit max-w-full flex-wrap items-center gap-1.5 rounded-[14px] bg-soft p-1.5"
      >
        {FILTER_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setStatusFilter(tab.key);
                setSelectedItemId(null);
              }}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors ${
                active ? "bg-pr text-ink" : "text-ink hover:bg-card/70"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  active ? "bg-card/90 text-ink" : "bg-card text-muted"
                }`}
              >
                {countsByStatus[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12" aria-busy="true">
          <div className="lg:col-span-7">
            <LoadingCardSkeleton rows={5} label="Memuat daftar klaim tim..." />
          </div>
          <div className="lg:col-span-5">
            <LoadingCardSkeleton rows={4} label="Memuat pratinjau bukti..." />
          </div>
        </div>
      ) : filteredClaims.length === 0 ? (
        <EmptyStateCard
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada klaim pada filter status ini"
          description={
            statusFilter === "all"
              ? "Pengajuan klaim biaya yang dikirim oleh karyawan akan muncul di halaman ini."
              : "Pilih tab Semua atau status lain untuk memeriksa antrean klaim tim."
          }
          action={
            statusFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className="inline-flex min-h-[44px] items-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                Tampilkan semua klaim
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Horizontal Selectable Claim Switcher */}
          <section
            aria-label="Daftar pilihan klaim"
            className="rounded-[18px] border border-line bg-card p-4"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold tracking-wider text-muted uppercase">
                Pilih Klaim ({filteredClaims.length})
              </h2>
              <span className="text-xs font-semibold text-muted">
                Geser untuk melihat klaim lainnya
              </span>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {filteredClaims.map((claim) => {
                const isSelected = activeClaim?.id === claim.id;
                const badge = STATUS_META[claim.status];
                return (
                  <button
                    key={claim.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedClaimId(claim.id);
                      setSelectedItemId(null);
                    }}
                    className={`flex min-h-[44px] min-w-[240px] shrink-0 flex-col gap-2 rounded-[14px] border p-3.5 text-left transition-colors ${
                      isSelected
                        ? "border-[#17110c] bg-soft"
                        : "border-ctrl-border bg-field hover:bg-soft/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-pr-text">
                        {claim.claim_number}
                      </span>
                      <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        name={claim.recipient?.full_name || claim.submitter?.full_name || "Karyawan"}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ink">
                          {claim.recipient?.full_name || claim.submitter?.full_name || "Karyawan"}
                        </p>
                        <p className="text-xs font-extrabold text-muted">
                          {formatRupiah(
                            claim.status === "pending"
                              ? claim.total_submitted
                              : claim.total_approved
                          )}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {activeClaim && (
            <div className="space-y-4">
              {activeClaim.claim_group_id &&
                claims.filter((c) => c.claim_group_id === activeClaim.claim_group_id).length > 1 && (
                  <section className="rounded-[16px] border border-amber-200 bg-amber-50/70 p-4 text-xs">
                    <p className="font-extrabold text-amber-950">
                      Klaim multi-penerima dalam 1 pekerjaan (1x klik Setuju berlaku untuk seluruh penerima, transfer tetap per rekening):
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {claims
                        .filter((c) => c.claim_group_id === activeClaim.claim_group_id)
                        .map((sib) => {
                          const recName =
                            sib.recipient?.full_name || sib.submitter?.full_name || "Karyawan";
                          const bank = sib.bank_snapshot;
                          const bankText = bank?.bank_account_number
                            ? `${bank.bank_name || "Bank"} · ${bank.bank_account_number} (${bank.bank_account_holder || recName})`
                            : "Rekening belum diisi di Profil";
                          return (
                            <button
                              key={sib.id}
                              type="button"
                              onClick={() => {
                                setSelectedClaimId(sib.id);
                                setSelectedItemId(null);
                              }}
                              className={`flex cursor-pointer flex-col gap-0.5 rounded-[12px] border p-2.5 text-left transition-colors ${
                                sib.id === activeClaim.id
                                  ? "border-pr bg-card"
                                  : "border-amber-200 bg-card/70 hover:bg-card"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-extrabold text-ink">{recName}</span>
                                <span className="font-extrabold text-pr-text">
                                  {formatRupiah(
                                    sib.status === "pending"
                                      ? sib.total_submitted
                                      : sib.total_approved || sib.total_submitted
                                  )}
                                </span>
                              </div>
                              <span className="text-[11px] text-muted">
                                {sib.claim_number} · {STATUS_META[sib.status].label}
                              </span>
                              <span className="text-[11px] font-semibold text-ink">
                                {bankText}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </section>
                )}

              {/* Employee Info Banner */}
              <section className="pas-stagger-in flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-line bg-card p-5">
                <div className="flex min-w-0 items-center gap-3.5">
                  <UserAvatar
                    name={activeClaim.recipient?.full_name || activeClaim.submitter?.full_name || "Karyawan"}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-pr-text">
                        {activeClaim.claim_number}
                      </span>
                      <StatusPill tone={STATUS_META[activeClaim.status].tone}>
                        {STATUS_META[activeClaim.status].label}
                      </StatusPill>
                    </div>
                    <h2 className="mt-1 truncate text-base font-extrabold text-ink">
                      {activeClaim.recipient?.full_name || activeClaim.submitter?.full_name || "Karyawan"}
                      {activeClaim.submitter?.jabatan
                        ? ` · ${activeClaim.submitter.jabatan}`
                        : ""}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted">
                      {activeClaim.schedule
                        ? `${activeClaim.schedule.title} · ${activeClaim.schedule.client_location} · ${formatDateTimeWIB(activeClaim.schedule.planned_start)}`
                        : `Pengeluaran umum · Diajukan ${formatDateTimeWIB(activeClaim.created_at)}`}
                    </p>
                  </div>
                </div>

                {activeClaim.schedule_id && (
                  <Link
                    to="/direktur/laporan-tim"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>Lihat work report</span>
                  </Link>
                )}
              </section>

              {/* Rekap Akumulasi Siap Transfer per Karyawan (lintas klaim approved) */}
              {(() => {
                const approvedClaims = claims.filter((c) => c.status === "approved");
                if (approvedClaims.length === 0) return null;
                const byEmp = new Map<
                  string,
                  { name: string; bank: string; total: number; count: number }
                >();
                for (const clm of approvedClaims) {
                  for (const it of clm.items || []) {
                    if (!it.is_approved) continue;
                    const pid = it.paid_by?.id || clm.submitted_by;
                    const name = it.paid_by?.full_name || clm.submitter?.full_name || "Karyawan";
                    const bankSrc = it.paid_by?.bank_account_number
                      ? it.paid_by
                      : clm.bank_snapshot || clm.submitter;
                    const bankText =
                      bankSrc?.bank_name && bankSrc?.bank_account_number
                        ? `${bankSrc.bank_name} · ${bankSrc.bank_account_number}`
                        : "Rekening belum lengkap";
                    const cur = byEmp.get(pid) || { name, bank: bankText, total: 0, count: 0 };
                    cur.total += Number(it.amount) || 0;
                    cur.count += 1;
                    byEmp.set(pid, cur);
                  }
                }
                const rows = Array.from(byEmp.values());
                if (rows.length === 0) return null;
                return (
                  <section className="rounded-[18px] border border-line bg-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink">
                          Rekap Akumulasi Siap Transfer per Karyawan
                        </h3>
                        <p className="text-[11px] text-muted">
                          Gabungan nominal dari seluruh klaim berstatus Siap Transfer agar pencairan cukup 1 kali per rekening.
                        </p>
                      </div>
                      <StatusPill tone="info">{rows.length} rekening tujuan</StatusPill>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {rows.map((r) => (
                        <div
                          key={r.name}
                          className="flex items-center justify-between gap-2 rounded-[12px] border border-line bg-field px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-extrabold text-ink">{r.name}</p>
                            <p className="truncate text-[11px] text-muted">{r.bank}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-extrabold text-ink">{formatRupiah(r.total)}</p>
                            <p className="text-[10px] text-muted">{r.count} item</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })()}

              {/* Split View: Left Review Panel + Right Receipt Preview Panel */}
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Left Panel */}
                <div className="space-y-4 rounded-[18px] border border-line bg-card p-5 lg:col-span-7">
                  {/* Bank Account Box */}
                  <div className="flex items-start gap-3 rounded-[14px] border border-line bg-field px-4 py-3 text-xs text-muted">
                    <Building2
                      className="mt-0.5 h-4 w-4 shrink-0 text-ink"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold tracking-wider text-muted uppercase">
                        Rekening Tujuan Karyawan
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-ink">
                        {activeBank?.bank_name && activeBank?.bank_account_number
                          ? `${activeBank.bank_name} · ${activeBank.bank_account_number} a.n. ${
                              activeBank.bank_account_holder ||
                              activeClaim.submitter?.full_name
                            }`
                          : "Rekening belum dilengkapi karyawan"}
                      </p>
                    </div>
                  </div>

                  {(() => {
                    const grouped = new Map<string, { name: string; bank: string; total: number }>();
                    for (const it of activeClaim.items || []) {
                      const pid = it.paid_by?.id || activeClaim.submitted_by;
                      const name = it.paid_by?.full_name || activeClaim.submitter?.full_name || "Karyawan";
                      const bankSrc = it.paid_by?.bank_account_number
                        ? it.paid_by
                        : activeClaim.bank_snapshot || activeClaim.submitter;
                      const bank =
                        bankSrc?.bank_name && bankSrc?.bank_account_number
                          ? `${bankSrc.bank_name} · ${bankSrc.bank_account_number}`
                          : "Rekening belum lengkap";
                      const prev = grouped.get(pid) || { name, bank, total: 0 };
                      prev.total += Number(it.amount) || 0;
                      grouped.set(pid, prev);
                    }
                    const splitRows = Array.from(grouped.values());
                    if (splitRows.length <= 1) return null;
                    return (
                      <div className="space-y-2 rounded-[14px] border border-line bg-field px-4 py-3 text-xs">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                          Pecahan Transfer per Karyawan ({splitRows.length} penerima)
                        </p>
                        <ul className="divide-y divide-line">
                          {splitRows.map((row) => (
                            <li key={row.name} className="flex items-center justify-between gap-2 py-1.5">
                              <div>
                                <span className="font-bold text-ink">{row.name}</span>
                                <span className="ml-2 text-[11px] text-muted">{row.bank}</span>
                              </div>
                              <span className="font-extrabold text-ink">{formatRupiah(row.total)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })()}

                  {/* Item Biaya List */}
                  <div>
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-extrabold tracking-wider text-muted uppercase">
                        Item biaya ({totalItemCount})
                      </h3>
                      <span className="text-xs text-muted">
                        Pilih item untuk melihat bukti struk di panel kanan
                      </span>
                    </div>

                    {/* Desktop Table (>= 768px) */}
                    <div className="hidden overflow-x-auto rounded-[14px] border border-line md:block">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-line bg-soft text-[11px] font-bold tracking-[0.05em] text-muted uppercase">
                            <th scope="col" className="py-2.5 pl-3 pr-2">
                              Pilih
                            </th>
                            <th scope="col" className="px-2 py-2.5">
                              Kategori & Keterangan
                            </th>
                            <th scope="col" className="px-2 py-2.5">
                              Tanggal
                            </th>
                            <th scope="col" className="px-2 py-2.5">
                              Bukti
                            </th>
                            <th scope="col" className="py-2.5 pl-2 pr-3 text-right">
                              Nominal
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {(activeClaim.items || []).map((item) => {
                            const isRowSelected = selectedItem?.id === item.id;
                            const isChecked = Boolean(activeCheckMap[item.id]);
                            return (
                              <tr
                                key={item.id}
                                className={
                                  isRowSelected ? "bg-soft/60" : "bg-card"
                                }
                              >
                                <td className="py-1.5 pl-2 pr-1">
                                  <label className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px]">
                                    <input
                                      type="checkbox"
                                      aria-label={`Setujui item ${item.description}`}
                                      disabled={activeClaim.status !== "pending"}
                                      checked={isChecked}
                                      onChange={() =>
                                        toggleItem(activeClaim.id, item.id)
                                      }
                                      className="pas-check"
                                    />
                                  </label>
                                </td>
                                <td className="px-2 py-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedItemId(item.id)}
                                    className="flex min-h-[44px] w-full flex-col justify-center rounded-[8px] px-1.5 py-1 text-left transition-colors hover:bg-soft/70"
                                  >
                                    <span className="font-bold text-ink">
                                      {item.category}
                                    </span>
                                    <span className="text-muted">
                                      {item.description}
                                    </span>
                                  </button>
                                </td>
                                <td className="whitespace-nowrap px-2 py-2 text-muted">
                                  {formatShortExpenseDate(item.expense_date)}
                                </td>
                                <td className="whitespace-nowrap px-2 py-2">
                                  {item.receipt_path ? (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedItemId(item.id)}
                                      className="inline-flex min-h-[44px] items-center gap-1 rounded-[8px] px-2 font-bold text-pr-text hover:bg-soft"
                                    >
                                      <Paperclip
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Struk</span>
                                    </button>
                                  ) : (
                                    <span className="px-2 text-muted">-</span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap py-2 pl-2 pr-3 text-right font-extrabold text-ink">
                                  {formatRupiah(item.amount)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Item Cards (< 768px) */}
                    <div className="space-y-2.5 md:hidden">
                      {(activeClaim.items || []).map((item) => {
                        const isRowSelected = selectedItem?.id === item.id;
                        const isChecked = Boolean(activeCheckMap[item.id]);
                        return (
                          <div
                            key={item.id}
                            className={`rounded-[14px] border p-3.5 transition-colors ${
                              isRowSelected
                                ? "border-[#17110c] bg-soft/60"
                                : "border-line bg-field"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 items-start gap-2">
                                <label className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px]">
                                  <input
                                    type="checkbox"
                                    aria-label={`Setujui item ${item.description}`}
                                    disabled={activeClaim.status !== "pending"}
                                    checked={isChecked}
                                    onChange={() =>
                                      toggleItem(activeClaim.id, item.id)
                                    }
                                    className="pas-check"
                                  />
                                </label>
                                <div className="min-w-0 pt-1">
                                  <p className="text-xs font-extrabold text-ink">
                                    {item.category}
                                  </p>
                                  <p className="mt-0.5 text-xs text-muted">
                                    {item.description}
                                  </p>
                                  <p className="mt-1 text-[11px] font-semibold text-muted">
                                    {formatShortExpenseDate(item.expense_date)}
                                  </p>
                                </div>
                              </div>
                              <p className="shrink-0 pt-1 text-sm font-extrabold text-ink">
                                {formatRupiah(item.amount)}
                              </p>
                            </div>
                            <div className="mt-2.5 flex justify-end border-t border-line pt-2">
                              <button
                                type="button"
                                onClick={() => setSelectedItemId(item.id)}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft"
                              >
                                <Paperclip
                                  className="h-3.5 w-3.5 text-pr-text"
                                  aria-hidden="true"
                                />
                                <span>
                                  {item.receipt_path
                                    ? "Pratinjau struk"
                                    : "Tanpa lampiran"}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Director Note Input (pending) */}
                  {activeClaim.status === "pending" && (
                    <div>
                      <label
                        htmlFor={`note-${activeClaim.id}`}
                        className="block text-xs font-bold text-ink"
                      >
                        Catatan untuk karyawan
                      </label>
                      <textarea
                        id={`note-${activeClaim.id}`}
                        rows={2}
                        aria-describedby={
                          noteErrorByClaim[activeClaim.id]
                            ? `note-err-${activeClaim.id}`
                            : undefined
                        }
                        value={notesByClaim[activeClaim.id] || ""}
                        onChange={(e) => {
                          setNotesByClaim((prev) => ({
                            ...prev,
                            [activeClaim.id]: e.target.value,
                          }));
                          if (noteErrorByClaim[activeClaim.id]) {
                            setNoteErrorByClaim((prev) => ({
                              ...prev,
                              [activeClaim.id]: "",
                            }));
                          }
                        }}
                        placeholder="Catatan persetujuan atau alasan penolakan (wajib jika menolak)..."
                        className="mt-1.5 w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2.5 text-sm text-ink placeholder:text-placeholder"
                      />
                      {noteErrorByClaim[activeClaim.id] && (
                        <p
                          id={`note-err-${activeClaim.id}`}
                          className="mt-1 text-xs font-semibold text-nt"
                        >
                          {noteErrorByClaim[activeClaim.id]}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Summary Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-field px-4 py-3.5">
                    <div>
                      <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                        {activeClaim.status === "pending"
                          ? `DISETUJUI ${approvedCount} DARI ${totalItemCount} ITEM`
                          : "RINGKASAN NOMINAL"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        Total diajukan:{" "}
                        <strong className="text-ink">
                          {formatRupiah(activeClaim.total_submitted)}
                        </strong>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-bold text-muted">
                        Total disetujui
                      </p>
                      <p className="text-xl font-extrabold text-ink">
                        {formatRupiah(
                          activeClaim.status === "pending"
                            ? dynamicTotal
                            : activeClaim.total_approved
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons by Status */}
                  {activeClaim.status === "pending" && (
                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={busyId === activeClaim.id}
                        onClick={() =>
                          void handleReview(activeClaim, "rejected")
                        }
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[#9a1b1b]/25 bg-err px-4 py-2 text-xs font-bold text-nt transition-colors hover:bg-[#fbd0d0] disabled:opacity-50"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                        <span>Tolak</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === activeClaim.id}
                        onClick={() =>
                          void handleReview(activeClaim, "approved")
                        }
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-ok-btn px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-ok-btn-hover disabled:opacity-50"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {busyId === activeClaim.id
                            ? "Menyimpan..."
                            : "Setujui klaim"}
                        </span>
                      </button>
                    </div>
                  )}

                  {activeClaim.status === "approved" && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-soft/60 px-4 py-3.5">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink">
                          Klaim sudah disetujui dan siap ditransfer ke rekening karyawan.
                        </p>
                        {activeClaim.director_note && (
                          <p className="mt-0.5 text-xs text-muted">
                            Catatan Direktur: {activeClaim.director_note}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openTransferModal(activeClaim)}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                      >
                        <Banknote className="h-4 w-4" aria-hidden="true" />
                        <span>Transfer</span>
                      </button>
                    </div>
                  )}

                  {activeClaim.status === "claimed" && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#0d5a2c]/20 bg-ok px-4 py-3.5 text-xs text-okt">
                      <div>
                        <p className="font-extrabold">
                          Status terkunci (Claimed). Bukti transfer tersimpan privat.
                        </p>
                        {activeClaim.transfer_at && (
                          <p className="mt-0.5 font-semibold">
                            Ditransfer pada:{" "}
                            {formatDateTimeWIB(activeClaim.transfer_at)}
                          </p>
                        )}
                      </div>
                      {activeClaim.transfer_proof_path && (
                        <button
                          type="button"
                          onClick={() =>
                            void openPrivateAttachment(
                              "transfer-proofs",
                              activeClaim.transfer_proof_path!
                            )
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[#0d5a2c]/25 bg-card px-3.5 py-2 font-bold text-okt hover:bg-field"
                        >
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Lihat bukti transfer</span>
                        </button>
                      )}
                    </div>
                  )}

                  {activeClaim.status === "rejected" && (
                    <div className="rounded-[14px] border border-[#9a1b1b]/20 bg-err px-4 py-3.5 text-xs text-nt">
                      <p className="font-extrabold">Klaim ditolak</p>
                      <p className="mt-1">
                        {activeClaim.rejection_note ||
                          activeClaim.director_note ||
                          "Tidak ada catatan penolakan."}
                      </p>
                    </div>
                  )}
                </div>

                {/* Right Sticky Panel: Receipt Preview */}
                <aside
                  aria-label="Pratinjau bukti struk"
                  className="rounded-[18px] border border-line bg-card p-5 lg:sticky lg:top-6 lg:col-span-5"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-extrabold text-ink">
                        Bukti ·{" "}
                        {selectedItem
                          ? selectedItem.description
                          : "Pilih item biaya"}
                      </h3>
                      {selectedItem && (
                        <p className="mt-0.5 text-xs text-muted">
                          {selectedItem.category} ·{" "}
                          {formatShortExpenseDate(selectedItem.expense_date)} ·{" "}
                          {formatRupiah(selectedItem.amount)}
                        </p>
                      )}
                    </div>
                    {selectedItem?.receipt_path && (
                      <button
                        type="button"
                        onClick={() =>
                          void openPrivateAttachment(
                            "receipts-and-reports",
                            selectedItem.receipt_path!
                          )
                        }
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-field px-3 py-1.5 text-xs font-bold text-pr-text transition-colors hover:bg-soft"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>Buka</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-4">
                    {!selectedItem ? (
                      <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-ctrl-border bg-field px-4 py-12 text-center">
                        <ImageIcon
                          className="h-8 w-8 text-muted"
                          aria-hidden="true"
                        />
                        <p className="mt-2 text-xs font-semibold text-muted">
                          Pilih salah satu item biaya untuk menampilkan bukti struk.
                        </p>
                      </div>
                    ) : !selectedItem.receipt_path ? (
                      <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-ctrl-border bg-field px-4 py-12 text-center">
                        <FileText
                          className="h-8 w-8 text-muted"
                          aria-hidden="true"
                        />
                        <p className="mt-2 text-xs font-semibold text-muted">
                          Item ini tidak memiliki lampiran bukti struk.
                        </p>
                      </div>
                    ) : loadingPreviewPath === selectedItem.receipt_path ? (
                      <div
                        role="status"
                        className="flex h-64 items-center justify-center rounded-[14px] border border-line bg-field"
                      >
                        <p className="text-xs font-semibold text-muted">
                          Memuat pratinjau bukti...
                        </p>
                      </div>
                    ) : previewError || previewImageError ? (
                      <div className="rounded-[14px] border border-[#9a1b1b]/20 bg-err p-5 text-center">
                        <AlertCircle
                          className="mx-auto h-6 w-6 text-nt"
                          aria-hidden="true"
                        />
                        <p className="mt-2 text-xs font-bold text-nt">
                          {previewError || "Gagal menampilkan gambar bukti struk."}
                        </p>
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void fetchPreviewUrl(selectedItem.receipt_path!)
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[#9a1b1b]/25 bg-card px-3.5 py-2 text-xs font-bold text-nt hover:bg-field"
                          >
                            <RefreshCw
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Muat ulang bukti</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void openPrivateAttachment(
                                "receipts-and-reports",
                                selectedItem.receipt_path!
                              )
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3.5 py-2 text-xs font-bold text-ink hover:bg-soft"
                          >
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Buka file</span>
                          </button>
                        </div>
                      </div>
                    ) : signedUrls[selectedItem.receipt_path] ? (
                      isPdfPath(selectedItem.receipt_path) ? (
                        <div className="space-y-3 rounded-[14px] border border-line bg-field p-6 text-center">
                          <FileText
                            className="mx-auto h-10 w-10 text-pr-text"
                            aria-hidden="true"
                          />
                          <p className="text-xs font-extrabold text-ink">
                            Dokumen PDF Terlampir
                          </p>
                          <p className="truncate text-xs text-muted">
                            {selectedItem.receipt_path.split("/").pop()}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              void openPrivateAttachment(
                                "receipts-and-reports",
                                selectedItem.receipt_path!
                              )
                            }
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                          >
                            <ExternalLink
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            <span>Buka PDF di tab baru</span>
                          </button>
                        </div>
                      ) : (
                        <div className="overflow-hidden rounded-[14px] border border-line bg-field">
                          <img
                            key={selectedItem.receipt_path}
                            src={signedUrls[selectedItem.receipt_path]}
                            alt={`Bukti struk ${selectedItem.description}`}
                            onError={() => setPreviewImageError(true)}
                            className="max-h-[420px] w-full object-contain"
                          />
                        </div>
                      )
                    ) : null}
                  </div>
                </aside>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Transfer Confirmation Modal (480px) */}
      <AppModal
        open={Boolean(transferClaim)}
        onClose={() => setTransferClaim(null)}
        title="Konfirmasi transfer"
        subtitle={
          transferClaim
            ? `${transferClaim.claim_number} · ${transferClaim.submitter?.full_name || "Karyawan"}`
            : undefined
        }
        maxWidthClass="max-w-[480px]"
      >
        {transferClaim && (
          <form onSubmit={handleConfirmTransfer} className="space-y-4">
            <p className="text-xs text-muted">
              Transfer lewat internet banking, lalu tandai di sini beserta bukti.
            </p>

            {transferModalError && (
              <div
                role="alert"
                className="rounded-[12px] border border-[#9a1b1b]/20 bg-err px-3.5 py-2.5 text-xs font-semibold text-nt"
              >
                {transferModalError}
              </div>
            )}

            {/* REKENING TUJUAN & NOMINAL Box */}
            <div className="space-y-3 rounded-[14px] border border-line bg-field p-4">
              <div>
                <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  REKENING TUJUAN
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  {transferBank?.bank_name && transferAccountNumber ? (
                    <>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-ink">
                          {transferBank.bank_name} · {transferAccountNumber}
                        </p>
                        <p className="text-xs text-muted">
                          a.n.{" "}
                          {transferBank.bank_account_holder ||
                            transferClaim.submitter?.full_name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyValue(
                            transferAccountNumber,
                            "Nomor rekening"
                          )
                        }
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Salin rekening</span>
                      </button>
                    </>
                  ) : (
                    <p className="text-xs font-semibold text-nt">
                      Rekening belum dilengkapi karyawan
                    </p>
                  )}
                </div>
              </div>

              <div className="border-t border-line pt-3">
                <p className="text-[11px] font-extrabold tracking-wider text-muted uppercase">
                  NOMINAL
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xl font-extrabold text-ink">
                    {formatRupiah(transferClaim.total_approved)}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyValue(
                        String(transferClaim.total_approved),
                        "Nominal transfer"
                      )
                    }
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Salin nominal</span>
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="transfer-datetime"
                className="block text-xs font-bold text-ink"
              >
                Tanggal & jam transfer (WIB)
              </label>
              <input
                id="transfer-datetime"
                type="datetime-local"
                required
                value={transferAt}
                onChange={(e) => setTransferAt(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink"
              />
            </div>

            <div>
              <label
                htmlFor="transfer-proof-file"
                className="block text-xs font-bold text-ink"
              >
                Bukti transfer (Wajib, JPG/PNG/WEBP/PDF maks 3 MB)
              </label>
              <div className="mt-1.5 rounded-[14px] border border-dashed border-ctrl-border bg-field p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <Upload
                    className="h-4 w-4 shrink-0 text-pr-text"
                    aria-hidden="true"
                  />
                  <input
                    id="transfer-proof-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={uploadingProof}
                    onChange={(e) => void handleProofUpload(e)}
                    className="block min-h-[44px] flex-1 cursor-pointer py-1.5 text-xs text-muted file:mr-3 file:min-h-[36px] file:cursor-pointer file:rounded-[10px] file:border-0 file:bg-pr file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-ink hover:file:bg-pr-hover"
                  />
                </div>
                {uploadingProof && (
                  <p className="mt-2 text-xs font-semibold text-muted">
                    Mengunggah bukti transfer...
                  </p>
                )}
                {transferProofPath && (
                  <p className="mt-2 text-xs font-bold text-okt">
                    Bukti terunggah: {transferProofPath.split("/").pop()}
                  </p>
                )}
              </div>
            </div>

            {/* Lock Notice */}
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#0d5a2c]/20 bg-ok px-4 py-3 text-xs text-okt">
              <p className="font-semibold">
                Setelah dikirim, status klaim terkunci menjadi{" "}
                <strong>Claimed</strong> dan karyawan diberi tahu.
              </p>
              <MascotSprite frame="m2" size="sm" />
            </div>

            <div className="flex flex-wrap justify-end gap-2.5 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setTransferClaim(null)}
                className="inline-flex min-h-[44px] items-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  !transferProofPath ||
                  uploadingProof ||
                  busyId === transferClaim.id
                }
                className="inline-flex min-h-[44px] items-center rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
              >
                {busyId === transferClaim.id
                  ? "Menyimpan..."
                  : "Tandai sudah ditransfer"}
              </button>
            </div>
          </form>
        )}
      </AppModal>

      <ToastBanner
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />
      <AppModal
        open={Boolean(missingBankWarning)}
        onClose={() => setMissingBankWarning(null)}
        title="Nomor Rekening Karyawan Belum Diisi"
        subtitle="Diperlukan agar proses transfer reimbursement tepat tujuan"
        maxWidthClass="max-w-md"
      >
        {missingBankWarning && (
          <div className="space-y-4">
            <div className="rounded-[12px] border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950">
              <p className="font-extrabold">
                {missingBankWarning.names.join(", ")} belum ada nomor rekening di Profil.
              </p>
              <p className="mt-1">
                Harap hubungi{" "}
                <strong>{missingBankWarning.names.join(", ")}</strong> tersebut untuk
                melengkapi nomor rekening di menu Profil sebelum pencairan dana dilakukan.
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setMissingBankWarning(null)}
                className="min-h-[40px] cursor-pointer rounded-[10px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
              >
                Tutup
              </button>
              {missingBankWarning.action === "approve" && (
                <button
                  type="button"
                  onClick={() => {
                    const target = missingBankWarning.claim;
                    setMissingBankWarning(null);
                    void handleReview(target, "approved", true);
                  }}
                  className="min-h-[40px] cursor-pointer rounded-[10px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover"
                >
                  Tetap Setujui (Transfer Menyusul)
                </button>
              )}
            </div>
          </div>
        )}
      </AppModal>
    </div>
  );
}
