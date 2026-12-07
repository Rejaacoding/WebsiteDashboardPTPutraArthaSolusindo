import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { supabase } from "../config/supabase";
import type { JwtUserPayload } from "../types";

export async function loginUser(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedPassword = password.trim();

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, password_hash, full_name, role, jabatan")
    .eq("email", normalizedEmail)
    .single();

  if (error || !profile) {
    return null;
  }

  // Support bcrypt hashes in production while preserving plaintext simulation accounts for Demo 1
  const storedHash: string = profile.password_hash || "";
  const isBcryptHash = storedHash.startsWith("$2a$") || storedHash.startsWith("$2b$");
  const isPasswordValid = isBcryptHash
    ? await bcrypt.compare(normalizedPassword, storedHash)
    : storedHash === normalizedPassword;

  if (!isPasswordValid) {
    return null;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET wajib diisi pada environment server");
  }

  const payload: JwtUserPayload = {
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    role: profile.role,
  };

  const token = jwt.sign(payload, secret, { expiresIn: "8h" });

  return {
    token,
    user: {
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name,
      role: profile.role,
      jabatan: profile.jabatan,
    },
  };
}

export async function getUserProfile(userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, jabatan, bank_name, bank_account_number, bank_account_holder")
    .eq("id", userId)
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}