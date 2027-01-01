import { useState, type FormEvent } from "react";
import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";

export const Route = createFileRoute("/booking")({
  head: () => ({ meta: [
    { title: "Prenota un tavolo | La Risata" },
    { name: "description", content: "Invia la tua richiesta per prenotare un tavolo da La Risata a Pescara." },
  ] }),
  component: BookingPage,
});

const slots = [{ value: "19:30", label: "19:30 – 21:00 · Primo turno" }, { value: "21:00", label: "21:00 – 22:30 · Secondo turno" }];

function localToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function BookingPage() {
  const location = useLocation();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("19:30");
  const [guests, setGuests] = useState("1");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const minDate = localToday();

  if (location.pathname === "/booking/admin") return <Outlet />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/booking", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", name, phone, email, date, time, guests: Number(guests), notes }),
      });
      const result = await response.json() as { ok?: boolean; message?: string; error?: string };
      if (!response.ok) {
        const errors: Record<string, string> = { slot_full: "Questo orario non ha più posti disponibili. Scegli un altro orario.", rate_limited: "Hai inviato troppe richieste. Riprova tra qualche minuto.", booking_unavailable: "Il servizio prenotazioni non è ancora attivo. Contattaci telefonicamente.", service_closed: "Questo turno non è attualmente prenotabile. Scegli un altro orario o contattaci.", invalid_booking: "Controlla i dati inseriti e riprova." };
        throw new Error(errors[result.error ?? ""] ?? "Non è stato possibile inviare la richiesta. Riprova.");
      }
      setMessage(result.message ?? "Richiesta inviata.");
      setName(""); setPhone(""); setEmail(""); setNotes("");
    } catch (err) { setError(err instanceof Error ? err.message : "Errore durante l'invio."); }
    finally { setBusy(false); }
  }

  return (
    <main className="booking-page">
      <header className="booking-top"><Link to="/" className="booking-back">← LA RISATA</Link><span>PESCARA · DAL 2011</span></header>
      <section className="booking-hero" aria-label="La Risata · prenota un tavolo">
        <video className="booking-hero-video" autoPlay muted loop playsInline preload="metadata" poster="/assets/world/la-risata-poster.jpg" aria-label="Video promozionale La Risata">
          <source src="https://d2ol7oe51mr4n9.cloudfront.net/user_3MZfhiVxheWHIq6xJ52OFhNQAGD/1a5b9787-37c1-41e1-8a7f-92818776309a.mp4" type="video/mp4" />
        </video>
        <div className="booking-hero-shade" />
        <div className="booking-hero-copy">
          <span>IL TUO POSTO TI ASPETTA</span>
          <h1>PRENOTA<br /><em>UN TAVOLO.</em></h1>
          <p>Scegli la data, uno dei due turni e il numero di persone. Il nostro staff verificherà la disponibilità e confermerà i tavoli necessari.</p>
        </div>
        <div className="booking-hero-bottom"><span>LA RISATA · PESCARA</span><span>STREET FOOD / SINCE 2011</span></div>
      </section>
      <section className="booking-layout booking-layout-single">
        <form className="booking-form" onSubmit={submit}>
          <div className="booking-form-heading"><span>LA RISATA · TABLE BOOKING</span><h2>Richiedi il tuo tavolo</h2></div>
          <aside className="booking-notification-hint" aria-label="Notifiche sulla prenotazione">
            <span>✦ AGGIORNAMENTI SULLA PRENOTAZIONE</span>
            <p>Riceverai una conferma via email dopo che il nostro staff avrà verificato la disponibilità e assegnato il tavolo.</p>
          </aside>
          <label>Nome e cognome<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Come ti chiami?" /></label>
          <div className="booking-fields-two"><label>Telefono<input required type="tel" autoComplete="tel" maxLength={24} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Il tuo numero" /></label><label>Email<input required type="email" autoComplete="email" maxLength={120} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nome@email.it" /></label></div>
          <div className="booking-fields-two"><label>Data<input required type="date" min={minDate} value={date} onChange={(event) => { setDate(event.target.value); setTime("19:30"); }} /></label><label>Orario<select required value={time} onChange={(event) => setTime(event.target.value)}>{slots.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}</select></label></div>
          <label>Numero di persone<select value={guests} onChange={(event) => setGuests(event.target.value)}>{Array.from({ length: 8 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} {count === 1 ? "persona" : "persone"}</option>)}</select></label>
          <p className="booking-privacy">Per gruppi superiori a 8 persone, <a href="tel:+390852195262" className="booking-contact-link">contattaci</a>.</p>
          <label>Note <small>(facoltative)</small><textarea maxLength={500} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          {message && <p className="booking-success" role="status">{message}</p>}
          {error && <p className="booking-error" role="alert">{error}</p>}
          <button className="booking-submit" type="submit" disabled={busy}>{busy ? "INVIO IN CORSO…" : "INVIA RICHIESTA"}<span>↗</span></button>
          <p className="booking-privacy">I dati inseriti saranno utilizzati esclusivamente per gestire la tua richiesta di prenotazione.</p>
        </form>
        <div className="booking-support">
          <div className="booking-note"><strong>IMPORTANTE</strong><span>La richiesta non è una conferma automatica. Il tavolo sarà riservato solo dopo la nostra approvazione.</span></div>
          <div className="booking-contact"><span>HAI BISOGNO DI AIUTO?</span><a href="tel:+390852195262">085 219 5262</a><small>Via Ortona 8 · Pescara</small></div>
        </div>
      </section>
      <footer className="booking-footer"><span>© LA RISATA · PIZZA · BURGER · FRIES</span><Link to="/booking/admin">AREA RISERVATA</Link></footer>
    </main>
  );
}
