import { describe, expect, it } from "vitest";
import { validateUploadPayload } from "../services/storage.service";

describe("Private Storage Security Validation (AC-5)", () => {
  const validPngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");
  const fakeScriptBase64 = Buffer.from("<script>alert(1)</script>").toString("base64");

  it("menolak karyawan mengunggah ke bucket transfer-proofs", () => {
    const res = validateUploadPayload({
      bucket: "transfer-proofs",
      folder: "transfers",
      filename: "bukti.png",
      mime_type: "image/png",
      base64_data: validPngBase64,
      role: "karyawan",
    });
    expect(res.error).toContain("Hanya Direktur");
  });

  it("menolak berkas teks/script yang menyamar sebagai PNG", () => {
    const res = validateUploadPayload({
      bucket: "receipts-and-reports",
      folder: "receipts",
      filename: "struk.png",
      mime_type: "image/png",
      base64_data: fakeScriptBase64,
      role: "karyawan",
    });
    expect(res.error).toContain("tidak sesuai dengan format");
  });

  it("menerima berkas PNG valid pada bucket receipts-and-reports", () => {
    const res = validateUploadPayload({
      bucket: "receipts-and-reports",
      folder: "reports",
      filename: "dokumentasi.png",
      mime_type: "image/png",
      base64_data: validPngBase64,
      role: "karyawan",
    });
    expect(res.error).toBeUndefined();
    expect(res.detectedMime).toBe("image/png");
  });
});