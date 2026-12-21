import type { Metadata, Viewport } from "next";
import { Fraunces, Instrument_Sans } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./native.css";
import NativeShell from "@/components/NativeShell";

// True only in the static build bundled into the iOS app (see next.config.mjs).
const native = process.env.NEXT_PUBLIC_PAINTRIS_NATIVE === "1";

// Fraunces is a soft, slightly wonky old-style serif: it reads like a label
// on a tube of paint rather than a tech product. The SOFT axis rounds the
// terminals, which suits wet paint. Instrument Sans carries the small text.
const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  axes: ["SOFT", "WONK", "opsz"],
  style: ["normal", "italic"],
});

const ui = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Paintris — a game by zaney.dev",
  description: "A physics-based colour puzzle where every block splashes into living paint.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  // let the page run under the notch and home bar; the layout pads itself
  // with the safe-area insets instead
  viewportFit: "cover",
  themeColor: "#17130f",
  // The app build also turns off pinch zoom.
  ...(native ? { userScalable: false } : {}),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable}${native ? " native" : ""}`}>
      <body>
        {children}
        {/* The app collects nothing, so it ships without web analytics. */}
        {native ? <NativeShell /> : <Analytics />}
      </body>
    </html>
  );
}
