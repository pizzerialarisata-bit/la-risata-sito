import { useState, type FormEvent } from "react";
import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";

export const Route = createFileRoute("/booking")({
  head: () => ({ meta: [
    { title: "Prenota un tavolo | La Risata" },
    { name: "description", content: "Invia la tua richiesta per prenotare un tavolo da La Risata a Pescara." },
  ] }),
  component: BookingPage,
});

const slots = [
  { value: "19:30", it: "19:30 – 21:00 · Primo turno", en: "19:30 – 21:00 · First sitting" },
  { value: "21:00", it: "21:00 – 22:30 · Secondo turno", en: "21:00 – 22:30 · Second sitting" },
];

function localToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function BookingPage() {
  const location = useLocation();
  const [language, setLanguage] = useState<"it" | "en">("it");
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
  const en = language === "en";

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
        const errors: Record<string, string> = en ? {
          slot_full: "This time slot is fully booked. Please choose another time.",
          rate_limited: "Too many requests. Please try again in a few minutes.",
          booking_unavailable: "Online bookings are not currently available. Please call us.",
          service_closed: "This sitting is not currently available. Please choose another time or contact us.",
          invalid_booking: "Please check your details and try again.",
        } : {
          slot_full: "Questo orario non ha più posti disponibili. Scegli un altro orario.",
          rate_limited: "Hai inviato troppe richieste. Riprova tra qualche minuto.",
          booking_unavailable: "Il servizio prenotazioni non è ancora attivo. Contattaci telefonicamente.",
          service_closed: "Questo turno non è attualmente prenotabile. Scegli un altro orario o contattaci.",
          invalid_booking: "Controlla i dati inseriti e riprova.",
        };
        throw new Error(errors[result.error ?? ""] ?? (en ? "We couldn't send your request. Please try again." : "Non è stato possibile inviare la richiesta. Riprova."));
      }
      setMessage(en ? "Your request has been received. We will check availability and assign the tables needed. You will receive a confirmation email. Thank you!" : "Richiesta ricevuta. Verificheremo la disponibilità e assegneremo i tavoli necessari. Riceverete una e-mail di conferma. Grazie!");
      setName(""); setPhone(""); setEmail(""); setNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : (en ? "Something went wrong while sending your request." : "Errore durante l'invio."));
    } finally { setBusy(false); }
  }

  return (
    <main className="booking-page">
      <header className="booking-top">
        <Link to="/" className="booking-back">← LA RISATA</Link>
        <div className="booking-language" role="group" aria-label={en ? "Select language" : "Seleziona lingua"}>
          <button type="button" className={language === "it" ? "active" : ""} aria-label="Italiano" title="Italiano" aria-pressed={language === "it"} onClick={() => { setLanguage("it"); setMessage(""); setError(""); }}>🇮🇹</button>
          <button type="button" className={language === "en" ? "active" : ""} aria-label="English" title="English" aria-pressed={language === "en"} onClick={() => { setLanguage("en"); setMessage(""); setError(""); }}>🇬🇧</button>
        </div>
      </header>
      <section className="booking-hero" aria-label={en ? "La Risata · book a table" : "La Risata · prenota un tavolo"}>
        <video className="booking-hero-video" autoPlay muted loop playsInline preload="metadata" poster="/assets/world/la-risata-poster.jpg" aria-label={en ? "La Risata promotional video" : "Video promozionale La Risata"}>
          <source src="https://d2ol7oe51mr4n9.cloudfront.net/user_3MZfhiVxheWHIq6xJ52OFhNQAGD/1a5b9787-37c1-41e1-8a7f-92818776309a.mp4" type="video/mp4" />
        </video>
        <div className="booking-hero-shade" />
        <div className="booking-hero-copy">
          <h1>{en ? <>BOOK<br /><em>A TABLE.</em></> : <>PRENOTA<br /><em>UN TAVOLO.</em></>}</h1>
          <p>{en ? "Choose your date, one of our two sittings and the number of guests. Our team will check availability and assign the tables needed. You will receive a confirmation email. Thank you!" : "Scegli la data, uno dei due turni e il numero di persone. Il nostro staff verificherà la disponibilità e assegnerà i tavoli necessari. Riceverete una e-mail di conferma. Grazie!"}</p>
        </div>
      </section>
      <section className="booking-layout booking-layout-single">
        <form className="booking-form" onSubmit={submit}>
          <label>{en ? "Full name" : "Nome e cognome"}<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder={en ? "Your name" : "Come ti chiami?"} /></label>
          <div className="booking-fields-two">
            <label>{en ? "Phone" : "Telefono"}<input required type="tel" autoComplete="tel" maxLength={24} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder={en ? "Your phone number" : "Il tuo numero"} /></label>
            <label>Email<input required type="email" autoComplete="email" maxLength={120} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@email.com" /></label>
          </div>
          <div className="booking-fields-two">
            <label>{en ? "Date" : "Data"}<input required type="date" min={minDate} value={date} onChange={(event) => { setDate(event.target.value); setTime("19:30"); }} /></label>
            <label>{en ? "Sitting" : "Orario"}<select required value={time} onChange={(event) => setTime(event.target.value)}>{slots.map((slot) => <option key={slot.value} value={slot.value}>{en ? slot.en : slot.it}</option>)}</select></label>
          </div>
          <label>{en ? "Number of guests" : "Numero di persone"}<select value={guests} onChange={(event) => setGuests(event.target.value)}>{Array.from({ length: 8 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} {en ? (count === 1 ? "guest" : "guests") : (count === 1 ? "persona" : "persone")}</option>)}</select></label>
          <p className="booking-privacy">{en ? <>For groups of more than 8, <a href="tel:+390852195262" className="booking-contact-link">please contact us</a>.</> : <>Per gruppi superiori a 8 persone, <a href="tel:+390852195262" className="booking-contact-link">contattaci</a>.</>}</p>
          <label>{en ? "Notes" : "Note"} <small>{en ? "(optional)" : "(facoltative)"}</small><textarea maxLength={500} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          {message && <p className="booking-success" role="status">{message}</p>}
          {error && <p className="booking-error" role="alert">{error}</p>}
          <button className="booking-submit" type="submit" disabled={busy}>{busy ? (en ? "SENDING…" : "INVIO IN CORSO…") : (en ? "SEND REQUEST" : "INVIA RICHIESTA")}<span>↗</span></button>
          <p className="booking-privacy">{en ? "The information you provide will only be used to manage your booking request." : "I dati inseriti saranno utilizzati esclusivamente per gestire la tua richiesta di prenotazione."}</p>
        </form>
      </section>
      <footer className="booking-footer"><span>© LA RISATA · PIZZA · BURGER · FRIES</span><Link to="/booking/admin">{en ? "STAFF AREA" : "AREA RISERVATA"}</Link></footer>
    </main>
  );
}
