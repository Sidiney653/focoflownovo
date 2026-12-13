import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "⚡",
    short_name: "⚡",
    description: "Produtividade, tarefas e organização de equipe em um só lugar.",
    lang: "pt-BR",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0d0f13",
    theme_color: "#0d0f13",
    categories: ["productivity", "business"],
    icons: [
      { src: "/api/push/icon?v=4&size=192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/api/push/icon?v=4&size=512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/api/push/icon?v=4&maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Minhas tarefas", url: "/tarefas?atalho=minhas", icons: [{ src: "/api/push/icon?v=4&size=192", sizes: "192x192" }] },
      { name: "Equipe", url: "/equipe", icons: [{ src: "/api/push/icon?v=4&size=192", sizes: "192x192" }] },
    ],
  };
}
