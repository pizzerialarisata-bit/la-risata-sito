import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Index });

const theForkUrl = "https://widget.thefork.com/538cdd1f-db59-45cd-b712-4ec420a26652/homepage/7a8b2796-f1e6-4e4a-835b-56302a37ecc2";
const justEatUrl = "https://www.justeat.it/restaurants-la-risata-slice-pizza-burger--villa-raspa/menu";
const whatsappUrl = "https://wa.me/390852195262?text=Ciao%20La%20Risata%2C%20vorrei%20ordinare.";
const mapsUrl = "https://www.google.com/maps/search/?api=1&query=Via+Ortona+8%2C+Pescara%2C+Italy";
const instagramUrl = "https://www.instagram.com/larisatapescara/";
const facebookUrl = "https://www.facebook.com/share/19zskpH6EU/";

function Index() {
  return (
    <main className="street-site" id="inizio">
      <header className="street-header">
        <a className="street-brand" href="#inizio" aria-label="La Risata home"><img src="/assets/la-risata-logo-cream.png" alt="La Risata" /></a>
        <nav className="street-nav" aria-label="Navigazione"><a href="#menu">MENU</a><a href="#chi-siamo">CHI SIAMO</a><a href="#contatti">CONTATTI</a></nav>
      </header>

      <section className="street-film-wrap retro-hero" aria-label="La Risata, pizza e street food a Pescara">
        <video className="retro-hero-video" autoPlay muted loop playsInline preload="auto" poster="/assets/world/la-risata-poster.jpg" aria-label="Video promozionale La Risata">
          <source src="/assets/world/la-risata-film-mobile.mp4" media="(max-width: 760px)" type="video/mp4" />
          <source src="/assets/world/la-risata-film.mp4" type="video/mp4" />
        </video>
        <div className="retro-hero-shade" />
        <div className="retro-hero-copy"><span className="retro-sticker">PESCARA · DAL 2011</span><h1>GOOD FOOD.<br /><em>GOOD MOOD.</em></h1><p>PIZZA · BURGER · FRIES</p></div>
        <div className="street-film-bottom"><span>LA RISATA · PESCARA</span><span>STREET FOOD / SINCE 2011</span><span>EST. 2011 <b>®</b></span></div>
      </section>

      <section className="street-menu section-shell" id="menu">
        <div className="section-topline"><span>DAL FORNO ALLA GRIGLIA</span><span>IL MENU LA RISATA</span></div>
        <div className="street-menu-heading"><h2>IL NOSTRO<br /><em>MENU.</em></h2><p>Pizza, burger, fritti e dessert. La parte difficile è scegliere da dove cominciare.</p></div>
        <div className="food-grid">
          <a className="food-card" href="https://menu.larisatapescara.it/#rosse" aria-label="Apri il menu alla sezione Pizze"><img src="/assets/generated/food-02.webp" alt="Pizza artigianale La Risata" loading="lazy" /><span className="food-index">01 / DAL FORNO</span><strong>PIZZA</strong><b>SCOPRI</b></a>
          <a className="food-card" href="https://menu.larisatapescara.it/#smash" aria-label="Apri il menu alla sezione Burger"><img src="/assets/burgers/burger-01.png" alt="Burger La Risata" loading="lazy" /><span className="food-index">02 / DALLA GRIGLIA</span><strong>BURGER</strong><b>SCOPRI</b></a>
          <a className="food-card" href="https://menu.larisatapescara.it/#fritti" aria-label="Apri il menu alla sezione Fritti"><img src="/assets/fries/fries.webp" alt="Patatine fritte La Risata" loading="lazy" /><span className="food-index">03 / CROCCANTI</span><strong>FRIES</strong><b>SCOPRI</b></a>
        </div>
      </section>

      <section className="about-section section-shell" id="chi-siamo">
        <div className="section-topline"><span>LA RISATA · PESCARA</span><span>DAL 2011 · FATTO CON PASSIONE</span></div>
        <div className="about-heading">
          <div><p className="red-kicker">LA NOSTRA STORIA, LA NOSTRA CUCINA</p><h2>PASSIONE<br /><em>IN OGNI</em><br />DETTAGLIO.</h2></div>
          <p>Da oltre 15 anni portiamo avanti la nostra idea di pizza e street food: impasti curati, ingredienti scelti e preparazioni fatte con passione. Le mani in pasta, il forno acceso e una cucina sempre al lavoro: questa è La Risata.</p>
        </div>
        <div className="about-gallery">
          <figure className="about-photo about-photo-main"><img src="/assets/people/lavorazione-impasto.png" alt="Lavorazione artigianale dell'impasto" loading="lazy" /><figcaption>MANI IN PASTA</figcaption></figure>
          <figure className="about-photo"><img src="/assets/people/pizzaiolo-forno.jpg" alt="Il lavoro davanti al forno" loading="lazy" /><figcaption>IL FORNO ACCESO</figcaption></figure>
          <figure className="about-photo"><img src="/assets/people/pizzaiolo-preparazione.png" alt="Preparazioni nella cucina La Risata" loading="lazy" /><figcaption>PREPARAZIONE</figcaption></figure>
          <figure className="about-photo about-photo-wide"><img src="/assets/locale/sala-bancone.png" alt="La sala e il bancone de La Risata a Pescara" loading="lazy" /><figcaption>IL NOSTRO LOCALE · PESCARA</figcaption></figure>
        </div>
      </section>

      <section className="street-contact" id="contatti">
        <div className="contact-left"><span>LA RISATA · PESCARA</span><h2>CI VEDIAMO<br /><em>DA NOI.</em></h2><p>Un tavolo, un ordine da portare a casa o un messaggio. Scegli come vivere La Risata.</p><a className="contact-primary" href={theForkUrl} target="_blank" rel="noreferrer">PRENOTA UN TAVOLO <b>↗</b></a></div>
        <div className="contact-details">
          <div><span>ORDINA A DOMICILIO</span><p><a href={justEatUrl} target="_blank" rel="noreferrer">JUST EAT ↗</a></p><p><a href={whatsappUrl}>WHATSAPP ↗</a></p></div>
          <div><span>TELEFONO</span><p><a href="tel:+390852195262">085 219 5262</a><br /><a href="tel:+390852909539">085 290 9539</a></p></div>
          <div><span>INDIRIZZO</span><p>Via Ortona 8<br />Pescara, Abruzzo</p><a href={mapsUrl} target="_blank" rel="noreferrer">APRI MAPPA ↗</a></div>
          <div><span>ORARI</span><p>Martedì - Domenica<br />19:00 - 22:30</p><small>Lunedì chiuso</small></div>
          <div><span>SEGUICI</span><p><a href={instagramUrl} target="_blank" rel="noreferrer">INSTAGRAM ↗</a></p><p><a href={facebookUrl} target="_blank" rel="noreferrer">FACEBOOK ↗</a></p></div>
        </div>
      </section>

      <section className="comic-universe-strip" aria-label="La Risata Comic Universe 2027">
        <div className="comic-universe-inner">
          <img className="comic-universe-logo" src="https://d2ol7oe51mr4n9.cloudfront.net/user_3MZfhiVxheWHIq6xJ52OFhNQAGD/3e84379f-2e6b-4863-8042-476ee2d4745e.png" alt="La Risata Comic Universe" loading="lazy" />
          <a className="comic-universe-button" href="https://comic.larisatapescara.it/" aria-label="Scopri le novità 2027 di Comic Universe">SCOPRI LE NOVITÀ PER IL 2027 <span aria-hidden="true">↗</span></a>
        </div>
      </section>

      <footer className="street-footer"><div className="footer-top"><img src="/assets/la-risata-logo-cream.png" alt="La Risata" /><p>GOOD FOOD.<br />GOOD MOOD.</p><span className="footer-map">VIA ORTONA 8 · PESCARA</span></div><div className="footer-bottom"><span>© LA RISATA · DAL 2011</span><span>PIZZA · BURGER · FRIES</span><div><span>CI VEDIAMO A PESCARA</span></div><small>La Risata Slice Pizza Burger & Fries</small></div></footer>
    </main>
  );
}
