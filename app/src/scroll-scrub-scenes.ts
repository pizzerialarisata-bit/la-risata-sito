import { createElement } from "react";
import type { ScrollScrubScene, ScrollScrubTheme } from "@/components/scroll-scrub/scroll-scrub";

export const scrollScrubTheme: ScrollScrubTheme = {
  accent: "#D6A943",
  background: "#090909",
  ink: "#F4F0E7",
  muted: "#B8B1A2",
};

export const scrollScrubScenes: ScrollScrubScene[] = [
  {
    id: "la-risata-night-shift",
    label: "LA RISATA",
    poster: "/assets/world/la-risata-poster.jpg",
    mobilePoster: "/assets/world/la-risata-mobile-poster.jpg",
    clip: "/assets/world/la-risata-film.mp4",
    mobileClip: "/assets/world/la-risata-film-mobile.mp4",
    title: "IL GUSTO NON FA SCENA.",
    body: "Pizza, burger e fries. Preparati con carattere, a Pescara dal 2011.",
    kicker: "PESCARA · STREET FOOD ARTIGIANALE",
    tags: ["PIZZA", "BURGER", "FRIES"],
    actions: createElement("a", { className: "hero-menu-link", href: "https://preview.larisatapescara.it" }, "SFOGLIA IL MENU ↗"),
    scroll: 2.2,
    objectPosition: "50% 50%",
    mobileObjectPosition: "50% 50%",
  },
];
