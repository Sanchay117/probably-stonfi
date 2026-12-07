import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Probably for STON.fi: honest LP advisor + Omniston entry",
  description:
    "Replays real STON.fi V2 pools (CPI, Weighted, Stableswap) against holding, models the exact $100 STON/USDt ILP cap, enforces plain-English rules, and fetches live Omniston cross-chain quotes.",
};

export const viewport: Viewport = { themeColor: "#F3F5F2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@400;500;600&family=Hanken+Grotesk:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
