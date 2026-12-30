import { EventEmitter } from "node:events";
import bcrypt from "bcryptjs";
import { describe, expect, it, vi } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const manageUser = require("../../scripts/manage-user.cjs") as {
  BCRYPT_ROUNDS: number;
  MIN_PASSWORD_LENGTH: number;
  normalizeEmail: (raw: string) => string;
  parseCliArgs: (argv: string[]) => {
    command?: string;
    flags?: Record<string, string>;
    dryRun?: boolean;
    error?: string;
  };
  validateCreateProfileFields: (input: {
    email?: string;
    fullName?: string;
    role?: string;
    jabatan?: string;
  }) => {
    data?: {
      email: string;
      full_name: string;
      role: string;
      jabatan: string | null;
    };
    error?: string;
  };
  validateResetEmailField: (input: { email?: string }) => {
    data?: { email: string };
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
  promptHidden: (
    promptLabel: string,
    io?: {
      stdin: EventEmitter & {
        isTTY: boolean;
        isRaw?: boolean;
        setRawMode: (mode: boolean) => void;
        resume: () => void;
        pause: () => void;
        setEncoding: (enc: string) => void;
      };
      stdout: { write: (s: string) => boolean };
    }
  ) => Promise<string>;
  runCli: (
    argv: string[],
    deps?: {
      isTTY?: boolean;
      promptText?: (label: string) => Promise<string>;
      promptHidden?: (label: string) => Promise<string>;
      loadSupabaseClient?: () => unknown;
      log?: (msg: string) => void;
      errorLog?: (msg: string) => void;
    }
  ) => Promise<number>;
};

function createMockTty() {
  const stdin = Object.assign(new EventEmitter(), {
    isTTY: true,
    isRaw: false,
    setRawMode: vi.fn((mode: boolean) => {
      stdin.isRaw = mode;
    }),
    resume: vi.fn(),
    pause: vi.fn(),
    setEncoding: vi.fn(),
  });
  let out = "";
  const stdout = {
    write: vi.fn((s: string) => {
      out += s;
      return true;
    }),
    getOutput: () => out,
  };
  return { stdin, stdout };
}

describe("Admin CLI manage-user.cjs - Validasi, Interaktif, Fail-Fast, Dry-Run, & Masked Stdin (Tanpa DB)", () => {
  it("normalizeEmail melakukan trim dan lowercase penuh", () => {
    expect(manageUser.normalizeEmail("  Budi.Santoso@PAS.Local  ")).toBe("budi.santoso@pas.local");
  });

  it("parseCliArgs mem-parsing create, reset-password, --dry-run, --position, dan tetap menolak --password/-p", () => {
    const okCreate = manageUser.parseCliArgs([
      "create",
      "--email",
      "Budi@PAS.local",
      "--name",
      "Budi Santoso",
      "--role",
      "karyawan",
      "--position",
      "Teknisi",
      "--dry-run",
    ]);
    expect(okCreate.error).toBeUndefined();
    expect(okCreate.command).toBe("create");
    expect(okCreate.dryRun).toBe(true);
    expect(okCreate.flags?.email).toBe("Budi@PAS.local");
    expect(okCreate.flags?.position).toBe("Teknisi");

    const okResetDry = manageUser.parseCliArgs([
      "reset-password",
      "--dry-run",
      "--email=adit@pas.local",
    ]);
    expect(okResetDry.error).toBeUndefined();
    expect(okResetDry.command).toBe("reset-password");
    expect(okResetDry.dryRun).toBe(true);
    expect(okResetDry.flags?.email).toBe("adit@pas.local");

    const blockedPwdFlag = manageUser.parseCliArgs([
      "reset-password",
      "--email",
      "adit@pas.local",
      "--password",
      "Rahasia123",
    ]);
    expect(blockedPwdFlag.error).toContain("PSReadLine");

    const blockedShortP = manageUser.parseCliArgs(["create", "-p", "Rahasia123"]);
    expect(blockedShortP.error).toContain("PSReadLine");

    const badCmd = manageUser.parseCliArgs(["delete", "--email", "a@pas.local"]);
    expect(badCmd.error).toContain("Sub-perintah tidak valid");
  });

  it("validateCreateProfileFields & validateResetEmailField mendukung @pas.local dan memberi error spesifik beserta contoh perintah", () => {
    const validLocal = manageUser.validateCreateProfileFields({
      email: "  Admin.Baru@PAS.Local ",
      fullName: "  Budi Santoso ",
      role: "karyawan",
      jabatan: "Teknisi",
    });
    expect(validLocal.error).toBeUndefined();
    expect(validLocal.data).toEqual({
      email: "admin.baru@pas.local",
      full_name: "Budi Santoso",
      role: "karyawan",
      jabatan: "Teknisi",
    });

    const badEmail = manageUser.validateCreateProfileFields({
      email: "tidak-valid",
      fullName: "Budi",
      role: "karyawan",
    });
    expect(badEmail.error).toContain("email");
    expect(badEmail.error).toContain("Contoh:");

    const badRole = manageUser.validateCreateProfileFields({
      email: "budi@pas.local",
      fullName: "Budi",
      role: "superadmin",
    });
    expect(badRole.error).toContain("Role tidak valid");
    expect(badRole.error).toContain("Contoh:");

    const badResetEmail = manageUser.validateResetEmailField({ email: "" });
    expect(badResetEmail.error).toContain("email");
    expect(badResetEmail.error).toContain("Contoh:");
  });

  it("validateCreateInput & validateResetPasswordInput tetap menolak sandi < 8 karakter dan konfirmasi tidak cocok", () => {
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
      manageUser.validateResetPasswordInput({
        email: "adit@pas.local",
        password: "Password123",
        confirmPassword: "Password999",
      }).error
    ).toContain("tidak cocok");
  });

  it("promptHidden membaca huruf/angka/simbol, paste (termasuk bracketed paste PowerShell), Backspace, dan Ctrl+C dengan bersih", async () => {
    // 1. Fast typing + paste + simbol + Backspace + CRLF
    const tty1 = createMockTty();
    const p1 = manageUser.promptHidden("Sandi: ", tty1);
    tty1.stdin.emit("data", "Ab1");
    // Simulasi Windows Terminal bracketed paste + simbol
    tty1.stdin.emit("data", "\u001b[200~!@#99X\u001b[201~");
    // Hapus 'X' dengan Backspace (\b) lalu tekan Enter (\r\n)
    tty1.stdin.emit("data", "\b");
    tty1.stdin.emit("data", "\r\n");

    const result1 = await p1;
    expect(result1).toBe("Ab1!@#99");
    expect(tty1.stdout.getOutput()).toContain("********");
    expect(tty1.stdout.getOutput()).not.toContain("Ab1");
    expect(tty1.stdin.isRaw).toBe(false);

    // 2. Ctrl+C keluar bersih & mengembalikan raw mode ke false
    const tty2 = createMockTty();
    const p2 = manageUser.promptHidden("Sandi: ", tty2);
    tty2.stdin.emit("data", "abc");
    tty2.stdin.emit("data", "\u0003");
    await expect(p2).rejects.toThrow("Dibatalkan");
    expect(tty2.stdin.isRaw).toBe(false);
  });

  it("runCli fail-fast: tidak pernah memanggil promptHidden bila email/role tidak valid pada create atau reset-password", async () => {
    const hiddenSpy = vi.fn().mockResolvedValue("SandiValid123");
    const dbSpy = vi.fn();
    const errors: string[] = [];

    const code1 = await manageUser.runCli(["create", "--email", "salah-format"], {
      isTTY: true,
      promptText: vi.fn().mockResolvedValue("Budi"),
      promptHidden: hiddenSpy,
      loadSupabaseClient: dbSpy,
      log: vi.fn(),
      errorLog: (m) => errors.push(m),
    });

    expect(code1).toBe(1);
    expect(hiddenSpy).not.toHaveBeenCalled();
    expect(dbSpy).not.toHaveBeenCalled();
    expect(errors.join("\n")).toContain("Format email tidak valid");

    const code2 = await manageUser.runCli(["reset-password"], {
      isTTY: true,
      promptText: vi.fn().mockResolvedValue(""),
      promptHidden: hiddenSpy,
      loadSupabaseClient: dbSpy,
      log: vi.fn(),
      errorLog: (m) => errors.push(m),
    });

    expect(code2).toBe(1);
    expect(hiddenSpy).not.toHaveBeenCalled();
    expect(dbSpy).not.toHaveBeenCalled();
  });

  it("runCli mode interaktif penuh + --dry-run menanyakan field sebelum password, menjalankan bcryptjs 12 rounds, tanpa sentuh DB & tanpa bocor hash", async () => {
    const prompts = ["  Demo.Admin@PAS.Local ", "Demo Admin", "karyawan", "Teknisi Lapangan"];
    const promptText = vi.fn(async () => prompts.shift() || "");
    const promptHidden = vi
      .fn()
      .mockResolvedValueOnce("SandiRahasia#2026")
      .mockResolvedValueOnce("SandiRahasia#2026");
    const dbSpy = vi.fn();
    const logs: string[] = [];

    const code = await manageUser.runCli(["create", "--dry-run"], {
      isTTY: true,
      promptText,
      promptHidden,
      loadSupabaseClient: dbSpy,
      log: (m) => logs.push(m),
      errorLog: vi.fn(),
    });

    expect(code).toBe(0);
    expect(promptText).toHaveBeenCalledTimes(4);
    expect(promptHidden).toHaveBeenCalledTimes(2);
    expect(dbSpy).not.toHaveBeenCalled();
    const joinedLogs = logs.join("\n");
    expect(joinedLogs).toContain("[DRY-RUN] Validasi berhasil, tidak ada perubahan ke database.");
    expect(joinedLogs).toContain("demo.admin@pas.local");
    expect(joinedLogs).not.toContain("SandiRahasia#2026");
    expect(joinedLogs).not.toMatch(/\$2[aby]\$12\$/);
  });

  it("hashPassword menghasilkan hash bcryptjs rounds 12 yang kompatibel dengan auth.routes.ts", async () => {
    expect(manageUser.BCRYPT_ROUNDS).toBe(12);
    const hash = await manageUser.hashPassword("SandiHandover2026");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await bcrypt.compare("SandiHandover2026", hash)).toBe(true);
    expect(await bcrypt.compare("SalahSandi", hash)).toBe(false);
  });
});
