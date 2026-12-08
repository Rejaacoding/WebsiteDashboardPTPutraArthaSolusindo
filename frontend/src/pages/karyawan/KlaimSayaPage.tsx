import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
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
  pending: { label: "Menunggu Persetujuan", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Disetujui (Proses Transfer)", className: "bg-blue-100 text-blue-800" },
  paid: { label: "Sudah Ditransfer", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Ditolak", className: "bg-red-100 text-red-800" },
};

export function KlaimSayaPage() {
  const [claims, setClaims] = useState<ExpenseClaimItem[]>([]);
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

  const summary = useMemo(() => {
    return claims.reduce(
      (acc, item) => {
        const val = Number(item.amount) || 0;
        if (item.status === "pending" || item.status === "approved") acc.active += val;
        if (item.status === "paid") acc.paid += val;
        return acc;
      },
      { active: 0, paid: 0 }
    );
  }, [claims]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Daftar Klaim Saya (W7)</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pantau status verifikasi dan pencairan reimbursement operasional Anda.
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
            Dalam Proses Verifikasi / Transfer
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatRupiah(summary.active)}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total Sudah Dicairkan
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{formatRupiah(summary.paid)}</p>
        </div>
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
        <p className="text-sm text-slate-500">Memuat riwayat klaim...</p>
      ) : claims.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Belum ada pengajuan klaim biaya. Klik tombol <strong>Ajukan Klaim Baru</strong> untuk memulai.
        </div>
      ) : (
        <div className="space-y-3">
          {claims.map((claim) => {
            const badge = STATUS_BADGE[claim.status];
            return (
              <div
                key={claim.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold uppercase text-orange-700">
                      {claim.category}
                    </span>
                    <h2 className="text-base font-bold text-slate-900">
                      {formatRupiah(claim.amount)}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tanggal Transaksi: {claim.expense_date}
                      {claim.schedule ? ` | Jadwal: ${claim.schedule.title}` : ""}
                    </p>
                  </div>
                  <span className={`rounded px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                    {badge.label}
                  </span>
                </div>

                <p className="text-sm text-slate-700">{claim.description}</p>

                {claim.receipt_url && (
                  <a
                    href={claim.receipt_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-medium text-slate-900 underline hover:text-orange-700"
                  >
                    Lihat Bukti Struk
                  </a>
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