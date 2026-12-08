import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import type { ClaimStatus, ExpenseClaimItem } from "../../types/api";

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

const STATUS_BADGE: Record<ClaimStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-blue-100 text-blue-800" },
  paid: { label: "Paid", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
};

export function KlaimTimPage() {
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadClaims() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims");
      setClaims(res.data || []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat klaim tim.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadClaims();
  }, []);

  async function handleAction(claimId: string, action: "approve" | "reject" | "mark-paid") {
    setBusyId(claimId);
    setErrorMessage(null);
    try {
      await apiRequest(`/api/claims/${claimId}/${action}`, {
        method: "PATCH",
        body:
          action === "reject"
            ? JSON.stringify({ rejection_note: rejectNotes[claimId] || "" })
            : undefined,
      });
      await loadClaims();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal memproses klaim.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Persetujuan & Pencairan Klaim (W10)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Verifikasi pengeluaran lapangan karyawan dan pantau transfer rekening pencairan.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat pengajuan klaim...</p>
      ) : claims.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Belum ada pengajuan klaim pengeluaran dari karyawan.
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => {
            const badge = STATUS_BADGE[claim.status];
            const sub = claim.submitter;
            return (
              <div
                key={claim.id}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold uppercase text-orange-700">
                      {claim.category}
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">
                      {formatRupiah(claim.amount)}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Pengaju: <strong>{sub?.full_name || "Karyawan"}</strong> ({sub?.jabatan || "-"}) | Tanggal:{" "}
                      {claim.expense_date}
                    </p>
                  </div>
                  <span className={`rounded px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                    {badge.label}
                  </span>
                </div>

                <p className="text-sm text-slate-700">{claim.description}</p>

                {claim.schedule && (
                  <p className="text-xs text-slate-600">
                    <strong>Jadwal Terkait:</strong> {claim.schedule.title} ({claim.schedule.client_location})
                  </p>
                )}

                <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <strong>Rekening Tujuan Transfer:</strong>{" "}
                  {sub?.bank_name && sub?.bank_account_number
                    ? `${sub.bank_name} - ${sub.bank_account_number} a.n. ${sub.bank_account_holder || sub.full_name}`
                    : "Data rekening belum dilengkapi pada profil karyawan"}
                </div>

                {claim.receipt_url && (
                  <a
                    href={claim.receipt_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-medium text-orange-700 underline hover:text-orange-800"
                  >
                    Buka Bukti Struk Pembelian
                  </a>
                )}

                {claim.status === "pending" && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleAction(claim.id, "approve")}
                      className="cursor-pointer rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Setujui Klaim
                    </button>
                    <input
                      type="text"
                      aria-label={`Alasan penolakan klaim ${sub?.full_name || ""}`}
                      value={rejectNotes[claim.id] || ""}
                      onChange={(e) =>
                        setRejectNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))
                      }
                      placeholder="Alasan penolakan (wajib jika menolak)..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleAction(claim.id, "reject")}
                      className="cursor-pointer rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      Tolak
                    </button>
                  </div>
                )}

                {claim.status === "approved" && (
                  <div className="pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleAction(claim.id, "mark-paid")}
                      className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Tandai Sudah Ditransfer (Paid)
                    </button>
                  </div>
                )}

                {claim.rejection_note && (
                  <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
                    <strong>Alasan Penolakan:</strong> {claim.rejection_note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}