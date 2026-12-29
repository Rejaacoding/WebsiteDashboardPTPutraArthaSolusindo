import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { PwaInstallBanner } from "./components/ui/PwaInstallBanner";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // Abaikan jika browser membatasi pendaftaran Service Worker
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <PwaInstallBanner />
  </StrictMode>
);
