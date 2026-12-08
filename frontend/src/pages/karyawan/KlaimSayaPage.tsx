import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import { openPrivateAttachment } from "../../lib/storage";
import type { ClaimStatus, ExpenseClaimItem } from "../../types/api";

const STATUS_BADGE: Record<ClaimStatus, { label: string; className: string }> = {
  pending: { label: "Menunggu Peninjauan", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Disetujui (Menunggu Transfer)", className: "bg-blue-100 text-blue-800" },
  claimed: { label: "Claimed (Sudah Ditransfer)", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Ditolak (Perlu Revisi)", className: "bg-red-100 text-red-800" },
};

export function KlaimSayaPage() {
  const navigate = useNavigate();
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ data: ExpenseClaimItem[] }>("/api/claims")
      .then((res) => setClaims(res.data || []))
      .catch((err) =>
        setErrorMessage(err instanceof Error ? err.message : "Gagal memuat daftar klaim.")
      )
      .finally(() => setLoading(false));
  }, []);

  const filteredClaims = useMemo(
    () => (statusFilter === "all" ? claims : claims.filter((c) => c.status === statusFilter)),
    [claims, statusFilter]
  );

  const summary = useMemo(
    () =>
      claims.reduce(
        (acc, c) => {
          if (c.status === "pending") acc.active += Number(c.total_submitted) || 0;
          if (c.status === "approved") acc.active += Number(c.total_approved) || 0;
          if (c.status === "claimed") acc.claimed += Number(c.total_approved) || 0;
          return acc;
        },
        { active: 0, claimed: 0 }
      ),
    [claims]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Daftar Klaim Saya (W7)</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pantau nomor klaim, rincian item, catatan revisi, serta bukti transfer pencairan.
          </p>
        </div>

        <Link
          to="/karyawan/ajukan-klaim"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Ajukan Klaim Baru
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Sedang Diproses / Menunggu Transfer
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatRupiah(summary.active)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Sudah Dicairkan (Claimed)
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatRupiah(summary.claimed)}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: "Semua" },
          { key: "pending", label: "Menunggu" },
          { key: "approved", label: "Disetujui" },
          { key: "claimed", label: "Claimed" },
          { key: "rejected", label: "Ditolak" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
              statusFilter === tab.key
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Memuat riwayat klaim...</p>
      ) : filteredClaims.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Tidak ada data klaim pada filter ini.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredClaims.map((claim) => {
            const badge = STATUS_BADGE[claim.status];
            return (
              <div key={claim.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-orange-700">{claim.claim_number}</p>
                    <h2 className="text-base font-bold text-slate-900">
                      Diajukan: {formatRupiah(claim.total_submitted)}
                      {claim.total_approved > 0 && (
                        <span className="ml-2 text-sm font-semibold text-emerald-700">
                          (Disetujui: {formatRupiah(claim.total_approved)})
                        </span>
                      )}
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

                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50 px-3 text-xs">
                  {(claim.items || []).map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <span className="font-semibold text-slate-800">{item.category}</span>:{" "}
                        {item.description} ({item.expense_date})
                        {!item.is_approved && (
                          <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700">
                            Tidak dicentang Direktur
                          </span>
                        )}
                      </div>
                      <span className="font-semibold text-slate-900">{formatRupiah(item.amount)}</span>
                    </li>
                  ))}
                </ul>

                {claim.rejection_note && (
                  <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
                    <strong>Alasan Penolakan:</strong> {claim.rejection_note}
                  </p>
                )}

                {claim.director_note && (
                  <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong>Catatan Direktur:</strong> {claim.director_note}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {claim.status === "rejected" && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate("/karyawan/ajukan-klaim", { state: { reviseClaim: claim } })
                      }
                      className="cursor-pointer rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Revisi & Kirim Ulang (W6)
                    </button>
                  )}

                  {claim.status === "claimed" && claim.transfer_proof_path && (
                    <button
                      type="button"
                      onClick={() =>
                        void openPrivateAttachment("transfer-proofs", claim.transfer_proof_path!)
                      }
                      className="cursor-pointer rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      Lihat / Unduh Bukti Transfer
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}