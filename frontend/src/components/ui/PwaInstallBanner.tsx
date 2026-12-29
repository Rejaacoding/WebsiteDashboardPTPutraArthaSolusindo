import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "pas_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(display-mode: standalone)").matches) return;

    try {
      const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) || "0");
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) return;
    } catch {
      // Abaikan jika localStorage tidak tersedia
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (!deferredPrompt) return null;

  async function handleInstall() {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } finally {
      setInstalling(false);
    }
  }

  function handleDismiss() {
    setDeferredPrompt(null);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Abaikan
    }
  }

  return (
    <div
      role="region"
      aria-label="Pasang aplikasi Kantor PT PAS"
      className="fixed bottom-4 right-4 z-50 flex max-w-[340px] items-center gap-3 rounded-[16px] border border-line bg-card p-3.5 shadow-lg"
    >
      <img
        src="/brand/icon-192.png"
        alt="Ikon Kantor PT PAS"
        width={40}
        height={40}
        className="h-10 w-10 shrink-0 rounded-[10px] object-contain"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-extrabold text-ink">Pasang Kantor PT PAS</p>
        <p className="text-[11px] leading-snug text-muted">
          Buka langsung dari layar utama tanpa ketik domain.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleInstall()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] bg-pr px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-pr-hover disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{installing ? "..." : "Install"}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup ajakan install aplikasi"
          className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-soft hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
