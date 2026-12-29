import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const manageUser = require("../../scripts/manage-user.cjs") as {
  BCRYPT_ROUNDS: number;
  MIN_PASSWORD_LENGTH: number;
  normalizeEmail: (raw: string) => string;
  parseCliArgs: (argv: string[]) => {
    command?: string;
    flags?: Record<string, string>;
    error?: string;
  };
  validateCreateInput: (input: {
    email?: string;
    fullName?: string;
    role?: string;
    jabatan?: string;
    password?: string;
    confirmPassword?: string;
  }) => {
    data?: {
      email: string;
      full_name: string;
      role: string;
      jabatan: string | null;
      password: string;
    };
    error?: string;
  };
  validateResetPasswordInput: (input: {
    email?: string;
    password?: string;
    confirmPassword?: string;
  }) => {
    data?: { email: string; password: string };
    error?: string;
  };
  hashPassword: (plain: string) => Promise<string>;
};

describe("Admin CLI manage-user.cjs - Validasi, Normalisasi, & Hashing (Tanpa DB)", () => {
  it("normalizeEmail melakukan trim dan lowercase penuh", () => {
    expect(manageUser.normalizeEmail("  Budi.Santoso@PAS.Local  ")).toBe("budi.santoso@pas.local");
  });

  it("parseCliArgs mem-parsing create & reset-password dan menolak flag --password agar sandi tidak bocor ke PSReadLine", () => {
    const okCreate = manageUser.parseCliArgs([
      "create",
      "--email",
      "Budi@PAS.local",
      "--name",
      "Budi Santoso",
      "--role",
      "karyawan",
      "--jabatan",
      "Teknisi",
    ]);
    expect(okCreate.error).toBeUndefined();
    expect(okCreate.command).toBe("create");
    expect(okCreate.flags?.email).toBe("Budi@PAS.local");

    const okReset = manageUser.parseCliArgs(["reset-password", "--email=adit@pas.local"]);
    expect(okReset.error).toBeUndefined();
    expect(okReset.command).toBe("reset-password");
    expect(okReset.flags?.email).toBe("adit@pas.local");

    const blockedPwdFlag = manageUser.parseCliArgs([
      "reset-password",
      "--email",
      "adit@pas.local",
      "--password",
      "Rahasia123",
    ]);
    expect(blockedPwdFlag.error).toContain("PSReadLine");

    const blockedPwdEq = manageUser.parseCliArgs([
      "create",
      "--email",
      "a@pas.local",
      "--password=Rahasia123",
    ]);
    expect(blockedPwdEq.error).toContain("PSReadLine");

    const badCmd = manageUser.parseCliArgs(["delete", "--email", "a@pas.local"]);
    expect(badCmd.error).toContain("Sub-perintah tidak valid");
  });

  it("validateCreateInput menolak role tidak sesuai skema, email salah, nama pendek, sandi < 8 karakter, dan konfirmasi tidak cocok", () => {
    expect(
      manageUser.validateCreateInput({
        email: "bukan-email",
        fullName: "Budi",
        role: "karyawan",
        password: "Password123",
        confirmPassword: "Password123",
      }).error
    ).toContain("email");

    expect(
      manageUser.validateCreateInput({
        email: "budi@pas.local",
        fullName: "Budi",
        role: "superadmin",
        password: "Password123",
        confirmPassword: "Password123",
      }).error
    ).toContain("Role tidak valid");

    expect(
      manageUser.validateCreateInput({
        email: "budi@pas.local",
        fullName: "Budi",
        role: "karyawan",
        password: "1234567",
        confirmPassword: "1234567",
      }).error
    ).toContain("minimal 8 karakter");

    expect(
      manageUser.validateCreateInput({
        email: "budi@pas.local",
        fullName: "Budi",
        role: "direktur",
        password: "Password123",
        confirmPassword: "Password999",
      }).error
    ).toContain("tidak cocok");

    const valid = manageUser.validateCreateInput({
      email: "  Budi@PAS.Local ",
      fullName: "  Budi Santoso  ",
      role: "KARYAWAN",
      jabatan: "  Teknisi Lapangan ",
      password: "Password123",
      confirmPassword: "Password123",
    });
    expect(valid.error).toBeUndefined();
    expect(valid.data).toEqual({
      email: "budi@pas.local",
      full_name: "Budi Santoso",
      role: "karyawan",
      jabatan: "Teknisi Lapangan",
      password: "Password123",
    });
  });

  it("validateResetPasswordInput memvalidasi email, panjang minimal 8 karakter, dan kecocokan konfirmasi", () => {
    expect(
      manageUser.validateResetPasswordInput({
        email: "adit@pas.local",
        password: "pendek",
        confirmPassword: "pendek",
      }).error
    ).toContain("minimal 8 karakter");

    const ok = manageUser.validateResetPasswordInput({
      email: "  Adit@PAS.Local ",
      password: "SandiBaru2026!",
      confirmPassword: "SandiBaru2026!",
    });
    expect(ok.error).toBeUndefined();
    expect(ok.data).toEqual({
      email: "adit@pas.local",
      password: "SandiBaru2026!",
    });
  });

  it("hashPassword menghasilkan hash bcryptjs rounds 12 yang kompatibel dengan auth.routes.ts", async () => {
    expect(manageUser.BCRYPT_ROUNDS).toBe(12);
    const hash = await manageUser.hashPassword("SandiHandover2026");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await bcrypt.compare("SandiHandover2026", hash)).toBe(true);
    expect(await bcrypt.compare("SalahSandi", hash)).toBe(false);
  });
});
