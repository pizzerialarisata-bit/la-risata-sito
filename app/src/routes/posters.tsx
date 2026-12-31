import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/posters")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }, { title: "Locandine | La Risata" }] }),
  component: PostersPage,
});

type Poster = {
  id: string;
  title: string;
  active: boolean;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  imageUrl: string;
};

async function loginRequest(password: string) {
  const response = await fetch("/api/booking", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login", password }),
  });
  const result = await response.json() as { error?: string };
  if (!response.ok) throw new Error(result.error ?? "login_failed");
}

function PostersPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [posters, setPosters] = useState<Poster[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef("");

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/posters?manage=1", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        setPosters([]);
        return;
      }
      const result = await response.json() as { error?: string; posters?: Poster[] };
      if (!response.ok) throw new Error(result.error ?? "posters_unavailable");
      setPosters(result.posters ?? []);
      setAuthenticated(true);
      if (window.parent !== window) {
        window.parent.postMessage({ type: "la-risata-staff-authenticated" }, window.location.origin);
      }
      setError("");
    } catch {
      setError("Non riesco a caricare le locandine. Controlla il collegamento allo spazio immagini.");
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial protected-data check in the browser.
  useEffect(() => { void refresh(); }, [refresh]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await loginRequest(password);
      setPassword("");
      await refresh();
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(code === "admin_not_configured" ? "Accesso staff non ancora configurato su Cloudflare." : code === "invalid_credentials" ? "Password non corretta." : "Accesso non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(targetId?: string, selectedFile?: File) {
    const uploadFile = selectedFile ?? file;
    if (!uploadFile) {
      setError("Seleziona prima un'immagine.");
      return;
    }
    const data = new FormData();
    data.set("file", uploadFile);
    if (targetId) data.set("id", targetId);
    if (!targetId && title.trim()) data.set("title", title.trim());
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/posters", { method: "POST", body: data });
      const result = await response.json() as { error?: string; poster?: Poster };
      if (!response.ok) {
        const message = result.error === "media_storage_unavailable"
          ? "Archivio immagini non collegato: serve il bucket Cloudflare R2."
          : result.error === "unsupported_image_type"
            ? "Formato non supportato. Usa JPG, PNG o WEBP."
            : result.error === "file_too_large"
              ? "Immagine troppo grande: massimo 8 MB."
              : "Caricamento non riuscito. Riprova.";
        throw new Error(message);
      }
      setFile(null);
      setTitle("");
      setNotice(targetId ? "Locandina sostituita. Lo stato di pubblicazione è rimasto invariato." : "Locandina caricata come bozza. Puoi controllarne l'anteprima e pubblicarla.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Caricamento non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePoster(poster: Poster) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/posters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: poster.id, active: !poster.active }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "update_failed");
      setNotice(!poster.active ? "Locandina pubblicata sul sito. La precedente è stata sospesa." : "Locandina sospesa: non è più visibile sul sito.");
      await refresh();
    } catch {
      setError("Non è stato possibile aggiornare la pubblicazione.");
    } finally {
      setBusy(false);
    }
  }

  function chooseReplacement(poster: Poster) {
    replaceTargetRef.current = poster.id;
    replaceInputRef.current?.click();
  }

  async function handleReplacement(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0];
    const targetId = replaceTargetRef.current;
    event.target.value = "";
    replaceTargetRef.current = "";
    if (!selectedFile || !targetId) return;
    await upload(targetId, selectedFile);
  }

  async function logout() {
    try {
      await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } finally {
      setAuthenticated(false);
      setPosters([]);
    }
  }

  return <main className="poster-admin-page">
    <header className="poster-admin-top">
      <Link to="/app">← APP STAFF</Link>
      <span>LA RISATA · GESTIONE LOCANDINE</span>
      {authenticated ? <button type="button" onClick={() => void logout()}>ESCI</button> : <span>AREA RISERVATA</span>}
    </header>
    {!authenticated ? <section className="poster-login-wrap">
      <form className="poster-login-card" onSubmit={handleLogin}>
        <span className="poster-kicker">ACCESSO STAFF</span>
        <h1>GESTIONE<br /><em>LOCANDINE.</em></h1>
        <p>Accedi per caricare, sostituire e pubblicare le promozioni di La Risata.</p>
        <label>Password amministratore<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        {error && <p className="poster-error" role="alert">{error}</p>}
        <button className="poster-primary" type="submit" disabled={busy || loading}>{busy ? "ATTENDI…" : "ACCEDI ↗"}</button>
      </form>
    </section> : <section className="poster-admin-content">
      <div className="poster-admin-heading">
        <div><span className="poster-kicker">LA RISATA · PROMO &amp; NEWS</span><h1>LE LOCANDINE<span>FORMATO 4:5</span></h1><p>Carica dal telefono, controlla l'anteprima e pubblica una locandina alla volta.</p></div>
        <button type="button" className="poster-secondary" onClick={() => void refresh()} disabled={loading || busy}>AGGIORNA</button>
      </div>
      {error && <p className="poster-error" role="alert">{error}</p>}
      {notice && <p className="poster-notice" role="status">{notice}</p>}
      <div className="poster-workspace">
        <form className="poster-upload-card" onSubmit={(event) => { event.preventDefault(); void upload(); }}>
          <span className="poster-kicker">NUOVA LOCANDINA</span>
          <label>TITOLO (FACOLTATIVO)<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} placeholder="Es. Promo weekend" /></label>
          <label className="poster-file-drop">
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const selectedFile = event.target.files?.[0] ?? null; setFile(selectedFile); setPreviewUrl(selectedFile ? URL.createObjectURL(selectedFile) : ""); event.target.value = ""; }} />
            <strong>{file ? file.name : "SCEGLI UN'IMMAGINE DAL TELEFONO"}</strong>
            <span>JPG · PNG · WEBP · MASSIMO 8 MB</span>
          </label>
          {previewUrl && <div className="poster-preview"><img src={previewUrl} alt="Anteprima della nuova locandina" /><span>ANTEPRIMA 4:5</span></div>}
          <button type="submit" className="poster-primary" disabled={busy || !file}>{busy ? "CARICAMENTO…" : "CARICA COME BOZZA ↗"}</button>
        </form>
        <div className="poster-library">
          <div className="poster-library-heading"><h2>ARCHIVIO LOCANDINE</h2><span>{posters.length} ELEMENTI</span></div>
          {loading ? <p className="poster-empty">Caricamento…</p> : posters.length === 0 ? <p className="poster-empty">Nessuna locandina caricata.</p> : <div className="poster-list">{posters.map((poster) => <article className="poster-card" key={poster.id}>
            <div className="poster-image-frame"><img src={poster.imageUrl} alt={poster.title} loading="lazy" /></div>
            <div className="poster-card-details"><div className="poster-card-title"><strong>{poster.title}</strong><span className={poster.active ? "poster-status poster-status-active" : "poster-status"}>{poster.active ? "PUBBLICATA" : "BOZZA / SOSPESA"}</span></div>
              <p>{new Date(poster.createdAt).toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric" })} · {(poster.sizeBytes / 1024 / 1024).toFixed(1)} MB</p>
              <div className="poster-card-actions">
                <button type="button" className="poster-secondary" disabled={busy} onClick={() => chooseReplacement(poster)}>SOSTITUISCI IMMAGINE</button>
                <button type="button" className="poster-primary" disabled={busy} onClick={() => void togglePoster(poster)}>{poster.active ? "SOSPENDI" : "PUBBLICA"}</button>
              </div>
            </div>
          </article>)}</div>}
        </div>
      </div>
      <input ref={replaceInputRef} className="poster-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handleReplacement(event)} />
    </section>}
  </main>;
}
