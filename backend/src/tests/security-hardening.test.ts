import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const dbMocks = vi.hoisted(() => ({
  from: vi.fn(),
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
}));

function makeQueryChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.select = vi.fn(self);
  chain.eq = vi.fn(self);
  chain.neq = vi.fn(self);
  chain.in = vi.fn(self);
  chain.or = vi.fn(self);
  chain.ilike = vi.fn(self);
  chain.like = vi.fn(self);
  chain.contains = vi.fn(self);
  chain.order = vi.fn(self);
  chain.limit = vi.fn(self);
  chain.insert = vi.fn(self);
  chain.update = vi.fn(self);
  chain.delete = vi.fn(self);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.then = (resolve: (val: unknown) => unknown, reject?: (err: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

vi.mock("../config/supabase", () => ({
  supabase: {
    from: (...args: unknown[]) => dbMocks.from(...args),
    storage: {
      from: vi.fn(() => ({
        upload: dbMocks.upload,
        createSignedUrl: dbMocks.createSignedUrl,
      })),
    },
  },
}));

import { getAuthorizedSignedUrl } from "../services/storage.service";
import { listClaims, reviseRejectedClaim } from "../services/claim.service";
import {
  clearLoginRateLimitStore,
  loginRateLimiter,
  recordFailedLoginAttempt,
} from "../middlewares/rateLimit.middleware";
import {
  authenticateToken,
  computePasswordFingerprint,
  type AuthRequest,
} from "../middlewares/auth.middleware";
import authRoutes from "../routes/auth.routes";
import dashboardRoutes from "../routes/dashboard.routes";
import app from "../server";

function createMockRes() {
  return {
    statusCode: 200,
    body: null as unknown,
    headers: {} as Record<string, string>,
    setHeader(key: string, val: string) {
      this.headers[key] = val;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
}

describe("Phase 2 Security Hardening TDD Suite", () => {
  const origJwt = process.env.JWT_SECRET;

  beforeEach(() => {
    vi.resetAllMocks();
    clearLoginRateLimitStore();
    process.env.JWT_SECRET = "phase2-hardening-secret-key-32chars!";
  });

  afterEach(() => {
    if (origJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = origJwt;
  });

  describe("HIGH-02: Storage IDOR basename bypass & strict path validation", () => {
    it("menolak IDOR lintas akun melalui kesamaan basename (endsWith)", async () => {
      // Karyawan A punya report dengan foto emp-a/reports/1700-foto.jpg,
      // namun meminta signed URL untuk path milik Karyawan B: emp-b/reports/1700-foto.jpg
      let reportCall = 0;
      dbMocks.from.mockImplementation((table: string) => {
        if (table === "work_reports") {
          reportCall += 1;
          if (reportCall <= 2) {
            // Exact match photo_paths / document_path -> null
            return makeQueryChain({ data: null });
          }
          // Fallback recentReports query (yang rentan basename spoofing)
          return makeQueryChain({
            data: [
              {
                schedule_id: "sch-a",
                submitted_by: "emp-a",
                photo_paths: ["emp-a/reports/1700-foto.jpg"],
                document_path: null,
              },
            ],
          });
        }
        return makeQueryChain({ data: null });
      });
      dbMocks.createSignedUrl.mockResolvedValue({
        data: { signedUrl: "https://storage.local/leaked" },
        error: null,
      });

      const res = await getAuthorizedSignedUrl(
        "emp-a",
        "karyawan",
        "receipts-and-reports",
        "emp-b/reports/1700-foto.jpg"
      );
      expect(res.code).toBe(403);
      expect(res.data).toBeUndefined();
    });

    it("menolak path dengan leading slash, backslash, atau URL-encoded traversal (%2e%2e)", async () => {
      const badPaths = [
        "/emp-a/reports/foto.jpg",
        "emp-a\\reports\\foto.jpg",
        "emp-a/%2e%2e/emp-b/foto.jpg",
        "emp-a/reports/foto\u0000.jpg",
      ];
      for (const bad of badPaths) {
        const res = await getAuthorizedSignedUrl(
          "emp-a",
          "karyawan",
          "receipts-and-reports",
          bad
        );
        expect(res.code, `Path harus ditolak 400: ${bad}`).toBe(400);
      }
    });
  });

  describe("HIGH-05: JWT 24h, HS256 pin, current_password wajib, revokasi token, & .eq email", () => {
    it("login memakai .eq('email', lower) bukan .ilike, menerbitkan token 24 jam HS256", async () => {
      const hash = await bcrypt.hash("rahasia123", 10);
      const chain = makeQueryChain({
        data: {
          id: "11111111-1111-1111-1111-111111111111",
          full_name: "Adit",
          email: "adit@pas.local",
          role: "karyawan",
          password_hash: hash,
        },
        error: null,
      });
      dbMocks.from.mockReturnValue(chain);

      const testApp = express();
      testApp.use(express.json());
      testApp.use("/api/auth", authRoutes);

      const res = await request(testApp)
        .post("/api/auth/login")
        .send({ email: "  ADIT@PAS.LOCAL ", password: "rahasia123" });

      expect(res.status).toBe(200);
      expect(chain.eq).toHaveBeenCalledWith("email", "adit@pas.local");
      expect(chain.ilike).not.toHaveBeenCalled();

      const complete = jwt.decode(res.body.token, { complete: true }) as {
        header: { alg: string };
        payload: { iat: number; exp: number };
      };
      expect(complete.header.alg).toBe("HS256");
      expect(complete.payload.exp - complete.payload.iat).toBe(24 * 60 * 60);
    });

    it("PATCH /api/auth/profile mewajibkan current_password, min 8 karakter, dan mencabut token lama", async () => {
      const oldHash = await bcrypt.hash("PasswordLama1", 10);
      const newHash = await bcrypt.hash("PasswordBaru123", 10);

      const testApp = express();
      testApp.use(express.json());
      testApp.use("/api/auth", authRoutes);
      testApp.get("/api/protected", authenticateToken, (req: AuthRequest, res) => {
        res.json({ ok: true, user: req.user });
      });

      // 1. Login untuk dapat token lama
      dbMocks.from.mockReturnValueOnce(
        makeQueryChain({
          data: {
            id: "u-rev-1",
            full_name: "Adit",
            email: "adit@pas.local",
            role: "karyawan",
            password_hash: oldHash,
          },
          error: null,
        })
      );
      const loginRes = await request(testApp)
        .post("/api/auth/login")
        .send({ email: "adit@pas.local", password: "PasswordLama1" });
      expect(loginRes.status).toBe(200);
      const oldToken = loginRes.body.token as string;

      // 2. Ganti sandi TANPA current_password -> 400
      dbMocks.from.mockReturnValue(
        makeQueryChain({ data: { id: "u-rev-1", password_hash: oldHash }, error: null })
      );
      const noCurrentRes = await request(testApp)
        .patch("/api/auth/profile")
        .set("Authorization", `Bearer ${oldToken}`)
        .send({ new_password: "PasswordBaru123" });
      expect(noCurrentRes.status).toBe(400);

      // 3. Ganti sandi dengan new_password < 8 karakter -> 400
      const shortRes = await request(testApp)
        .patch("/api/auth/profile")
        .set("Authorization", `Bearer ${oldToken}`)
        .send({ current_password: "PasswordLama1", new_password: "short6" });
      expect(shortRes.status).toBe(400);

      // 4. Ganti sandi dengan current_password salah -> 401
      const wrongCurrentRes = await request(testApp)
        .patch("/api/auth/profile")
        .set("Authorization", `Bearer ${oldToken}`)
        .send({ current_password: "SalahPassword", new_password: "PasswordBaru123" });
      expect(wrongCurrentRes.status).toBe(401);

      // 5. Ganti sandi valid -> 200 dan mengembalikan token baru
      let callIdx = 0;
      dbMocks.from.mockImplementation(() => {
        callIdx += 1;
        // call 1: authenticateToken check pwd_fp, call 2: fetch profile for current_password, call 3: update profile
        if (callIdx <= 2) {
          return makeQueryChain({
            data: { id: "u-rev-1", email: "adit@pas.local", role: "karyawan", full_name: "Adit", password_hash: oldHash },
            error: null,
          });
        }
        return makeQueryChain({
          data: { id: "u-rev-1", email: "adit@pas.local", role: "karyawan", full_name: "Adit", password_hash: newHash },
          error: null,
        });
      });

      const okRes = await request(testApp)
        .patch("/api/auth/profile")
        .set("Authorization", `Bearer ${oldToken}`)
        .send({ current_password: "PasswordLama1", new_password: "PasswordBaru123" });
      expect(okRes.status).toBe(200);
      expect(typeof okRes.body.token).toBe("string");

      // 6. Token lama kini ditolak (401) karena hash di DB sudah berubah
      dbMocks.from.mockReturnValue(
        makeQueryChain({ data: { id: "u-rev-1", password_hash: newHash }, error: null })
      );
      const revokedRes = await request(testApp)
        .get("/api/protected")
        .set("Authorization", `Bearer ${oldToken}`);
      expect(revokedRes.status).toBe(401);
    });

    it("rate limiter memakai kunci IP+email sehingga rekan 1 IP NAT kantor tidak ikut terblokir", () => {
      const next = vi.fn() as unknown as NextFunction;

      for (let i = 0; i < 10; i += 1) {
        const reqA = {
          headers: { "x-forwarded-for": "203.0.113.10" },
          ip: "203.0.113.10",
          body: { email: "userA@pas.local" },
        } as unknown as Request;
        const resA = createMockRes();
        loginRateLimiter(reqA, resA as unknown as Response, next);
        expect(resA.statusCode).toBe(200);
        recordFailedLoginAttempt(reqA, "userA@pas.local");
      }

      // Percobaan ke-11 untuk userA diblokir 429
      const blockedA = createMockRes();
      loginRateLimiter(
        {
          headers: { "x-forwarded-for": "203.0.113.10" },
          ip: "203.0.113.10",
          body: { email: "userA@pas.local" },
        } as unknown as Request,
        blockedA as unknown as Response,
        next
      );
      expect(blockedA.statusCode).toBe(429);

      // Rekan kerja userB dari IP kantor yang SAMA tetap boleh login
      const allowedB = createMockRes();
      loginRateLimiter(
        {
          headers: { "x-forwarded-for": "203.0.113.10" },
          ip: "203.0.113.10",
          body: { email: "userB@pas.local" },
        } as unknown as Request,
        allowedB as unknown as Response,
        next
      );
      expect(allowedB.statusCode).toBe(200);
    });
  });

  describe("HIGH-03, HIGH-04, HIGH-06, MED-02: Server hardening, Swagger off, 405 POST /, /api/leaves 410, error 500 sanitized", () => {
    it("menonaktifkan Swagger secara default (/api-docs dan /api-docs.json -> 404)", async () => {
      const docsRes = await request(app).get("/api-docs");
      const jsonRes = await request(app).get("/api-docs.json");
      expect(docsRes.status).toBe(404);
      expect(jsonRes.status).toBe(404);
    });

    it("mengembalikan 405 Method Not Allowed untuk POST /", async () => {
      const res = await request(app).post("/");
      expect(res.status).toBe(405);
      expect(res.headers["allow"]).toContain("GET");
    });

    it("menonaktifkan endpoint modul Cuti /api/leaves dengan 410 Gone", async () => {
      const getRes = await request(app).get("/api/leaves");
      const postRes = await request(app).post("/api/leaves").send({});
      expect(getRes.status).toBe(410);
      expect(postRes.status).toBe(410);
    });

    it("mengirim HSTS dan Cache-Control: no-store pada endpoint /api/*", async () => {
      dbMocks.from.mockReturnValue(makeQueryChain({ data: [{ id: "1" }], error: null }));
      const res = await request(app).get("/api/health");
      expect(res.headers["strict-transport-security"]).toContain("max-age=");
      expect(res.headers["cache-control"]).toContain("no-store");
    });
  });

  describe("MED-01 & MED-03: Validasi revisi klaim & filter soft-delete pada dashboard summary", () => {
    it("reviseRejectedClaim menolak schedule_id milik karyawan lain atau belum completed", async () => {
      const otherScheduleId = "22222222-2222-2222-2222-222222222222";
      dbMocks.from.mockImplementation((table: string) => {
        if (table === "claims") {
          return makeQueryChain({
            data: {
              id: "clm-1",
              submitted_by: "emp-1",
              recipient_profile_id: "emp-1",
              schedule_id: "11111111-1111-1111-1111-111111111111",
              status: "rejected",
            },
            error: null,
          });
        }
        if (table === "work_schedules") {
          return makeQueryChain({
            data: {
              id: otherScheduleId,
              created_by: "emp-other",
              status: "approved",
              is_deleted: false,
            },
            error: null,
          });
        }
        return makeQueryChain({ data: null, error: null });
      });

      const res = await reviseRejectedClaim("clm-1", "emp-1", {
        schedule_id: otherScheduleId,
        items: [
          {
            category: "Transportasi",
            expense_date: "2026-12-29",
            amount: 50000,
            description: "Bensin kunjungan",
            receipt_path: "emp-1/receipts/a.jpg",
          },
        ],
      });

      expect(res.code).toBe(403);
      expect(res.error).toBeDefined();
    });

    it("GET /api/dashboard/summary mengecualikan jadwal yang sudah di-soft-delete (is_deleted = true) namun tetap menghitung is_deleted IS NULL", async () => {
      const dirHash = await bcrypt.hash("DirPass123", 10);
      const schedChain = makeQueryChain({
        data: [
          { id: "s1", status: "pending", is_deleted: false, created_by: "e1", creator: { full_name: "Adit" } },
          { id: "s2", status: "pending", is_deleted: true, created_by: "e1", creator: { full_name: "Adit" } },
          { id: "s3", status: "pending", is_deleted: null, created_by: "e1", creator: { full_name: "Adit" } },
          { id: "s4", status: "completed", is_deleted: false, created_by: "e1", creator: { full_name: "Adit" } },
        ],
        error: null,
      });

      dbMocks.from.mockImplementation((table: string) => {
        if (table === "profiles") {
          return makeQueryChain({ data: { password_hash: dirHash }, error: null });
        }
        if (table === "work_schedules") {
          return schedChain;
        }
        if (table === "work_reports") {
          return makeQueryChain({ data: [], error: null });
        }
        if (table === "claims") {
          return makeQueryChain({ data: [], error: null });
        }
        return makeQueryChain({ data: [], error: null });
      });

      const dirToken = jwt.sign(
        {
          id: "dir-1",
          sub: "dir-1",
          email: "hanif@pas.local",
          role: "direktur",
          full_name: "Hanif",
          pwd_fp: computePasswordFingerprint(dirHash, process.env.JWT_SECRET!),
        },
        process.env.JWT_SECRET!,
        { algorithm: "HS256", expiresIn: "24h" }
      );

      const testApp = express();
      testApp.use("/api/dashboard", dashboardRoutes);

      const res = await request(testApp)
        .get("/api/dashboard/summary")
        .set("Authorization", `Bearer ${dirToken}`);

      expect(res.status).toBe(200);
      expect(schedChain.or).toHaveBeenCalledWith("is_deleted.is.null,is_deleted.eq.false");
      // s1 (false) + s3 (null) = 2 pending; s2 (true) dikecualikan
      expect(res.body.queues.pending_schedules).toBe(2);
    });
  });

  describe("HIGH-01 FINAL: Isolasi transfer-proofs & privasi rekening di listClaims", () => {
    it("menolak rekan satu jadwal yang bukan recipient_profile_id mengakses transfer-proofs (403)", async () => {
      dbMocks.from.mockImplementation((table: string) => {
        if (table === "claims") {
          return makeQueryChain({
            data: {
              id: "clm-1",
              submitted_by: "user-adit",
              recipient_profile_id: "user-adit",
              schedule_id: "sch-1",
            },
          });
        }
        if (table === "work_schedules") {
          return makeQueryChain({ data: { created_by: "user-adit" } });
        }
        if (table === "schedule_participants") {
          return makeQueryChain({ data: { profile_id: "user-izzani" } });
        }
        return makeQueryChain({ data: null });
      });
      dbMocks.createSignedUrl.mockResolvedValue({
        data: { signedUrl: "https://storage.local/bukti-transfer-adit" },
        error: null,
      });

      // Rekan satu jadwal (user-izzani) BUKAN penerima klaim -> wajib 403
      const teammateRes = await getAuthorizedSignedUrl(
        "user-izzani",
        "karyawan",
        "transfer-proofs",
        "dir-1/transfers/bukti-adit.png"
      );
      expect(teammateRes.code).toBe(403);
      expect(teammateRes.data).toBeUndefined();

      // Penerima klaim asli (user-adit) -> diizinkan 200
      const recipientRes = await getAuthorizedSignedUrl(
        "user-adit",
        "karyawan",
        "transfer-proofs",
        "dir-1/transfers/bukti-adit.png"
      );
      expect(recipientRes.error).toBeUndefined();
      expect(recipientRes.data?.signed_url).toBe("https://storage.local/bukti-transfer-adit");
    });

    it("listClaims menyaring bank_account_number milik user lain untuk role karyawan tetapi tetap utuh untuk direktur", async () => {
      const sampleClaimRow = {
        id: "clm-99",
        recipient_profile_id: "emp-b",
        submitted_by: "emp-a",
        submitter: {
          id: "emp-a",
          full_name: "Adit",
          jabatan: "Teknisi",
          bank_name: "BCA",
          bank_account_number: "999988887777",
          bank_account_holder: "Adit",
        },
        recipient: {
          id: "emp-b",
          full_name: "Izzani",
          jabatan: "Teknisi",
          bank_name: "Mandiri",
          bank_account_number: "111122223333",
          bank_account_holder: "Izzani",
        },
        items: [
          {
            id: "it-1",
            paid_by_profile_id: "emp-a",
            paid_by: {
              id: "emp-a",
              full_name: "Adit",
              jabatan: "Teknisi",
              bank_name: "BCA",
              bank_account_number: "999988887777",
              bank_account_holder: "Adit",
            },
          },
        ],
      };

      dbMocks.from.mockReturnValueOnce(makeQueryChain({ data: [structuredClone(sampleClaimRow)], error: null }));
      const empClaims = (await listClaims("emp-b", "karyawan")) as Array<Record<string, unknown>>;
      const firstEmp = empClaims[0] as {
        submitter: Record<string, unknown>;
        recipient: Record<string, unknown>;
        items: Array<{ paid_by: Record<string, unknown> }>;
      };
      expect(firstEmp.submitter.bank_account_number).toBeUndefined();
      expect(firstEmp.items[0].paid_by.bank_account_number).toBeUndefined();
      expect(firstEmp.recipient.bank_account_number).toBe("111122223333");

      dbMocks.from.mockReturnValueOnce(makeQueryChain({ data: [structuredClone(sampleClaimRow)], error: null }));
      const dirClaims = (await listClaims("dir-1", "direktur")) as Array<Record<string, unknown>>;
      const firstDir = dirClaims[0] as { submitter: Record<string, unknown> };
      expect(firstDir.submitter.bank_account_number).toBe("999988887777");
    });
  });

  describe("Fail-closed auth.middleware.ts & zero password_hash exposure", () => {
    it("menolak token HS256 tanpa klaim pwd_fp dengan 401 (fail-closed)", async () => {
      const tokenWithoutFp = jwt.sign(
        { id: "u1", sub: "u1", email: "adit@pas.local", role: "karyawan", full_name: "Adit" },
        process.env.JWT_SECRET!,
        { algorithm: "HS256", expiresIn: "24h" }
      );
      const req = { headers: { authorization: `Bearer ${tokenWithoutFp}` } } as AuthRequest;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      await authenticateToken(req, res as unknown as Response, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("menolak akses (503) ketika query DB verifikasi pwd_fp gagal atau throw, dan req.user tidak memuat password_hash", async () => {
      const hash = await bcrypt.hash("SandiKuat123", 10);
      const validToken = jwt.sign(
        {
          id: "u1",
          sub: "u1",
          email: "adit@pas.local",
          role: "karyawan",
          full_name: "Adit",
          pwd_fp: computePasswordFingerprint(hash, process.env.JWT_SECRET!),
        },
        process.env.JWT_SECRET!,
        { algorithm: "HS256", expiresIn: "24h" }
      );

      // DB error -> 503, next tidak dipanggil
      dbMocks.from.mockReturnValueOnce(
        makeQueryChain({ data: null, error: { message: "db timeout" } })
      );
      const resErr = createMockRes();
      const nextErr = vi.fn() as unknown as NextFunction;
      await authenticateToken(
        { headers: { authorization: `Bearer ${validToken}` } } as AuthRequest,
        resErr as unknown as Response,
        nextErr
      );
      expect(resErr.statusCode).toBe(503);
      expect(nextErr).not.toHaveBeenCalled();

      // DB throws -> 503, next tidak dipanggil
      dbMocks.from.mockImplementationOnce(() => {
        throw new Error("unexpected db crash");
      });
      const resThrow = createMockRes();
      const nextThrow = vi.fn() as unknown as NextFunction;
      await authenticateToken(
        { headers: { authorization: `Bearer ${validToken}` } } as AuthRequest,
        resThrow as unknown as Response,
        nextThrow
      );
      expect(resThrow.statusCode).toBe(503);
      expect(nextThrow).not.toHaveBeenCalled();

      // Sukses -> req.user tidak mengandung password_hash
      dbMocks.from.mockReturnValueOnce(
        makeQueryChain({ data: { password_hash: hash }, error: null })
      );
      const reqOk = { headers: { authorization: `Bearer ${validToken}` } } as AuthRequest;
      const resOk = createMockRes();
      const nextOk = vi.fn() as unknown as NextFunction;
      await authenticateToken(reqOk, resOk as unknown as Response, nextOk);
      expect(nextOk).toHaveBeenCalledTimes(1);
      expect("password_hash" in (reqOk.user || {})).toBe(false);
    });
  });

  describe("NAT Kantor Rate Limiter: login sukses & polling API tidak dihitung ke batas 150 gagal/IP", () => {
    it("160 user berbeda dari 1 IP kantor sama dapat login sukses dan memanggil endpoint polling tanpa terkena 429", async () => {
      const hash = await bcrypt.hash("SandiKantor123", 4);
      const officeIp = "198.51.100.25";

      dbMocks.from.mockImplementation((table: string) => {
        if (table === "profiles") {
          return makeQueryChain({
            data: {
              id: "11111111-1111-1111-1111-111111111111",
              full_name: "Karyawan Kantor",
              email: "karyawan@pas.local",
              role: "karyawan",
              password_hash: hash,
            },
            error: null,
          });
        }
        return makeQueryChain({ data: [], error: null });
      });

      let lastToken = "";
      for (let i = 1; i <= 160; i += 1) {
        const loginRes = await request(app)
          .post("/api/auth/login")
          .set("x-vercel-forwarded-for", officeIp)
          .send({ email: `user${i}@pas.local`, password: "SandiKantor123" });
        expect(loginRes.status, `Login user #${i} tidak boleh kena 429`).toBe(200);
        lastToken = loginRes.body.token as string;
      }

      // Polling endpoint dari IP yang sama tidak pernah terkena 429
      const pollSchedules = await request(app)
        .get("/api/schedules")
        .set("x-vercel-forwarded-for", officeIp)
        .set("Authorization", `Bearer ${lastToken}`);
      expect(pollSchedules.status).toBe(200);

      const pollClaims = await request(app)
        .get("/api/claims")
        .set("x-vercel-forwarded-for", officeIp)
        .set("Authorization", `Bearer ${lastToken}`);
      expect(pollClaims.status).toBe(200);

      const pollReports = await request(app)
        .get("/api/reports")
        .set("x-vercel-forwarded-for", officeIp)
        .set("Authorization", `Bearer ${lastToken}`);
      expect(pollReports.status).toBe(200);
    });
  });
});
