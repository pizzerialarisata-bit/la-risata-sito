import { useEffect, useState, useSyncExternalStore } from "react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "La Risata · App Staff" },
      { name: "description", content: "Prenotazioni e gestione sala La Risata." },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/app-icon.svg" },
    ],
  }),
  component: AppRoute,
});

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Section = "booking" | "room" | "orders" | "posters";

declare global {
  interface Window {
    LaRisataNative?: {
      getFcmToken?: () => string;
      requestNotificationPermission?: () => void;
    };
  }
}

const subscribeToNativeShell = () => () => undefined;
const getNativeShellSnapshot = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("native") === "1";
const getPreviewModeSnapshot = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("preview") === "1";
const getFalseServerSnapshot = () => false;

function AppRoute() {
  const [section, setSection] = useState<Section>("booking");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  const nativeShell = useSyncExternalStore(subscribeToNativeShell, getNativeShellSnapshot, getFalseServerSnapshot);
  const previewMode = useSyncExternalStore(subscribeToNativeShell, getPreviewModeSnapshot, getFalseServerSnapshot);
  const hideInstallControls = nativeShell || previewMode;

  useEffect(() => {
    if (!previewMode && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const onInstall = (event: Event) => {
      event.preventDefault();
      if (!hideInstallControls) setInstallPrompt(event as InstallPromptEvent);
    };
    const registerNativePush = () => {
      if (!nativeShell) return;
      try { window.LaRisataNative?.requestNotificationPermission?.(); } catch { /* Native permission prompt is optional. */ }
      let token = "";
      try { token = window.LaRisataNative?.getFcmToken?.() ?? ""; } catch { /* Firebase may not be configured on this build yet. */ }
      if (!token) return;
      void fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register_push",
          pushToken: token,
          deviceLabel: navigator.userAgent.slice(0, 120),
        }),
      }).catch(() => undefined);
    };
    const onStaffMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "la-risata-staff-tab" &&
          (event.data.section === "booking" || event.data.section === "room" || event.data.section === "orders" || event.data.section === "posters")) {
        setSection(event.data.section);
      }
      if (event.data?.type === "la-risata-staff-authenticated") registerNativePush();
    };
    const onNativePushToken = () => registerNativePush();
    if (!hideInstallControls) window.addEventListener("beforeinstallprompt", onInstall);
    window.addEventListener("message", onStaffMessage);
    window.addEventListener("la-risata-native-push-token", onNativePushToken);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstall);
      window.removeEventListener("message", onStaffMessage);
      window.removeEventListener("la-risata-native-push-token", onNativePushToken);
    };
  }, [hideInstallControls, nativeShell, previewMode]);

  async function installApp() {
    if (!installPrompt) {
      setInstallHelp(true);
      return;
    }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  return (
    <main className="risata-app-shell">
      <header className="risata-app-header">
        <a className="risata-app-brand" href="/app" aria-label="La Risata App">
          <img className="risata-app-mark" src="/app-icon.png" alt="La Risata" />
          <span><strong>LA RISATA</strong><small>STAFF APP · PESCARA</small></span>
        </a>
        {!hideInstallControls && (
          <button className="risata-app-install" type="button" onClick={() => void installApp()}>
            <span aria-hidden="true">↓</span> INSTALLA APP
          </button>
        )}
      </header>

      <nav className="risata-app-tabs" aria-label="Sezioni app">
        <button type="button" className={section === "booking" ? "active" : ""} aria-current={section === "booking" ? "page" : undefined} onClick={() => setSection("booking")}>
          <span aria-hidden="true">▦</span><strong>PRENOTAZIONI</strong>
        </button>
        <button type="button" className={section === "room" ? "active" : ""} aria-current={section === "room" ? "page" : undefined} onClick={() => setSection("room")}>
          <span aria-hidden="true">⌂</span><strong>SALA</strong>
        </button>
        <button type="button" className={section === "orders" ? "active" : ""} aria-current={section === "orders" ? "page" : undefined} onClick={() => setSection("orders")}>
          <span aria-hidden="true">▤</span><strong>ORDINI</strong>
        </button>
        <button type="button" className={section === "posters" ? "active" : ""} aria-current={section === "posters" ? "page" : undefined} onClick={() => setSection("posters")}>
          <span aria-hidden="true">▣</span><strong>LOCANDINE</strong>
        </button>
      </nav>

      <section className="risata-app-view" aria-label={section === "booking" ? "Gestione prenotazioni" : section === "room" ? "Gestione sala" : section === "orders" ? "Gestione ordini" : "Gestione locandine"}>
        <iframe
          key={section}
          title={section === "booking" ? "Gestione prenotazioni La Risata" : section === "room" ? "Gestione sala La Risata" : section === "orders" ? "Gestione ordini La Risata" : "Gestione locandine La Risata"}
          src={section === "booking" ? "/booking/admin" : section === "room" ? "/sala" : section === "orders" ? "/sala?view=orders" : "/posters"}
          allow="clipboard-read; clipboard-write"
          loading="eager"
          onLoad={(event) => {
            // Keep the outer app tab aligned when staff follow a navigation link
            // from inside one of the embedded staff pages.
            const frameWindow = event.currentTarget.contentWindow;
            const path = frameWindow?.location.pathname;
            const embeddedView = new URLSearchParams(frameWindow?.location.search ?? "").get("view");
            if (path === "/sala") setSection(embeddedView === "orders" ? "orders" : "room");
            if (path === "/booking/admin") setSection("booking");
            if (path === "/posters") setSection("posters");
          }}
        />
      </section>

      {!hideInstallControls && installHelp && (
        <div className="risata-app-install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title">
          <div>
            <button type="button" className="risata-app-help-close" onClick={() => setInstallHelp(false)} aria-label="Chiudi">×</button>
            <span>LA RISATA · STAFF APP</span>
            <h2 id="install-help-title">Aggiungi al telefono</h2>
            <p><strong>Android:</strong> apri il menu ⋮ di Chrome e scegli “Installa app” o “Aggiungi a schermata Home”.</p>
            <p><strong>iPhone:</strong> tocca Condividi e poi “Aggiungi alla schermata Home”.</p>
            <button type="button" onClick={() => setInstallHelp(false)}>HO CAPITO</button>
          </div>
        </div>
      )}
    </main>
  );
}
