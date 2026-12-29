describe("E2E Visual Staging - PT Putra Artha Solusindo (v1.2.2 Non-Cuti)", () => {
  const loginViaUi = (email, password) => {
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.visit("/login");
    cy.contains("Masuk ke Kantor").should("be.visible");
    cy.get('input[placeholder="nama@pas.local"]').clear().type(email);
    cy.get('input[placeholder="Kata sandi"]').clear().type(password, { log: false });
    cy.contains("button", "Masuk").click();
  };

  it("1. Halaman login mobile (390x844) rapi tanpa horizontal overflow", () => {
    cy.viewport(390, 844);
    cy.visit("/login");
    cy.contains("404: NOT_FOUND").should("not.exist");
    cy.contains("Masuk ke Kantor").should("be.visible");
    cy.window().then((win) => {
      expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth);
    });
  });

  it("2. Karyawan (PIC): Dashboard, Kalender Bulan/Minggu, Tutup Panel & Sidebar, Fullscreen, Work Report, Klaim Saya", () => {
    cy.viewport(1440, 900);
    cy.env(["KARYAWAN_EMAIL", "PASSWORD"]).then(({ KARYAWAN_EMAIL, PASSWORD }) => {
      expect(KARYAWAN_EMAIL, "KARYAWAN_EMAIL wajib diisi di cypress.env.json").to.be.a("string").and.not.be.empty;
      expect(PASSWORD, "PASSWORD wajib diisi di cypress.env.json").to.be.a("string").and.not.be.empty;
      loginViaUi(KARYAWAN_EMAIL, PASSWORD);
    });

    // Dashboard & cek non-cuti
    cy.url({ timeout: 15000 }).should("include", "/karyawan/dashboard");
    cy.contains("Tugas hari ini").should("be.visible");
    cy.contains("a", /ajukan cuti/i).should("not.exist");

    // Kalender Kerja: legend status, tanpa Agenda, tombol Isi Work Report + Ajukan jadwal
    cy.contains("a", "Kalender kerja").click();
    cy.url().should("include", "/karyawan/kalender");
    cy.contains("Isi Work Report").should("be.visible");
    cy.contains("Ajukan jadwal").should("be.visible");
    cy.contains("Menunggu persetujuan").should("be.visible");
    cy.contains("Jadwal disetujui").should("be.visible");
    cy.contains("Selesai").should("be.visible");
    cy.contains("button", /^Agenda$/i).should("not.exist");

    // Tutup & buka panel kiri kalender (kalender kecil, acara hari ini, rincian waktu)
    cy.contains("Acara hari ini").should("be.visible");
    cy.contains("Rincian waktu minggu ini").should("be.visible");
    cy.get('button[aria-label="Tutup panel kalender kiri"]').click();
    cy.get('button[aria-label="Buka panel kalender kiri"]').should("be.visible").click();

    // Ciutkan & buka sidebar utama (AppShell 84px <-> 240px)
    cy.get('button[aria-label="Ciutkan sidebar"]').click();
    cy.get('button[aria-label="Buka sidebar"]').should("be.visible").click();

    // Switch Minggu <-> Bulan & mode Layar Penuh + keluar dengan Esc
    cy.contains("button", "Minggu").click();
    cy.contains("button", "Bulan").click();
    cy.get('button[aria-label="Layar penuh kalender"]').click();
    cy.get('button[aria-label="Keluar layar penuh"]').should("be.visible");
    cy.get("body").type("{esc}");
    cy.get('button[aria-label="Layar penuh kalender"]').should("be.visible");

    // Halaman Laporan Kerja (Work Report PIC) & Klaim Saya
    cy.contains("a", "Laporan kerja").click();
    cy.url().should("include", "/karyawan/laporan-kerja");
    cy.contains("Laporan Kerja (Work Report)").should("be.visible");

    cy.contains("a", "Klaim").click();
    cy.url().should("include", "/karyawan/klaim-saya");
    cy.contains("Klaim saya").should("be.visible");
    cy.contains("Ajukan klaim").should("be.visible");
  });

  it("3. Direktur (Hanif): Kalender Tim 1 Bulan & 5 Anggota, Fullscreen, Laporan Tim View-Only, Persetujuan, Klaim", () => {
    cy.viewport(1440, 900);
    cy.env(["DIREKTUR_EMAIL", "PASSWORD"]).then(({ DIREKTUR_EMAIL, PASSWORD }) => {
      expect(DIREKTUR_EMAIL, "DIREKTUR_EMAIL wajib diisi di cypress.env.json").to.be.a("string").and.not.be.empty;
      expect(PASSWORD, "PASSWORD wajib diisi di cypress.env.json").to.be.a("string").and.not.be.empty;
      loginViaUi(DIREKTUR_EMAIL, PASSWORD);
    });

    cy.url({ timeout: 15000 }).should("include", "/direktur/dashboard");
    cy.contains("Pengajuan menunggu").should("be.visible");

    // Kalender Tim: 1 bulan penuh, 5 anggota tim terdaftar, Fullscreen
    cy.contains("a", "Kalender tim").click();
    cy.url().should("include", "/direktur/kalender-tim");
    cy.contains("Menunggu persetujuan").should("be.visible");
    cy.contains("Jadwal disetujui").should("be.visible");
    cy.contains("Selesai").should("be.visible");
    cy.get('select[aria-label="Filter anggota tim"] option').then(($opts) => {
      const names = [...$opts].map((o) => o.textContent || "").join(" | ");
      expect($opts.length, "Minimal Semua + 5 anggota tim").to.be.at.least(6);
      ["adit", "izzani", "yogi", "reza", "damar"].forEach((n) => {
        expect(names.toLowerCase()).to.include(n);
      });
    });
    cy.get('button[aria-label="Layar penuh kalender"]').click();
    cy.get('button[aria-label="Keluar layar penuh"]').should("be.visible");
    cy.get("body").type("{esc}");

    // Laporan Tim: 5 tab filter (termasuk Diedit & Dihapus), mode view-only tanpa Setujui/Tolak
    cy.contains("a", "Laporan tim").click();
    cy.url().should("include", "/direktur/laporan-tim");
    cy.contains("Laporan Tim (Work Report)").should("be.visible");
    ["Semua", "In Progress", "Selesai", "Diedit", "Dihapus"].forEach((tab) => {
      cy.contains("button", tab).click();
    });
    cy.contains("button", /^Setujui$/i).should("not.exist");
    cy.contains("button", /^Tolak$/i).should("not.exist");

    // Persetujuan & Klaim Transfer
    cy.contains("a", "Persetujuan").click();
    cy.url().should("include", "/direktur/persetujuan");
    cy.contains("MENUNGGU PERSETUJUAN").should("be.visible");

    cy.contains("a", "Klaim & transfer").click();
    cy.url().should("include", "/direktur/klaim");
    cy.contains("button", "Menunggu").should("be.visible");
    cy.contains("button", "Siap Transfer").should("be.visible");
  });
});
