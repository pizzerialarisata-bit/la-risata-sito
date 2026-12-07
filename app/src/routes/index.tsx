import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Index });

const menuUrl = "https://menu.larisatapescara.it";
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
        <a className="street-brand" href="#inizio" aria-label="La Risata home">
          <img src="/assets/la-risata-logo-cream.png" alt="La Risata" />
        </a>
        <nav className="american-nav" aria-label="Navigazione">
          <a href="#menu">IL MENU</a>
          <a href="#chi-siamo">CHI SIAMO</a>
          <a href="#contatti">CONTATTI</a>
        </nav>
        <a className="street-header-cta" href={menuUrl}>MENU <b>↗</b></a>
      </header>

      <section className="street-hero">
        <video className="hero-video" autoPlay muted loop playsInline poster="/assets/world/la-risata-poster.jpg">
          <source src="/assets/world/la-risata-film-mobile.mp4" type="video/mp4" media="(max-width: 760px)" />
          <source src="/assets/world/la-risata-film.mp4" type="video/mp4" />
        </video>
        <div className="hero-shade" />
        <div className="hero-content">
          <p className="hero-kicker">PESCARA · DAL 2011</p>
          <h1>GOOD FOOD.<br /><span>GOOD</span><br />MOOD.</h1>
          <p className="hero-description">Pizza, burger e street food artigianale.<br />Il tuo posto a Pescara, dal 2011.</p>
          <a className="hero-cta" href={menuUrl}>SCOPRI IL MENU <b>↗</b></a>
        </div>
        <span className="hero-side-note">LA RISATA · PIZZA & BURGER</span>
      </section>

      <section className="sound-section" aria-label="Ascolta lo spot de La Risata">
        <div className="sound-copy"><span>LA RISATA SOUND</span><strong>ASCOLTA IL NOSTRO SPOT.</strong><small>Il nostro modo di raccontarci, anche in cuffia.</small></div>
        <audio controls preload="none" aria-label="Spot audio La Risata">
          <source src="https://d2ol7oe51mr4n9.cloudfront.net/user_3L1VPC1OfuQ0Br7fzp3PiVmmGmM/42aa2e2f-4992-4e04-a627-64401b97b0c0.mp3" type="audio/mpeg" />
          Il tuo browser non supporta la riproduzione audio.
        </audio>
      </section>

      <section className="products-section" id="menu" aria-label="I prodotti La Risata">
        <div className="products-heading">
          <span className="eyebrow">FRESH FROM OUR KITCHEN</span>
          <h2>IL NOSTRO MENU.</h2>
          <p>Quattro buoni motivi per sedersi a tavola.</p>
        </div>
        <div className="products-grid">
          <article className="product-card">
            <img src="/assets/pizzas/pizza-01.png" alt="Pizza La Risata" loading="lazy" />
            <span>01 / DAL FORNO</span><strong>PIZZA</strong>
          </article>
          <article className="product-card">
            <img src="/assets/burgers/burger-01.png" alt="Burger La Risata" loading="lazy" />
            <span>02 / DALLA GRIGLIA</span><strong>BURGER</strong>
          </article>
          <article className="product-card">
            <img src="/assets/fries/fries.webp" alt="Patatine fritte La Risata" loading="lazy" />
            <span>03 / CROCCANTI</span><strong>FRIES</strong>
          </article>
          <article className="product-card">
            <img src="/assets/desserts/tiramisu.png" alt="Dessert La Risata" loading="lazy" />
            <span>04 / IL FINALE</span><strong>DESSERT</strong>
          </article>
        </div>
        <div className="menu-action">
          <p>HAI GIÀ L'ACQUOLINA?</p>
          <a href={menuUrl}>SCOPRI IL MENU COMPLETO <b>↗</b></a>
        </div>
      </section>

      <section className="about-section" id="chi-siamo">
        <div className="about-heading">
          <span className="eyebrow">MORE THAN GOOD FOOD</span>
          <h2>QUESTA È<br /><em>LA RISATA.</em></h2>
          <p>La Risata nasce a Pescara nel 2011 dalla passione per la pizza e dalla voglia di creare qualcosa di diverso. Da oltre 15 anni portiamo avanti un’idea semplice: qualità, passione e gusto, al giusto prezzo. Impasti curati, ingredienti selezionati e voglia di sperimentare: dalla pizza agli smash burger, dai fritti artigianali ai dolci. La Risata: più di una pizza, una bella abitudine.</p>
        </div>
        <div className="about-people">
          <h3>IL TEAM · DIETRO LE QUINTE</h3>
          <div className="people-photos">
            <img src="/assets/people/pizzaiolo-preparazione.png" alt="Preparazione in cucina" loading="lazy" />
            <img src="/assets/people/lavorazione-impasto.png" alt="Lavorazione dell'impasto" loading="lazy" />
            <img src="/assets/people/pizzaiolo-forno.jpg" alt="Al lavoro davanti al forno" loading="lazy" />
          </div>
        </div>
        <div className="about-place">
          <h3>IL LOCALE · PESCARA</h3>
          <div className="place-photos">
            <img src="/assets/locale/sala-1.png" alt="La sala de La Risata" loading="lazy" />
            <img src="/assets/locale/sala-bancone.png" alt="Il bancone de La Risata" loading="lazy" />
            <img src="/assets/locale/esterno-1.png" alt="L'esterno de La Risata" loading="lazy" />
          </div>
        </div>
      </section>

      <section className="contact-section" id="contatti">
        <div className="contact-heading">
          <span className="eyebrow">LET'S GET TOGETHER</span>
          <h2>CI VEDIAMO<br /><em>DA NOI.</em></h2>
          <p>Un tavolo, un ordine da portare a casa o un messaggio: scegli come vivere La Risata.</p>
        </div>
        <div className="contact-actions">
          <a className="action-card action-book" href={theForkUrl} target="_blank" rel="noreferrer"><span>PER MANGIARE QUI</span><strong>PRENOTA UN TAVOLO</strong><b>THEFORK ↗</b></a>
          <a className="action-card action-delivery" href={justEatUrl} target="_blank" rel="noreferrer"><span>TE LO PORTIAMO NOI</span><strong>ORDINA A DOMICILIO</strong><b>JUST EAT ↗</b></a>
          <a className="action-card action-whatsapp" href={whatsappUrl}><span>ORDINA DIRETTAMENTE</span><strong>SCRIVICI SU WHATSAPP</strong><b>WHATSAPP ↗</b></a>
        </div>
        <div className="contact-bottom">
          <div><span>TELEFONO</span><a href="tel:+390852195262">085 219 5262</a><a href="tel:+390852909539">085 290 9539</a></div>
          <div><span>SEGUICI</span><a href={instagramUrl} target="_blank" rel="noreferrer">INSTAGRAM ↗</a><a href={facebookUrl} target="_blank" rel="noreferrer">FACEBOOK ↗</a></div>
          <div><span>CI TROVI QUI</span><p>Via Ortona 8<br />Pescara · Abruzzo</p><a href={mapsUrl} target="_blank" rel="noreferrer">APRI MAPPA ↗</a></div>
          <div><span>ORARI</span><p>Mar – Ven · 19:00 – 22:30<br />Sab – Dom · 18:00 – 22:30</p><small>Lunedì chiuso</small></div>
        </div>
      </section>

      <footer className="street-footer">
        <div className="footer-top">
          <img src="/assets/la-risata-logo-cream.png" alt="La Risata" />
          <p>GOOD FOOD.<br />GOOD MOOD.</p>
          <span className="footer-map">VIA ORTONA 8 · PESCARA</span>
        </div>
        <div className="footer-bottom">
          <span>© LA RISATA · DAL 2011</span>
          <span>MAR – VEN · 19:00–22:30<br />SAB – DOM · 18:00–22:30</span>
        </div>
      </footer>
    </main>
  );
}
