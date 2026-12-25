import { createFileRoute } from "@tanstack/react-router";

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#101111"/><rect x="24" y="24" width="464" height="464" fill="none" stroke="#c49a3a" stroke-width="12"/><text x="256" y="300" text-anchor="middle" fill="#c49a3a" font-family="Georgia,serif" font-size="190" font-weight="bold">LR</text><path d="M92 365H420" stroke="#c49a3a" stroke-width="8"/><text x="256" y="415" text-anchor="middle" fill="#f1eee6" font-family="Arial,sans-serif" font-size="28" letter-spacing="9">LA RISATA</text></svg>`;

export const Route = createFileRoute("/app-icon.svg")({
  server: {
    handlers: {
      GET: () => new Response(icon, {
        headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=86400" },
      }),
    },
  },
});
