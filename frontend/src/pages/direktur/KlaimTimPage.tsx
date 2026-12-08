import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Banknote,
  Building2,
  Check,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { AppModal } from "../../components/ui/AppModal";
import { StatusPill } from "../../components/ui/StatusPill";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { apiRequest } from "../../lib/api";
import { formatDateTimeWIB } from "../../lib/date";
import { formatRupiah, toLocalDateTimeInput } from "../../lib/format";
import { openPrivateAttachment, uploadPrivateAttachment } from "../../lib/storage";
import type { ClaimItemRow, ClaimStatus, ExpenseClaimItem } from "../../types/api";

type StatusFilter = "all" | ClaimStatus;

const STATUS_META: Record<
  ClaimStatus,
  { label: string; tone: "warning" | "info" | "success" | "danger" }
> = {
  pending: { label: "Menunggu", tone: "warning" },
  approved: { label: "Siap Transfer", tone: "info" },
  claimed: { label: "Claimed", tone: "success" },
  rejected: { label: "Ditolak", tone: "danger" },
};

function isPdfPath(path: string): boolean {
  return path.toLowerCase().endsWith(".pdf");
}

export function KlaimTimPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialClaimId = searchParams.get("claimId");
  const initialAction = searchParams.get("action");

  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(initialClaimId);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Per-claim item checkboxes & director notes
  const [checkedByClaim, setCheckedByClaim] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [notesByClaim, setNotesByClaim] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Receipt preview signed URL state
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingPreviewPath, setLoadingPreviewPath] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Transfer Confirmation Modal (Page 11)
  const [transferClaim, setTransferClaim] = useState<ExpenseClaimItem | null>(null);
  const [transferAt, setTransferAt] = useState("");
  const [transferProofPath, setTransferProofPath] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [transferModalError, setTransferModalError] = useState<string | null>(null);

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

  const filteredClaims = useMemo(() => {
    if (statusFilter === "all") return claims;
    return claims.filter((c) => c.status === statusFilter);
  }, [claims, statusFilter]);

  // Keep selectedClaimId synced with available claims
  useEffect(() => {
    if (filteredClaims.length === 0) {
      setSelectedClaimId(null);
      return;
    }
    if (selectedClaimId && filteredClaims.some((c) => c.id === selectedClaimId)) {
      return;
    }
    if (initialClaimId && filteredClaims.some((c) => c.id === initialClaimId)) {
      setSelectedClaimId(initialClaimId);
      return;
    }
    const firstPending = filteredClaims.find((c) => c.status === "pending");
    setSelectedClaimId(firstPending ? firstPending.id : filteredClaims[0].id);
  }, [filteredClaims, selectedClaimId, initialClaimId]);

  const activeClaim = useMemo(
    () => filteredClaims.find((c) => c.id === selectedClaimId) || null,
    [filteredClaims, selectedClaimId]
  );

  // Auto-open transfer modal if navigated with ?action=transfer
  useEffect(() => {
    if (
      initialAction === "transfer" &&
      activeClaim &&
      activeClaim.id === initialClaimId &&
      activeClaim.status === "approved"
    ) {
      openTransferModal(activeClaim);
      const next = new URLSearchParams(searchParams);
      next.delete("action");
      setSearchParams(next, { replace: true });
    }
  }, [initialAction, initialClaimId, activeClaim, searchParams, setSearchParams]);

  // Select default item when active claim changes
  useEffect(() => {
    if (!activeClaim || !activeClaim.items || activeClaim.items.length === 0) {
      setSelectedItemId(null);
      return;
    }
    const exists = activeClaim.items.some((it) => it.id === selectedItemId);
    if (!exists) {
      const firstWithReceipt = activeClaim.items.find((it) => Boolean(it.receipt_path));
      setSelectedItemId(
        firstWithReceipt ? firstWithReceipt.id : activeClaim.items[0].id
      );
    }
  }, [activeClaim, selectedItemId]);

  const selectedItem: ClaimItemRow | null = useMemo(() => {
    if (!activeClaim || !selectedItemId) return null;
    return (activeClaim.items || []).find((it) => it.id === selectedItemId) || null;
  }, [activeClaim, selectedItemId]);

  // Fetch signed URL for selected item's receipt preview
  const fetchPreviewUrl = useCallback(async (path: string) => {
    setLoadingPreviewPath(path);
    setPreviewError(null);
    try {
      const params = new URLSearchParams({
        bucket: "receipts-and-reports",
        path,
      });
      const res = await apiRequest<{ data: { signed_url: string } }>(
        `/api/storage/signed-url?${params.toString()}`
      );
      if (res.data?.signed_url) {
        setSignedUrls((prev) => ({ ...prev, [path]: res.data.signed_url }));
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
      return;
    }
    if (signedUrls[path]) {
      setPreviewError(null);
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
    decision: "approved" | "rejected"
  ) {
    const note = (notesByClaim[claim.id] || "").trim();
    if (decision === "rejected" && !note) {
      setErrorMessage("Catatan atau alasan penolakan wajib diisi saat menolak klaim.");
      return;
    }

    const checkMap = checkedByClaim[claim.id] || {};
    const approvedItemIds = (claim.items || [])
      .filter((it) => checkMap[it.id])
      .map((it) => it.id);

    if (decision === "approved" && approvedItemIds.length === 0) {
      setErrorMessage("Centang minimal satu item biaya untuk menyetujui klaim.");
      return;
    }

    setBusyId(claim.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/claims/${claim.id}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            decision,
            approved_item_ids: decision === "approved" ? approvedItemIds : undefined,
            director_note: note || undefined,
            rejection_note: decision === "rejected" ? note : undefined,
          }),
        }
      );
      setSuccessMessage(res.message);
      await loadClaims();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal memproses tinjauan klaim."
      );
    } finally {
      setBusyId(null);
    }
  }

  function openTransferModal(claim: ExpenseClaimItem) {
    setTransferClaim(claim);
    setTransferAt(toLocalDateTimeInput(new Date().toISOString()));
    setTransferProofPath("");
    setTransferModalError(null);
  }

  async function handleProofUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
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
        err instanceof Error ? err.message : "Gagal mengunggah bukti transfer."
      );
    } finally {
      setUploadingProof(false);
      event.target.value = "";
    }
  }

  async function handleConfirmTransfer(event: FormEvent) {
    event.preventDefault();
    if (!transferClaim) return;
    setBusyId(transferClaim.id);
    setTransferModalError(null);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/claims/${transferClaim.id}/transfer`,
        {
          method: "PATCH",
          body: JSON.stringify({
            transfer_at: new Date(transferAt).toISOString(),
            transfer_proof_path: transferProofPath,
          }),
        }
      );
      setTransferClaim(null);
      setSuccessMessage(res.message);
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

  const activeCheckMap = activeClaim ? checkedByClaim[activeClaim.id] || {} : {};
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

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
            Klaim & Transfer Tim
          </h1>
          <p className="mt-0.5 text-xs text-[#57534E]">
            Centang item biaya yang sah, tinjau bukti struk, lalu unggah bukti transfer untuk mengunci status Claimed.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadClaims()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F5F1EC] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat ulang
          </button>
          <img
            src="/mascots/tinjau-klaim.png"
            alt="Maskot PT Putra Artha Solusindo"
            width={64}
            height={64}
            className="hidden h-16 w-16 shrink-0 object-contain sm:block"
          />
        </div>
      </div>

      {/* Feedback banners */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadClaims()}
            className="cursor-pointer rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C]"
          >
            Coba lagi
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#047857]"
        >
          {successMessage}
        </div>
      )}

      {/* Status Filter Bar */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter status klaim">
        {(
          [
            { key: "all", label: `Semua (${countsByStatus.all})` },
            { key: "pending", label: `Menunggu (${countsByStatus.pending})` },
            { key: "approved", label: `Siap Transfer (${countsByStatus.approved})` },
            { key: "claimed", label: `Claimed (${countsByStatus.claimed})` },
            { key: "rejected", label: `Ditolak (${countsByStatus.rejected})` },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(tab.key)}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-[#C2410C] text-white"
                  : "border border-[#E7E0D8] bg-white text-[#57534E] hover:bg-[#F5F1EC] hover:text-[#1C1917]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-xl border border-[#E7E0D8] bg-white lg:col-span-7" />
          <div className="h-80 animate-pulse rounded-xl border border-[#E7E0D8] bg-white lg:col-span-5" />
        </div>
      ) : filteredClaims.length === 0 ? (
        <div className="rounded-xl border border-[#E7E0D8] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            Belum ada pengajuan klaim biaya untuk filter ini.
          </p>
          <p className="mt-1 text-xs text-[#78716C]">
            Pilih filter status lain atau tunggu karyawan mengajukan klaim baru.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Selectable Claim Switcher */}
          <div className="rounded-xl border border-[#E7E0D8] bg-white p-3">
            <p className="px-1 text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
              Pilih Klaim ({filteredClaims.length})
            </p>
            <div className="mt-2 flex gap-2.5 overflow-x-auto pb-1">
              {filteredClaims.map((claim) => {
                const isSelected = activeClaim?.id === claim.id;
                const badge = STATUS_META[claim.status];
                return (
                  <button
                    key={claim.id}
                    type="button"
                    onClick={() => setSelectedClaimId(claim.id)}
                    className={`flex min-w-[230px] shrink-0 cursor-pointer flex-col gap-1.5 rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? "border-[#EA580C] bg-[#FFF7ED]"
                        : "border-[#E7E0D8] bg-[#FAF8F6] hover:bg-[#F5F1EC]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#9A3412]">
                        {claim.claim_number}
                      </span>
                      <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                    </div>
                    <div className="flex items-center gap-2">
                      <UserAvatar
                        name={claim.submitter?.full_name || "Karyawan"}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#1C1917]">
                          {claim.submitter?.full_name || "Karyawan"}
                        </p>
                        <p className="text-[11px] font-semibold text-[#57534E]">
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
          </div>

          {/* Split View: Left Review Panel + Right Receipt Preview Panel */}
          {activeClaim && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
              {/* Left Panel: Claim Details + Item Biaya + Actions */}
              <div className="space-y-4 rounded-xl border border-[#E7E0D8] bg-white p-4 lg:col-span-7">
                {/* Claim Header */}
                <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#E7E0D8] pb-3">
                  <div className="flex items-start gap-3">
                    <UserAvatar
                      name={activeClaim.submitter?.full_name || "Karyawan"}
                      size="md"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#C2410C]">
                          {activeClaim.claim_number}
                        </span>
                        <StatusPill tone={STATUS_META[activeClaim.status].tone}>
                          {STATUS_META[activeClaim.status].label}
                        </StatusPill>
                      </div>
                      <h2 className="mt-1 text-base font-bold text-[#1C1917]">
                        {activeClaim.submitter?.full_name || "Karyawan"}
                        {activeClaim.submitter?.jabatan
                          ? ` · ${activeClaim.submitter.jabatan}`
                          : ""}
                      </h2>
                      {activeClaim.schedule && (
                        <p className="mt-0.5 text-xs text-[#57534E]">
                          Jadwal: {activeClaim.schedule.title} (
                          {activeClaim.schedule.client_location})
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bank Account Box */}
                <div className="flex items-start gap-2.5 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-3.5 py-2.5 text-xs text-[#57534E]">
                  <Building2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#78716C]"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-semibold text-[#1C1917]">
                      Rekening Tujuan:{" "}
                    </span>
                    {activeBank?.bank_name && activeBank?.bank_account_number
                      ? `${activeBank.bank_name} · ${activeBank.bank_account_number} a.n. ${
                          activeBank.bank_account_holder ||
                          activeClaim.submitter?.full_name
                        }`
                      : "Belum dilengkapi karyawan"}
                  </div>
                </div>

                {/* Item Biaya Table */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold tracking-wider text-[#57534E] uppercase">
                      Item biaya
                    </h3>
                    <span className="text-[11px] text-[#78716C]">
                      Klik baris untuk melihat bukti di panel kanan
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#E7E0D8]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E7E0D8] bg-[#F5F1EC] text-[#57534E]">
                          <th className="py-2.5 pl-3 pr-2">Pilih</th>
                          <th className="px-2 py-2.5">Kategori & Keterangan</th>
                          <th className="px-2 py-2.5">Tanggal</th>
                          <th className="px-2 py-2.5">Bukti</th>
                          <th className="py-2.5 pl-2 pr-3 text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E0D8]">
                        {(activeClaim.items || []).map((item) => {
                          const isRowSelected = selectedItem?.id === item.id;
                          const isChecked = Boolean(activeCheckMap[item.id]);
                          return (
                            <tr
                              key={item.id}
                              onClick={() => setSelectedItemId(item.id)}
                              className={`cursor-pointer transition ${
                                isRowSelected
                                  ? "bg-[#FFF7ED]"
                                  : "bg-white hover:bg-[#FAF8F6]"
                              }`}
                            >
                              <td
                                className="py-2.5 pl-3 pr-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`Setujui item ${item.description}`}
                                  disabled={activeClaim.status !== "pending"}
                                  checked={isChecked}
                                  onChange={() =>
                                    toggleItem(activeClaim.id, item.id)
                                  }
                                  className="h-4 w-4 cursor-pointer accent-[#C2410C] disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="px-2 py-2.5">
                                <p className="font-semibold text-[#1C1917]">
                                  {item.category}
                                </p>
                                <p className="text-[#57534E]">{item.description}</p>
                              </td>
                              <td className="whitespace-nowrap px-2 py-2.5 text-[#57534E]">
                                {item.expense_date}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2.5">
                                {item.receipt_path ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-[#C2410C]">
                                    <Paperclip className="h-3 w-3" aria-hidden="true" />
                                    Struk
                                  </span>
                                ) : (
                                  <span className="text-[#78716C]">-</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap py-2.5 pl-2 pr-3 text-right font-semibold text-[#1C1917]">
                                {formatRupiah(item.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Director Note Input (pending) */}
                {activeClaim.status === "pending" && (
                  <div>
                    <label
                      htmlFor={`note-${activeClaim.id}`}
                      className="block text-xs font-semibold text-[#1C1917]"
                    >
                      Catatan untuk karyawan
                    </label>
                    <input
                      id={`note-${activeClaim.id}`}
                      type="text"
                      value={notesByClaim[activeClaim.id] || ""}
                      onChange={(e) =>
                        setNotesByClaim((prev) => ({
                          ...prev,
                          [activeClaim.id]: e.target.value,
                        }))
                      }
                      placeholder="Catatan Direktur atau alasan penolakan (wajib jika menolak)..."
                      className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none"
                    />
                  </div>
                )}

                {/* Summary Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] px-4 py-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-[#78716C] uppercase">
                      {activeClaim.status === "pending"
                        ? `DISETUJUI ${approvedCount} DARI ${totalItemCount} ITEM`
                        : "RINGKASAN NOMINAL"}
                    </p>
                    <p className="mt-0.5 text-xs text-[#57534E]">
                      Total diajukan: {formatRupiah(activeClaim.total_submitted)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-medium text-[#78716C]">
                      Total disetujui
                    </p>
                    <p className="text-lg font-bold text-[#1C1917]">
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
                      onClick={() => void handleReview(activeClaim, "rejected")}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-xs font-semibold text-[#B91C1C] transition hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Tolak
                    </button>
                    <button
                      type="button"
                      disabled={busyId === activeClaim.id}
                      onClick={() => void handleReview(activeClaim, "approved")}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {busyId === activeClaim.id
                        ? "Menyimpan..."
                        : "Setujui klaim"}
                    </button>
                  </div>
                )}

                {activeClaim.status === "approved" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3">
                    <p className="text-xs font-medium text-[#9A3412]">
                      Klaim sudah disetujui dan siap ditransfer ke rekening karyawan.
                    </p>
                    <button
                      type="button"
                      onClick={() => openTransferModal(activeClaim)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#9A3412]"
                    >
                      <Banknote className="h-4 w-4" aria-hidden="true" />
                      Transfer
                    </button>
                  </div>
                )}

                {activeClaim.status === "claimed" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs text-[#047857]">
                    <div>
                      <p className="font-semibold">
                        Status terkunci (Claimed). Bukti transfer tersimpan privat.
                      </p>
                      {activeClaim.transfer_at && (
                        <p className="mt-0.5 text-[#047857]">
                          Ditransfer pada: {formatDateTimeWIB(activeClaim.transfer_at)}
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
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-white px-3 py-1.5 font-semibold text-[#047857] hover:bg-[#ECFDF5]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Lihat bukti transfer
                      </button>
                    )}
                  </div>
                )}

                {activeClaim.status === "rejected" && (
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]">
                    <p className="font-semibold">Klaim ditolak</p>
                    <p className="mt-1">
                      {activeClaim.rejection_note ||
                        activeClaim.director_note ||
                        "Tidak ada catatan penolakan."}
                    </p>
                  </div>
                )}
              </div>

              {/* Right Panel: Receipt Preview (Bukti · [Nama Item]) */}
              <div className="rounded-xl border border-[#E7E0D8] bg-white p-4 lg:sticky lg:top-6 lg:col-span-5">
                <div className="flex items-start justify-between gap-2 border-b border-[#E7E0D8] pb-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#1C1917]">
                      Bukti ·{" "}
                      {selectedItem ? selectedItem.description : "Pilih item biaya"}
                    </h3>
                    {selectedItem && (
                      <p className="mt-0.5 text-xs text-[#78716C]">
                        {selectedItem.category} · {selectedItem.expense_date} ·{" "}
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
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E7E0D8] bg-[#FAF8F6] px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#F5F1EC]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Buka
                    </button>
                  )}
                </div>

                <div className="mt-4">
                  {!selectedItem ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6CCC2] bg-[#FAF8F6] px-4 py-12 text-center">
                      <ImageIcon
                        className="h-8 w-8 text-[#78716C]"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-xs font-medium text-[#57534E]">
                        Pilih salah satu item biaya untuk menampilkan bukti struk.
                      </p>
                    </div>
                  ) : !selectedItem.receipt_path ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6CCC2] bg-[#FAF8F6] px-4 py-12 text-center">
                      <FileText
                        className="h-8 w-8 text-[#78716C]"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-xs font-medium text-[#57534E]">
                        Item ini tidak memiliki lampiran bukti struk.
                      </p>
                    </div>
                  ) : loadingPreviewPath === selectedItem.receipt_path ? (
                    <div className="flex h-64 items-center justify-center rounded-xl border border-[#E7E0D8] bg-[#FAF8F6]">
                      <p className="text-xs text-[#78716C]">
                        Memuat pratinjau bukti...
                      </p>
                    </div>
                  ) : previewError ? (
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-center">
                      <p className="text-xs text-[#B91C1C]">{previewError}</p>
                      <button
                        type="button"
                        onClick={() =>
                          void fetchPreviewUrl(selectedItem.receipt_path!)
                        }
                        className="mt-2.5 cursor-pointer rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C]"
                      >
                        Muat ulang bukti
                      </button>
                    </div>
                  ) : signedUrls[selectedItem.receipt_path] ? (
                    isPdfPath(selectedItem.receipt_path) ? (
                      <div className="space-y-3 rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-6 text-center">
                        <FileText
                          className="mx-auto h-10 w-10 text-[#C2410C]"
                          aria-hidden="true"
                        />
                        <p className="text-xs font-semibold text-[#1C1917]">
                          Dokumen PDF Terlampir
                        </p>
                        <p className="truncate text-[11px] text-[#78716C]">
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
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9A3412]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Buka PDF di tab baru
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-[#E7E0D8] bg-[#FAF8F6]">
                        <img
                          src={signedUrls[selectedItem.receipt_path]}
                          alt={`Bukti struk ${selectedItem.description}`}
                          className="max-h-[420px] w-full object-contain"
                        />
                      </div>
                    )
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Transfer Confirmation Modal (Page 11) */}
      <AppModal
        open={Boolean(transferClaim)}
        onClose={() => setTransferClaim(null)}
        title={
          transferClaim
            ? `Konfirmasi Transfer ${transferClaim.claim_number}`
            : "Konfirmasi Transfer"
        }
        subtitle={
          transferClaim
            ? `Pencairan klaim untuk ${transferClaim.submitter?.full_name || "Karyawan"}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {transferClaim && (
          <form onSubmit={handleConfirmTransfer} className="space-y-4">
            {transferModalError && (
              <div
                role="alert"
                className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
              >
                {transferModalError}
              </div>
            )}

            {/* 2 Info Boxes: REKENING TUJUAN & NOMINAL */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-3.5">
                <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                  REKENING TUJUAN
                </p>
                {transferBank?.bank_name && transferBank?.bank_account_number ? (
                  <>
                    <p className="mt-1 text-sm font-bold text-[#1C1917]">
                      {transferBank.bank_name} · {transferBank.bank_account_number}
                    </p>
                    <p className="mt-0.5 text-xs text-[#57534E]">
                      a.n.{" "}
                      {transferBank.bank_account_holder ||
                        transferClaim.submitter?.full_name}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-xs font-medium text-[#B91C1C]">
                    Rekening belum dilengkapi karyawan
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#E7E0D8] bg-[#FAF8F6] p-3.5">
                <p className="text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
                  NOMINAL
                </p>
                <p className="mt-1 text-xl font-bold text-[#C2410C]">
                  {formatRupiah(transferClaim.total_approved)}
                </p>
                <p className="mt-0.5 text-xs text-[#57534E]">
                  Total disetujui server
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="transfer-datetime"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Tanggal & jam transfer
              </label>
              <input
                id="transfer-datetime"
                type="datetime-local"
                required
                value={transferAt}
                onChange={(e) => setTransferAt(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#C2410C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="transfer-proof-file"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Bukti transfer (Wajib, JPG/PNG/WEBP/PDF maks 3 MB)
              </label>
              <div className="mt-1.5 rounded-xl border border-dashed border-[#D6CCC2] bg-[#FAF8F6] p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <Upload className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
                  <input
                    id="transfer-proof-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={uploadingProof}
                    onChange={(e) => void handleProofUpload(e)}
                    className="block flex-1 cursor-pointer text-xs text-[#57534E] file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#C2410C] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#9A3412]"
                  />
                </div>
                {uploadingProof && (
                  <p className="mt-2 text-xs text-[#78716C]">
                    Mengunggah bukti transfer...
                  </p>
                )}
                {transferProofPath && (
                  <p className="mt-2 text-xs font-semibold text-[#047857]">
                    Bukti terunggah: {transferProofPath.split("/").pop()}
                  </p>
                )}
              </div>
            </div>

            {/* Status Notice */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs text-[#047857]">
              <p>
                Setelah dikonfirmasi, status klaim akan berubah dan terkunci menjadi{" "}
                <strong>Claimed</strong>. Bukti transfer disimpan di penyimpanan privat.
              </p>
              <img
                src="/mascots/transfer-klaim.png"
                alt="Maskot PT Putra Artha Solusindo"
                width={56}
                height={56}
                className="h-14 w-14 shrink-0 object-contain"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E7E0D8] pt-4">
              <button
                type="button"
                onClick={() => setTransferClaim(null)}
                className="cursor-pointer rounded-lg border border-[#E7E0D8] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F1EC]"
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
                className="cursor-pointer rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyId === transferClaim.id
                  ? "Menyimpan..."
                  : "Tandai sudah ditransfer"}
              </button>
            </div>
          </form>
        )}
      </AppModal>
    </div>
  );
}
