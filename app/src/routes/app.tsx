import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/app")({
  head: () => ({ meta: [{ title: "La Risata · Gestionale" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: () => <Navigate to="/sala" />,
});
