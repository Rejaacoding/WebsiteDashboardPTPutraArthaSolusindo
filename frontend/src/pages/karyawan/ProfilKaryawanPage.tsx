import { useState, type FormEvent } from "react";
import { apiRequest } from "../../lib/api";
import type { UserProfile } from "../../types/api";

export function ProfilKaryawanPage({
  user,
  onProfileUpdated,
}: {
  user: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
}) {
  const [bankName, setBankName] = useState(user.bank_name || "");
  const [bankAccountNumber, setBankAccountNumber] = useState(user.bank_account_number || "");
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
      const res = await apiRequest<{ message: string; user: UserProfile }>("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          bank_name: bankName,
          bank_account_number: bankAccountNumber,
          bank_account_holder: bankAccountHolder,
          new_password: newPassword || undefined,
        }),
      });
      setSuccessMessage(res.message);
      setNewPassword("");
      onProfileUpdated(res.user);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal menyimpan profil.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Profil & Rekening Pencairan</h1>
        <p className="mt-1 text-sm text-slate-500">
          Lengkapi data rekening bank agar pencairan klaim biaya operasional berjalan lancar.
        </p>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successMessage}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-2 text-sm">
        <p>
          <span className="text-slate-500">Nama Lengkap:</span>{" "}
          <strong className="text-slate-900">{user.full_name}</strong>
        </p>
        <p>
          <span className="text-slate-500">Email Login:</span>{" "}
          <strong className="text-slate-900">{user.email}</strong>
        </p>
        <p>
          <span className="text-slate-500">Jabatan:</span>{" "}
          <strong className="text-slate-900">{user.jabatan || "Staf Operasional"}</strong>
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 className="text-base font-semibold text-slate-900">Rekening Bank & Keamanan Akun</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="bank-name" className="block text-sm font-medium text-slate-700">
              Nama Bank
            </label>
            <input
              id="bank-name"
              type="text"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Contoh: BCA / Mandiri / BRI"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="bank-number" className="block text-sm font-medium text-slate-700">
              Nomor Rekening
            </label>
            <input
              id="bank-number"
              type="text"
              value={bankAccountNumber}
              onChange={(e) => setBankAccountNumber(e.target.value)}
              placeholder="Masukkan nomor rekening aktif"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="bank-holder" className="block text-sm font-medium text-slate-700">
            Nama Pemilik Rekening
          </label>
          <input
            id="bank-holder"
            type="text"
            value={bankAccountHolder}
            onChange={(e) => setBankAccountHolder(e.target.value)}
            placeholder="Sesuai buku tabungan"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="border-t border-slate-100 pt-4">
          <label htmlFor="new-password" className="block text-sm font-medium text-slate-700">
            Kata Sandi Baru (Kosongkan jika tidak ingin mengubah)
          </label>
          <input
            id="new-password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimal 6 karakter"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="cursor-pointer rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Menyimpan Perubahan..." : "Simpan Profil"}
        </button>
      </form>
    </div>
  );
}