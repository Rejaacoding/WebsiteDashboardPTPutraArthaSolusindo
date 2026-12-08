import { useState, type FormEvent } from "react";
import { apiRequest } from "../../lib/api";
import type { UserProfile } from "../../types/api";
import { UserAvatar } from "../../components/ui/UserAvatar";
import { StatusPill } from "../../components/ui/StatusPill";

export function ProfilKaryawanPage({
  user,
  onProfileUpdated,
}: {
  user: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
}) {
  const [bankName, setBankName] = useState(user.bank_name || "");
  const [bankAccountNumber, setBankAccountNumber] = useState(
    user.bank_account_number || ""
  );
  const [bankAccountHolder, setBankAccountHolder] = useState(
    user.bank_account_holder || user.full_name
  );
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiRequest<{ message: string; user: UserProfile }>(
        "/api/auth/profile",
        {
          method: "PATCH",
          body: JSON.stringify({
            bank_name: bankName,
            bank_account_number: bankAccountNumber,
            bank_account_holder: bankAccountHolder,
            new_password: newPassword || undefined,
          }),
        }
      );
      setSuccessMessage(res.message);
      setNewPassword("");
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
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[#1C1917]">
            Profil & Rekening Pencairan
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Lengkapi data rekening bank agar pencairan klaim biaya operasional
            berjalan lancar.
          </p>
        </div>
        <img
          src="/mascots/profil.png"
          alt="Maskot PT Putra Artha Solusindo"
          width={64}
          height={64}
          className="hidden h-16 w-16 shrink-0 object-contain sm:block"
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      <div className="rounded-xl border border-[#E7E0D8] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E0D8] pb-3.5">
          <div className="flex items-center gap-3">
            <UserAvatar name={user.full_name} size="lg" />
            <div className="min-w-0">
              <p className="text-base font-semibold text-[#1C1917]">
                {user.full_name}
              </p>
              <p className="text-sm text-[#57534E]">
                {user.jabatan || "Staf Operasional"}
              </p>
            </div>
          </div>

          <StatusPill tone={hasBankDetails ? "success" : "warning"}>
            {hasBankDetails ? "Rekening lengkap" : "Rekening belum lengkap"}
          </StatusPill>
        </div>

        <dl className="mt-3.5 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg bg-[#FAF8F6] px-3 py-2">
            <dt className="text-xs font-medium text-[#78716C]">Email Login</dt>
            <dd className="mt-0.5 font-medium text-[#1C1917]">{user.email}</dd>
          </div>
          <div className="rounded-lg bg-[#FAF8F6] px-3 py-2">
            <dt className="text-xs font-medium text-[#78716C]">Peran Akun</dt>
            <dd className="mt-0.5 font-medium capitalize text-[#1C1917]">
              {user.role}
            </dd>
          </div>
        </dl>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-[#E7E0D8] bg-white p-5 shadow-sm"
      >
        <div>
          <h2 className="text-base font-semibold text-[#1C1917]">
            Rekening Bank & Keamanan Akun
          </h2>
          <p className="mt-0.5 text-xs text-[#78716C]">
            Data rekening akan dicatat saat pengajuan klaim disetujui untuk
            transfer.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="bank-name"
              className="block text-sm font-medium text-[#1C1917]"
            >
              Nama Bank
            </label>
            <input
              id="bank-name"
              type="text"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Contoh: BCA / Mandiri / BRI"
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20"
            />
          </div>

          <div>
            <label
              htmlFor="bank-number"
              className="block text-sm font-medium text-[#1C1917]"
            >
              Nomor Rekening
            </label>
            <input
              id="bank-number"
              type="text"
              value={bankAccountNumber}
              onChange={(e) => setBankAccountNumber(e.target.value)}
              placeholder="Masukkan nomor rekening aktif"
              className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="bank-holder"
            className="block text-sm font-medium text-[#1C1917]"
          >
            Nama Pemilik Rekening
          </label>
          <input
            id="bank-holder"
            type="text"
            value={bankAccountHolder}
            onChange={(e) => setBankAccountHolder(e.target.value)}
            placeholder="Sesuai buku tabungan"
            className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20"
          />
        </div>

        <div className="border-t border-[#E7E0D8] pt-4">
          <label
            htmlFor="new-password"
            className="block text-sm font-medium text-[#1C1917]"
          >
            Kata Sandi Baru (Kosongkan jika tidak ingin mengubah)
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimal 6 karakter"
            className="mt-1.5 w-full rounded-lg border border-[#D6CCC2] bg-white px-3.5 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20"
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-lg bg-[#C2410C] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:opacity-50"
          >
            {saving ? "Menyimpan Perubahan..." : "Simpan Profil"}
          </button>
        </div>
      </form>
    </div>
  );
}
