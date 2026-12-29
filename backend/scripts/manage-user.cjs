#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

const ALLOWED_ROLES = new Set(["karyawan", "direktur"]);
const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 8;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
        'Contoh:\n' +
        '  npm --prefix backend run admin:user -- create --email nama@pas.local --name "Nama Lengkap" --role karyawan --jabatan "Teknisi"\n' +
        "  npm --prefix backend run admin:user -- reset-password --email nama@pas.local",
    };
  }

  const flags = {};
  for (let i = 1; i < args.length; i += 1) {
    const token = args[i];
    if (token === "--password" || token.startsWith("--password=") || token === "-p") {
      return {
        error:
          "Demi keamanan (mencegah kebocoran ke riwayat shell/PSReadLine), dilarang mengirim --password via argumen CLI. Jalankan tanpa --password agar diminta lewat prompt tersembunyi.",
      };
    }

    if (!token.startsWith("--")) {
      return { error: `Argumen tidak dikenali: ${token}` };
    }

    const eqIdx = token.indexOf("=");
    if (eqIdx !== -1) {
      const key = token.slice(2, eqIdx);
      const val = token.slice(eqIdx + 1);
      flags[key] = val;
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

  return { command, flags };
}

function validateCreateInput({ email, fullName, role, jabatan, password, confirmPassword }) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return { error: "Format email tidak valid." };
  }

  const trimmedName = String(fullName || "").trim();
  if (trimmedName.length < 2) {
    return { error: "Nama lengkap wajib diisi minimal 2 karakter (--name)." };
  }

  const normalizedRole = String(role || "").trim().toLowerCase();
  if (!ALLOWED_ROLES.has(normalizedRole)) {
    return { error: "Role tidak valid. Pilihan yang diizinkan: karyawan atau direktur (--role)." };
  }

  const pwd = String(password || "");
  if (pwd.length < MIN_PASSWORD_LENGTH) {
    return { error: `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.` };
  }

  if (confirmPassword !== undefined && pwd !== String(confirmPassword)) {
    return { error: "Konfirmasi kata sandi tidak cocok." };
  }

  const trimmedJabatan = jabatan !== undefined && jabatan !== null ? String(jabatan).trim() : "";

  return {
    data: {
      email: normalizedEmail,
      full_name: trimmedName,
      role: normalizedRole,
      jabatan: trimmedJabatan || null,
      password: pwd,
    },
  };
}

function validateResetPasswordInput({ email, password, confirmPassword }) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return { error: "Format email tidak valid (--email)." };
  }

  const pwd = String(password || "");
  if (pwd.length < MIN_PASSWORD_LENGTH) {
    return { error: `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.` };
  }

  if (confirmPassword !== undefined && pwd !== String(confirmPassword)) {
    return { error: "Konfirmasi kata sandi baru tidak cocok." };
  }

  return {
    data: {
      email: normalizedEmail,
      password: pwd,
    },
  };
}

async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

function promptHidden(promptLabel) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(
        new Error(
          "Input sandi memerlukan terminal interaktif (TTY) agar tidak terlihat di layar maupun riwayat perintah."
        )
      );
      return;
    }

    process.stdout.write(promptLabel);
    const stdin = process.stdin;
    const prevRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(Boolean(prevRaw));
      stdin.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          process.stdout.write("\n");
          cleanup();
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          process.stdout.write("\n");
          cleanup();
          reject(new Error("Dibatalkan oleh pengguna."));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
          continue;
        }
        value += ch;
        process.stdout.write("*");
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

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`[ERROR] ${parsed.error}`);
    process.exitCode = 1;
    return;
  }

  const { command, flags } = parsed;

  if (command === "create") {
    const password = await promptHidden("Kata sandi awal (min. 8 karakter): ");
    const confirmPassword = await promptHidden("Ulangi kata sandi awal: ");
    const checked = validateCreateInput({
      email: flags.email,
      fullName: flags.name,
      role: flags.role,
      jabatan: flags.jabatan,
      password,
      confirmPassword,
    });
    if (checked.error || !checked.data) {
      console.error(`[ERROR] ${checked.error}`);
      process.exitCode = 1;
      return;
    }

    const supabase = loadSupabaseClient();
    const { data: existing, error: existErr } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", checked.data.email)
      .maybeSingle();

    if (existErr) {
      throw new Error(`Gagal memeriksa akun eksisting: ${existErr.message}`);
    }
    if (existing) {
      console.error(`[ERROR] Akun dengan email ${checked.data.email} sudah terdaftar.`);
      process.exitCode = 1;
      return;
    }

    const passwordHash = await hashPassword(checked.data.password);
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

    console.log("[OK] Akun baru berhasil dibuat di public.profiles:");
    console.log(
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
    return;
  }

  if (command === "reset-password") {
    const password = await promptHidden("Kata sandi baru (min. 8 karakter): ");
    const confirmPassword = await promptHidden("Ulangi kata sandi baru: ");
    const checked = validateResetPasswordInput({
      email: flags.email,
      password,
      confirmPassword,
    });
    if (checked.error || !checked.data) {
      console.error(`[ERROR] ${checked.error}`);
      process.exitCode = 1;
      return;
    }

    const supabase = loadSupabaseClient();
    const { data: target, error: findErr } = await supabase
      .from("profiles")
      .select("id, email, full_name, role")
      .eq("email", checked.data.email)
      .maybeSingle();

    if (findErr) {
      throw new Error(`Gagal mencari akun: ${findErr.message}`);
    }
    if (!target) {
      console.error(`[ERROR] Akun dengan email ${checked.data.email} tidak ditemukan.`);
      process.exitCode = 1;
      return;
    }

    const passwordHash = await hashPassword(checked.data.password);
    const { error: updateErr } = await supabase
      .from("profiles")
      .update({ password_hash: passwordHash })
      .eq("id", target.id);

    if (updateErr) {
      throw new Error(`Gagal memperbarui kata sandi: ${updateErr.message}`);
    }

    console.log(
      `[OK] Kata sandi untuk ${target.email} (${target.full_name}, role=${target.role}) berhasil diperbarui.`
    );
    console.log(
      "[INFO] Seluruh sesi JWT lama untuk akun ini otomatis dicabut (pwd_fp berubah); pengguna wajib login ulang."
    );
  }
}

if (require.main === module) {
  main().catch((err) => {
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
  validateCreateInput,
  validateResetPasswordInput,
  hashPassword,
};
