import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { StatusPill } from "../../components/ui/StatusPill";
import { Camera, Trash2, Upload } from "lucide-react";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { AppModal } from "../../components/ui/AppModal";
import { AvatarCropModal } from "../../components/ui/AvatarCropModal";
import { PanicAlertModal } from "../../components/ui/PanicAlertModal";
import { setSyncedAvatar } from "../../lib/avatar";
import { apiRequest, saveSession } from "../../lib/api";
import type { AvailabilityStatus, UserProfile } from "../../types/api";

const BANK_ACCOUNT_REGEX = /^[0-9\s-]{5,30}$/;

const AVAILABILITY_OPTIONS: Array<{
  value: AvailabilityStatus;
  label: string;
  mode: "time" | "days";
  tone: "success" | "info" | "warning" | "danger" | "neutral";
}> = [
  { value: "bekerja", label: "Bekerja", mode: "time", tone: "success" },
  { value: "beristirahat", label: "Beristirahat", mode: "time", tone: "info" },
  { value: "libur", label: "Libur", mode: "days", tone: "neutral" },
  { value: "sakit", label: "Sakit", mode: "days", tone: "danger" },
  { value: "izin", label: "Izin", mode: "days", tone: "warning" },
];

export function ProfilKaryawanPage({
  user,
  onProfileUpdated,
}: {
  user: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
}) {
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false);
  const avatarMenuRef = useRef<HTMLDivElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!avatarMenuOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(event.target as Node)) {
        setAvatarMenuOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === "Escape") setAvatarMenuOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [avatarMenuOpen]);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null);
  const [bankNameDraft, setBankNameDraft] = useState<string | null>(null);
  const [bankAccountNumberDraft, setBankAccountNumberDraft] = useState<
    string | null
  >(null);
  const [bankAccountHolderDraft, setBankAccountHolderDraft] = useState<
    string | null
  >(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [accountNumberError, setAccountNumberError] = useState<string | null>(
    null
  );
  const [currentPasswordError, setCurrentPasswordError] = useState<string | null>(
    null
  );
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>(
    user.availability_status || "bekerja"
  );
  const [statusStartTime, setStatusStartTime] = useState<string>(
    user.status_start_time || "08:00"
  );
  const [statusEndTime, setStatusEndTime] = useState<string>(
    user.status_end_time || "17:00"
  );
  const [statusDays, setStatusDays] = useState<string>(
    user.status_days ? String(user.status_days) : "1"
  );
  const [statusNote, setStatusNote] = useState<string>(user.status_note || "");
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [panicAlert, setPanicAlert] = useState<{ title: string; message: string } | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);

  const activeStatusMeta =
    AVAILABILITY_OPTIONS.find((opt) => opt.value === availabilityStatus) ||
    AVAILABILITY_OPTIONS[0];
  const savedStatusMeta =
    AVAILABILITY_OPTIONS.find((opt) => opt.value === (user.availability_status || "bekerja")) ||
    AVAILABILITY_OPTIONS[0];

  async function handleSaveStatus(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusSuccess(null);

    if (activeStatusMeta.mode === "time") {
      if (!statusStartTime || !statusEndTime) {
        setPanicAlert({
          title: "Jam status belum lengkap",
          message: `Untuk status ${activeStatusMeta.label}, Anda wajib mengisi jam mulai dan jam selesai.`,
        });
        return;
      }
    } else {
      const daysNum = Number(statusDays);
      if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 30) {
        setPanicAlert({
          title: "Jumlah hari tidak valid",
          message: `Untuk status ${activeStatusMeta.label}, masukkan jumlah hari antara 1 sampai 30 hari.`,
        });
        return;
      }
    }

    setSavingStatus(true);
    try {
      const res = await apiRequest<{ message: string; user: UserProfile }>(
        "/api/auth/profile",
        {
          method: "PATCH",
          body: JSON.stringify({
            availability_status: availabilityStatus,
            status_start_time: activeStatusMeta.mode === "time" ? statusStartTime : null,
            status_end_time: activeStatusMeta.mode === "time" ? statusEndTime : null,
            status_days: activeStatusMeta.mode === "days" ? Number(statusDays) : null,
            status_note: statusNote.trim() || null,
          }),
        }
      );
      onProfileUpdated(res.user);
      setStatusSuccess(res.message || "Status aktivitas berhasil diperbarui.");
      setStatusModalOpen(false);
    } catch (err) {
      setPanicAlert({
        title: "Gagal menyimpan status",
        message: err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan status.",
      });
    } finally {
      setSavingStatus(false);
    }
  }

  const bankName = bankNameDraft ?? (user.bank_name || "");
  const bankAccountNumber =
    bankAccountNumberDraft ?? (user.bank_account_number || "");
  const bankAccountHolder =
    bankAccountHolderDraft ?? (user.bank_account_holder || user.full_name);

  function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarMsg(null);
    setAvatarError(null);

    if (!file.type.startsWith("image/")) {
      setAvatarError("Pilih berkas gambar (JPG, PNG, atau WEBP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError("Ukuran berkas maksimal 5 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => setAvatarError("Gagal membaca berkas gambar.");
    reader.onload = () => setCropSource(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function handleConfirmCrop(croppedDataUrl: string) {
    setSavingAvatar(true);
    setAvatarError(null);
    setAvatarMsg(null);
    try {
      const res = await apiRequest<{ message: string; avatar_url: string | null }>(
        "/api/auth/avatar",
        {
          method: "POST",
          body: JSON.stringify({ base64_data: croppedDataUrl }),
        }
      );
      setSyncedAvatar(user.id, res.avatar_url);
      onProfileUpdated({ ...user, avatar_url: res.avatar_url });
      setCropSource(null);
      setAvatarMsg(res.message);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Gagal menyimpan foto profil.");
    } finally {
      setSavingAvatar(false);
    }
  }

  async function handleResetAvatar() {
    setSavingAvatar(true);
    setAvatarError(null);
    setAvatarMsg(null);
    try {
      const res = await apiRequest<{ message: string; avatar_url: null }>(
        "/api/auth/avatar",
        { method: "DELETE" }
      );
      setSyncedAvatar(user.id, null, user.full_name);
      onProfileUpdated({ ...user, avatar_url: null });
      setAvatarMsg(res.message);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Gagal mengembalikan avatar maskot.");
    } finally {
      setSavingAvatar(false);
    }
  }
  const isDirector = user.role === "direktur";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setAccountNumberError(null);
    setCurrentPasswordError(null);
    setPasswordError(null);

    const trimmedBankNumber = bankAccountNumber.trim();
    const trimmedPassword = newPassword.trim();
    let hasFieldError = false;

    if (!isDirector && trimmedBankNumber && !BANK_ACCOUNT_REGEX.test(trimmedBankNumber)) {
      setAccountNumberError(
        "Nomor rekening harus berupa angka sepanjang 5 sampai 30 digit."
      );
      hasFieldError = true;
    }

    if (trimmedPassword) {
      if (!currentPassword) {
        setCurrentPasswordError(
          "Kata sandi saat ini wajib diisi untuk mengubah kata sandi."
        );
        hasFieldError = true;
      }
      if (trimmedPassword.length < 8) {
        setPasswordError("Kata sandi baru minimal 8 karakter.");
        hasFieldError = true;
      }
    }

    if (isDirector && !trimmedPassword) {
      setPasswordError("Masukkan kata sandi baru minimal 8 karakter untuk memperbarui keamanan akun.");
      hasFieldError = true;
    }

    if (hasFieldError) {
      return;
    }

    setSaving(true);

    try {
      const res = await apiRequest<{
        message: string;
        token?: string;
        user: UserProfile;
      }>("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(
          isDirector
            ? {
                current_password: trimmedPassword ? currentPassword : undefined,
                new_password: trimmedPassword || undefined,
              }
            : {
                bank_name: bankName.trim(),
                bank_account_number: trimmedBankNumber,
                bank_account_holder: bankAccountHolder.trim(),
                current_password: trimmedPassword ? currentPassword : undefined,
                new_password: trimmedPassword || undefined,
              }
        ),
      });
      if (res.token) {
        saveSession(res.token, res.user);
      }
      setSuccessMessage(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setBankNameDraft(null);
      setBankAccountNumberDraft(null);
      setBankAccountHolderDraft(null);
      onProfileUpdated(res.user);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Gagal menyimpan profil."
      );
    } finally {
      setSaving(false);
    }
  }

  const hasBankDetails = Boolean(
    user.bank_name && user.bank_account_number && user.bank_account_holder
  );

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-8">
      <PageHeader
        title={isDirector ? "Edit Profile" : "Edit Profile & Rekening"}
        subtitle={
          isDirector
            ? "Kelola foto profil, status aktivitas, dan keamanan akun Direktur."
            : "Lengkapi data rekening bank agar pencairan klaim biaya operasional berjalan lancar."
        }
        mascot="m1"
      />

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

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-[#0d5a2c]/20 bg-ok px-4 py-3 text-sm font-semibold text-okt"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Profile Summary Card */}
      <section className="pas-stagger-in rounded-[18px] border border-line bg-card p-5">
        <div className="flex flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full min-w-0 items-center gap-4 sm:w-auto sm:flex-1">
            <div ref={avatarMenuRef} className="relative flex shrink-0 flex-col items-center gap-2">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="sr-only"
              />
              <button
                type="button"
                aria-label="Menu foto profil"
                aria-haspopup="menu"
                aria-expanded={avatarMenuOpen}
                onClick={() => setAvatarMenuOpen((prev) => !prev)}
                className="group relative rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <UserAvatar
                  name={user.full_name}
                  role={user.role}
                  userId={user.id}
                  avatarUrl={user.avatar_url}
                  size="xl"
                  className="h-[92px] w-[92px] sm:h-[96px] sm:w-[96px]"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                >
                  <Camera className="h-6 w-6" />
                </span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-pr text-ink shadow-sm"
                >
                  <Camera className="h-3.5 w-3.5" />
                </span>
              </button>

              {avatarMenuOpen && (
                <div
                  role="menu"
                  aria-label="Opsi foto profil"
                  className="pas-pop absolute left-0 top-[calc(100%+4px)] z-50 w-[196px] overflow-hidden rounded-[14px] border border-line bg-card p-1.5 shadow-[0_14px_34px_rgba(23,17,12,0.18)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAvatarMenuOpen(false);
                      setPhotoPreviewOpen(true);
                    }}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-xs font-bold text-ink transition-colors hover:bg-soft"
                  >
                    <Eye className="h-4 w-4 text-muted" aria-hidden="true" />
                    <span>Lihat foto</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAvatarMenuOpen(false);
                      avatarInputRef.current?.click();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-xs font-bold text-ink transition-colors hover:bg-soft"
                  >
                    <Upload className="h-4 w-4 text-muted" aria-hidden="true" />
                    <span>Unggah foto</span>
                  </button>
                  {Boolean(user.avatar_url) && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={savingAvatar}
                      onClick={() => {
                        setAvatarMenuOpen(false);
                        void handleResetAvatar();
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-xs font-bold text-nt transition-colors hover:bg-err/70 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>Hapus foto</span>
                    </button>
                  )}
                </div>
              )}

              {avatarMsg && <p className="text-center text-[11px] font-semibold text-okt">{avatarMsg}</p>}
              {avatarError && <p role="alert" className="text-center text-[11px] font-semibold text-nt">{avatarError}</p>}
            </div>
            <div className="min-w-0 flex-1 self-center">
              <h2 className="text-[22px] font-extrabold leading-tight text-ink sm:truncate sm:text-xl">
                {user.full_name}
              </h2>
              <p className="mt-1 text-[15px] font-semibold leading-snug text-muted sm:truncate sm:text-sm">
                {user.role === "direktur" ? "Direktur" : user.jabatan || "Staf Operasional"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAvailabilityStatus(user.availability_status || "bekerja");
                setStatusStartTime(user.status_start_time || "08:00");
                setStatusEndTime(user.status_end_time || "17:00");
                setStatusDays(user.status_days ? String(user.status_days) : "1");
                setStatusNote(user.status_note || "");
                setStatusModalOpen(true);
              }}
              title="Klik untuk mengatur status aktivitas"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-ctrl-border bg-field px-3.5 py-1.5 text-xs font-bold text-ink transition-colors hover:border-pr hover:bg-soft"
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${
                  savedStatusMeta.tone === "success"
                    ? "bg-okt"
                    : savedStatusMeta.tone === "info"
                      ? "bg-[#3b82f6]"
                      : savedStatusMeta.tone === "danger"
                        ? "bg-nt"
                        : savedStatusMeta.tone === "warning"
                          ? "bg-pending"
                          : "bg-muted"
                }`}
              />
              <span>
                {savedStatusMeta.label}
                {savedStatusMeta.mode === "time" && user.status_start_time && user.status_end_time
                  ? ` · ${user.status_start_time}-${user.status_end_time}`
                  : savedStatusMeta.mode === "days" && user.status_days
                    ? ` · ${user.status_days} hari`
                    : ""}
              </span>
            </button>
            {!isDirector && (
              <StatusPill tone={hasBankDetails ? "success" : "warning"}>
                {hasBankDetails ? "Rekening lengkap" : "Rekening belum lengkap"}
              </StatusPill>
            )}
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-[14px] border border-line bg-field px-3.5 py-2.5">
            <dt className="text-xs font-bold text-muted">Email Login</dt>
            <dd className="mt-0.5 truncate font-bold text-ink">{user.email}</dd>
          </div>
          <div className="rounded-[14px] border border-line bg-field px-3.5 py-2.5">
            <dt className="text-xs font-bold text-muted">Peran Akun</dt>
            <dd className="mt-0.5 font-bold capitalize text-ink">
              {user.role}
            </dd>
          </div>
        </dl>
      </section>

      {statusSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-okt/20 bg-ok px-4 py-3 text-sm font-semibold text-okt"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusSuccess}</span>
        </div>
      )}

      {/* Modal Pop-up Status Aktivitas (gaya GitHub, terbuka saat tombol status di dekat profil diklik) */}
      <AppModal
        open={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        title="Status Aktivitas Saat Ini"
        subtitle="Perbarui status agar rekan kerja dan Direktur mengetahui ketersediaan Anda."
        maxWidthClass="max-w-[520px]"
      >
        <form noValidate onSubmit={handleSaveStatus} className="space-y-4">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Pilih status aktivitas">
            {AVAILABILITY_OPTIONS.map((opt) => {
              const active = availabilityStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setAvailabilityStatus(opt.value);
                    setStatusSuccess(null);
                  }}
                  className={`min-h-[44px] rounded-[12px] border px-4 py-2 text-xs font-bold transition-colors ${
                    active
                      ? "border-pr bg-pr text-ink"
                      : "border-ctrl-border bg-field text-ink hover:bg-soft"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {activeStatusMeta.mode === "time" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="status-start-time" className="block text-xs font-bold text-ink">
                  Jam Mulai (WIB) *
                </label>
                <input
                  id="status-start-time"
                  type="time"
                  required
                  value={statusStartTime}
                  onChange={(e) => setStatusStartTime(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="status-end-time" className="block text-xs font-bold text-ink">
                  Jam Selesai (WIB) *
                </label>
                <input
                  id="status-end-time"
                  type="time"
                  required
                  value={statusEndTime}
                  onChange={(e) => setStatusEndTime(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="max-w-xs">
              <label htmlFor="status-days" className="block text-xs font-bold text-ink">
                Berapa Hari ({activeStatusMeta.label}) *
              </label>
              <input
                id="status-days"
                type="number"
                min={1}
                max={30}
                required
                value={statusDays}
                onChange={(e) => setStatusDays(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="status-note" className="block text-xs font-bold text-ink">
              Keterangan singkat (opsional)
            </label>
            <input
              id="status-note"
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Contoh: Sedang di klien Gubeng atau istirahat siang"
              className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setStatusModalOpen(false)}
              className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingStatus}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-pr px-5 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
            >
              {savingStatus ? "Menyimpan..." : "Simpan status aktivitas"}
            </button>
          </div>
        </form>
      </AppModal>
      <AppModal
        open={photoPreviewOpen}
        onClose={() => setPhotoPreviewOpen(false)}
        title={`Foto Profil · ${user.full_name}`}
        maxWidthClass="max-w-[420px]"
      >
        <div className="flex flex-col items-center gap-4 py-2">
          <UserAvatar
            name={user.full_name}
            role={user.role}
            userId={user.id}
            avatarUrl={user.avatar_url}
            size="xl"
            className="h-56 w-56 border-[3px]"
          />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPhotoPreviewOpen(false);
                avatarInputRef.current?.click();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] bg-pr px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Unggah foto baru</span>
            </button>
            {Boolean(user.avatar_url) && (
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => {
                  setPhotoPreviewOpen(false);
                  void handleResetAvatar();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border border-nt/30 bg-err px-4 py-2 text-xs font-bold text-nt transition-colors hover:bg-err/80 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Hapus foto</span>
              </button>
            )}
          </div>
        </div>
      </AppModal>

      <PanicAlertModal
        open={Boolean(panicAlert)}
        onClose={() => setPanicAlert(null)}
        title={panicAlert?.title || "Perhatian"}
        message={panicAlert?.message || ""}
        primaryLabel="Perbaiki input"
      />

      {/* Bank & Password Form */}
      <form
        noValidate
        onSubmit={handleSubmit}
        className="space-y-4 rounded-[18px] border border-line bg-card p-5"
      >
        <div>
          <h2 className="text-base font-extrabold text-ink">
            {isDirector ? "Keamanan Akun" : "Rekening Bank & Keamanan Akun"}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {isDirector
              ? "Perbarui kata sandi akun Anda secara berkala. Mengganti kata sandi akan mencabut sesi lama."
              : "Data rekening akan dicatat saat pengajuan klaim disetujui untuk transfer oleh Direktur."}
          </p>
        </div>

        {!isDirector && (
          <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="bank-name"
              className="block text-xs font-bold text-ink"
            >
              Nama Bank
            </label>
            <input
              id="bank-name"
              type="text"
              value={bankName}
              onChange={(e) => setBankNameDraft(e.target.value)}
              placeholder="Contoh: BCA / Mandiri / BRI"
              className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bank-number"
              className="block text-xs font-bold text-ink"
            >
              Nomor Rekening
            </label>
            <input
              id="bank-number"
              type="text"
              inputMode="numeric"
              value={bankAccountNumber}
              aria-invalid={Boolean(accountNumberError)}
              aria-describedby={
                accountNumberError ? "bank-number-error" : "bank-number-hint"
              }
              onChange={(e) => {
                setBankAccountNumberDraft(e.target.value);
                if (accountNumberError) {
                  const val = e.target.value.trim();
                  if (!val || BANK_ACCOUNT_REGEX.test(val)) {
                    setAccountNumberError(null);
                  }
                }
              }}
              placeholder="Masukkan nomor rekening aktif"
              className={`mt-1.5 min-h-[44px] w-full rounded-[12px] border bg-field px-3.5 py-2 text-sm text-ink focus:outline-none ${
                accountNumberError
                  ? "border-[#9a1b1b]"
                  : "border-ctrl-border focus:border-pr"
              }`}
            />
            <p id="bank-number-hint" className="mt-1 text-xs text-muted">
              5 sampai 30 karakter angka (spasi atau tanda hubung diperbolehkan).
            </p>
            {accountNumberError && (
              <p
                id="bank-number-error"
                role="alert"
                className="mt-1 text-xs font-semibold text-nt"
              >
                {accountNumberError}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="bank-holder"
            className="block text-xs font-bold text-ink"
          >
            Nama Pemilik Rekening
          </label>
          <input
            id="bank-holder"
            type="text"
            value={bankAccountHolder}
            onChange={(e) => setBankAccountHolderDraft(e.target.value)}
            placeholder="Sesuai buku tabungan"
            className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-ctrl-border bg-field px-3.5 py-2 text-sm text-ink focus:border-pr focus:outline-none"
          />
        </div>
          </>
        )}

        <div className={isDirector ? "space-y-4" : "space-y-4 border-t border-line pt-4"}>
          <div>
            <label
              htmlFor="current-password"
              className="block text-xs font-bold text-ink"
            >
              Kata Sandi Saat Ini (wajib diisi jika mengganti kata sandi)
            </label>
            <div className="relative mt-1.5">
              <input
                id="current-password"
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                value={currentPassword}
                aria-invalid={Boolean(currentPasswordError)}
                aria-describedby={
                  currentPasswordError
                    ? "current-password-error"
                    : "current-password-hint"
                }
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (currentPasswordError && e.target.value) {
                    setCurrentPasswordError(null);
                  }
                }}
                placeholder="Masukkan kata sandi saat ini"
                className={`min-h-[44px] w-full rounded-[12px] border bg-field py-2 pl-3.5 pr-12 text-sm text-ink focus:outline-none ${
                  currentPasswordError
                    ? "border-[#9a1b1b]"
                    : "border-ctrl-border focus:border-pr"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={
                  showCurrentPassword
                    ? "Sembunyikan kata sandi saat ini"
                    : "Tampilkan kata sandi saat ini"
                }
                className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[10px] text-muted transition-colors hover:text-ink"
              >
                {showCurrentPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p id="current-password-hint" className="mt-1 text-xs text-muted">
              Diperlukan untuk memverifikasi identitas dan mencabut sesi lama.
            </p>
            {currentPasswordError && (
              <p
                id="current-password-error"
                role="alert"
                className="mt-1 text-xs font-semibold text-nt"
              >
                {currentPasswordError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-bold text-ink"
            >
              Kata Sandi Baru (kosongkan jika tidak ingin mengubah)
            </label>
            <div className="relative mt-1.5">
              <input
                id="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={newPassword}
                aria-invalid={Boolean(passwordError)}
                aria-describedby={
                  passwordError ? "new-password-error" : "new-password-hint"
                }
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (
                    passwordError &&
                    (!e.target.value.trim() || e.target.value.trim().length >= 8)
                  ) {
                    setPasswordError(null);
                  }
                }}
                placeholder="Minimal 8 karakter"
                className={`min-h-[44px] w-full rounded-[12px] border bg-field py-2 pl-3.5 pr-12 text-sm text-ink focus:outline-none ${
                  passwordError
                    ? "border-[#9a1b1b]"
                    : "border-ctrl-border focus:border-pr"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"
                }
                className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[10px] text-muted transition-colors hover:text-ink"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p id="new-password-hint" className="mt-1 text-xs text-muted">
              Minimal 8 karakter jika ingin mengganti kata sandi.
            </p>
            {passwordError && (
              <p
                id="new-password-error"
                role="alert"
                className="mt-1 text-xs font-semibold text-nt"
              >
                {passwordError}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-line pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-pr px-5 py-2.5 text-sm font-extrabold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
          >
            {saving ? "Menyimpan Perubahan..." : "Simpan Profil"}
          </button>
        </div>
      </form>

      <AvatarCropModal
        open={Boolean(cropSource)}
        imageSrc={cropSource}
        saving={savingAvatar}
        onClose={() => setCropSource(null)}
        onConfirm={(dataUrl) => void handleConfirmCrop(dataUrl)}
      />
    </div>
  );
}
