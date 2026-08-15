import type { Metadata } from "next";
import {
  EB_Garamond,
  Cormorant_Garamond,
  Inter_Tight,
  IBM_Plex_Mono,
} from "next/font/google";
import "./globals.css";

/**
 * Fonts are self-hosted through next/font (not a CDN <link>) so there is no
 * third-party request and no layout shift. `display: swap` keeps text visible
 * during load; the fallback stacks are metric-similar serifs/sans.
 */
const display = EB_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const accent = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-accent",
  display: "swap",
});

const sans = Inter_Tight({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Quantization Explorer · How numbers are stored",
  description:
    "An interactive reader that shows, step by step, how a decimal number becomes FP32/FP64/FP16/BF16/INT8/INT4/INT2 bits — and what quantizing a tensor actually costs.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${accent.variable} ${sans.variable} ${mono.variable}`}
    >
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
