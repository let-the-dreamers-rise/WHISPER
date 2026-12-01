import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "Whisper: price the earnings gap",
  description: "Back how far a stock gaps after earnings. Settled from SEC filings and the official open, paid out in USDC or the stock itself, on Base.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0b0d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <Providers>
          <Header />
          <main className="shell">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
