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

const API_BASE = (process.env.E2E_API_BASE || "https://backendkantorptpas.vercel.app").replace(/\/+$/, "");
const WEB_BASE = (process.env.E2E_WEB_BASE || "https://kantorptpas.vercel.app").replace(/\/+$/, "");
const IS_LOCAL = API_BASE.includes("localhost") || API_BASE.includes("127.0.0.1");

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
  return { status: res.status, headers: res.headers, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

(async () => {
  const created = {
    scheduleIds: [],
    reportIds: [],
    claimIds: [],
    reportFiles: [],
    transferFiles: [],
  };

  // PNG 1x1 valid + payload palsu untuk uji magic bytes
  const validPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
  const fakeScriptBase64 = Buffer.from("<script>alert(1)</script>").toString("base64");

  try {
    // 1. Health & Security Headers
    const healthRes = await api("/api/health");
    assert(healthRes.status === 200 && healthRes.data.status === "ok", `Health check backend gagal (${healthRes.status}): ${JSON.stringify(healthRes.data)}`);
    assert(healthRes.headers.get("x-content-type-options") === "nosniff", "Header X-Content-Type-Options tidak nosniff");
    assert(healthRes.headers.get("x-frame-options") === "DENY", "Header X-Frame-Options tidak DENY");
    assert(!healthRes.headers.get("x-powered-by"), "Header X-Powered-By masih terekspos");
    if (!IS_LOCAL) {
      assert((await fetch(WEB_BASE)).status === 200, "Frontend produksi tidak merespons 200");
    }
    console.log(`[1/10 PASS] Health & Security Headers OK (${API_BASE})`);

    // 2. Login 3 Peran (PIC Adit, Rekan Damar, Direktur Hanif)
    const picLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "adit@pas.local", password: "demo123" },
    });
    const peerLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "damar@pas.local", password: "demo123" },
    });
    const dirLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "hanif@pas.local", password: "demo123" },
    });
    assert(picLogin.status === 200 && picLogin.data.token, "Login PIC (Adit) gagal");
    assert(peerLogin.status === 200 && peerLogin.data.token, "Login Rekan (Damar) gagal");
    assert(dirLogin.status === 200 && dirLogin.data.token, "Login Direktur (Hanif) gagal");

    const picToken = picLogin.data.token;
    const peerToken = peerLogin.data.token;
    const dirToken = dirLogin.data.token;
    const picId = picLogin.data.user.id;
    const peerId = peerLogin.data.user.id;
    console.log("[2/10 PASS] Login PIC (Adit), Rekan (Damar), & Direktur (Hanif) OK");

    // 3. Upload Privat + Validasi Magic Bytes + Signed URL
    const badUpload = await api("/api/storage/upload", {
      method: "POST",
      token: picToken,
      body: {
        bucket: "receipts-and-reports",
        folder: "reports",
        filename: "palsu.png",
        mime_type: "image/png",
        base64_data: fakeScriptBase64,
      },
    });
    assert(badUpload.status === 400, `File palsu seharusnya ditolak 400, dapat ${badUpload.status}`);

    const reportPhotoUpload = await api("/api/storage/upload", {
      method: "POST",
      token: picToken,
      body: {
        bucket: "receipts-and-reports",
        folder: "reports",
        filename: "qa-report.png",
        mime_type: "image/png",
        base64_data: validPngBase64,
      },
    });
    assert(reportPhotoUpload.status === 201 && reportPhotoUpload.data.data?.path, "Upload foto Work Report gagal");
    const reportPhotoPath = reportPhotoUpload.data.data.path;
    created.reportFiles.push(reportPhotoPath);

    const receiptUpload = await api("/api/storage/upload", {
      method: "POST",
      token: picToken,
      body: {
        bucket: "receipts-and-reports",
        folder: "receipts",
        filename: "qa-receipt.png",
        mime_type: "image/png",
        base64_data: validPngBase64,
      },
    });
    assert(receiptUpload.status === 201 && receiptUpload.data.data?.path, "Upload struk klaim gagal");
    const receiptPath = receiptUpload.data.data.path;
    created.reportFiles.push(receiptPath);

    const signedRes = await api(
      `/api/storage/signed-url?bucket=receipts-and-reports&path=${encodeURIComponent(reportPhotoPath)}`,
      { token: dirToken }
    );
    assert(signedRes.status === 200 && signedRes.data.data?.signed_url, "Signed URL gagal dibuat");
    console.log("[3/10 PASS] Upload Privat (tolak magic bytes palsu + terima PNG + Signed URL) OK");

    // 4. Ajukan Jadwal Kerja Tim & Verifikasi Sinkronisasi ke Rekan + Daftar Karyawan
    const empListRes = await api("/api/schedules/employees", { token: dirToken });
    assert(empListRes.status === 200 && Array.isArray(empListRes.data.data) && empListRes.data.data.length >= 4, "Daftar seluruh anggota tim tidak lengkap");

    const createSched = await api("/api/schedules", {
      method: "POST",
      token: picToken,
      body: {
        title: "[QA-VERIFY] Instalasi Jaringan Kantor",
        client_location: "Surabaya Pusat",
        category: "Instalasi",
        planned_start: "2028-06-15T08:00:00+07:00",
        planned_end: "2028-06-16T17:00:00+07:00",
        description: "Pemasangan access point dan penarikan kabel UTP 2 lantai",
        participant_ids: [peerId],
        submit_now: true,
      },
    });
    assert(createSched.status === 201 && createSched.data.data?.id, `Gagal buat jadwal tim: ${JSON.stringify(createSched.data)}`);
    const mainScheduleId = createSched.data.data.id;
    created.scheduleIds.push(mainScheduleId);

    const peerScheds = await api("/api/schedules", { token: peerToken });
    assert(peerScheds.status === 200 && peerScheds.data.data.some((s) => s.id === mainScheduleId), "Jadwal tim tidak otomatis muncul di kalender rekan kerja");
    console.log(`[4/10 PASS] Pengajuan Jadwal Tim + Sinkronisasi Rekan + ${empListRes.data.data.length} Anggota Tim OK`);

    // 5. Edit Jadwal + Validasi Alasan Maks 5 Kata
    const badEdit = await api(`/api/schedules/${mainScheduleId}`, {
      method: "PUT",
      token: picToken,
      body: {
        title: "[QA-VERIFY] Instalasi Jaringan Kantor Revisi",
        client_location: "Surabaya Pusat",
        category: "Instalasi",
        planned_start: "2028-06-15T09:00:00+07:00",
        planned_end: "2028-06-16T17:00:00+07:00",
        description: "Pemasangan access point dan penarikan kabel UTP 2 lantai",
        participant_ids: [peerId],
        submit_now: true,
        edit_reason: "Alasan ini sengaja dibuat lebih dari lima kata",
      },
    });
    assert(badEdit.status === 400, `Alasan edit >5 kata seharusnya ditolak 400, dapat ${badEdit.status}`);

    const goodEdit = await api(`/api/schedules/${mainScheduleId}`, {
      method: "PUT",
      token: picToken,
      body: {
        title: "[QA-VERIFY] Instalasi Jaringan Kantor Revisi",
        client_location: "Surabaya Pusat",
        category: "Instalasi",
        planned_start: "2028-06-15T09:00:00+07:00",
        planned_end: "2028-06-16T17:00:00+07:00",
        description: "Pemasangan access point dan penarikan kabel UTP 2 lantai",
        participant_ids: [peerId],
        submit_now: true,
        edit_reason: "Klien minta geser jam mulai",
      },
    });
    assert(goodEdit.status === 200 && goodEdit.data.data?.edit_reason === "Klien minta geser jam mulai", `Edit jadwal dengan alasan <=5 kata gagal: ${JSON.stringify(goodEdit.data)}`);
    console.log("[5/10 PASS] Edit Jadwal + Validasi Alasan Maks 5 Kata OK");

    // 6. Soft Delete Jadwal Uji Terpisah
    const tempSched = await api("/api/schedules", {
      method: "POST",
      token: picToken,
      body: {
        title: "[QA-VERIFY] Jadwal Batal Klien",
        client_location: "Sidoarjo",
        category: "Survey",
        planned_start: "2028-06-20T09:00:00+07:00",
        planned_end: "2028-06-20T12:00:00+07:00",
        description: "Survey lokasi awal untuk pemasangan CCTV",
        participant_ids: [],
        submit_now: true,
      },
    });
    assert(tempSched.status === 201 && tempSched.data.data?.id, "Gagal buat jadwal uji soft delete");
    const delScheduleId = tempSched.data.data.id;
    created.scheduleIds.push(delScheduleId);

    const delRes = await api(`/api/schedules/${delScheduleId}`, {
      method: "DELETE",
      token: picToken,
      body: { delete_reason: "Klien batal jadwal" },
    });
    assert(delRes.status === 200, `Soft delete gagal: ${JSON.stringify(delRes.data)}`);

    const dirActive = await api("/api/schedules", { token: dirToken });
    assert(!dirActive.data.data.some((s) => s.id === delScheduleId), "Jadwal soft-deleted masih muncul di daftar aktif");
    const picWithDeleted = await api("/api/schedules?include_deleted=true", { token: picToken });
    assert(!picWithDeleted.data.data.some((s) => s.id === delScheduleId), "Karyawan tidak boleh melihat jadwal soft-deleted walau mengirim ?include_deleted=true");
    const dirWithDeleted = await api("/api/schedules?include_deleted=true", { token: dirToken });
    assert(dirWithDeleted.data.data.some((s) => s.id === delScheduleId && s.is_deleted === true), "Jadwal soft-deleted tidak ditemukan pada ?include_deleted=true");
    console.log("[6/10 PASS] Soft Delete Jadwal (tersembunyi di kalender, terlacak di Laporan Tim) OK");

    // 7. Approve Direktur & Kunci Selesai Sebelum Ada Work Report
    const approveSched = await api(`/api/schedules/${mainScheduleId}/approve`, {
      method: "PATCH",
      token: dirToken,
    });
    assert(approveSched.status === 200 && approveSched.data.data?.status === "approved", "Approve jadwal oleh Direktur gagal");

    const prematureComplete = await api(`/api/schedules/${mainScheduleId}/complete`, {
      method: "PATCH",
      token: picToken,
      body: { actual_start: "2028-06-15T09:00:00+07:00", actual_end: "2028-06-15T17:00:00+07:00" },
    });
    assert(prematureComplete.status === 400, `Complete tanpa Work Report seharusnya ditolak 400, dapat ${prematureComplete.status}`);
    console.log("[7/10 PASS] Approve Jadwal Direktur + Kunci Selesai Sebelum Ada Work Report OK");

    // 8. Multi-Log Work Report Harian (Khusus PIC) + Selesai Tanpa Approval Direktur
    const peerReportTry = await api("/api/reports", {
      method: "POST",
      token: peerToken,
      body: {
        schedule_id: mainScheduleId,
        actual_start: "2028-06-15T09:00:00+07:00",
        actual_end: "2028-06-15T12:00:00+07:00",
        summary: "Rekan kerja mencoba input work report",
        result_status: "sebagian",
        photo_paths: [reportPhotoPath],
        submit_now: true,
      },
    });
    assert(peerReportTry.status === 403, `Rekan non-PIC seharusnya ditolak 403 saat input Work Report, dapat ${peerReportTry.status}`);

    const log1 = await api("/api/reports", {
      method: "POST",
      token: picToken,
      body: {
        schedule_id: mainScheduleId,
        actual_start: "2028-06-15T09:00:00+07:00",
        actual_end: "2028-06-15T16:30:00+07:00",
        summary: "[QA-VERIFY] Hari 1 penarikan kabel UTP lantai 1 selesai",
        result_status: "sebagian",
        photo_paths: [reportPhotoPath],
        submit_now: true,
      },
    });
    assert(log1.status === 201 && log1.data.data?.duration_minutes === 450, `Log 1 Work Report gagal / durasi salah: ${JSON.stringify(log1.data)}`);
    created.reportIds.push(log1.data.data.id);

    const log2 = await api("/api/reports", {
      method: "POST",
      token: picToken,
      body: {
        schedule_id: mainScheduleId,
        actual_start: "2028-06-16T09:00:00+07:00",
        actual_end: "2028-06-16T15:00:00+07:00",
        summary: "[QA-VERIFY] Hari 2 instalasi access point & pengujian tuntas",
        result_status: "tuntas",
        photo_paths: [reportPhotoPath],
        submit_now: true,
      },
    });
    assert(log2.status === 201 && log2.data.data?.duration_minutes === 360, `Log 2 Work Report gagal: ${JSON.stringify(log2.data)}`);
    created.reportIds.push(log2.data.data.id);

    const completeOk = await api(`/api/schedules/${mainScheduleId}/complete`, {
      method: "PATCH",
      token: picToken,
      body: { actual_start: "2028-06-15T09:00:00+07:00", actual_end: "2028-06-16T15:00:00+07:00" },
    });
    assert(completeOk.status === 200 && completeOk.data.data?.status === "completed", `Tandai selesai gagal: ${JSON.stringify(completeOk.data)}`);

    const dirAfterComplete = await api("/api/schedules", { token: dirToken });
    assert(dirAfterComplete.data.data.some((s) => s.id === mainScheduleId && s.status === "completed"), "Jadwal selesai hilang dari kalender Direktur");
    console.log("[8/10 PASS] Multi-Log Work Report PIC (blokir non-PIC 403, 2 log + durasi) & Selesai Tetap di Kalender OK");

    // 9. Split Klaim Multi-Penerima + Privasi Klaim Saya
    const createClaim = await api("/api/claims", {
      method: "POST",
      token: picToken,
      body: {
        schedule_id: mainScheduleId,
        items: [
          {
            category: "Konsumsi",
            expense_date: "2028-06-15",
            amount: 45000,
            description: "[QA-VERIFY] Makan siang Adit",
            receipt_path: receiptPath,
            paid_by_profile_id: picId,
          },
          {
            category: "Transportasi",
            expense_date: "2028-06-16",
            amount: 60000,
            description: "[QA-VERIFY] BBM & Tol Damar",
            receipt_path: receiptPath,
            paid_by_profile_id: peerId,
          },
        ],
      },
    });
    assert(createClaim.status === 201 && createClaim.data.data?.id, `Gagal membuat split klaim: ${JSON.stringify(createClaim.data)}`);
    const groupId = createClaim.data.data.claim_group_id;
    assert(Boolean(groupId), `claim_group_id kosong pada respons klaim: ${JSON.stringify(createClaim.data)}`);

    const picClaims = await api("/api/claims", { token: picToken });
    const peerClaims = await api("/api/claims", { token: peerToken });
    const dirClaims = await api("/api/claims", { token: dirToken });

    const groupClaims = (dirClaims.data.data || []).filter((c) => c.claim_group_id === groupId);
    assert(groupClaims.length === 2, `Split klaim seharusnya menghasilkan 2 baris di Direktur, dapat ${groupClaims.length}`);
    const [claimA, claimB] = groupClaims;
    created.claimIds.push(claimA.id, claimB.id);

    const picClaimRow = groupClaims.find((c) => (c.recipient_profile_id || c.submitted_by) === picId);
    const peerClaimRow = groupClaims.find((c) => (c.recipient_profile_id || c.submitted_by) === peerId);
    assert(Boolean(picClaimRow && peerClaimRow), "Baris klaim PIC atau Rekan tidak ditemukan dalam grup");
    assert(picClaims.data.data.some((c) => c.id === picClaimRow.id) && !picClaims.data.data.some((c) => c.id === peerClaimRow.id), "Privasi Klaim Saya PIC bocor melihat klaim rekan");
    assert(peerClaims.data.data.some((c) => c.id === peerClaimRow.id) && !peerClaims.data.data.some((c) => c.id === picClaimRow.id), "Privasi Klaim Saya Rekan bocor melihat klaim PIC");
    console.log("[9/10 PASS] Split Klaim Multi-Penerima (2 row) + Privasi Klaim Saya Terisolasi OK");

    // 10. 1x Klik Setuju Grup Direktur + Transfer + Kunci Mutasi Claimed
    const allItemIds = [...(claimA.items || []), ...(claimB.items || [])].map((i) => i.id);
    const approveGroup = await api(`/api/claims/${claimA.id}/review`, {
      method: "PATCH",
      token: dirToken,
      body: {
        decision: "approved",
        approved_item_ids: allItemIds,
        apply_to_group: true,
        director_note: "Disetujui sekaligus untuk grup",
      },
    });
    assert(approveGroup.status === 200, `1x Approve grup klaim gagal: ${JSON.stringify(approveGroup.data)}`);

    const dirAfterApprove = await api("/api/claims", { token: dirToken });
    const aStatus = dirAfterApprove.data.data.find((c) => c.id === claimA.id)?.status;
    const bStatus = dirAfterApprove.data.data.find((c) => c.id === claimB.id)?.status;
    assert(aStatus === "approved" && bStatus === "approved", `Kedua baris grup seharusnya approved, dapat A=${aStatus}, B=${bStatus}`);

    const transferProofUpload = await api("/api/storage/upload", {
      method: "POST",
      token: dirToken,
      body: {
        bucket: "transfer-proofs",
        folder: "transfers",
        filename: "qa-transfer.png",
        mime_type: "image/png",
        base64_data: validPngBase64,
      },
    });
    assert(transferProofUpload.status === 201 && transferProofUpload.data.data?.path, "Upload bukti transfer gagal");
    const proofPath = transferProofUpload.data.data.path;
    created.transferFiles.push(proofPath);

    const trfRes = await api(`/api/claims/${claimA.id}/transfer`, {
      method: "PATCH",
      token: dirToken,
      body: { transfer_at: new Date().toISOString(), transfer_proof_path: proofPath },
    });
    assert(trfRes.status === 200 && trfRes.data.data?.status === "claimed", `Konfirmasi transfer gagal: ${JSON.stringify(trfRes.data)}`);

    const reReviewLocked = await api(`/api/claims/${claimA.id}/review`, {
      method: "PATCH",
      token: dirToken,
      body: { decision: "rejected", rejection_note: "Coba ubah setelah claimed" },
    });
    assert(reReviewLocked.status === 400 || reReviewLocked.status === 409, `Klaim berstatus claimed seharusnya terkunci, dapat ${reReviewLocked.status}`);
    console.log("[10/10 PASS] 1x Approve Grup + Konfirmasi Transfer + Kunci Mutasi Claimed OK");

    console.log("\n=== HASIL AKHIR: 10/10 SKENARIO E2E OPERASIONAL LULUS ===");
  } finally {
    // Cleanup otomatis data uji [QA-VERIFY] & file storage uji
    try {
      await sb.rpc("cleanup_qa_verify_records");
    } catch {
      // Fallback cleanup manual di bawah
    }
    if (created.claimIds.length > 0) {
      await sb.from("claim_confirmations").delete().in("claim_id", created.claimIds);
      await sb.from("claim_items").delete().in("claim_id", created.claimIds);
      await sb.from("claims").delete().in("id", created.claimIds);
    }
    if (created.reportIds.length > 0) {
      await sb.from("work_reports").delete().in("id", created.reportIds);
    }
    if (created.scheduleIds.length > 0) {
      await sb.from("work_schedule_participants").delete().in("schedule_id", created.scheduleIds);
      await sb.from("work_schedules").delete().in("id", created.scheduleIds);
    }
    if (created.reportFiles.length > 0) {
      await sb.storage.from("receipts-and-reports").remove(created.reportFiles);
    }
    if (created.transferFiles.length > 0) {
      await sb.storage.from("transfer-proofs").remove(created.transferFiles);
    }
    console.log("[CLEANUP] Data uji [QA-VERIFY] & berkas storage uji dibersihkan.");
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
