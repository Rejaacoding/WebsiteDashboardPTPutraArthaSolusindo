import { clearFormDraft, loadFormDraft, saveFormDraft } from "../../lib/activityPersistence";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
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
import { useCurrentUser } from "../../components/layout/AppShell";
import { PageHeader } from "../../components/ui/PageHeader";
import { ErrorAlert, LoadingCardSkeleton } from "../../components/ui/StateBlocks";
import { StatusPill } from "../../components/ui/StatusPill";
import { PanicAlertModal } from "../../components/ui/PanicAlertModal";
import { AppModal } from "../../components/ui/AppModal";
import { apiRequest } from "../../lib/api";
import { formatRupiah } from "../../lib/format";
import {
  openPrivateAttachment,
  uploadPrivateAttachment,
} from "../../lib/storage";
import type {
  ExpenseClaimItem,
  WorkReportItem,
  WorkScheduleItem,
} from "../../types/api";

const ALLOWED_CATEGORIES = [
  "Transportasi",
  "Konsumsi",
  "Akomodasi",
  "Material Darurat",
  "Lainnya",
] as const;

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

interface DraftItem {
  category: string;
  expense_date: string;
  amount: string;
  description: string;
  receipt_path: string | null;
  paid_by_profile_id?: string;
  receipt_hash?: string | null;
}

interface ItemFieldErrors {
  category?: string;
  expense_date?: string;
  amount?: string;
  description?: string;
  receipt?: string;
}

function getTodayWibDateInput(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

function createEmptyItem(defaultPaidBy = ""): DraftItem {
  return {
    category: ALLOWED_CATEGORIES[0],
    expense_date: getTodayWibDateInput(),
    amount: "",
    description: "",
    receipt_path: null,
    paid_by_profile_id: defaultPaidBy,
    receipt_hash: null,
  };
}

function validateItem(item: DraftItem): ItemFieldErrors {
  const errors: ItemFieldErrors = {};
  if (
    !item.category ||
    !ALLOWED_CATEGORIES.includes(
      item.category as (typeof ALLOWED_CATEGORIES)[number]
    )
  ) {
    errors.category = "Pilih salah satu kategori biaya yang tersedia.";
  }
  if (!item.expense_date || Number.isNaN(new Date(item.expense_date).getTime())) {
    errors.expense_date = "Tanggal transaksi wajib valid.";
  }
  const amt = Number(item.amount);
  if (!item.amount.trim() || !Number.isFinite(amt) || amt <= 0) {
    errors.amount = "Nominal harus lebih besar dari Rp 0.";
  } else if (amt > 100_000_000) {
    errors.amount = "Nominal melebihi batas maksimum Rp 100.000.000.";
  }
  if (!item.description.trim() || item.description.trim().length < 3) {
    errors.description = "Keterangan wajib diisi minimal 3 karakter.";
  }
  return errors;
}

export function AjukanKlaimPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  const revisingClaim = (
    location.state as { reviseClaim?: ExpenseClaimItem } | null
  )?.reviseClaim;

  const [schedules, setSchedules] = useState<WorkScheduleItem[]>([]);
  const [reports, setReports] = useState<WorkReportItem[]>([]);
  const [loadingContext, setLoadingContext] = useState(true);
  const [contextError, setContextError] = useState<string | null>(null);

  const [scheduleId, setScheduleId] = useState(
    revisingClaim?.schedule_id || ""
  );
  const [items, setItems] = useState<DraftItem[]>(() => {
    if (revisingClaim?.items?.length) {
      return revisingClaim.items.map((it) => ({
        category: ALLOWED_CATEGORIES.includes(
          it.category as (typeof ALLOWED_CATEGORIES)[number]
        )
          ? it.category
          : ALLOWED_CATEGORIES[0],
        expense_date: it.expense_date,
        amount: String(it.amount),
        description: it.description,
        receipt_path: it.receipt_path,
      }));
    }
    return [createEmptyItem()];
  });

  const [showErrors, setShowErrors] = useState(false);
  const [receiptErrors, setReceiptErrors] = useState<Record<number, string>>(
    {}
  );
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [openingReceipt, setOpeningReceipt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    setLoadingContext(true);
    setContextError(null);
    try {
      const [schedRes, repRes] = await Promise.all([
        apiRequest<{ data: WorkScheduleItem[] }>("/api/schedules"),
        apiRequest<{ data: WorkReportItem[] }>("/api/reports"),
      ]);
      const eligible = (schedRes.data || []).filter((s) =>
        ["approved", "completed"].includes(s.status)
      );
      setSchedules(eligible);
      setReports(repRes.data || []);
    } catch (err) {
      setSchedules([]);
      setReports([]);
      setContextError(
        err instanceof Error
          ? err.message
          : "Gagal memuat daftar jadwal dan laporan kerja."
      );
    } finally {
      setLoadingContext(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const itemValidationErrors = useMemo(
    () => items.map((item) => validateItem(item)),
    [items]
  );

  const totalAmount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [items]
  );

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of items) {
      const amt = Number(item.amount) || 0;
      if (amt <= 0) continue;
      totals.set(item.category, (totals.get(item.category) || 0) + amt);
    }
    return ALLOWED_CATEGORIES.filter((cat) => totals.has(cat)).map((cat) => ({
      category: cat,
      amount: totals.get(cat) || 0,
    }));
  }, [items]);

  const uploadedReceiptCount = useMemo(
    () => items.filter((item) => Boolean(item.receipt_path)).length,
    [items]
  );

  const selectedSchedule = useMemo(
    () => schedules.find((s) => s.id === scheduleId) ?? null,
    [schedules, scheduleId]
  );

  const selectedScheduleReport = useMemo(() => {
    if (!scheduleId) return null;
    return reports.find((r) => r.schedule_id === scheduleId) ?? null;
  }, [reports, scheduleId]);

  const isClaimLockedByReport = Boolean(
    selectedSchedule && selectedScheduleReport?.status !== "reviewed"
  );

  const claimLockReason = useMemo(() => {
    if (!selectedSchedule || !isClaimLockedByReport) return "";
    if (!selectedScheduleReport || selectedScheduleReport.status === "draft") {
      return `Pekerjaan "${selectedSchedule.title}" belum memiliki Work Report yang dikirim. Selesaikan pekerjaan dan kirim Work Report terlebih dahulu, lalu tunggu ACC Direktur sebelum mengajukan klaim biaya.`;
    }
    if (selectedScheduleReport.status === "submitted") {
      return `Work Report untuk "${selectedSchedule.title}" sudah dikirim tetapi belum di-ACC (ditinjau) oleh Direktur. Pengajuan klaim akan terbuka otomatis setelah Direktur menyetujui Work Report tersebut.`;
    }
    return `Work Report untuk "${selectedSchedule.title}" berstatus Tidak Valid (melewati batas 2 jam). Hubungi Direktur terlebih dahulu untuk meninjau laporan sebelum mengajukan klaim.`;
  }, [selectedSchedule, selectedScheduleReport, isClaimLockedByReport]);

  const [claimLockModalOpen, setClaimLockModalOpen] = useState(false);
  const [confirmSelfClaimOpen, setConfirmSelfClaimOpen] = useState(false);
  const claimDraftKey = `pas_draft_claim_${user.id}`;
  const [claimDraftReady, setClaimDraftReady] = useState(false);

  useEffect(() => {
    if (!revisingClaim) {
      const saved = loadFormDraft<{ scheduleId?: string; items?: DraftItem[] }>(claimDraftKey);
      if (saved) {
        if (typeof saved.scheduleId === "string") setScheduleId(saved.scheduleId);
        if (Array.isArray(saved.items) && saved.items.length > 0) setItems(saved.items);
      }
    }
    setClaimDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claimDraftKey]);

  useEffect(() => {
    if (!claimDraftReady || revisingClaim) return;
    const isBlank =
      !scheduleId &&
      items.length === 1 &&
      !items[0].amount &&
      !items[0].description &&
      !items[0].receipt_path;
    if (isBlank) {
      clearFormDraft(claimDraftKey);
      return;
    }
    saveFormDraft(claimDraftKey, { scheduleId, items });
  }, [claimDraftReady, revisingClaim, claimDraftKey, scheduleId, items]);

  const teamMembers = useMemo(() => {
    if (!selectedSchedule) return [];
    const map = new Map<string, { id: string; full_name: string; jabatan?: string | null }>();
    map.set(user.id, { id: user.id, full_name: user.full_name, jabatan: user.jabatan });
    for (const p of selectedSchedule.participants || []) {
      if (p?.id && p?.full_name && !map.has(p.id)) {
        map.set(p.id, { id: p.id, full_name: p.full_name, jabatan: p.jabatan });
      }
    }
    for (const c of selectedScheduleReport?.contributors || []) {
      if (c?.id && c?.full_name && !map.has(c.id)) {
        map.set(c.id, { id: c.id, full_name: c.full_name, jabatan: c.jabatan });
      }
    }
    return Array.from(map.values());
  }, [selectedSchedule, selectedScheduleReport, user.id, user.full_name, user.jabatan]);

  const recipientBreakdown = useMemo(() => {
    if (!selectedSchedule || teamMembers.length <= 1) return [];
    const memberMap = new Map(teamMembers.map((m) => [m.id, m.full_name]));
    const totals = new Map<string, number>();
    for (const it of items) {
      const amt = Number(it.amount);
      if (!Number.isFinite(amt) || amt <= 0) continue;
      const pid = it.paid_by_profile_id || user.id;
      totals.set(pid, (totals.get(pid) || 0) + Math.round(amt));
    }
    return Array.from(totals.entries()).map(([profileId, amount]) => ({
      profileId,
      name: memberMap.get(profileId) || user.full_name,
      amount,
    }));
  }, [selectedSchedule, teamMembers, items, user.id, user.full_name]);

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setItems((prev) =>
      prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it))
    );
  }

  function handleResetForm() {
    setScheduleId("");
    setItems([createEmptyItem()]);
    setShowErrors(false);
    setReceiptErrors({});
    setErrorMessage(null);
  }

  async function handleReceiptUpload(
    index: number,
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
      setReceiptErrors((prev) => ({
        ...prev,
        [index]: "Format berkas harus JPG, PNG, WEBP, atau PDF.",
      }));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setReceiptErrors((prev) => ({
        ...prev,
        [index]: "Ukuran berkas melebihi batas maksimum 3 MB.",
      }));
      return;
    }

    setUploadingIndex(index);
    setReceiptErrors((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
    setErrorMessage(null);
    try {
      const uploaded = await uploadPrivateAttachment(
        file,
        "receipts-and-reports",
        "receipts"
      );
      updateItem(index, { receipt_path: uploaded.path, receipt_hash: uploaded.sha256 ?? null });
    } catch (err) {
      setReceiptErrors((prev) => ({
        ...prev,
        [index]:
          err instanceof Error ? err.message : "Gagal mengunggah bukti struk.",
      }));
    } finally {
      setUploadingIndex(null);
    }
  }

  async function handlePreviewReceipt(path: string) {
    setErrorMessage(null);
    setOpeningReceipt(path);
    try {
      await openPrivateAttachment("receipts-and-reports", path);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Gagal membuka foto bukti struk."
      );
    } finally {
      setOpeningReceipt(null);
    }
  }

  async function executeSubmit() {
    setConfirmSelfClaimOpen(false);
    setSubmitting(true);

    const payload = {
      schedule_id: scheduleId || null,
      items: items.map((it) => ({
        category: it.category,
        expense_date: it.expense_date,
        amount: Math.round(Number(it.amount)),
        description: it.description.trim(),
        receipt_path: it.receipt_path,
        paid_by_profile_id: scheduleId ? (it.paid_by_profile_id || user.id) : user.id,
        receipt_hash: it.receipt_hash || null,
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
      clearFormDraft(claimDraftKey);
      window.dispatchEvent(new Event("pas:data-updated"));
      navigate("/karyawan/klaim-saya");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal mengirim pengajuan klaim."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isClaimLockedByReport) {
      setClaimLockModalOpen(true);
      return;
    }
    setShowErrors(true);
    setErrorMessage(null);

    const hasAnyItemError = itemValidationErrors.some(
      (err) => Object.keys(err).length > 0
    );
    const hasAnyReceipt = items.some((it) => Boolean(it.receipt_path?.trim()));
    if (!hasAnyReceipt) {
      setErrorMessage("Minimal 1 bukti struk wajib diunggah sebagai bukti pengajuan klaim.");
      return;
    }
    if (items.length === 0 || hasAnyItemError) {
      setErrorMessage(
        "Periksa kembali rincian item biaya yang ditandai merah sebelum mengirim."
      );
      return;
    }

    if (selectedSchedule && teamMembers.length > 1) {
      const allSelf = items.every(
        (it) => (it.paid_by_profile_id || user.id) === user.id
      );
      if (allSelf) {
        setConfirmSelfClaimOpen(true);
        return;
      }
    }

    await executeSubmit();
  }

  const bankAccountDisplay = user.bank_account_number?.trim()
    ? user.bank_account_number.trim()
    : null;
  const bankHolderDisplay =
    user.bank_account_holder?.trim() || user.full_name;

  return (
    <div className="space-y-4 pb-8">
      <div className="mb-1">
        <Link
          to="/karyawan/klaim-saya"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-1 text-xs font-bold text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Klaim saya</span>
        </Link>
      </div>

      <PageHeader
        title={
          revisingClaim
            ? `Revisi klaim ${revisingClaim.claim_number}`
            : "Ajukan klaim"
        }
        subtitle="Tambahkan item biaya beserta bukti struk privat (JPG, PNG, WEBP, atau PDF maks 3 MB)."
        mascot="m1"
        actions={
          revisingClaim ? (
            <StatusPill tone="danger">Mode revisi</StatusPill>
          ) : undefined
        }
      />

      {revisingClaim?.rejection_note && (
        <div className="rounded-[14px] border border-[#6a3800]/20 bg-warn px-4 py-3 text-sm text-wat">
          <p className="font-extrabold">Catatan penolakan sebelumnya</p>
          <p className="mt-0.5">{revisingClaim.rejection_note}</p>
        </div>
      )}

      {contextError && (
        <ErrorAlert
          message={contextError}
          onRetry={() => void loadContext()}
        />
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[14px] border border-[#9a1b1b]/20 bg-err px-4 py-3 text-sm font-semibold text-nt"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      )}

      <form
        noValidate
        onSubmit={handleSubmit}
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]"
      >
        {/* Left Column: Schedule Selector + Item Biaya */}
        <div className="min-w-0 space-y-4">
          {loadingContext ? (
            <LoadingCardSkeleton rows={2} label="Memuat jadwal terkait..." />
          ) : (
            <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
              <label
                htmlFor="claim-schedule"
                className="block text-xs font-bold uppercase tracking-wide text-muted"
              >
                Jadwal kerja terkait
              </label>
              <select
                id="claim-schedule"
                value={scheduleId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setScheduleId(nextId);
                  if (nextId) {
                    const rep = reports.find((r) => r.schedule_id === nextId);
                    if (!rep || rep.status !== "reviewed") {
                      setClaimLockModalOpen(true);
                    }
                  }
                }}
                className="mt-2 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm font-semibold text-ink focus:border-pr focus:outline-none"
              >
                <option value="">
                  Pengeluaran umum (tanpa jadwal spesifik)
                </option>
                {schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.client_location})
                  </option>
                ))}
              </select>
            </section>
          )}

          {/* Item Biaya Card */}
          <section className="pas-stagger-in overflow-hidden rounded-[18px] border border-line bg-card">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="text-sm font-extrabold text-ink">Item biaya</h2>
              <StatusPill tone="neutral">{items.length} item</StatusPill>
            </div>

            {isClaimLockedByReport ? (
              <div
                role="status"
                className="flex flex-col items-center justify-center bg-field px-5 py-10 text-center"
              >
                <img
                  src="/brand/maskotpanik-v2.png"
                  alt="Ilustrasi item biaya dikunci"
                  width={128}
                  height={128}
                  className="mx-auto h-auto w-[124px] object-contain"
                />
                <h3 className="mt-3 text-[16px] font-extrabold text-ink">
                  Tidak bisa mengisi item biaya
                </h3>
                <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-muted">
                  {claimLockReason}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Link
                    to="/karyawan/laporan"
                    className="inline-flex min-h-[42px] items-center rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
                  >
                    Buka Laporan Kerja
                  </Link>
                  <button
                    type="button"
                    onClick={() => setScheduleId("")}
                    className="inline-flex min-h-[42px] items-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                  >
                    Ajukan Pengeluaran Umum
                  </button>
                </div>
              </div>
            ) : (
              <>            <div className="divide-y divide-line">
              {items.map((item, idx) => {
                const errs = showErrors ? itemValidationErrors[idx] : {};
                const receiptErr = receiptErrors[idx];
                const descErrorId = `desc-err-${idx}`;
                const dateErrorId = `date-err-${idx}`;
                const amtErrorId = `amt-err-${idx}`;
                const catErrorId = `cat-err-${idx}`;
                const recErrorId = `rec-err-${idx}`;

                return (
                  <div
                    key={idx}
                    className={`space-y-3 p-4 sm:p-5 ${
                      idx % 2 === 1 ? "bg-field/60" : "bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-pr-text">
                        Item #{idx + 1}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setItems((prev) =>
                              prev.filter((_, i) => i !== idx)
                            );
                            setReceiptErrors({});
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-bold text-nt transition-colors hover:bg-err"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Hapus item</span>
                        </button>
                      )}
                    </div>

                    {selectedSchedule && teamMembers.length > 1 && (
                      <div>
                        <label
                          htmlFor={`paid-by-${idx}`}
                          className="block text-xs font-bold text-ink"
                        >
                          Dibayar oleh *
                        </label>
                        <select
                          id={`paid-by-${idx}`}
                          value={item.paid_by_profile_id || user.id}
                          onChange={(e) =>
                            updateItem(idx, { paid_by_profile_id: e.target.value })
                          }
                          className="mt-1 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-xs font-semibold text-ink focus:border-pr focus:outline-none"
                        >
                          {teamMembers.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.full_name}
                              {member.id === user.id ? " (Saya)" : ""}
                              {member.jabatan ? ` · ${member.jabatan}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor={`cat-${idx}`}
                          className="block text-xs font-bold text-ink"
                        >
                          Kategori *
                        </label>
                        <select
                          id={`cat-${idx}`}
                          value={item.category}
                          aria-invalid={Boolean(errs.category)}
                          aria-describedby={
                            errs.category ? catErrorId : undefined
                          }
                          onChange={(e) =>
                            updateItem(idx, { category: e.target.value })
                          }
                          className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3 py-2 text-xs font-semibold text-ink focus:border-pr focus:outline-none"
                        >
                          {ALLOWED_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        {errs.category && (
                          <p
                            id={catErrorId}
                            role="alert"
                            className="mt-1 text-xs font-semibold text-nt"
                          >
                            {errs.category}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`date-${idx}`}
                          className="block text-xs font-bold text-ink"
                        >
                          Tanggal transaksi *
                        </label>
                        <input
                          id={`date-${idx}`}
                          type="date"
                          required
                          value={item.expense_date}
                          aria-invalid={Boolean(errs.expense_date)}
                          aria-describedby={
                            errs.expense_date ? dateErrorId : undefined
                          }
                          onChange={(e) =>
                            updateItem(idx, { expense_date: e.target.value })
                          }
                          className={`mt-1.5 min-h-[44px] w-full rounded-[12px] border bg-field px-3 py-2 text-xs font-semibold text-ink focus:outline-none ${
                            errs.expense_date
                              ? "border-[#9a1b1b]"
                              : "border-ctrl-border focus:border-pr"
                          }`}
                        />
                        {errs.expense_date && (
                          <p
                            id={dateErrorId}
                            role="alert"
                            className="mt-1 text-xs font-semibold text-nt"
                          >
                            {errs.expense_date}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`amt-${idx}`}
                          className="block text-xs font-bold text-ink"
                        >
                          Nominal (Rp) *
                        </label>
                        <input
                          id={`amt-${idx}`}
                          type="number"
                          min={1}
                          max={100000000}
                          step={1}
                          required
                          value={item.amount}
                          aria-invalid={Boolean(errs.amount)}
                          aria-describedby={errs.amount ? amtErrorId : undefined}
                          onChange={(e) =>
                            updateItem(idx, { amount: e.target.value })
                          }
                          placeholder="150000"
                          className={`mt-1.5 min-h-[44px] w-full rounded-[12px] border bg-field px-3 py-2 text-xs font-bold text-ink focus:outline-none ${
                            errs.amount
                              ? "border-[#9a1b1b]"
                              : "border-ctrl-border focus:border-pr"
                          }`}
                        />
                        {errs.amount && (
                          <p
                            id={amtErrorId}
                            role="alert"
                            className="mt-1 text-xs font-semibold text-nt"
                          >
                            {errs.amount}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
                      <div>
                        <label
                          htmlFor={`desc-${idx}`}
                          className="block text-xs font-bold text-ink"
                        >
                          Keterangan *
                        </label>
                        <input
                          id={`desc-${idx}`}
                          type="text"
                          required
                          value={item.description}
                          aria-invalid={Boolean(errs.description)}
                          aria-describedby={
                            errs.description ? descErrorId : undefined
                          }
                          onChange={(e) =>
                            updateItem(idx, { description: e.target.value })
                          }
                          placeholder="Tol, makan siang, kabel UTP..."
                          className={`mt-1.5 min-h-[44px] w-full rounded-[12px] border bg-field px-3.5 py-2 text-xs text-ink focus:outline-none ${
                            errs.description
                              ? "border-[#9a1b1b]"
                              : "border-ctrl-border focus:border-pr"
                          }`}
                        />
                        {errs.description && (
                          <p
                            id={descErrorId}
                            role="alert"
                            className="mt-1 text-xs font-semibold text-nt"
                          >
                            {errs.description}
                          </p>
                        )}
                      </div>

                      <div>
                        <span className="block text-xs font-bold text-ink">
                          Bukti struk * (wajib minimal 1 struk, maks 3 MB)
                        </span>
                        <input
                          id={`receipt-${idx}`}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          disabled={uploadingIndex === idx}
                          aria-describedby={receiptErr ? recErrorId : undefined}
                          onChange={(e) => void handleReceiptUpload(idx, e)}
                          className="sr-only"
                        />

                        {uploadingIndex === idx ? (
                          <span className="mt-1.5 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-pr bg-soft px-3 text-xs font-bold text-ink">
                            Mengunggah...
                          </span>
                        ) : item.receipt_path ? (
                          <div className="mt-1.5 flex min-h-[44px] items-center gap-1 rounded-[12px] border border-[#0d5a2c]/25 bg-ok px-2.5">
                            <button
                              type="button"
                              disabled={openingReceipt === item.receipt_path}
                              onClick={() =>
                                void handlePreviewReceipt(item.receipt_path!)
                              }
                              title={item.receipt_path.split("/").pop()}
                              className="inline-flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-bold text-okt hover:underline"
                            >
                              <FileText
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {openingReceipt === item.receipt_path
                                  ? "Membuka..."
                                  : item.receipt_path.split("/").pop() ||
                                    "Lihat bukti"}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateItem(idx, { receipt_path: null })
                              }
                              aria-label={`Hapus bukti item ${idx + 1}`}
                              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink hover:bg-card"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <label
                            htmlFor={`receipt-${idx}`}
                            className="mt-1.5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-ctrl-border bg-field px-3 text-xs font-bold text-ink transition-colors hover:border-pr hover:bg-soft"
                          >
                            <Upload
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Unggah bukti (foto / PDF)</span>
                          </label>
                        )}

                        {receiptErr && (
                          <p
                            id={recErrorId}
                            role="alert"
                            className="mt-1 text-xs font-semibold text-nt"
                          >
                            {receiptErr}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-line bg-field p-4">
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, createEmptyItem()])
                }
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border-2 border-dashed border-pr bg-soft px-4 py-2 text-xs font-extrabold text-ink transition-colors hover:bg-pr/25"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah item biaya</span>
              </button>
            </div>
              </>
            )}
          </section>
        </div>

        {/* Right Sticky Summary */}
        <aside className="lg:sticky lg:top-20">
          <div className="space-y-4 rounded-[18px] border border-line bg-card p-5">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                RINGKASAN
              </span>
              <h2 className="mt-1 text-base font-extrabold text-ink">
                {selectedSchedule
                  ? selectedSchedule.title
                  : "Pengeluaran umum"}
              </h2>
              {selectedSchedule && (
                <p className="mt-0.5 text-xs text-muted">
                  {selectedSchedule.client_location}
                </p>
              )}

              <div className="mt-2.5">
                {selectedSchedule ? (
                  selectedScheduleReport?.status === "reviewed" ? (
                    <StatusPill tone="success">
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>Work report di-ACC Direktur</span>
                    </StatusPill>
                  ) : selectedScheduleReport?.status === "submitted" ? (
                    <StatusPill tone="warning">
                      Menunggu ACC Work Report
                    </StatusPill>
                  ) : selectedScheduleReport?.status === "invalid" ? (
                    <StatusPill tone="danger">
                      Work report tidak valid
                    </StatusPill>
                  ) : (
                    <StatusPill tone="warning">
                      Belum ada work report
                    </StatusPill>
                  )
                ) : (
                  <StatusPill tone="neutral">Pengeluaran umum</StatusPill>
                )}
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="divide-y divide-line border-t border-line text-xs">
              {categoryBreakdown.length === 0 ? (
                <div className="flex items-center justify-between py-2.5 text-muted">
                  <span>Belum ada nominal terisi</span>
                  <span className="font-bold text-ink">
                    {formatRupiah(0)}
                  </span>
                </div>
              ) : (
                categoryBreakdown.map((row) => (
                  <div
                    key={row.category}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <span className="text-muted">{row.category}</span>
                    <span className="font-bold text-ink">
                      {formatRupiah(row.amount)}
                    </span>
                  </div>
                ))
              )}

              <div className="flex items-center justify-between gap-2 pt-3">
                <div>
                  <span className="block font-bold text-ink">
                    Total {items.length} item
                  </span>
                  <span className="text-[11px] text-muted">
                    {uploadedReceiptCount} dari {items.length} bukti terunggah
                  </span>
                </div>
                <span className="text-[22px] font-extrabold tracking-tight text-ink">
                  {formatRupiah(totalAmount)}
                </span>
              </div>
            </div>

            {selectedSchedule && teamMembers.length > 1 && recipientBreakdown.length > 0 && (
              <div className="space-y-2 rounded-[14px] border border-line bg-field p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">Pecahan transfer per karyawan</span>
                  <StatusPill tone={recipientBreakdown.length === 1 ? "warning" : "info"}>
                    {recipientBreakdown.length} penerima
                  </StatusPill>
                </div>
                <ul className="divide-y divide-line">
                  {recipientBreakdown.map((rec) => (
                    <li key={rec.profileId} className="flex items-center justify-between py-1.5">
                      <span className="font-semibold text-ink">{rec.name}</span>
                      <span className="font-extrabold text-ink">{formatRupiah(rec.amount)}</span>
                    </li>
                  ))}
                </ul>
                {recipientBreakdown.length === 1 && (
                  <p className="rounded-[10px] bg-warn px-2.5 py-1.5 text-[11px] font-semibold text-wat">
                    Diklaim penuh oleh 1 orang pada jadwal tim. Rekan kerja akan menerima notifikasi untuk konfirmasi Sesuai/Sanggah.
                  </p>
                )}
              </div>
            )}

            {/* Transfer ke Box */}
            <div className="rounded-[14px] border border-line bg-field p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-muted">
                  Transfer ke
                </span>
                <Link
                  to="/karyawan/profil"
                  className="inline-flex min-h-[44px] items-center px-1 text-xs font-extrabold text-ink underline hover:text-pr-text"
                >
                  Ubah
                </Link>
              </div>
              {bankAccountDisplay ? (
                <p className="mt-0.5 text-sm font-extrabold text-ink">
                  {user.bank_name ? `${user.bank_name} · ` : ""}
                  {bankAccountDisplay} · {bankHolderDisplay}
                </p>
              ) : (
                <p className="mt-0.5 text-xs font-bold text-wat">
                  Rekening belum dilengkapi · {bankHolderDisplay}
                </p>
              )}
            </div>

            {/* Submit & Secondary Actions */}
            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting || uploadingIndex !== null}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] bg-pr px-4 py-2.5 text-sm font-extrabold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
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
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                >
                  Batal
                </Link>

                {!revisingClaim ? (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    disabled={submitting || uploadingIndex !== null}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate("/karyawan/klaim-saya")}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-ctrl-border bg-card px-3 py-2 text-xs font-bold text-ink transition-colors hover:bg-soft"
                  >
                    Tutup revisi
                  </button>
                )}
              </div>

              <p className="text-xs leading-relaxed text-muted">
                Direktur akan dinotifikasi setelah klaim diajukan untuk ditinjau
                dan dijadwalkan transfer.
              </p>
            </div>
          </div>
        </aside>
      </form>
      <AppModal
        open={confirmSelfClaimOpen}
        onClose={() => setConfirmSelfClaimOpen(false)}
        title="Konfirmasi pemilik biaya"
        maxWidthClass="max-w-[440px]"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-ink">
            Jadwal ini dikerjakan bersama rekan tim, tetapi seluruh item biaya diisi atas nama{" "}
            <strong>{user.full_name}</strong>. Apakah benar Anda yang membiayai seluruh item tersebut?
          </p>
          <p className="rounded-[12px] border border-line bg-field px-3.5 py-2.5 text-xs text-muted">
            Jika ada biaya yang dibayarkan oleh rekan lain, klik <strong>Periksa lagi</strong> lalu ubah pilihan <strong>Dibayar oleh</strong> pada item terkait agar dana langsung masuk ke rekening yang tepat.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmSelfClaimOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
            >
              Periksa lagi
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void executeSubmit()}
              className="inline-flex min-h-[44px] items-center rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink hover:bg-pr-hover disabled:opacity-50"
            >
              Ya, benar saya semua
            </button>
          </div>
        </div>
      </AppModal>

      <PanicAlertModal
        open={claimLockModalOpen}
        onClose={() => setClaimLockModalOpen(false)}
        title="Belum bisa mengajukan klaim"
        message={claimLockReason}
        detail={
          selectedSchedule ? (
            <div className="space-y-1">
              <p className="font-bold text-ink">{selectedSchedule.title}</p>
              <p className="text-muted">
                {selectedSchedule.client_location} · Jika biaya ini bukan terkait jadwal proyek di atas, pilih{" "}
                <strong className="text-ink">Pengeluaran umum</strong> pada pilihan jadwal.
              </p>
            </div>
          ) : undefined
        }
        primaryLabel="Mengerti"
      />
    </div>
  );
}