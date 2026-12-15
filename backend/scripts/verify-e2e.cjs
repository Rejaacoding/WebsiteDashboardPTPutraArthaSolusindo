const fs = require("fs");
const path = require("path");
const dns = require("dns");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

dns.setServers(["1.1.1.1", "8.8.8.8"]);
const origLookup = dns.lookup;
dns.lookup = (hostname, options, callback) => {
  if (typeof options === "function") {
    callback = options;
    options = {};
  }
  const useCustomDns =
    typeof hostname === "string" &&
    (hostname.endsWith(".vercel.app") || hostname.endsWith(".supabase.co"));

  if (useCustomDns) {
    dns.resolve4(hostname, (err, addresses) => {
      if (err || !addresses?.length) return origLookup(hostname, options, callback);
      if (options && options.all) {
        return callback(null, addresses.map((address) => ({ address, family: 4 })));
      }
      return callback(null, addresses[0], 4);
    });
    return;
  }
  return origLookup(hostname, options, callback);
};

const API_BASE = "https://pas-dashboard-backend.vercel.app";
const WEB_BASE = "https://kantorptpas.vercel.app";

const envPath = path.join(__dirname, "..", ".env");
const raw = fs.readFileSync(envPath, "utf8").replace(/^\uFEFF/, "");
const env = dotenv.parse(raw);
const sb = createClient(env.SUPABASE_URL.trim(), env.SUPABASE_SERVICE_ROLE_KEY.trim());

async function api(routePath, { method = "GET", token, body } = {}) {
  const res = await fetch(`${API_BASE}${routePath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

(async () => {
  const created = { scheduleId: null, reportId: null, claimId: null, reportFiles: [], claimFiles: [] };
  const validPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
  const fakeScriptBase64 = Buffer.from("<script>alert(1)</script>").toString("base64");

  try {
    assert((await fetch(WEB_BASE)).status === 200, "Frontend tidak merespons 200");
    assert((await fetch(`${API_BASE}/api-docs/`)).status === 200, "Swagger /api-docs tidak merespons 200");
    console.log("[1/8 PASS] Frontend (kantorptpas.vercel.app) & Swagger /api-docs 200 OK");

    const empLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "adit@pas.local", password: "demo123" },
    });
    const dirLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "hanif@pas.local", password: "demo123" },
    });
    assert(empLogin.status === 200 && empLogin.data.token, "Login karyawan gagal");
    assert(dirLogin.status === 200 && dirLogin.data.token, "Login direktur gagal");
    const empToken = empLogin.data.token;
    const dirToken = dirLogin.data.token;
    console.log("[2/8 PASS] Login Karyawan & Direktur OK");

    assert((await api("/api/storage/upload", {
      method: "POST",
      token: empToken,
      body: {
        bucket: "receipts-and-reports",
        folder: "reports",
        filename: "palsu.png",
        mime_type: "image/png",
        base64_data: fakeScriptBase64,
      },
    })).status === 400, "Skrip palsu harus ditolak 400");

    const photoUpload = await api("/api/storage/upload", {
      method: "POST",
      token: empToken,
      body: {
        bucket: "receipts-and-reports",
        folder: "reports",
        filename: "qa-verifikasi-foto.png",
        mime_type: "image/png",
        base64_data: validPngBase64,
      },
    });
    assert(photoUpload.status === 201 && photoUpload.data.data?.path, "Upload foto gagal");
    const reportPhotoPath = photoUpload.data.data.path;
    created.reportFiles.push({ bucket: "receipts-and-reports", path: reportPhotoPath });

    const signedRes = await api(
      `/api/storage/signed-url?bucket=receipts-and-reports&path=${encodeURIComponent(reportPhotoPath)}`,
      { token: empToken }
    );
    assert(signedRes.status === 200 && (await fetch(signedRes.data.data.signed_url)).status === 200, "Signed URL gagal");
    console.log("[3/8 PASS] Upload gambar privat, validasi magic bytes, & Signed URL OK");

    const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const pad2 = (n) => String(n).padStart(2, "0");
    const todayStr = `${wibNow.getUTCFullYear()}-${pad2(wibNow.getUTCMonth() + 1)}-${pad2(wibNow.getUTCDate())}`;
    // Gunakan slot 1 menit (00:01-00:02 WIB) agar tidak bentrok dengan jadwal kerja aktif di siang/malam hari
    const startTodayIso = `${todayStr}T00:01:00+07:00`;
    const endTodayIso = `${todayStr}T00:02:00+07:00`;

    const backdateRes = await api("/api/schedules", {
      method: "POST",
      token: empToken,
      body: {
        title: "QA Backdate 2018",
        client_location: "Surabaya",
        category: "Survey",
        planned_start: "2018-10-28T12:00:00+07:00",
        planned_end: "2018-10-30T10:00:00+07:00",
        submit_now: true,
      },
    });
    assert(backdateRes.status === 400, `Backdate 2018 seharusnya ditolak 400, dapat ${backdateRes.status}`);
    const draftSched = await api("/api/schedules", {
      method: "POST",
      token: empToken,
      body: {
        title: "[QA-VERIFY] Instalasi Access Point", description: "Verifikasi otomatis alur kerja operasional kantor",
        client_location: "Sidoarjo QA",
        category: "Instalasi",
        planned_start: startTodayIso,
        planned_end: endTodayIso,
        submit_now: false,
      },
    });
    assert(draftSched.status === 201, `Draft jadwal gagal (${draftSched.status}: ${draftSched.data?.message || "tanpa pesan"})`);
    created.scheduleId = draftSched.data.data.id;

    assert((await api(`/api/schedules/${created.scheduleId}/submit`, { method: "PATCH", token: empToken })).status === 200, "Submit jadwal gagal");
    assert((await api(`/api/schedules/${created.scheduleId}/reject`, { method: "PATCH", token: dirToken, body: { rejection_note: "" } })).status === 400, "Tolak tanpa alasan harus 400");
    assert((await api(`/api/schedules/${created.scheduleId}/reject`, { method: "PATCH", token: dirToken, body: { rejection_note: "Ubah jam mulai" } })).status === 200, "Tolak jadwal gagal");
    assert((await api(`/api/schedules/${created.scheduleId}`, {
      method: "PUT",
      token: empToken,
      body: {
        title: "[QA-VERIFY] Instalasi Access Point Revisi", description: "Verifikasi otomatis alur kerja operasional kantor",
        client_location: "Sidoarjo QA",
        category: "Instalasi",
        planned_start: startTodayIso,
        planned_end: endTodayIso,
        submit_now: true,
      },
    })).status === 200, "Revisi jadwal gagal");
    assert((await api(`/api/schedules/${created.scheduleId}/approve`, { method: "PATCH", token: dirToken })).status === 200, "Approve jadwal gagal");

    const conflict = await api(
      `/api/schedules/check-conflict?planned_start=${encodeURIComponent(startTodayIso)}&planned_end=${encodeURIComponent(endTodayIso)}`,
      { token: empToken }
    );
    assert(conflict.status === 200 && conflict.data.has_conflict === true, "Deteksi bentrok gagal");
    console.log("[4/8 PASS] Jadwal Kerja (Draft -> Submit -> Tolak -> Revisi -> Setuju -> Bentrok) OK");

    assert((await api(`/api/schedules/${created.scheduleId}/complete`, {
      method: "PATCH",
      token: empToken,
      body: {
        actual_start: startTodayIso,
        actual_end: endTodayIso,
        actual_change_reason: "Penyesuaian titik kabel",
      },
    })).status === 200, "W4 complete gagal");

    assert((await api("/api/reports", {
      method: "POST",
      token: empToken,
      body: { schedule_id: created.scheduleId, summary: "Laporan tanpa foto", photo_paths: [], submit_now: true },
    })).status === 400, "W5 tanpa foto harus ditolak 400");

    const finalReport = await api("/api/reports", {
      method: "POST",
      token: empToken,
      body: {
        schedule_id: created.scheduleId,
        summary: "Instalasi Access Point tuntas dan online.",
        result_status: "tuntas",
        photo_paths: [reportPhotoPath],
        submit_now: true,
      },
    });
    assert(finalReport.status === 201, "Kirim final W5 gagal");
    created.reportId = finalReport.data.data.id;

    assert((await api(`/api/reports/${created.reportId}/review`, {
      method: "PATCH",
      token: dirToken,
      body: { director_note: "Terkonfirmasi QA" },
    })).status === 200, "Review Work Report Direktur gagal");
    console.log("[5/8 PASS] W4 Tandai Selesai -> W5 Wajib Foto -> Review Direktur OK");

    const receiptUpload = await api("/api/storage/upload", {
      method: "POST",
      token: empToken,
      body: {
        bucket: "receipts-and-reports",
        folder: "receipts",
        filename: "qa-verifikasi-struk.png",
        mime_type: "image/png",
        base64_data: validPngBase64,
      },
    });
    assert(receiptUpload.status === 201, "Upload struk gagal");
    const receiptPath = receiptUpload.data.data.path;
    created.claimFiles.push({ bucket: "receipts-and-reports", path: receiptPath });

    const createClaim = await api("/api/claims", {
      method: "POST",
      token: empToken,
      body: {
        schedule_id: created.scheduleId,
        items: [
          { category: "Transportasi", expense_date: "2026-12-30", amount: 120000, description: "BBM QA", receipt_path: receiptPath },
          { category: "Konsumsi", expense_date: "2026-12-30", amount: 40000, description: "Makan QA" },
        ],
      },
    });
    assert(createClaim.status === 201 && Number(createClaim.data.data?.total_submitted) === 160000, "Ajukan klaim gagal");
    created.claimId = createClaim.data.data.id;

    assert((await api(`/api/claims/${created.claimId}/review`, {
      method: "PATCH",
      token: dirToken,
      body: { decision: "rejected", rejection_note: "Cek ulang nominal" },
    })).status === 200, "Tolak klaim gagal");

    const reviseClaim = await api(`/api/claims/${created.claimId}`, {
      method: "PUT",
      token: empToken,
      body: {
        schedule_id: created.scheduleId,
        items: [
          { category: "Transportasi", expense_date: "2026-12-30", amount: 125000, description: "BBM QA Revisi", receipt_path: receiptPath },
          { category: "Konsumsi", expense_date: "2026-12-30", amount: 40000, description: "Makan QA" },
        ],
      },
    });
    assert(reviseClaim.status === 200, "Revisi klaim gagal");
    const firstItemId = reviseClaim.data.data.items[0].id;

    const approvePartial = await api(`/api/claims/${created.claimId}/review`, {
      method: "PATCH",
      token: dirToken,
      body: { decision: "approved", approved_item_ids: [firstItemId], director_note: "Setujui item 1" },
    });
    assert(approvePartial.status === 200 && Number(approvePartial.data.data?.total_approved) === 125000, "Hitung ulang total_approved gagal");
    console.log("[6/8 PASS] Klaim Multi-Item (Ajukan -> Tolak -> Revisi -> Centang Parsial W9) OK");

    const proofUpload = await api("/api/storage/upload", {
      method: "POST",
      token: dirToken,
      body: {
        bucket: "transfer-proofs",
        folder: "transfers",
        filename: "qa-verifikasi-transfer.png",
        mime_type: "image/png",
        base64_data: validPngBase64,
      },
    });
    assert(proofUpload.status === 201, "Upload bukti transfer gagal");
    const proofPath = proofUpload.data.data.path;
    created.claimFiles.push({ bucket: "transfer-proofs", path: proofPath });

    const confirmTrf = await api(`/api/claims/${created.claimId}/transfer`, {
      method: "PATCH",
      token: dirToken,
      body: { transfer_at: "2026-12-30T16:00:00+07:00", transfer_proof_path: proofPath },
    });
    assert(confirmTrf.status === 200 && confirmTrf.data.data?.status === "claimed", "Konfirmasi transfer gagal");
    assert((await api(`/api/claims/${created.claimId}`, {
      method: "PUT",
      token: empToken,
      body: { items: [{ category: "Transportasi", expense_date: "2026-12-30", amount: 999999, description: "Mutasi ilegal" }] },
    })).status === 400, "Klaim claimed harus terkunci");
    console.log("[7/8 PASS] W10 Bukti Transfer -> Claimed -> Kunci Mutasi OK");

    const summaryRes = await api("/api/dashboard/summary", { token: dirToken });
    assert(summaryRes.status === 200 && summaryRes.data.queues && summaryRes.data.totals, "Summary Direktur gagal");
    console.log("[8/8 PASS] Ringkasan Eksekutif Direktur OK");
    console.log("\n=== SEMUA 8 ALUR PRODUKSI NON-CUTI LULUS ===");
  } finally {
    let claimDeleted = true;
    if (created.claimId) {
      const { error } = await sb.from("claims").delete().eq("id", created.claimId);
      if (error) {
        const { error: rpcErr } = await sb.rpc("cleanup_qa_verify_records");
        if (rpcErr) {
          claimDeleted = false;
          console.log("(Info) Cleanup RPC belum tersedia; klaim uji terkunci oleh trigger DB (AC-4 aktif).");
        } else {
          console.log("(Info) Sisa data [QA-VERIFY] dibersihkan tuntas via RPC.");
        }
      }
    }
    if (created.reportId) await sb.from("work_reports").delete().eq("id", created.reportId);
    if (created.scheduleId) await sb.from("work_schedules").delete().eq("id", created.scheduleId);

    for (const f of created.reportFiles) {
      await sb.storage.from(f.bucket).remove([f.path]);
    }
    if (claimDeleted) {
      for (const f of created.claimFiles) {
        await sb.storage.from(f.bucket).remove([f.path]);
      }
    }
    console.log("Pembersihan selesai.");
  }
})();