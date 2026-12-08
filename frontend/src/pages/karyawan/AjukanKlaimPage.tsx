import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import type { WorkScheduleItem } from "../../types/api";

const CLAIM_CATEGORIES = [
  "Transportasi",
  "Konsumsi",
  "Akomodasi",
  "Material Darurat",
  "Lainnya",
];

export function AjukanKlaimPage() {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [scheduleId, setScheduleId] = useState("");
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState(CLAIM_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [receiptUrl, setReceiptUrl] = useState("");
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    try {
      await apiRequest("/api/claims", {
        method: "POST",
        body: JSON.stringify({
          schedule_id: scheduleId || null,
          expense_date: expenseDate,
          category,
          amount: Number(amount),
          description,
          receipt_url: receiptUrl || undefined,
        }),
      });
      navigate("/karyawan/klaim-saya");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengirim pengajuan klaim.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Ajukan Klaim Pengeluaran (W6)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Isi rincian biaya operasional lapangan untuk diverifikasi dan dicairkan ke rekening Anda.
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

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <label htmlFor="claim-schedule" className="block text-sm font-medium text-slate-700">
            Jadwal Kerja Terkait (Opsional)
          </label>
          <select
            id="claim-schedule"
            value={scheduleId}
            onChange={(e) => setScheduleId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          >
            <option value="">-- Pengeluaran Umum / Tanpa Jadwal Spesifik --</option>
            {schedules.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} ({item.client_location})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="claim-date" className="block text-sm font-medium text-slate-700">
              Tanggal Transaksi
            </label>
            <input
              id="claim-date"
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="claim-category" className="block text-sm font-medium text-slate-700">
              Kategori Biaya
            </label>
            <select
              id="claim-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
              {CLAIM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="claim-amount" className="block text-sm font-medium text-slate-700">
            Nominal Pengeluaran (Rupiah)
          </label>
          <input
            id="claim-amount"
            type="number"
            min={1000}
            step={500}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Contoh: 150000"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="claim-description" className="block text-sm font-medium text-slate-700">
            Rincian Keperluan Pengeluaran
          </label>
          <textarea
            id="claim-description"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Contoh: Pembelian BBM Pertamax dan tiket tol perjalanan instalasi perangkat klien"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="claim-receipt" className="block text-sm font-medium text-slate-700">
            Tautan Foto Struk / Nota Pembelian (Opsional)
          </label>
          <input
            id="claim-receipt"
            type="url"
            value={receiptUrl}
            onChange={(e) => setReceiptUrl(e.target.value)}
            placeholder="https://drive.google.com/..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="cursor-pointer rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Mengirim Pengajuan..." : "Kirim Pengajuan Klaim"}
        </button>
      </form>
    </div>
  );
}