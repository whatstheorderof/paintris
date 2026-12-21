import type { Metadata, Viewport } from "next";
import { Archivo, Bagel_Fat_One, Fraunces, Instrument_Sans } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./native.css";
import NativeShell from "@/components/NativeShell";

import { IS_NATIVE as native, GAME_NAME } from "@/lib/brand";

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

// The app's wordmark: fat, blobby letters like squeezed paint. The rest of the
// app uses the iPhone's own rounded system font (see native.css). Not
// preloaded, so the website never downloads it.
const wordmark = Bagel_Fat_One({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-wordmark",
  display: "block",
  preload: false,
});

// The words that shout over the board: wide, heavy and leaning forward.
const shout = Archivo({
  subsets: ["latin"],
  variable: "--font-shout",
  display: "swap",
  axes: ["wdth"],
  style: ["italic"],
  preload: false,
});

export const metadata: Metadata = {
  title: `${GAME_NAME} — a game by zaney.dev`,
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
    <html lang="en" className={`${display.variable} ${ui.variable} ${shout.variable}${native ? ` ${wordmark.variable} native` : ""}`}>
      <body>
        {children}
        {/* The app collects nothing, so it ships without web analytics. */}
        {native ? <NativeShell /> : <Analytics />}
      </body>
    </html>
  );
}
