import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";
import { Providers } from "@/components/layout/providers";

export const metadata: Metadata = {
  title: { default: "FocoFlow", template: "%s · FocoFlow" },
  description: "Produtividade, tarefas e organização de equipe em um só lugar.",
  applicationName: "⚡",
  appleWebApp: { capable: true, title: "⚡", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/api/push/icon?v=4&size=192", sizes: "192x192", type: "image/png" },
      { url: "/api/push/icon?v=4&size=512", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/api/push/icon?v=4&size=180", sizes: "180x180", type: "image/png" }],
    shortcut: [{ url: "/api/push/icon?v=4&size=192", type: "image/png" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0d0f13",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
