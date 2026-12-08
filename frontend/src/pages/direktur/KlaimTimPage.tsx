import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatRupiah, toLocalDateTimeInput } from "../../lib/format";
import { openPrivateAttachment, uploadPrivateAttachment } from "../../lib/storage";
import type { ClaimStatus, ExpenseClaimItem } from "../../types/api";

const STATUS_BADGE: Record<ClaimStatus, { label: string; className: string }> = {
  pending: { label: "Menunggu Tinjauan (W9)", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Siap Transfer (W10)", className: "bg-blue-100 text-blue-800" },
  claimed: { label: "Claimed (Final)", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Ditolak", className: "bg-red-100 text-red-800" },
};

export function KlaimTimPage() {
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // State checkbox per klaim (W9)
  const [checkedByClaim, setCheckedByClaim] = useState<Record<string, Record<string, boolean>>>({});
  const [notesByClaim, setNotesByClaim] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // State Modal Konfirmasi Transfer (W10)
  const [transferClaim, setTransferClaim] = useState<ExpenseClaimItem | null>(null);
  const [transferAt, setTransferAt] = useState("");
  const [transferProofPath, setTransferProofPath] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);

  async function loadClaims() {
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
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat daftar klaim.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadClaims();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setTransferClaim(null);
    }
    if (transferClaim) {
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }
  }, [transferClaim]);

  function toggleItem(claimId: string, itemId: string) {
    setCheckedByClaim((prev) => ({
      ...prev,
      [claimId]: {
        ...(prev[claimId] || {}),
        [itemId]: !prev[claimId]?.[itemId],
      },
    }));
  }

  async function handleReview(claim: ExpenseClaimItem, decision: "approved" | "rejected") {
    setBusyId(claim.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    const checkMap = checkedByClaim[claim.id] || {};
    const approvedItemIds = (claim.items || [])
      .filter((it) => checkMap[it.id])
      .map((it) => it.id);

    try {
      const res = await apiRequest<{ message: string }>(`/api/claims/${claim.id}/review`, {
        method: "PATCH",
        body: JSON.stringify({
          decision,
          approved_item_ids: decision === "approved" ? approvedItemIds : undefined,
          director_note: notesByClaim[claim.id] || undefined,
          rejection_note: decision === "rejected" ? notesByClaim[claim.id] || "" : undefined,
        }),
      });
      setSuccessMessage(res.message);
      await loadClaims();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memproses tinjauan klaim.");
    } finally {
      setBusyId(null);
    }
  }

  function openTransferModal(claim: ExpenseClaimItem) {
    setTransferClaim(claim);
    setTransferAt(toLocalDateTimeInput(new Date().toISOString()));
    setTransferProofPath("");
    setErrorMessage(null);
  }

  async function handleProofUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(file, "transfer-proofs", "transfers");
      setTransferProofPath(uploaded.path);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengunggah bukti transfer.");
    } finally {
      setUploadingProof(false);
      event.target.value = "";
    }
  }

  async function handleConfirmTransfer(event: FormEvent) {
    event.preventDefault();
    if (!transferClaim) return;
    setBusyId(transferClaim.id);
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
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengonfirmasi transfer.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Tinjau Klaim (W9) & Konfirmasi Transfer (W10)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Centang item biaya yang sah untuk menghitung ulang total disetujui di server, lalu unggah bukti transfer untuk mengunci status menjadi claimed.
        </p>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successMessage}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat antrean klaim tim...</p>
      ) : claims.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Belum ada pengajuan klaim biaya dari karyawan.
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => {
            const badge = STATUS_BADGE[claim.status];
            const checkMap = checkedByClaim[claim.id] || {};
            const dynamicTotal = (claim.items || []).reduce(
              (sum, it) => (checkMap[it.id] ? sum + Number(it.amount || 0) : sum),
              0
            );
            const bank = claim.bank_snapshot || claim.submitter;

            return (
              <div key={claim.id} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-orange-700">{claim.claim_number}</p>
                    <h2 className="text-base font-bold text-slate-900">
                      {claim.submitter?.full_name || "Karyawan"} ({claim.submitter?.jabatan || "-"})
                    </h2>
                    {claim.schedule && (
                      <p className="text-xs text-slate-500">
                        Jadwal: {claim.schedule.title} ({claim.schedule.client_location})
                      </p>
                    )}
                  </div>
                  <span className={`rounded px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                    {badge.label}
                  </span>
                </div>

                <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <strong>Rekening Tujuan:</strong>{" "}
                  {bank?.bank_name && bank?.bank_account_number
                    ? `${bank.bank_name} - ${bank.bank_account_number} a.n. ${bank.bank_account_holder || claim.submitter?.full_name}`
                    : "Belum dilengkapi karyawan"}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-2">Setujui</th>
                        <th className="py-2 px-2">Kategori & Keterangan</th>
                        <th className="py-2 px-2">Tanggal</th>
                        <th className="py-2 px-2">Bukti</th>
                        <th className="py-2 pl-2 text-right">Nominal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(claim.items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-2">
                            <input
                              type="checkbox"
                              aria-label={`Setujui item ${item.description}`}
                              disabled={claim.status !== "pending"}
                              checked={Boolean(checkMap[item.id])}
                              onChange={() => toggleItem(claim.id, item.id)}
                              className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <span className="font-semibold text-slate-800">{item.category}</span>:{" "}
                            {item.description}
                          </td>
                          <td className="py-2 px-2 text-slate-600">{item.expense_date}</td>
                          <td className="py-2 px-2">
                            {item.receipt_path ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void openPrivateAttachment("receipts-and-reports", item.receipt_path!)
                                }
                                className="cursor-pointer font-medium text-orange-700 underline"
                              >
                                Lihat Struk
                              </button>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold text-slate-900">
                            {formatRupiah(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
                  <span className="text-slate-600">
                    Total Diajukan: <strong>{formatRupiah(claim.total_submitted)}</strong>
                  </span>
                  <span className="font-bold text-slate-900">
                    Total Disetujui:{" "}
                    {formatRupiah(claim.status === "pending" ? dynamicTotal : claim.total_approved)}
                  </span>
                </div>

                {claim.status === "pending" && (
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <input
                      type="text"
                      aria-label={`Catatan untuk klaim ${claim.claim_number}`}
                      value={notesByClaim[claim.id] || ""}
                      onChange={(e) =>
                        setNotesByClaim((prev) => ({ ...prev, [claim.id]: e.target.value }))
                      }
                      placeholder="Catatan Direktur / alasan penolakan (wajib jika menolak)..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleReview(claim, "approved")}
                      className="cursor-pointer rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Setujui Item Tercentang
                    </button>
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleReview(claim, "rejected")}
                      className="cursor-pointer rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      Tolak
                    </button>
                  </div>
                )}

                {claim.status === "approved" && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => openTransferModal(claim)}
                      className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                    >
                      Konfirmasi Transfer & Unggah Bukti (W10)
                    </button>
                  </div>
                )}

                {claim.status === "claimed" && claim.transfer_proof_path && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    <span>Status terkunci (claimed). Bukti transfer tersimpan privat.</span>
                    <button
                      type="button"
                      onClick={() =>
                        void openPrivateAttachment("transfer-proofs", claim.transfer_proof_path!)
                      }
                      className="cursor-pointer font-semibold underline"
                    >
                      Buka Bukti Transfer
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal W10: Konfirmasi Transfer */}
      {transferClaim && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="w10-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="w10-modal-title" className="text-lg font-bold text-slate-900">
                  Konfirmasi Transfer {transferClaim.claim_number} (W10)
                </h2>
                <p className="text-xs text-slate-500">
                  Nominal Disetujui: <strong>{formatRupiah(transferClaim.total_approved)}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal W10"
                onClick={() => setTransferClaim(null)}
                className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmTransfer} className="mt-4 space-y-4">
              <div>
                <label htmlFor="w10-time" className="block text-sm font-medium text-slate-700">
                  Tanggal & Jam Transfer
                </label>
                <input
                  id="w10-time"
                  type="datetime-local"
                  required
                  value={transferAt}
                  onChange={(e) => setTransferAt(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="w10-proof" className="block text-sm font-medium text-slate-700">
                  Unggah Bukti Transfer (Wajib, JPG/PNG/PDF maks 3 MB)
                </label>
                <input
                  id="w10-proof"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  disabled={uploadingProof}
                  onChange={(e) => void handleProofUpload(e)}
                  className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white"
                />
                {transferProofPath && (
                  <p className="mt-1.5 text-xs font-medium text-emerald-700">
                    Bukti terunggah: {transferProofPath.split("/").pop()}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferClaim(null)}
                  className="cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!transferProofPath || uploadingProof || busyId === transferClaim.id}
                  className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Tandai Sudah Ditransfer (Claimed)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}