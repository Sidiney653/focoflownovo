import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FocoFlow",
    short_name: "FocoFlow",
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
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Minhas tarefas", url: "/tarefas?atalho=minhas", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Equipe", url: "/equipe", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
