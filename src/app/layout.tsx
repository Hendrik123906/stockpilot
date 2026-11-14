import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StockPilot — Agentic Stock Finance on Base",
  description:
    "An autonomous agent trading synthetic tokenized stocks (xAAPL, xTSLA, xNVDA) on Base Sepolia. Live on-chain prices, positions and trade history.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
