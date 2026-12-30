#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const bcrypt = require("bcryptjs");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

const ALLOWED_ROLES = new Set(["karyawan", "direktur"]);
const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 8;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CREATE_USAGE_EXAMPLE =
  'Contoh:\n' +
  '  npm --prefix backend run admin:user -- create --email "nama@pas.local" --name "Nama Lengkap" --role karyawan --position "Teknisi Lapangan"\n' +
  '  npm --prefix backend run admin:user -- create --dry-run';

const RESET_USAGE_EXAMPLE =
  'Contoh:\n' +
  '  npm --prefix backend run admin:user -- reset-password --email "nama@pas.local"\n' +
  '  npm --prefix backend run admin:user -- reset-password --dry-run';

let lastRawEndedWithCrAt = 0;

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function parseCliArgs(argv) {
  const args = Array.isArray(argv) ? argv : [];
  const command = args[0] || "";
  if (command !== "create" && command !== "reset-password") {
    return {
      error:
        "Sub-perintah tidak valid. Gunakan: create atau reset-password.\n" +
        `${CREATE_USAGE_EXAMPLE}\n${RESET_USAGE_EXAMPLE}`,
    };
  }

  const flags = {};
  let dryRun = false;

  for (let i = 1; i < args.length; i += 1) {
    const token = args[i];
    if (token === "--password" || token.startsWith("--password=") || token === "-p") {
      return {
        error:
          "Demi keamanan (mencegah kebocoran ke riwayat shell/PSReadLine), dilarang mengirim --password atau -p via argumen CLI. Jalankan tanpa flag password agar diminta lewat prompt tersembunyi.",
      };
    }

    if (token === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (!token.startsWith("--")) {
      return { error: `Argumen tidak dikenali: ${token}` };
    }

    const eqIdx = token.indexOf("=");
    if (eqIdx !== -1) {
      const key = token.slice(2, eqIdx);
      const val = token.slice(eqIdx + 1);
      if (key === "dry-run") {
        dryRun = val !== "false" && val !== "0";
      } else {
        flags[key] = val;
      }
    } else {
      const key = token.slice(2);
      const nextVal = args[i + 1];
      if (nextVal === undefined || nextVal.startsWith("--")) {
        return { error: `Nilai untuk flag --${key} wajib diisi.` };
      }
      flags[key] = nextVal;
      i += 1;
    }
  }

  return { command, flags, dryRun };
}

function validateEmailValue(email, usageExample) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return {
      error: `Format email tidak valid (contoh domain internal: nama@pas.local).\n${usageExample}`,
    };
  }
  return { email: normalizedEmail };
}

function validateCreateProfileFields({ email, fullName, role, jabatan }) {
  const emailCheck = validateEmailValue(email, CREATE_USAGE_EXAMPLE);
  if (emailCheck.error) {
    return { error: emailCheck.error };
  }

  const trimmedName = String(fullName || "").trim();
  if (trimmedName.length < 2) {
    return {
      error: `Nama lengkap wajib diisi minimal 2 karakter (--name).\n${CREATE_USAGE_EXAMPLE}`,
    };
  }

  const normalizedRole = String(role || "").trim().toLowerCase();
  if (!ALLOWED_ROLES.has(normalizedRole)) {
    return {
      error: `Role tidak valid. Pilihan yang diizinkan: karyawan atau direktur (--role).\n${CREATE_USAGE_EXAMPLE}`,
    };
  }

  const trimmedJabatan = jabatan !== undefined && jabatan !== null ? String(jabatan).trim() : "";

  return {
    data: {
      email: emailCheck.email,
      full_name: trimmedName,
      role: normalizedRole,
      jabatan: trimmedJabatan || null,
    },
  };
}

function validateResetEmailField({ email }) {
  const emailCheck = validateEmailValue(email, RESET_USAGE_EXAMPLE);
  if (emailCheck.error) {
    return { error: emailCheck.error };
  }
  return { data: { email: emailCheck.email } };
}

function validateCreateInput({ email, fullName, role, jabatan, password, confirmPassword }) {
  const profileCheck = validateCreateProfileFields({ email, fullName, role, jabatan });
  if (profileCheck.error || !profileCheck.data) {
    return { error: profileCheck.error };
  }

  const pwd = String(password || "");
  if (pwd.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter (terbaca ${pwd.length} karakter).`,
    };
  }

  if (confirmPassword !== undefined && pwd !== String(confirmPassword)) {
    return { error: "Konfirmasi kata sandi tidak cocok." };
  }

  return {
    data: {
      ...profileCheck.data,
      password: pwd,
    },
  };
}

function validateResetPasswordInput({ email, password, confirmPassword }) {
  const emailCheck = validateResetEmailField({ email });
  if (emailCheck.error || !emailCheck.data) {
    return { error: emailCheck.error };
  }

  const pwd = String(password || "");
  if (pwd.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter (terbaca ${pwd.length} karakter).`,
    };
  }

  if (confirmPassword !== undefined && pwd !== String(confirmPassword)) {
    return { error: "Konfirmasi kata sandi baru tidak cocok." };
  }

  return {
    data: {
      email: emailCheck.data.email,
      password: pwd,
    },
  };
}

async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

function promptText(promptLabel) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(
        new Error(
          "Mode interaktif memerlukan terminal TTY. Sertakan flag CLI lengkap bila dijalankan non-interaktif."
        )
      );
      return;
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    const onSigint = () => {
      rl.close();
      process.stdout.write("\n");
      reject(new Error("Dibatalkan oleh pengguna."));
    };

    rl.once("SIGINT", onSigint);
    rl.question(promptLabel, (answer) => {
      rl.removeListener("SIGINT", onSigint);
      rl.close();
      process.stdin.pause();
      resolve(answer);
    });
  });
}

function sanitizeTerminalChunk(rawChunk) {
  // Hapus marker bracketed paste Windows Terminal/PowerShell (\x1b[200~ ... \x1b[201~)
  // dan abaikan escape sequence tombol navigasi/fungsi (\x1b[... atau \x1bO...)
  return String(rawChunk || "")
    .replace(/\u001b\[200~/g, "")
    .replace(/\u001b\[201~/g, "")
    .replace(/\u001b\[[0-9;?]*[A-Za-z~]/g, "")
    .replace(/\u001bO[A-Za-z]/g, "");
}

function promptHidden(promptLabel, io) {
  const stdin = io?.stdin || process.stdin;
  const stdout = io?.stdout || process.stdout;

  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      reject(
        new Error(
          "Input sandi memerlukan terminal interaktif (TTY) agar tidak terlihat di layar maupun riwayat perintah."
        )
      );
      return;
    }

    stdout.write(promptLabel);
    const prevRaw = Boolean(stdin.isRaw);
    if (typeof stdin.setRawMode === "function") {
      stdin.setRawMode(true);
    }
    stdin.resume();
    if (typeof stdin.setEncoding === "function") {
      stdin.setEncoding("utf8");
    }

    const chars = [];
    let pendingEscape = "";
    let settled = false;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      stdin.removeListener("data", onData);
      if (typeof stdin.setRawMode === "function") {
        stdin.setRawMode(prevRaw);
      }
      stdin.pause();
    };

    const onData = (rawChunk) => {
      const incoming = pendingEscape + String(rawChunk || "");
      pendingEscape = "";

      // Jika chunk berakhir di tengah ANSI escape sequence, tunggu chunk berikutnya
      const trailingEscMatch = incoming.match(/\u001b(\[[0-9;?]*)?$/);
      let toProcess = incoming;
      if (trailingEscMatch && trailingEscMatch.index !== undefined) {
        pendingEscape = trailingEscMatch[0];
        toProcess = incoming.slice(0, trailingEscMatch.index);
      }

      const cleaned = sanitizeTerminalChunk(toProcess);

      for (const ch of cleaned) {
        const code = ch.codePointAt(0) || 0;

        // Serap LF sisa dari CRLF prompt sebelumnya agar prompt konfirmasi tidak ter-submit kosong
        if (
          ch === "\n" &&
          chars.length === 0 &&
          Date.now() - lastRawEndedWithCrAt < 50
        ) {
          lastRawEndedWithCrAt = 0;
          continue;
        }

        if (ch === "\r" || ch === "\n") {
          lastRawEndedWithCrAt = ch === "\r" ? Date.now() : 0;
          stdout.write("\n");
          cleanup();
          resolve(chars.join(""));
          return;
        }

        if (ch === "\u0003") {
          stdout.write("\n");
          cleanup();
          reject(new Error("Dibatalkan oleh pengguna."));
          return;
        }

        if (ch === "\u007f" || ch === "\b") {
          if (chars.length > 0) {
            chars.pop();
            stdout.write("\b \b");
          }
          continue;
        }

        // Terima semua ASCII printable (0x20-0x7E: huruf, angka, spasi, simbol) & Unicode printable
        if ((code >= 0x20 && code <= 0x7e) || code >= 0xa0) {
          chars.push(ch);
          stdout.write("*");
        }
      }
    };

    stdin.on("data", onData);
  });
}

function loadSupabaseClient() {
  const envPath = path.resolve(__dirname, "..", ".env");
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, "utf8").replace(/^\uFEFF/, "");
    const parsed = dotenv.parse(raw);
    for (const [k, v] of Object.entries(parsed)) {
      if (!process.env[k]) process.env[k] = v;
    }
  }

  const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib tersedia di backend/.env atau environment."
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function runCli(argv, deps = {}) {
  const isTTY = deps.isTTY !== undefined ? deps.isTTY : Boolean(process.stdin.isTTY);
  const askText = deps.promptText || promptText;
  const askHidden = deps.promptHidden || promptHidden;
  const getSupabase = deps.loadSupabaseClient || loadSupabaseClient;
  const log = deps.log || console.log;
  const errorLog = deps.errorLog || console.error;

  const parsed = parseCliArgs(argv);
  if (parsed.error) {
    errorLog(`[ERROR] ${parsed.error}`);
    return 1;
  }

  const { command, flags, dryRun } = parsed;

  if (command === "create") {
    let email = flags.email;
    let fullName = flags.name;
    let role = flags.role;
    let jabatan = flags.position !== undefined ? flags.position : flags.jabatan;

    // 1. Fail-fast validasi & prompt interaktif satu per satu SEBELUM prompt password
    if (email === undefined) {
      if (!isTTY) {
        errorLog(`[ERROR] Flag --email wajib diisi pada mode non-interaktif.\n${CREATE_USAGE_EXAMPLE}`);
        return 1;
      }
      email = await askText("Email (contoh: nama@pas.local): ");
    }
    const emailPrecheck = validateEmailValue(email, CREATE_USAGE_EXAMPLE);
    if (emailPrecheck.error) {
      errorLog(`[ERROR] ${emailPrecheck.error}`);
      return 1;
    }

    if (fullName === undefined) {
      if (!isTTY) {
        errorLog(`[ERROR] Flag --name wajib diisi pada mode non-interaktif.\n${CREATE_USAGE_EXAMPLE}`);
        return 1;
      }
      fullName = await askText("Nama lengkap: ");
    }
    if (String(fullName || "").trim().length < 2) {
      errorLog(`[ERROR] Nama lengkap wajib diisi minimal 2 karakter (--name).\n${CREATE_USAGE_EXAMPLE}`);
      return 1;
    }

    if (role === undefined) {
      if (!isTTY) {
        errorLog(`[ERROR] Flag --role wajib diisi (karyawan/direktur).\n${CREATE_USAGE_EXAMPLE}`);
        return 1;
      }
      role = await askText("Role (karyawan/direktur): ");
    }
    if (!ALLOWED_ROLES.has(String(role || "").trim().toLowerCase())) {
      errorLog(
        `[ERROR] Role tidak valid. Pilihan yang diizinkan: karyawan atau direktur (--role).\n${CREATE_USAGE_EXAMPLE}`
      );
      return 1;
    }

    if (jabatan === undefined && isTTY) {
      jabatan = await askText("Jabatan / posisi (opsional, tekan Enter untuk lewati): ");
    }

    const profileCheck = validateCreateProfileFields({ email, fullName, role, jabatan });
    if (profileCheck.error || !profileCheck.data) {
      errorLog(`[ERROR] ${profileCheck.error}`);
      return 1;
    }

    // 2. Prompt kata sandi tersembunyi (setelah seluruh profil valid)
    const password = await askHidden("Kata sandi awal (min. 8 karakter): ");
    if (String(password || "").length < MIN_PASSWORD_LENGTH) {
      errorLog(
        `[ERROR] Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter (terbaca ${String(password || "").length} karakter).`
      );
      return 1;
    }
    const confirmPassword = await askHidden("Ulangi kata sandi awal: ");

    const checked = validateCreateInput({
      email: profileCheck.data.email,
      fullName: profileCheck.data.full_name,
      role: profileCheck.data.role,
      jabatan: profileCheck.data.jabatan || "",
      password,
      confirmPassword,
    });
    if (checked.error || !checked.data) {
      errorLog(`[ERROR] ${checked.error}`);
      return 1;
    }

    const passwordHash = await hashPassword(checked.data.password);

    if (dryRun) {
      const hashVerified = await bcrypt.compare(checked.data.password, passwordHash);
      log("[DRY-RUN] Validasi berhasil, tidak ada perubahan ke database.");
      log(
        JSON.stringify(
          {
            dry_run: true,
            command: "create",
            email: checked.data.email,
            full_name: checked.data.full_name,
            role: checked.data.role,
            jabatan: checked.data.jabatan,
            password_length: checked.data.password.length,
            bcrypt_rounds: BCRYPT_ROUNDS,
            hash_verified: hashVerified,
          },
          null,
          2
        )
      );
      return 0;
    }

    const supabase = getSupabase();
    const { data: existing, error: existErr } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", checked.data.email)
      .maybeSingle();

    if (existErr) {
      throw new Error(`Gagal memeriksa akun eksisting: ${existErr.message}`);
    }
    if (existing) {
      errorLog(`[ERROR] Akun dengan email ${checked.data.email} sudah terdaftar.`);
      return 1;
    }

    const { data: created, error: insertErr } = await supabase
      .from("profiles")
      .insert({
        email: checked.data.email,
        password_hash: passwordHash,
        full_name: checked.data.full_name,
        role: checked.data.role,
        jabatan: checked.data.jabatan,
      })
      .select("id, email, full_name, role, jabatan")
      .single();

    if (insertErr || !created) {
      throw new Error(`Gagal membuat akun: ${insertErr ? insertErr.message : "data kosong"}`);
    }

    log("[OK] Akun baru berhasil dibuat di public.profiles:");
    log(
      JSON.stringify(
        {
          id: created.id,
          email: created.email,
          full_name: created.full_name,
          role: created.role,
          jabatan: created.jabatan,
        },
        null,
        2
      )
    );
    return 0;
  }

  if (command === "reset-password") {
    let email = flags.email;

    // 1. Fail-fast validasi & prompt email interaktif SEBELUM prompt password
    if (email === undefined) {
      if (!isTTY) {
        errorLog(`[ERROR] Flag --email wajib diisi pada mode non-interaktif.\n${RESET_USAGE_EXAMPLE}`);
        return 1;
      }
      email = await askText("Email akun yang akan direset (contoh: nama@pas.local): ");
    }

    const emailCheck = validateResetEmailField({ email });
    if (emailCheck.error || !emailCheck.data) {
      errorLog(`[ERROR] ${emailCheck.error}`);
      return 1;
    }

    // 2. Prompt kata sandi baru tersembunyi (setelah email valid)
    const password = await askHidden("Kata sandi baru (min. 8 karakter): ");
    if (String(password || "").length < MIN_PASSWORD_LENGTH) {
      errorLog(
        `[ERROR] Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter (terbaca ${String(password || "").length} karakter).`
      );
      return 1;
    }
    const confirmPassword = await askHidden("Ulangi kata sandi baru: ");

    const checked = validateResetPasswordInput({
      email: emailCheck.data.email,
      password,
      confirmPassword,
    });
    if (checked.error || !checked.data) {
      errorLog(`[ERROR] ${checked.error}`);
      return 1;
    }

    const passwordHash = await hashPassword(checked.data.password);

    if (dryRun) {
      const hashVerified = await bcrypt.compare(checked.data.password, passwordHash);
      log("[DRY-RUN] Validasi berhasil, tidak ada perubahan ke database.");
      log(
        JSON.stringify(
          {
            dry_run: true,
            command: "reset-password",
            email: checked.data.email,
            password_length: checked.data.password.length,
            bcrypt_rounds: BCRYPT_ROUNDS,
            hash_verified: hashVerified,
          },
          null,
          2
        )
      );
      return 0;
    }

    const supabase = getSupabase();
    const { data: target, error: findErr } = await supabase
      .from("profiles")
      .select("id, email, full_name, role")
      .eq("email", checked.data.email)
      .maybeSingle();

    if (findErr) {
      throw new Error(`Gagal mencari akun: ${findErr.message}`);
    }
    if (!target) {
      errorLog(`[ERROR] Akun dengan email ${checked.data.email} tidak ditemukan.`);
      return 1;
    }

    const { error: updateErr } = await supabase
      .from("profiles")
      .update({ password_hash: passwordHash })
      .eq("id", target.id);

    if (updateErr) {
      throw new Error(`Gagal memperbarui kata sandi: ${updateErr.message}`);
    }

    log(
      `[OK] Kata sandi untuk ${target.email} (${target.full_name}, role=${target.role}) berhasil diperbarui.`
    );
    log(
      "[INFO] Seluruh sesi JWT lama untuk akun ini otomatis dicabut (pwd_fp berubah); pengguna wajib login ulang."
    );
    return 0;
  }

  return 1;
}

if (require.main === module) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    });
}

module.exports = {
  ALLOWED_ROLES,
  BCRYPT_ROUNDS,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  parseCliArgs,
  validateCreateProfileFields,
  validateResetEmailField,
  validateCreateInput,
  validateResetPasswordInput,
  hashPassword,
  sanitizeTerminalChunk,
  promptHidden,
  runCli,
};
