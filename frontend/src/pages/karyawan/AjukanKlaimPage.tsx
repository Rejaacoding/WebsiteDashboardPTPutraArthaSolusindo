import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { StatusPill } from "../../components/ui/StatusPill";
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
  const [loadingSchedules, setLoadingSchedules] = useState(true);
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
  const [openingReceipt, setOpeningReceipt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingSchedules(true);
    apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules")
      .then((res) => {
        if (!active) return;
        const eligible = (res.data || []).filter((s) =>
          ["approved", "completed"].includes(s.status)
        );
        setSchedules(eligible);
      })
      .catch(() => {
        if (active) setSchedules([]);
      })
      .finally(() => {
        if (active) setLoadingSchedules(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalAmount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [items]
  );

  const uploadedReceiptCount = useMemo(
    () => items.filter((item) => Boolean(item.receipt_path)).length,
    [items]
  );

  const selectedSchedule = useMemo(
    () => schedules.find((s) => s.id === scheduleId) ?? null,
    [schedules, scheduleId]
  );

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it)));
  }

  function handleResetForm() {
    setScheduleId("");
    setItems([createEmptyItem()]);
    setErrorMessage(null);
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

  async function handlePreviewReceipt(path: string) {
    setErrorMessage(null);
    setOpeningReceipt(path);
    try {
      await openPrivateAttachment("receipts-and-reports", path);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal membuka foto bukti struk.");
    } finally {
      setOpeningReceipt(null);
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
    <div className="space-y-4 pb-6">
      {/* Compact Back Link & Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/karyawan/klaim-saya"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition-colors hover:text-[#C2410C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali ke Klaim saya
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[#1C1917] sm:text-2xl">
              {revisingClaim ? `Revisi klaim ${revisingClaim.claim_number}` : "Ajukan klaim"}
            </h1>
            {revisingClaim && <StatusPill tone="danger">Mode revisi</StatusPill>}
          </div>
          <p className="text-sm text-[#57534E]">
            Tambahkan item biaya beserta foto bukti struk privat (JPG/PNG/WEBP/PDF maks 3 MB).
          </p>
        </div>

        <img
          src="/mascots/ajukan-klaim.png"
          alt="Maskot PT Putra Artha Solusindo"
          width={64}
          height={64}
          className="hidden h-16 w-16 shrink-0 object-contain sm:block"
        />
      </div>

      {/* Previous rejection note banner */}
      {revisingClaim?.rejection_note && (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">
          <p className="font-semibold">Catatan penolakan sebelumnya</p>
          <p className="mt-0.5">{revisingClaim.rejection_note}</p>
        </div>
      )}

      {/* Error alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 2-column Layout (~68% left / ~32% right sticky) */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2.125fr)_minmax(0,1fr)]"
      >
        {/* Left (~68%): Schedule Selector + Item Biaya Table/Rows */}
        <div className="space-y-4">
          {/* Related Schedule Selector */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white p-4">
            <label
              htmlFor="claim-schedule"
              className="block text-xs font-semibold uppercase tracking-wide text-[#57534E]"
            >
              Jadwal kerja terkait (opsional)
            </label>
            <select
              id="claim-schedule"
              value={scheduleId}
              onChange={(e) => setScheduleId(e.target.value)}
              disabled={loadingSchedules}
              className="mt-2 w-full rounded-lg border border-[#D6CCC2] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#EA580C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 disabled:bg-[#F5F1EC] disabled:text-[#78716C]"
            >
              <option value="">
                {loadingSchedules
                  ? "Memuat daftar jadwal..."
                  : "Pengeluaran umum (tanpa jadwal spesifik)"}
              </option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.client_location})
                </option>
              ))}
            </select>
          </section>

          {/* Item Biaya Table / Rows Card */}
          <section className="rounded-xl border border-[#E7E0D8] bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E7E0D8] px-4 py-3">
              <h2 className="text-sm font-semibold text-[#1C1917]">Item biaya</h2>
              <span className="text-xs font-medium text-[#57534E]">{items.length} item</span>
            </div>

            {/* Desktop Column Header Row */}
            <div className="hidden md:grid md:grid-cols-[126px_minmax(0,1fr)_128px_118px_112px_32px] md:items-center md:gap-2.5 border-b border-[#E7E0D8] bg-[#F5F1EC] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
              <span>Kategori</span>
              <span>Keterangan</span>
              <span>Tanggal</span>
              <span>Bukti</span>
              <span className="text-right">Nominal</span>
              <span className="sr-only">Aksi</span>
            </div>

            {/* Rows */}
            <div className="divide-y divide-[#E7E0D8]">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 md:px-4 md:py-3 grid grid-cols-1 gap-3 md:grid-cols-[126px_minmax(0,1fr)_128px_118px_112px_32px] md:items-center md:gap-2.5"
                >
                  {/* Mobile Row Header */}
                  <div className="flex items-center justify-between md:hidden">
                    <span className="text-xs font-bold text-[#C2410C]">Item #{idx + 1}</span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="cursor-pointer inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Hapus
                      </button>
                    )}
                  </div>

                  {/* Kategori */}
                  <div>
                    <label
                      htmlFor={`cat-${idx}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#57534E] md:sr-only"
                    >
                      Kategori
                    </label>
                    <select
                      id={`cat-${idx}`}
                      value={item.category}
                      onChange={(e) => updateItem(idx, { category: e.target.value })}
                      className="w-full rounded-lg border border-[#D6CCC2] bg-white px-2.5 py-2 text-xs font-medium text-[#1C1917] focus:border-[#EA580C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                    >
                      {CLAIM_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Keterangan */}
                  <div>
                    <label
                      htmlFor={`desc-${idx}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#57534E] md:sr-only"
                    >
                      Keterangan
                    </label>
                    <input
                      id={`desc-${idx}`}
                      type="text"
                      required
                      value={item.description}
                      onChange={(e) => updateItem(idx, { description: e.target.value })}
                      placeholder="Tol, makan siang, kabel UTP..."
                      className="w-full rounded-lg border border-[#D6CCC2] bg-white px-2.5 py-2 text-xs text-[#1C1917] placeholder:text-[#78716C] focus:border-[#EA580C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                    />
                  </div>

                  {/* Tanggal */}
                  <div>
                    <label
                      htmlFor={`date-${idx}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#57534E] md:sr-only"
                    >
                      Tanggal
                    </label>
                    <input
                      id={`date-${idx}`}
                      type="date"
                      required
                      value={item.expense_date}
                      onChange={(e) => updateItem(idx, { expense_date: e.target.value })}
                      className="w-full rounded-lg border border-[#D6CCC2] bg-white px-2 py-2 text-xs text-[#1C1917] focus:border-[#EA580C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
                    />
                  </div>

                  {/* Bukti */}
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#57534E] md:sr-only">
                      Bukti struk
                    </span>
                    <input
                      id={`receipt-${idx}`}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      disabled={uploadingIndex === idx}
                      onChange={(e) => void handleReceiptUpload(idx, e)}
                      className="sr-only"
                    />

                    {uploadingIndex === idx ? (
                      <span className="inline-flex h-[34px] w-full items-center justify-center rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-2 text-[11px] font-semibold text-[#C2410C]">
                        Mengunggah...
                      </span>
                    ) : item.receipt_path ? (
                      <div className="flex h-[34px] items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2">
                        <button
                          type="button"
                          disabled={openingReceipt === item.receipt_path}
                          onClick={() => void handlePreviewReceipt(item.receipt_path!)}
                          title={item.receipt_path.split("/").pop()}
                          className="cursor-pointer inline-flex min-w-0 flex-1 items-center gap-1 text-[11px] font-semibold text-[#047857] hover:underline"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {openingReceipt === item.receipt_path ? "Membuka..." : "Lihat"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateItem(idx, { receipt_path: null })}
                          aria-label={`Hapus bukti item ${idx + 1}`}
                          title="Hapus bukti"
                          className="cursor-pointer rounded p-0.5 text-[#57534E] hover:bg-white hover:text-[#B91C1C]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <label
                        htmlFor={`receipt-${idx}`}
                        className="cursor-pointer inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D6CCC2] bg-[#FAF8F6] px-2 text-[11px] font-semibold text-[#57534E] transition-colors hover:border-[#EA580C] hover:bg-[#FFF7ED] hover:text-[#C2410C]"
                      >
                        <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Unggah</span>
                      </label>
                    )}
                  </div>

                  {/* Nominal */}
                  <div>
                    <label
                      htmlFor={`amt-${idx}`}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#57534E] md:sr-only"
                    >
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
                      className="w-full rounded-lg border border-[#D6CCC2] bg-white px-2.5 py-2 text-xs font-semibold text-[#1C1917] placeholder:font-normal placeholder:text-[#78716C] focus:border-[#EA580C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 md:text-right"
                    />
                  </div>

                  {/* Desktop Delete Action */}
                  <div className="hidden md:flex md:justify-center">
                    {items.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Hapus item biaya ${idx + 1}`}
                        title="Hapus item"
                        className="cursor-pointer inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#78716C] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="h-8 w-8" aria-hidden="true" />
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Add Item Footer */}
            <div className="border-t border-[#E7E0D8] bg-[#FAF8F6] p-3">
              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
                className="cursor-pointer inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D6CCC2] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#EA580C] hover:bg-[#FFF7ED] hover:text-[#C2410C]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah item biaya
              </button>
            </div>
          </section>
        </div>

        {/* Right (~32%): Sticky TOTAL KLAIM Card */}
        <aside className="lg:sticky lg:top-6">
          <div className="rounded-xl border border-[#E7E0D8] bg-white p-5 space-y-4">
            {/* High-contrast TOTAL KLAIM block */}
            <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                Total klaim
              </p>
              <p className="mt-1 text-2xl font-bold tracking-tight text-[#1C1917]">
                {formatRupiah(totalAmount)}
              </p>
            </div>

            {/* Summary details */}
            <dl className="space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#57534E]">Jumlah item</dt>
                <dd className="font-semibold text-[#1C1917]">{items.length} item</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#57534E]">Bukti terunggah</dt>
                <dd className="inline-flex items-center gap-1 font-semibold text-[#1C1917]">
                  {uploadedReceiptCount === items.length && items.length > 0 && (
                    <CheckCircle2 className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                  )}
                  <span>
                    {uploadedReceiptCount} dari {items.length} item
                  </span>
                </dd>
              </div>
              <div className="border-t border-[#E7E0D8] pt-2.5">
                <dt className="text-xs font-medium text-[#57534E]">Jadwal terkait</dt>
                <dd className="mt-0.5 text-xs font-semibold text-[#1C1917]">
                  {selectedSchedule
                    ? `${selectedSchedule.title} (${selectedSchedule.client_location})`
                    : "Pengeluaran umum"}
                </dd>
              </div>
            </dl>

            {/* Actions */}
            <div className="space-y-2 border-t border-[#E7E0D8] pt-4">
              <button
                type="submit"
                disabled={submitting || uploadingIndex !== null}
                className="cursor-pointer inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting
                  ? "Mengirim..."
                  : revisingClaim
                  ? "Kirim ulang revisi klaim"
                  : "Ajukan klaim"}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/karyawan/klaim-saya"
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#F5F1EC] hover:text-[#1C1917]"
                >
                  Batal
                </Link>

                {!revisingClaim ? (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    disabled={submitting || uploadingIndex !== null}
                    className="cursor-pointer inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#F5F1EC] hover:text-[#1C1917] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate("/karyawan/klaim-saya")}
                    className="cursor-pointer inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#E7E0D8] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#F5F1EC] hover:text-[#1C1917]"
                  >
                    Tutup revisi
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
