import http from "node:http";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const dbMocks = vi.hoisted(() => ({
  from: vi.fn(),
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("../config/supabase", () => ({
  supabase: {
    from: dbMocks.from,
    storage: {
      from: () => ({
        upload: dbMocks.upload,
        createSignedUrl: dbMocks.createSignedUrl,
      }),
    },
  },
}));

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-upload-limit";

import { computePasswordFingerprint } from "../middlewares/auth.middleware";
import app from "../server";

function mockProfilePasswordHash(passwordHash: string) {
  dbMocks.from.mockImplementation((table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { password_hash: passwordHash },
              error: null,
            }),
          }),
        }),
      };
    }
    return {
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    };
  });
}

function createValidToken(passwordHash: string): string {
  const secret = process.env.JWT_SECRET!;
  return jwt.sign(
    {
      id: "emp-upload-1",
      sub: "emp-upload-1",
      email: "adit@pas.local",
      role: "karyawan",
      full_name: "Adit",
      pwd_fp: computePasswordFingerprint(passwordHash, secret),
    },
    secret,
    { algorithm: "HS256", expiresIn: "24h" }
  );
}

function postRawJsonEarlyReject(
  pathName: string,
  rawBody: string,
  headers: Record<string, string> = {}
): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      const payloadBuf = Buffer.from(rawBody, "utf8");
      const chunkSize = 64 * 1024;
      let offset = 0;
      let settled = false;
      let writeTimer: NodeJS.Timeout | null = null;
      let req: http.ClientRequest | null = null;

      const done = (err: Error | null, status?: number) => {
        if (settled) return;
        settled = true;
        if (writeTimer) {
          clearTimeout(writeTimer);
          writeTimer = null;
        }
        req?.destroy();
        server.close(() => {
          if (err) reject(err);
          else resolve(status!);
        });
        server.closeAllConnections?.();
      };

      req = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: pathName,
          method: "POST",
          agent: false,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": payloadBuf.length,
            Connection: "close",
            ...headers,
          },
        },
        (res) => {
          res.resume();
          done(null, res.statusCode ?? 0);
        }
      );

      req.on("error", (err: NodeJS.ErrnoException) => {
        if (settled) return;
        done(err);
      });

      const writeNextChunk = () => {
        if (settled || !req || req.destroyed) return;
        if (offset >= payloadBuf.length) {
          req.end();
          return;
        }
        const slice = payloadBuf.subarray(offset, offset + chunkSize);
        offset += slice.length;
        const canContinue = req.write(slice);
        if (offset >= payloadBuf.length) {
          req.end();
          return;
        }
        if (canContinue) {
          writeTimer = setTimeout(writeNextChunk, 10);
        } else {
          req.once("drain", () => {
            writeTimer = setTimeout(writeNextChunk, 10);
          });
        }
      };

      writeNextChunk();
    });
  });
}

describe("Conditional express.json body limit with pre-parse authenticateToken (TDD)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("menolak payload JSON > 1 MB pada endpoint umum dengan 413 Payload Too Large", async () => {
    const oversizedText = "x".repeat(1_200_000); // ~1.2 MB
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ email: "user@pas.local", password: oversizedText }));

    expect(res.status).toBe(413);
  });

  it("menolak 401 SEBELUM express.json mem-parse ~4 MB malformed JSON pada POST /api/storage/upload tanpa header maupun Bearer palsu", async () => {
    const malformed4Mb = '{"broken": ' + "X".repeat(4_000_000);

    // Jika express.json sempat berjalan, malformed JSON akan menghasilkan 400 SyntaxError.
    const noHeaderStatus = await postRawJsonEarlyReject("/api/storage/upload", malformed4Mb);
    expect(noHeaderStatus).toBe(401);

    const fakeBearerStatus = await postRawJsonEarlyReject("/api/storage/upload", malformed4Mb, {
      Authorization: "Bearer palsu",
    });
    expect(fakeBearerStatus).toBe(401);
  });

  it("menolak 401 SEBELUM express.json mem-parse ~1.5 MB malformed JSON pada POST /api/auth/avatar tanpa header maupun Bearer palsu", async () => {
    const malformed15Mb = '{"broken": ' + "X".repeat(1_500_000);

    const noHeaderStatus = await postRawJsonEarlyReject("/api/auth/avatar", malformed15Mb);
    expect(noHeaderStatus).toBe(401);

    const fakeBearerStatus = await postRawJsonEarlyReject("/api/auth/avatar", malformed15Mb, {
      Authorization: "Bearer palsu",
    });
    expect(fakeBearerStatus).toBe(401);
  });

  it("meloloskan payload valid ~1.37 MB ke POST /api/auth/avatar dengan JWT valid tanpa 413 dan tanpa verifikasi DB ganda", async () => {
    const storedHash = "$2b$10$hashvalidavatar123456789012345678901234567890";
    mockProfilePasswordHash(storedHash);
    const token = createValidToken(storedHash);

    const avatarPayload = "A".repeat(1_430_000); // ~1.37 MiB base64
    const res = await request(app)
      .post("/api/auth/avatar")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ base64_data: avatarPayload }));

    // Lolos body parser (bukan 413) dan lolos auth (bukan 401), masuk validasi ukuran/signature handler (400)
    expect(res.status).not.toBe(413);
    expect(res.status).not.toBe(401);
    expect(res.status).toBe(400);
    // Pastikan authenticateToken tidak dipanggil 2x (hanya 1x query ke profiles)
    expect(dbMocks.from).toHaveBeenCalledTimes(1);
  });

  it("meloloskan payload valid ~4 MB ke POST /api/storage/upload dengan JWT valid tanpa 413 dan tanpa verifikasi DB ganda", async () => {
    const storedHash = "$2b$10$hashvalidupload123456789012345678901234567890";
    mockProfilePasswordHash(storedHash);
    const token = createValidToken(storedHash);

    const uploadPayload = "A".repeat(4_100_000); // ~3.91 MiB (~4.1 MB) base64
    const res = await request(app)
      .post("/api/storage/upload")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send(
        JSON.stringify({
          bucket: "receipts-and-reports",
          folder: "receipts",
          filename: "nota.pdf",
          mime_type: "application/pdf",
          base64_data: uploadPayload,
        })
      );

    expect(res.status).not.toBe(413);
    expect(res.status).not.toBe(401);
    expect(res.status).toBe(400);
    expect(dbMocks.from).toHaveBeenCalledTimes(1);
  });
});
