import { defineConfig } from "cypress";

export default defineConfig({
  e2e: {
    // Default ke preview/staging lokal agar E2E tidak pernah menembak produksi secara tidak sengaja.
    // Override via environment variable CYPRESS_BASE_URL untuk environment staging.
    baseUrl: process.env.CYPRESS_BASE_URL || "http://localhost:5173",
    supportFile: false,
  },
});
