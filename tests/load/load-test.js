import http from "k6/http";
import { check, sleep } from "k6";

/**
 * Uji Beban Aman Grafana k6 - PT Putra Artha Solusindo (10 -> 50 -> 100 -> 150 VU)
 * KHUSUS STAGING / LOCAL PREVIEW. Dilarang menjalankan ke produksi!
 *
 * Contoh eksekusi lokal/staging:
 *   k6 run \
 *     -e K6_API_BASE=http://localhost:5000 \
 *     -e K6_EMAIL=staging-user@pas.local \
 *     -e K6_PASSWORD=<REDACTED> \
 *     tests/load/load-test.js
 */

const RAW_API_BASE = (__ENV.K6_API_BASE || "http://localhost:5000").replace(/\/+$/, "");

const FORBIDDEN_PROD_HOSTS = [
  "kantorptpas.vercel.app",
  "backendkantorptpas.vercel.app",
  "dashboard-ptpas.vercel.app",
  "pas-dashboard-backend.vercel.app",
];

for (const host of FORBIDDEN_PROD_HOSTS) {
  if (RAW_API_BASE.toLowerCase().includes(host)) {
    throw new Error(
      `[SAFETY GUARD] Dilarang menjalankan k6 10-150 VU terhadap host produksi (${host}). Arahkan K6_API_BASE ke environment staging atau lokal.`
    );
  }
}

export const options = {
  stages: [
    { duration: "20s", target: 10 },  // Pemanasan ringan (10 karyawan bersamaan)
    { duration: "30s", target: 50 },  // Beban harian normal (50 karyawan)
    { duration: "40s", target: 100 }, // Beban puncak 1 kantor (100 karyawan)
    { duration: "40s", target: 150 }, // Margin puncak di atas kapasitas kantor (150 VU)
    { duration: "15s", target: 0 },   // Pendinginan
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:health}": ["p(95)<500"],
    "http_req_duration{endpoint:read_schedules}": ["p(95)<500"],
    "http_req_duration{endpoint:read_reports}": ["p(95)<500"],
    "http_req_duration{endpoint:read_claims}": ["p(95)<500"],
  },
};

export function setup() {
  const email = __ENV.K6_EMAIL;
  const password = __ENV.K6_PASSWORD;
  if (!email || !password) {
    return { token: null };
  }

  const res = http.post(
    `${RAW_API_BASE}/api/auth/login`,
    JSON.stringify({ email: email.trim().toLowerCase(), password }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { endpoint: "login" },
    }
  );

  check(res, {
    "setup login 200": (r) => r.status === 200,
    "setup login tidak kena 429": (r) => r.status !== 429,
  });

  const body = res.json();
  return { token: body && body.token ? body.token : null };
}

export default function (data) {
  const health = http.get(`${RAW_API_BASE}/api/health`, {
    tags: { endpoint: "health" },
  });
  check(health, {
    "health 200": (r) => r.status === 200,
    "header nosniff aktif": (r) => r.headers["X-Content-Type-Options"] === "nosniff",
    "header cache no-store aktif": (r) =>
      String(r.headers["Cache-Control"] || "").includes("no-store"),
  });

  if (data && data.token) {
    const authHeaders = {
      headers: { Authorization: `Bearer ${data.token}` },
    };

    const schedules = http.get(`${RAW_API_BASE}/api/schedules`, {
      ...authHeaders,
      tags: { endpoint: "read_schedules" },
    });
    check(schedules, {
      "schedules 200": (r) => r.status === 200,
      "schedules tanpa 429/5xx": (r) => r.status < 429,
    });

    const reports = http.get(`${RAW_API_BASE}/api/reports`, {
      ...authHeaders,
      tags: { endpoint: "read_reports" },
    });
    check(reports, {
      "reports 200": (r) => r.status === 200,
    });

    const claims = http.get(`${RAW_API_BASE}/api/claims`, {
      ...authHeaders,
      tags: { endpoint: "read_claims" },
    });
    check(claims, {
      "claims 200": (r) => r.status === 200,
    });
  }

  sleep(1);
}
