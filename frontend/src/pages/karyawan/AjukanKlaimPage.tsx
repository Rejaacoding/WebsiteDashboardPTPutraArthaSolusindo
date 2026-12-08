import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import { openPrivateAttachment, uploadPrivateAttachment } from "../../lib/storage";
import type { ExpenseClaimItem, WorkScheduleItem } from "../../types/api";

const CLAIM_CATEGORIES = [
  "Transportasi",
  "Konsumsi",
  "Akomodasi",
  "Material Darurat",
  "Lainnya",
];

interface DraftItem {
  category: string;
  expense_date: string;
  amount: string;
  description: string;
  receipt_path: string | null;
}

function createEmptyItem(): DraftItem {
  return {
    category: CLAIM_CATEGORIES[0],
    expense_date: new Date().toISOString().slice(0, 10),
    amount: "",
    description: "",
    receipt_path: null,
  };
}

export function AjukanKlaimPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const revisingClaim = (location.state as { reviseClaim?: ExpenseClaimItem } | null)?.reviseClaim;

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [scheduleId, setScheduleId] = useState(revisingClaim?.schedule_id || "");
  const [items, setItems] = useState<DraftItem[]>(() => {
    if (revisingClaim?.items?.length) {
      return revisingClaim.items.map((it) => ({
        category: it.category,
        expense_date: it.expense_date,
        amount: String(it.amount),
        description: it.description,
        receipt_path: it.receipt_path,
      }));
    }
    return [createEmptyItem()];
  });
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules")
      .then((res) => {
        const eligible = (res.data || []).filter((s) =>
          ["approved", "completed"].includes(s.status)
        );
        setSchedules(eligible);
      })
      .catch(() => setSchedules([]));
  }, []);

  const totalAmount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [items]
  );

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it)));
  }

  async function handleReceiptUpload(index: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingIndex(index);
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(file, "receipts-and-reports", "receipts");
      updateItem(index, { receipt_path: uploaded.path });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengunggah bukti struk.");
    } finally {
      setUploadingIndex(null);
      event.target.value = "";
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    const payload = {
      schedule_id: scheduleId || null,
      items: items.map((it) => ({
        category: it.category,
        expense_date: it.expense_date,
        amount: Number(it.amount),
        description: it.description,
        receipt_path: it.receipt_path,
      })),
    };

    try {
      if (revisingClaim) {
        await apiRequest(`/api/claims/${revisingClaim.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest("/api/claims", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      navigate("/karyawan/klaim-saya");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengirim pengajuan klaim.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          {revisingClaim
            ? `Revisi Klaim ${revisingClaim.claim_number} (W6)`
            : "Ajukan Klaim Biaya Multi-Item (W6)"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Tambahkan satu atau beberapa item pengeluaran beserta foto bukti struk untuk diverifikasi Direktur.
        </p>
      </div>

      {revisingClaim?.rejection_note && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Catatan Penolakan Sebelumnya:</strong> {revisingClaim.rejection_note}
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <label htmlFor="claim-schedule" className="block text-sm font-medium text-slate-700">
              Jadwal Kerja Terkait (Opsional)
            </label>
            <select
              id="claim-schedule"
              value={scheduleId}
              onChange={(e) => setScheduleId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">-- Pengeluaran Umum / Tanpa Jadwal Spesifik --</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.client_location})
                </option>
              ))}
            </select>
          </div>

          {items.map((item, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Item Biaya #{idx + 1}</h2>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Hapus
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor={`cat-${idx}`} className="block text-xs font-medium text-slate-700">
                    Kategori
                  </label>
                  <select
                    id={`cat-${idx}`}
                    value={item.category}
                    onChange={(e) => updateItem(idx, { category: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    {CLAIM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={`date-${idx}`} className="block text-xs font-medium text-slate-700">
                    Tanggal Struk
                  </label>
                  <input
                    id={`date-${idx}`}
                    type="date"
                    required
                    value={item.expense_date}
                    onChange={(e) => updateItem(idx, { expense_date: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor={`amt-${idx}`} className="block text-xs font-medium text-slate-700">
                    Nominal (Rp)
                  </label>
                  <input
                    id={`amt-${idx}`}
                    type="number"
                    min={1000}
                    step={500}
                    required
                    value={item.amount}
                    onChange={(e) => updateItem(idx, { amount: e.target.value })}
                    placeholder="150000"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`desc-${idx}`} className="block text-xs font-medium text-slate-700">
                  Keterangan Item
                </label>
                <input
                  id={`desc-${idx}`}
                  type="text"
                  required
                  value={item.description}
                  onChange={(e) => updateItem(idx, { description: e.target.value })}
                  placeholder="Contoh: Tol Surabaya-Gresik PP atau pembelian kabel UTP"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor={`receipt-${idx}`} className="block text-xs font-medium text-slate-700">
                  Unggah Foto Struk / Nota (JPG/PNG/PDF maks 3 MB)
                </label>
                <input
                  id={`receipt-${idx}`}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  disabled={uploadingIndex === idx}
                  onChange={(e) => void handleReceiptUpload(idx, e)}
                  className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-800"
                />
                {item.receipt_path && (
                  <button
                    type="button"
                    onClick={() => void openPrivateAttachment("receipts-and-reports", item.receipt_path!)}
                    className="cursor-pointer mt-1.5 text-xs font-medium text-orange-700 underline"
                  >
                    Struk terunggah: {item.receipt_path.split("/").pop()}
                  </button>
                )}
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Item Biaya
          </button>
        </div>

        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Ringkasan Pengajuan</h2>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Jumlah Item</span>
              <strong>{items.length} item</strong>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-900">
              <span>Total Diajukan</span>
              <span>{formatRupiah(totalAmount)}</span>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting || uploadingIndex !== null}
            className="cursor-pointer w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? "Mengirim..."
              : revisingClaim
              ? "Kirim Ulang Revisi Klaim"
              : "Ajukan Klaim Biaya"}
          </button>
        </aside>
      </form>
    </div>
  );
}