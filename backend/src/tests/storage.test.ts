import { beforeEach, describe, expect, it, vi } from "vitest";

const storageMocks = vi.hoisted(() => ({
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
  maybeSingle: vi.fn(),
  from: vi.fn(),
}));

function makeQueryChain(resultPromise?: () => Promise<{ data: unknown }>) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.select = vi.fn(self);
  chain.eq = vi.fn(self);
  chain.contains = vi.fn(self);
  chain.limit = vi.fn(self);
  chain.maybeSingle = vi.fn(() => (resultPromise ? resultPromise() : storageMocks.maybeSingle()));
  return chain;
}

vi.mock("../config/supabase", () => ({
  supabase: {
    storage: {
      from: vi.fn(() => ({
        upload: storageMocks.upload,
        createSignedUrl: storageMocks.createSignedUrl,
      })),
    },
    from: (...args: unknown[]) => storageMocks.from(...args),
  },
}));

import {
  detectFileSignature,
  getAuthorizedSignedUrl,
  uploadPrivateFile,
  validateUploadPayload,
} from "../services/storage.service";

describe("Private Storage Security & Signed URLs (AC-5)", () => {
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");
  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
  const validPdf = Buffer.from("%PDF-1.7\n1 0 obj").toString("base64");
  const validWebp = Buffer.from("RIFF1234WEBP").toString("base64");
  const fakeScript = Buffer.from("<script>alert(1)</script>").toString("base64");

  beforeEach(() => {
    vi.clearAllMocks();
    storageMocks.maybeSingle.mockResolvedValue({ data: null });
    storageMocks.from.mockImplementation(() => makeQueryChain());
  });

  it("mendeteksi signature JPEG, PNG, WEBP, dan PDF secara akurat", () => {
    expect(detectFileSignature(Buffer.from(validJpg, "base64"))).toBe("image/jpeg");
    expect(detectFileSignature(Buffer.from(validPng, "base64"))).toBe("image/png");
    expect(detectFileSignature(Buffer.from(validWebp, "base64"))).toBe("image/webp");
    expect(detectFileSignature(Buffer.from(validPdf, "base64"))).toBe("application/pdf");
    expect(detectFileSignature(Buffer.from("ab"))).toBeNull();
  });

  it("menolak bucket tidak valid, folder tidak valid, dan ukuran melebihi 3 MB", () => {
    expect(
      validateUploadPayload({
        bucket: "public-bucket",
        folder: "reports",
        mime_type: "image/png",
        base64_data: validPng,
        role: "karyawan",
      }).error
    ).toContain("Bucket");

    expect(
      validateUploadPayload({
        bucket: "receipts-and-reports",
        folder: "invalid-dir",
        mime_type: "image/png",
        base64_data: validPng,
        role: "karyawan",
      }).error
    ).toContain("Folder");

    const hugeBuffer = Buffer.alloc(3 * 1024 * 1024 + 10, 0x41);
    expect(
      validateUploadPayload({
        bucket: "receipts-and-reports",
        folder: "reports",
        mime_type: "image/png",
        base64_data: hugeBuffer.toString("base64"),
        role: "karyawan",
      }).error
    ).toContain("3 MB");
  });

  it("menolak karyawan mengunggah ke bucket transfer-proofs dan menolak skrip palsu", () => {
    expect(
      validateUploadPayload({
        bucket: "transfer-proofs",
        folder: "transfers",
        filename: "bukti.png",
        mime_type: "image/png",
        base64_data: validPng,
        role: "karyawan",
      }).error
    ).toContain("Hanya Direktur");

    expect(
      validateUploadPayload({
        bucket: "receipts-and-reports",
        folder: "receipts",
        filename: "struk.png",
        mime_type: "image/png",
        base64_data: fakeScript,
        role: "karyawan",
      }).error
    ).toContain("tidak sesuai dengan format");
  });

  it("mengunggah berkas valid dan mengembalikan signed URL sementara", async () => {
    storageMocks.upload.mockResolvedValue({ error: null });
    storageMocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://storage.local/signed-123" },
      error: null,
    });

    const res = await uploadPrivateFile({
      userId: "user-1",
      role: "karyawan",
      bucket: "receipts-and-reports",
      folder: "reports",
      filename: "foto lapangan.png",
      mime_type: "image/png",
      base64_data: validPng,
    });

    expect(res.error).toBeUndefined();
    expect(res.data?.path).toContain("user-1/reports/");
    expect(res.data?.signed_url).toBe("https://storage.local/signed-123");
  });

  it("menolak path traversal dan akses lintas pengguna di luar tim pada bucket privat", async () => {
    const traversal = await getAuthorizedSignedUrl(
      "user-1",
      "karyawan",
      "receipts-and-reports",
      "user-1/../user-2/secret.png"
    );
    expect(traversal.code).toBe(400);

    const crossUserReport = await getAuthorizedSignedUrl(
      "user-1",
      "karyawan",
      "receipts-and-reports",
      "user-2/reports/foto.png"
    );
    expect(crossUserReport.code).toBe(403);

    const crossUserTransfer = await getAuthorizedSignedUrl(
      "user-1",
      "karyawan",
      "transfer-proofs",
      "dir-1/transfers/bukti-orang-lain.png"
    );
    expect(crossUserTransfer.code).toBe(403);
  });

  it("mengizinkan rekan satu tim jadwal membuka foto Work Report milik kontributor lain", async () => {
    storageMocks.from.mockImplementation((table: string) => {
      if (table === "work_reports") {
        return makeQueryChain(async () => ({
          data: { schedule_id: "sch-1", submitted_by: "user-adit" },
        }));
      }
      if (table === "work_schedules") {
        return makeQueryChain(async () => ({
          data: { created_by: "user-adit" },
        }));
      }
      if (table === "schedule_participants") {
        return makeQueryChain(async () => ({
          data: { profile_id: "user-damar" },
        }));
      }
      return makeQueryChain(async () => ({ data: null }));
    });
    storageMocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://storage.local/team-report-photo" },
      error: null,
    });

    const res = await getAuthorizedSignedUrl(
      "user-damar",
      "karyawan",
      "receipts-and-reports",
      "user-adit/reports/flowchart.jpg"
    );

    expect(res.error).toBeUndefined();
    expect(res.data?.signed_url).toBe("https://storage.local/team-report-photo");
  });

  it("hanya mengizinkan penerima klaim (recipient_profile_id) atau Direktur membuka bukti transfer, menolak rekan satu jadwal (403)", async () => {
    storageMocks.from.mockImplementation((table: string) => {
      if (table === "claims") {
        return makeQueryChain(async () => ({
          data: {
            id: "clm-1",
            submitted_by: "user-adit",
            recipient_profile_id: "user-adit",
            schedule_id: "sch-1",
          },
        }));
      }
      if (table === "work_schedules") {
        return makeQueryChain(async () => ({
          data: { created_by: "user-adit" },
        }));
      }
      if (table === "schedule_participants") {
        return makeQueryChain(async () => ({
          data: { profile_id: "user-izzani" },
        }));
      }
      return makeQueryChain(async () => ({ data: null }));
    });
    storageMocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: "https://storage.local/recipient-transfer-proof" },
      error: null,
    });

    const teammateRes = await getAuthorizedSignedUrl(
      "user-izzani",
      "karyawan",
      "transfer-proofs",
      "dir-1/transfers/bukti-tim.png"
    );
    expect(teammateRes.code).toBe(403);
    expect(teammateRes.data).toBeUndefined();

    const recipientRes = await getAuthorizedSignedUrl(
      "user-adit",
      "karyawan",
      "transfer-proofs",
      "dir-1/transfers/bukti-tim.png"
    );
    expect(recipientRes.error).toBeUndefined();
    expect(recipientRes.data?.signed_url).toBe("https://storage.local/recipient-transfer-proof");
  });
});
