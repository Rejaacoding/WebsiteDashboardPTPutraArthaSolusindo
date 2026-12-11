import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { StatusPill } from "../../components/ui/StatusPill";
import { Camera, RotateCcw } from "lucide-react";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { AvatarCropModal } from "../../components/ui/AvatarCropModal";
import { setSyncedAvatar } from "../../lib/avatar";
import { apiRequest } from "../../lib/api";
import type { UserProfile } from "../../types/api";

const BANK_ACCOUNT_REGEX = /^[0-9\s-]{5,30}$/;

export function ProfilKaryawanPage({
  user,
  onProfileUpdated,
}: {
  user: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
}) {
  const [cropSource, setCropSource] = useState<string | null>(null);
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
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [accountNumberError, setAccountNumberError] = useState<string | null>(
    null
  );
  const [passwordError, setPasswordError] = useState<string | null>(null);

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
      setSyncedAvatar(user.id, null);
      onProfileUpdated({ ...user, avatar_url: null });
      setAvatarMsg(res.message);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Gagal mengembalikan avatar maskot.");
    } finally {
      setSavingAvatar(false);
    }
  }
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setAccountNumberError(null);
    setPasswordError(null);

    const trimmedBankNumber = bankAccountNumber.trim();
    const trimmedPassword = newPassword.trim();
    let hasFieldError = false;

    if (trimmedBankNumber && !BANK_ACCOUNT_REGEX.test(trimmedBankNumber)) {
      setAccountNumberError(
        "Nomor rekening harus berupa angka sepanjang 5 sampai 30 digit."
      );
      hasFieldError = true;
    }

    if (trimmedPassword && trimmedPassword.length < 6) {
      setPasswordError("Kata sandi baru minimal 6 karakter.");
      hasFieldError = true;
    }

    if (hasFieldError) {
      return;
    }

    setSaving(true);

    try {
      const res = await apiRequest<{ message: string; user: UserProfile }>(
        "/api/auth/profile",
        {
          method: "PATCH",
          body: JSON.stringify({
            bank_name: bankName.trim(),
            bank_account_number: trimmedBankNumber,
            bank_account_holder: bankAccountHolder.trim(),
            new_password: trimmedPassword || undefined,
          }),
        }
      );
      setSuccessMessage(res.message);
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
        title="Profil & Rekening Pencairan"
        subtitle="Lengkapi data rekening bank agar pencairan klaim biaya operasional berjalan lancar."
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex flex-col items-center gap-2">
              <UserAvatar name={user.full_name} role={user.role} userId={user.id} avatarUrl={user.avatar_url} size="xl" />
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-ctrl-border bg-card px-2.5 py-1 text-[12px] font-bold text-ink transition-colors hover:bg-soft">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ganti foto</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarUpload} className="sr-only" />
                </label>
                {Boolean(user.avatar_url) && (
                  <button type="button" disabled={savingAvatar} onClick={() => void handleResetAvatar()} className="inline-flex min-h-[34px] items-center gap-1 rounded-[10px] border border-line bg-field px-2 py-1 text-[12px] font-bold text-muted hover:bg-soft hover:text-ink">
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Maskot</span>
                  </button>
                )}
              </div>
              {avatarMsg && <p className="text-center text-[11px] font-semibold text-okt">{avatarMsg}</p>}
              {avatarError && <p role="alert" className="text-center text-[11px] font-semibold text-nt">{avatarError}</p>}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-ink">
                {user.full_name}
              </h2>
              <p className="truncate text-sm text-muted">
                {user.jabatan || "Staf Operasional"}
              </p>
            </div>
          </div>

          <StatusPill tone={hasBankDetails ? "success" : "warning"}>
            {hasBankDetails ? "Rekening lengkap" : "Rekening belum lengkap"}
          </StatusPill>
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

      {/* Bank & Password Form */}
      <form
        noValidate
        onSubmit={handleSubmit}
        className="space-y-4 rounded-[18px] border border-line bg-card p-5"
      >
        <div>
          <h2 className="text-base font-extrabold text-ink">
            Rekening Bank & Keamanan Akun
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Data rekening akan dicatat saat pengajuan klaim disetujui untuk
            transfer oleh Direktur.
          </p>
        </div>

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

        <div className="border-t border-line pt-4">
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
                  (!e.target.value.trim() || e.target.value.trim().length >= 6)
                ) {
                  setPasswordError(null);
                }
              }}
              placeholder="Minimal 6 karakter"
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
                showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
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
            Minimal 6 karakter jika ingin mengganti kata sandi.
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
