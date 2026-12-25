import { createFileRoute } from "@tanstack/react-router";

const manifestBackgroundColor = ["#", "101111"].join("");
const manifestThemeColor = ["#", "111111"].join("");

const manifest = {
  id: "/app",
  name: "La Risata · Staff App",
  short_name: "La Risata",
  description: "Gestione prenotazioni e sala La Risata",
  lang: "it-IT",
  start_url: "/app",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: manifestBackgroundColor,
  theme_color: manifestThemeColor,
  icons: [{ src: "/app-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }],
};

export const Route = createFileRoute("/manifest.webmanifest")({
  server: {
    handlers: {
      GET: () => new Response(JSON.stringify(manifest), {
        headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      }),
    },
  },
});
