import http from "k6/http";
import { check, sleep } from "k6";

// Jalankan:
// k6 run -e K6_EMAIL=hanif@pas.local -e K6_PASSWORD=<password> backend/scripts/load-test.k6.js
const API_BASE = (__ENV.K6_API_BASE || "https://backendkantorptpas.vercel.app").replace(/\/+$/, "");

export const options = {
  stages: [
    { duration: "15s", target: 5 },  // Pemanasan (5 pengguna kantor bersamaan)
    { duration: "30s", target: 15 }, // Beban puncak internal kantor
    { duration: "10s", target: 0 },  // Pendinginan
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],    // Error harus < 1%
    http_req_duration: ["p(95)<1200"], // P95 termasuk latensi cold start/Supabase < 1.2s
  },
};

export function setup() {
  const email = __ENV.K6_EMAIL;
  const password = __ENV.K6_PASSWORD;
  if (!email || !password) {
    return { token: null };
  }

  const res = http.post(
    `${API_BASE}/api/auth/login`,
    JSON.stringify({ email, password }),
    { headers: { "Content-Type": "application/json" } }
  );

  check(res, {
    "setup login 200": (r) => r.status === 200,
  });

  const body = res.json();
  return { token: body && body.token ? body.token : null };
}

export default function (data) {
  const health = http.get(`${API_BASE}/api/health`);
  check(health, {
    "health 200": (r) => r.status === 200,
    "security header nosniff": (r) => r.headers["X-Content-Type-Options"] === "nosniff",
  });

  if (data && data.token) {
    const authHeaders = { headers: { Authorization: `Bearer ${data.token}` } };

    const schedules = http.get(`${API_BASE}/api/schedules`, authHeaders);
    check(schedules, { "schedules 200": (r) => r.status === 200 });

    const reports = http.get(`${API_BASE}/api/reports`, authHeaders);
    check(reports, { "reports 200": (r) => r.status === 200 });

    const claims = http.get(`${API_BASE}/api/claims`, authHeaders);
    check(claims, { "claims 200": (r) => r.status === 200 });
  }

  sleep(1);
}
